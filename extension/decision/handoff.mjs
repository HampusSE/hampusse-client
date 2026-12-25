import { readMode } from './mode.mjs';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Both views must see the same two pieces. A radar ghost is never a recipient.
export function handoff(team, state, f) {
  if (
    !team?.partner ||
    !team.partyConfirmed ||
    team.pieces.length !== 1 ||
    f.count !== 1 ||
    f.disrupted ||
    f.allyUncertain ||
    f.editing ||
    f.menu ||
    team.partner.busy ||
    team.partner.recovering ||
    team.partner.count !== 1 ||
    team.partner.disrupted ||
    !f.partyHash ||
    team.partner.party !== f.partyHash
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
  const self = state.cells.find((c) => c.isSelf);
  const peer = state.cells.find(
    (c) => c.ownerId === team.ally && c.serverId === team.lead.serverId,
  );
  if (
    !self ||
    !peer ||
    distance(peer, team.lead) > peer.radius * 0.24 ||
    Math.abs(peer.radius - team.lead.radius) > peer.radius * 0.06
  )
    return null;
  const source = team.support ? self : peer;
  const receiver = team.support ? peer : self;
  const radius = source.radius;
  if (
    radius < mode.rules.minRadius * 1.6 ||
    receiver.radius < radius * 0.99 ||
    receiver.radius > radius * 3.1
  )
    return null;
  const d = distance(source, receiver);
  if (d < receiver.radius + radius * 0.48 || d > receiver.radius + radius * 3.5) return null;
  for (const view of [state.cells, team.partner.cells]) {
    if (
      !view.some(
        (c) =>
          c.serverId === self.serverId &&
          c.ownerId === self.ownerId &&
          distance(c, self) < radius * 0.25,
      )
    )
      return null;
    for (const other of view) {
      if (other.serverId === self.serverId || other.serverId === peer.serverId) continue;
      const clearance = other.radius * 2.7 + radius * 2.6;
      if (
        distance(other, source) < clearance ||
        distance(other, receiver) < clearance + receiver.radius
      )
        return null;
    }
  }
  for (const obstacles of [f.obstacles, team.partner.obstacles]) {
    if (
      !Array.isArray(obstacles) ||
      obstacles.some(
        (o) =>
          distance(o, source) < radius * 3 + o.radius ||
          distance(o, receiver) < receiver.radius + radius * 2 + o.radius,
      )
    )
      return null;
  }
  if (
    f.bounds &&
    [source, receiver].some(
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
  const target = team.support ? peer : self;
  const x = target.x + (target.vx || 0) * 0.09,
    y = target.y + (target.vy || 0) * 0.09;
  const aim = { x: a * x + c * y + tx, y: b * x + e * y + ty };
  if (aim.x < 12 || aim.y < 12 || aim.x > f.width - 12 || aim.y > f.height - 12) return null;
  if (!team.support) return { action: 'move', reason: 'Receiving mass', aim };
  const ready =
    d <= receiver.radius * 0.85 + radius * mode.rules.reach &&
    Math.hypot(peer.vx || 0, peer.vy || 0) < radius * 2;
  return {
    action: ready ? 'candidate' : 'move',
    reason: ready ? 'Lining up pass' : 'Moving to pass',
    aim,
    key: ['pass', self.ownerId, self.serverId, peer.ownerId, peer.serverId].join('/'),
    serverId: peer.serverId,
    targetId: peer.id,
    pass: true,
    cooldown: 1100,
    outcome: { owner: peer.ownerId, mass: radius ** 2, received: peer.radius ** 2 },
  };
}
