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
test('reverse party invite is scoped to the two linked IDs and never double accepted', async () => {
  const { tick, actions, host, mate } = pair();
  const original = host.session.party;
  host.session.party = (action, data) => (action === 'invite' ? false : original(action, data));
  assert.equal(await tick(), 'Invite sent');
  assert.equal(actions[0].id, 28);
  assert.equal(actions[0].data.other, 12);
  host.info.pending = true;
  await tick();
  await tick();
  assert.equal(actions.length, 2);
  assert.equal(actions[1].action, 'accept');
  assert.equal(actions[1].data.other, 28);
  host.info.pending = false;
  host.info.members = [28];
  mate.info.members = [12];
  assert.equal(await tick(), 'In party');
});
