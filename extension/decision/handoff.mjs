import { readMode, uniqueKey } from './mode.mjs';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// A teammate can be wider than the whole window. Only the exposed
// part of the transfer is contestable. Check the moving lane up to the catch.
function crossesLane(p, receiver, other, eject = false) {
  const d = distance(receiver, p) || 1;
  const ux = (receiver.x - p.x) / d,
    uy = (receiver.y - p.y) / d;
  const start = eject ? p.radius * 0.88 : 0;
  const end = Math.max(start, d - receiver.radius * 0.8);
  const x = other.x - p.x,
    y = other.y - p.y;
  const along = x * ux + y * uy,
    side = x * uy - y * ux;
  const vx = (other.vx || 0) * 0.3,
    vy = (other.vy || 0) * 0.3;
  const travel = vx * ux + vy * uy,
    lateral = vx * uy - vy * ux;
  const radius =
    other.radius * (other.isPlayer ? 1.22 : 1.05) +
    (eject ? Math.min(p.radius * 0.12, receiver.radius * 0.38) : p.radius * 0.78);
  const near = (t) =>
    Math.hypot(
      Math.max(0, start - along - travel * t, along + travel * t - end),
      side + lateral * t,
    ) < radius;
  if (near(0) || near(1)) return true;
  if (lateral && near(Math.min(1, Math.max(0, -side / lateral)))) return true;
  const speed2 = travel ** 2 + lateral ** 2;
  if (!speed2) return false;
  return [start, end].some((edge) =>
    near(Math.min(1, Math.max(0, ((edge - along) * travel - side * lateral) / speed2))),
  );
}

// A bound R or quad can reach a partner outside a single Space launch.
// Only count waves that remain legal even if none of the pieces land early.
export function passBinding(frame, pieces) {
  const keys = frame.splitKeys || {};
  const smallest = Math.min(...pieces.map((c) => c.radius));
  for (let n = 4; n > 1; n--) {
    const key = uniqueKey(keys, n);
    if (!key) continue;
    if (frame.count * 2 ** n <= frame.limit && smallest >= 32 * Math.sqrt(2 ** (n - 1)))
      return { key, waves: n };
  }
  return null;
}

// Both views must agree on every piece. A radar ghost is never a recipient.
export function handoff(team, state, f, report, confirmed = false) {
  function hold(reason) {
    report?.(reason);
    return null;
  }
  if (
    !team?.partner ||
    !team.partyConfirmed ||
    ['play', 'waiting', 'catch', 'anchor'].includes(team.turn?.phase) ||
    (team.movementOnly && !team.passOnly) ||
    team.pieces.length !== team.partner.count ||
    f.disrupted ||
    f.allyUncertain ||
    f.editing ||
    f.menu ||
    team.partner.busy ||
    team.partner.recovering ||
    team.partner.disrupted ||
    (!team.privateParty && (!f.partyHash || team.partner.party !== f.partyHash))
  )
    return null;
  const mode = readMode(f);
  const rapid = !!team.turn?.rapid;
  const ping = Math.max(f.ping || 0, team.partner.ping || 0);
  if (ping > (rapid ? 225 : 160)) return hold('High ping');
  if (!mode.rules.attack || !['High cap', 'Beta2', 'FFA'].includes(mode.name))
    return hold('Check mode or piece limit');
  const own = state.cells.filter((c) => c.isSelf);
  if (own.length !== f.count) return null;
  const sources = team.support ? own : team.pieces;
  const receivers = team.support ? team.pieces : own;
  if (
    rapid &&
    ((!team.turn.feedingHost && !team.turn.relay) || !team.partner || !team.partyConfirmed)
  )
    return null;
  if (
    receivers.length !== 1 ||
    !sources.length ||
    sources.length > (rapid ? 64 : 8) ||
    sources.length * 2 > mode.limit ||
    (sources.length > 1 && !team.consolidate)
  )
    return null;
  const receiver = receivers[0];
  const radius = Math.max(...sources.map((p) => p.radius));
  const smallest = Math.min(...sources.map((p) => p.radius));
  const total = sources.reduce((sum, p) => sum + p.radius ** 2, 0);
  const quick = !!team.turn;
  const maxRatio = quick && team.turn.feedingHost ? 6 : 3.1;
  // A 100-radius starter needs to split at 100, 71, 50 and 35 for a four-tap pass.
  // This is a planning floor. A rejected split never advances the burst.
  const floor = rapid && mode.name === 'Beta2' ? 32 : mode.rules.minRadius * 1.6;
  const recipient = team.turn?.feedingHost ? 'P1' : 'P2';
  // With a small partner, build a receiving piece first instead of relying
  // on every possible split fitting under the cap.
  let eject = !!(
    team.turn?.relay &&
    team.support &&
    sources.length === 1 &&
    total > receiver.radius ** 2 * 15
  );
  // The last fragments cannot split again. Carry only the confirmed tail
  // through the catch instead of stopping just outside the receiver.
  const finish =
    rapid && confirmed && team.support && radius < floor && receiver.radius > radius * 1.35;
  if (rapid && !finish) {
    // When the receiver has just respawned, the first halves may still be too big.
    // Only start if further splits can fit under the actual HUD cap.
    let largest = radius,
      pieces = sources.length;
    do {
      if (largest < floor || pieces > 64 || pieces * 2 > mode.limit) {
        // W fires from every piece. Prime the receiver only from one donor.
        if (
          !(team.teammate || team.turn.relay) ||
          !team.support ||
          sources.length !== 1 ||
          radius < Math.max(receiver.radius * 3, mode.rules.minRadius * 3)
        )
          return hold('Need more mass or space');
        eject = true;
        break;
      }
      pieces *= 2;
      largest /= Math.SQRT2;
    } while (largest * 1.25 > receiver.radius);
  } else if (
    !rapid &&
    (receiver.radius < radius * (quick ? 0.91 : 0.99) || receiver.radius > radius * maxRatio)
  )
    return null;

  // Space launches all eligible cells together. Don't strand an outlier or
  // spend a split when a small piece is already being absorbed.
  const speed = Math.hypot(receiver.vx || 0, receiver.vy || 0);
  // Only extend the ping budget for a confirmed pass with little drift.
  if (
    ping > 160 &&
    (!(f.observedAt - f.networkAt <= 120) ||
      !(Math.abs(f.networkAt - team.partner.networkAt) <= 100) ||
      (speed * ping) / 1000 > receiver.radius * 0.3)
  )
    return hold('Waiting for stable aim');
  if (eject) {
    const gap = distance(sources[0], receiver) - radius - receiver.radius;
    if (gap < -receiver.radius * 0.25 || gap > Math.max(receiver.radius * 3, radius * 0.12))
      return hold('Closing feed distance');
    if (speed * (0.12 + ping / 2000) > receiver.radius * 0.6)
      return hold('Waiting for ' + recipient + ' to slow');
  }
  let ready = speed < (rapid ? Math.max(receiver.radius, radius) : radius) * 2;
  const beta = rapid && mode.name === 'Beta2' && !eject && team.turn.phase !== 'boost';
  const binding = beta && team.support && passBinding(f, sources);
  let reach = mode.rules.reach;
  if (binding) {
    for (let n = 1; n < binding.waves; n++) reach += (0.72 * mode.rules.reach) / Math.sqrt(2 ** n);
  }
  let needsMacro = false;
  let launchers = 0;
  for (const p of sources) {
    const d = distance(p, receiver);
    if (finish) {
      if (d > receiver.radius * 1.6 + p.radius * 4.5) return hold('Closing for catch');
      launchers++;
      continue;
    }
    // A front piece can already be in the catch while the rear pieces are still in range.
    if (rapid && p.radius * 1.25 < receiver.radius && d < receiver.radius * 0.72) continue;
    // An undersized trailing fragment cannot launch. Keep checking its lane
    // and identity, but let the heavy pieces go if it is already close.
    if (
      beta &&
      p.radius < floor &&
      p.radius ** 2 < total * 0.06 &&
      d < receiver.radius + p.radius * 4 &&
      receiver.radius > p.radius * 1.35
    )
      continue;
    if (
      p.radius < floor ||
      d <
        (rapid
          ? Math.max(receiver.radius * 0.72, p.radius * 0.52)
          : receiver.radius + p.radius * 0.48) ||
      d > receiver.radius + p.radius * 4.5
    )
      return hold('Adjusting split distance');
    launchers++;
    if (d > receiver.radius + p.radius * mode.rules.reach) needsMacro = true;
    if (d > receiver.radius * (rapid ? 1 : quick ? 0.95 : 0.85) + p.radius * reach) ready = false;
  }
  if (!launchers) return hold('Waiting for catch');
  if (rapid && !ready) return hold('Outside split range');
  const participants = [receiver, ...sources];
  const ids = new Set(participants.map((p) => p.serverId));
  if (ids.size !== participants.length) return null;
  for (const view of [state.cells, team.partner.cells]) {
    for (const p of participants) {
      const seen = view.find((c) => c.serverId === p.serverId);
      if (!seen || seen.ownerId !== p.ownerId) return hold('Syncing both views');
      const dt = (seen.observedAt - p.observedAt) / 1000;
      const moving = rapid && Math.abs(dt) <= 0.09 && distance(seen, p) <= p.radius * 0.75;
      const error = moving
        ? Math.hypot(seen.x - p.x - (p.vx || 0) * dt, seen.y - p.y - (p.vy || 0) * dt)
        : Infinity;
      if (
        Math.min(error, distance(seen, p)) > p.radius * 0.24 ||
        Math.abs(seen.radius - p.radius) > p.radius * 0.06
      )
        return hold('Syncing both views');
    }
    for (const other of view) {
      if (ids.has(other.serverId)) {
        if (!participants.some((p) => p.serverId === other.serverId && p.ownerId === other.ownerId))
          return hold('Syncing both views');
        continue;
      }
      if (rapid && mode.name === 'Beta2' && team.turn.phase !== 'boost') {
        if (sources.some((p) => crossesLane(p, receiver, other, eject)))
          return hold(eject ? 'Player in feed lane' : 'Player in pass lane');
        continue;
      }
      if (eject) {
        // Check the short exposed path between the donor's edge and P1.
        const reach = 0.35 * Math.hypot(other.vx || 0, other.vy || 0);
        if (
          distance(other, receiver) <=
            receiver.radius * 4 + radius * 0.12 + other.radius * 2.7 + reach ||
          distance(other, sources[0]) <= radius + other.radius * 2 + reach
        )
          return hold('Player in feed lane');
        continue;
      }
      if (other.isPlayer && other.radius < smallest * 0.52) continue;
      if (
        team.turn?.phase === 'boost' &&
        other.serverId === team.turn.target &&
        other.ownerId === team.turn.targetOwner
      )
        continue;
      const clearance = other.radius * 2.7 + radius * 2.6;
      // A fast fragment can cross the lane and leave it between two samples.
      const vx = (other.vx || 0) * 0.3,
        vy = (other.vy || 0) * 0.3;
      const speed2 = vx * vx + vy * vy;
      if (
        participants.some((p) => {
          const dx = p.x - other.x,
            dy = p.y - other.y;
          const t = Math.max(0, Math.min(1, (dx * vx + dy * vy) / (speed2 || 1)));
          return (
            Math.hypot(dx - vx * t, dy - vy * t) <
            clearance + (p === receiver ? receiver.radius : 0)
          );
        })
      )
        return hold('Player in pass lane');
    }
  }
  for (const obstacles of [f.obstacles, team.partner.obstacles]) {
    if (
      !Array.isArray(obstacles) ||
      obstacles.some((o) =>
        rapid && mode.name === 'Beta2'
          ? sources.some((p) => crossesLane(p, receiver, o, eject))
          : participants.some((p) => distance(p, o) < p.radius + radius * 2 + o.radius),
      )
    )
      return hold('Obstacle near pass');
  }
  if (
    !rapid &&
    f.bounds &&
    participants.some(
      (p) =>
        Math.min(
          p.x - f.bounds.minX,
          f.bounds.maxX - p.x,
          p.y - f.bounds.minY,
          f.bounds.maxY - p.y,
        ) <
        p.radius * 1.5,
    )
  )
    return null;
  const [a, b, c, e, tx, ty] = f.matrix;
  const delay = beta ? Math.min(0.19, 0.065 + ping / 2000 + (needsMacro ? 0.04 : 0)) : 0.09;
  const x = receiver.x + (receiver.vx || 0) * delay,
    y = receiver.y + (receiver.vy || 0) * delay;
  // A lead adjustment must not introduce a second, unchecked lane.
  if (beta && speed * delay > receiver.radius * 0.06) {
    const predicted = { ...receiver, x, y };
    if (speed * delay > receiver.radius * 0.55) return hold('Waiting for stable aim');
    for (const other of [
      state.cells,
      team.partner.cells,
      f.obstacles,
      team.partner.obstacles,
    ].flat()) {
      if (other.isPlayer && ids.has(other.serverId)) continue;
      if (sources.some((p) => crossesLane(p, predicted, other))) return hold('Crossing pass lane');
    }
  }
  const aim = { x: a * x + c * y + tx, y: b * x + e * y + ty };
  if (aim.x < 12 || aim.y < 12 || aim.x > f.width - 12 || aim.y > f.height - 12) {
    if (!rapid || !team.support || sources.length !== 1) return hold('Bring receiver into view');
    const p = sources[0];
    const sx = a * p.x + c * p.y + tx,
      sy = b * p.x + e * p.y + ty;
    if (sx < 12 || sy < 12 || sx > f.width - 12 || sy > f.height - 12)
      return hold('Checking camera');
    const dx = aim.x - sx,
      dy = aim.y - sy;
    const t = Math.min(
      1,
      dx === 0 ? Infinity : ((dx > 0 ? f.width - 12 : 12) - sx) / dx,
      dy === 0 ? Infinity : ((dy > 0 ? f.height - 12 : 12) - sy) / dy,
    );
    if (t <= 0 || Math.hypot(dx, dy) * t < 10) return hold('Checking camera');
    aim.x = sx + t * dx;
    aim.y = sy + t * dy;
  }
  if (finish) return { action: 'move', reason: 'Finishing pass', aim, precise: true };
  if (!team.support) return { action: 'move', reason: 'Receiving mass', aim };
  return {
    action: ready ? 'candidate' : 'move',
    reason: eject ? 'Aiming feed at ' + recipient : ready ? 'Lining up pass' : 'Moving to pass',
    aim,
    key: [
      eject ? 'feed' : 'pass',
      needsMacro && binding ? binding.key + binding.waves : '',
      team.turn?.key || '',
      team.turn?.phase || '',
      team.turn?.target || '',
      team.turn?.targetOwner || '',
      sources[0].ownerId,
      ...sources.map((p) => p.serverId).sort((a, b) => a - b),
      receiver.ownerId,
      receiver.serverId,
    ].join('/'),
    serverId: receiver.serverId,
    targetId: receiver.id,
    pass: true,
    eject,
    privateParty: team.privateParty,
    cooldown: eject
      ? 80
      : rapid
        ? Math.max(50, Math.round(ping * 0.35) + 25)
        : quick
          ? 300 + Math.round(Math.max(f.ping || 0, team.partner.ping || 0) * 0.8)
          : 1100,
    confirmations: quick ? 2 : 3,
    outcome: {
      owner: receiver.ownerId,
      requiredWaves: needsMacro && binding ? binding.waves : 1,
      turn: team.turn,
      peerPacket: team.partner.networkAt,
      packet: f.networkAt,
      receiverId: receiver.serverId,
      count: sources.length,
      largest: radius,
      mass: total,
      received: receiver.radius ** 2,
    },
  };
}
