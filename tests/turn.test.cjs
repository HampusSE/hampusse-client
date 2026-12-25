const test = require('node:test');
const assert = require('node:assert/strict');
const { turn } = require('../extension/decision/driver.mjs');
const steer = (previous, at, degrees, options = {}) => {
  const r = (degrees * Math.PI) / 180;
  const aim = { x: 500 + 200 * Math.cos(r), y: 300 + 200 * Math.sin(r) };
  return turn(previous, { aim, ...options }, { width: 1000, height: 600, observedAt: at });
};
test('a reversal turns progressively without braking through the centre', () => {
  let h = steer(null, 0, 0);
  for (let i = 1; i <= 30; i++) {
    const next = steer(h, i * 16, 180);
    assert(next.angle >= h.angle && next.angle - h.angle <= 0.289);
    assert(Math.abs(next.radius - 200) < 0.01);
    h = next;
  }
  assert(h.aim.x < 301);
});
test('wraps around 180 degrees and follows the same arc at different refresh rates', () => {
  const start = steer(null, 0, 179);
  assert(steer(start, 16, -179).angle > start.angle);
  const final = (dt) => {
    let h = steer(null, 0, 0);
    for (let at = dt; at <= 96; at += dt) h = steer(h, at, 50);
    return h.angle;
  };
  assert(Math.abs(final(16) - final(32)) < 1e-6);
});
test('danger, exact split aim and a stale previous heading take effect immediately', () => {
  const start = steer(null, 0, 0);
  for (const opts of [{ urgent: true }, { action: 'split' }])
    assert.equal(steer(start, 16, 180, opts).aim.x, 300);
  assert.equal(steer(start, 300, 180).aim.x, 300);
  assert(steer(start, 16, 45, { precise: true }).angle > steer(start, 16, 45).angle);
});
