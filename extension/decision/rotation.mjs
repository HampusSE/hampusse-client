import { readMode } from './mode.mjs';

// Both pilots derive the same roles from the last confirmed transfer.
// A party leader stays P1 even when P2 is the better player to take a shot.
const mass = (pieces) => pieces.reduce((n, p) => n + p.radius ** 2, 0);

function canReceive(donor, receiver, maxRatio = 3.1) {
  return (
    donor.own.length <= 8 &&
    receiver.own.length === 1 &&
    receiver.lead.radius >= donor.lead.radius * 0.91 &&
    receiver.lead.radius <= donor.lead.radius * maxRatio &&
    donor.own.every((p) => p.radius >= 64)
  );
}

function hasOpening(view, ally) {
  const p = view.lead;
  return view.state.cells.some(
    (c) =>
      c.isPlayer &&
      !c.isSelf &&
      c.ownerId !== ally &&
      c.radius >= p.radius * 0.24 &&
      c.radius < p.radius * 0.6 &&
      Math.hypot(c.x - p.x, c.y - p.y) < p.radius * 2.35,
  );
}

// A fresh enemy split can be more valuable than finishing a routine feed.
// Leave the final path and mass checks to the attacking window.
function counterValue(view, ally, pilot, now) {
  if (
    !pilot?.reads.events.size ||
    pilot.pending ||
    now < pilot.gate.until ||
    now < pilot.recoverUntil ||
    view.own.length !== 1
  )
    return 0;
  const p = view.lead;
  const rules = readMode(view.f).rules;
  if (!rules.attack) return 0;
  let value = 0;
  for (const t of view.state.cells) {
    const burst = pilot.reads.events.get(t.ownerId);
    if (
      !burst ||
      burst.until < now ||
      !burst.pieces.has(t.serverId) ||
      t.isSelf ||
      t.protected ||
      t.ownerId === ally.state.selfOwnerId ||
      t.radius < p.radius * 0.25 ||
      t.radius ** 2 * rules.eatMarginRatio * 2 > p.radius ** 2
    )
      continue;
    const dx = t.x + (t.vx || 0) * 0.09 - p.x,
      dy = t.y + (t.vy || 0) * 0.09 - p.y;
    const d = Math.hypot(dx, dy);
    if (
      d <= p.radius + 0.35 * t.radius ||
      d > p.radius * rules.reach ||
      dx * (ally.lead.x - p.x) + dy * (ally.lead.y - p.y) >= 0
    )
      continue;
    value += t.radius ** 2 / (1 + d / p.radius);
  }
  return value;
}

// A pass is worth setting up under pressure if it changes which player
// we can eat. Count only 40% of the donor and leave room for drift.
function boostTarget(donor, carrier) {
  if (!canReceive(donor, carrier) || donor.own.length > 4) return null;
  const p = carrier.lead;
  const rules = readMode(carrier.f).rules;
  const after = p.radius ** 2 + mass(donor.own) * 0.4;
  if (
    !rules.attack ||
    !donor.own.every((q) => Math.hypot(q.x - p.x, q.y - p.y) < p.radius + 3 * q.radius)
  )
    return null;
  const visible = new Map(donor.state.cells.map((c) => [c.serverId, c]));
  let best = null;
  for (const t of carrier.state.cells) {
    if (
      !t.isPlayer ||
      t.isSelf ||
      t.ownerId === donor.state.selfOwnerId ||
      !t.ownerId ||
      !t.serverId ||
      t.protected
    )
      continue;
    const cost = t.radius ** 2 * rules.eatMarginRatio * 2;
    if (cost <= p.radius ** 2 || cost > after || t.radius > p.radius * 0.8) continue;
    const seen = visible.get(t.serverId);
    if (
      !seen ||
      seen.protected ||
      seen.ownerId !== t.ownerId ||
      !seen.isPlayer ||
      Math.abs(seen.radius - t.radius) > t.radius * 0.04 ||
      Math.hypot(seen.x - t.x, seen.y - t.y) > t.radius * 0.2
    )
      continue;
    // The target stays in front of the receiver and out of every donor lane.
    const linedUp = (cell, dt) => {
      if (!Number.isFinite(cell.vx) || !Number.isFinite(cell.vy)) return false;
      const x = cell.x + cell.vx * dt - p.x,
        y = cell.y + cell.vy * dt - p.y;
      const d = Math.hypot(x, y);
      return (
        d > Math.sqrt(after) + t.radius * 0.45 &&
        d < Math.sqrt(after) * (rules.reach - 0.15) &&
        donor.own.every(
          (q) => (p.x - q.x) * x + (p.y - q.y) * y > 0.9 * d * Math.hypot(q.x - p.x, q.y - p.y),
        )
      );
    };
    if (![t, seen].every((c) => linedUp(c, 0) && linedUp(c, 0.35))) continue;
    const b = carrier.f.bounds;
    const reach = Math.sqrt(after) * (rules.reach + 1 / Math.SQRT2);
    if (b && Math.min(p.x - b.minX, b.maxX - p.x, p.y - b.minY, b.maxY - p.y) < reach) continue;
    if (!best || best.radius < t.radius) best = t;
  }
  return best;
}

// Manual P1 never receives input. Only meet pieces already travelling into P2.
function incoming(first, second) {
  if (second.own.length !== 1 || first.own.length < 2) return false;
  const p = second.lead;
  const nearby = new Map(second.state.cells.map((c) => [c.serverId, c]));
  return first.own.some((q) => {
    const seen = nearby.get(q.serverId);
    if (
      !seen ||
      seen.ownerId !== first.state.selfOwnerId ||
      q.radius > p.radius * 0.78 ||
      Math.hypot(seen.x - q.x, seen.y - q.y) > q.radius * 0.35
    )
      return false;
    const dx = p.x - q.x,
      dy = p.y - q.y;
    const d = Math.hypot(dx, dy);
    if (!d || d > p.radius * 3 || !(dx * q.vx + dy * q.vy > d * p.radius * 0.8)) return false;
    const t = Math.min(0.24, (dx * q.vx + dy * q.vy) / (q.vx ** 2 + q.vy ** 2));
    return Math.hypot(dx - q.vx * t, dy - q.vy * t) < p.radius * 0.9;
  });
}

export function rotation(a, b, local, peer, now) {
  const [first, second] = a.index === 0 ? [local, peer] : [peer, local];
  const [p1, p2] = a.index === 0 ? [a, b] : [b, a];
  if (p1.index !== 0 || (p2.index !== 1 && !p2.teammate) || !p2.auto) return null;
  const key = JSON.stringify([
    first.f.lobby,
    first.f.partyHash || '',
    first.state.selfOwnerId,
    second.state.selfOwnerId,
    first.f.spawnedAt,
    second.f.spawnedAt,
  ]);
  const plan = (phase, donor, sequence = 0) => ({
    key,
    phase,
    donor: donor.state.selfOwnerId,
    feedingHost: donor === second,
    rapid: !!p2.teammate && donor === second,
    sequence,
  });
  const pilots = [p1.driver?.pilot, p2.driver?.pilot];
  // Don't re-elect a donor during the split animation, even if a player
  // has just crossed the opening mass threshold.
  for (const pilot of pilots) {
    const pending = pilot?.pending?.turn;
    // P2's role already fixes the direction. Its local gate still waits
    // for a real split or a catch before allowing another tap.
    if (pending?.rapid) continue;
    if (pending?.key === key) return { ...pending, phase: 'waiting' };
  }
  const splitHost = first.own.length > 1;
  const feedHost = canReceive(second, first, 6);
  if (p2.teammate && !splitHost) {
    // A single P1 is always the receiver, even after P2 made the last play.
    const last = pilots[1]?.lastTransfer;
    const chain = last?.key === key && now - last.at < 1200;
    const boost = p1.auto && boostTarget(second, first);
    if (boost)
      return { ...plan('boost', second), target: boost.serverId, targetOwner: boost.ownerId };
    return plan(
      chain ? 'follow' : second.own.length > 1 ? 'return' : 'supply',
      second,
      chain ? last.sequence : 0,
    );
  }
  if (p2.teammate && p1.auto && splitHost) {
    const sent = pilots[0]?.lastTransfer;
    if (sent?.key === key && now - sent.at < 1400 && hasOpening(second, first.state.selfOwnerId))
      return plan('play', first);
    if (canReceive(first, second)) return plan('combine', first);
    return plan('anchor', first);
  }
  if (!p1.auto && splitHost) {
    if (incoming(first, second)) return plan('catch', first);
    const catchInfo = pilots[1]?.manualFeed;
    if (
      catchInfo?.key === key &&
      now - catchInfo.at < 950 &&
      second.own.length === 1 &&
      second.lead.serverId === catchInfo.id &&
      second.lead.radius ** 2 > catchInfo.before * 1.05 &&
      mass(first.own) < catchInfo.sent * 0.96 &&
      hasOpening(second, first.state.selfOwnerId)
    )
      return plan('play', first);
    return plan('anchor', first);
  }
  if (p1.auto && !splitHost) {
    const left = counterValue(first, second, pilots[0], now);
    const right = counterValue(second, first, pilots[1], now);
    if (left || right) return { ...plan('play', left >= right ? second : first), counter: true };
  }
  const [one, two] = pilots.map((p) => (p?.lastTransfer?.key === key ? p.lastTransfer : null));
  const last = p1.auto && one && (!two || one.at > two.at) ? one : two;
  if (last && now - last.at < 8500) {
    const [donor, carrier, player] =
      last === one ? [first, second, pilots[1]] : [second, first, pilots[0]];
    const age = now - last.at;
    const played =
      player?.lastAttackAt > last.at ||
      carrier.own.length > 1 ||
      mass(carrier.own) > last.received * 1.12;
    // Keep feeding on clean catches. Break immediately for an attack opportunity.
    if (
      !played &&
      !last.boosted &&
      age < 950 &&
      last.sequence < (donor === second ? 5 : 3) &&
      (donor === second ? feedHost : canReceive(donor, carrier)) &&
      !hasOpening(carrier, donor.state.selfOwnerId)
    )
      return plan('follow', donor, last.sequence);
    if (played && (carrier === second ? feedHost : p1.auto && canReceive(carrier, donor)))
      return plan('return', carrier);
    if (splitHost && last === two) return plan('anchor', first);
    if (
      donor === second &&
      feedHost &&
      age > 1200 &&
      !hasOpening(first, second.state.selfOwnerId) &&
      last.sequence < 5
    )
      return plan('supply', second, last.sequence);
    if (
      carrier === second &&
      !played &&
      age > 1800 &&
      feedHost &&
      !hasOpening(second, first.state.selfOwnerId)
    )
      return plan('return', second);
    // Let the carrier hunt. If the donor is fragmented it needs time to merge.
    return plan('play', donor);
  }

  if (p1.auto)
    for (const [donor, carrier] of [
      [second, first],
      [first, second],
    ]) {
      const t = boostTarget(donor, carrier);
      if (t) return { ...plan('boost', donor), target: t.serverId, targetOwner: t.ownerId };
    }

  if (first.own.length > 1 && canReceive(first, second)) return plan('combine', first);
  if (splitHost) return plan('anchor', first);
  if (second.own.length > 1 && feedHost) return plan('return', second);
  // Give P1 the first pass at spawn. Later, look for a quiet lane first.
  const recentlySpawned = (view) =>
    view.f.spawnedAt > 0 &&
    now - view.f.spawnedAt < 10000 &&
    view.f.spawnedAt <= now &&
    view.f.mass > 0 &&
    view.f.mass <= 6500;
  if (
    recentlySpawned(first) &&
    recentlySpawned(second) &&
    first.own.length === 1 &&
    second.own.length === 1
  ) {
    return plan(feedHost ? 'opening' : 'play', second);
  }
  if (
    feedHost &&
    !hasOpening(first, second.state.selfOwnerId) &&
    !hasOpening(second, first.state.selfOwnerId)
  )
    return plan('supply', second);
  return null;
}
