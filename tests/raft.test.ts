import { describe, expect, it } from 'vitest';
import { Cluster } from '../src/lib/raft';
import { rng } from '../src/lib/rng';

const run = (c: Cluster, ms: number, check?: () => void) => {
  for (let t = 0; t < ms; t += 20) { c.tick(20); check?.(); }
};

describe('raft', () => {
  it('elects one leader and commits a write on every node', () => {
    const c = new Cluster(5, 7);
    run(c, 12000);
    expect(c.nodes.filter((n) => n.role === 'leader')).toHaveLength(1);
    const w = c.propose(c.leader())!;
    run(c, 4000);
    expect(c.writes.get(w)).toBe('committed');
    expect(c.nodes.every((n) => n.log.slice(0, n.commit).some((e) => e.write === w))).toBe(true);
  });

  it('survives losing its leader', () => {
    const c = new Cluster(5, 3);
    run(c, 12000);
    const w = c.propose(c.leader())!;
    run(c, 3000);
    const old = c.leader()!.id;
    c.crash(old);
    run(c, 15000);
    const next = c.leader()!;
    expect(next.id).not.toBe(old);
    expect(next.log.some((e) => e.write === w)).toBe(true);
  });

  it('cannot commit without a majority', () => {
    const c = new Cluster(5, 3);
    run(c, 12000);
    c.nodes.filter((n) => n.role !== 'leader').slice(0, 3).forEach((n) => c.crash(n.id));
    const w = c.propose(c.leader())!;
    run(c, 10000);
    expect(c.writes.get(w)).toBe('in flight');
  });

  it('replaces a stranded leader quickly enough to watch', () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const c = new Cluster(5, seed);
      while (!c.leader()) c.tick(20);
      run(c, 3000);
      const old = c.leader()!;
      c.split([old.id, (old.id + 1) % 5]);
      const from = c.now;
      while (!c.leader(0) && c.now - from < 60000) c.tick(20);
      times.push(c.now - from);
    }
    times.sort((a, b) => a - b);
    console.log('re-election ms: median', times[100], 'p95', times[190], 'max', times[199]);
    expect(times[100]).toBeLessThan(5000);
  });

  it('discards the minority side of a split and keeps the majority side', () => {
    const c = new Cluster(5, 11);
    run(c, 12000);
    const old = c.leader()!;
    c.split([old.id, (old.id + 1) % 5]);
    while (!c.leader(0)) c.tick(20);
    const stranded = c.propose(c.leader(1))!;
    const kept = c.propose(c.leader(0))!;
    run(c, 4000);
    expect(c.writes.get(stranded)).toBe('in flight');
    expect(c.writes.get(kept)).toBe('committed');
    c.heal();
    run(c, 15000);
    expect(c.writes.get(stranded)).toBe('discarded');
  });

  it('keeps its safety guarantees under random crashes and splits', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const c = new Cluster(5, seed);
      const rand = rng(seed * 977);
      const leaders = new Map<number, number>();
      const committed: string[] = [];
      c.onEvent = (e) => {
        if (e.kind !== 'leader') return;
        expect(leaders.has(e.term), `two leaders in term ${e.term}, seed ${seed}`).toBe(false);
        leaders.set(e.term, e.node);
        const log = c.nodes[e.node].log.map((x) => `${x.term}:${x.write}`);
        expect(log.slice(0, committed.length)).toEqual(committed); // leader completeness
      };
      const check = () => {
        for (const n of c.nodes) for (let i = 0; i < n.commit; i++) {
          const v = `${n.log[i].term}:${n.log[i].write}`;
          if (i === committed.length) committed.push(v);
          else if (committed[i] !== v) throw new Error(`committed entry ${i} changed, seed ${seed}`);
        }
      };
      for (let step = 0; step < 60; step++) {
        const r = rand();
        const id = Math.floor(rand() * 5);
        if (r < 0.45) c.propose(c.nodes.filter((n) => n.alive && n.role === 'leader').at(rand() < 0.5 ? 0 : -1));
        else if (r < 0.6) c.crash(id);
        else if (r < 0.8) c.restart(id);
        else if (r < 0.9) c.split([id, (id + 1 + Math.floor(rand() * 4)) % 5]);
        else c.heal();
        run(c, rand() * 2500, check);
      }
      c.heal();
      c.nodes.forEach((n) => c.restart(n.id));
      run(c, 30000, check);
      const w = c.propose(c.leader());
      run(c, 6000, check);
      expect(c.writes.get(w!), `no progress after healing, seed ${seed}`).toBe('committed');
    }
  });
});
