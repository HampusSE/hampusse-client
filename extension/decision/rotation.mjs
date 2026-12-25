// Both pilots derive the same roles from the last confirmed transfer.
// A party leader stays P1 even when P2 is the better player to take a shot.
const mass = (pieces) => pieces.reduce((n, p) => n + p.radius ** 2, 0);

function canReceive(donor, receiver) {
  return (
    donor.own.length <= 8 &&
    receiver.own.length === 1 &&
    receiver.lead.radius >= donor.lead.radius * 0.91 &&
    receiver.lead.radius <= donor.lead.radius * 3.1 &&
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

export function rotation(a, b, local, peer, now) {
  const [first, second] = a.index === 0 ? [local, peer] : [peer, local];
  const [p1, p2] = a.index === 0 ? [a, b] : [b, a];
  if (p1.index !== 0 || p2.index !== 1 || !a.auto || !b.auto) return null;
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
    sequence,
  });
  const pilots = [p1.driver?.pilot, p2.driver?.pilot];
  // Don't re-elect a donor during the split animation, even if a player
  // has just crossed the opening mass threshold.
  for (const pilot of pilots) {
    const pending = pilot?.pending?.turn;
    if (pending?.key === key) return { ...pending, phase: 'waiting' };
  }
  const [one, two] = pilots.map((p) => (p?.lastTransfer?.key === key ? p.lastTransfer : null));
  const last = one && (!two || one.at > two.at) ? one : two;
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
      age < 950 &&
      last.sequence < 3 &&
      canReceive(donor, carrier) &&
      !hasOpening(carrier, donor.state.selfOwnerId)
    )
      return plan('follow', donor, last.sequence);
    if (played && canReceive(carrier, donor)) return plan('return', carrier);
    // Let the carrier hunt. If the donor is fragmented it needs time to merge.
    return plan('play', donor);
  }

  if (first.own.length > 1 && canReceive(first, second)) return plan('combine', first);
  if (second.own.length > 1 && canReceive(second, first)) return plan('combine', second);
  // Only prefer the host near Beta2's starting mass. Switching Auto on
  // after a big fight shouldn't force a backwards pass.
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
    return plan(canReceive(second, first) ? 'opening' : 'play', second);
  }
  return null;
}
