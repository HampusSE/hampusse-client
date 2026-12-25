// Fit the native minimap's own marker to verified world-space ownership.
// This is a display calibration, not evidence that the whole map is streamed.
function createMapCalibration(getOwnCells) {
  const canvas = document.querySelector('#minimap-canvas'),
    ctx = canvas?.getContext('2d');
  if (!ctx) return { read: () => null, dispose() {} };
  const original = ctx.arc;
  let samples = [],
    bounds = null;
  function fit(axis) {
    const n = samples.length,
      mx = samples.reduce((s, p) => s + p[axis], 0) / n,
      my = samples.reduce((s, p) => s + p[axis + 2], 0) / n;
    const den = samples.reduce((s, p) => s + (p[axis] - mx) ** 2, 0);
    if (den < 10000) return null;
    const slope = samples.reduce((s, p) => s + (p[axis] - mx) * (p[axis + 2] - my), 0) / den,
      offset = my - slope * mx;
    if (!(slope > 0)) return null;
    const min = -offset / slope,
      max = (1 - offset) / slope;
    if (
      max - min < 1000 ||
      max - min > 1000000 ||
      Math.abs(min) > 1000000 ||
      Math.abs(max) > 1000000
    )
      return null;
    if (samples.some((p) => Math.abs(p[axis] * slope + offset - p[axis + 2]) > 0.00015))
      return null;
    return { min, max };
  }
  const wrapped = function (x, y, r, ...rest) {
    try {
      if (r === 6 && canvas.width > 0 && canvas.height > 0) {
        const own = getOwnCells();
        if (own?.length) {
          const wx = own.reduce((s, c) => s + c.x, 0) / own.length,
            wy = own.reduce((s, c) => s + c.y, 0) / own.length;
          const m = ctx.getTransform(),
            px = (m.a * x + m.c * y + m.e) / canvas.width,
            py = (m.b * x + m.d * y + m.f) / canvas.height;
          if ([wx, wy, px, py].every(Number.isFinite) && px >= 0 && px <= 1 && py >= 0 && py <= 1) {
            if (bounds) {
              const ex = (wx - bounds.minX) / (bounds.maxX - bounds.minX),
                ey = (wy - bounds.minY) / (bounds.maxY - bounds.minY);
              if (Math.abs(ex - px) > 0.002 || Math.abs(ey - py) > 0.002) {
                bounds = null;
                samples = [];
              }
            }
            if (
              !samples.length ||
              Math.hypot(wx - samples.at(-1)[0], wy - samples.at(-1)[1]) > 20
            ) {
              samples.push([wx, wy, px, py]);
              if (samples.length > 80) samples.shift();
            }
            if (samples.length >= 12) {
              const fx = fit(0),
                fy = fit(1);
              if (fx && fy)
                bounds = {
                  minX: fx.min,
                  maxX: fx.max,
                  minY: fy.min,
                  maxY: fy.max,
                  source: 'native-minimap-calibration',
                };
            }
          }
        }
      }
    } catch {}
    return Reflect.apply(original, this, [x, y, r, ...rest]);
  };
  ctx.arc = wrapped;
  return {
    read: () => bounds,
    dispose() {
      if (ctx.arc === wrapped) ctx.arc = original;
    },
  };
}
export { createMapCalibration };
