import { readMode } from './mode.mjs';

// A tracker refresh or a role switch isn't a new life. Only the initial
// teammate launch and an observed death can make starter mass disposable.
export class SpawnTracker {
  constructor(now = Date.now()) {
    this.launch = now;
    this.attempts = [];
  }
  observe(f, now = Date.now(), team = null) {
    if (!f.lobby || f.menu || f.role === 'scout') return;
    if (f.count === 0 && !f.alive) {
      this.dead = true;
      this.life = null;
      return;
    }
    if (!f.selfVerified || !f.selfOwnerId || !f.count) return;
    if (!this.life) {
      this.life = {
        owner: f.selfOwnerId,
        lobby: f.lobby,
        at: now,
        starter: !!this.dead || now - this.launch < 45000,
      };
      this.dead = false;
    }
    const life = this.life;
    if (
      team?.partyConfirmed &&
      Math.hypot(team.local.x - team.lead.x, team.local.y - team.lead.y) <
        5 * (team.local.radius + team.lead.radius)
    )
      life.starter = false;
    if (
      life.owner !== f.selfOwnerId ||
      life.lobby !== f.lobby ||
      f.mass > 6500 ||
      (f.count > 1 && !life.target)
    )
      life.starter = false;
    this.attempts = this.attempts.filter((at) => now - at < 45000);
    if (life.starter && (this.attempts.length < 2 || life.target)) f.spawn = life;
  }
  sent(decision, now = Date.now()) {
    if (!decision.retrySpawn || !this.life || this.life.target) return;
    this.attempts.push(now);
    this.life.target = { id: decision.serverId, owner: decision.outcome.owner, at: now };
  }
}

export function distantSpawn(team, state, f, now = Date.now()) {
  const life = f.spawn;
  if (
    !life?.starter ||
    !team?.teammate ||
    !team.partyConfirmed ||
    !team.partner ||
    team.partner.busy ||
    team.partner.disrupted ||
    team.partner.count !== 1 ||
    !team.turn?.rapid ||
    team.movementOnly ||
    !state.ownershipVerified ||
    f.allyUncertain ||
    f.disrupted ||
    f.editing ||
    f.menu ||
    !(f.mass > 0 && f.mass <= 6500) ||
    f.ping > 160 ||
    team.partner.ping > 160 ||
    now - life.at < 700 ||
    now - life.at > 8500 ||
    life.lobby !== f.lobby ||
    life.owner !== state.selfOwnerId
  )
    return null;
  const mode = readMode(f);
  if (mode.name !== 'Beta2' || !mode.rules.attack || f.count * 2 > mode.limit) return null;
  const p = team.local,
    host = team.lead;
  const target = life.target;
  if (target ? now - target.at > 1800 : f.count !== 1) return null;
  const separation = Math.hypot(host.x - p.x, host.y - p.y);
  if (
    separation < Math.max(14 * (p.radius + host.radius), 2400) ||
    state.cells.some((c) => c.ownerId === team.ally) ||
    team.partner.cells.some((c) => c.ownerId === state.selfOwnerId)
  )
    return null;
  let best = null,
    nearest = Infinity;
  for (const t of state.cells) {
    if (
      !t.isPlayer ||
      t.isSelf ||
      !t.serverId ||
      !t.ownerId ||
      t.ownerId === team.ally ||
      t.protected ||
      t.radius < 1.3 * p.radius ||
      !Number.isFinite(t.vx) ||
      !Number.isFinite(t.vy) ||
      (target && (target.id !== t.serverId || target.owner !== t.ownerId))
    )
      continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y) - t.radius;
    if (d > p.radius * 4 || d >= nearest) continue;
    best = t;
    nearest = d;
  }
  if (!best) return null;
  const [a, b, c, d, tx, ty] = f.matrix;
  const aim = { x: a * best.x + c * best.y + tx, y: b * best.x + d * best.y + ty };
  if (aim.x < 12 || aim.y < 12 || aim.x > f.width - 12 || aim.y > f.height - 12) return null;
  return {
    action: target ? 'move' : 'candidate',
    reason: 'Retrying distant spawn',
    retrySpawn: true,
    key: ['spawn', team.turn.key, life.at, best.ownerId, best.serverId].join('/'),
    serverId: best.serverId,
    targetId: best.id,
    privateParty: team.privateParty,
    aim,
    precise: true,
    cooldown: 600,
    outcome: { owner: best.ownerId },
  };
}
