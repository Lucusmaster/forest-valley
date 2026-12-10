const PASSES = ["main", "reflection", "shadow", "gtao", "post", "foreground"];
const QUERY_LIMIT = 96;

function summarize(values) {
  if (!values.length) return null;
  const ordered = values.sort((a, b) => a - b);
  const percentile = p => ordered[Math.ceil(ordered.length * p) - 1];
  const total = ordered.reduce((sum, value) => sum + value, 0);
  return {
    samples: ordered.length,
    mean: total / ordered.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    max: ordered.at(-1),
    total,
  };
}

// TIME_ELAPSED_EXT allows one active query. Pause the enclosing pass around
// Three's internal shadow render and sum the resulting non-overlapping spans.
export function createRenderProfiler(renderer, now = () => performance.now()) {
  const gl = renderer.getContext();
  const info = renderer.info;
  const rows = [], pending = [];
  let ext, shadowMap, originalShadowRender;
  let active = false, seen = 0, limit = 180, step = 1, dropped = 0, disjoint = 0;
  let row, span, tickStart, tickRow;
  let started = false;

  function clearQueries() {
    for (const item of pending) {
      item.pass.gpuValid = false;
      gl.deleteQuery(item.query);
    }
    pending.length = 0;
  }

  function poll() {
    if (!pending.length) return;
    if (gl.isContextLost() || gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      disjoint++;
      clearQueries();
      return;
    }
    let consumed = 0;
    for (const item of pending) {
      if (!gl.getQueryParameter(item.query, gl.QUERY_RESULT_AVAILABLE)) break;
      item.pass.gpuMs += gl.getQueryParameter(item.query, gl.QUERY_RESULT) / 1e6;
      item.pass.pending--;
      gl.deleteQuery(item.query);
      consumed++;
    }
    if (consumed) pending.splice(0, consumed);
  }

  function beginPass(name) {
    const pass = row.passes[name] ??= { cpuMs: 0, gpuMs: 0, gpuValid: Boolean(ext), pending: 0, calls: 0, triangles: 0 };
    let query = null;
    if (pass.gpuValid && pending.length < QUERY_LIMIT && !gl.isContextLost()) {
      query = gl.createQuery();
      if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    }
    if (!query && pass.gpuValid) {
      pass.gpuValid = false;
      dropped++;
    }
    span = { name, pass, query, start: now(), calls: info.render.calls, triangles: info.render.triangles };
  }

  function endPass() {
    if (!span) return;
    const { pass, query, start, calls, triangles } = span;
    span = null;
    pass.cpuMs += now() - start;
    pass.calls += info.render.calls - calls;
    pass.triangles += info.render.triangles - triangles;
    if (query) {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pass.pending++;
      pending.push({ query, pass });
    }
  }

  function timedShadowRender(lights, scene, camera) {
    const parent = span?.name;
    if (!parent || !this.enabled || (!this.autoUpdate && !this.needsUpdate) ||
        !lights.some(light => light.shadow?.autoUpdate || light.shadow?.needsUpdate)) {
      return originalShadowRender.call(this, lights, scene, camera);
    }
    endPass();
    beginPass("shadow");
    try {
      return originalShadowRender.call(this, lights, scene, camera);
    } finally {
      endPass();
      beginPass(parent);
    }
  }

  function stop() {
    active = false;
    if (shadowMap?.render === timedShadowRender) shadowMap.render = originalShadowRender;
  }

  function snapshot({ includeFrames = false } = {}) {
    poll();
    const passes = {};
    for (const name of PASSES) {
      const samples = rows.flatMap(frame => frame.passes[name] ? [frame.passes[name]] : []);
      const gpu = summarize(samples.filter(pass => pass.gpuValid && !pass.pending).map(pass => pass.gpuMs));
      passes[name] = {
        runs: samples.length,
        cpuMs: summarize(samples.map(pass => pass.cpuMs)),
        gpuMs: gpu,
        gpuMeanPerSampledFrameMs: gpu && gpu.samples === samples.length ? gpu.total / rows.length : null,
        drawCalls: summarize(samples.map(pass => pass.calls)),
        triangles: summarize(samples.map(pass => pass.triangles)),
      };
    }
    return {
      state: active ? "recording" : pending.length ? "draining" : started ? "complete" : "idle",
      framesSeen: seen,
      framesSampled: rows.length,
      realmFramesSampled: rows.filter(frame => frame.inRealm).length,
      sampleEvery: step,
      gpuTimerAvailable: Boolean(ext),
      pendingGpuQueries: pending.length,
      droppedGpuSpans: dropped,
      disjointEvents: disjoint,
      frameIntervalMs: summarize(rows.flatMap(frame => frame.frameMs > 0 ? [frame.frameMs] : [])),
      renderCpuMs: summarize(rows.map(frame => frame.cpuMs)),
      renderGpuMs: summarize(rows.flatMap(frame => {
        const spans = Object.values(frame.passes);
        return spans.length && spans.every(pass => pass.gpuValid && !pass.pending)
          ? [spans.reduce((total, pass) => total + pass.gpuMs, 0)] : [];
      })),
      tickCpuMs: summarize(rows.flatMap(frame => frame.tickMs == null ? [] : [frame.tickMs])),
      programs: info.programs?.length ?? null,
      drawCalls: summarize(rows.map(frame => frame.calls)),
      triangles: summarize(rows.map(frame => frame.triangles)),
      passes,
      ...(includeFrames && {
        frames: rows.map(frame => ({
          start: frame.start,
          frameMs: frame.frameMs,
          tickCpuMs: frame.tickMs ?? null,
          renderCpuMs: frame.cpuMs,
          passes: Object.fromEntries(Object.entries(frame.passes).map(([name, pass]) => [name, {
            cpuMs: pass.cpuMs,
            gpuMs: pass.gpuValid && !pass.pending ? pass.gpuMs : null,
            calls: pass.calls,
            triangles: pass.triangles,
          }])),
        })),
      }),
    };
  }

  return {
    get active() { return active; },
    start({ frames = 180, sampleEvery = 1 } = {}) {
      stop();
      clearQueries();
      rows.length = 0;
      seen = dropped = disjoint = 0;
      limit = Number.isFinite(frames) ? Math.max(1, Math.min(1800, Math.trunc(frames))) : 180;
      step = Number.isFinite(sampleEvery) ? Math.max(1, Math.min(60, Math.trunc(sampleEvery))) : 1;
      ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
      shadowMap = renderer.shadowMap;
      originalShadowRender = shadowMap.render;
      shadowMap.render = timedShadowRender;
      started = active = true;
      return snapshot();
    },
    stop() {
      stop();
      return snapshot();
    },
    snapshot,
    beginTick() {
      tickStart = now();
    },
    endTick() {
      if (tickRow) tickRow.tickMs = now() - tickStart;
      tickStart = tickRow = undefined;
    },
    beginFrame(frameMs, inRealm) {
      poll();
      if (!active) return null;
      const sample = seen++ % step === 0;
      if (sample) {
        row = { frameMs, inRealm, start: now(), passes: {} };
        return this;
      }
      if (seen >= limit) stop();
      return null;
    },
    endFrame() {
      if (span) endPass();
      row.cpuMs = now() - row.start;
      row.calls = row.triangles = 0;
      for (const pass of Object.values(row.passes)) {
        row.calls += pass.calls;
        row.triangles += pass.triangles;
      }
      if (tickStart !== undefined) tickRow = row;
      rows.push(row);
      row = null;
      if (seen >= limit) stop();
    },
    beginPass,
    endPass,
    dispose() {
      stop();
      clearQueries();
    },
  };
}
