// Local, single-hop estimate. Only fresh observations from the acting window count.
function assess(state, frame, settings, now = Date.now(), allies = []) {
  const wait = (reason) => ({ reason, action: 'wait' });
  if (
    !state ||
    state.stale ||
    !frame ||
    state.observedAt !== frame.observedAt ||
    now - state.observedAt > 240 ||
    state.observedAt > now + 25 ||
    !Number.isFinite(frame.networkAt) ||
    now - frame.networkAt > 300 ||
    frame.networkAt > now + 25
  )
    return wait('Waiting for current positions');
  if (!state.cells.length) return wait('No active cells');
  if (!state.ownershipVerified) return wait('Your cells are not identified yet');
  if (!state.alive || frame.menu) return wait('Waiting to play');
  const own = state.cells.filter((c) => c.isSelf),
    others = state.cells.filter((c) => !c.isSelf);
  if (!own.length || own.length !== frame.count) return wait('Checking piece count');
  if (
    !Number.isInteger(frame.limit) ||
    own.length * 2 > frame.limit ||
    own.length >= settings.maxCellsBeforeSkip
  )
    return wait('Piece limit');
  if (
    !Array.isArray(frame.matrix) ||
    !frame.matrix.every(Number.isFinite) ||
    frame.matrix.length !== 6
  )
    return wait('Waiting for camera');
  const [a, b, c, d, e, f] = frame.matrix,
    scale = Math.hypot(a, b);
  if (!(scale > 0) || !(frame.width > 0 && frame.height > 0)) return wait('Waiting for camera');
  // Unrelated changes on the far edge of the viewport shouldn't cancel a local read.
  const moving = (c) => Number.isFinite(c.vx) && Number.isFinite(c.vy);
  if (
    state.cells.some((c) => !c.isPlayer || !c.ownerId || !c.serverId) ||
    own.some((c) => !moving(c))
  )
    return wait('Checking motion');
  const nearby = others.filter((t) =>
    own.some(
      (p) =>
        Math.hypot(t.x - p.x, t.y - p.y) <=
        p.radius * (settings.reach + 2.5) +
          t.radius * 3 +
          (moving(t) ? Math.hypot(t.vx, t.vy) * 0.36 : 0),
    ),
  );
  if (nearby.some((t) => !moving(t) && own.some((p) => t.radius > 0.6 * p.radius)))
    return wait('Checking approaching cells');
  if (own.some((p) => p.radius < settings.minRadius)) return wait('A piece is too small');
  const lead = Math.min(0.35, settings.leadMs / 1000 + (now - state.observedAt) / 1000);
  const margin =
    Math.max(1.25, settings.eatMarginRatio) *
    (1 + (own.length - 1) * settings.marginGrowthPerExtraCell);
  if (
    frame.obstacles !== undefined &&
    (!Array.isArray(frame.obstacles) ||
      frame.obstacles.some(
        (o) => !o || ![o.x, o.y, o.radius].every(Number.isFinite) || o.radius <= 0,
      ))
  )
    return wait('Checking obstacles');
  const obstacles = others.concat(frame.obstacles || []);
  for (const a of settings.team?.pieces || [])
    if (!others.some((o) => o.serverId === a.serverId)) obstacles.push(a);
  const candidates = nearby
    .filter(
      (t) =>
        moving(t) &&
        own.some(
          (p) =>
            t.radius >= p.radius * settings.reward &&
            t.radius * t.radius * margin <= (p.radius * p.radius) / 2,
        ),
    )
    .sort((a, b) => b.radius - a.radius);
  if (candidates.length > 24) candidates.length = 24;
  let result = null,
    reason = 'No smaller player in range';
  for (const t of candidates) {
    if (
      allies.includes(t.ownerId) ||
      t.protected ||
      settings.blocked?.has(t.ownerId) ||
      settings.team?.reserved.has(t.serverId)
    )
      continue;
    const burst = settings.bursts?.get(t.ownerId)?.pieces.has(t.serverId);
    const leadTime = burst ? Math.min(lead, 0.09) : lead;
    const x = t.x + t.vx * leadTime,
      y = t.y + t.vy * leadTime;
    const aim = { x: a * x + c * y + e, y: b * x + d * y + f };
    if (!(aim.x >= 0 && aim.y >= 0 && aim.x < frame.width && aim.y < frame.height)) continue;
    for (const p of own) {
      const distance = Math.hypot(x - p.x, y - p.y);
      if (
        t.radius < p.radius * settings.reward ||
        t.radius * t.radius * margin > (p.radius * p.radius) / 2 ||
        distance <= p.radius + 0.35 * t.radius
      )
        continue;
      if (distance > settings.reach * p.radius) continue;
      // All pieces split together. Check the whole projected path, including overshoot.
      const blocked = own.some((q) => {
        const length = Math.hypot(x - q.x, y - q.y);
        if (!length) return true;
        const dx = ((x - q.x) / length) * settings.reach * q.radius,
          dy = ((y - q.y) / length) * settings.reach * q.radius;
        const r = q.radius / Math.SQRT2;
        const bounds = frame.bounds;
        if (
          bounds &&
          (q.x + dx - r < bounds.minX ||
            q.x + dx + r > bounds.maxX ||
            q.y + dy - r < bounds.minY ||
            q.y + dy + r > bounds.maxY)
        )
          return true;
        return obstacles.some((o) => {
          if (o === t && q === p) return false;
          if (o.isPlayer && !allies.includes(o.ownerId) && o.radius < r * 0.9) return false;
          const ox = o.x - q.x,
            oy = o.y - q.y;
          const vx = dx - (o.vx || 0) * lead,
            vy = dy - (o.vy || 0) * lead;
          const u = Math.max(0, Math.min(1, (ox * vx + oy * vy) / (vx * vx + vy * vy || 1)));
          // After a catch, a donor behind the launch needs clearance for the
          // stationary half, but isn't in the path of the departing half.
          const behind =
            settings.team?.turn?.phase === 'play' &&
            !settings.team.support &&
            o.ownerId === settings.team.ally &&
            ox * dx + oy * dy < 0 &&
            u === 0;
          const buffer = Math.min(r * (behind ? 0.2 : 0.5), settings.dangerRadiusPx / scale);
          return (
            Math.hypot(ox - u * vx, oy - u * vy) < o.radius + r + buffer ||
            Math.hypot(ox + (o.vx || 0) * lead, oy + (o.vy || 0) * lead) < o.radius + r + buffer
          );
        });
      });
      if (blocked) {
        reason = 'Threat or boundary in split path';
        continue;
      }
      // Prefer a line that collects several exposed fragments on the same pass.
      let bonus = 0;
      if (burst)
        for (const sibling of candidates) {
          if (
            sibling === t ||
            sibling.ownerId !== t.ownerId ||
            sibling.radius ** 2 * margin > p.radius ** 2 / 2
          )
            continue;
          const sx = sibling.x + sibling.vx * leadTime - p.x,
            sy = sibling.y + sibling.vy * leadTime - p.y;
          const along = (sx * (x - p.x) + sy * (y - p.y)) / distance;
          const lateral = Math.abs(sx * (y - p.y) - sy * (x - p.x)) / distance;
          if (along > p.radius && along < settings.reach * p.radius && lateral < p.radius * 0.42)
            bonus += sibling.radius ** 2;
        }
      const score =
        ((burst ? 1.8 : 1) * (t.radius ** 2 + Math.min(t.radius ** 2, bonus * 0.6))) /
        (1 + distance / p.radius);
      if (!result || score > result.score)
        result = {
          action: 'candidate',
          burst,
          score,
          aim,
          targetId: t.id,
          key: [state.selfOwnerId, p.serverId, t.ownerId, t.serverId, own.length].join('/'),
          reason:
            'Estimated target · ' +
            Math.round(distance * scale) +
            ' px · ' +
            (p.radius ** 2 / (2 * t.radius ** 2)).toFixed(1) +
            '× mass',
        };
    }
  }
  return result || wait(reason);
}

class SplitGate {
  constructor() {
    this.until = 0;
    this.reset();
  }
  reset() {
    this.key = null;
    this.count = 0;
    this.at = 0;
  }
  observe(plan, at, required, now = Date.now(), earlyReturn = false) {
    if ((now < this.until && !(earlyReturn && plan.pass)) || plan.action !== 'candidate') {
      this.reset();
      return false;
    }
    if (at <= this.at) return false;
    this.count = this.key === plan.key && at - this.at <= 300 ? this.count + 1 : 1;
    this.key = plan.key;
    this.at = at;
    return this.count >= Math.max(2, required);
  }
  fired(ms, now = Date.now(), rapid = false) {
    this.reset();
    this.until = now + Math.max(rapid ? 70 : 300, ms);
  }
}
export { assess, SplitGate };
