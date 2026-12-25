// Compare decision cost for two players with the same 24 nearby targets.
// Extra cells are distant. No rendering, browser input or network time here.
// Repeat a fixed decision without committing a split to keep the workload stable.
const { Pilot } = require('../extension/decision/pilot.mjs');
const { pairing } = require('../extension/decision/team.mjs');
function trial(count) {
  const scene = [];
  const add = (ownerId, x, y, radius) =>
    scene.push({
      ownerId,
      serverId: scene.length + 1,
      id: scene.length + 1,
      x,
      y,
      radius,
      isPlayer: true,
      vx: 0,
      vy: 0,
    });
  add(1, 0, 0, 100);
  add(2, 210, 0, 100);
  for (let i = 0; i < 12; i++) {
    const a = (i - 5.5) * 0.12;
    for (let dir of [1, -1])
      add(3 + i, (dir === 1 ? 210 : 0) + dir * 300 * Math.cos(a), 300 * Math.sin(a), 34);
  }
  while (scene.length < count)
    add(100 + scene.length, 1600 + scene.length * 4, 850 + (scene.length % 35) * 6, 20);
  const players = [0, 1].map((index) => {
    const cells = scene.map((c) => ({ ...c, isSelf: c.ownerId === index + 1 }));
    const state = {
      alive: true,
      ownershipVerified: true,
      selfVerified: true,
      selfOwnerId: index + 1,
      cells,
    };
    const frame = {
      cells,
      menu: false,
      count: 1,
      server: 'Beta2',
      partyHash: 'a',
      lobby: 'beta',
      limit: 384,
      obstacles: [],
      width: 1200,
      height: 600,
      matrix: [0.6, 0, 0, 0.6, 600, 300],
      ping: 45,
      spawnedAt: 1000,
      mass: 4000,
    };
    return {
      state,
      frame,
      index,
      auto: true,
      teammate: index === 1,
      tracker: { store: { read: () => state }, radarSnapshot: frame },
      driver: { pilot: new Pilot() },
    };
  });
  const elapsed = [];
  let shots = 0;
  for (let i = 0; i < 130; i++) {
    const now = 1000 + i * 40;
    for (const p of players) p.state.observedAt = p.frame.observedAt = p.frame.networkAt = now;
    const start = performance.now();
    for (const p of players) {
      const t = pairing(p, players[1 - p.index], now);
      const move = p.driver.pilot.update(p.state, p.frame, [2 - p.index], now, t);
      if (move.action === 'split') shots++;
    }
    if (i >= 30) elapsed.push(performance.now() - start);
  }
  elapsed.sort((a, b) => a - b);
  console.log(
    'cells',
    count,
    'paired ms median',
    elapsed[50].toFixed(2),
    'p95',
    elapsed[94].toFixed(2),
    'split recommendations',
    shots,
  );
}
for (const count of [60, 384, 1000]) trial(count);
