// Radar history is presentation-only; it must never become decision input.
class RadarStore {
  constructor() {
    this.sources = new Map();
  }
  remove(id) {
    this.sources.delete(id);
  }
  update(id, snapshot, now = Date.now()) {
    if (
      !snapshot ||
      typeof snapshot.lobby !== 'string' ||
      !snapshot.lobby ||
      !Number.isFinite(snapshot.observedAt) ||
      now - snapshot.observedAt > 300 ||
      snapshot.observedAt > now + 50
    ) {
      this.remove(id);
      return;
    }
    let source = this.sources.get(id);
    if (!source || source.lobby !== snapshot.lobby || source.partyHash !== snapshot.partyHash)
      source = { lobby: snapshot.lobby, history: new Map() };
    const entities = snapshot.cells;
    if (!Array.isArray(entities) || entities.length > 20000) {
      this.remove(id);
      return;
    }
    if (source.at && snapshot.observedAt < source.at) {
      this.remove(id);
      return;
    }
    const live = new Set();
    for (const c of entities) {
      if (
        ![c.x, c.y, c.radius].every(Number.isFinite) ||
        c.radius <= 0 ||
        c.radius > 100000 ||
        Math.abs(c.x) > 1e7 ||
        Math.abs(c.y) > 1e7
      )
        continue;
      const verified = Number.isInteger(c.serverId) && c.serverId > 0 && c.serverId < 65536;
      const key = verified ? 'server:' + c.serverId : 'render:' + id + ':' + c.id;
      const prior = source.history.get(key);
      const dt = prior ? (snapshot.observedAt - prior.at) / 1000 : 0;
      let motion;
      if (
        verified &&
        prior &&
        c.ownerId &&
        c.ownerId === prior.ownerId &&
        !c.isVirus &&
        dt >= 0.008 &&
        dt <= 0.18 &&
        c.radius > prior.radius * 0.8 &&
        c.radius < prior.radius * 1.25
      ) {
        const vx = (c.x - prior.x) / dt,
          vy = (c.y - prior.y) / dt;
        if (Math.hypot(vx, vy) > c.radius * 0.4 && Math.hypot(vx, vy) < c.radius * 24)
          motion = { vx, vy };
      }
      live.add(key);
      source.history.set(key, {
        ...(motion && { motion }),
        key,
        x: c.x,
        y: c.y,
        radius: c.radius,
        ownerId: c.ownerId || null,
        isSelf: c.isSelf === true,
        kind: c.isVirus === true ? 'virus' : 'player',
        at: snapshot.observedAt,
        source: id,
      });
    }
    for (const o of (snapshot.obstacles || []).slice(0, 1000)) {
      if (![o.x, o.y, o.radius].every(Number.isFinite) || o.radius <= 0) continue;
      const key = 'object:' + o.id;
      live.add(key);
      source.history.set(key, {
        key,
        x: o.x,
        y: o.y,
        radius: o.radius,
        kind: 'unknown',
        at: snapshot.observedAt,
        source: id,
      });
    }
    for (const [key, c] of source.history)
      if (
        !live.has(key) &&
        (now - c.at > 3000 || c.isSelf || c.radius < 250 || c.kind !== 'player')
      )
        source.history.delete(key);
    while (source.history.size > 20000) source.history.delete(source.history.keys().next().value);
    const b = snapshot.bounds;
    source.partyHash = snapshot.partyHash;
    source.live = live;
    source.at = snapshot.observedAt;
    source.bounds =
      b &&
      [b.minX, b.maxX, b.minY, b.maxY].every(Number.isFinite) &&
      b.maxX > b.minX &&
      b.maxY > b.minY &&
      b.maxX - b.minX <= 1e6 &&
      b.maxY - b.minY <= 1e6
        ? { minX: b.minX, maxX: b.maxX, minY: b.minY, maxY: b.maxY }
        : null;
    source.selfOwnerId = snapshot.selfOwnerId || null;
    this.sources.set(id, source);
  }
  read(id, merge = true, now = Date.now()) {
    const viewer = this.sources.get(id);
    if (!viewer || now - viewer.at > 600) return { cells: [], bounds: null, sources: 0 };
    const sources = [...this.sources.entries()].filter(
      ([key, s]) =>
        (merge || key === id) &&
        s.lobby === viewer.lobby &&
        (!s.partyHash || !viewer.partyHash || s.partyHash === viewer.partyHash) &&
        now - s.at <= 600,
    );
    const owners = new Set(sources.map(([, s]) => s.selfOwnerId).filter(Boolean));
    const merged = new Map();
    for (const [sourceId, s] of sources)
      for (const [key, c] of s.history) {
        const age = now - c.at;
        if (age > 3000) continue;
        const current = s.live.has(key) && age <= 300;
        if (!current && (c.isSelf || c.radius < 250 || c.kind !== 'player')) continue;
        const prior = merged.get(key);
        if (
          prior &&
          ((prior.current && !current) || (prior.current === current && prior.at >= c.at))
        )
          continue;
        merged.set(key, {
          ...c,
          current,
          motion: current ? c.motion : undefined,
          age,
          alpha: current ? 1 : Math.max(0, 1 - age / 3000),
          relation:
            c.ownerId && owners.has(c.ownerId)
              ? c.ownerId === viewer.selfOwnerId
                ? 'self'
                : 'ally'
              : 'other',
          remote: sourceId !== id && !(viewer.live.has(key) && now - viewer.at <= 300),
        });
      }
    return {
      cells: [...merged.values()].slice(0, 20000),
      bounds: viewer.bounds || sources.find(([, s]) => s.bounds)?.[1].bounds || null,
      sources: sources.length,
    };
  }
}
export { RadarStore };
