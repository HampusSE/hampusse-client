// Use the original game controls so Gota handles region and membership changes.
export function nativeAction(action, data, frame) {
  const el = (id) => document.getElementById(id);
  const shown = (e) =>
    !!e && e.checkVisibility({ visibilityProperty: true }) && !e.disabled && !e.closest('[inert]');
  const idText = el('pId')?.textContent || document.querySelector('.top-left')?.textContent || '';
  const id =
    Number(
      el('pId')?.querySelector('span')?.textContent || idText.match(/\bID\s*:\s*(\d+)/i)?.[1],
    ) || 0;
  const selected = document.querySelector('.server-selected, [id^="s_"][aria-selected=true]');
  const rowName = (row) =>
    row?.dataset.server ||
    row?.querySelector('.server-table-name')?.textContent?.trim() ||
    (row?.id.startsWith('s_') ? row.id.slice(2) : row?.cells?.[0]?.textContent?.trim()) ||
    '';
  const region = (row) =>
    row?.closest('[data-region]')?.dataset.region || row?.closest('tbody')?.id || '';
  const connected = el('pServer')?.querySelector('span')?.textContent?.trim() || '';
  // Before Play the selected row is authoritative. The HUD still shows the previous match.
  const choosing =
    shown(el('main')) &&
    !(Number(el('pCells')?.querySelector('span')?.textContent?.split('/')[0]) > 0);
  const server = (choosing && rowName(selected)) || connected;
  const popup = el('popup-party');
  const inviteButton = popup?.querySelector('#btn-accept, [data-action="accept"]');
  const pending = shown(popup) && shown(inviteButton);
  const code = el('party-code-input');
  const party = code?.readOnly && /^[a-z0-9_-]{3,48}$/i.test(code.value) ? code.value : '';
  const menu = shown(el('main'));
  if (action === 'respawn') {
    if (
      menu ||
      pending ||
      server !== data.server ||
      id !== data.id ||
      !id ||
      !frame ||
      Date.now() - frame.observedAt > 200 ||
      frame.count !== 0 ||
      frame.menu ||
      Number(el('pCells')?.querySelector('span')?.textContent?.split('/')[0]) !== 0 ||
      document.activeElement?.matches('input,textarea,select,[contenteditable=true]') ||
      document.querySelector('#hampusse-hud.editing') ||
      shown(el('popup-login'))
    )
      return null;
    const bind = el('kRespawn');
    const label = bind?.getAttribute('aria-label') || bind?.title || bind?.textContent || '';
    return (
      label
        .trim()
        .match(/(?:^|:\s*)([A-Z])$/i)?.[1]
        ?.toUpperCase() || null
    );
  }
  if (action === 'info')
    return {
      id: Number.isSafeInteger(id) && id > 0 ? id : 0,
      server,
      party,
      menu,
      typing:
        document.activeElement !== el('name-box') &&
        (document.activeElement?.matches('input,textarea,select') ||
          document.activeElement?.isContentEditable),
      nameFocus: document.activeElement === el('name-box'),
      draft: !!el('chat-input')?.value,
      name: el('name-box')?.value.trim().slice(0, 60) || '',
      inParty: shown(el('party-canvas')),
      region: rowName(selected) === server ? region(selected) : '',
      pending,
      members: [...document.querySelectorAll('#party-panel [data-player-id]')]
        .map((e) => Number(e.dataset.playerId))
        .filter(Number.isSafeInteger),
      live: Number(el('pCells')?.querySelector('span')?.textContent?.split('/')[0]) > 0,
    };
  if (action === 'connect' && menu && data.server) {
    const candidates = [...document.querySelectorAll('.server-row,[id^="s_"]')].filter(
      (row) => rowName(row) === data.server,
    );
    const rows =
      data.region && candidates.some((row) => region(row))
        ? candidates.filter((row) => region(row) === data.region)
        : candidates;
    if (rows.length !== 1) return false;
    const row = rows[0];
    if (!shown(row)) {
      const area = region(row).match(/^servers-body-([a-z0-9_-]+)$/i)?.[1];
      const tab =
        [...document.querySelectorAll('.server-tab')].find(
          (t) => t.getAttribute('aria-controls') === region(row),
        ) ||
        (area && el('server-tab-' + area));
      if (shown(tab)) tab.click();
      else if (shown(el('btn-servers'))) el('btn-servers').click();
    }
    if (!shown(row) || row.getAttribute('aria-disabled') === 'true') return false;
    row.scrollIntoView({ block: 'nearest' });
    row.click();
    return true;
  }
  if (!server || server !== data.server || id !== data.id) return false;
  if (action === 'scout' && menu) {
    const spec = el('btn-spec');
    if (!shown(spec)) return false;
    el('name-box')?.blur();
    spec.click();
    return true;
  }
  if (action === 'spawn' && menu) {
    const box = el('name-box'),
      play = el('btn-play');
    if (!shown(play) || !shown(box)) return false;
    box.blur();
    if (data.name) {
      box.value = data.name;
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    play.click();
    return true;
  }
  if (action === 'join' && data.party) {
    const field = document.querySelector(
      '#party-join-code, #join-party-code, input[data-party-join], #party-code-input:not([readonly])',
    );
    const join = document.querySelector(
      '#btn-party-join, #btn-join-party, button[data-party-join]',
    );
    if (
      !shown(field) ||
      field.readOnly ||
      !join?.checkVisibility({ visibilityProperty: true }) ||
      field.value
    )
      return false;
    field.value = data.party;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    if (!shown(join)) return false;
    join.click();
    return true;
  }
  if (
    !Number.isInteger(data.other) ||
    data.other <= 0 ||
    data.other >= 65536 ||
    id === data.other ||
    id <= 0
  )
    return false;
  if (action === 'invite') {
    const chat = el('chat-input');
    if (
      !shown(chat) ||
      menu ||
      pending ||
      chat.value ||
      chat.readOnly ||
      document.activeElement === chat ||
      document.activeElement?.matches('input,textarea,select,[contenteditable=true]') ||
      !(frame?.ownershipVerified || frame?.selfVerified) ||
      frame.selfOwnerId !== id ||
      Date.now() - frame.observedAt > 200 ||
      frame.server !== server
    )
      return false;
    // The party shortcut is a chat channel. Only /invite takes a player ID.
    const command = '/invite ' + data.other;
    const previous = document.activeElement;
    chat.focus({ preventScroll: true });
    if (document.activeElement !== chat || chat.value) return false;
    chat.value = command;
    chat.dispatchEvent(new Event('input', { bubbles: true }));
    if (chat.value !== command) return false;
    const enter = {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
    };
    chat.dispatchEvent(new KeyboardEvent('keydown', enter));
    if (chat.value === command) chat.dispatchEvent(new KeyboardEvent('keyup', enter));
    const sent = chat.value === '';
    if (chat.value === command) chat.value = '';
    if (document.activeElement === chat) chat.blur();
    if (previous !== document.body && previous?.isConnected)
      previous.focus({ preventScroll: true });
    return sent;
  }
  if (action === 'accept') {
    if (!pending || !data.sent) return false;
    const text = el('popup-party-text') || popup;
    const accept = inviteButton;
    const ids = [
      popup,
      text,
      accept,
      ...popup.querySelectorAll(
        '[data-player-id],[data-inviter-id],[data-sender-id],[playerid],.chat-name[data-id]',
      ),
    ]
      .flatMap((e) => [
        e.dataset.playerId,
        e.dataset.senderId,
        e.dataset.inviterId,
        e.getAttribute('playerid'),
        e.matches('.chat-name') && e.dataset.id,
      ])
      .filter(Boolean)
      .map(Number);
    const matches = [...text.textContent.matchAll(/\bID\s*[:#]?\s*(\d+)\b/gi)];
    if (matches.length > 1) return false;
    if (matches.length) {
      // Only trust an unstructured ID for a recent, targeted outgoing invitation.
      if (!ids.length && !data.sent) return false;
      ids.push(Number(matches[0][1]));
    }
    if (ids.length) {
      if (!ids.every((n) => n === data.other)) return false;
    } else {
      // Current Beta2 only names the inviter. Require a fresh targeted request
      // and the leader's own party panel before accepting this exact popup.
      if (
        !data.leader ||
        !data.sentAt ||
        Date.now() - data.sentAt > 3000 ||
        Date.now() < data.sentAt ||
        shown(el('party-canvas')) ||
        text === popup ||
        text.textContent.trim().replace(/\s+/g, ' ') !==
          data.leader.replace(/\s+/g, ' ') + ' has invited you to a party.'
      )
        return false;
    }
    accept.click();
    return true;
  }
  return false;
}

async function act(client, action, data = {}) {
  if (!client.ready || client.isDestroyed()) return null;
  return client.session.party(action, data);
}

function sameLobby(host, mate, a, b) {
  const f = host.tracker.radarSnapshot,
    g = mate.tracker.radarSnapshot;
  const fresh = (frame, player) =>
    (frame?.ownershipVerified ||
      (frame?.selfVerified &&
        frame.ownershipSource === 'wasm-correlated-v1' &&
        frame.alive &&
        !frame.menu &&
        frame.count > 0 &&
        frame.count === frame.cells?.filter((c) => c.isSelf && c.ownerId === player.id).length &&
        Date.now() - frame.networkAt <= 210 &&
        frame.networkAt <= Date.now() + 25)) &&
    frame.selfOwnerId === player.id &&
    frame.server === player.server &&
    frame.lobby &&
    Date.now() - frame.observedAt <= 250;
  return fresh(f, a) && fresh(g, b) && f.lobby === g.lobby;
}

export async function setupMate(host, mate) {
  const setup = mate.setup;
  const now = Date.now();
  if (
    !setup ||
    setup.cancelled ||
    setup.busy ||
    now - setup.at < 300 ||
    !host?.ready ||
    !mate.ready
  )
    return;
  setup.at = now;
  setup.busy = true;
  const current = () =>
    !setup.cancelled &&
    !host.isDestroyed() &&
    !mate.isDestroyed() &&
    host.ready &&
    mate.ready &&
    mate.setup === setup;
  const status = (label) => {
    setup.label = label;
  };
  try {
    const [a, b] = await Promise.all([act(host, 'info'), act(mate, 'info')]);
    if (!a || !b || !current()) return;
    if (
      b.typing ||
      (b.nameFocus && setup.manualName) ||
      (mate.editing && !b.pending && !b.nameFocus)
    )
      return status('Typing');
    if (!a.server) return status('Choose P1 server');
    const target = JSON.stringify([a.region, a.server]);
    if (setup.target !== target) {
      setup.target = target;
      setup.connects = 0;
      setup.connectAt = 0;
      setup.lookups = 0;
      setup.spawned = false;
      setup.plays = 0;
      setup.playAt = 0;
      setup.key = null;
    }
    if (a.server !== b.server || (a.region && b.region && a.region !== b.region)) {
      if (b.live || !b.menu || !setup.spawn) return status('Join ' + a.server);
      if (setup.connects >= 3 || setup.lookups >= 30) return status('Select ' + a.server);
      if (now >= setup.connectAt) {
        setup.lookups++;
        setup.connectAt = now + 650;
        if (await act(mate, 'connect', { server: a.server, region: a.region })) {
          setup.connects++;
          setup.connectAt = now + 2500;
        }
      }
      return status('Connecting to ' + a.server);
    }
    const scout = setup.role === 'scout';
    if (!b.live && b.menu) {
      if (!setup.spawn || setup.spawned || setup.plays >= 2)
        return status(scout ? 'Press Spectate' : 'Press Play');
      if (now >= setup.playAt) {
        setup.playAt = now + 4000;
        if (
          await act(mate, scout ? 'scout' : 'spawn', {
            server: b.server,
            id: b.id,
            name: setup.manualName ? undefined : setup.name,
          })
        )
          setup.plays++;
      }
      return status('Joining');
    }
    if (b.live || (scout && setup.plays > 0)) setup.spawned = true;
    if (scout) return status('Spectating');
    if (!a.id || !b.id || a.id === b.id) return status('Waiting for IDs');
    const existing = setup.party;
    const linked =
      existing?.accepted &&
      existing.hostId === a.id &&
      existing.mateId === b.id &&
      existing.lobby === host.tracker.radarSnapshot?.lobby &&
      existing.lobby === mate.tracker.radarSnapshot?.lobby;
    if (
      linked &&
      !existing.ended &&
      (!b.party || b.party === a.party) &&
      a.inParty &&
      b.inParty &&
      !b.pending &&
      !a.pending
    ) {
      existing.confirmed = true;
      return status('In party');
    }
    if (!sameLobby(host, mate, a, b)) {
      const first = host.tracker.radarSnapshot,
        second = mate.tracker.radarSnapshot;
      if (
        first?.lobby &&
        first.lobby === second?.lobby &&
        first.ownershipSource &&
        second.ownershipSource
      ) {
        const missing = [first, second].flatMap((f, i) =>
          f.selfVerified || f.ownershipVerified ? [] : ['P' + (i + 1)],
        );
        if (missing.length) return status('Verifying ' + missing.join(' + '));
        return status('Waiting for fresh positions');
      }
      return status('Waiting for lobby');
    }
    const key = JSON.stringify([a.id, b.id, host.tracker.radarSnapshot.lobby]);
    if (setup.key !== key) {
      setup.key = key;
      setup.party = { attempts: 0, next: 0 };
    }
    const party = setup.party;
    if (b.party && b.party !== a.party) return status('Check party');
    const roster = a.members.includes(b.id) && b.members.includes(a.id);
    party.roster = roster && a.inParty && b.inParty && !a.pending && !b.pending;
    if ((a.party && a.party === b.party) || party.roster) {
      if (party.roster) {
        party.hostId = a.id;
        party.mateId = b.id;
        party.lobby = host.tracker.radarSnapshot.lobby;
      }
      party.confirmed = true;
      return status('In party');
    }
    if (party.confirmed) {
      party.confirmed = false;
      party.ended = true;
    }
    if (party.ended) return status('Party ended');
    if (b.inParty) return status('Check party');
    const sent = party.attempts > 0 && now < party.next;
    const remote = {
      id: b.id,
      server: b.server,
      other: a.id,
      sent,
      sentAt: party.sentAt,
      leader: a.inParty && party.name === a.name ? a.name : '',
    };
    const local = { id: a.id, server: a.server, other: b.id, sent };
    if (b.pending || a.pending) {
      if (!sent || !current() || a.typing || a.pending || !b.pending) return status('Check invite');
      if (!party.accepted && (await act(mate, 'accept', remote))) party.accepted = true;
      return status(party.accepted ? 'Invite accepted' : 'Check invite');
    }
    if (!current() || a.typing || host.editing || a.menu) return status('Waiting for P1');
    if (now < party.next) return status(party.accepted ? 'Confirming membership' : 'Joining party');
    if (party.attempts >= 2) return status('Check party');
    if (a.party && !party.requested) {
      party.requested = await act(mate, 'join', { ...remote, party: a.party });
      if (party.requested) {
        party.next = now + 4500;
        return status('Joining party');
      }
    }
    if (!current() || !sameLobby(host, mate, a, b)) return;
    if (now < (party.lookupAt || 0)) return;
    party.lookupAt = now + 750;
    if (a.draft) return status('Clear P1 chat draft to invite');
    const invited = await act(host, 'invite', local);
    if (!current()) return;
    if (invited) {
      party.sentAt = now;
      party.name = a.name;
      party.hostId = a.id;
      party.mateId = b.id;
      party.lobby = host.tracker.radarSnapshot.lobby;
      party.attempts++;
      party.accepted = false;
      party.next = now + 12000;
      return status('Invite sent');
    }
    party.lookupAt = now + 5000;
    return status('Check P1 chat');
  } finally {
    setup.busy = false;
  }
}
