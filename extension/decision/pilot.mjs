import { distantSpawn } from './spawn.mjs';
import { handoff } from './handoff.mjs';
import { SplitReads, intercept } from './bursts.mjs';
import { formation, holdingForPartner } from './team.mjs';
import { readMode } from './mode.mjs';
import { assess, SplitGate } from './target.mjs';

const wait = (reason) => ({ action: 'wait', reason });
const mass = (pieces) => pieces.reduce((total, p) => total + p.radius ** 2, 0);
const dot = (a, b) => a.x * b.x + a.y * b.y;
function unit(x, y) {
  const length = Math.hypot(x, y);
  return length ? { x: x / length, y: y / length } : { x: 0, y: 0 };
}
function edges(p, b) {
  return Math.min(p.x - b.minX, b.maxX - p.x, p.y - b.minY, b.maxY - p.y);
}
function projectedAim(direction, frame) {
  const [a, b, c, d] = frame.matrix;
  const length = (0.4 * Math.min(frame.width, frame.height)) / Math.hypot(a, b);
  return {
    x: frame.width / 2 + (a * direction.x + c * direction.y) * length,
    y: frame.height / 2 + (b * direction.x + d * direction.y) * length,
  };
}

function usable(state, f, now) {
  if (
    !state ||
    !f ||
    state.stale ||
    f.observedAt !== state.observedAt ||
    ![f.networkAt, state.observedAt].every(
      (t) => Number.isFinite(t) && now - t >= -25 && now - t <= 240,
    )
  )
    return false;
  if (
    !state.alive ||
    !(state.ownershipVerified || state.selfVerified) ||
    f.menu !== false ||
    !f.lobby ||
    !Number.isInteger(f.count) ||
    f.count <= 0 ||
    f.count > 512 ||
    state.cells.length > 2048
  )
    return false;
  if (
    ![f.width, f.height].every((n) => Number.isFinite(n) && n >= 100 && n <= 32768) ||
    !Array.isArray(f.matrix) ||
    f.matrix.length !== 6 ||
    !f.matrix.every(Number.isFinite)
  )
    return false;
  const [a, b, c, d] = f.matrix,
    scale = Math.hypot(a, b);
  if (
    !scale ||
    Math.abs(Math.hypot(c, d) - scale) > 0.001 * scale ||
    Math.abs(a * c + b * d) > scale * scale * 0.001
  )
    return false;
  const bounds = f.bounds;
  if (
    bounds &&
    (![bounds.minX, bounds.maxX, bounds.minY, bounds.maxY].every(Number.isFinite) ||
      bounds.minX >= bounds.maxX ||
      bounds.minY >= bounds.maxY)
  )
    return false;
  return (
    Array.isArray(f.obstacles) &&
    f.obstacles.length <= 4096 &&
    f.obstacles.every((o) => o && [o.x, o.y, o.radius].every(Number.isFinite) && o.radius > 0)
  );
}

// Measure clearance for every exposed piece, including the projected split range of larger enemies.
function hazards(own, others, objects, caution) {
  const nearby = [],
    obstacles = objects.concat(others);
  for (const p of own) {
    for (const o of obstacles) {
      if (o.isPlayer && o.radius <= p.radius * 1.04) continue;
      const x = o.x - p.x,
        y = o.y - p.y;
      // A large cell moving away is a different risk from one launching at us.
      const distance = Math.hypot(x, y) || 1;
      const closing = -((o.vx || 0) * x + (o.vy || 0) * y) / distance;
      const splitThreat = o.isPlayer && o.radius > 1.55 * p.radius;
      const extra = splitThreat
        ? o.radius * (closing > p.radius * 0.6 ? 1.55 : closing < -p.radius * 0.5 ? 0.32 : 0.85)
        : 0;
      const buffer = (o.radius + p.radius * (o.isPlayer ? 0.5 : 1) + extra) * caution;
      const vx = (o.vx || 0) * 0.32,
        vy = (o.vy || 0) * 0.32;
      const gap = Math.min(Math.hypot(x, y), Math.hypot(x + vx, y + vy)) - buffer;
      if (gap < 3 * p.radius + o.radius)
        nearby.push({ x, y, vx, vy, buffer, r: p.radius, gap, player: !!o.isPlayer });
    }
  }
  return nearby;
}

function route(own, nearby, bounds, wanted, previous) {
  let best = -Infinity,
    choice = wanted;
  // A stationary obstacle affects the route, but only an imminent collision
  // should take priority over a safe counter in the opposite direction.
  const danger = nearby.some((o) => o.gap < o.r * (o.player ? 0.9 : 0.18));
  const wall = !!bounds && own.some((p) => edges(p, bounds) < p.radius * 1.6);
  // A clear path needs no angular sampling.
  if (!nearby.length && (!bounds || own.every((p) => edges(p, bounds) > p.radius * 3.5)))
    return { direction: wanted, danger: false, wall: false };
  for (let i = 0; i < 32; i++) {
    const angle = (i * Math.PI) / 16,
      dir = { x: Math.cos(angle), y: Math.sin(angle) };
    let score = dot(dir, wanted) + (previous ? dot(dir, previous) * 0.18 : 0);
    let worst = 0;
    let totalRisk = 0;
    for (const o of nearby) {
      const vx = o.vx - dir.x * o.r * 1.8,
        vy = o.vy - dir.y * o.r * 1.8;
      const u = Math.max(0, Math.min(1, -(o.x * vx + o.y * vy) / (vx * vx + vy * vy || 1)));
      const clearance = (Math.hypot(o.x + vx * u, o.y + vy * u) - o.buffer) / o.r;
      const end = (Math.hypot(o.x + vx, o.y + vy) - o.buffer) / o.r;
      const risk = Math.max(0, 0.5 - clearance) * 2 + Math.max(0, 1.8 - end) * 2;
      worst = Math.max(worst, risk);
      totalRisk += risk;
    }
    score -= worst + Math.min(3, totalRisk * 0.08);
    if (bounds)
      for (const p of own) {
        const edge = edges(
          { x: p.x + dir.x * p.radius * 2, y: p.y + dir.y * p.radius * 2 },
          bounds,
        );
        score -= Math.max(0, 1.25 - edge / p.radius) * 3;
      }
    if (score > best) {
      best = score;
      choice = dir;
    }
  }
  return { direction: choice, danger, wall };
}

function objective(own, others, f, rules, previousTarget, now, recover, blocked) {
  const largest = own.reduce((a, b) => (a.radius > b.radius ? a : b));
  const center = own.reduce((c, p) => ({ x: c.x + p.x / own.length, y: c.y + p.y / own.length }), {
    x: 0,
    y: 0,
  });
  // At the cap a stretched line can't split again. Steer the heavy end
  // into a nearby catch while the tail follows, instead of parking to merge.
  if (
    f.count === f.limit &&
    f.count >= 8 &&
    rules.attack &&
    largest.radius ** 2 >= mass(own) * 0.55
  ) {
    let best = null;
    for (const t of others) {
      if (
        !t.isPlayer ||
        !t.ownerId ||
        t.protected ||
        blocked.has(t.ownerId) ||
        t.radius > largest.radius * 0.78 ||
        t.radius < largest.radius * 0.18
      )
        continue;
      const x = t.x + (t.vx || 0) * 0.15 - largest.x;
      const y = t.y + (t.vy || 0) * 0.15 - largest.y;
      const d = Math.hypot(x, y);
      if (d > largest.radius * 2.4 || x * (largest.x - center.x) + y * (largest.y - center.y) <= 0)
        continue;
      const value = t.radius ** 2 / (d + largest.radius);
      if (!best || value > best.value)
        best = {
          value,
          reason: 'Driving forward',
          direction: unit(x, y),
          serverId: t.serverId,
          targetId: t.id,
        };
    }
    if (best) return best;
  }
  const toward = (p) => unit(p.x - center.x, p.y - center.y);
  if (own.length > 1 && recover) return { reason: 'Regrouping', direction: { x: 0, y: 0 } };
  // A wide formation can stay split for a long time. Once the launch
  // settles, bring the tail toward the lead instead of holding centre.
  if (own.some((p) => Math.hypot(p.x - center.x, p.y - center.y) > largest.radius * 2.7)) {
    const lead = toward(largest);
    if (lead.x || lead.y) return { reason: 'Closing the gap', direction: lead };
  }
  let best = 0,
    goal = null;
  if (rules.hunt)
    for (const t of others) {
      if (blocked.has(t.ownerId)) continue;
      const x = t.x + (t.vx || 0) * 0.28,
        y = t.y + (t.vy || 0) * 0.28;
      const dist = Math.hypot(x - largest.x, y - largest.y);
      if (t.radius * 1.23 >= largest.radius || dist > largest.radius * 14) continue;
      const weight =
        (t.radius ** 2 / (dist + largest.radius)) * (t.serverId === previousTarget ? 1.35 : 1);
      if (weight > best) {
        best = weight;
        goal = {
          reason: 'Closing in',
          direction: toward({ x, y }),
          targetId: t.id,
          serverId: t.serverId,
        };
      }
    }
  if (goal) return goal;
  // Small unclassified objects are only a weak movement cue, never split targets.
  let score = 0,
    patch = null;
  for (const cluster of f.patches || []) {
    if (
      !cluster ||
      ![cluster.x, cluster.y, cluster.count].every(Number.isFinite) ||
      cluster.count < 3
    )
      continue;
    const dist = Math.hypot(cluster.x - center.x, cluster.y - center.y);
    const value = cluster.count / (largest.radius + dist);
    if (dist > largest.radius && value > score) {
      patch = cluster;
      score = value;
    }
  }
  if (patch) return { reason: 'Gathering', direction: toward(patch) };
  const b = f.bounds;
  if (b) {
    const x = (b.minX + b.maxX) / 2,
      y = (b.minY + b.maxY) / 2;
    if (Math.hypot((x - center.x) / (b.maxX - b.minX), (y - center.y) / (b.maxY - b.minY)) > 0.32)
      return { reason: 'Moving inward', direction: toward({ x, y }) };
  }
  const theta = now / 4300;
  return { reason: 'Exploring', direction: { x: Math.cos(theta), y: Math.sin(theta) } };
}

class Pilot {
  constructor() {
    this.reset();
  }
  reset() {
    this.gate = new SplitGate();
    this.reads = new SplitReads();
    this.context = null;
    this.previous = null;
    this.target = null;
    this.pending = null;
    this.blocked = new Map();
    this.recoverUntil = 0;
    this.lastAt = 0;
    this.count = null;
    this.lastNetwork = 0;
    this.lastPeerPacket = 0;
    this.misses = 0;
    this.passCount = 0;
    this.passUntil = 0;
    this.lastPassAt = 0;
    this.lastTransfer = null;
    this.lastAttackAt = 0;
    this.returnReady = null;
    this.manualFeed = null;
    this.chase = null;
  }
  suspend() {
    this.gate.reset();
    this.returnReady = null;
    this.manualFeed = null;
    this.previous = null;
    this.target = null;
    this.chase = null;
    this.lastNetwork = 0;
    this.lastPeerPacket = 0;
  }
  sent(decision, now) {
    this.gate.fired(decision.cooldown, now, decision.outcome.turn?.rapid);
    this.returnReady = null;
    if (decision.retrySpawn) return;
    this.pending = { ...decision.outcome, at: now };
    if (decision.pass) this.passCount++;
    else this.lastAttackAt = now;
    this.recoverUntil = now + (decision.outcome.turn ? 250 : 600);
  }
  checkPass(team, state, f, own, now) {
    const p = this.pending,
      age = now - p.at;
    const quick = !!p.turn;
    if (p.turn?.rapid && team?.partyConfirmed && team.ally === p.owner && team.partner?.count > 1) {
      this.pending = null;
      this.passCount = 0;
      this.gate.reset();
      return;
    }
    if (age < (p.turn?.rapid ? 45 : quick ? 100 : 750)) return;
    const sameReceiver =
      team?.partyConfirmed &&
      team.ally === p.owner &&
      team.lead.serverId === p.receiverId &&
      team.partner?.count === 1;
    const fresh =
      !quick ||
      (team?.turn?.key === p.turn.key &&
        f.networkAt > p.packet &&
        team.partner?.networkAt > p.peerPacket);
    // A verified increase in our pieces is progress, not a confirmed catch.
    // Re-evaluate the whole lane before sending another Space.
    if (
      p.turn?.rapid &&
      sameReceiver &&
      fresh &&
      age < 600 &&
      state.ownershipVerified &&
      !team.movementOnly &&
      !f.allyUncertain &&
      own.length > p.count &&
      own.length <= 2 * p.count &&
      Math.max(...own.map((c) => c.radius)) < p.largest * 0.83 &&
      mass(own) >= p.mass * 0.85 &&
      mass(own) <= p.mass * 1.12
    ) {
      this.pending = null;
      this.recoverUntil = now;
      this.gate.reset();
      return;
    }
    // The donor shrinking alone could mean an enemy caught the split.
    const landed =
      sameReceiver &&
      fresh &&
      age < (quick ? 1000 : 2200) &&
      state.ownershipVerified &&
      !team.movementOnly &&
      !f.allyUncertain &&
      mass(own) <= p.mass * 0.68 &&
      team.lead.radius ** 2 >= p.received + p.mass * 0.3;
    if (landed) {
      this.lastPassAt = now;
      if (quick) this.recoverUntil = now;
      if (quick)
        this.lastTransfer = {
          at: now,
          received: team.lead.radius ** 2,
          key: p.turn.key,
          sequence: p.turn.sequence + 1,
          boosted: p.turn.phase === 'boost',
        };
    } else if (quick && age < 1000 && (!team || (team.partyConfirmed && team.ally === p.owner))) {
      return;
    }
    if (!landed || (!quick && this.passCount >= 3)) {
      this.passUntil = now + (quick ? 3500 : 12000);
      this.passCount = 0;
    }
    if (quick) this.passCount = 0;
    this.pending = null;
    this.gate.reset();
  }
  update(state, f, allies = [], now = Date.now(), team = null) {
    if (!usable(state, f, now)) {
      this.suspend();
      return wait(f?.menu ? 'In menu' : 'Waiting for cells');
    }
    const own = state.cells.filter((c) => c.isSelf),
      other = state.cells.filter((c) => !c.isSelf && !allies.includes(c.ownerId));
    if (own.length !== f.count || own.length * (other.length + f.obstacles.length) > 45000) {
      this.suspend();
      return wait('Checking cells');
    }
    const mode = readMode(f),
      r = mode.rules;
    const context = JSON.stringify([f.lobby, state.selfOwnerId, mode.key]);
    if (this.context !== context) {
      this.reset();
      this.context = context;
      this.lastAt = state.observedAt;
      this.count = f.count;
      return wait('Reading mode');
    }
    if (state.observedAt <= this.lastAt) return wait('Waiting for update');
    this.lastAt = state.observedAt;
    if (f.count !== this.count) {
      this.gate.reset();
      this.count = f.count;
      this.recoverUntil = now + 500;
    }
    if (this.pending?.received) {
      this.checkPass(team, state, f, own, now);
      if (this.lastPassAt === now) return wait('Pass confirmed');
    } else if (
      this.pending &&
      mode.name === 'Beta2' &&
      team?.partyConfirmed &&
      team.turn?.key &&
      team.turn.key === this.pending.turnKey &&
      !team.movementOnly &&
      !f.allyUncertain &&
      state.ownershipVerified &&
      f.networkAt > this.pending.packet &&
      now - this.pending.at >= 180 &&
      now - this.pending.at < 750 &&
      own.length > this.pending.count &&
      mass(own) >= this.pending.mass + this.pending.reward * 0.75 &&
      !other.some((c) => c.serverId === this.pending.target)
    ) {
      // A confirmed catch can be passed back before the normal shot cooldown.
      // Keep that cooldown for attacks so one catch can't start a blind chain.
      this.returnReady = team.turn.key;
      this.misses = 0;
      this.pending = null;
    } else if (this.pending && now - this.pending.at >= 750) {
      const p = this.pending;
      if (now - p.at < 2200 && mass(own) < p.mass * 1.025) {
        this.misses = Math.min(this.misses + 1, 4);
        this.blocked.set(p.owner, now + 3000 * this.misses);
      } else this.misses = 0;
      this.pending = null;
    }
    for (const [id, until] of this.blocked) if (now >= until) this.blocked.delete(id);
    // Unknown opponents can still be obstacles, but never attack targets.
    if (!state.ownershipVerified || team?.movementOnly) {
      this.gate.reset();
      this.target = null;
      this.chase = null;
      const goal = formation(
        team,
        objective(own, [], f, r, null, now, now < this.recoverUntil, this.blocked),
        [],
      );
      const path = route(
        own,
        hazards(own, other, f.obstacles, r.caution),
        f.bounds,
        goal.direction,
        this.previous,
      );
      this.previous = path.direction;
      return {
        action: 'move',
        urgent: path.danger || path.wall,
        reason: path.danger ? 'Escaping' : path.wall ? 'Avoiding edge' : goal.reason,
        aim: projectedAim(path.direction, f),
      };
    }
    const retry = !this.pending && distantSpawn(team, state, f, now);
    if (retry) {
      const move = { ...retry, action: 'move' };
      if (
        retry.action === 'move' ||
        now < this.gate.until ||
        f.networkAt <= this.lastNetwork ||
        team.partner.networkAt <= this.lastPeerPacket
      )
        return move;
      this.lastNetwork = f.networkAt;
      this.lastPeerPacket = team.partner.networkAt;
      if (!this.gate.observe(retry, state.observedAt, 2, now)) return move;
      return { ...retry, action: 'split' };
    }
    const bursts = this.reads.update(other, f.networkAt);
    const nearby = hazards(own, other, f.obstacles, r.caution);
    if (
      team?.partyConfirmed &&
      team.partner?.incoming &&
      own.length === 1 &&
      !f.allyUncertain &&
      !nearby.some((o) => o.gap < o.r) &&
      (!f.bounds || edges(own[0], f.bounds) > own[0].radius * 1.6)
    ) {
      if (
        team.turn?.phase === 'catch' &&
        (this.manualFeed?.key !== team.turn.key || now - this.manualFeed.at > 950)
      )
        this.manualFeed = {
          key: team.turn.key,
          at: now,
          id: own[0].serverId,
          before: mass(own),
          sent: mass(team.pieces),
        };
      this.gate.reset();
      return { action: 'move', reason: 'Receiving mass', aim: projectedAim({ x: 0, y: 0 }, f) };
    }
    if (
      this.pending?.turn &&
      team?.turn?.phase === 'waiting' &&
      now - this.pending.at < 350 &&
      !nearby.some((o) => o.gap < o.r) &&
      (!f.bounds || own.every((p) => edges(p, f.bounds) > p.radius * 1.6))
    ) {
      return { action: 'move', reason: 'Checking pass', aim: projectedAim({ x: 0, y: 0 }, f) };
    }
    const openings = intercept(own, other, bursts, this.blocked, team);
    // Don't follow a faster player around the map while losing ground.
    const pursued = other.find((c) => c.serverId === this.target);
    if (pursued && this.chase?.id === pursued.serverId && now - this.chase.at >= 1600) {
      const gap = Math.min(
        ...own.map((p) => Math.hypot(pursued.x - p.x, pursued.y - p.y) - p.radius - pursued.radius),
      );
      if (gap > this.chase.gap * 0.94 && gap > pursued.radius * 3)
        this.blocked.set(pursued.ownerId, now + 2400);
      this.chase = null;
    }
    let goal = objective(own, other, f, r, this.target, now, now < this.recoverUntil, this.blocked);
    const stretched = goal.reason === 'Closing the gap';
    if (
      !stretched &&
      openings &&
      now >= this.recoverUntil &&
      r.hunt &&
      goal.reason !== 'Regrouping'
    )
      goal = openings;
    if (f.waitForHost) {
      // Stay available for the next spawn. A nearby shot still goes through
      // the normal path checks, but don't chase someone across the map.
      goal = { reason: 'Waiting for P1', direction: { x: 0, y: 0 } };
    }
    const earlyReturn =
      team?.turn?.phase === 'return' &&
      this.returnReady === team.turn.key &&
      now - this.lastAttackAt >= 300;
    if (
      team &&
      !this.pending &&
      now >= this.passUntil &&
      (now >= Math.max(this.gate.until, this.recoverUntil) || earlyReturn)
    ) {
      const pass = handoff(team, state, f);
      if (pass) {
        if (pass.action === 'move') {
          this.gate.reset();
          return pass;
        }
        const aim = { ...pass, action: 'move' };

        if (this.gate.key !== pass.key) this.gate.reset();
        if (f.networkAt <= this.lastNetwork) return aim;
        if (team.turn && team.partner.networkAt <= this.lastPeerPacket) return aim;
        this.lastNetwork = f.networkAt;
        this.lastPeerPacket = team.partner.networkAt || 0;
        if (!this.gate.observe(pass, state.observedAt, pass.confirmations, now, earlyReturn))
          return aim;
        return { ...pass, action: 'split', reason: 'Passing mass' };
      }
    }
    if (r.hunt) goal = formation(team, goal, other);
    else if (team) goal = formation(team, goal, []);
    if (goal.serverId && goal.serverId !== this.chase?.id) {
      const t = other.find((c) => c.serverId === goal.serverId);
      this.chase = {
        id: t.serverId,
        at: now,
        gap: Math.min(...own.map((p) => Math.hypot(t.x - p.x, t.y - p.y) - p.radius - t.radius)),
      };
    } else if (!goal.serverId) this.chase = null;
    const path = route(own, nearby, f.bounds, goal.direction, this.previous);
    if (goal.reason === 'Regrouping' && !path.danger && !path.wall) path.direction = { x: 0, y: 0 };
    this.previous = path.direction;
    this.target = goal.serverId;
    const steer = {
      action: 'move',
      urgent: path.danger || path.wall,
      reason: path.danger ? 'Escaping' : path.wall ? 'Avoiding edge' : goal.reason,
      aim: projectedAim(path.direction, f),
      targetId: path.danger ? null : goal.targetId,
    };
    if (
      stretched ||
      holdingForPartner(team) ||
      ['Spacing', 'Rejoining', 'Regrouping', 'Meeting donor', 'Setting up pass'].includes(
        goal.reason,
      ) ||
      path.danger ||
      path.wall ||
      !r.attack ||
      now < this.gate.until ||
      this.pending ||
      now < this.recoverUntil ||
      f.disrupted ||
      f.allyUncertain ||
      (f.uncertain && !team?.partyConfirmed) ||
      !f.server
    ) {
      this.gate.reset();
      return steer;
    }
    const plan = assess(
      state,
      f,
      { ...r, reach: r.reach - this.misses * 0.12, blocked: this.blocked, bursts, team },
      now,
      allies,
    );
    if (plan.action !== 'candidate') {
      this.gate.reset();
      return steer;
    }
    const target = other.find((c) => c.id === plan.targetId);
    if (!target) {
      this.gate.reset();
      return steer;
    }
    const aim = {
      ...steer,
      aim: plan.aim,
      precise: true,
      reason: bursts.get(target.ownerId)?.pieces.has(target.serverId) ? 'Countering' : 'Lining up',
      targetId: target.id,
    };
    if (f.networkAt <= this.lastNetwork) {
      if (this.gate.key !== plan.key) this.gate.reset();
      return aim;
    }
    this.lastNetwork = f.networkAt;
    if (!this.gate.observe(plan, state.observedAt, plan.burst ? 2 : r.confirmations, now))
      return aim;
    return {
      ...aim,
      action: 'split',
      reason: 'Splitting',
      key: plan.key,
      cooldown: r.cooldown + this.misses * 350,
      outcome: {
        mass: mass(own),
        owner: target.ownerId,
        target: target.serverId,
        count: own.length,
        turnKey: team?.turn?.key,
        packet: f.networkAt,
        reward: target.radius ** 2,
      },
      serverId: target.serverId,
    };
  }
}
export { Pilot, usable };
