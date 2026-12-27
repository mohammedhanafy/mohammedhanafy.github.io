import { rng } from './rng';

export type Role = 'follower' | 'candidate' | 'leader';
/** `write` is null for the empty entry a new leader appends to commit older terms. */
export interface Entry { term: number; write: number | null }

export interface RaftNode {
  id: number;
  alive: boolean;
  role: Role;
  // Survives a crash:
  term: number;
  votedFor: number | null;
  log: Entry[];
  // Lost in a crash:
  commit: number; // number of committed entries this node knows about
  votes: Set<number>;
  next: number[];
  match: number[];
  electionAt: number;
  heartbeatAt: number;
}

type Body =
  | { kind: 'vote?'; lastLen: number; lastTerm: number }
  | { kind: 'vote'; granted: boolean }
  | { kind: 'append?'; prevLen: number; prevTerm: number; entries: Entry[]; commit: number }
  | { kind: 'append'; ok: boolean; match: number };

export type Message = Body & { id: number; from: number; to: number; term: number; sentAt: number; arriveAt: number };
export type WriteStatus = 'in flight' | 'committed' | 'discarded';
export type RaftEvent =
  | { kind: 'election'; node: number; term: number }
  | { kind: 'leader'; node: number; term: number; votes: number }
  | { kind: 'committed'; write: number; node: number }
  | { kind: 'discarded'; write: number }
  | { kind: 'stepdown'; node: number; term: number };

export const TIMING = { latency: [200, 380], election: [1900, 4900], heartbeat: 700 } as const;

export class Cluster {
  now = 0;
  nodes: RaftNode[];
  messages: Message[] = [];
  /** Which side of a split each node is on. All zero means a healthy network. */
  side: number[];
  writes = new Map<number, WriteStatus>();
  onEvent: (e: RaftEvent) => void = () => {};
  private rand: () => number;
  private msgId = 0;
  private lastWrite = 0;

  constructor(readonly size = 5, seed = 1) {
    this.rand = rng(seed);
    this.side = Array(size).fill(0);
    this.nodes = Array.from({ length: size }, (_, id) => ({
      id, alive: true, role: 'follower' as Role, term: 0, votedFor: null, log: [], commit: 0,
      votes: new Set<number>(), next: Array(size).fill(0), match: Array(size).fill(0),
      electionAt: this.electionDeadline(), heartbeatAt: 0,
    }));
  }

  get majority() { return Math.floor(this.size / 2) + 1; }
  get isSplit() { return this.side.some((s) => s !== this.side[0]); }

  /** The newest live leader, optionally on one side of a split. */
  leader(side?: number): RaftNode | undefined {
    return this.nodes
      .filter((n) => n.alive && n.role === 'leader' && (side === undefined || this.side[n.id] === side))
      .sort((a, b) => b.term - a.term)[0];
  }

  /** Append a client write to a leader's log. Returns its number, or null if that node can't take it. */
  propose(node: RaftNode | undefined): number | null {
    if (!node || !node.alive || node.role !== 'leader') return null;
    const write = ++this.lastWrite;
    node.log.push({ term: node.term, write });
    this.writes.set(write, 'in flight');
    this.replicate(node);
    return write;
  }

  crash(id: number) {
    const n = this.nodes[id];
    n.alive = false;
    n.role = 'follower';
    n.commit = 0;
    n.votes.clear();
    this.messages = this.messages.filter((m) => m.from !== id && m.to !== id);
  }

  restart(id: number) {
    const n = this.nodes[id];
    if (n.alive) return;
    n.alive = true;
    n.electionAt = this.electionDeadline();
  }

  split(minority: number[]) {
    this.side = this.nodes.map((n) => (minority.includes(n.id) ? 1 : 0));
    this.messages = this.messages.filter((m) => this.side[m.from] === this.side[m.to]);
  }

  heal() { this.side.fill(0); }

  tick(ms: number) {
    this.now += ms;
    const due = this.messages.filter((m) => m.arriveAt <= this.now).sort((a, b) => a.arriveAt - b.arriveAt);
    this.messages = this.messages.filter((m) => m.arriveAt > this.now);
    for (const m of due) if (this.nodes[m.to].alive) this.receive(this.nodes[m.to], m);
    for (const n of this.nodes) {
      if (!n.alive) continue;
      if (n.role === 'leader') {
        if (this.now >= n.heartbeatAt) this.replicate(n);
      } else if (this.now >= n.electionAt) this.startElection(n);
    }
    this.findDiscarded();
  }

  private electionDeadline() {
    const [lo, hi] = TIMING.election;
    return this.now + lo + this.rand() * (hi - lo);
  }

  private send(from: RaftNode, to: number, body: Body) {
    if (this.side[from.id] !== this.side[to] || !this.nodes[to].alive) return;
    const [lo, hi] = TIMING.latency;
    this.messages.push({
      ...body, id: ++this.msgId, from: from.id, to, term: from.term,
      sentAt: this.now, arriveAt: this.now + lo + this.rand() * (hi - lo),
    });
  }

  private others(n: RaftNode) { return this.nodes.filter((o) => o.id !== n.id).map((o) => o.id); }

  private startElection(n: RaftNode) {
    n.role = 'candidate';
    n.term++;
    n.votedFor = n.id;
    n.votes = new Set([n.id]);
    n.electionAt = this.electionDeadline();
    this.onEvent({ kind: 'election', node: n.id, term: n.term });
    const lastTerm = n.log.at(-1)?.term ?? 0;
    for (const to of this.others(n)) this.send(n, to, { kind: 'vote?', lastLen: n.log.length, lastTerm });
  }

  private becomeLeader(n: RaftNode) {
    n.role = 'leader';
    n.next = Array(this.size).fill(n.log.length);
    n.match = Array(this.size).fill(0);
    // An entry from its own term is what lets a leader commit entries from earlier terms.
    n.log.push({ term: n.term, write: null });
    this.onEvent({ kind: 'leader', node: n.id, term: n.term, votes: n.votes.size });
    this.replicate(n);
  }

  private replicate(n: RaftNode) {
    n.heartbeatAt = this.now + TIMING.heartbeat;
    for (const to of this.others(n)) {
      const prevLen = n.next[to];
      this.send(n, to, {
        kind: 'append?', prevLen, prevTerm: n.log[prevLen - 1]?.term ?? 0,
        entries: n.log.slice(prevLen), commit: n.commit,
      });
    }
  }

  private receive(n: RaftNode, m: Message) {
    if (m.term > n.term) {
      if (n.role === 'leader') this.onEvent({ kind: 'stepdown', node: n.id, term: m.term });
      if (n.role !== 'follower') n.electionAt = this.electionDeadline();
      n.term = m.term;
      n.votedFor = null;
      n.role = 'follower';
    }
    switch (m.kind) {
      case 'vote?': {
        const myTerm = n.log.at(-1)?.term ?? 0;
        const upToDate = m.lastTerm > myTerm || (m.lastTerm === myTerm && m.lastLen >= n.log.length);
        const granted = m.term === n.term && upToDate && (n.votedFor === null || n.votedFor === m.from);
        if (granted) {
          n.votedFor = m.from;
          n.electionAt = this.electionDeadline();
        }
        return this.send(n, m.from, { kind: 'vote', granted });
      }
      case 'vote':
        if (n.role !== 'candidate' || m.term !== n.term || !m.granted) return;
        n.votes.add(m.from);
        if (n.votes.size >= this.majority) this.becomeLeader(n);
        return;
      case 'append?': {
        if (m.term < n.term) return this.send(n, m.from, { kind: 'append', ok: false, match: 0 });
        n.role = 'follower';
        n.electionAt = this.electionDeadline();
        const fits = m.prevLen === 0 || n.log[m.prevLen - 1]?.term === m.prevTerm;
        if (!fits) return this.send(n, m.from, { kind: 'append', ok: false, match: Math.min(n.log.length, m.prevLen - 1) });
        m.entries.forEach((e, i) => {
          const at = m.prevLen + i;
          if (n.log[at] && n.log[at].term !== e.term) n.log.length = at; // conflicting tail is dropped
          if (!n.log[at]) n.log[at] = e;
        });
        const match = m.prevLen + m.entries.length;
        this.advance(n, Math.min(m.commit, match));
        return this.send(n, m.from, { kind: 'append', ok: true, match });
      }
      case 'append':
        if (n.role !== 'leader' || m.term !== n.term) return;
        if (!m.ok) {
          n.next[m.from] = Math.max(n.match[m.from], Math.min(m.match, n.next[m.from] - 1));
          return;
        }
        n.match[m.from] = Math.max(n.match[m.from], m.match);
        n.next[m.from] = Math.max(n.next[m.from], m.match);
        for (let len = n.log.length; len > n.commit; len--) {
          if (n.log[len - 1].term !== n.term) break; // older terms are never committed by counting
          const copies = 1 + this.others(n).filter((o) => n.match[o] >= len).length;
          if (copies >= this.majority) { this.advance(n, len); break; }
        }
    }
  }

  private advance(n: RaftNode, commit: number) {
    for (let i = n.commit; i < commit; i++) {
      const { write } = n.log[i];
      if (write !== null && this.writes.get(write) !== 'committed') {
        this.writes.set(write, 'committed');
        this.onEvent({ kind: 'committed', write, node: n.id });
      }
    }
    n.commit = Math.max(n.commit, commit);
  }

  /** A write is gone only when no log holds it, not even one on a crashed node's disk or on the wire. */
  private findDiscarded() {
    for (const [write, status] of this.writes) {
      if (status !== 'in flight') continue;
      const has = (log: Entry[]) => log.some((e) => e.write === write);
      if (this.nodes.some((n) => has(n.log))) continue;
      if (this.messages.some((m) => m.kind === 'append?' && has(m.entries))) continue;
      this.writes.set(write, 'discarded');
      this.onEvent({ kind: 'discarded', write });
    }
  }
}
