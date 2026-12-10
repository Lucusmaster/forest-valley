export function createShadowDepthWarmup(renderer, scene, camera, light, enabled, extraMasks = []) {
  const work = enabled && renderer.shadowMap.enabled
    ? renderer.createValleyDepthWarmup?.(scene, camera, light, extraMasks)
    : null;
  const queued = new Set();
  let timer, cursor, releaseInitial, disposed = false, started = false;
  let initialWaitMs = 0, slices = 0, cpuMs = 0, maxSliceMs = 0;
  let timeout = false;

  function run() {
    timer = undefined;
    if (disposed) return;
    const start = performance.now();
    const budget = releaseInitial ? 4 : 2;
    while (performance.now() - start < budget) {
      if (!cursor) {
        const root = queued.values().next().value;
        if (!root) break;
        queued.delete(root);
        cursor = work.collect(root);
      }
      if (cursor.next().done) cursor = undefined;
    }
    let ready = false;
    if (!cursor && !queued.size) {
      do {
        const before = work.stats().ready;
        ready = work.poll();
        if (ready || work.stats().ready === before) break;
      } while (performance.now() - start < budget);
    }
    const elapsed = performance.now() - start;
    slices++;
    cpuMs += elapsed;
    maxSliceMs = Math.max(maxSliceMs, elapsed);
    if (ready && releaseInitial) releaseInitial(false);
    if ((!ready || queued.size || cursor) && !renderer.getContext().isContextLost()) {
      timer = setTimeout(run, releaseInitial ? 0 : 12);
    }
  }

  function queue(root) {
    if (!work || !started || disposed || renderer.getContext().isContextLost()) return;
    if (!queued.has(scene)) queued.add(root);
    if (timer === undefined) timer = setTimeout(run, 0);
  }

  return {
    enabled: Boolean(work),
    async beforeFirstFrame() {
      if (!work || started) return;
      started = true;
      const start = performance.now();
      await new Promise(resolve => {
        const deadline = setTimeout(() => releaseInitial?.(true), 600);
        releaseInitial = hitDeadline => {
          clearTimeout(deadline);
          releaseInitial = undefined;
          timeout = hitDeadline;
          resolve();
        };
        queue(scene);
      });
      initialWaitMs = performance.now() - start;
    },
    queue,
    stats: () => ({ enabled: Boolean(work), initialWaitMs, timeout, slices, cpuMs, maxSliceMs, ...work?.stats() }),
    dispose() {
      disposed = true;
      clearTimeout(timer);
      releaseInitial?.(false);
      work?.dispose();
    },
  };
}
