// A count increase alone also happens when a group enters view.
// Require a previously visible parent to shrink and most of its mass to stay nearby.
class SplitReads {
  constructor() {
    this.previous = new Map();
    this.events = new Map();
    this.last = 0;
  }
  update(cells, stamp) {
    if (stamp <= this.last) return this.events;
    if (stamp - this.last > 260) {
      this.previous.clear();
      this.events.clear();
    }
    this.last = stamp;
    const groups = new Map();
    for (const c of cells) {
      if (!groups.has(c.ownerId)) groups.set(c.ownerId, new Map());
      groups.get(c.ownerId).set(c.serverId, c);
    }
    for (const [owner, group] of groups) {
      const old = this.previous.get(owner);
      if (!old || group.size <= old.size) continue;
      let parent = null,
        after = 0,
        before = 0;
      for (const p of old.values()) {
        before += p.radius ** 2;
        const next = group.get(p.serverId);
        if (next && next.radius < p.radius * 0.83 && (!parent || parent.radius < p.radius))
          parent = p;
      }
      if (!parent) continue;
      const pieces = new Set();
      for (const t of group.values()) {
        after += t.radius ** 2;
        if (
          (!old.has(t.serverId) || old.get(t.serverId).radius > t.radius * 1.2) &&
          Math.hypot(parent.x - t.x, parent.y - t.y) < parent.radius * 3.5
        )
          pieces.add(t.serverId);
      }
      if (pieces.size >= 2 && after > before * 0.68 && after < before * 1.32)
        this.events.set(owner, { pieces, until: stamp + 420 });
    }
    for (const [id, event] of this.events)
      if (event.until < stamp || !groups.has(id)) this.events.delete(id);
    this.previous = groups;
    return this.events;
  }
}
function intercept(own, others, events, blocked, team) {
  let best = null,
    score = 0;
  for (const t of others) {
    if (
      !events.get(t.ownerId)?.pieces.has(t.serverId) ||
      blocked.has(t.ownerId) ||
      team?.reserved.has(t.serverId)
    )
      continue;
    for (const p of own) {
      if (t.radius * 1.27 >= p.radius) continue;
      const time = 0.115,
        dx = t.x + (t.vx || 0) * time - p.x,
        dy = t.y + (t.vy || 0) * time - p.y;
      const distance = Math.hypot(dx, dy);
      if (!distance || distance > p.radius * 5) continue;
      const weight = t.radius ** 2 / (distance + p.radius);
      if (weight <= score) continue;
      score = weight;
      best = {
        reason: 'Intercepting',
        targetId: t.id,
        serverId: t.serverId,
        direction: { x: dx / distance, y: dy / distance },
      };
    }
  }
  return best;
}
export { SplitReads, intercept };
