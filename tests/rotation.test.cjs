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
      p.state.cells = scene
        .filter((c) => !p.hiddenOwners?.includes(c.ownerId))
        .map((c) => ({ ...c, isSelf: c.ownerId === p.index + 1 }));
      p.f.count = p.state.cells.filter((c) => c.isSelf).length;
      p.f.observedAt = p.state.observedAt = now;
      if (p.index !== frozen) p.f.networkAt = now;
    }
    const pairs = players.map((p, i) => pairing(p, players[1 - i], now));
    return players.map((p, i) => {
      if (!p.auto) return { action: 'manual' };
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

function attackLane() {
  const g = match();
  for (const p of g.players) p.f.mass = 15000;
  g.scene.push(g.piece(42, 8, -220, 69));
  return g;
}

test('a teammate behind the carrier makes an otherwise too large target playable', () => {
  const { step, one, two } = attackLane();
  step();
  const [hold, aim] = step();
  assert.equal(hold.reason, 'Receiving mass');
  assert.equal(aim.phase, 'boost');
  assert.equal(aim.action, 'move');
  const pass = step()[1];
  assert.equal(pass.action, 'split');
  assert.equal(pass.outcome.owner, 1);
  pass.commit();
  one.radius = 125;
  two.radius = 74;
  const [waiting, donor] = step(120);
  assert.equal(waiting.action, 'move');
  assert.equal(donor.reason, 'Pass confirmed');
  assert.equal(step()[0].reason, 'Lining up');
  const [attack, support] = step();
  assert.equal(attack.action, 'split');
  assert.equal(attack.serverId, 42);
  assert.equal(attack.outcome.owner, 8);
  assert.equal(support.action, 'move');
});

test('wrong angle, moving opponent, edge, crossing cell or virus cancels the setup', () => {
  for (const change of [
    (g) => (g.scene[2].y = 150),
    (g) => (g.scene[2].vx = 1200),
    (g) => (g.scene[2].protected = true),
    (g) => (g.scene[2].radius = 81),
    (g) => (g.players[0].f.bounds = { minX: -270, minY: -900, maxX: 900, maxY: 900 }),
    (g) => g.scene.push({ ...g.piece(50, 9, 92, 80, 900), vy: -5700 }),
    (g) => g.players[1].f.obstacles.push({ x: 110, y: 10, radius: 40 }),
    (g) => (g.players[0].f.ping = 220),
    (g) => (g.players[1].f.partyHash = 'other'),
  ]) {
    const g = attackLane();
    g.step();
    assert.equal(g.step()[1].phase, 'boost');
    change(g);
    for (let i = 0; i < 5; i++)
      assert(!g.step().some((m) => m.pass && m.action === 'split'), String(change));
  }
});

test('an estimated payout is never enough to take the shot', () => {
  const { step, two } = attackLane();
  step();
  step();
  step()[1].commit();
  two.radius = 74;
  for (let i = 0; i < 24; i++) assert(!step().some((m) => m.action === 'split'));
});

test('P2 holds for a manual feed, then attacks away from the remaining pieces', () => {
  const { players, scene, piece, one, step, two } = match();
  players[0].auto = false;
  one.radius = 70;
  scene.push({ ...piece(11, 1, 80, 70), vx: 330 });
  step();
  const [manual, hold] = step();
  assert.equal(manual.action, 'manual');
  assert.equal(hold.phase, 'catch');
  assert.equal(hold.reason, 'Receiving mass');
  assert.deepEqual(hold.aim, { x: 600, y: 300 });
  scene[2].vx = -350;
  assert.notEqual(step()[1].reason, 'Receiving mass');
  scene[2].vx = 330;
  scene.push(piece(42, 8, 325, 200));
  assert.equal(step()[1].reason, 'Escaping');
  scene.splice(2, 2, piece(12, 1, 0, 50, 80), piece(43, 9, 420, 65));
  two.radius = 126;
  assert.equal(step()[1].phase, 'play');
  const shot = step()[1];
  assert.equal(shot.action, 'split');
  assert.equal(shot.serverId, 43);
  assert.equal(players[0].driver.pilot.context, null);
});

test('only a verified gain can shorten the return pass delay', () => {
  for (const caught of [true, false]) {
    const { players, scene, step, piece, one, two } = match();
    one.radius = 70;
    players[0].auto = false;
    two.radius = 96;
    scene.push(piece(11, 1, 0, 40, 80), piece(42, 9, 405, 56), {
      ...piece(12, 1, 80, 43),
      vx: 330,
    });
    step();
    assert.equal(step()[1].reason, 'Receiving mass');
    scene.pop();
    two.radius = 105;
    step();
    const shot = step()[1];
    assert.equal(shot.action, 'split');
    shot.commit();
    one.radius = 95;
    two.radius = 74;
    scene.splice(2, 2, piece(21, 2, 210, caught ? 92 : 74, 60));
    assert.equal(step(190)[1].action, 'move');
    assert.equal(step(115)[1].action, 'move');
    const pass = step()[1];
    assert.equal(pass.action, caught ? 'split' : 'move');
    if (caught) {
      assert.equal(pass.phase, 'return');
      assert.equal(pass.outcome.owner, 1);
    }
  }
});

test('at the cap the leading cell keeps driving when the stretched tail is clear', () => {
  const { players, scene, one, two, step, piece } = match();
  players[0].auto = false;
  players[1].f.limit = 16;
  players[0].f.limit = 16;
  one.x = -650;
  two.x = 0;
  for (let i = 1; i < 16; i++) scene.push(piece(20 + i, 2, -i * 35, 12));
  scene.push(piece(42, 9, 180, 51));
  step();
  const move = step()[1];
  assert.equal(move.action, 'move');
  assert.equal(move.reason, 'Driving forward');
  assert(move.aim.x > 600);
  scene.push(piece(43, 10, -420, 80, 60));
  assert.equal(step()[1].reason, 'Escaping');
});

test('quiet P2 feeds a grown P1, switching to support as soon as P1 splits', () => {
  for (const manual of [true, false]) {
    const { players, scene, piece, one, two, step } = match();
    players[0].auto = !manual;
    players[0].f.mass = 50000;
    one.radius = 230;
    two.x = 350;
    step(11500);
    assert.equal(step()[1].phase, 'supply');
    const pass = step()[1];
    assert.equal(pass.action, 'split');
    pass.commit();
    two.radius = 74;
    one.radius = 242;
    assert.equal(step(125)[1].reason, 'Pass confirmed');
    assert.equal(step(225)[1].phase, 'follow');
    scene.push(piece(14, 1, -50, 160));
    one.radius = 165;
    for (let i = 0; i < 30; i++) {
      const p2 = step()[1];
      assert.equal(p2.reason, 'Ready to catch');
      assert.equal(p2.action, 'move');
    }
    scene.pop();
    one.radius = 230;
    assert.equal(step()[1].phase, 'supply');
    if (!manual) step(510);
    assert.equal(step()[1].action, 'split');
  }
});

test('a manual split is a request to hold, even if a small opponent appears', () => {
  const { players, scene, piece, step } = match();
  players[0].auto = false;
  scene.push(piece(11, 1, -30, 65), piece(42, 8, 388, 50));
  step();
  for (let i = 0; i < 6; i++) assert.equal(step()[1].reason, 'Ready to catch');
});

test('an enemy split interrupts an opening feed and only the player facing it commits', () => {
  const { scene, piece, step } = match();
  scene.push(piece(40, 8, -180, 90));
  step();
  step();
  scene[2].radius = 45;
  scene.push(piece(41, 8, -210, 45), piece(42, 8, -161, 45), piece(43, 8, -172, 45));
  step();
  const [aim, hold] = step();
  assert.equal(aim.reason, 'Countering');
  assert.equal(hold.action, 'move');
  const [shot, support] = step();
  assert.equal(shot.action, 'split');
  assert.equal(shot.outcome.owner, 8);
  assert(!support.pass);
  assert.equal(support.action, 'move');
});

test('a sustained opening chains five measured catches and stops with a reserve', () => {
  const { players, one, two, step } = match();
  for (const p of players) p.f.matrix = [0.25, 0, 0, 0.25, 600, 300];
  one.radius = 400;
  two.radius = 400;
  two.x = 900;
  step();
  for (let n = 0; n < 5; n++) {
    const [host, aim] = step(n === 0 ? 50 : 250);
    assert.equal(host.action, 'move');
    assert.equal(aim.phase, n === 0 ? 'opening' : 'follow');
    assert.equal(aim.action, 'move');
    const pass = step()[1];
    assert.equal(pass.action, 'split');
    assert.equal(pass.outcome.turn.sequence, n);
    pass.commit();
    two.radius /= Math.SQRT2;
    one.radius = Math.hypot(one.radius, two.radius);
    two.x = one.radius + two.radius * 1.3;
    assert.equal(step(125)[1].reason, 'Pass confirmed');
  }
  assert(Math.abs(two.radius ** 2 / 400 ** 2 - 1 / 32) < 0.0001);
  for (let n = 0; n < 15; n++) assert.equal(step(100)[1].action, 'move');
});

function supportGame() {
  const g = match();
  g.players[0].auto = false;
  g.players[1].teammate = true;
  return g;
}
test('Teammate splits down for a smaller P1, waiting for actual piece growth between taps', () => {
  const { scene, step, piece, two } = supportGame();
  two.radius = 200;
  two.x = 310;
  step();
  assert.equal(step()[1].reason, 'Lining up pass');
  const first = step()[1];
  assert.equal(first.action, 'split');
  assert(first.outcome.turn.rapid);
  first.commit();
  assert.equal(step(55)[1].action, 'move');
  two.radius = 141;
  scene.push(piece(21, 2, 225, 141, 50));
  const second = step(30)[1];
  assert.equal(second.action, 'split');
  assert.equal(second.outcome.owner, 1);
  second.commit();
  two.radius = scene[2].radius = 100;
  scene.push(piece(22, 2, 177, 100, 60), piece(23, 2, 180, 100, -60));
  const third = step(90)[1];
  assert.equal(third.action, 'split');
  assert.equal(third.outcome.count, 4);
  third.commit();
  scene.push(piece(11, 1, -20, 90));
  for (let i = 0; i < 8; i++) {
    const [main, mate] = step();
    assert.equal(main.action, 'manual');
    assert.equal(mate.action, 'move');
    assert.equal(mate.phase, 'anchor');
  }
});
test('a late blocker, changed P1 or inadequate split cap aborts rapid feeding', () => {
  for (const change of [
    (g) => (g.players[1].f.limit = 4),
    (g) => g.players[0].f.obstacles.push({ x: 115, y: 0, radius: 36 }),
    (g) => g.scene.push(g.piece(64, 7, 130, 165)),
    (g) => g.scene.push(g.piece(11, 1, 15, 67)),
    (g) => (g.players[0].f.partyHash = 'other'),
    (g) => (g.players[0].f.editing = true),
  ]) {
    const g = supportGame();
    g.two.radius = 200;
    g.two.x = 310;
    g.step();
    assert.equal(g.step()[1].reason, 'Lining up pass');
    change(g);
    for (let i = 0; i < 6; i++) assert.notEqual(g.step()[1].action, 'split', String(change));
  }
});
test('a blocked donor brakes before contact and follows a distant host instead of chasing prey', () => {
  const { players, two, scene, step, piece } = supportGame();
  players[0].f.editing = true;
  two.x = 150;
  step();
  const brake = step()[1];
  assert(brake.aim.x > 600);
  two.x = 1500;
  scene.push(piece(77, 8, 1680, 45));
  for (let i = 0; i < 4; i++) {
    const move = step()[1];
    assert.equal(move.action, 'move');
    assert.equal(move.reason, 'Returning to P1');
    assert(move.aim.x < 600);
  }
});
test('Teammate catches a manual split, can play, and passes to P1 after reunion', () => {
  const { scene, players, one, two, step, piece } = supportGame();
  one.radius = 70;
  scene.push({ ...piece(11, 1, 80, 70), vx: 330 });
  step();
  assert.equal(step()[1].reason, 'Receiving mass');
  scene.splice(2, 1, piece(12, 1, 0, 45, 75), piece(76, 8, 440, 64));
  two.radius = 125;
  assert.equal(step()[1].phase, 'play');
  const attack = step()[1];
  assert.equal(attack.action, 'split');
  assert.equal(attack.outcome.owner, 8);
  attack.commit();
  scene.splice(2, 2, piece(21, 2, 254, 109, 55));
  two.radius = 88;
  one.radius = 100;
  one.x = -2300;
  assert.equal(step(210)[1].reason, 'Returning to P1');
  one.x = 0;
  step(130);
  const pass = step()[1];
  assert.equal(pass.action, 'split');
  assert(pass.pass);
  assert.equal(pass.outcome.owner, 1);
  assert.equal(players[0].driver.pilot.context, null);
});

const { SpawnTracker } = require('../extension/decision/spawn.mjs');
function distantGame() {
  const g = supportGame();
  const [a, b] = g.players;
  a.hiddenOwners = [2, 8];
  b.hiddenOwners = [1];
  g.one.x = -5000;
  g.scene.push(g.piece(75, 8, 480, 160));
  const spawns = new SpawnTracker(1000);
  Object.assign(b.f, { selfVerified: true, selfOwnerId: 2, count: 1 });
  spawns.observe(b.f, 1000);
  g.step(800);
  return { ...g, spawns };
}
test('distant starter P2 uses one observed split to retry a spawn and keeps the same target', () => {
  const { step, spawns, two, scene, piece, one } = distantGame();
  const aim = step()[1];
  assert.equal(aim.reason, 'Retrying distant spawn');
  assert.equal(aim.action, 'move');
  assert.equal(step(30, 0)[1].action, 'move');
  const retry = step()[1];
  assert.equal(retry.action, 'split');
  assert.equal(retry.serverId, 75);
  retry.commit();
  spawns.sent(retry, 1930);
  two.radius = 74;
  scene.push(piece(27, 2, 310, 74));
  for (let i = 0; i < 5; i++) {
    const [main, mate] = step();
    assert.equal(main.action, 'manual');
    assert.equal(mate.action, 'move');
    assert.equal(mate.serverId, 75);
  }
  one.x = 0;
  assert(!step()[1].retrySpawn);
});
test('spawn retry is disabled for a loaded P2, nearby P1, uncertain identity, or stale party', () => {
  for (const change of [
    (g) => (g.players[1].f.mass = 24000),
    (g) => (g.one.x = -400),
    (g) => (g.players[1].f.allyUncertain = true),
    (g) => (g.players[0].f.partyHash = 'other'),
    (g) => (g.players[0].f.editing = true),
    (g) => (g.players[1].teammate = false),
    (g) => (g.players[1].hiddenOwners = []),
    (g) => (g.players[1].f.disrupted = true),
    (g) => g.scene.push(g.piece(17, 1, -4900, 60)),
    (g) => (g.scene[2].radius = 30),
    (g) => g.step(8200),
  ]) {
    const g = distantGame();
    assert(g.step()[1].retrySpawn);
    change(g);
    for (let i = 0; i < 4; i++) assert(!g.step()[1].retrySpawn, String(change));
  }
});
test('spawn retry budget survives death, rejects a spent life and expires after 45 seconds', () => {
  const spawns = new SpawnTracker(1000);
  const frame = {
    lobby: 'a',
    count: 1,
    mass: 4000,
    selfOwnerId: 2,
    alive: true,
    selfVerified: true,
  };
  const retry = { retrySpawn: true, serverId: 7, outcome: { owner: 88 } };
  for (const t of [1200, 6500, 11000, 56000]) {
    const f = { ...frame };
    spawns.observe(f, t);
    if (t === 11000) assert(!f.spawn);
    else {
      assert(f.spawn);
      spawns.sent(retry, t + 1000);
      spawns.sent(retry, t + 1050);
      assert(spawns.attempts.length <= 2);
    }
    spawns.observe({ ...frame, count: 0, alive: false }, t + 2000);
  }
  spawns.observe({ ...frame, mass: 25000 }, 60000);
  const small = { ...frame };
  spawns.observe(small, 61000);
  assert(!small.spawn);
});

test('P2 holds its position for a respawning P1 and still escapes danger', () => {
  const { step, scene, players, piece } = supportGame();
  players[0].f.partyHash = 'unavailable';
  players[1].f.waitForHost = true;
  scene.push(piece(76, 8, 900, 50));
  step();
  const hold = step()[1];
  assert.equal(hold.reason, 'Waiting for P1');
  assert.deepEqual(hold.aim, { x: 600, y: 300 });
  scene.push(piece(77, 8, 420, 210));
  assert.equal(step()[1].reason, 'Escaping');
});
test('a teammate that reached P1 can no longer sacrifice that life for a closer spawn', () => {
  const spawns = new SpawnTracker(1000);
  const base = {
    lobby: 'a',
    count: 1,
    selfOwnerId: 2,
    selfVerified: true,
    alive: true,
    mass: 4000,
  };
  const team = {
    partyConfirmed: true,
    local: { x: 100, y: 0, radius: 100 },
    lead: { x: 310, y: 0, radius: 105 },
  };
  spawns.observe({ ...base }, 1100, team);
  const later = { ...base };
  spawns.observe(later, 2550);
  assert(!later.spawn);
});

test('P2 can feed manual P1 at 201/153 ms only with fresh, steady views', () => {
  for (const [mainPing, matePing] of [
    [201, 153],
    [153, 201],
  ]) {
    const { players, step } = supportGame();
    players[0].f.ping = mainPing;
    players[1].f.ping = matePing;
    step();
    assert.equal(step()[1].action, 'move');
    assert.equal(step(50, 0)[1].action, 'move');
    const [main, mate] = step();
    assert.equal(main.action, 'manual');
    assert.equal(mate.action, 'split');
    assert(mate.outcome.turn.rapid);
  }
  for (const change of [
    (g) => (g.players[0].f.ping = 226),
    (g) => (g.players[1].f.ping = 226),
    (g) => (g.one.vx = 185),
    (g) => (g.players[0].f.editing = true),
    (g) => (g.players[1].teammate = false),
  ]) {
    const g = supportGame();
    g.players[0].f.ping = 201;
    g.step();
    g.step();
    change(g);
    assert.notEqual(g.step()[1].action, 'split');
  }
});

function oversized() {
  const g = supportGame();
  g.two.radius = 2740;
  g.two.x = 3030;
  g.players[0].f.mass = 4000;
  g.players[1].f.mass = 3000000;
  for (const player of g.players) player.f.limit = 128;
  return g;
}

test('3M P2 feeds spawn P1 with W before committing to a 128-piece split', () => {
  const g = oversized();
  const keys = [];
  for (let i = 0; i < 35; i++) {
    const [main, mate] = g.step();
    assert.equal(main.action, 'manual');
    if (!['split', 'eject'].includes(mate.action)) continue;
    assert.equal(mate.outcome.owner, 1);
    keys.push(mate.action);
    mate.commit();
    if (mate.action === 'split') break;
    g.one.radius += 70;
    g.two.radius -= 4;
  }
  assert.deepEqual(keys, ['eject', 'eject', 'eject', 'split']);
});

test('five missed ejects stop feeding, and donor shrinkage alone never permits Space', () => {
  const g = oversized();
  let taps = 0;
  for (let i = 0; i < 65; i++) {
    const m = g.step()[1];
    if (m.action === 'eject') {
      taps++;
      m.commit();
    }
    assert.notEqual(m.action, 'split');
  }
  assert.equal(taps, 5);
  assert.match(g.step()[1].reason, /no P1 gain/);
  g.two.radius = 840;
  g.two.x = 990;
  for (let i = 0; i < 8; i++) assert.equal(g.step()[1].action, 'move');
});

test('a late blocker, split P1, stale view, wrong party or Regular role cancels W', () => {
  for (const change of [
    (g) => g.scene.push(g.piece(42, 3, 110, 30)),
    (g) => g.scene.push(g.piece(13, 1, 80, 60)),
    (g) => (g.players[1].teammate = false),
    (g) => (g.players[0].f.editing = true),
    (g) => (g.players[0].f.partyHash = 'other'),
    (g) => (g.players[1].f.obstacles = [{ x: 70, y: 15, radius: 36 }]),
    (g) => (g.two.x = 4800),
  ]) {
    const g = oversized();
    g.step();
    g.step();
    assert.equal(g.step(50, 0)[1].action, 'move');
    change(g);
    for (let i = 0; i < 6; i++) assert.notEqual(g.step()[1].action, 'eject', String(change));
  }
});

test('a fresh spawn can make four taps in four verified waves, then stops at the floor', () => {
  const { step, one, two, players } = supportGame();
  players[0].f.ping = 201;
  players[1].f.ping = 153;
  step();
  assert.equal(step()[1].action, 'move');
  for (let n = 0; n < 4; n++) {
    const [main, mate] = step(100);
    assert.equal(main.action, 'manual');
    assert.equal(mate.action, 'split', mate.reason);
    mate.commit();
    two.radius /= Math.SQRT2;
    one.radius = Math.hypot(one.radius, two.radius);
    two.x = one.radius + two.radius * 1.15;
  }
  for (let i = 0; i < 10; i++) assert.equal(step(100)[1].action, 'move');
});

test('a partial catch and a visible trailing piece keep the burst going', () => {
  const { step, one, two, scene, piece } = supportGame();
  step();
  step();
  const first = step()[1];
  first.commit();
  two.radius = 74;
  scene.push(piece(21, 2, 160, 74));
  const second = step(60)[1];
  assert.equal(second.action, 'split');
  second.commit();
  two.radius = scene[2].radius = 52;
  scene.push(piece(22, 2, 100, 52));
  one.radius = 113;
  const third = step(60)[1];
  assert.equal(third.action, 'split', third.reason);
  third.commit();
  scene.push(piece(12, 1, 55, 80));
  assert.equal(step(60)[1].phase, 'anchor');
  assert.equal(step(60)[1].action, 'move');
});

test('P2 can interrupt an uncommitted opening for a fresh counter away from manual P1', () => {
  const { scene, piece, step } = supportGame();
  scene.push(piece(40, 8, 400, 90));
  step();
  step();
  scene[2].radius = 45;
  scene.push(piece(41, 8, 408, 45), piece(42, 8, 390, 45), piece(43, 8, 420, 45));
  step();
  const [main, mate] = step();
  assert.equal(main.action, 'manual');
  assert.equal(mate.phase, 'play');
  assert.equal(mate.reason, 'Countering');
  const shot = step()[1];
  assert.equal(shot.action, 'split');
  assert.equal(shot.outcome.owner, 8);
});

test('P2 can split from one to sixteen moving pieces before the first catch', () => {
  const { step, scene, piece } = supportGame();
  step();
  step();
  let id = 21;
  for (let n = 1; n < 16; n *= 2) {
    const mate = step(60)[1];
    assert.equal(mate.action, 'split', n + ' pieces: ' + mate.reason);
    assert.equal(mate.outcome.count, n);
    mate.commit();
    for (const c of scene.slice(1)) {
      c.radius /= Math.SQRT2;
      c.x -= 14;
      scene.push(piece(id++, 2, c.x - 12, c.radius, c.y + 12));
    }
  }
  assert.equal(scene.length, 17);
  for (let i = 0; i < 8; i++) {
    const tail = step(60)[1];
    assert.equal(tail.action, 'move');
    assert.equal(tail.reason, 'Finishing pass');
  }
  scene.push(piece(83, 8, 90, 90));
  assert.notEqual(step()[1].reason, 'Finishing pass');
});

function relayGame(hops = 2, actor = 1) {
  const g = match();
  g.players[1].teammate = true;
  for (const p of g.players) p.f.matrix = [0.6, 0, 0, 0.6, 600, 300];
  const dir = actor === 1 ? -1 : 1;
  const origin = actor === 1 ? 0 : 210;
  const target = g.piece(90, 8, origin + dir * (hops === 2 ? 305 : 415), hops === 2 ? 35 : 26);
  g.scene.push(target);
  let id = 30;
  function launch(n) {
    for (const c of g.scene.filter((c) => c.ownerId === actor)) {
      c.radius /= Math.SQRT2;
      g.scene.push(g.piece(id++, actor, c.x + dir * [183, 130, 100][n], c.radius, c.y));
    }
  }
  return { ...g, target, launch };
}
test('either Auto player can take two or three confirmed splits, then turn back to pass', () => {
  for (const actor of [1, 2])
    for (const count of [2, 3]) {
      const g = relayGame(count, actor);
      g.step();
      g.step();
      for (let n = 0; n < count; n++) {
        const moves = g.step(70);
        const shot = moves[actor - 1];
        assert.equal(shot.action, 'split', [actor, count, n, shot.phase, shot.reason].join(' '));
        assert.equal(shot.outcome.run.left, count - n - 1);
        assert.equal(shot.outcome.owner, 8);
        assert.equal(moves[2 - actor].action, 'move');
        shot.commit();
        assert.equal(g.step(60)[actor - 1].action, 'move');
        g.launch(n);
      }
      g.scene.splice(g.scene.indexOf(g.target), 1);
      const pieces = g.scene.filter((c) => c.ownerId === actor);
      pieces.at(-1).radius = Math.hypot(pieces.at(-1).radius, g.target.radius);
      for (const [i, p] of pieces.entries())
        p.x = (actor === 1 ? 0 : 210) + (actor === 1 ? 1 : -1) * (45 + i * 3);
      const first = g.step(65)[actor - 1];
      assert.equal(first.phase, 'return');
      const pass = g.step(60)[actor - 1];
      assert.equal(pass.action, 'split', pass.reason);
      assert.equal(pass.outcome.owner, 3 - actor);
      assert(pass.pass);
    }
});
test('a follow-up needs a new partner packet, an edible target and a free lane', () => {
  for (const change of [
    (g) => (g.players[0].f.obstacles = [{ id: 92, x: -280, y: 0, radius: 36 }]),
    (g) => (g.target.radius = 82),
    (g) => (g.target.ownerId = 11),
    (g) => (g.players[1].f.partyHash = 'other'),
    (g) => (g.players[1].auto = false),
    (g) => (g.players[1].f.editing = true),
    (g) => g.scene.push(g.piece(78, 3, -260, 160)),
    (g) => g.scene.push(g.piece(11, 2, 211, 81)),
  ]) {
    const g = relayGame();
    g.step();
    g.step();
    const shot = g.step()[0];
    shot.commit();
    g.launch(0);
    assert.notEqual(g.step(70, 1)[0].action, 'split');
    change(g);
    assert.notEqual(g.step(70)[0].action, 'split', String(change));
  }
});
test('300k P1 grows 10k P2 before splitting back, without changing manual play', () => {
  for (const auto of [true, false]) {
    const g = supportGame();
    g.players[0].auto = auto;
    g.players[0].f.mass = 300000;
    g.players[1].f.mass = 10000;
    g.one.radius = 548;
    g.two.x = 665;
    g.two.radius = 100;
    for (const p of g.players) p.f.matrix = [0.35, 0, 0, 0.35, 600, 300];
    const keys = [];
    for (let n = 0; n < 18; n++) {
      const [main, mate] = g.step(60);
      if (!auto) {
        assert.equal(main.action, 'manual');
        continue;
      }
      assert(['move', 'wait'].includes(mate.action), mate.reason);
      if (!['split', 'eject'].includes(main.action)) continue;
      keys.push(main.action);
      main.commit();
      if (main.action === 'split') break;
      g.two.radius = Math.hypot(g.two.radius, 71);
      g.one.radius = Math.sqrt(g.one.radius ** 2 - 71 ** 2);
      g.two.x = g.one.radius + g.two.radius + 12;
    }
    assert.deepEqual(keys, auto ? ['eject', 'eject', 'split'] : []);
  }
});

test('the trailing piece keeps moving when the largest one is already at P1', () => {
  const { step, scene, piece, two } = supportGame();
  two.x = 120;
  two.radius = 70;
  scene.push(piece(21, 2, 340, 65));
  step();
  const move = step()[1];
  assert.equal(move.action, 'move');
  assert.equal(move.reason, 'Returning to P1');
  assert(move.aim.x < 600);
});

test('a double, catch and return can set up the other player for a double in the same round', () => {
  const g = relayGame();
  g.step();
  g.step();
  const first = g.step()[0];
  first.commit();
  g.launch(0);
  const next = g.step(70)[0];
  assert.equal(next.action, 'split');
  next.commit();
  g.launch(1);
  g.scene.splice(g.scene.indexOf(g.target), 1);
  for (const [i, p] of g.scene.filter((p) => p.ownerId === 1).entries()) p.x = 45 + i * 3;
  g.scene.at(-1).radius = Math.hypot(g.scene.at(-1).radius, g.target.radius);
  g.step(65);
  const pass = g.step(60)[0];
  assert.equal(pass.outcome.owner, 2);
  pass.commit();
  g.scene.splice(2);
  g.one.radius = 37;
  g.one.x = 15;
  g.two.radius = 145;
  g.scene.push(g.piece(91, 9, 655, 51));
  const actions = [];
  for (let n = 0; n < 6; n++) {
    const [main, mate] = g.step(70);
    assert.notEqual(main.action, 'split', main.reason);
    if (mate.action !== 'split') continue;
    assert.equal(mate.outcome.owner, 9);
    actions.push(mate.outcome.run.left);
    mate.commit();
    if (actions.length === 2) break;
    g.two.radius = 103;
    g.scene.push(g.piece(59, 2, 475, 103));
  }
  assert.deepEqual(actions, [1, 0]);
});

test('a virus on the best line leaves the angled double available', () => {
  const g = relayGame();
  g.target.radius = 43;
  g.players[0].f.obstacles = [{ id: 80, x: -220, y: 0, radius: 34 }];
  g.scene.push(g.piece(91, 9, -108, 34, 245));
  g.step();
  g.step();
  const [a, b] = g.step();
  assert.equal(a.action, 'split', a.reason);
  assert.equal(a.outcome.target, 91);
  assert.equal(a.outcome.run.left, 1);
  assert.equal(b.reason, 'Covering return');
});

test('three projected catches can beat one larger target, unless the line is moving apart', () => {
  for (const scattering of [false, true]) {
    const g = relayGame();
    g.target.radius = 38;
    g.scene.push(g.piece(91, 9, -135, 46, -154));
    for (let i = 0; i < 2; i++) {
      const c = g.piece(92 + i, 8, -166 - i * 63, 35);
      if (scattering) c.vy = 660;
      g.scene.push(c);
    }
    g.step();
    g.step();
    const [a, b] = g.step();
    assert.equal(a.action, 'split', a.reason);
    assert.equal(a.outcome.owner, scattering ? 9 : 8);
    assert.equal(b.action, 'move');
  }
});

test('an intact catcher close behind enables a narrow double that would be too risky alone', () => {
  for (const close of [true, false]) {
    const g = relayGame();
    g.two.x = close ? 210 : 390;
    g.target.radius = 44;
    g.step();
    g.step();
    const attack = g.step()[0];
    assert.equal(attack.action === 'split' && attack.outcome.owner === 8, close);
  }
});

test('a rapid pass aims along the visible radius if P1 fills the side of the window', () => {
  const g = supportGame();
  g.one.radius = 700;
  g.two.x = 800;
  const f = g.players[1].f;
  f.width = 600;
  f.matrix = [1, 0, 0, 1, -500, 300];
  f.bounds = { minX: -675, maxX: 910, minY: -1000, maxY: 1000 };
  g.scene.push(g.piece(91, 8, -580, 120));
  g.step();
  g.step();
  const pass = g.step()[1];
  assert.equal(pass.action, 'split', pass.reason);
  assert.deepEqual(pass.aim, { x: 12, y: 300 });
});

test('P2 moves to the nearest catchable edge when manual P1 has two pieces', () => {
  const g = supportGame();
  g.two.x = 0;
  g.one.x = 450;
  g.one.radius = 170;
  g.scene.push(g.piece(11, 1, -205, 88));
  g.step();
  const move = g.step()[1];
  assert.equal(move.reason, 'Ready to catch');
  assert(move.aim.x < 600);
  assert.equal(move.action, 'move');
});

test('a remote fading sprite cannot freeze a verified local triple, but a close one stops it', () => {
  for (const [x, hidden, fire] of [
    [1850, false, true],
    [380, false, false],
    [1850, true, false],
  ]) {
    const g = relayGame(3);
    g.scene.push({ ...g.piece(505, null, x, 15), serverId: null });
    for (const p of g.players) {
      Object.assign(p.state, { selfVerified: true, ownershipVerified: false });
      Object.assign(p.f, { ownershipSource: 'wasm-correlated-v1', hidden });
    }
    g.step();
    g.step();
    const shot = g.step()[0];
    assert.equal(shot.action === 'split', fire, shot.reason);
    if (fire) assert.equal(shot.outcome.run.left, 2);
  }
});
test('a virus in only the cover player’s view vetoes a triple', () => {
  const g = relayGame(3);
  g.players[1].f.obstacles = [{ x: -330, y: 0, radius: 45 }];
  for (let i = 0; i < 5; i++) assert.notEqual(g.step()[0].action, 'split');
});
test('a distant launch needs a real multi-split binding and space under the cap', () => {
  const { splitBinding } = require('../extension/decision/driver.mjs');
  for (const [limit, key, canSend] of [
    [16, 'R', true],
    [4, 'R', false],
    [16, null, false],
    [16, 'W', false],
  ]) {
    const g = supportGame();
    const p = g.players[1];
    g.two.x = 460;
    Object.assign(p.f, { limit, splitKeys: { 1: 'SPACE', 3: key } });
    g.step();
    g.step();
    const action = g.step()[1];
    assert.equal(action.action === 'split', canSend, action.reason);
    if (!canSend) continue;
    assert.equal(action.outcome.requiredWaves, 3);
    const frame = { ...p.f, cells: p.state.cells };
    assert.deepEqual(splitBinding(action, frame), { key: 'R', waves: 3 });
    assert.equal(splitBinding(action, { ...frame, limit: 4 }), null);
  }
});
test('a small close satellite does not strand a ready donor, and still gets a lane check', () => {
  for (const blocked of [true, false]) {
    const g = supportGame();
    g.scene.push(g.piece(33, 2, 0, 20, 155));
    if (blocked) g.players[0].f.obstacles.push({ x: 0, y: 145, radius: 15 });
    g.step();
    g.step();
    const decision = g.step()[1];
    assert.equal(decision.action === 'split', !blocked, decision.reason);
  }
});
test('a confirmed relay can fund a double before all donor satellites merge', () => {
  for (const tail of [45, 420]) {
    const g = relayGame();
    g.scene.splice(2);
    g.one.radius = 80;
    g.scene.push(g.piece(11, 1, 0, 76, 15));
    g.step();
    g.step();
    const pass = g.step()[0];
    assert(pass.pass);
    pass.commit();
    g.one.radius = 38;
    g.scene[2].radius = 30;
    g.scene[2].x = tail;
    g.two.radius = 145;
    g.scene.push(g.piece(91, 9, 655, 51));
    const shots = [];
    for (let i = 0; i < 5; i++) {
      const [a, b] = g.step(70);
      if (b.action === 'split' && !b.pass) {
        shots.push(b);
        break;
      }
    }
    assert.equal(shots.length, tail === 45 ? 1 : 0);
    if (shots.length) assert.equal(shots[0].outcome.run.left, 1);
  }
});

test('P2 moves across a glancing manual pass but holds still for a direct catch', () => {
  for (const y of [-113, 0, 113]) {
    const g = supportGame();
    g.one.radius = 70;
    g.scene.push({ ...g.piece(11, 1, 92, 55, y), vx: 520 });
    g.step();
    const [main, mate] = g.step();
    assert.equal(main.action, 'manual');
    assert.equal(mate.reason, 'Receiving mass');
    assert.equal(mate.aim.x, 600);
    assert.equal(Math.sign(mate.aim.y - 300), Math.sign(y));
    assert(Math.abs(mate.aim.y - 300) < 120);
  }
});

test('crowd filtering keeps a fast crossing from outside the static launch area', () => {
  for (const cross of [false, true]) {
    const g = relayGame(3);
    for (let n = 0; n < 390; n++) g.scene.push(g.piece(150 + n, 150 + n, 1600 + n, 22, 670));
    if (cross) g.scene.push({ ...g.piece(140, 72, -230, 90, 1700), vy: -14200 });
    g.step();
    g.step();
    const shot = g.step()[0];
    assert.equal(shot.action === 'split' && shot.outcome.owner === 8, !cross, shot.reason);
  }
});

test('a remote unmatched sprite does not delay a verified double, catch and return', () => {
  const g = relayGame();
  g.scene.push({ ...g.piece(505, null, 1900, 18), serverId: null });
  for (const p of g.players) {
    Object.assign(p.state, { selfVerified: true, ownershipVerified: false });
    Object.assign(p.f, { ownershipSource: 'wasm-correlated-v1' });
  }
  g.step();
  g.step();
  for (let n = 0; n < 2; n++) {
    const shot = g.step(70)[0];
    assert.equal(shot.action, 'split', shot.reason);
    shot.commit();
    g.launch(n);
  }
  g.scene.splice(g.scene.indexOf(g.target), 1);
  for (const [i, p] of g.scene.filter((p) => p.ownerId === 1).entries()) p.x = 45 + 3 * i;
  g.scene.at(-1).radius = Math.hypot(g.scene.at(-1).radius, g.target.radius);
  g.step(65);
  const sent = g.step(65)[0];
  assert.equal(sent.action, 'split', sent.reason);
  assert.equal(sent.outcome.owner, 2);
});

test('manual P1 receives the right pass or a hold across 24 headings, four pings and eight lane conditions', () => {
  const { splitBinding } = require('../extension/decision/driver.mjs');

  for (const ping of [30, 110, 155, 201])
    for (const angle of Array.from({ length: 24 }, (_, n) => (n * Math.PI) / 12))
      for (const scenario of [
        'open',
        'edge',
        'narrow',
        'crossing',
        'stale',
        'party',
        'no-bind',
        'cap',
      ]) {
        const g = match();
        const [p, m] = g.players;
        p.auto = false;
        m.teammate = true;
        const d = scenario === 'edge' ? 455 : 215;
        g.two.x = d * Math.cos(angle);
        g.two.y = d * Math.sin(angle);
        for (const v of g.players)
          Object.assign(v.f, {
            ping,
            limit: scenario === 'cap' ? 2 : 128,
            matrix: [0.5, 0, 0, 0.5, 600, 300],
            splitKeys: { 1: 'SPACE', 3: scenario === 'no-bind' ? null : 'R' },
          });
        if (scenario === 'crossing')
          g.scene.push({
            ...g.piece(91, 5, 0, 30),
            x: g.two.x * 0.5 - 230 * Math.sin(angle),
            y: g.two.y * 0.5 + 230 * Math.cos(angle),
            vx: 2000 * Math.sin(angle),
            vy: -2000 * Math.cos(angle),
          });
        if (scenario === 'narrow')
          p.f.obstacles.push({ x: g.two.x * 0.5, y: g.two.y * 0.5, radius: 36 });
        if (scenario === 'party') p.f.partyHash = 'other';
        let sent = 'wait';
        for (let n = 0; n < 6; n++) {
          const [main, mate] = g.step(45, scenario === 'stale' && n > 0 ? 0 : -1);
          assert.equal(main.action, 'manual');
          if (mate.action === 'split') {
            assert.equal(mate.pass, true);
            sent = splitBinding(mate, { ...m.f, cells: m.state.cells }).key;
            break;
          }
        }
        const expected =
          { open: 'R', edge: 'R', 'no-bind': 'SPACE', cap: 'SPACE' }[scenario] || 'wait';
        assert.equal(sent, expected, JSON.stringify({ scenario, ping, angle, sent }));
      }
});
