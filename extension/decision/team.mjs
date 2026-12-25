import { clearRead } from './target.mjs';
import { rotation } from './rotation.mjs';
import { readMode } from './mode.mjs';

function largest(pieces) {
  return pieces.reduce((big, p) => (!big || p.radius > big.radius ? p : big), null);
}
function live(client, now) {
  const f = client.tracker.radarSnapshot;
  const state = client.tracker.store.read(now);
  if (
    !Number.isFinite(f?.networkAt) ||
    !Number.isFinite(f?.observedAt) ||
    f.networkAt > now + 25 ||
    f.observedAt > now + 25 ||
    !f?.server ||
    !f.lobby ||
    f.menu !== false ||
    state.stale ||
    !state.alive ||
    !(state.ownershipVerified || state.selfVerified) ||
    f.observedAt !== state.observedAt ||
    now - f.observedAt > 175 ||
    now - f.networkAt > 210
  )
    return null;
  const own = state.cells.filter((c) => c.isSelf);
  if (!own.length || own.length !== f.count) return null;
  return { f, state, own, lead: largest(own) };
}
function pairing(a, b, now = Date.now()) {
  if (!b) return null;
  const local = live(a, now),
    peer = live(b, now);
  if (
    !local ||
    !peer ||
    local.f.lobby !== peer.f.lobby ||
    local.state.selfOwnerId === peer.state.selfOwnerId ||
    readMode(local.f).name !== readMode(peer.f).name ||
    (local.f.partyHash && peer.f.partyHash && local.f.partyHash !== peer.f.partyHash)
  )
    return null;
  const ally = peer.state.selfOwnerId;
  const joined = (session, leader, member) =>
    session?.confirmed &&
    (session.accepted || session.roster) &&
    session.lobby === local.f.lobby &&
    session.hostId === leader &&
    session.mateId === member;
  const privateParty = !!(
    local.f.inParty &&
    peer.f.inParty &&
    (joined(a.setup?.party, ally, local.state.selfOwnerId) ||
      joined(b.setup?.party, local.state.selfOwnerId, ally))
  );

  // One intact receiver can consolidate several split pieces, even when P1
  // has more total mass. Both perspectives must elect the same receiver.
  const canFeed = (donor, receiver) =>
    donor.own.length > 1 &&
    donor.own.length <= 8 &&
    receiver.own.length === 1 &&
    receiver.lead.radius >= donor.lead.radius * 1.03;
  const partyConfirmed =
    privateParty || (!!local.f.partyHash && local.f.partyHash === peer.f.partyHash);
  const mode = readMode(local.f).name;
  const mate = a.index === 0 ? b : a;
  const dedicated =
    mate.teammate &&
    mate.auto &&
    (a.index === 0 || b.index === 0) &&
    ['Beta2', 'High cap', 'FFA'].includes(mode);
  const turn =
    partyConfirmed && (mode === 'Beta2' || dedicated) ? rotation(a, b, local, peer, now) : null;
  const consolidate = turn
    ? !['play', 'waiting', 'catch', 'anchor'].includes(turn.phase)
    : (a.auto && canFeed(local, peer)) || (b.auto && canFeed(peer, local));
  const ratio = local.own.length === 1 && peer.own.length === 1 ? 1.01 : 1.35;
  const strongerPeer = peer.lead.radius > local.lead.radius * ratio;
  const strongerLocal = local.lead.radius > peer.lead.radius * ratio;
  const support = turn
    ? turn.donor === local.state.selfOwnerId
    : consolidate
      ? local.own.length > 1
      : !b.auto || (a.auto && (strongerPeer || (!strongerLocal && a.index > b.index)));
  return {
    ally,
    teammate: !!(dedicated && mate === a),
    turn,
    consolidate,
    localAttack: !!(
      turn?.run &&
      !support &&
      clearRead(local.state, local.f) &&
      clearRead(peer.state, peer.f)
    ),
    movementOnly: !local.state.ownershipVerified || !peer.state.ownershipVerified,
    // A fading unrelated sprite needn't disable a verified two-player pass.
    // Both visible clients still have to identify every donor and receiver.
    passOnly: !!(
      partyConfirmed &&
      turn?.rapid &&
      support &&
      [local, peer].every(
        (v) =>
          v.state.selfVerified &&
          !v.f.background &&
          !v.f.hidden &&
          v.f.ownershipSource === 'wasm-correlated-v1',
      ) &&
      (!local.state.ownershipVerified || !peer.state.ownershipVerified)
    ),
    partner: {
      cells: peer.state.cells,
      count: peer.f.count,
      networkAt: peer.f.networkAt,
      party: peer.f.partyHash,
      ping: peer.f.ping,
      obstacles: peer.f.obstacles,
      disrupted: peer.f.disrupted,
      incoming:
        (turn?.phase === 'catch' && !support) ||
        (b.driver?.pilot?.pending?.received > 0 &&
          b.driver.pilot.pending.owner === local.state.selfOwnerId &&
          now - b.driver.pilot.pending.at < 620),
      recovering:
        b.driver?.pilot?.passUntil > now ||
        b.driver?.pilot?.recoverUntil > now ||
        !!b.driver?.pilot?.pending,
      busy: !!peer.f.editing || b.editing || b.driver?.checking || b.driver?.down,
    },
    privateParty,
    partyConfirmed,
    lead: peer.lead,
    pieces: peer.own,
    support,
    otherAuto: b.auto,
    local: local.lead,
    own: local.own,
    // Only the player better placed to take a particular piece should commit.
    reserved: new Set(
      peer.state.cells
        .filter((c) => {
          if (!b.auto || c.isSelf || c.ownerId === local.state.selfOwnerId) return false;
          const cost = (p) =>
            p.radius < 1.72 * c.radius ? Infinity : Math.hypot(p.x - c.x, p.y - c.y) / p.radius;
          const theirs = cost(peer.lead),
            ours = cost(local.lead);
          return (
            theirs < 2.35 &&
            (theirs < ours - 0.15 || (Math.abs(theirs - ours) <= 0.15 && a.index > b.index))
          );
        })
        .map((c) => c.serverId),
    ),
  };
}
// Recheck after aiming in case a teammate has just started a pass.
export function holdingForPartner(team) {
  const turn = team?.turn;
  if (team?.teammate && turn?.phase !== 'play') return true;
  if (!turn) return false;
  return (
    turn.phase === 'waiting' ||
    ((turn.counter || turn.run) && team.support) ||
    (!team.support && ['anchor', 'catch', 'combine', 'return'].includes(turn.phase))
  );
}

function formation(team, goal, others) {
  if (!team || (goal.reason === 'Regrouping' && !team.teammate && !team.turn?.relay)) return goal;
  let q = team.lead;
  let p = team.local;
  const catching =
    team.teammate &&
    team.partyConfirmed &&
    team.pieces.length >= 2 &&
    !team.support &&
    team.turn?.phase !== 'play';
  if (catching) {
    // Catch at the closest edge, not the centre of the biggest piece.
    const gap = (c) => Math.hypot(c.x - p.x, c.y - p.y) - c.radius;
    q = team.pieces.reduce((a, b) => (gap(a) < gap(b) ? a : b));
  }
  // A front piece can already be in the catch. Bring the trailing pieces
  // into range before braking, even when the front is the largest.
  if (team.support && team.turn?.rapid && team.own?.length > 1) {
    const gapToLane = (c) => Math.hypot(q.x - c.x, q.y - c.y) - q.radius - 2 * c.radius;
    const tail = team.own.reduce((a, b) => (gapToLane(a) > gapToLane(b) ? a : b));
    if (gapToLane(tail) > 0) p = tail;
  }
  const x = q.x - p.x,
    y = q.y - p.y,
    d = Math.hypot(x, y),
    gap = p.radius + q.radius;
  const toward = (x, y) => {
    const len = Math.hypot(x, y) || 1;
    return { x: x / len, y: y / len };
  };
  if (team.turn?.run && team.support) {
    const delta = Math.max(0, Math.min(1, (d - gap * 1.15) / gap));
    const dir = toward(x, y);
    return { reason: 'Covering return', direction: { x: dir.x * delta, y: dir.y * delta } };
  }
  if (team.turn?.rapid && !team.support && !team.turn.relay) return goal;
  if ((team.teammate || team.turn?.relay) && team.turn?.phase !== 'play') {
    const receiving = !team.support || team.pieces.length > 1;
    const spacing = catching ? q.radius + p.radius * 0.62 : gap * (receiving ? 1.12 : 1.04);
    // Brake at split range. A blocked feed should never become a body collision.
    const delta = catching
      ? Math.min(1, Math.max(0, (d - spacing) / Math.max(1, p.radius * 0.6)))
      : Math.min(1, Math.max(-1, (d - spacing) / (gap * 0.42)));
    const lead = Math.min(
      0.18,
      Math.max(0, d - spacing) / Math.max(1, Math.hypot(q.vx || 0, q.vy || 0)),
    );
    const dir = toward(x + (q.vx || 0) * lead, y + (q.vy || 0) * lead);
    const reason =
      d > gap * 1.65
        ? team.turn?.relay
          ? 'Closing for relay'
          : 'Returning to P1'
        : receiving
          ? 'Ready to catch'
          : 'Holding for pass';
    return { reason, catching, direction: { x: dir.x * delta, y: dir.y * delta } };
  }
  if (team.turn?.phase === 'anchor' && !team.support) {
    // Stay one short split away, out of the way of the lead cell.
    const delta = Math.min(1, Math.max(-1, (d / gap - 1.1) * 5));
    const vx = (q.vx || 0) * 0.18,
      vy = (q.vy || 0) * 0.18;
    const dx = x * delta + vx,
      dy = y * delta + vy;
    const scale = Math.max(gap * 0.36, Math.hypot(dx, dy));
    return { reason: 'Ready to catch', direction: { x: dx / scale, y: dy / scale } };
  }
  if (
    team.consolidate &&
    team.partyConfirmed &&
    !team.partner?.busy &&
    !team.partner?.recovering &&
    d > gap * 1.36
  ) {
    return {
      reason: team.support ? 'Setting up pass' : 'Meeting donor',
      direction: toward(x + (q.vx || 0) * 0.15, y + (q.vy || 0) * 0.15),
    };
  }
  if (
    team.turn?.phase === 'play' &&
    !team.support &&
    goal.serverId &&
    goal.direction.x * x + goal.direction.y * y < -0.3 * d
  )
    return goal;
  if (d < gap * 1.35) return { reason: 'Spacing', direction: toward(-x || (!y ? 1 : 0), -y) };
  if (!team.partyConfirmed && team.otherAuto && d > gap * 2.35) {
    const lead = Math.min(0.35, (d / (Math.hypot(q.vx || 0, q.vy || 0) + 1)) * 0.25);
    return {
      reason: team.support ? 'Rejoining' : 'Meeting teammate',
      direction: toward(x + (q.vx || 0) * lead, y + (q.vy || 0) * lead),
    };
  }
  if (!team.support) return goal;
  if (d > gap * 3.4)
    return {
      reason: 'Rejoining',
      direction: toward(x + (q.vx || 0) * 0.25, y + (q.vy || 0) * 0.25),
    };
  // Intercept small attackers threatening the partner. Never aim through the partner.
  const exposed = others
    .filter(
      (t) =>
        !team.reserved.has(t.serverId) &&
        t.radius < 0.69 * p.radius &&
        Math.hypot(t.x - q.x, t.y - q.y) < q.radius * 3.5 &&
        Math.hypot(t.x - p.x, t.y - p.y) < d,
    )
    .sort((a, b) => b.radius - a.radius)[0];
  if (exposed)
    return {
      reason: 'Covering',
      direction: toward(exposed.x - p.x, exposed.y - p.y),
      targetId: exposed.id,
      serverId: exposed.serverId,
    };
  if (goal.serverId && !team.reserved.has(goal.serverId)) return goal;
  const v = toward(q.vx || 1, q.vy || 0);
  const side = x * v.y - y * v.x >= 0 ? 1 : -1;
  const dx = x + (q.vx || 0) * 0.22 - side * v.y * gap * 1.85,
    dy = y + (q.vy || 0) * 0.22 + side * v.x * gap * 1.85;
  return { reason: 'On flank', direction: toward(dx, dy) };
}
// Keep an ally out of target selection even if its owner table is between updates.
function squad(client, clients, now = Date.now()) {
  const frame = client.tracker.radarSnapshot;
  const mates = [],
    allies = new Set();
  let uncertain = false;
  client.lastAllies ??= new Map();
  for (const peer of clients) {
    if (peer === client || peer.role === 'scout') continue;
    const pair = pairing(client, peer, now);
    const other = peer.tracker.radarSnapshot;
    if (pair) {
      client.lastAllies.set(peer.id, {
        lobby: frame.lobby,
        owner: pair.ally,
        confirmed: pair.partyConfirmed,
        at: now,
      });
      mates.push(pair);
      allies.add(pair.ally);
    } else {
      const last = client.lastAllies.get(peer.id);
      if (
        last &&
        frame?.lobby === last.lobby &&
        now - last.at <= 600 &&
        (!other || other.lobby === frame.lobby)
      ) {
        allies.add(last.owner);
        uncertain = true;
      }
      if (other && other.lobby === frame?.lobby && other.menu === false && other.alive) {
        uncertain = true;
        if (other.selfOwnerId) allies.add(other.selfOwnerId);
      }
    }
  }
  // During a mass split the HUD can jump from 1 to 128 before the render
  // count catches up. Keep steering towards the host we can still see.
  const host = clients.find((p) => p.index === 0);
  if (
    !mates.length &&
    client.teammate &&
    host &&
    host !== client &&
    steeringGrace(client, host, now) &&
    host.tracker.radarSnapshot.count >= 2
  ) {
    const ally = client.lastAllies.get(host.id).owner;
    const local = live(client, now);
    const pieces = local?.state.cells.filter((c) => c.ownerId === ally);
    if (pieces?.length >= 2) {
      allies.add(ally);
      uncertain = true;
      mates.push({
        ally,
        teammate: true,
        movementOnly: true,
        partyConfirmed: true,
        local: local.lead,
        pieces,
        lead: largest(pieces),
        support: false,
        reserved: new Set(),
        turn: { phase: 'anchor' },
      });
    }
  }
  const team = mates[0] || null;
  if (team) {
    for (const m of mates.slice(1)) {
      team.partner = null;
      team.teammate = false;
      team.passOnly = false;
      team.localAttack = false;
      team.turn = null;
      team.consolidate = false;
      team.movementOnly ||= m.movementOnly;
      team.pieces.push(...m.pieces);
      team.partyConfirmed = team.partyConfirmed && m.partyConfirmed;
      for (const id of m.reserved) team.reserved.add(id);
    }
  }
  return { team, allies: [...allies], uncertain };
}
// During a split, the HUD count can lead the ownership table by a packet.
// Only permit steering in that gap. squad() still vetoes all split inputs.
export function steeringGrace(game, primary, now = Date.now()) {
  const last = game.lastAllies?.get(primary.id);
  const a = game.tracker.radarSnapshot,
    b = primary.tracker.radarSnapshot;
  return !!(
    last &&
    a?.lobby &&
    last.lobby === a.lobby &&
    b?.lobby === a.lobby &&
    last.confirmed &&
    now - last.at <= 600 &&
    b.alive &&
    !b.menu &&
    a.inParty &&
    b.inParty &&
    (!a.partyHash || !b.partyHash || a.partyHash === b.partyHash) &&
    (!b.selfOwnerId || last.owner === b.selfOwnerId) &&
    last.owner !== a.selfOwnerId &&
    now - b.observedAt <= 210 &&
    now - b.networkAt <= 210 &&
    b.networkAt <= now + 25 &&
    b.observedAt <= now + 25
  );
}
export { pairing, formation, squad };
