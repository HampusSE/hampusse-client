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
      const parents = [];
      const children = [];
      for (const p of old.values()) {
        const next = group.get(p.serverId);
        if (next && next.radius < p.radius * 0.83) parents.push(p);
      }
      if (!parents.length || parents.length * group.size > 75000) continue;
      for (const t of group.values()) if (!old.has(t.serverId)) children.push(t);
      const pieces = new Set();
      // A chain split can have several origins. Match each new piece to just one parent.
      const families = parents.map((p) => ({ p, parts: [group.get(p.serverId)] }));
      for (const c of children) {
        let best = null,
          nearest = 3.5;
        for (const family of families) {
          const p = family.p;
          if (c.radius > p.radius * 0.84) continue;
          const d = Math.hypot(c.x - p.x, c.y - p.y) / p.radius;
          if (d < nearest) {
            nearest = d;
            best = family;
          }
        }
        best?.parts.push(c);
      }
      for (const { p, parts } of families) {
        const fraction = parts.reduce((sum, t) => sum + t.radius ** 2, 0) / p.radius ** 2;
        if (parts.length < 2 || fraction < 0.68 || fraction > 1.32) continue;
        for (const t of parts) pieces.add(t.serverId);
      }
      if (pieces.size) this.events.set(owner, { pieces, until: stamp + 420 });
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
