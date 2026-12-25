const test = require('node:test');
const assert = require('node:assert/strict');
const { Pilot } = require('../extension/decision/pilot.mjs');
const { Driver } = require('../extension/decision/driver.mjs');

function game() {
  const pilot = new Pilot();
  const self = {
    id: 1,
    serverId: 1,
    isPlayer: true,
    ownerId: 12,
    isSelf: true,
    radius: 100,
    x: 0,
    y: 0,
  };
  const mate = {
    id: 2,
    serverId: 2,
    isPlayer: true,
    ownerId: 28,
    isSelf: false,
    radius: 105,
    x: 210,
    y: 0,
  };
  const state = { cells: [self, mate], alive: true, ownershipVerified: true, selfOwnerId: 12 };
  const f = {
    lobby: 'EU',
    server: 'Beta2',
    partyHash: 'a',
    party: 'a',
    count: 1,
    limit: 128,
    menu: false,
    width: 1200,
    height: 600,
    matrix: [1, 0, 0, 1, 600, 300],
    obstacles: [],
    ...state,
  };
  const team = {
    ally: 28,
    local: self,
    lead: mate,
    pieces: [mate],
    support: true,
    partyConfirmed: true,
    reserved: new Set(),
    partner: { cells: [self, mate], party: 'a', count: 1, obstacles: [] },
  };
  let now = 1000;
  function step(fresh = true) {
    now += 40;
    state.observedAt = f.observedAt = now;
    if (fresh) f.networkAt = now;
    return pilot.update(state, f, [28], now, team);
  }
  return { pilot, f, state, team, self, mate, step };
}
test('pass requires three separate packets; a miss suppresses repeat transfers', () => {
  const { pilot, step, f } = game();
  step();
  step();
  step();
  assert.equal(step(false).action, 'move');
  const pass = step();
  assert.equal(pass.action, 'split');
  assert.equal(pass.pass, true);
  assert.deepEqual(pass.aim, { x: 810, y: 300 });
  pilot.sent(pass, f.observedAt);
  for (let i = 0; i < 100; i++) assert.notEqual(step().action, 'split');
});
test('a confirmed transfer allows a follow-up after recovery', () => {
  const { pilot, step, self, mate, f } = game();
  step();
  step();
  step();
  const first = step();
  pilot.sent(first, f.observedAt);
  self.radius = 71;
  mate.radius = 127;
  for (let i = 0; i < 26; i++) assert.notEqual(step().action, 'split');
  assert(pilot.lastPassAt > 0);
  assert(Array.from({ length: 6 }, () => step()).some((r) => r.pass && r.action === 'split'));
});
test('the receiving player holds position and does not split back', () => {
  const { team, step, mate } = game();
  mate.radius = 95;
  team.support = false;
  step();
  for (let i = 0; i < 8; i++) assert.equal(step().reason, 'Receiving mass');
});
test('an uncertain pair, hazard, small receiver or disabled mode vetoes passes', () => {
  for (const change of [
    ({ team }) => (team.partyConfirmed = false),
    ({ team }) => (team.partner.party = 'b'),
    ({ team }) => (team.partner.busy = true),
    ({ team }) => (team.partner.cells = []),
    ({ team }) => team.partner.obstacles.push({ x: 130, y: 5, radius: 70 }),
    ({ mate }) => (mate.radius = 80),
    ({ f }) => (f.allyUncertain = true),
    ({ f }) => (f.mode = 'Teams'),
    ({ f }) => (f.limit = 1),
    ({ f }) => (f.ping = 300),
    ({ f }) => (f.disrupted = true),
    ({ team }) => team.partner.cells.push({ serverId: 7, x: 240, y: 70, radius: 90 }),
  ]) {
    const g = game();
    change(g);
    for (let i = 0; i < 6; i++) assert.notEqual(g.step().action, 'split');
  }
});
for (const privateParty of [true, false]) {
  test(
    privateParty
      ? 'four-piece private pass rechecks membership before tapping Space'
      : 'public pass rechecks the party code before tapping Space',
    async () => {
      for (const changed of [false, true]) {
        const { team, state, f } = privateParty ? fourPieces() : game();
        if (privateParty) {
          team.privateParty = true;
          f.inParty = true;
          f.party = f.partyHash = team.partner.party = null;
        }
        const keys = [];
        const tracker = {
          store: { read: () => state },
          radarSnapshot: f,
          allies: [28],
          team,
          sameLobby: () => true,
        };
        const driver = new Driver(
          {
            async move() {
              return true;
            },
            async read() {
              return privateParty
                ? { ...f, inParty: !changed }
                : { ...f, party: changed ? 'new' : 'a' };
            },
            async space(down) {
              keys.push(down);
            },
          },
          tracker,
          () => true,
          () => {},
          (owner, frame, result) => owner === 28 && result.pass,
        );
        for (let i = 0; i < 4; i++) {
          state.observedAt = f.observedAt = f.networkAt = Date.now() - 120 + i * 30;
          await driver.tick();
        }
        driver.pause(true);
        assert.deepEqual(keys, changed ? [] : [true, false]);
      }
    },
  );
}

test('partial ownership allows rejoining but vetoes passes and attacks', () => {
  for (const partial of ['local', 'peer']) {
    const { state, team, step, mate } = game();
    mate.x = 850;
    if (partial === 'local') {
      state.ownershipVerified = false;
      state.selfVerified = true;
    } else team.movementOnly = true;
    step();
    assert.equal(step().reason, 'Rejoining');
    mate.x = 210;
    for (let i = 0; i < 8; i++) assert.equal(step().action, 'move');
  }
});

function fourPieces() {
  const g = game();
  const { self, team, f, state } = g;
  team.consolidate = true;
  f.count = 4;
  self.y = 45;
  for (const [id, x, y] of [
    [3, 0, -45],
    [4, -50, 60],
    [5, -50, -60],
  ]) {
    const piece = { ...self, id, serverId: id, x, y };
    team.partner.cells.push({ ...piece });
    state.cells.push(piece);
  }
  return g;
}
test('four pieces consolidate with one key and count total donor mass', () => {
  const { step, team, state, mate, f, pilot } = fourPieces();
  step();
  step();
  step();
  const first = step();
  assert.equal(first.action, 'split');
  assert.equal(first.outcome.mass, 40000);
  pilot.sent(first, f.observedAt);
  for (const piece of state.cells.filter((c) => c.isSelf)) {
    piece.radius = 71;
    piece.x = -20;
    Object.assign(
      team.partner.cells.find((c) => c.id === piece.id),
      piece,
    );
  }
  mate.radius = 176;
  for (let i = 0; i < 26; i++) assert.notEqual(step().action, 'split');
  assert(pilot.lastPassAt > 0);
  assert(Array.from({ length: 6 }, () => step()).some((r) => r.pass && r.action === 'split'));
});
test('a straggler, approaching threat, piece cap or missing second view cancels the group pass', () => {
  for (const change of [
    (g) => g.team.partner.cells.pop(),
    (g) => (g.team.partner.cells[3].x -= 40),
    (g) => g.team.partner.cells.push({ serverId: 90, x: 1200, y: 0, vx: -3200, radius: 100 }),
    (g) => (g.f.limit = 7),
    (g) => (g.state.cells[3].x = -540),
    (g) => g.team.partner.obstacles.push({ x: -290, y: 0, radius: 55 }),
  ]) {
    const g = fourPieces();
    change(g);
    for (let i = 0; i < 6; i++) assert.notEqual(g.step().action, 'split');
  }
});

test('receiver waits for the launched pieces unless danger arrives', () => {
  const { team, mate, step, state } = game();
  mate.radius = 95;
  team.support = false;
  team.partner.incoming = true;
  step();
  const hold = step();
  assert.equal(hold.reason, 'Receiving mass');
  assert.deepEqual(hold.aim, { x: 600, y: 300 });
  state.cells.push({ ...mate, id: 9, serverId: 9, ownerId: 9, radius: 180, x: -230 });
  assert.equal(step().reason, 'Escaping');
});

test('a different receiver piece cannot confirm the previous pass', () => {
  const { step, f, pilot, mate, self } = game();
  step();
  step();
  step();
  pilot.sent(step(), f.observedAt);
  self.radius = 71;
  mate.radius = 127;
  mate.serverId = 53;
  for (let n = 0; n < 40; n++) assert.notEqual(step().action, 'split');
  assert.equal(pilot.lastPassAt, 0);
});

test('the final rapid pass check ignores distant changes but protects both ends', async () => {
  for (const [label, change, allowed] of [
    ['far player left', () => {}, true],
    ['player near P1', (s, c) => s.cells.push({ ...c, x: 350 }), false],
    ['virus near P2', (s) => s.obstacles.push({ id: 56, x: -120, y: 0, radius: 35 }), false],
    ['P1 split elsewhere', (s, c) => s.cells.push({ ...c, ownerId: 28 }), false],
    ['approaching blocker', (s, c) => s.cells.push({ ...c, x: 1200, vx: -2900 }), false],
  ]) {
    const { state, team, f, mate } = game();
    const far = { ...mate, id: 15, serverId: 15, ownerId: 42, x: 3000 };
    f.cells.push(far);
    f.obstacles.push({ id: 55, x: 3200, y: 0, radius: 50 });
    const tracker = {
      store: { read: () => state },
      radarSnapshot: f,
      allies: [28],
      team,
      sameLobby: () => true,
    };
    const taps = [];
    const driver = new Driver(
      {
        async move() {
          return true;
        },
        async read() {
          const snap = { ...f, cells: f.cells.slice(0, 2), obstacles: [] };
          change(snap, far);
          return snap;
        },
        async space(down) {
          taps.push(down);
        },
      },
      tracker,
      () => true,
      () => {},
    );
    driver.pilot.update = () => ({
      action: 'split',
      aim: { x: 810, y: 300 },
      pass: true,
      serverId: 2,
      outcome: { owner: 28, turn: { rapid: true } },
    });
    driver.pilot.sent = () => {};
    f.observedAt = f.networkAt = Date.now();
    await driver.tick();
    driver.pause(true);
    assert.deepEqual(taps, allowed ? [true, false] : [], label);
  }
});

test('native split keys respect rebindings, mass, conflicts, requested waves and the cap', () => {
  const { splitBinding } = require('../extension/decision/driver.mjs');
  const { f, self } = game();
  const pass = { pass: true, outcome: { turn: { rapid: true } } };
  f.splitKeys = { 1: 'SPACE', 2: null, 3: 'R', 4: null };
  assert.deepEqual(splitBinding(pass, f), { key: 'R', waves: 3 });
  f.splitKeys[4] = 'G';
  assert.deepEqual(splitBinding(pass, f), { key: 'G', waves: 4 });
  f.limit = 8;
  assert.equal(splitBinding(pass, f).key, 'R');
  f.splitKeys[2] = 'Q';
  assert.equal(splitBinding({ outcome: { run: { left: 1 } } }, f).key, 'Q');
  f.splitKeys[2] = 'R';
  assert.equal(splitBinding(pass, f).key, 'SPACE');
  f.splitKeys = { 1: 'V', 3: 'R' };
  self.radius = 50;
  assert.equal(splitBinding(pass, f).key, 'V');
  f.splitKeys[1] = null;
  assert.equal(splitBinding(pass, f), null);
});
