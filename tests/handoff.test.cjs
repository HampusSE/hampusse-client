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
test('pass reaches the split key only if the second read still shows the same party', async () => {
  for (const changed of [false, true]) {
    const { team, state, f } = game();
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
          return { ...f, party: changed ? 'new' : 'a' };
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
});
