const test = require('node:test');
const assert = require('node:assert/strict');
const { setupMate } = require('../extension/team-setup.mjs');

function pair() {
  const actions = [];
  const player = (id) => {
    const info = { id, region: 'EU', server: 'Beta2', live: true, members: [] };
    const frame = {
      ownershipVerified: true,
      server: 'Beta2',
      lobby: 'EU2',
      selfOwnerId: id,
      observedAt: Date.now(),
    };
    return {
      info,
      frame,
      ready: true,
      isDestroyed: () => false,
      tracker: { radarSnapshot: frame },
      session: {
        async party(action, data) {
          if (action === 'info') return info;
          actions.push({ id, action, data });
          return true;
        },
      },
    };
  };
  const host = player(12),
    mate = player(28);
  mate.setup = { at: 0, role: 'player', spawn: true };
  return {
    host,
    mate,
    actions,
    async tick() {
      mate.setup.at = 0;
      await setupMate(host, mate);
      return mate.setup.label;
    },
  };
}
test('joining by code takes priority, and membership stops retries', async () => {
  const { tick, actions, host, mate } = pair();
  host.info.party = 'abc';
  assert.equal(await tick(), 'Joining party');
  assert.equal(actions[0].action, 'join');
  assert.equal(actions[0].data.party, 'abc');
  await tick();
  mate.info.party = 'abc';
  assert.equal(await tick(), 'In party');
  assert.equal(actions.length, 1);
});
test('same server name alone cannot authorize an invitation', async () => {
  const { tick, actions, mate } = pair();
  mate.frame.lobby = 'other';
  assert.equal(await tick(), 'Waiting for lobby');
  mate.frame.lobby = 'EU2';
  mate.frame.observedAt = Date.now() - 400;
  assert.equal(await tick(), 'Waiting for lobby');
  mate.frame.observedAt = Date.now();
  mate.frame.ownershipVerified = false;
  assert.equal(await tick(), 'Waiting for lobby');
  assert.equal(actions.length, 0);
});
test('pending invites need an outgoing invitation to that player', async () => {
  const { tick, actions, mate } = pair();
  mate.info.pending = true;
  assert.equal(await tick(), 'Check invite');
  assert.equal(actions.length, 0);
  mate.info.pending = false;
  assert.equal(await tick(), 'Invite sent');
  assert.equal(actions[0].data.other, 28);
  mate.setup.party.next = Date.now() - 1;
  mate.info.pending = true;
  assert.equal(await tick(), 'Check invite');
  assert.equal(actions.length, 1);
});
test('respect a different active party, duplicate identity and manual naming', async () => {
  const { tick, actions, mate } = pair();
  mate.info.party = 'different';
  assert.equal(await tick(), 'Check party');
  mate.info.id = 12;
  assert.equal(await tick(), 'Waiting for IDs');
  Object.assign(mate.info, { menu: true, live: false, server: 'Other' });
  mate.setup.manualName = true;
  mate.info.nameFocus = true;
  assert.equal(await tick(), 'Typing');
  assert.equal(actions.length, 0);
});
test('cancel stops in-flight setup before any clicks', async () => {
  const { tick, actions, mate } = pair();
  const attempt = tick();
  mate.setup.cancelled = true;
  await attempt;
  assert.equal(actions.length, 0);
});

test('after a name edit the player still joins the selected server and keeps that name', async () => {
  const { tick, actions, mate } = pair();
  Object.assign(mate.info, { menu: true, live: false, server: '', nameFocus: false });
  mate.setup.manualName = true;
  await tick();
  await tick();
  assert.deepEqual(
    actions.map((a) => a.action),
    ['connect'],
  );
  assert.equal(actions[0].data.server, 'Beta2');
  mate.info.server = 'Beta2';
  await tick();
  assert.equal(actions[1].action, 'spawn');
  assert.equal(actions[1].data.name, undefined);
});
test('only P1 may invite, including after a failed attempt', async () => {
  const { tick, actions, host, mate } = pair();
  const original = host.session.party;
  host.session.party = (action, data) => (action === 'invite' ? false : original(action, data));
  assert.equal(await tick(), 'Check P1 chat');
  assert.deepEqual(actions, []);
  host.session.party = original;
  mate.setup.party.lookupAt = 0;
  assert.equal(await tick(), 'Invite sent');
  host.info.pending = true;
  assert.equal(await tick(), 'Check invite');
  assert.equal(actions.length, 1);
  host.info.pending = false;
  mate.info.pending = true;
  await tick();
  await tick();
  assert.equal(actions.length, 2);
  assert.equal(actions[1].id, 28);
  assert.equal(actions[1].action, 'accept');
  assert.equal(actions[1].data.other, 12);
});
test('a chat draft always wins over a party command', async () => {
  const { tick, actions, host } = pair();
  host.info.draft = true;
  assert.equal(await tick(), 'Clear P1 chat draft to invite');
  assert.equal(actions.length, 0);
});
test('an unrelated ambiguous cell does not block the party; missing self proof still does', async () => {
  const { tick, actions, mate } = pair();
  const frame = mate.frame;
  Object.assign(frame, {
    ownershipVerified: false,
    selfVerified: true,
    ownershipSource: 'wasm-correlated-v1',
    alive: true,
    menu: false,
    count: 1,
    networkAt: Date.now(),
    cells: [{ ownerId: 28, isSelf: true }, { ownerId: null }],
  });
  frame.networkAt -= 400;
  await tick();
  assert.equal(actions.length, 0);
  frame.networkAt = Date.now();
  frame.count = 2;
  await tick();
  assert.equal(actions.length, 0);
  frame.count = 1;
  assert.equal(await tick(), 'Invite sent');
  assert.equal(actions[0].data.other, 28);
});

test('private invite is initiated once by P1 and confirmed by both native panels', async () => {
  const { host, mate, tick, actions } = pair();
  host.info.name = 'Captain';
  assert.equal(await tick(), 'Invite sent');
  host.info.inParty = mate.info.pending = true;
  assert.equal(await tick(), 'Invite accepted');
  mate.info.pending = false;
  mate.info.inParty = true;
  assert.equal(await tick(), 'In party');
  mate.setup.party.next = 0;
  assert.equal(await tick(), 'In party');
  assert.deepEqual(
    actions.map((a) => [a.id, a.action]),
    [
      [12, 'invite'],
      [28, 'accept'],
    ],
  );
  assert.equal(actions[1].data.leader, 'Captain');
  mate.info.inParty = false;
  assert.equal(await tick(), 'Party ended');
});

test('mutual roster evidence identifies an already joined pair and expires on removal', async () => {
  const { host, mate, tick, actions } = pair();
  host.info.inParty = mate.info.inParty = true;
  host.info.members = [mate.info.id];
  mate.info.members = [host.info.id];
  assert.equal(await tick(), 'In party');
  assert.equal(mate.setup.party.hostId, host.info.id);
  assert.equal(mate.setup.party.mateId, mate.info.id);
  assert.equal(mate.setup.party.lobby, 'EU2');
  assert.equal(mate.setup.party.roster, true);
  assert.equal(actions.length, 0);
  host.info.members = [];
  assert.equal(await tick(), 'Party ended');
  assert.equal(mate.setup.party.confirmed, false);
});
