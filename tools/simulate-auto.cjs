// Run with Node 24: node tools/simulate-auto.cjs [seed] [replicates]
// Compare the baseline, a restored snapshot and continued learning on the
// same synthetic scenes. Start each shot with fresh tactics and keep only
// the learning state between attempts. No server or browser is involved.
const assert = require('node:assert/strict');
const { Pilot } = require('../extension/decision/pilot.mjs');
const { readMode } = require('../extension/decision/mode.mjs');
const { SplitMemory } = require('../extension/decision/learning.mjs');
const { CellStore } = require('../extension/tracking/cell-store.mjs');

const servers = ['Beta2', 'FFA', 'Duel', 'Megasplit'];
const trainCount = 80;
const testCount = 160;

function random(seed) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

function cell(id, x, y, radius, ownerId = id) {
  return {
    id,
    ownerId,
    serverId: id,
    isSelf: ownerId === 1,
    isPlayer: true,
    x,
    y,
    radius,
    vx: 0,
    vy: 0,
  };
}

// Draw a fixed set of hidden parameters up front, even if a condition won't
// use all of them. This keeps the same scene stream across the scenarios.
function scene(rand, server, condition) {
  const scale = 0.35 + rand() * 0.85;
  const frame = {
    server,
    limit: server === 'Beta2' || server === 'Megasplit' ? 128 : 16,
    ping: Math.floor(12 + rand() * 140),
    width: 1600,
    height: 1000,
    matrix: [scale, 0, 0, scale, 800, 500],
    count: 1,
    lobby: 'practice',
    menu: false,
    obstacles: [],
  };
  const { rules } = readMode(frame);
  const radius = 72 + rand() * 75;
  const own = cell(1, 0, 0, radius);
  const heading = rand() * Math.PI * 2;
  const reducedReach = 0.7 + rand() * 0.24;
  const travel = rules.reach * radius * (condition === 'short' ? reducedReach : 1.04);
  const flight = 0.1 + rand() * 0.1 + frame.ping / 2000;
  const targets = [2, 3].map((id, i) => {
    const angle = heading + i * (1.7 + 2.8 * rand());
    const range = 1.3 + rand() * (rules.reach * 0.98 - 1.3);
    const target = cell(
      id,
      radius * range * Math.cos(angle),
      radius * range * Math.sin(angle),
      radius * (0.3 + rand() * 0.2),
    );
    // In the dodge scenario close targets are more evasive. In the neutral
    // scenario the chance of dodging is independent of distance.
    const escape = condition === 'dodge' ? Math.min(1, 2.5 * (1 - range / rules.reach)) : 0.12;
    const speed = radius * (rand() - 0.5) * 1.7;
    const vx = -Math.sin(angle) * speed;
    const vy = Math.cos(angle) * speed;
    const dodge = rand();
    const wander = 0.3 * rand();
    const lateral = radius * Math.sign(speed) * (dodge < escape ? 0.75 : wander);
    return { cell: target, vx, vy, lateral };
  });
  return { frame, targets, own, travel, flight };
}

// Score the actual aim against a moving target at the end of the flight.
// The judge has no access to the pilot's memory, weights or intended range.
function caught(aim, frame, prey, lateral, radius, travel, flight) {
  const [scale, , , , cx, cy] = frame.matrix;
  const dx = (aim.x - cx) / scale,
    dy = (aim.y - cy) / scale;
  const length = Math.hypot(dx, dy);
  assert(length > 0 && Number.isFinite(length));
  const x = prey.x + prey.vx * flight;
  const y = prey.y + prey.vy * flight;
  const along = (dx * x + dy * y) / length;
  const across = (dx * y - dy * x) / length + lateral;
  return along > 0 && along <= travel && Math.abs(across) + prey.radius * 0.5 < radius / Math.SQRT2;
}

function play({ frame, targets, own, travel, flight }, memory, train, number) {
  const pilot = new Pilot(memory);
  const store = new CellStore();
  const cells = [own, ...targets.map((t) => t.cell)];
  let now = 10000 + number * 3000;
  // Rendering and network updates have separate clocks. A repeated packet
  // must not count as another confirmation of a marginal shot.
  const packetMs = 35 + (frame.ping % 60);
  function tick(step) {
    now += step;
    const snapshot = {
      ...frame,
      cells,
      alive: true,
      count: cells.filter((c) => c.isSelf).length,
      selfOwnerId: own.ownerId,
      ownershipSource: 'wasm-correlated-v1',
      ownershipVerified: true,
      selfVerified: true,
      networkAt: Math.floor((now - 8) / packetMs) * packetMs,
      observedAt: now - 4,
    };
    assert(store.update(snapshot, now));
    return pilot.update(store.read(now), snapshot, [], now);
  }
  let decision;
  for (let i = 0; i < 6; i++) {
    for (const [j, { cell, vx, vy }] of targets.entries()) {
      const t = (i + 1) * 0.075 - 0.44;
      cells[j + 1] = { ...cell, x: cell.x + vx * t, y: cell.y + vy * t, vx, vy };
    }
    decision = tick(75);
    if (decision.action === 'split') break;
  }
  // Two nearly equal moving targets can alternate priority. If neither clears
  // the confirmation gate within 450 ms, count the opportunity as zero gain.
  if (decision.action !== 'split') return { target: null, hit: false, gain: 0 };
  const index = targets.findIndex((t) => t.cell.id === decision.serverId);
  assert(index >= 0);
  const prey = cells[index + 1];
  const hit = caught(decision.aim, frame, prey, targets[index].lateral, own.radius, travel, flight);
  if (train) {
    // Account for the driver's final aim check before dispatch.
    pilot.sent(decision, now + 15);
    const half = own.radius ** 2 / 2;
    const tip = cell(
      4,
      prey.x,
      prey.y,
      Math.sqrt(half + (hit ? prey.radius ** 2 : 0)),
      own.ownerId,
    );
    cells[0] = { ...own, radius: Math.sqrt(half) };
    cells.push(tip);
    if (hit) cells.splice(cells.indexOf(prey), 1);
    for (let i = 0; i < 10; i++) tick(80);
  }
  return { target: prey.id, hit, gain: hit ? (prey.radius / own.radius) ** 2 : 0 };
}

function experiment(seed, server, trainOn, testOn) {
  const rand = random(seed);
  const memory = new SplitMemory();
  let shots = 0;
  for (let i = 0; i < trainCount; i++) {
    if (play(scene(rand, server, trainOn), memory, true, i).target) shots++;
  }
  const learned = JSON.parse(JSON.stringify(memory.snapshot()));
  const restored = new SplitMemory(learned);
  assert.equal(
    learned.rows.reduce((n, r) => n + r.count, 0),
    shots,
    'expected one resolved outcome per shot',
  );
  const online = new SplitMemory(learned);
  const totals = {
    shots,
    trials: 0,
    changed: 0,
    baseWaits: 0,
    frozenWaits: 0,
    onlineWaits: 0,
    baseHits: 0,
    hits: 0,
    onlineHits: 0,
    baseGain: 0,
    gain: 0,
    onlineGain: 0,
  };
  for (let i = 0; i < testCount; i++) {
    const sample = scene(rand, server, testOn);
    const base = play(sample, undefined, false, i + trainCount);
    const result = play(sample, restored, false, i + trainCount);
    const live = play(sample, online, true, i + trainCount);
    totals.trials++;
    totals.changed += Number(base.target !== result.target);
    totals.baseWaits += Number(!base.target);
    totals.frozenWaits += Number(!result.target);
    totals.onlineWaits += Number(!live.target);
    totals.baseHits += Number(base.hit);
    totals.hits += Number(result.hit);
    totals.onlineHits += Number(live.hit);
    totals.baseGain += base.gain;
    totals.gain += result.gain;
    totals.onlineGain += live.gain;
  }
  assert.deepEqual(restored.snapshot(), learned, 'holdout leaked into training');
  assert.equal(
    online.snapshot().rows.reduce((n, r) => n + r.count, 0),
    shots + totals.trials - totals.onlineWaits,
  );
  return totals;
}

function simulate(seed = 37127, replicates = 24) {
  assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'expected a uint32 seed');
  assert(
    Number.isSafeInteger(replicates) && replicates >= 1 && replicates <= 1000,
    'expected 1–1000 replicates',
  );
  const rows = [];
  for (const [training, holdout] of [
    ['short', 'short'],
    ['dodge', 'dodge'],
    ['neutral', 'neutral'],
    ['short', 'dodge'],
  ]) {
    for (const [index, server] of servers.entries()) {
      const row = { training, holdout, server };
      for (let i = 0; i < replicates; i++) {
        const run = experiment((seed + 4099 * i + index) >>> 0, server, training, holdout);
        for (const key of Object.keys(run)) row[key] = (row[key] || 0) + run[key];
      }
      rows.push(row);
    }
  }
  return rows;
}

if (require.main === module) {
  const seed = Number(process.argv[2] ?? 37127);
  const replicates = Number(process.argv[3] ?? 24);
  const rows = simulate(seed, replicates);
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0);
  const percent = (part, total) => +((100 * part) / total).toFixed(3);
  const trials = sum('trials');
  console.log(
    'Synthetic intercepts. Gain is captured mass divided by launch mass, including missed opportunities.',
  );
  console.log({
    seed,
    replicates,
    trainCount,
    testCount,
    trainingOpportunities: rows.length * replicates * trainCount,
    trainingShots: sum('shots'),
    comparisons: trials,
    onlineGainChangePct: percent(sum('onlineGain') - sum('baseGain'), sum('baseGain')),
  });
  const result = (hits, gain, waits) => ({
    catches: sum(hits),
    noShot: sum(waits),
    catchPct: percent(sum(hits), trials),
    gainPct: percent(sum(gain), trials),
  });
  console.table({
    baseline: result('baseHits', 'baseGain', 'baseWaits'),
    frozen: result('hits', 'gain', 'frozenWaits'),
    online: result('onlineHits', 'onlineGain', 'onlineWaits'),
  });
  console.table(
    rows.map((r) => ({
      training: r.training,
      holdout: r.holdout,
      server: r.server,
      trials: r.trials,
      baseHits: r.baseHits,
      frozenHits: r.hits,
      onlineHits: r.onlineHits,
      baseGainPct: percent(r.baseGain, r.trials),
      frozenGainPct: percent(r.gain, r.trials),
      onlineGainPct: percent(r.onlineGain, r.trials),
    })),
  );
}
module.exports = { simulate, random, scene };
