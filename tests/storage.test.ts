import { describe, expect, it } from 'vitest';
import { INNER_KEYS, LEAF_KEYS, StorageEngine } from '../src/lib/storage';
import { rng } from '../src/lib/rng';

const recover = (e: StorageEngine) => [...e.recover()].at(-1)!;
const put = (e: StorageEngine, key: number) => { const t = e.begin(); e.insert(t, key); e.commit(t); };

function checkTree(e: StorageEngine, id = e.root, lo = -Infinity, hi = Infinity): number {
  const p = e.peek(id)!;
  expect(p.keys).toEqual([...p.keys].sort((a, b) => a - b));
  expect(p.keys.every((k) => k >= lo && k < hi)).toBe(true);
  expect(p.keys.length).toBeLessThanOrEqual(p.kind === 'leaf' ? LEAF_KEYS : INNER_KEYS);
  if (p.kind === 'leaf') return 1;
  expect(p.children).toHaveLength(p.keys.length + 1);
  const depths = p.children.map((c, i) => checkTree(e, c, p.keys[i - 1] ?? lo, p.keys[i] ?? hi));
  expect(new Set(depths).size).toBe(1);
  return depths[0] + 1;
}

describe('storage engine', () => {
  it('keeps a balanced tree in key order', () => {
    const e = new StorageEngine();
    const keys = Array.from({ length: 200 }, (_, i) => (i * 73) % 211);
    keys.forEach((k) => put(e, k));
    expect(e.keys()).toEqual([...keys].sort((a, b) => a - b));
    checkTree(e);
  });

  it('keeps committed keys and removes uncommitted ones after a crash', () => {
    const e = new StorageEngine();
    [10, 20, 30, 40].forEach((k) => put(e, k));
    const open = e.begin();
    e.insert(open, 25);
    put(e, 50); // this commit forces the open transaction's records to disk too
    e.crash();
    expect(e.disk.get(1)!.keys).toEqual([]); // no-force: the commits never wrote a page
    expect(recover(e)).toMatchObject({ phase: 'done', losers: [open], undone: 1 });
    expect(e.keys()).toEqual([10, 20, 30, 40, 50]);
  });

  it('starts redo from the last checkpoint', () => {
    const e = new StorageEngine();
    for (let k = 0; k < 20; k++) put(e, k);
    e.checkpoint();
    put(e, 0.5); // lands in a half-empty leaf, so it changes one page
    e.crash();
    expect(recover(e)).toMatchObject({ redone: 1 });
    expect(e.keys()).toHaveLength(21);
  });

  it('recovers exactly the committed keys under random crashes, including during recovery', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rand = rng(seed);
      const e = new StorageEngine(5 + Math.floor(rand() * 5));
      const committed = new Set<number>();
      const open = new Map<number, number[]>();
      for (let step = 0; step < 150; step++) {
        const r = rand();
        const pick = [...open.keys()][Math.floor(rand() * open.size)];
        if (r < 0.15 && open.size < 3) open.set(e.begin(), []);
        else if (r < 0.7 && pick) {
          const key = Math.floor(rand() * 500);
          if (e.insert(pick, key)) open.get(pick)!.push(key);
        } else if (r < 0.88 && pick) {
          e.commit(pick);
          open.get(pick)!.forEach((k) => committed.add(k));
          open.delete(pick);
        } else if (r < 0.93) e.checkpoint();
        else if (r > 0.96) {
          e.crash();
          open.clear();
          while (rand() < 0.5) {
            const steps = e.recover();
            for (let i = Math.floor(rand() * 40); i > 0; i--) if (steps.next().done) break;
            e.crash();
          }
          recover(e);
          expect(e.keys(), `seed ${seed}`).toEqual([...committed].sort((a, b) => a - b));
          checkTree(e);
        }
      }
    }
  });
});
