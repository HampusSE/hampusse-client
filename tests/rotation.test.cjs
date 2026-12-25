const test = require('node:test');
const assert = require('node:assert/strict');
const { Pilot } = require('../extension/decision/pilot.mjs');
const { pairing } = require('../extension/decision/team.mjs');

function match() {
  let now = 1000;
  const players = [0, 1].map((index) => {
    const f = {
      lobby: 'EU',
      server: 'Beta2',
      partyHash: 'a',
      inParty: true,
      limit: 384,
      menu: false,
      width: 1200,
      height: 600,
      matrix: [1, 0, 0, 1, 600, 300],
      ping: 45,
      obstacles: [],
      spawnedAt: 1000,
      mass: 4000,
    };
    const state = { alive: true, ownershipVerified: true, selfOwnerId: index + 1 };
    return {
      index,
      driver: { pilot: new Pilot() },
      auto: true,
      tracker: { radarSnapshot: f, store: { read: () => state } },
      state,
      f,
    };
  });
  const piece = (id, ownerId, x, radius, y = 0) => ({
    id,
    serverId: id,
    ownerId,
    x,
    y,
    radius,
    isPlayer: true,
    vx: 0,
    vy: 0,
  });
  const one = piece(10, 1, 0, 100),
    two = piece(20, 2, 210, 105);
  const scene = [one, two];
  function step(ms = 50, frozen = -1) {
    now += ms;
    for (const p of players) {
      p.state.cells = scene.map((c) => ({ ...c, isSelf: c.ownerId === p.index + 1 }));
      p.f.count = p.state.cells.filter((c) => c.isSelf).length;
      p.f.observedAt = p.state.observedAt = now;
      if (p.index !== frozen) p.f.networkAt = now;
    }
    const pairs = players.map((p, i) => pairing(p, players[1 - i], now));
    return players.map((p, i) => {
      const team = pairs[i];
      const move = p.driver.pilot.update(p.state, p.f, [2 - i], now, team);
      return { ...move, phase: team?.turn?.phase, commit: () => p.driver.pilot.sent(move, now) };
    });
  }
  return { players, scene, one, two, step, piece };
}
test('P2 opens to P1 on two fresh packets even with a small size advantage', () => {
  const { step } = match();
  step();
  const first = step();
  assert.equal(first[0].reason, 'Receiving mass');
  assert.equal(first[1].phase, 'opening');
  assert.equal(first[1].action, 'move');
  assert.equal(step(50, 0)[1].action, 'move');
  const [p1, p2] = step();
  assert.equal(p2.action, 'split');
  assert.equal(p2.outcome.owner, 1);
  assert.equal(p1.action, 'move');
});
test('a confirmed opening chains quickly, then hands control to the receiver', () => {
  const { one, two, players, step } = match();
  step();
  step();
  const sent = step()[1];
  sent.commit();
  one.radius = 126;
  two.radius = 74;
  players[0].f.mass = 6800;
  assert.equal(step(105)[1].reason, 'Pass confirmed');
  assert.notEqual(step(190)[1].action, 'split');
  assert.equal(step(55)[1].reason, 'Lining up pass');
  const follow = step()[1];
  assert.equal(follow.action, 'split');
  assert.equal(follow.phase, 'follow');
  follow.commit();
  one.radius = 137;
  two.radius = 52;
  assert.equal(step(120)[1].reason, 'Pass confirmed');
  for (let n = 0; n < 40; n++) {
    const [a, b] = step();
    assert.equal(a.phase, 'play');
    assert(!a.pass && !b.pass);
  }
});
test('two-piece P1 feeds P2, P2 gets the attack, then returns after P1 merges', () => {
  const { scene, one, two, step, piece, players } = match();
  players[0].f.mass = 28000;
  players[1].f.mass = 17000;
  scene.push(piece(11, 1, -10, 100, 60));
  step();
  step();
  const first = step()[0];
  assert.equal(first.phase, 'combine');
  assert.equal(first.action, 'split');
  first.commit();
  one.radius = scene[2].radius = 71;
  two.radius = 145;
  assert.equal(step(120)[0].reason, 'Pass confirmed');
  scene.push(piece(42, 8, 455, 65));
  const [support, carry] = step(150);
  assert.equal(carry.phase, 'play');
  assert(!support.pass);
  assert.equal(carry.reason, 'Lining up');
  const attack = step()[1];
  assert.equal(attack.action, 'split');
  assert.equal(attack.outcome.owner, 8);
  attack.commit();
  scene.pop();
  two.radius = 102;
  scene.push(piece(21, 2, 240, 106, -50));
  assert.equal(step(160)[1].phase, 'play');
  scene.splice(2, 1);
  one.radius = 101;
  step(120);
  step(550);
  step(100);
  const [receiver, returning] = step(50);
  assert.equal(returning.phase, 'return');
  assert.equal(receiver.reason, 'Receiving mass');
  assert.equal(returning.action, 'split');
  assert.equal(returning.outcome.owner, 1);
});
test('a crossing enemy, a changed identity or a missing gain aborts feeding', () => {
  for (const reason of ['enemy', 'changed', 'miss', 'party', 'stale']) {
    const { one, two, scene, players, step, piece } = match();
    step();
    step();
    const pass = step()[1];
    pass.commit();
    two.radius = 74;
    if (reason !== 'miss') one.radius = 126;
    if (reason === 'enemy') scene.push({ ...piece(78, 3, -900, 100), vx: 7500 });
    if (reason === 'changed') players[0].f.spawnedAt = 1150;
    if (reason === 'party') players[0].f.partyHash = 'other';
    for (let i = 0; i < 28; i++) {
      const acts = step(50, reason === 'stale' ? 0 : -1);
      assert(!acts.some((a) => a.pass && a.action === 'split'), reason);
    }
    if (reason !== 'enemy') assert.equal(players[1].driver.pilot.lastPassAt, 0);
  }
});
test('the opening expires, never reverses into a tiny P1, and respects manual control', () => {
  const { one, players, step } = match();
  one.radius = 70;
  step();
  assert.equal(step()[1].phase, 'play');
  assert.equal(step(11000)[1].phase, undefined);
  players[1].auto = false;
  one.radius = 100;
  assert.equal(step()[0].phase, undefined);
});
