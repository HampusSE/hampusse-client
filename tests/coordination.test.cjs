const test = require('node:test');
const assert = require('node:assert/strict');
const { Pilot } = require('../extension/decision/pilot.mjs');
const { SplitReads } = require('../extension/decision/bursts.mjs');
const { readMode } = require('../extension/decision/mode.mjs');
const { formation, pairing, squad } = require('../extension/decision/team.mjs');
function piece(id, x, radius, ownerId = 2, y = 0) {
  return { id, serverId: id, ownerId, x, y, radius, isPlayer: true, isSelf: false, vx: 0, vy: 0 };
}
const burst = () => [piece(2, 155, 48), piece(3, 215, 48), piece(4, 240, 48), piece(5, 270, 48)];
test('split read requires shrink, nearby sibling mass and a continuous observation', () => {
  const reads = new SplitReads();
  const before = [piece(2, 155, 96)];
  reads.update(before, 1000);
  assert.equal(reads.update([...before, piece(7, 150, 30)], 1050).size, 0);
  reads.update(before, 1100);
  assert.equal(reads.update([piece(2, 155, 48), piece(4, 150, 12)], 1150).size, 0);
  reads.update(before, 1200);
  assert.equal(reads.update(burst(), 1600).size, 0);
  reads.update(before, 1650);
  assert.equal(reads.update(burst(), 1700).get(2).pieces.size, 4);
  assert.equal(reads.update(burst(), 1900).size, 1);
  assert.equal(reads.update(burst(), 2130).size, 0);
});
function replay() {
  const pilot = new Pilot();
  const self = { ...piece(1, 0, 100, 1), isSelf: true };
  let time = 1000,
    packet = 1000;
  return function step(others, team = null, options = {}, fresh = true) {
    time += 33;
    if (fresh) packet = time;
    const state = {
      cells: [self, ...others],
      alive: true,
      ownershipVerified: true,
      observedAt: time,
      selfOwnerId: 1,
    };
    const frame = {
      networkAt: packet,
      observedAt: time,
      count: 1,
      limit: 16,
      server: 'FFA',
      lobby: 'abc',
      menu: false,
      width: 1200,
      height: 600,
      matrix: [1, 0, 0, 1, 600, 300],
      obstacles: [],
      ...options,
    };
    return pilot.update(state, frame, team ? [team.ally] : [], time, team);
  };
}
test('intercept starts on split, attacking requires motion and two different packets', () => {
  const step = replay();
  for (let i = 0; i < 2; i++) step([piece(2, 155, 96)]);
  assert.equal(step(burst().map((c) => ({ ...c, vx: null }))).reason, 'Intercepting');
  assert.equal(step(burst()).reason, 'Countering');
  assert.equal(step(burst(), null, {}, false).action, 'move');
  assert.equal(step(burst()).action, 'split');
});
test('incoming mass already entering reach does not cost another split', () => {
  const step = replay();
  for (let i = 0; i < 2; i++) step([piece(2, 155, 96)]);
  for (let i = 0; i < 5; i++) {
    const moving = burst().map((c) => ({ ...c, vx: (75 - c.x) / 0.09 }));
    assert.notEqual(step(moving).action, 'split');
  }
});
function view(index, x, auto = true) {
  const self = { ...piece(index + 1, x, 100, index + 1), isSelf: true };
  const state = {
    cells: [self, piece(8, 150, 40, 8)],
    observedAt: 1000,
    alive: true,
    selfOwnerId: index + 1,
    ownershipVerified: true,
  };
  const radarSnapshot = {
    lobby: 'A',
    server: 'Beta2',
    mode: 'MegaSplit',
    count: 1,
    observedAt: 1000,
    networkAt: 1000,
    menu: false,
    alive: true,
    partyHash: 'a',
  };
  return { index, id: index + 7, auto, tracker: { store: { read: () => state }, radarSnapshot } };
}
test('Beta2 keeps its tuning under Megasplit and yields to explicit team rules', () => {
  assert.equal(readMode({ server: 'Beta2', mode: 'Megasplit', limit: 384 }).name, 'Beta2');
  assert.equal(readMode({ server: 'Beta2', mode: 'Teams', limit: 384 }).rules.attack, false);
});
test('one player commits to a shared piece, manual lead gets support', () => {
  const a = view(0, 0),
    b = view(1, 300);
  assert(pairing(b, a, 1000).reserved.has(8));
  assert(!pairing(a, b, 1000).reserved.has(8));
  a.auto = false;
  const support = pairing(b, a, 1000);
  assert(support.support);
  assert(!support.reserved.has(8));
  const goal = { reason: 'Exploring' };
  assert.equal(formation(support, goal, []).reason, 'On flank');
  assert.equal(formation(support, goal, [piece(8, 160, 40, 8)]).reason, 'Covering');
  support.local.x = 160;
  assert.equal(formation(support, goal, []).reason, 'Spacing');
  support.local.x = 720;
  assert.equal(formation(support, goal, []).reason, 'Rejoining');
});
test('identity loss keeps a short exclusion without trusting old positions', () => {
  const a = view(0, 0),
    b = view(1, 320);
  const views = [a, b];
  assert(squad(a, views, 1000).team.partyConfirmed);
  assert.equal(pairing(a, b, 1240), null);
  b.tracker.radarSnapshot = null;
  const missing = squad(a, views, 1080);
  assert.deepEqual(missing.allies, [2]);
  assert.equal(missing.team, null);
  assert(missing.uncertain);
  assert.deepEqual(squad(a, views, 1700).allies, []);
});
test('same party can attack but partner in path or uncertain ownership blocks the key', () => {
  for (const [x, uncertain, expected] of [
    [450, false, true],
    [200, false, false],
    [450, true, false],
  ]) {
    const team = pairing(view(0, 0), view(1, x), 1000);
    const step = replay();
    const actions = Array.from(
      { length: 6 },
      () =>
        step([piece(8, 150, 40, 8)], team, { uncertain: true, allyUncertain: uncertain }).action,
    );
    assert.equal(actions.includes('split'), expected);
  }
});

test('a shared contact stops showing as remote when it enters local vision', () => {
  const { RadarStore } = require('../extension/tracking/radar-store.mjs');
  const radar = new RadarStore();
  const frame = { lobby: 'ffa', cells: [piece(4, 200, 270, 4)], partyHash: 'a' };
  radar.update(1, { ...frame, observedAt: 1000 }, 1000);
  radar.update(2, { ...frame, observedAt: 1020 }, 1020);
  const sight = radar.read(1, true, 1020);
  assert.equal(sight.cells.length, 1);
  assert(!sight.cells[0].remote);
  radar.update(1, { ...frame, observedAt: 1040, cells: [] }, 1040);
  assert(radar.read(1, true, 1040).cells[0].remote);
  radar.update(1, { ...frame, observedAt: 1070, cells: [], partyHash: 'other' }, 1070);
  assert.equal(radar.read(1, true, 1070).cells.length, 0);
});

test('simultaneous split families on opposite sides are both detected', () => {
  const reads = new SplitReads();
  reads.update([piece(1, 0, 100), piece(2, 1200, 100)], 1000);
  const event = reads
    .update([piece(1, 0, 71), piece(3, 120, 71), piece(2, 1200, 71), piece(4, 1320, 71)], 1050)
    .get(2);
  assert.deepEqual([...event.pieces].sort(), [1, 2, 3, 4]);
});
test('Beta2 uses the rush split settings from its actual server row', () => {
  assert.equal(readMode({ server: 'Beta2', mode: 'Rush Split (128x)', limit: 384 }).name, 'Beta2');
});
test('distant, newly appeared pieces do not block a verified local split', () => {
  const step = replay();
  const others = [
    piece(3, 155, 40),
    ...Array.from({ length: 400 }, (_, i) => ({
      ...piece(i + 10, 5000 + i, 50, 5),
      vx: null,
      vy: null,
    })),
  ];
  assert(Array.from({ length: 6 }, () => step(others)).some((d) => d.action === 'split'));
});

test('P1 remains party leader while P2 receives a four-piece pass', () => {
  const a = view(0, 0),
    b = view(1, 240);
  for (const v of [a, b])
    Object.assign(v.tracker.radarSnapshot, { partyHash: null, inParty: true });
  b.setup = { party: { confirmed: true, accepted: true, lobby: 'A', hostId: 1, mateId: 2 } };
  a.tracker.radarSnapshot.count = 4;
  const cells = a.tracker.store.read().cells;
  cells[0].radius = 92;
  for (let id = 3; id <= 5; id++) cells.push({ ...piece(id, id * 6, 85, 1), isSelf: true });
  const host = pairing(a, b, 1000),
    mate = pairing(b, a, 1000);
  assert(host.privateParty && mate.privateParty);
  assert(host.consolidate && host.support && mate.consolidate && !mate.support);
  b.tracker.radarSnapshot.inParty = false;
  assert.equal(pairing(a, b, 1000).partyConfirmed, false);
});

test('a modestly larger P2 can receive without changing party leadership', () => {
  const a = view(0, 0),
    b = view(1, 250);
  b.tracker.store.read().cells[0].radius = 112;
  assert(pairing(a, b, 1000).support);
  assert(!pairing(b, a, 1000).support);
  a.auto = false;
  assert(pairing(b, a, 1000).support);
});

test('a brief P1 count mismatch permits P2 steering only in a fresh confirmed party', () => {
  const { steeringGrace } = require('../extension/decision/team.mjs');
  const a = view(0, 0, false),
    b = view(1, 250);
  const peer = a.tracker.radarSnapshot;
  peer.inParty = b.tracker.radarSnapshot.inParty = true;
  const pair = squad(b, [a, b], 1000);
  assert(pair.team.partyConfirmed);
  peer.count = 16;
  const transition = squad(b, [a, b], 1040);
  assert(transition.uncertain);
  assert.equal(transition.team, null);
  assert.deepEqual(transition.allies, [1]);
  assert(steeringGrace(b, a, 1040));
  assert(!steeringGrace(b, a, 1240));
  peer.observedAt = peer.networkAt = 1580;
  assert(steeringGrace(b, a, 1580));
  assert(!steeringGrace(b, a, 1610));
  peer.partyHash = 'other';
  assert(!steeringGrace(b, a, 1580));
  peer.partyHash = 'a';
  peer.selfOwnerId = 7;
  assert(!steeringGrace(b, a, 1580));
});

test('a teammate follows visible host fragments during a delayed mass split update without firing', () => {
  const a = view(0, 0, false),
    b = view(1, 250);
  b.teammate = true;
  const peer = a.tracker.radarSnapshot;
  peer.inParty = b.tracker.radarSnapshot.inParty = true;
  assert(squad(b, [a, b], 1000).team.partyConfirmed);
  peer.count = 128;
  b.tracker.store.read().cells.push(piece(12, 5, 50, 1), piece(13, -160, 80, 1));
  const result = squad(b, [a, b], 1040);
  assert(result.uncertain && result.team.movementOnly);
  assert(!result.team.passOnly);
  const move = formation(result.team, { reason: 'Exploring' }, []);
  assert(move.catching);
  assert(move.direction.x < 0);
  peer.partyHash = 'different';
  assert.equal(squad(b, [a, b], 1050).team, null);
});

test('split reads survive simultaneous losses and expire each wave independently', () => {
  const reads = new SplitReads();
  reads.update([piece(1, 0, 100), piece(2, 980, 42)], 1000);
  const a = [piece(1, 0, 71), piece(3, 120, 71)];
  assert.deepEqual([...reads.update(a, 1050).get(2).pieces], [1, 3]);
  const b = [a[0], piece(3, 120, 50), piece(4, 240, 50)];
  reads.update(a, 1220);
  assert.deepEqual([...reads.update(b, 1300).get(2).pieces], [1, 3, 4]);
  assert.deepEqual([...reads.update(b, 1500).get(2).pieces], [3, 4]);
  assert.equal(reads.update([a[0], piece(3, 120, 71)], 1600).size, 0);
});
test('a replaced or protected parent cannot create a counter window', () => {
  for (const change of [
    (p) => (p.x = 550),
    (p) => (p.protected = true),
    (p) => (p.serverId = null),
  ]) {
    const reads = new SplitReads();
    reads.update([piece(1, 0, 100)], 1000);
    const parent = piece(1, 0, 70);
    change(parent);
    assert.equal(reads.update([parent, piece(3, 120, 70)], 1070).size, 0);
  }
});

test('radar motion is per view and expires on a split, owner change, or last-known marker', () => {
  const { RadarStore } = require('../extension/tracking/radar-store.mjs');
  const radar = new RadarStore();
  const send = (at, c) => {
    radar.update(1, { observedAt: at, lobby: 'test', cells: c ? [c] : [] }, at);
    return radar.read(1, true, at).cells[0];
  };
  assert(!send(1000, piece(1, 0, 500)).motion);
  assert.deepEqual(send(1050, piece(1, 25, 500)).motion, { vx: 500, vy: 0 });
  assert(!send(1100, piece(1, 40, 350)).motion);
  assert(!send(1150, piece(1, 70, 350, 3)).motion);
  assert(send(1200, piece(1, 90, 350, 3)).motion);
  assert(!send(1250, null).motion);
});
