import { readMode } from './mode.mjs';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Both views must agree on every piece. A radar ghost is never a recipient.
export function handoff(team, state, f) {
  if (
    !team?.partner ||
    !team.partyConfirmed ||
    ['play', 'waiting', 'catch', 'anchor'].includes(team.turn?.phase) ||
    team.movementOnly ||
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
  if (
    !mode.rules.attack ||
    !['High cap', 'Beta2', 'FFA'].includes(mode.name) ||
    f.ping > 160 ||
    team.partner.ping > 160
  )
    return null;
  const own = state.cells.filter((c) => c.isSelf);
  if (own.length !== f.count) return null;
  const sources = team.support ? own : team.pieces;
  const receivers = team.support ? team.pieces : own;
  const rapid = !!team.turn?.rapid;
  if (rapid && (!team.turn.feedingHost || !team.partner || !team.partyConfirmed)) return null;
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
  if (rapid) {
    // When P1 has just respawned, the first halves may still be too big.
    // Only start if further splits can fit under the actual HUD cap.
    let largest = radius,
      pieces = sources.length;
    do {
      if (largest < mode.rules.minRadius * 1.6 || pieces > 64 || pieces * 2 > mode.limit)
        return null;
      pieces *= 2;
      largest /= Math.SQRT2;
    } while (largest * 1.25 > receiver.radius);
  } else if (
    receiver.radius < radius * (quick ? 0.91 : 0.99) ||
    receiver.radius > radius * maxRatio
  )
    return null;

  // Space launches all eligible cells together. Don't strand an outlier or
  // spend a split when a small piece is already being absorbed.
  let ready = Math.hypot(receiver.vx || 0, receiver.vy || 0) < radius * 2;
  for (const p of sources) {
    const d = distance(p, receiver);
    if (
      p.radius < mode.rules.minRadius * 1.6 ||
      d < receiver.radius + p.radius * (rapid ? 0.22 : 0.48) ||
      d > receiver.radius + p.radius * 4.5
    )
      return null;
    if (d > receiver.radius * (quick ? 0.95 : 0.85) + p.radius * mode.rules.reach) ready = false;
  }
  if (rapid && !ready) return null;
  const participants = [receiver, ...sources];
  const ids = new Set(participants.map((p) => p.serverId));
  if (ids.size !== participants.length) return null;
  for (const view of [state.cells, team.partner.cells]) {
    for (const p of participants) {
      const seen = view.find((c) => c.serverId === p.serverId);
      if (
        !seen ||
        seen.ownerId !== p.ownerId ||
        distance(seen, p) > p.radius * 0.24 ||
        Math.abs(seen.radius - p.radius) > p.radius * 0.06
      )
        return null;
    }
    for (const other of view) {
      if (ids.has(other.serverId) || (other.isPlayer && other.radius < smallest * 0.52)) continue;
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
        return null;
    }
  }
  for (const obstacles of [f.obstacles, team.partner.obstacles]) {
    if (
      !Array.isArray(obstacles) ||
      obstacles.some((o) =>
        participants.some((p) => distance(p, o) < p.radius + radius * 2 + o.radius),
      )
    )
      return null;
  }
  if (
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
  const x = receiver.x + (receiver.vx || 0) * 0.09,
    y = receiver.y + (receiver.vy || 0) * 0.09;
  const aim = { x: a * x + c * y + tx, y: b * x + e * y + ty };
  if (aim.x < 12 || aim.y < 12 || aim.x > f.width - 12 || aim.y > f.height - 12) return null;
  if (!team.support) return { action: 'move', reason: 'Receiving mass', aim };
  return {
    action: ready ? 'candidate' : 'move',
    reason: ready ? 'Lining up pass' : 'Moving to pass',
    aim,
    key: [
      'pass',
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
    privateParty: team.privateParty,
    cooldown: rapid
      ? Math.max(70, Math.round(Math.max(f.ping || 0, team.partner.ping || 0) * 0.75) + 35)
      : quick
        ? 300 + Math.round(Math.max(f.ping || 0, team.partner.ping || 0) * 0.8)
        : 1100,
    confirmations: quick ? 2 : 3,
    outcome: {
      owner: receiver.ownerId,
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
