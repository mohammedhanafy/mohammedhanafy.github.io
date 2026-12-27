/**
 * A small storage engine: a B+ tree on fixed pages, an LRU buffer pool that may write
 * uncommitted pages (steal) and doesn't write pages at commit (no-force), a write-ahead
 * log, and ARIES-style recovery. Log records carry page after-images; undo is logical.
 */
export const LEAF_KEYS = 4;
export const INNER_KEYS = 4;
export const META = 0;

export interface Page {
  id: number;
  lsn: number;
  kind: 'meta' | 'leaf' | 'inner';
  keys: number[];
  children: number[]; // meta: [root]
}
export interface Frame { page: Page; dirty: boolean; used: number }
export type LogKind = 'begin' | 'insert' | 'split' | 'commit' | 'undo' | 'end' | 'checkpoint';
export interface LogRecord {
  lsn: number;
  txn: number; // 0 for the system
  kind: LogKind;
  key?: number;
  images: Page[];
  /** undo: next record of this transaction still to undo */
  undoNext?: number;
  prev: number;
  active?: { txn: number; last: number }[]; // checkpoint only
}
export type RecoveryStep =
  | { phase: 'analysis'; lsn: number; losers: number[] }
  | { phase: 'redo'; lsn: number; applied: number[] }
  | { phase: 'undo'; lsn: number; key: number }
  | { phase: 'done'; losers: number[]; redone: number; undone: number };

const copy = (p: Page): Page => ({ ...p, keys: [...p.keys], children: [...p.children] });

export class StorageEngine {
  disk = new Map<number, Page>();
  pool = new Map<number, Frame>();
  /** Records up to `durable` are on disk; later ones live in memory and die in a crash. */
  log: LogRecord[] = [];
  durable = 0;
  active = new Map<number, { last: number; keys: number[] }>();
  crashed = false;
  private clock = 0;
  private nextTxn = 1;
  private nextPage = 2;

  constructor(readonly poolSize = 8) {
    this.disk.set(META, { id: META, lsn: 0, kind: 'meta', keys: [], children: [1] });
    this.disk.set(1, { id: 1, lsn: 0, kind: 'leaf', keys: [], children: [] });
  }

  // ---- pages -------------------------------------------------------------
  private frame(id: number, fresh?: Page): Frame {
    let f = this.pool.get(id);
    if (!f) {
      const stored = this.disk.get(id);
      const page = stored ? copy(stored) : fresh;
      if (!page) throw new Error(`page ${id} is missing`);
      while (this.pool.size >= this.poolSize) this.evict();
      f = { page, dirty: false, used: 0 };
      this.pool.set(id, f);
    }
    f.used = ++this.clock;
    return f;
  }

  private evict() {
    const victim = [...this.pool.values()].sort((a, b) => a.used - b.used)[0];
    this.writePage(victim);
    this.pool.delete(victim.page.id);
  }

  private writePage(f: Frame) {
    if (!f.dirty) return;
    if (f.page.lsn > this.durable) this.flushLog(f.page.lsn); // the write-ahead rule
    this.disk.set(f.page.id, copy(f.page));
    f.dirty = false;
  }

  /** Read a page without disturbing the buffer pool. For drawing and checks. */
  peek(id: number): Page | undefined { return this.pool.get(id)?.page ?? this.disk.get(id); }
  get root() { return this.peek(META)!.children[0]; }

  // ---- log ---------------------------------------------------------------
  private append(txn: number, kind: LogKind, changed: Page[] = [], extra: Partial<LogRecord> = {}): LogRecord {
    const lsn = (this.log.at(-1)?.lsn ?? 0) + 1;
    // Every image is installed in the pool under the record that describes it.
    const images = changed.map((p) => ({ ...copy(p), lsn }));
    const rec: LogRecord = { lsn, txn, kind, images, prev: this.active.get(txn)?.last ?? 0, ...extra };
    this.log.push(rec);
    const t = this.active.get(txn);
    if (t) t.last = lsn;
    for (const img of images) this.install(img);
    return rec;
  }

  private install(img: Page) {
    const f = this.frame(img.id, copy(img));
    f.page = copy(img);
    f.dirty = true;
  }

  private flushLog(upTo = this.log.at(-1)?.lsn ?? 0) { this.durable = Math.max(this.durable, upTo); }

  // ---- transactions ------------------------------------------------------
  begin(): number {
    const txn = this.nextTxn++;
    this.active.set(txn, { last: 0, keys: [] });
    this.append(txn, 'begin');
    return txn;
  }

  insert(txn: number, key: number): boolean {
    const t = this.active.get(txn);
    if (this.crashed || !t) throw new Error('no such transaction');
    const path = this.descend(key);
    if (path.at(-1)!.keys.includes(key)) return false;
    if (path.at(-1)!.keys.length >= LEAF_KEYS) this.splitLeaf(path);
    const leaf = this.descend(key).at(-1)!;
    leaf.keys = [...leaf.keys, key].sort((a, b) => a - b);
    this.append(txn, 'insert', [leaf], { key });
    t.keys.push(key);
    return true;
  }

  commit(txn: number) {
    this.append(txn, 'commit');
    this.flushLog();
    this.active.delete(txn);
    this.append(txn, 'end');
  }

  checkpoint() {
    for (const f of this.pool.values()) this.writePage(f);
    this.append(0, 'checkpoint', [], { active: [...this.active].map(([txn, t]) => ({ txn, last: t.last })) });
    this.flushLog();
  }

  /** Copies of the pages from root to leaf. */
  private descend(key: number): Page[] {
    const path: Page[] = [];
    let id = this.frame(META).page.children[0];
    for (;;) {
      const p = copy(this.frame(id).page);
      path.push(p);
      if (p.kind === 'leaf') return path;
      id = p.children[p.keys.filter((k) => k <= key).length];
    }
  }

  /** Splits belong to the system, so rolling back a transaction never undoes them. */
  private splitLeaf(path: Page[]) {
    const changed: Page[] = [];
    const node = path.pop()!;
    const mid = Math.ceil(node.keys.length / 2);
    let right: Page = { id: this.nextPage++, lsn: 0, kind: 'leaf', keys: node.keys.slice(mid), children: [] };
    let up = right.keys[0];
    let left: Page = { ...node, keys: node.keys.slice(0, mid) };
    changed.push(left, right);
    for (;;) {
      const parent = path.pop();
      if (!parent) {
        const root: Page = { id: this.nextPage++, lsn: 0, kind: 'inner', keys: [up], children: [left.id, right.id] };
        const meta = copy(this.frame(META).page);
        meta.children = [root.id];
        changed.push(root, meta);
        break;
      }
      const at = parent.children.indexOf(left.id);
      parent.keys.splice(at, 0, up);
      parent.children.splice(at + 1, 0, right.id);
      if (parent.keys.length <= INNER_KEYS) { changed.push(parent); break; }
      const m = Math.floor(parent.keys.length / 2);
      up = parent.keys[m];
      right = { id: this.nextPage++, lsn: 0, kind: 'inner', keys: parent.keys.slice(m + 1), children: parent.children.slice(m + 1) };
      left = { ...parent, keys: parent.keys.slice(0, m), children: parent.children.slice(0, m + 1) };
      changed.push(left, right);
    }
    this.append(0, 'split', changed);
  }

  private undoInsert(txn: number, rec: LogRecord) {
    const leaf = this.descend(rec.key!).at(-1)!;
    leaf.keys = leaf.keys.filter((k) => k !== rec.key);
    this.append(txn, 'undo', [leaf], { key: rec.key, undoNext: rec.prev });
  }

  // ---- crash and recovery --------------------------------------------------
  crash() {
    this.pool.clear();
    this.log = this.log.filter((r) => r.lsn <= this.durable);
    this.active.clear();
    this.crashed = true;
  }

  /** Runs recovery one step at a time. Stopping part-way is another crash. */
  *recover(): Generator<RecoveryStep> {
    const at = (lsn: number) => this.log[lsn - 1]; // LSNs count from 1 with no gaps
    let start = 0;
    this.log.forEach((r, i) => { if (r.kind === 'checkpoint') start = i; });
    const from = this.log.slice(start);

    const losers = new Map<number, number>();
    for (const r of from) {
      r.active?.forEach((a) => losers.set(a.txn, a.last));
      if (r.txn) {
        if (r.kind === 'commit' || r.kind === 'end') losers.delete(r.txn);
        else losers.set(r.txn, r.lsn);
      }
      yield { phase: 'analysis', lsn: r.lsn, losers: [...losers.keys()] };
    }

    let redone = 0;
    for (const r of from) {
      const applied: number[] = [];
      for (const img of r.images) {
        if ((this.peek(img.id)?.lsn ?? -1) >= r.lsn) continue; // the page already has this change
        this.install(img);
        applied.push(img.id);
      }
      redone += applied.length;
      if (r.images.length) yield { phase: 'redo', lsn: r.lsn, applied };
    }
    for (const r of this.log) {
      this.nextTxn = Math.max(this.nextTxn, r.txn + 1);
      for (const img of r.images) this.nextPage = Math.max(this.nextPage, img.id + 1);
    }

    const all = [...losers.keys()];
    let undone = 0;
    for (const [txn, last] of losers) this.active.set(txn, { last, keys: [] });
    while (losers.size) {
      const [txn, lsn] = [...losers].sort((a, b) => b[1] - a[1])[0]; // newest change first
      const r = lsn ? at(lsn) : undefined;
      if (r?.kind === 'insert') {
        this.undoInsert(txn, r);
        undone++;
        yield { phase: 'undo', lsn: r.lsn, key: r.key! };
      }
      const next = r?.kind === 'undo' ? r.undoNext! : r?.prev ?? 0;
      if (next) losers.set(txn, next);
      else {
        this.append(txn, 'end');
        this.active.delete(txn);
        losers.delete(txn);
      }
    }
    this.flushLog();
    this.crashed = false;
    yield { phase: 'done', losers: all, redone, undone };
  }

  /** Every key in order, following the tree. */
  keys(id = this.root): number[] {
    const p = this.peek(id);
    if (!p) throw new Error(`page ${id} is missing`);
    return p.kind === 'leaf' ? [...p.keys] : p.children.flatMap((c) => this.keys(c));
  }
}
