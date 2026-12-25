class CellStore {
  constructor({ maxAgeMs = 300 } = {}) {
    this.maxAgeMs = maxAgeMs;
    this.clear();
  }
  clear(reason = 'Waiting for game state') {
    this.cells = new Map();
    this.observedAt = 0;
    this.reason = reason;
    this.ownershipVerified = false;
    this.selfOwnerId = null;
    this.alive = false;
    this.networkAt = 0;
  }
  update(snapshot, now = Date.now()) {
    if (
      !snapshot ||
      snapshot.error ||
      !Array.isArray(snapshot.cells) ||
      snapshot.cells.length > 20000 ||
      !Number.isFinite(snapshot.observedAt) ||
      snapshot.observedAt > now + 50 ||
      now - snapshot.observedAt > this.maxAgeMs
    ) {
      this.clear(snapshot?.error || 'Game state is unavailable or stale');
      return false;
    }
    if (snapshot.observedAt === this.observedAt) return true;
    if (snapshot.observedAt < this.observedAt) {
      this.clear('Out-of-order game state');
      return false;
    }
    const dt = (snapshot.observedAt - this.observedAt) / 1000;
    const ownerValid = (value) => Number.isInteger(value) && value > 0 && value < 65536;
    const ownershipVerified =
      snapshot.ownershipVerified === true &&
      snapshot.ownershipSource === 'wasm-correlated-v1' &&
      ownerValid(snapshot.selfOwnerId) &&
      Number.isFinite(snapshot.networkAt) &&
      now - snapshot.networkAt <= this.maxAgeMs &&
      snapshot.networkAt <= now + 50 &&
      new Set(snapshot.cells.map((c) => c?.serverId)).size === snapshot.cells.length &&
      snapshot.cells.every(
        (c) =>
          c &&
          ownerValid(c.ownerId) &&
          Number.isInteger(c.serverId) &&
          c.serverId > 0 &&
          c.serverId < 65536,
      );
    const next = new Map();
    for (const cell of snapshot.cells) {
      if (
        !cell ||
        !['number', 'string'].includes(typeof cell.id) ||
        (typeof cell.id === 'number' && !Number.isFinite(cell.id)) ||
        ![cell.x, cell.y, cell.radius].every(Number.isFinite) ||
        cell.radius <= 0 ||
        next.has(cell.id)
      ) {
        this.clear('Invalid cell snapshot');
        return false;
      }
      const previous = this.cells.get(cell.id);
      const continuous =
        previous &&
        (!ownershipVerified ||
          (previous.serverId === cell.serverId && previous.ownerId === cell.ownerId)) &&
        dt > 0 &&
        dt <= this.maxAgeMs / 1000 &&
        cell.radius / previous.radius > 0.8 &&
        cell.radius / previous.radius < 1.25;
      next.set(
        cell.id,
        Object.freeze({
          id: cell.id,
          x: cell.x,
          y: cell.y,
          radius: cell.radius,
          isPlayer: cell.isPlayer === true,
          serverId: ownershipVerified ? cell.serverId : null,
          ownerId: ownershipVerified ? cell.ownerId : null,
          isSelf: ownershipVerified ? cell.ownerId === snapshot.selfOwnerId : null,
          vx: continuous ? (cell.x - previous.x) / dt : null,
          vy: continuous ? (cell.y - previous.y) / dt : null,
          observedAt: snapshot.observedAt,
        }),
      );
    }
    this.ownershipVerified = ownershipVerified;
    this.selfOwnerId = ownershipVerified ? snapshot.selfOwnerId : null;
    this.alive = ownershipVerified && snapshot.alive === true;
    this.networkAt = snapshot.networkAt || 0;
    this.cells = next;
    this.observedAt = snapshot.observedAt;
    this.reason = null;
    return true;
  }
  read(now = Date.now()) {
    const stale =
      !this.observedAt || now - this.observedAt > this.maxAgeMs || now < this.observedAt - 50;
    return {
      source: 'render',
      observedAt: this.observedAt,
      stale,
      reason: stale ? this.reason || 'Game state is stale' : this.reason,
      ownershipVerified: !stale && this.ownershipVerified && now - this.networkAt <= this.maxAgeMs,
      hazardsComplete: false,
      selfOwnerId: stale ? null : this.selfOwnerId,
      alive: !stale && this.alive,
      cells: stale ? [] : Array.from(this.cells.values()),
    };
  }
}
export { CellStore };
