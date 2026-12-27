<script lang="ts">
  import { onMount } from 'svelte';
  import { LEAF_KEYS, META, StorageEngine, type RecoveryStep } from '../lib/storage';
  import { commitBus } from '../lib/bus';
  import { rng } from '../lib/rng';

  const LIMIT = 30, CELL = 38, LEAF_W = CELL * LEAF_KEYS, GAP = 18, ROW = 104;

  let rand = rng(42);
  const put = (e: StorageEngine, key: number) => { const t = e.begin(); e.insert(t, key); e.commit(t); };
  function start() {
    const e = new StorageEngine();
    [412, 158, 730, 291, 865, 533].forEach((k) => put(e, k));
    e.checkpoint();
    [377, 604, 219].forEach((k) => put(e, k));
    return e;
  }
  let engine = start();
  let version = $state(0);
  let open = $state<number | null>(null);
  let recovering = $state(false);
  let at = $state<{ phase: string; lsn: number } | null>(null);
  let note = $state<{ text: string; tone: string }>({ text: 'Nine committed keys. Try inserting one without committing, then pull the plug.', tone: '' });
  let waiting: number[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  interface Box { id: number; x: number; y: number; w: number; keys: { key: number; loose: boolean }[]; leaf: boolean; state: 'dirty' | 'clean' | 'cold' | 'lost' }

  const view = $derived.by(() => {
    version;
    const committed = new Set(engine.log.filter((r) => r.kind === 'commit').map((r) => r.txn));
    const owner = new Map<number, number>();
    for (const r of engine.log) if (r.kind === 'insert') owner.set(r.key!, r.txn);

    const boxes: Box[] = [];
    const edges: { x1: number; y1: number; x2: number; y2: number }[] = [];
    let cursor = 0, depth = 0;
    const place = (id: number, level: number): number => {
      const p = engine.peek(id);
      depth = Math.max(depth, level);
      const y = level * ROW;
      if (!p || p.kind === 'leaf') {
        const x = cursor;
        cursor += LEAF_W + GAP;
        boxes.push({ id, x, y, w: LEAF_W, leaf: true, state: !p ? 'lost' : stateOf(id), keys: (p?.keys ?? []).map((key) => ({ key, loose: !committed.has(owner.get(key)!) })) });
        return x + LEAF_W / 2;
      }
      const mids = p.children.map((c) => place(c, level + 1));
      const w = Math.max(CELL * 2, p.keys.length * CELL);
      const mid = (mids[0] + mids.at(-1)!) / 2;
      boxes.push({ id, x: mid - w / 2, y, w, leaf: false, state: stateOf(id), keys: p.keys.map((key) => ({ key, loose: false })) });
      mids.forEach((m, i) => edges.push({ x1: mid - w / 2 + (w * (i + 0.5)) / mids.length, y1: y + CELL, x2: m, y2: y + ROW }));
      return mid;
    };
    place(engine.root, 0);
    return {
      boxes, edges, width: cursor - GAP, height: depth * ROW + CELL + 26,
      keys: engine.crashed ? 0 : engine.keys().length,
      crashed: engine.crashed,
      log: engine.log.slice(-14).map((r) => ({ lsn: r.lsn, kind: r.kind, key: r.key, txn: r.txn, safe: r.lsn <= engine.durable })),
      earlier: Math.max(0, engine.log.length - 14),
      pool: Array.from({ length: engine.poolSize }, (_, i) => { const f = [...engine.pool.values()].sort((a, b) => a.page.id - b.page.id)[i]; return f && { id: f.page.id, dirty: f.dirty }; }),
    };
  });

  function stateOf(id: number): Box['state'] {
    const f = engine.pool.get(id);
    return f ? (f.dirty ? 'dirty' : 'clean') : 'cold';
  }
  const stateText = { dirty: 'changed in memory', clean: 'in memory and on disk', cold: 'on disk only', lost: 'missing' };
  const kindText: Record<string, string> = { begin: 'begin', insert: 'insert', split: 'split page', commit: 'commit', undo: 'undo', end: 'end', checkpoint: 'checkpoint' };

  function freshKey() {
    const have = new Set(engine.keys());
    let k = 0;
    do k = 100 + Math.floor(rand() * 900); while (have.has(k));
    return k;
  }
  const splits = () => engine.log.filter((r) => r.kind === 'split').length;

  function insert(key = freshKey(), source = '') {
    if (engine.keys().includes(key)) return;
    const before = splits();
    put(engine, key);
    note = { text: `${source}Key ${key} is committed: its log records are on disk, though the page isn’t yet.${splits() > before ? ' The page was full, so it split.' : ''}`, tone: 'commit' };
    version++;
  }
  function insertLoose() {
    const key = freshKey();
    open ??= engine.begin();
    engine.insert(open, key);
    note = { text: `Key ${key} is in the tree, but transaction ${open} hasn’t committed.`, tone: 'flight' };
    version++;
  }
  function commitOpen() {
    if (open === null) return;
    engine.commit(open);
    note = { text: `Transaction ${open} is committed. Its log records reached disk.`, tone: 'commit' };
    open = null;
    version++;
  }
  function checkpoint() {
    engine.checkpoint();
    note = { text: 'Every changed page is on disk. The next recovery starts from here.', tone: '' };
    version++;
  }
  function crash() {
    const lost = engine.log.length - engine.durable;
    engine.crash();
    open = null;
    note = { text: `Power is gone, and memory with it. ${lost ? `${lost} log ${lost === 1 ? 'record' : 'records'} never reached disk. ` : ''}This is what the disk remembers.`, tone: 'fail' };
    version++;
  }
  function recover() {
    recovering = true;
    const steps = engine.recover();
    const next = () => {
      const { value, done } = steps.next() as IteratorResult<RecoveryStep>;
      if (done) return;
      if (value.phase === 'done') {
        recovering = false;
        at = null;
        const n = value.undone;
        note = { text: `Recovered. ${value.redone} page ${value.redone === 1 ? 'change' : 'changes'} replayed and ${n} uncommitted ${n === 1 ? 'key' : 'keys'} rolled back. Every committed key is here.`, tone: 'commit' };
        version++;
        const queued = waiting;
        waiting = [];
        queued.forEach(fromCluster);
        return;
      }
      at = { phase: value.phase, lsn: value.lsn };
      note = value.phase === 'analysis'
        ? { text: `Analysis: reading record ${value.lsn}. ${value.losers.length ? `Transaction ${value.losers.join(', ')} has no commit yet.` : 'Nothing is unfinished so far.'}`, tone: '' }
        : value.phase === 'redo'
          ? { text: `Redo: record ${value.lsn}. ${value.applied.length ? `Rebuilt page ${value.applied.join(', ')}.` : 'The page on disk already has it.'}`, tone: 'flight' }
          : { text: `Undo: removing key ${value.key}, which was never committed.`, tone: 'fail' };
      version++;
      timer = setTimeout(next, value.phase === 'analysis' ? 170 : value.phase === 'redo' ? 330 : 900);
    };
    next();
  }
  function reset() {
    clearTimeout(timer);
    engine = start();
    rand = rng(Date.now());
    open = null; recovering = false; at = null; waiting = [];
    note = { text: 'Fresh database, nine committed keys.', tone: '' };
    version++;
  }
  function fromCluster(write: number) {
    if (engine.crashed || recovering) { waiting.push(write); return; }
    if (engine.keys().length >= LIMIT) return;
    insert(100 + ((write * 337) % 900), `Write ${write} arrived from the cluster. `);
  }
  onMount(() => {
    const off = commitBus.on(fromCluster);
    return () => { off(); clearTimeout(timer); };
  });
  const full = $derived(view.keys >= LIMIT);
</script>

<div class="lab">
  <div class="controls">
    {#if view.crashed || recovering}
      <button class="button primary" disabled={recovering} onclick={recover}>{recovering ? 'Recovering' : 'Start recovery'}</button>
    {:else}
      <button class="button primary" disabled={full} onclick={() => insert()}>Insert a key</button>
      <button class="button" disabled={full} onclick={insertLoose}>Insert without committing</button>
      {#if open !== null}<button class="button" onclick={commitOpen}>Commit it</button>{/if}
      <button class="button" onclick={checkpoint}>Checkpoint</button>
      <button class="button danger" onclick={crash}>Pull the plug</button>
    {/if}
    <button class="button" onclick={reset}>Reset</button>
  </div>
  <p class="note {note.tone}" aria-live={recovering ? 'off' : 'polite'}>{full ? 'The tree is as large as this demo draws. Reset to start again.' : note.text}</p>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="tree" class:dead={view.crashed && !recovering} tabindex="0" role="region" aria-label="B+ tree, scrolls sideways when wide">
    <svg viewBox="-2 -2 {view.width + 4} {view.height + 4}" style="width:{view.width + 4}px" role="img" aria-label="B+ tree with {view.boxes.length} pages">
      {#each view.edges as e}<path class="edge" d="M{e.x1} {e.y1}C{e.x1} {e.y1 + 32} {e.x2} {e.y2 - 32} {e.x2} {e.y2}" />{/each}
      {#each view.boxes as b (b.id)}
        <g class="page {b.state}" style="transform:translate({b.x}px,{b.y}px)">
          <rect class="box" width={b.w} height={CELL} rx="5" />
          {#each b.keys as k, i (k.key)}
            {#if b.leaf}<rect class="slot" class:loose={k.loose} x={i * CELL + 2} y="2" width={CELL - 4} height={CELL - 4} rx="3" />{/if}
            <text x={i * CELL + CELL / 2 + (b.leaf ? 0 : (b.w - b.keys.length * CELL) / 2)} y={CELL / 2 + 5} class:onslot={b.leaf}>{k.key}</text>
          {/each}
          <text class="tag" class:beside={!b.leaf} x={b.leaf ? b.w / 2 : b.w + 10} y={b.leaf ? CELL + 18 : CELL / 2 + 5}>{b.leaf ? `page ${b.id}, ${{ dirty: 'changed', clean: 'in memory', cold: 'on disk', lost: 'missing' }[b.state]}` : `page ${b.id}`}</text>
        </g>
      {/each}
    </svg>
  </div>

  <div class="below">
    <div>
      <h3>Buffer pool</h3>
      <ul class="pool">
        {#each view.pool as f}
          <li class={f ? (f.dirty ? 'dirty' : 'clean') : ''} title={f ? stateText[f.dirty ? 'dirty' : 'clean'] : 'Empty frame'}>{f ? (f.id === META ? 'root ptr' : `page ${f.id}`) : ''}</li>
        {/each}
      </ul>
      <p class="hint">Eight pages of memory. <span class="f">Amber</span> pages have changes the disk hasn’t seen.</p>
    </div>
    <div>
      <h3>Write-ahead log</h3>
      <ol class="wal">
        {#if view.earlier}<li class="more">{view.earlier} earlier</li>{/if}
        {#each view.log as r (r.lsn)}
          <li class:safe={r.safe} class:now={at?.lsn === r.lsn}><b>{r.lsn}</b> {kindText[r.kind]}{r.key !== undefined ? ` ${r.key}` : ''}</li>
        {/each}
      </ol>
      <p class="hint"><span class="c">Green</span> records are on disk. <span class="f">Amber</span> ones would die in a crash.</p>
    </div>
  </div>
</div>

<style>
  .lab { margin-top: 3rem; }
  .controls { display: flex; flex-wrap: wrap; gap: .6rem; }
  .note { margin-block: 1.25rem; min-height: 3.2em; font-weight: 560; max-width: 75ch; }
  .note.commit, .c { color: var(--commit); }
  .note.flight, .f { color: var(--flight); }
  .note.fail { color: var(--fail); }
  .tree { background: var(--sunk); border-radius: 14px; padding: 1.75rem 1.5rem 1.25rem; overflow-x: auto; min-height: 17rem; }
  .tree svg { display: block; margin-inline: auto; flex: none; overflow: visible; }
  .edge { fill: none; stroke: #40585d; stroke-width: 1.5; }
  .page { transition: transform .35s cubic-bezier(.2, .8, .2, 1); }
  .box { fill: var(--raised); stroke: #4a6469; stroke-width: 1.5; }
  .page.dirty .box { stroke: var(--flight); }
  .page.cold .box { stroke-dasharray: 4 4; }
  .page.lost .box { fill: none; stroke: var(--fail); stroke-dasharray: 4 4; }
  .slot { fill: var(--commit); }
  .slot.loose { fill: var(--flight); }
  .dead .slot { opacity: .8; }
  text { fill: var(--text); text-anchor: middle; font: 600 14px var(--mono); }
  text.onslot { fill: #06200f; }
  .tag { font: 400 13px 'Archivo Variable', sans-serif; fill: var(--muted); }
  .tag.beside { text-anchor: start; }
  .below { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: 2rem clamp(1.5rem, 4vw, 4rem); margin-top: 2rem; }
  .pool { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-top: .75rem; }
  .pool li { height: 2.5rem; display: grid; place-items: center; border-radius: 5px; border: 1px dashed var(--line); font-size: .875rem; }
  .pool .clean { border: 1px solid #4a6469; background: var(--raised); }
  .pool .dirty { border: 1px solid var(--flight); color: var(--flight); }
  .wal { display: flex; flex-wrap: wrap; gap: 6px; margin-top: .75rem; }
  .wal li { font: 500 .8125rem/1 var(--mono); padding: .6rem .55rem; border-radius: 5px; border: 1px dashed var(--flight); color: var(--flight); }
  .wal li b { opacity: .7; font-weight: 500; }
  .wal li.safe { border: 1px solid #2f6b4e; color: var(--commit); }
  .wal li.now { background: var(--text); border-color: var(--text); color: #0d1719; }
  .wal li.more { border-color: transparent; color: var(--muted); padding-inline: 0; }
  .hint { color: var(--muted); font-size: .9375rem; margin-top: .75rem; }
  @media (max-width: 52rem) { .below { grid-template-columns: minmax(0, 1fr); } .tree { padding-inline: 1rem; } .note { min-height: 6.4em; margin-bottom: .5rem; } }
</style>
