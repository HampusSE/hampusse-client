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
  const server = el('pServer')?.querySelector('span')?.textContent?.trim() || '';
  const popup = el('popup-party');
  const inviteButton = popup?.querySelector('#btn-accept, [data-action="accept"]');
  const pending = shown(popup) && shown(inviteButton);
  const code = el('party-code-input');
  const party = code?.readOnly && /^[a-z0-9_-]{3,48}$/i.test(code.value) ? code.value : '';
  const menu = shown(el('main'));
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
  if (!data.other || id === data.other) return false;
  if (action === 'invite') {
    const context = el('context-menu');
    if (menu || pending) return false;
    const sendInvite = () => {
      const invite = el('menu-invite') || context?.querySelector('[data-action="invite"]');
      const name = el('context-name');
      const ids = [
        context?.getAttribute('selected'),
        context?.dataset.playerId,
        invite?.dataset.playerId,
        invite?.dataset.inviteId,
        name?.dataset.playerId,
        name?.textContent?.match(/\bID\s*[:#]?\s*(\d+)\b/i)?.[1],
      ]
        .filter(Boolean)
        .map(Number);
      if (!ids.length || !ids.every((n) => n === data.other) || !shown(invite)) return false;
      invite.click();
      return true;
    };
    if (shown(context)) return sendInvite();
    const direct = [...document.querySelectorAll('button[data-invite-id]')].find(
      (e) => shown(e) && Number(e.dataset.inviteId) === data.other,
    );
    if (direct) {
      direct.click();
      return true;
    }
    if (!context) return false;
    const row = [
      ...document.querySelectorAll(
        '[data-player-id], .chat-name[data-id], .chat-name[playerid], .chat-name[pid], .chat-name[data-playerid], .player-name[data-id]',
      ),
    ].find(
      (e) =>
        shown(e) &&
        !e.closest('.popup-panel') &&
        Number(
          e.dataset.playerId ||
            e.dataset.playerid ||
            e.dataset.id ||
            e.getAttribute('playerid') ||
            e.getAttribute('pid'),
        ) === data.other,
    );
    let target = row,
      point = {};
    if (!row) {
      // No chat line yet. Only use a visible piece belonging to the other view.
      const canvas = el('canvas');

      if (
        !shown(canvas) ||
        !frame?.ownershipVerified ||
        frame.selfOwnerId !== id ||
        Date.now() - frame.observedAt > 200 ||
        !frame.matrix
      )
        return false;
      const [a, b, c, d, x, y] = frame.matrix;
      const piece = frame.cells.find((cell) => {
        if (!cell.isPlayer || cell.ownerId !== data.other) return false;
        point = { clientX: a * cell.x + c * cell.y + x, clientY: b * cell.x + d * cell.y + y };
        return document.elementFromPoint(point.clientX, point.clientY) === canvas;
      });
      if (!piece) return false;
      target = canvas;
    }
    target.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, ...point }),
    );
    return sendInvite();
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
    if (!ids.length || !ids.every((n) => n === data.other)) return false;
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
    frame?.ownershipVerified &&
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
    if (!sameLobby(host, mate, a, b)) return status('Waiting for lobby');
    const key = JSON.stringify([a.id, b.id, host.tracker.radarSnapshot.lobby]);
    if (setup.key !== key) {
      setup.key = key;
      setup.party = { attempts: 0, next: 0 };
    }
    const party = setup.party;
    if (b.party && b.party !== a.party && !(party.reverse && now < party.next && !a.party))
      return status('Check party');
    if (
      (a.party && a.party === b.party) ||
      (a.members.includes(b.id) && b.members.includes(a.id))
    ) {
      party.confirmed = true;
      return status('In party');
    }
    if (party.confirmed) return status('Party ended');
    const sent = party.attempts > 0 && now < party.next;
    const remote = { id: b.id, server: b.server, other: a.id, sent };
    const local = { id: a.id, server: a.server, other: b.id, sent };
    if (b.pending || a.pending) {
      if (!sent || !current() || a.typing || (party.reverse ? !a.pending : !b.pending))
        return status('Check invite');
      if (
        !party.accepted &&
        (await act(party.reverse ? host : mate, 'accept', party.reverse ? local : remote))
      )
        party.accepted = true;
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
    let invited = await act(host, 'invite', local);
    party.reverse = false;
    if (!invited && !a.party && !b.party && current() && sameLobby(host, mate, a, b)) {
      invited = await act(mate, 'invite', remote);
      party.reverse = !!invited;
    }
    if (invited) {
      party.attempts++;
      party.accepted = false;
      party.next = now + 12000;
      return status('Invite sent');
    }
    return status('Move within sight to invite');
  } finally {
    setup.busy = false;
  }
}
