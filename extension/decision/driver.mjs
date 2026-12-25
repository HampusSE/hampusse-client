import { Pilot } from './pilot.mjs';
import { readMode } from './mode.mjs';

// Follow the shortest arc around the camera. A reversal shouldn't cross the stop point.
export function turn(previous, decision, frame) {
  const { aim } = decision;
  const cx = frame.width / 2,
    cy = frame.height / 2;
  const dx = aim.x - cx,
    dy = aim.y - cy;
  const at = frame.observedAt;
  const target = { angle: Math.atan2(dy, dx), radius: Math.hypot(dx, dy), at, aim };
  if (
    !previous ||
    decision.urgent ||
    decision.action === 'split' ||
    target.radius < 4 ||
    previous.radius < 4 ||
    at <= previous.at ||
    at - previous.at > 160
  )
    return target;
  const dt = at - previous.at;
  const fast = decision.precise || decision.pass || decision.reason === 'Intercepting';
  const delta = target.angle - previous.angle;
  const arc = Math.atan2(Math.sin(delta), Math.cos(delta));
  const weight = 1 - Math.exp(-dt / (fast ? 20 : 70));
  const limit = dt * (fast ? 0.047 : 0.018);
  const angle = previous.angle + Math.max(-limit, Math.min(limit, arc * weight));
  const radius = previous.radius + (target.radius - previous.radius) * weight;
  const x = cx + Math.cos(angle) * radius,
    y = cy + Math.sin(angle) * radius;
  if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return target;
  return { angle, radius, at, aim: { x, y } };
}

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
    this.heading = null;
    this.input.moveEpoch = this.epoch;
    this.release();
    this.tracker.targetId = null;
    if (reset) this.pilot.reset();
    else this.pilot.suspend();
    this.status = 'Paused';
  }
  async move(aim, frame, verify) {
    if (![aim.x, aim.y].every(Number.isFinite)) return false;
    const x = Math.round(aim.x),
      y = Math.round(aim.y);
    if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return false;
    return (await this.input.move(x, y, verify)) !== false;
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
    if (result.reason === 'Waiting for update') return;
    t.targetId = result.targetId ?? null;
    this.status = result.reason;
    if (result.action === 'wait') {
      this.heading = null;
      return;
    }
    const next = turn(this.heading, result, f);
    const moved = await this.move(next.aim, f, result.action === 'split');
    if (epoch !== this.epoch) return;
    if (!moved) {
      this.heading = null;
      this.pilot.gate.reset();
      this.status = 'Movement blocked';
      return;
    }
    this.heading = next;
    if (result.action !== 'split') return;
    this.checking = true;
    try {
      // Re-read the renderer after aiming. A switch, a respawn or a newly arrived hazard cancels the tap.
      const current = () =>
        epoch === this.epoch &&
        this.allowed() &&
        this.tracker.radarSnapshot === f &&
        this.canAttack(result.outcome.owner, f, result);
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (!current()) return;
      const snapshot = await this.input.read();
      if (
        !snapshot ||
        snapshot.editing ||
        snapshot.menu ||
        ((result.pass || result.retrySpawn) &&
          (result.privateParty
            ? !snapshot.inParty
            : !snapshot.party || snapshot.party !== f.partyHash)) ||
        (result.retrySpawn &&
          !(snapshot.mass > 0 && snapshot.mass <= 6500 && snapshot.count === 1)) ||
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
        ((result.pass || result.retrySpawn) && snapshot.ping > 160) ||
        (snapshot.uncertain && !t.team?.partyConfirmed) ||
        !t.sameLobby(snapshot) ||
        !Array.isArray(snapshot.cells) ||
        !Array.isArray(snapshot.obstacles)
      )
        return;
      const own = f.cells.filter((c) => c.isSelf);
      const relevant = (c) =>
        result.pass ||
        c.isSelf ||
        c.serverId === result.serverId ||
        own.some((p) => Math.hypot(c.x - p.x, c.y - p.y) < p.radius * 5 + c.radius * 3);
      const before = new Map(f.cells.filter(relevant).map((c) => [c.serverId, c]));
      const currentCells = snapshot.cells.filter(relevant);
      const scale = Math.hypot(f.matrix[0], f.matrix[1]);
      if (
        before.size !== currentCells.length ||
        currentCells.some((c) => {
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
      this.notify(result);
    } finally {
      this.checking = false;
    }
  }
}
export { Driver };
