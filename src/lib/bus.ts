/** Carries writes committed in the Raft lab down to the storage lab. */
type Listener = (write: number) => void;
const listeners = new Set<Listener>();
export const commitBus = {
  emit: (write: number) => listeners.forEach((l) => l(write)),
  on(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
};
