const assert = require('node:assert/strict');
const test = require('node:test');
const { Pilot } = require('../extension/decision/pilot.mjs');

// Sweep the same tactical positions around the camera. This tests decisions, not server physics.
function run(server, angle, scale, scenario) {
  const pilot = new Pilot();
  const dx = Math.cos(angle),
    dy = Math.sin(angle);
  const cell = (id, dist, radius) => ({
    id,
    serverId: id,
    ownerId: id,
    isPlayer: true,
    isSelf: id === 1,
    x: dx * dist,
    y: dy * dist,
    radius,
    vx: 0,
    vy: 0,
  });
  const cells = [cell(1, 0, 100), cell(2, 155, 38)],
    obstacles = [];
  if (scenario === 'threat') cells.push(cell(3, 350, 170));
  if (scenario === 'lane') obstacles.push({ x: 215 * dx, y: 215 * dy, radius: 55 });
  if (scenario === 'bait') cells.push(cell(3, 310, 95));
  if (scenario === 'fleeing') {
    cells[1].vx = 1100 * dx;
    cells[1].vy = 1100 * dy;
  }
  const s = { cells, alive: true, selfOwnerId: 1, ownershipVerified: true };
  const frame = {
    server,
    lobby: 'fixture',
    limit: server === 'Beta2' ? 384 : 16,
    count: 1,
    menu: false,
    obstacles,
    width: 1440,
    height: 900,
    matrix: [scale, 0, 0, scale, 720, 450],
  };
  let splits = 0,
    retreat = false;
  for (let i = 0; i < 14; i++) {
    const now = (s.observedAt = frame.observedAt = frame.networkAt = 1000 + i * 90);
    const d = pilot.update(s, frame, [], now);
    if (d.action === 'wait') continue;
    assert(d.aim.x >= 0 && d.aim.x < 1440 && d.aim.y >= 0 && d.aim.y < 900);
    if (d.action === 'split') {
      splits++;
      assert(
        Math.abs(d.aim.x - 720 - dx * 155 * scale) < 0.001 &&
          Math.abs(d.aim.y - 450 - dy * 155 * scale) < 0.001,
      );
      pilot.sent(d, now);
    }
    if (d.reason === 'Escaping' && (d.aim.x - 720) * dx + (d.aim.y - 450) * dy < 0) retreat = true;
  }
  const name = [server, angle, scale, scenario].join(' ');
  assert.equal(splits, scenario === 'clear' ? 1 : 0, name);
  if (scenario === 'threat') assert(retreat, name);
}
for (const mode of ['Beta2', 'FFA', '1v1', 'Megasplit']) {
  test(mode + ' • 480 tactical sequences at different angles and zoom levels', () => {
    for (let i = 0; i < 32; i++)
      for (const scale of [0.08, 0.65, 2.4])
        for (const situation of ['clear', 'lane', 'bait', 'threat', 'fleeing'])
          run(mode, (i * Math.PI) / 16, scale, situation);
  });
}
