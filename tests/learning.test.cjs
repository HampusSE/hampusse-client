const test = require('node:test');
const assert = require('node:assert/strict');
const { Pilot } = require('../extension/decision/pilot.mjs');
const { SplitMemory, shotKey } = require('../extension/decision/learning.mjs');

const near = shotKey('Beta2', { distance: 1.6, reach: 2.35 });
const far = shotKey('Beta2', { distance: 2.2, reach: 2.35 });

function trial(memory, distance = 160, paired = false) {
  const pilot = new Pilot(memory);
  const piece = (id, x, radius, ownerId) => ({
    id,
    serverId: id,
    ownerId,
    isSelf: ownerId === 8,
    isPlayer: true,
    x,
    y: 0,
    vx: 0,
    vy: 0,
    radius,
  });
  const cells = [piece(1, 0, 100, 8), piece(2, distance, 40, 9)];
  const frame = {
    lobby: 'private test lobby',
    server: 'Beta2',
    limit: 384,
    obstacles: [],
    menu: false,
    matrix: [1, 0, 0, 1, 500, 250],
    width: 1000,
    height: 500,
  };
  const partner = piece(44, -320, 92, 42);
  const team = paired
    ? {
        local: cells[0],
        lead: partner,
        pieces: [partner],
        support: false,
        ally: 42,
        partyConfirmed: true,
        partner: { count: 1, cells: [partner], obstacles: [] },
        reserved: new Set(),
        turn: { key: 'rotation', phase: 'play' },
      }
    : null;
  let at = 1000;
  function tick(step = 75, patch = {}) {
    at += step;
    const state = {
      cells,
      alive: true,
      selfOwnerId: 8,
      observedAt: at,
      ownershipVerified: !patch.issue,
    };
    return pilot.update(
      state,
      {
        ...frame,
        cells,
        observedAt: at,
        networkAt: at,
        count: cells.filter((p) => p.isSelf).length,
        uncertain: paired,
        ...patch,
      },
      paired ? [42] : [],
      at,
      team,
    );
  }
  function launch() {
    let move;
    for (let i = 0; i < 6; i++) {
      move = tick();
      if (move.action === 'split') break;
    }
    assert.equal(move.action, 'split');
    pilot.sent(move, at);
    return move;
  }
  function split(gain, remove) {
    cells[0].radius = Math.sqrt(5000);
    cells.push(piece(3, distance, Math.sqrt(5000 + gain), 8));
    if (remove) cells.splice(1, 1);
  }
  return { pilot, cells, tick, launch, split, team };
}

test('split ranking is neutral until the third observation, bounded and reversible', () => {
  const memory = new SplitMemory();
  for (let i = 0; i < 1000; i++) {
    if (i < 3) assert.equal(memory.weight(near), 1);
    memory.record(near, true);
    assert(memory.weight(near) <= 1.28);
  }
  assert(memory.weight(near) > 1.2);
  for (let i = 0; i < 20; i++) memory.record(near, false);
  assert(memory.weight(near) < 1 && memory.weight(near) >= 0.72);
  for (const key of [
    far,
    shotKey('FFA', { distance: 1.55, reach: 2.1 }),
    shotKey('Beta2', { distance: 1.6, reach: 2.35, team: true }),
    shotKey('Beta2', { distance: 1.6, reach: 2.35, hops: 2 }),
    shotKey('Beta2', { distance: 1.6, reach: 2.35, burst: true }),
  ])
    assert.equal(memory.weight(key), 1);
});

test('one verified catch trains once across multiple packets, reloads and resets', () => {
  const saves = [];
  const memory = new SplitMemory(null, (v) => saves.push(v));
  const game = trial(memory);
  assert.equal(game.launch().outcome.shotKey, near);
  game.split(1600, true);
  for (let i = 0; i < 20; i++) game.tick();
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0].rows, [{ key: near, hits: 1, misses: 0, count: 1 }]);
  assert(!JSON.stringify(saves).includes('private test lobby'));
  game.pilot.reset();
  assert.deepEqual(memory.snapshot(), saves[0]);
  const restored = new SplitMemory(JSON.parse(JSON.stringify(saves[0])));
  assert.deepEqual(restored.snapshot(), saves[0]);
  restored.reset();
  assert.deepEqual(restored.snapshot(), new SplitMemory().snapshot());
});

test('a visible surviving target with no material gain counts as a miss', () => {
  const memory = new SplitMemory();
  const game = trial(memory);
  game.launch();
  game.split(0, false);
  game.tick(120);
  assert.equal(memory.snapshot().rows.length, 0);
  game.tick(660);
  assert.deepEqual(memory.snapshot().rows, [{ key: near, hits: 0, misses: 1, count: 1 }]);
});

test('inconclusive, interrupted or reset attacks never influence later games', () => {
  for (const reason of [
    'unsent',
    'no split',
    'target lost',
    'ambiguous gain',
    'target reused',
    'uncertain',
    'stale',
    'manual',
    'new lobby',
    'reset',
    'late',
    'disrupted',
    'extra split',
    'no network',
  ]) {
    const memory = new SplitMemory();
    const game = trial(memory);
    if (reason !== 'unsent') game.launch();
    else for (let i = 0; i < 5; i++) game.tick();
    if (reason !== 'no split')
      game.split(
        reason === 'ambiguous gain' ? 600 : reason === 'target lost' ? 0 : 1600,
        reason !== 'target reused',
      );
    if (reason === 'target reused') game.cells[1].ownerId = 11;
    if (reason === 'manual') game.pilot.suspend();
    if (reason === 'reset') memory.reset();
    if (reason === 'extra split') game.cells.push({ ...game.cells[1], id: 99, serverId: 99 });
    const patch = {
      uncertain: { allyUncertain: true },
      stale: { networkAt: 0 },
      disrupted: { disrupted: true },
      'new lobby': { lobby: 'different' },
      'no network': { networkAt: 1225 },
    };
    game.tick(reason === 'late' ? 1750 : 120, patch[reason]);
    game.tick(660, reason === 'no network' ? patch[reason] : {});
    assert.equal(memory.snapshot().rows.length, 0, reason);
  }
});

test('an adverse outer-range history adds just one fresh packet for a routine edge shot', () => {
  const memory = new SplitMemory();
  for (let i = 0; i < 20; i++) memory.record(far, false);
  const game = trial(memory, 229);
  game.tick();
  game.tick();
  assert.equal(game.tick().action, 'move');
  assert.equal(game.tick(15, { networkAt: 1225 }).action, 'move');
  assert.equal(game.tick().action, 'split');
  const normal = trial(memory, 160);
  normal.tick();
  normal.tick();
  assert.equal(normal.tick().action, 'split');
});

test('restoring local memory drops unexpected keys and invalid samples', () => {
  const invalid = [
    null,
    { key: '__proto__', hits: 1, misses: 0, count: 1 },
    { key: near, hits: 1, misses: -2, count: 1 },
    { key: near, hits: NaN, misses: 1, count: 1 },
    { key: near, hits: 1, misses: 0, count: 1.1 },
    { key: near, hits: 15, misses: 0, count: 20 },
  ];
  const memory = new SplitMemory({ version: 1, rows: invalid });
  memory.record('Beta2/player name', true);
  memory.record(near, 'success');
  assert.deepEqual(memory.snapshot().rows, []);
  assert.equal(memory.weight(near), 1);
  assert.equal(
    new SplitMemory({ version: 99, rows: [{ key: near, hits: 1, misses: 0, count: 1 }] }).snapshot()
      .rows.length,
    0,
  );
});

test('a brief HUD recount pauses movement and waits for verified cell IDs', () => {
  for (const [gap, expected] of [
    [85, 1],
    [240, 1],
    [470, 0],
  ]) {
    const memory = new SplitMemory();
    const game = trial(memory);
    game.launch();
    game.split(1600, true);
    const recount = game.tick(gap, {
      issue: 'Count 1/2',
      count: 2,
      selfOwnerId: 8,
      alive: true,
      ownershipSource: 'wasm-correlated-v1',
      networkAt: gap === 85 ? 1225 : 1225 + gap,
    });
    assert.equal(recount.action, 'wait');
    assert.equal(memory.snapshot().rows.length, 0);
    game.tick(100);
    game.tick(570);
    assert.equal(memory.snapshot().rows.length, expected);
  }
});

test('confirmed parties learn attack outcomes separately from solo shots and incoming feeds', () => {
  for (const incoming of [false, true]) {
    const memory = new SplitMemory();
    const game = trial(memory, 160, true);
    const shot = game.launch();
    assert.equal(
      shot.outcome.shotKey,
      shotKey('Beta2', { distance: 1.6, reach: 2.35, team: true }),
    );
    game.team.partner.incoming = incoming;
    game.split(1600, true);
    game.tick(200);
    game.tick(690);
    assert.equal(memory.snapshot().rows.length, incoming ? 0 : 1);
    assert.equal(memory.weight(near), 1);
  }
});

test('a changed server ID owner invalidates the whole observation even if that piece later vanishes', () => {
  const memory = new SplitMemory();
  const game = trial(memory);
  game.launch();
  game.split(1600, false);
  game.cells[1].ownerId = 999;
  game.tick(120);
  game.cells.splice(1, 1);
  game.tick(660);
  assert.deepEqual(memory.snapshot().rows, []);
});

test('late evidence with no timely launch packet cannot be assigned to an old tap', () => {
  const memory = new SplitMemory();
  const game = trial(memory);
  game.launch();
  game.split(1600, true);
  game.tick(800);
  assert.deepEqual(memory.snapshot().rows, []);
});
