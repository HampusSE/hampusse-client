const test = require('node:test');
const assert = require('node:assert/strict');
const { Pilot } = require('../extension/decision/pilot.mjs');
const { readMode } = require('../extension/decision/mode.mjs');
const { SplitMemory, shotKey } = require('../extension/decision/learning.mjs');
const { simulate, random, scene } = require('../tools/simulate-auto.cjs');

const servers = ['Beta2', 'Duel', 'FFA', 'Megasplit'];

test('paired trials are reproducible and the frozen model never trains on held-out packets', () => {
  const rows = simulate(641, 1);
  assert.deepEqual(rows, simulate(641, 1));
  assert.equal(rows.length, 16);
  assert.equal(
    rows.reduce((n, r) => n + r.trials, 0),
    2560,
  );
  assert(
    rows.some((r) => r.changed > 0),
    'the trained and untrained pilots always chose the same shot',
  );
  for (const r of rows) {
    assert(r.hits <= r.trials - r.frozenWaits && r.baseHits <= r.trials - r.baseWaits);
    assert(r.onlineHits <= r.trials - r.onlineWaits);
    assert(r.onlineGain >= 0 && r.onlineGain <= r.onlineHits * 0.25);
    assert(r.gain >= 0 && r.gain <= r.hits * 0.25);
    assert(r.baseGain >= 0 && r.baseGain <= r.baseHits * 0.25);
  }
  // Both directions of a repeatable range bias should be learnable. Include
  // misses and unconfirmed taps in the denominator to penalize inaction.
  for (const environment of ['short', 'dodge']) {
    const same = rows.filter((r) => r.training === environment && r.holdout === environment);
    assert(same.reduce((delta, r) => delta + r.onlineGain - r.baseGain, 0) > 0, environment);
  }
  // With identical training data, test outcomes cannot change the actions taken.
  for (const server of servers) {
    const paired = rows.filter((r) => r.server === server && r.training === 'short');
    assert.equal(paired.length, 2);
    assert.equal(paired[0].changed, paired[1].changed);
  }
});

function biased(frame, preferFar) {
  const {
    name,
    rules: { reach },
  } = readMode(frame);
  const memory = new SplitMemory();
  for (const far of [false, true]) {
    const key = shotKey(name, {
      distance: reach * (far ? 0.98 : 0.68),
      reach,
      hops: 1,
      burst: false,
      team: false,
    });
    for (let i = 0; i < 128; i++) memory.record(key, far === preferFar);
    assert(far === preferFar ? memory.weight(key) > 1 : memory.weight(key) < 1);
  }
  return memory;
}

function firstSplit(frame, cells, memory, allies = [], team = null) {
  const pilot = new Pilot(memory);
  for (let i = 0; i < 7; i++) {
    const now = 10000 + i * 70;
    const state = { cells, selfOwnerId: 1, alive: true, ownershipVerified: true, observedAt: now };
    const decision = pilot.update(
      state,
      { ...frame, cells, observedAt: now, networkAt: now },
      allies,
      now,
      team,
    );
    if (decision.action === 'split') return { decision, pilot, at: now };
  }
  return null;
}

test('even a maximally biased history cannot bypass a safety veto', () => {
  const rand = random(320176);
  for (const server of servers)
    for (const preferFar of [false, true]) {
      const memory = biased({ server, limit: 128 }, preferFar);
      const before = memory.snapshot();
      for (let i = 0; i < 24; i++) {
        const { frame, own, targets } = scene(rand, server, 'short');
        const cells = [own, ...targets.map((t) => t.cell)];
        assert(firstSplit(frame, cells, memory));
        for (const patch of [
          { ping: 300 },
          { uncertain: true },
          { disrupted: true },
          { menu: true },
          { limit: 1 },
          { mode: 'Teams' },
          { mode: 'Powerups' },
          { count: 2 },
          {
            obstacles: targets.map(({ cell: t }) => ({ x: t.x, y: t.y, radius: own.radius * 0.4 })),
          },
        ])
          assert.equal(
            firstSplit({ ...frame, ...patch }, cells, memory),
            null,
            JSON.stringify(patch),
          );
        assert.equal(firstSplit(frame, cells, memory, [2, 3]), null);
        const protectedCells = [own, ...targets.map((t) => ({ ...t.cell, protected: true }))];
        assert.equal(firstSplit(frame, protectedCells, memory), null);
      }
      assert.deepEqual(memory.snapshot(), before, 'unsent decisions changed the model');
    }
});

test('passing mass to an ally is independent of learned attack preferences', () => {
  const rand = random(307);
  for (let i = 0; i < 32; i++) {
    const { frame, own, targets } = scene(rand, 'Beta2', 'short');
    const angle = (i * Math.PI) / 16;
    const mate = {
      ...targets[0].cell,
      radius: 1.05 * own.radius,
      x: own.radius * 2.1 * Math.cos(angle),
      y: own.radius * 2.1 * Math.sin(angle),
    };
    const cells = [own, mate];
    const team = {
      ally: mate.ownerId,
      local: own,
      lead: mate,
      pieces: [mate],
      support: true,
      partyConfirmed: true,
      reserved: new Set(),
      partner: { cells, party: 'pair', count: 1, obstacles: [] },
    };
    Object.assign(frame, { party: 'pair', partyHash: 'pair', ping: 48 });
    const base = firstSplit(frame, cells, undefined, [mate.ownerId], team);
    assert(base?.decision.pass);
    for (const preferFar of [true, false]) {
      const memory = biased(frame, preferFar);
      const before = memory.snapshot();
      const { decision, pilot, at } = firstSplit(frame, cells, memory, [mate.ownerId], team);
      assert.deepEqual(decision, base.decision);
      assert.equal(at, base.at);
      pilot.sent(decision, at);
      const after = [
        { ...own, radius: own.radius / Math.SQRT2 },
        { ...mate, radius: Math.hypot(mate.radius, own.radius / Math.SQRT2) },
      ];
      const now = at + 800;
      pilot.update(
        { cells: after, alive: true, selfOwnerId: 1, ownershipVerified: true, observedAt: now },
        { ...frame, cells: after, observedAt: now, networkAt: now },
        [mate.ownerId],
        now,
        {
          ...team,
          lead: after[1],
          pieces: [after[1]],
          local: after[0],
          partner: { ...team.partner, cells: after },
        },
      );
      assert.deepEqual(memory.snapshot(), before);
    }
  }
});
