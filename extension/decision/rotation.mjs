import { shotKey } from './learning.mjs';
import { assess, clearRead, launchArea } from './target.mjs';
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
  if (second.own.length !== 1 || first.own.length < 2) return null;
  const p = second.lead;
  const visible = new Map(second.state.cells.map((c) => [c.serverId, c]));
  let x = 0,
    y = 0,
    total = 0;
  for (const q of first.own) {
    const seen = visible.get(q.serverId);
    if (
      !seen ||
      seen.ownerId !== first.state.selfOwnerId ||
      q.radius > p.radius * 0.78 ||
      Math.hypot(seen.x - q.x, seen.y - q.y) > q.radius * 0.35
    )
      continue;
    const dx = q.x - p.x,
      dy = q.y - p.y;
    const d = Math.hypot(dx, dy);
    const closing = -(dx * q.vx + dy * q.vy);
    if (!d || d > p.radius * 3 || !(closing > d * p.radius * 0.8)) continue;
    const at = Math.min(0.26, closing / (q.vx ** 2 + q.vy ** 2));
    const missX = dx + q.vx * at,
      missY = dy + q.vy * at;
    const miss = Math.hypot(missX, missY);
    if (miss > p.radius * 1.35) continue;
    // Keep a direct catch still. For a glancing pass, shift toward the
    // mass-weighted centre of the incoming stream, without chasing the tail.
    const weight = q.radius ** 2 / (0.12 + at);
    const shift = Math.max(0, miss - p.radius * 0.86) / Math.max(1, miss);
    x += weight * shift * missX;
    y += weight * shift * missY;
    total += weight;
  }
  if (!total) return null;
  const scale = Math.max(total * p.radius * 0.64, Math.hypot(x, y));
  return { x: x / scale, y: y / scale };
}

// One decision per pair. A longer line is worth taking only if the final
// fragment can eat the target and the other player can cover the return.
function approach(view, partner, pilot, now, justCaught = false) {
  const shot = pilot?.pending;
  const follow = !!shot?.run;
  // The receiving cell may be ready while the last pieces are still
  // coming home. Only use this window when a catch was measured.
  const tail = partner.own.length > 1;
  if (
    !pilot ||
    (tail &&
      (!(justCaught || shot?.run?.afterCatch) ||
        partner.own.length > 6 ||
        mass(partner.own) > mass(view.own) * 0.45)) ||
    (!follow &&
      (shot || view.own.length !== 1 || now < pilot.gate.until || now < pilot.recoverUntil))
  )
    return null;
  if (
    follow &&
    (now - shot.at > 550 ||
      shot.run.left < 1 ||
      view.own.length !== shot.count * 2 ||
      view.f.networkAt <= shot.packet ||
      partner.f.networkAt <= shot.run.peerPacket ||
      mass(view.own) < shot.mass * 0.94 ||
      mass(view.own) > shot.mass * 1.12 ||
      view.lead.radius > shot.run.radius * 0.82)
  )
    return null;
  const { rules, limit, name } = readMode(view.f);
  if (!rules.attack || !limit) return null;
  const q = partner.lead;
  const near = launchArea(view.own);
  const local =
    view.state.cells.length > 96
      ? { ...view.state, cells: view.state.cells.filter(near) }
      : view.state;
  const peer =
    partner.state.cells.length > 96 ? partner.state.cells.filter(near) : partner.state.cells;
  const visible = new Map(peer.map((c) => [c.serverId, c]));
  const lines = [];
  for (const t of local.cells) {
    if (
      !t.isPlayer ||
      !t.serverId ||
      !t.ownerId ||
      t.isSelf ||
      t.protected ||
      t.ownerId === q.ownerId ||
      pilot.blocked.has(t.ownerId) ||
      (follow && (t.serverId !== shot.target || t.ownerId !== shot.owner))
    )
      continue;
    const seen = visible.get(t.serverId);
    if (
      !seen ||
      seen.protected ||
      seen.ownerId !== t.ownerId ||
      Math.abs(seen.radius - t.radius) > t.radius * 0.08 ||
      Math.hypot(seen.x - t.x, seen.y - t.y) > t.radius * 0.6
    )
      continue;
    for (const p of view.own) {
      const back = Math.hypot(q.x - p.x, q.y - p.y) / (q.radius + p.radius);
      if (back > (follow ? 5 : 2.6)) continue;
      const burst = pilot.reads.events.get(t.ownerId);
      const fresh = burst?.until >= now && burst.pieces.has(t.serverId);
      const covered = back < 1.6 && q.radius >= p.radius * 0.55;
      const margin = covered ? 1.26 : 1.32;
      const cap = follow ? shot.run.left : 3;
      let reach = 0;
      for (let hops = 1; hops <= cap; hops++) {
        const pieces = 2 ** hops;
        if (
          view.own.length * pieces > limit ||
          p.radius / Math.sqrt(pieces / 2) < rules.minRadius ||
          t.radius ** 2 * margin * pieces > p.radius ** 2
        )
          break;
        reach += (rules.reach / Math.sqrt(pieces / 2)) * (hops === 1 ? 1 : 0.87);
        const lead = Math.min(0.32, (fresh ? 0.075 : rules.leadMs / 1000) + 0.045 * (hops - 1));
        const x = t.x + (t.vx || 0) * lead - p.x,
          y = t.y + (t.vy || 0) * lead - p.y;
        const d = Math.hypot(x, y);
        if (d > reach * p.radius) continue;
        if (d <= p.radius + t.radius * 0.35) break;
        const alignment =
          -(x * (q.x - p.x) + y * (q.y - p.y)) / (d * back * (q.radius + p.radius) || 1);
        if (alignment < (covered ? 0.04 : 0.3)) break;
        if (
          tail &&
          partner.own.some(
            (c) =>
              (c.x - p.x) * x + (c.y - p.y) * y >= 0 ||
              Math.hypot(c.x - p.x, c.y - p.y) > 3.2 * (p.radius + c.radius),
          )
        )
          break;
        if (
          !follow &&
          (t.radius < p.radius * (fresh ? 0.14 : covered ? 0.18 : 0.22) ||
            q.radius < p.radius * (justCaught ? 0.22 : 0.32))
        )
          break;
        const recovery =
          (1 + 0.2 * alignment) /
          (1 + Math.max(0, back - 1.1) * 0.35 + (hops - 1) * (covered ? 0.13 : 0.32));
        const preference =
          pilot.memory?.weight(
            shotKey(name, {
              distance: d / p.radius,
              reach,
              burst: fresh,
              hops,
              team: true,
            }),
          ) ?? 1;
        const weight = recovery * (fresh ? 1.65 : 1) * preference;
        lines.push({
          owner: t.ownerId,
          target: t.serverId,
          source: p.serverId,
          hops,
          reach,
          lead,
          margin,
          follow,
          weight,
          afterCatch: tail,
          priority: weight * t.radius ** 2,
        });
        break;
      }
    }
  }
  // A blocked high-value target must not starve a clear second choice.
  // Limit path checks on crowded maps, even when hundreds of fragments appear.
  lines.sort((a, b) => b.priority - a.priority);
  let best = null;
  for (const line of lines.slice(0, 12)) {
    const plan = assess(
      local,
      view.f,
      {
        ...rules,
        run: line,
        reach: line.reach,
        eatMarginRatio: line.margin,
        marginGrowthPerExtraCell: 0,
        team: {
          turn: { phase: 'play' },
          ally: q.ownerId,
          pieces: partner.own,
          partner: { cells: peer, obstacles: partner.f.obstacles },
          reserved: new Set(),
        },
      },
      now,
      [q.ownerId],
    );
    if (plan.action !== 'candidate') continue;
    const value = plan.gain * line.weight;
    if (!best || value > best.value) best = { ...line, value };
  }
  return best;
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
  const bothAuto = p1.auto && p2.teammate && readMode(first.f).name === 'Beta2';
  if (bothAuto) {
    const returning = (donor) => ({ ...plan('return', donor), rapid: true, relay: true });
    const passing = pilots.findIndex(
      (p) => p?.pending?.turn?.rapid || p?.feed || (p?.burst?.key === key && now <= p.burst.until),
    );
    const attacking = pilots.findIndex((p) => p?.pending?.run && p.pending.turnKey === key);
    const ready = [first, second].every(
      (v) =>
        clearRead(v.state, v.f) &&
        !v.f.disrupted &&
        !v.f.editing &&
        (v.f.ping || 0) <= 225 &&
        now - v.f.networkAt <= 150,
    );
    // When the returning player is down to one piece, a catch can fund
    // the next attack before the donor sends its final piece.
    if (ready && attacking < 0) {
      for (const [i, donor, receiver] of [
        [0, first, second],
        [1, second, first],
      ]) {
        if (receiver.own.length !== 1) continue;
        const pilot = pilots[i];
        const sent = pilot?.pending;
        const caught =
          sent?.turn?.relay &&
          sent.turn.key === key &&
          sent.receiverId === receiver.lead.serverId &&
          donor.f.networkAt > sent.packet &&
          receiver.f.networkAt > sent.peerPacket &&
          now - sent.at <= 600 &&
          mass(donor.own) < sent.mass * 0.68 &&
          receiver.lead.radius ** 2 - sent.received >= (sent.mass - mass(donor.own)) * 0.8;
        if (!caught && !(pilot?.lastRelay === key && now - pilot.lastPassAt < 650)) continue;
        const run = approach(receiver, donor, pilots[1 - i], now, true);
        if (run) return { ...plan('play', donor), run };
      }
    }
    if (passing === 0 && second.own.length === 1) return returning(first);
    if (passing === 1 && !splitHost && pilots[1]?.pending?.turn?.relay) return returning(second);
    if (passing < 0 && ready) {
      const left = attacking === 1 ? null : approach(first, second, pilots[0], now);
      const right = attacking === 0 ? null : approach(second, first, pilots[1], now);
      if (left || right) {
        const takeLeft = left && (!right || left.value >= right.value);
        return { ...plan('play', takeLeft ? second : first), run: takeLeft ? left : right };
      }
    }
    if (attacking >= 0) {
      const actor = attacking === 0 ? first : second;
      const defender = actor === first ? second : first;
      const shot = pilots[attacking].pending;
      if (
        defender.own.length === 1 &&
        actor.own.length > shot.count &&
        (now - shot.at >= 550 || !actor.state.cells.some((c) => c.serverId === shot.target))
      )
        return returning(actor);
      return plan('waiting', defender);
    }
    if (
      second.own.length === 1 &&
      (splitHost ||
        (first.f.mass >= 65000 &&
          first.lead.radius ** 2 >= 24 * second.lead.radius ** 2 &&
          passing < 0 &&
          (!pilots[0]?.lastPassAt || now - pilots[0].lastPassAt >= 1500)))
    )
      return returning(first);
  }
  if (p2.teammate && !splitHost) {
    // A fresh enemy split away from P1 can pay for a larger pass.
    // Never switch targets halfway through a feed or a verified burst.
    const available = !pilots[1]?.feed && !pilots[1]?.burst && !pilots[1]?.pending;
    if (available && counterValue(second, first, pilots[1], now) > mass(second.own) * 0.12)
      return { ...plan('play', first), counter: true };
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
    const meet = incoming(first, second);
    if (meet) return { ...plan('catch', first), meet };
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
