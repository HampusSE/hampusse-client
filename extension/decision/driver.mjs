import { Pilot } from './pilot.mjs';
import { readMode } from './mode.mjs';

class Driver {
  constructor(input, tracker, allowed, notify, canAttack = () => true) {
    this.canAttack = canAttack;
    this.input = input;
    this.tracker = tracker;
    this.allowed = allowed;
    this.notify = notify;
    this.pilot = new Pilot();
    this.epoch = 0;
    this.status = 'Waiting for cells';
    this.down = false;
  }
  release() {
    clearTimeout(this.releaseTimer);
    if (this.down) this.input.space(false).catch(() => {});
    this.down = false;
  }
  pause(reset = false) {
    this.epoch++;
    this.release();
    this.tracker.targetId = null;
    if (reset) this.pilot.reset();
    else this.pilot.suspend();
    this.status = 'Paused';
  }
  async move(aim, frame) {
    if (![aim.x, aim.y].every(Number.isFinite)) return false;
    const x = Math.round(aim.x),
      y = Math.round(aim.y);
    if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return false;
    await this.input.move(x, y);
    return true;
  }
  async tick() {
    if (!this.allowed()) {
      this.pause();
      return;
    }
    if (this.checking) return;
    const epoch = this.epoch,
      t = this.tracker,
      f = t.radarSnapshot;
    const result = this.pilot.update(
      t.store.read(),
      t.allyUncertain && f ? { ...f, allyUncertain: true } : f,
      t.allies,
      Date.now(),
      t.team,
    );
    t.targetId = result.targetId ?? null;
    this.status = result.reason;
    if (result.action === 'wait' || !(await this.move(result.aim, f)) || epoch !== this.epoch)
      return;
    if (result.action !== 'split') return;
    this.checking = true;
    try {
      // Re-read the renderer after aiming. A switch, a respawn or a newly arrived hazard cancels the tap.
      const current = () =>
        epoch === this.epoch &&
        this.allowed() &&
        this.tracker.radarSnapshot === f &&
        this.canAttack(result.outcome.owner, f);
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (!current()) return;
      const snapshot = await this.input.read();
      if (
        !snapshot ||
        snapshot.hidden ||
        snapshot.editing ||
        snapshot.menu ||
        !snapshot.alive ||
        !snapshot.ownershipVerified ||
        snapshot.error ||
        !current() ||
        snapshot.count !== f.count ||
        snapshot.selfOwnerId !== f.selfOwnerId ||
        readMode(snapshot).key !== readMode(f).key ||
        !Number.isFinite(snapshot.networkAt) ||
        !Number.isFinite(snapshot.observedAt) ||
        snapshot.networkAt > Date.now() + 25 ||
        snapshot.observedAt > Date.now() + 25 ||
        !readMode(snapshot).rules.attack ||
        snapshot.networkAt < f.networkAt ||
        snapshot.observedAt < f.observedAt ||
        Date.now() - snapshot.observedAt > 160 ||
        Date.now() - snapshot.networkAt > 215 ||
        snapshot.disrupted ||
        (snapshot.uncertain && !t.team?.partyConfirmed) ||
        !t.sameLobby(snapshot) ||
        !Array.isArray(snapshot.cells) ||
        !Array.isArray(snapshot.obstacles)
      )
        return;
      const before = new Map(f.cells.map((c) => [c.serverId, c]));
      const scale = Math.hypot(f.matrix[0], f.matrix[1]);
      if (
        before.size !== snapshot.cells.length ||
        snapshot.cells.some((c) => {
          const old = before.get(c.serverId);
          return (
            !old ||
            c.ownerId !== old.ownerId ||
            c.id !== old.id ||
            Math.abs(c.radius - old.radius) > old.radius * 0.04 ||
            Math.hypot(c.x - old.x, c.y - old.y) > Math.max(old.radius * 0.35, 8 / scale)
          );
        })
      )
        return;
      const target = snapshot.cells.find(
        (c) => c.serverId === result.serverId && !c.isSelf && c.ownerId === result.outcome.owner,
      );
      if (
        !target ||
        snapshot.obstacles.length !== f.obstacles.length ||
        snapshot.obstacles.some(
          (o, i) =>
            o.id !== f.obstacles[i].id ||
            o.x !== f.obstacles[i].x ||
            o.y !== f.obstacles[i].y ||
            o.radius !== f.obstacles[i].radius,
        )
      )
        return;
      const [a, b, c, d, e, g] = snapshot.matrix;
      const previous = before.get(target.serverId);
      const drift = Math.hypot(
        a * target.x +
          c * target.y +
          e -
          (f.matrix[0] * previous.x + f.matrix[2] * previous.y + f.matrix[4]),
        b * target.x +
          d * target.y +
          g -
          (f.matrix[1] * previous.x + f.matrix[3] * previous.y + f.matrix[5]),
      );
      if (!Number.isFinite(drift) || drift > Math.max(6, target.radius * scale * 0.4) || !current())
        return;
      this.pilot.sent(result, Date.now());
      this.down = true;
      await this.input.space(true);
      this.releaseTimer = setTimeout(() => this.release(), 22);
      this.notify();
    } finally {
      this.checking = false;
    }
  }
}
export { Driver };
