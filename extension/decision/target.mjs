import { shotKey } from './learning.mjs';
import { uniqueKey, readMode } from './mode.mjs';

// A fading sprite at the map edge is common during a split run. Keep it
// as an obstacle. Never infer its owner or aim at it. Reserve more than
// the full three-wave reach plus half a second of relative movement.
export function clearRead(state, frame) {
  if (state.ownershipVerified) return true;
  if (
    !state.selfVerified ||
    frame.hidden ||
    frame.background ||
    frame.ownershipSource !== 'wasm-correlated-v1' ||
    readMode(frame).name !== 'Beta2' ||
    !Array.isArray(state.cells) ||
    frame.count > 10
  )
    return false;
  const own = state.cells.filter((c) => c.isSelf);
  if (
    !own.length ||
    own.length !== frame.count ||
    own.some((c) => !c.serverId || c.ownerId !== state.selfOwnerId)
  )
    return false;
  let unknown = 0;
  const ids = new Set();
  for (const t of state.cells) {
    if (!t.isPlayer || ![t.x, t.y, t.radius].every(Number.isFinite) || !(t.radius > 0))
      return false;
    if (t.serverId) {
      if (ids.has(t.serverId)) return false;
      ids.add(t.serverId);
    }
    if (t.ownerId && t.serverId) continue;
    unknown++;
    for (const p of own) {
      const travel = 0.5 * (Math.hypot(t.vx || 0, t.vy || 0) + Math.hypot(p.vx || 0, p.vy || 0));
      if (Math.hypot(t.x - p.x, t.y - p.y) <= p.radius * 7 + t.radius * 4 + travel) return false;
    }
  }
  return unknown > 0;
}

// Before ranking several candidate lines, exclude cells too far away to
// reach any launch in this window. The final aim check uses the whole frame.
export function launchArea(own) {
  return (c) => {
    if (!c.ownerId || !c.serverId) return true;
    const drift = 0.5 * (Math.abs(c.vx || 0) + Math.abs(c.vy || 0));
    return own.some((p) => {
      const radius = 8 * p.radius + 4 * c.radius + drift;
      return Math.abs(c.x - p.x) <= radius && Math.abs(c.y - p.y) <= radius;
    });
  };
}

// Count only pieces the last, smallest fragment could actually eat.
// Discount a glancing hit and a second catch that requires a long flight.
function lineGain(p, target, others, allies, x, y, lead, hops, margin) {
  const d = Math.hypot(x - p.x, y - p.y);
  const ux = (x - p.x) / d,
    uy = (y - p.y) / d;
  const tip = p.radius / Math.sqrt(2 ** hops);
  let extra = 0,
    catches = 1;
  for (const c of others) {
    if (
      c === target ||
      !c.ownerId ||
      !c.serverId ||
      c.protected ||
      allies.includes(c.ownerId) ||
      c.radius ** 2 * margin > tip ** 2 ||
      !Number.isFinite(c.vx) ||
      !Number.isFinite(c.vy)
    )
      continue;
    // A close sibling crosses the launch path earlier than the final target.
    const start = (c.x - p.x) * ux + (c.y - p.y) * uy;
    const relative = d - (c.vx * ux + c.vy * uy) * lead;
    if (relative <= 0) continue;
    const at = lead * Math.max(0, Math.min(1, start / relative));
    const dx = c.x + c.vx * at - p.x,
      dy = c.y + c.vy * at - p.y;
    const along = dx * ux + dy * uy;
    if (along < p.radius || along > d + tip * 0.45) continue;
    const offset = Math.abs(dx * uy - dy * ux);
    if (offset < tip * 0.75) {
      extra += c.radius ** 2 * (1 - offset / tip) * 0.78;
      if (c.radius >= p.radius * 0.12 && offset < tip * 0.48) catches++;
    }
  }
  return { gain: target.radius ** 2 + Math.min(extra, tip ** 2 * 2), catches };
}

function closestAtOrigin(x, y, vx, vy) {
  const u = Math.max(0, Math.min(1, -(x * vx + y * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(x + u * vx, y + u * vy);
}

// The acting window always checks the proposed line against its own frame.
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
  if (!clearRead(state, frame)) return wait('Your cells are not identified yet');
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
    state.cells.some(
      (c) => !c.isPlayer || (state.ownershipVerified && (!c.ownerId || !c.serverId)),
    ) ||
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
  // A second view can veto a shot, never provide an off-screen target.
  if (settings.run && settings.team?.partner) {
    const seen = new Set(state.cells.map((c) => c.serverId));
    for (const c of settings.team.partner.cells)
      if (!c.serverId || !seen.has(c.serverId)) obstacles.push(c);
    for (const o of settings.team.partner.obstacles || []) obstacles.push(o);
  }
  const candidates = nearby
    .filter(
      (t) =>
        t.ownerId &&
        t.serverId &&
        (!settings.run || (t.serverId === settings.run.target && t.ownerId === settings.run.owner)),
    )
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
    const leadTime = settings.run?.lead ?? (burst ? Math.min(lead, 0.09) : lead);
    const x = t.x + t.vx * leadTime,
      y = t.y + t.vy * leadTime;
    const aim = { x: a * x + c * y + e, y: b * x + d * y + f };
    if (!(aim.x >= 0 && aim.y >= 0 && aim.x < frame.width && aim.y < frame.height)) continue;
    for (const p of own) {
      if (settings.run?.source && settings.run.source !== p.serverId) continue;
      const distance = Math.hypot(x - p.x, y - p.y);
      if (
        t.radius < p.radius * settings.reward ||
        t.radius * t.radius * margin > (p.radius * p.radius) / 2 ||
        distance <= p.radius + 0.35 * t.radius
      )
        continue;
      if (distance > settings.reach * p.radius) continue;
      if (settings.run && t.radius ** 2 * margin * 2 ** settings.run.hops > p.radius ** 2) continue;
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
          const tip = q.radius / Math.sqrt(2 ** (settings.run?.hops || 1));
          if (
            o.isPlayer &&
            o.ownerId &&
            !o.protected &&
            !allies.includes(o.ownerId) &&
            o.radius < tip * 0.9
          )
            return false;
          const ox = o.x - q.x,
            oy = o.y - q.y;
          const flight = Math.max(lead, leadTime);
          const vx = dx - (o.vx || 0) * flight,
            vy = dy - (o.vy || 0) * flight;
          const u = Math.max(0, Math.min(1, (ox * vx + oy * vy) / (vx * vx + vy * vy || 1)));
          // After a catch, a donor behind the launch needs clearance for the
          // stationary half, but isn't in the path of the departing half.
          const behind =
            settings.team?.turn?.phase === 'play' &&
            !settings.team.support &&
            o.ownerId === settings.team.ally &&
            ox * dx + oy * dy < 0 &&
            u === 0;
          const buffer = Math.min(
            r * (behind ? 0.2 : settings.run ? 0.25 : 0.5),
            settings.dangerRadiusPx / scale,
          );
          return (
            Math.hypot(ox - u * vx, oy - u * vy) < o.radius + r + buffer ||
            // The rear half stays at launch. Check the entire crossing, not just its end.
            closestAtOrigin(ox, oy, (o.vx || 0) * flight, (o.vy || 0) * flight) <
              o.radius + r + buffer
          );
        });
      });
      if (blocked) {
        reason = 'Threat or boundary in split path';
        continue;
      }
      // Prefer a line that collects several exposed fragments on the same pass.
      let bonus = 0;
      if (burst && !settings.sweep && !settings.run)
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
      const { gain, catches } =
        settings.run || settings.sweep
          ? lineGain(p, t, others, allies, x, y, leadTime, settings.run?.hops || 1, margin)
          : { gain: t.radius ** 2 + Math.min(t.radius ** 2, bonus * 0.6), catches: 1 };
      // Only rank lines that already passed the mass, screen and collision checks.
      const key =
        settings.memory &&
        shotKey(settings.modeName, {
          distance: distance / p.radius,
          reach: settings.reach,
          burst,
          hops: settings.run?.hops,
          team: !!settings.team,
        });
      const weight = settings.memory?.weight(key) ?? 1;
      const score = ((burst ? 1.8 : 1) * gain * weight) / (1 + distance / p.radius);
      if (!result || score > result.score)
        result = {
          action: 'candidate',
          shotKey: key,
          // Give a marginal solo shot one more fresh packet after a string of misses.
          recheck:
            !burst &&
            !settings.team &&
            !settings.run &&
            weight < 0.8 &&
            distance > 0.92 * settings.reach * p.radius,
          burst,
          score,
          gain,
          catches,
          line: {
            source: p.serverId,
            hops: settings.run?.hops || 1,
            lead: leadTime,
            reach: settings.reach,
            margin,
          },
          aim,
          targetId: t.id,
          key: [
            state.selfOwnerId,
            p.serverId,
            t.ownerId,
            t.serverId,
            own.length,
            settings.run?.hops || 1,
          ].join('/'),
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

// A fresh enemy split is a brief opportunity. A pre-existing string of
// cells is a different bet: demand three clean contacts and a higher return.
export function counterLine(state, frame, settings, bursts, blocked, now, best) {
  if (frame.count !== 1 || !frame.splitKeys || (!frame.splitKeys[2] && !frame.splitKeys[3]))
    return best;
  const p = state.cells.find((c) => c.isSelf);
  if (!p) return best;
  if (state.cells.length > 96) state = { ...state, cells: state.cells.filter(launchArea([p])) };
  const options = [];
  for (const t of state.cells) {
    if (
      t.isSelf ||
      !t.ownerId ||
      !t.serverId ||
      t.protected ||
      blocked.has(t.ownerId) ||
      t.radius < p.radius * settings.reward ||
      t.radius ** 2 * 4 * settings.eatMarginRatio > p.radius ** 2
    )
      continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d > p.radius * 5.5) continue;
    const fresh = !!bursts.get(t.ownerId)?.pieces.has(t.serverId);
    if (!fresh && (d < p.radius * settings.reach || Math.hypot(t.vx, t.vy) > p.radius * 1.6))
      continue;
    options.push({ t, fresh, weight: (t.radius ** 2 * (fresh ? 3 : 1)) / (1 + d / p.radius) });
  }
  options.sort((a, b) => b.weight - a.weight);
  if (options.length > 10) options.length = 10;
  let score = best.score ?? 0;
  let reach = settings.reach;
  for (let hops = 2; hops <= 3; hops++) {
    const pieces = 2 ** hops;
    reach += (settings.reach * 0.87) / Math.sqrt(pieces / 2);
    if (frame.limit < pieces || p.radius / Math.sqrt(pieces / 2) < settings.minRadius) break;
    if (!uniqueKey(frame.splitKeys, hops)) continue;
    for (const { t, fresh } of options) {
      if (!fresh && (frame.ping > 145 || now - frame.networkAt > 130)) continue;
      const run = {
        target: t.serverId,
        owner: t.ownerId,
        source: p.serverId,
        hops,
        lead: (fresh ? 0.09 : settings.leadMs / 1000) + 0.045 * (hops - 1),
      };
      const line = assess(state, frame, { ...settings, run, reach, blocked, bursts }, now);
      if (line.action !== 'candidate' || line.gain < p.radius ** 2 * 0.12) continue;
      if (!fresh && (line.catches < 3 || line.gain < p.radius ** 2 * 0.19)) continue;
      const value = line.score / (1 + 0.22 * (hops - 1));
      if (value > score) {
        score = value;
        best = { ...line, nativeWaves: hops, sweep: !fresh };
      }
    }
  }
  return best;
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
    this.until = now + Math.max(rapid ? 50 : 300, ms);
  }
}
export { assess, SplitGate };
