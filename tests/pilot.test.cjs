const test = require('node:test');
const assert = require('node:assert/strict');
const { readMode } = require('../extension/decision/mode.mjs');
const { Pilot } = require('../extension/decision/pilot.mjs');
const { Driver } = require('../extension/decision/driver.mjs');
const player = (id, x, y, radius, own = false) => ({
  id,
  x,
  y,
  radius,
  isPlayer: true,
  isSelf: own,
  serverId: id,
  ownerId: own ? 1 : id,
  vx: 0,
  vy: 0,
});
function scene(server = 'Beta2') {
  const pilot = new Pilot();
  const cells = [player(1, 0, 0, 100, true), player(2, 155, 0, 38)];
  const state = { cells, alive: true, selfOwnerId: 1, ownershipVerified: true, observedAt: 1000 };
  const frame = {
    cells,
    observedAt: 1000,
    networkAt: 1000,
    server,
    count: 1,
    limit: server === 'Beta2' ? 384 : 16,
    lobby: 'a',
    menu: false,
    width: 1000,
    height: 500,
    matrix: [1, 0, 0, 1, 500, 250],
    obstacles: [],
  };
  function step(t = 90, allies = [], net = true) {
    state.observedAt += t;
    frame.observedAt = state.observedAt;
    if (net) frame.networkAt = frame.observedAt;
    return pilot.update(state, frame, allies, state.observedAt);
  }
  return { pilot, cells, state, frame, step };
}
for (const [label, name, attack] of [
  ['Beta 2', 'Beta2', true],
  ['EU Beta2', 'Beta2', true],
  ['1v1', 'Duel', true],
  ['Scrimmage 2v2', 'Teams', false],
  ['Free for all', 'FFA', true],
  ['Megasplit', 'High cap', true],
  ['Scrimmage', 'Scrimmage', false],
  ['power ups', 'Powerups', false],
  ['Storm', 'Standard', false],
  ['Teams', 'Teams', false],
]) {
  test('automatic mode policy for ' + label, () => {
    const { step, frame } = scene(label);
    assert.equal(readMode(frame).name, name);
    const runs = Array.from({ length: 5 }, () => step());
    assert.equal(
      runs.some((r) => r.action === 'split'),
      attack,
    );
    assert(runs.some((r) => r.action === 'move'));
  });
}
test('explicit HUD mode overrides server; cap, ping, slow packets, or uncertain party cancel attacks', () => {
  const { frame } = scene();
  assert.equal(readMode({ ...frame, mode: 'Teams' }).name, 'Teams');
  assert.equal(readMode({ server: 'Omega', limit: 256 }).name, 'High cap');
  for (const patch of [
    { limit: 1 },
    { limit: null },
    { ping: 320 },
    { uncertain: true },
    { disrupted: true },
    { count: 3 },
    { menu: true },
  ]) {
    const s = scene();
    Object.assign(s.frame, patch);
    for (let i = 0; i < 8; i++) assert.notEqual(s.step().action, 'split');
  }
});
test('back-to-back rendered frames alone cannot cause a split', () => {
  const { step } = scene();
  step();
  step();
  assert.equal(step(50, [], false).action, 'move');
  assert.equal(step(50, [], false).action, 'move');
  assert.equal(step().action, 'split');
});
test('mode, room and life changes invalidate a pending attack', () => {
  for (const patch of [{ server: 'FFA' }, { lobby: 'new' }, { limit: 64 }]) {
    const s = scene();
    s.step();
    s.step();
    Object.assign(s.frame, patch);
    assert.equal(s.step().action, 'wait');
    assert.equal(s.step().action, 'move');
  }
  const s = scene();
  s.step();
  s.step();
  s.state.alive = false;
  assert.equal(s.step().action, 'wait');
  s.state.alive = true;
  assert.notEqual(s.step().action, 'split');
});
test('gives up a tempting attack to evade a larger cell and keeps away from the border', () => {
  const { step, cells, frame } = scene();
  step();
  step();
  cells.push(player(3, 365, 0, 170));
  const escape = step();
  assert.equal(escape.reason, 'Escaping');
  assert(escape.aim.x < 500);
  frame.bounds = { minX: -105, maxX: 1000, minY: -1000, maxY: 1000 };
  const corner = step();
  assert.notEqual(corner.action, 'split');
  assert(corner.aim.x > 400);
});
test('projected intercept uses camera zoom and observed motion', () => {
  const s = scene();
  s.cells[1].vx = 60;
  s.frame.matrix = [0.5, 0, 0, 0.5, 420, 220];
  s.step();
  s.step();
  const plan = s.step();
  assert.equal(plan.action, 'split');
  assert.deepEqual(plan.aim, { x: 501.25, y: 220 });
});
test('allied owners, uncertain motion, a blocked lane, or insufficient remaining mass veto split', () => {
  for (const change of [
    (s) => (s.cells[1].radius = 65),
    (s) => (s.cells[1].vx = 1500),
    (s) => (s.cells[1].vx = null),
    (s) => s.frame.obstacles.push({ x: 225, y: 0, radius: 55 }),
    (s) => (s.frame.bounds = { minX: -1000, maxX: 280, minY: -1000, maxY: 1000 }),
    (s) => {
      s.cells.push(player(3, 50, 175, 45, true), player(4, 160, 140, 75));
      s.frame.count = 2;
    },
  ]) {
    const s = scene();
    change(s);
    for (let i = 0; i < 5; i++) assert.notEqual(s.step().action, 'split');
  }
  const s = scene();
  for (let i = 0; i < 6; i++) assert.notEqual(s.step(90, [2]).action, 'split');
});
test('backs off after failed attempts and regroups when piece count increases', () => {
  const s = scene();
  s.step();
  s.step();
  const hit = s.step();
  s.pilot.sent(hit, s.state.observedAt);
  for (let i = 0; i < 30; i++) assert.notEqual(s.step().action, 'split');
  assert.equal(s.pilot.misses, 1);
  s.cells.push(player(5, 95, 10, 71, true));
  s.frame.count = 2;
  assert.equal(s.step().reason, 'Regrouping');
});
test('empty trail, small-object cluster and pursuing prey produce distinct steering', () => {
  const s = scene();
  s.cells.pop();
  s.step();
  assert.equal(s.step().reason, 'Exploring');
  s.frame.patches = [{ count: 25, x: -320, y: 10 }];
  assert(s.step().aim.x < 500);
  s.cells.push(player(2, 360, 0, 50));
  const chase = s.step();
  assert.equal(chase.reason, 'Closing in');
  assert(chase.aim.x > 500);
});
test('stale or malformed observations never move the cursor', () => {
  for (const mutate of [
    (s) => (s.state.ownershipVerified = false),
    (s) => (s.frame.matrix = [1, 1, 2, 2, 0, 0]),
    (s) => (s.frame.width = Infinity),
    (s) => (s.frame.obstacles = [null]),
    (s) => (s.frame.menu = true),
    (s) => (s.frame.lobby = ''),
  ]) {
    const s = scene();
    s.step();
    mutate(s);
    assert.equal(s.step().action, 'wait');
  }
  const s = scene();
  s.step();
  assert.equal(s.step(400, [], false).action, 'wait');
});
test('off, focus loss or a new obstacle while aiming cancels a queued split', async () => {
  for (const why of ['off', 'focus', 'object', 'mode']) {
    const s = scene(),
      events = [];
    let active = true;
    const wc = {
      sendInputEvent: (e) => events.push(e),
      executeJavaScript: async () => ({
        ...s.frame,
        selfOwnerId: 1,
        server: why === 'mode' ? 'Teams' : s.frame.server,
        obstacles: why === 'object' ? [{ id: 7, x: 100, y: 0, radius: 55 }] : [],
      }),
    };
    const tracker = {
      store: { read: () => s.state },
      radarSnapshot: s.frame,
      allies: [],
      sameLobby: () => true,
    };
    const d = new Driver(
      {
        move: (x, y) => wc.sendInputEvent({ type: 'mouseMove', x, y }),
        space: async (down) =>
          wc.sendInputEvent({ type: down ? 'keyDown' : 'keyUp', keyCode: 'Space' }),
        read: wc.executeJavaScript,
      },
      tracker,
      () => active,
      () => {},
    );
    const now = Date.now();
    for (let i = 2; i >= 0; i--) {
      s.state.observedAt = s.frame.observedAt = s.frame.networkAt = now - 80 * i;
      const pending = d.tick();
      if (!i) {
        if (why === 'off') d.pause(true);
        if (why === 'focus') active = false;
      }
      await pending;
    }
    assert(events.some((e) => e.type === 'mouseMove'));
    assert(!events.some((e) => e.type === 'keyDown'));
  }
});

test('passes up a split when the target is already in reach', () => {
  const s = scene();
  s.cells[1].x = 102;
  for (let i = 0; i < 10; i++) assert.notEqual(s.step().action, 'split');
});
test('breaks off a long pursuit that is not closing the gap', () => {
  const s = scene();
  s.cells[1].x = 650;
  s.step();
  assert.equal(s.step().reason, 'Closing in');
  for (let i = 0; i < 17; i++) {
    s.cells[1].x += 6;
    s.step();
  }
  assert.equal(s.step().reason, 'Exploring');
});

test('a stretched group resumes movement after launch recovery without re-splitting', () => {
  const s = scene();
  s.step();
  s.cells.push(player(3, -610, 0, 60, true));
  s.frame.count = 2;
  assert.equal(s.step().reason, 'Regrouping');
  for (let i = 0; i < 6; i++) {
    const move = s.step(550);
    assert.equal(move.action, 'move');
    assert.equal(move.reason, 'Closing the gap');
    assert(move.aim.x > 500);
  }
});

test('missing movement confirmation cancels a split and requires another read', async () => {
  const s = scene();
  const inputs = [];
  const driver = new Driver(
    {
      async move(x, y, verify) {
        inputs.push(verify);
        return !verify;
      },
      async read() {
        throw Error('must not try to split');
      },
      async space() {
        throw Error('no key expected');
      },
    },
    { store: { read: () => s.state }, radarSnapshot: s.frame, allies: [] },
    () => true,
    () => {},
  );
  for (let i = 0; i < 4; i++) {
    s.frame.observedAt = s.state.observedAt = s.frame.networkAt = Date.now() - 120 + i * 30;
    await driver.tick();
    if (i === 2) assert.equal(driver.status, 'Movement blocked');
  }
  assert.deepEqual(inputs, [false, true, false]);
});

test('solo Beta2 counters a fresh cluster with a bound triple, but skips a blocked or unbound shot', () => {
  for (const mode of ['clear', 'blocked', 'unbound', 'scattered']) {
    const g = scene();
    g.frame.splitKeys = { 1: 'SPACE', 3: mode === 'unbound' ? null : 'R' };
    const parent = g.cells[1];
    parent.x = 430;
    parent.radius = 56;
    g.step();
    g.step();
    g.cells[1] = { ...parent, radius: 28 };
    for (const [id, x] of [
      [3, 402],
      [4, 454],
      [5, 470],
    ]) {
      const c = player(id, x, mode === 'scattered' ? 115 * (id - 2) : 0, 28);
      c.ownerId = parent.ownerId;
      g.cells.push(c);
    }
    if (mode === 'blocked') g.frame.obstacles = [{ id: 109, x: 280, y: 0, radius: 36 }];
    g.step(50);
    const shot = g.step(50);
    if (mode === 'clear') {
      assert.equal(shot.action, 'split', shot.reason);
      assert.equal(shot.outcome.nativeWaves, 3);
    } else assert.notEqual(shot.action, 'split', mode);
  }
});

test('solo can take a profitable three-contact line without a fresh split, after three observations', () => {
  for (const option of [
    'clear',
    'sparse',
    'protected',
    'crossing',
    'cap',
    'ping',
    'conflict',
    'scattering',
  ]) {
    const g = scene();
    g.frame.splitKeys = { 1: 'SPACE', 2: 'Q' };
    g.cells.splice(1, 1, player(21, 253, 0, 31), player(22, 308, 2, 31), player(23, 365, -1, 31));
    if (option === 'sparse') g.cells.pop();
    if (option === 'protected') g.cells[2].protected = true;
    if (option === 'crossing') g.cells.push({ ...player(53, -80, 250, 70), vy: -3200 });
    if (option === 'cap') g.frame.limit = 2;
    if (option === 'ping') g.frame.ping = 170;
    if (option === 'conflict') g.frame.splitKeys[3] = 'Q';
    if (option === 'scattering') g.cells[2].vy = 330;
    for (let i = 0; i < 3; i++) assert.notEqual(g.step(45).action, 'split');
    const shot = g.step(45);
    assert.equal(shot.action === 'split', option === 'clear', option);
    if (option === 'clear') {
      assert.equal(shot.outcome.nativeWaves, 2);
      assert.equal(shot.sweep, true);
    }
  }
});

test('activity shows an input separately from the next observed change and clears on stop', () => {
  const driver = new Driver(
    {},
    {},
    () => true,
    () => {},
  );
  driver.recent = [{ label: 'R ×8', pass: true, at: 1000, packet: 990, count: 1, peak: 1 }];
  const f = { networkAt: 990, ownershipVerified: true, count: 8 };
  driver.observeResult(f, 1030);
  assert.equal(driver.history(1030)[0].result, 'Sent');
  driver.observeResult({ ...f, networkAt: 1020 }, 1050);
  assert.equal(driver.history(1050)[0].result, '1 → 8 pieces');
  driver.pilot.lastPassAt = 1090;
  driver.observeResult({ ...f, networkAt: 1090 }, 1100);
  assert.equal(driver.history(1100)[0].result, 'Pass caught');
  driver.recent.unshift({ label: 'W', at: 1150, eject: true, packet: 1090 });
  assert.equal(driver.history(2500)[0].result, 'Unconfirmed');
  driver.pause(true);
  assert.deepEqual(driver.history(), []);
});

test('221 of 256 pieces in a crowded field keep steering without authorizing a split', () => {
  const g = scene('Megasplit');
  g.frame.limit = 256;
  g.frame.count = 221;
  g.cells[0].radius = 240;
  g.cells[1].x = 390;
  g.cells[1].radius = 90;
  for (let n = 0; n < 220; n++) {
    g.cells.push(
      player(10 + n, -300 - n * 3, (n % 8) * 8, 9, true),
      player(800 + n, 1800 + n * 4, 600, 36),
    );
  }
  g.step();
  let move = g.step();
  assert.equal(move.action, 'move');
  assert.equal(move.reason, 'Driving forward');
  assert(move.aim.x > 500);
  g.cells.push(player(3000, 350, 0, 320));
  move = g.step();
  assert.equal(move.action, 'move');
  assert.equal(move.reason, 'Escaping');
  assert(move.aim.x < 500);
  g.frame.count--;
  assert.equal(g.step().action, 'wait');
});
