const NANO_TO_MILLI = 1e-6;
const MAX_PENDING = 4;

function chipName(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const full = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const wrapped = full.match(/^ANGLE \([^,]+, (.+), [^,]*\)$/);
  return (wrapped ? wrapped[1] : full)
    .replace(/\(R\)|\(TM\)|\(0x[0-9a-f]+\)|Direct3D.*$|OpenGL.*$/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

export function createGraphicsProbe(gl) {
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const chip = chipName(gl);
  const free = [];
  const pending = [];
  let running = null;
  let total = 0;
  let count = 0;

  function collect() {
    const broken = gl.getParameter(timer.GPU_DISJOINT_EXT);
    while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const query = pending.shift();
      if (!broken) {
        total += gl.getQueryParameter(query, gl.QUERY_RESULT) * NANO_TO_MILLI;
        count += 1;
      }
      free.push(query);
    }
  }

  return {
    chip,
    begin() {
      if (!timer) return;
      collect();
      if (pending.length >= MAX_PENDING) return;
      running = free.pop() || gl.createQuery();
      gl.beginQuery(timer.TIME_ELAPSED_EXT, running);
    },
    end() {
      if (!running) return;
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      pending.push(running);
      running = null;
    },
    take() {
      const average = count ? total / count : null;
      total = 0;
      count = 0;
      return average;
    }
  };
}
