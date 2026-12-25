const test = require('node:test');
const assert = require('node:assert/strict');
const { createMemoryOwnership } = require('../extension/tracking/memory-ownership.mjs');
const { CellStore } = require('../extension/tracking/cell-store.mjs');
function fixture() {
  const memory = new WebAssembly.Memory({ initial: 34 }),
    f = new Float32Array(memory.buffer),
    u = new Uint32Array(memory.buffer),
    base = 64;
  const write = (id, x, y, r, owner, flags = 0x4102) => {
    const i = base / 4 + id * 8;
    f.set([x, y, r, x, y, r], i);
    u[i + 6] = (owner << 16) | flags;
  };
  write(3, 10, 20, 5, 500);
  write(7, 50, 60, 8, 77);
  const cells = [
    { id: 1001, x: 10, y: 20, radius: 5, isPlayer: true },
    { id: 1002, x: 50, y: 60, radius: 8, isPlayer: true },
  ];
  const packet = new ArrayBuffer(17),
    v = new DataView(packet);
  v.setUint8(0, 2);
  for (const [offset, id, x, y, r] of [
    [1, 3, 10, 20, 5],
    [9, 7, 50, 60, 8],
  ]) {
    v.setUint16(offset, id, true);
    v.setInt16(offset + 2, x, true);
    v.setInt16(offset + 4, y, true);
    v.setUint16(offset + 6, r, true);
  }
  const owner = createMemoryOwnership(memory, cells, null);
  for (let n = 0; n < 3; n++) owner.observePacket(packet, 1000);
  const hud = { id: 500, cells: 1 };
  for (const t of [1000, 1100, 1200]) owner.enrich(cells, hud, t);
  return { owner, cells, packet, write, hud, memory };
}
test('correlated cell table supplies server IDs and ownership without hardcoded addresses', () => {
  const { owner, cells, hud } = fixture();
  const s = owner.enrich(cells, hud, 1200);
  assert.equal(owner.status().calibrated, true);
  assert.equal(s.ownershipVerified, true);
  assert.deepEqual(
    s.cells.map((c) => [c.serverId, c.ownerId, c.isSelf]),
    [
      [3, 500, true],
      [7, 77, false],
    ],
  );
});
test('ambiguous positions and HUD mismatches withdraw ownership verification', () => {
  const { owner, cells, hud, write } = fixture();
  write(9, 50, 60, 8, 88);
  assert.equal(owner.enrich(cells, hud, 1300).ownershipVerified, false);
  assert.equal(owner.enrich(cells, { ...hud, cells: 2 }, 1300).ownershipVerified, false);
});
test('disconnects and player-ID changes cannot retain verified ownership', () => {
  const { owner, cells, hud } = fixture();
  assert.equal(owner.enrich(cells, hud, 1400).ownershipVerified, false);
  assert.equal(owner.enrich(cells, { id: 77, cells: 1 }, 1200).ownershipVerified, false);
});
test('split pieces get distinct server IDs and the same owner', () => {
  const { owner, cells, hud, write, packet } = fixture();
  write(8, 25, 30, 3, 500);
  const next = [...cells, { id: 1003, x: 25, y: 30, radius: 3, isPlayer: true }];
  owner.observePacket(packet, 1300);
  const result = owner.enrich(next, { ...hud, cells: 2 }, 1300);
  assert.equal(result.ownershipVerified, true);
  assert.equal(result.cells.filter((c) => c.isSelf).length, 2);
  assert.equal(result.cells[2].serverId, 8);
});
test('shared store accepts only complete, fresh correlated ownership', () => {
  const { owner, cells, hud } = fixture();
  const store = new CellStore();
  const snapshot = { ...owner.enrich(cells, hud, 1200), observedAt: 1200 };
  store.update(snapshot, 1200);
  assert.equal(store.read(1200).ownershipVerified, true);
  assert.equal(store.read(1200).selfOwnerId, 500);
  assert.equal(store.read(1400).ownershipVerified, false);
  store.update({ ...snapshot, observedAt: 1300, ownershipSource: 'guess' }, 1300);
  assert.equal(store.read(1300).ownershipVerified, false);
  assert.equal(store.read(1300).cells[0].ownerId, null);
  assert.equal(store.update({ ...snapshot, observedAt: 1250 }, 1300), false);
});

test('overlapping opponents preserve only the independently verified local player', () => {
  const { owner, cells, hud, write } = fixture();
  write(9, 50, 60, 8, 88);
  const result = owner.enrich(cells, hud, 1300);
  assert.equal(result.ownershipVerified, false);
  assert.equal(result.selfVerified, true);
  const store = new CellStore();
  store.update({ ...result, count: 1, observedAt: 1300 }, 1300);
  const state = store.read(1300);
  assert.equal(state.selfVerified, true);
  assert.equal(state.ownershipVerified, false);
  assert.equal(state.cells[0].ownerId, 500);
  assert.equal(state.cells[1].ownerId, null);
  assert.equal(store.read(1400).selfVerified, false);
  assert.equal(owner.enrich(cells, { ...hud, cells: 2 }, 1300).selfVerified, false);
});
test('overlap on the local cell withholds identity for pairing too', () => {
  const { owner, cells, hud, write } = fixture();
  write(9, 10, 20, 5, 88);
  const result = owner.enrich(cells, hud, 1300);
  assert.equal(result.selfVerified, false);
});

test('hidden tracking reads updated network targets, vetoes attacks and expires with the feed', () => {
  const { owner, hud, memory, packet } = fixture();
  const f = new Float32Array(memory.buffer);
  f[16 + 3 * 8 + 3] = 130;
  owner.observePacket(packet, 1300);
  const b = owner.background(hud, 1301);
  assert.equal(b.cells[0].x, 130);
  assert.equal(b.selfVerified, true);
  assert.equal(b.ownershipVerified, false);
  assert.equal(owner.background({ ...hud, id: 77 }, 1301), null);
  assert.equal(owner.background({ ...hud, cells: 2 }, 1301), null);
  assert.equal(owner.background(hud, 1550), null);
});

test('one unknown opponent does not turn a verified ally into a threat', () => {
  const { owner, cells, hud } = fixture();
  const result = owner.enrich(
    [...cells, { id: 1003, x: 500, y: 25, radius: 14, isPlayer: true }],
    hud,
    1300,
  );
  const store = new CellStore();
  store.update({ ...result, count: 1, observedAt: 1300 }, 1300);
  const state = store.read(1300);
  assert.equal(state.ownershipVerified, false);
  assert.deepEqual(
    state.cells.map((c) => c.ownerId),
    [500, 77, null],
  );
});
