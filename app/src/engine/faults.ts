// Test-only fault injection (T14). Active only when PMGT_FAULTS=1 (set by the Vitest configs).
export type FaultPoint = 'after_change_before_outbox' | 'after_change_before_audit';

const armed = new Set<FaultPoint>();

export const faults = {
  failOnce(point: FaultPoint) {
    if (process.env.PMGT_FAULTS === '1') armed.add(point);
  },
  hit(point: FaultPoint) {
    if (armed.delete(point)) throw new Error(`injected test fault at ${point}`);
  },
};
