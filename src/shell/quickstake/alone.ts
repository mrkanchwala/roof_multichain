// One tab at a time (B66 review F2): two open /stake pages must never both send, or both stake, the same money.

/** Runs `job` while no other tab runs one for this pool; else OTHER_TAB, with nothing started. A browser without locks
 *  just runs it: every step still reads the saved progress first (flow.ts). */
export async function alone<T>(pool: string, job: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return job();
  return navigator.locks.request(`roof-quick-stake:${pool}`, { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error("OTHER_TAB");
    return job();
  }) as Promise<T>;
}
