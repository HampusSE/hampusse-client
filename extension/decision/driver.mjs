import { clearRead } from './target.mjs';
import { handoff, passBinding } from './handoff.mjs';
import { Pilot } from './pilot.mjs';
import { readMode, uniqueKey } from './mode.mjs';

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
    decision.action === 'eject' ||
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

export function splitBinding(result, snapshot) {
  const keys = snapshot.splitKeys ?? {};
  const o = result.outcome;
  if (readMode(snapshot).name === 'Beta2') {
    // An in-game macro is one commitment. Select it only for an already
    // checked line, and never ask for more waves than the pieces can supply.
    const pass = result.pass && o.turn?.rapid && o.turn.phase !== 'boost';
    if (pass) {
      const bound = passBinding(
        snapshot,
        snapshot.cells.filter((c) => c.isSelf),
      );
      if (o.requiredWaves > 1 && bound?.waves !== o.requiredWaves) return null;
      if (bound) return bound;
    }
    const goal = o.run ? o.run.left + 1 : o.nativeWaves || 1;
    const smallest = Math.min(...snapshot.cells.filter((c) => c.isSelf).map((c) => c.radius));
    const key = uniqueKey(keys, goal);
    if (
      goal > 1 &&
      key &&
      snapshot.count * 2 ** goal <= snapshot.limit &&
      smallest >= 32 * Math.sqrt(2 ** (goal - 1))
    )
      return { key, waves: goal };
  }
  if (o.nativeWaves) return null;
  const key = uniqueKey({ 1: 'SPACE', ...keys }, 1);
  return key ? { key, waves: 1 } : null;
}

function playLabel(result) {
  if (result.retrySpawn) return 'Spawn';
  if (result.eject) return 'Feed';
  if (result.pass) return 'Pass';
  if (result.counter) return 'Counter';
  return result.sweep ? 'Sweep' : 'Attack';
}

class Driver {
  constructor(input, tracker, allowed, notify, canAttack = () => true, memory) {
    this.canAttack = canAttack;
    this.input = input;
    this.tracker = tracker;
    this.allowed = allowed;
    this.notify = notify;
    this.pilot = new Pilot(memory);
    this.epoch = 0;
    this.status = 'Waiting for cells';
    this.recent = [];
    this.down = false;
  }
  release() {
    clearTimeout(this.releaseTimer);
    if (this.down) this.input[this.down](false, this.binding).catch(() => {});
    this.binding = null;
    this.down = false;
  }
  pause(reset = false) {
    this.epoch++;
    this.heading = null;
    this.input.moveEpoch = this.epoch;
    this.release();
    this.tracker.targetId = null;
    if (reset) {
      this.pilot.reset();
      this.recent.length = 0;
      this.hold = null;
    } else this.pilot.suspend();
    this.status = 'Paused';
  }
  // The HUD shows packet evidence separately from the input we sent.
  // Only the most recent action can claim a new observation.
  observeResult(f, now) {
    const tap = this.recent[0];
    if (
      !tap ||
      now - tap.at > 1250 ||
      f.networkAt <= tap.packet ||
      !(f.selfVerified || f.ownershipVerified)
    )
      return;
    if (tap.eject) {
      const team = this.tracker.team;
      const receiver = team?.lead;
      if (
        team?.partyConfirmed &&
        team.ally === tap.owner &&
        receiver?.serverId === tap.receiver &&
        team.partner?.networkAt > tap.peerPacket &&
        receiver.radius ** 2 > tap.before * 1.002
      )
        tap.result = 'Receiver grew';
    } else if (tap.pass && this.pilot.lastPassAt >= tap.at) {
      tap.result = 'Pass caught';
    } else if (!tap.retry && f.count > tap.peak && tap.result !== 'Pass caught') {
      tap.peak = f.count;
      tap.result = tap.count + ' → ' + tap.peak + ' pieces';
    }
  }
  history(now = Date.now()) {
    return this.recent.map((tap) => ({
      key: tap.label,
      play: tap.play,
      result: tap.result || (now - tap.at > 1250 ? 'Unconfirmed' : 'Sent'),
    }));
  }
  get feedback() {
    const tap = this.recent[0];
    const now = Date.now();
    if (this.hold && now < this.hold.until) return this.hold.reason;
    if (!tap || !this.allowed() || now - tap.at > 1450) return this.status;
    if (tap.result) return tap.label + ' · ' + tap.result;
    if (now - tap.at > 850)
      return tap.label + (tap.eject ? ' · checking gain' : ' · no split seen');
    return tap.label + ' sent';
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
    if (f) this.observeResult(f, Date.now());
    if (result.reason === 'Waiting for update') return;
    t.targetId = result.targetId ?? null;
    this.status = result.reason;
    if (result.action === 'wait') {
      this.heading = null;
      return;
    }
    const tap = result.action === 'split' || result.action === 'eject';
    const next = turn(this.heading, result, f);
    const moved = await this.move(next.aim, f, tap);
    if (epoch !== this.epoch) return;
    if (!moved) {
      this.heading = null;
      this.pilot.gate.reset();
      this.status = 'Movement blocked';
      return;
    }
    this.heading = next;
    if (!tap || this.down) return;
    this.checking = true;
    try {
      // Re-read the renderer after aiming. A switch, a respawn or a newly arrived hazard cancels the tap.
      const current = () =>
        epoch === this.epoch &&
        this.allowed() &&
        this.tracker.radarSnapshot === f &&
        this.canAttack(result.outcome.owner, f, result);
      await new Promise((resolve) => setTimeout(resolve, 10));
      this.status = 'Rechecking party and aim';
      if (!current()) return;
      const snapshot = await this.input.read();
      if (
        !snapshot ||
        snapshot.editing ||
        snapshot.menu ||
        ((result.pass || result.retrySpawn || result.outcome.run) &&
          (result.privateParty
            ? !snapshot.inParty
            : !snapshot.party || snapshot.party !== f.partyHash)) ||
        (result.retrySpawn &&
          !(snapshot.mass > 0 && snapshot.mass <= 6500 && snapshot.count === 1)) ||
        !snapshot.alive ||
        (!snapshot.ownershipVerified &&
          !(
            !result.pass &&
            !result.retrySpawn &&
            (!t.team || t.team.localAttack) &&
            clearRead(snapshot, snapshot)
          ) &&
          !(
            result.pass &&
            t.team?.passOnly &&
            snapshot.selfVerified &&
            !snapshot.background &&
            !snapshot.hidden
          )) ||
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
        ((result.retrySpawn || (result.pass && !result.outcome.turn?.rapid)) &&
          snapshot.ping > 160) ||
        (result.outcome.turn?.rapid &&
          snapshot.ping > 160 &&
          (snapshot.ping > Math.max(160, f.ping || 0) + 10 ||
            Date.now() - snapshot.networkAt > 120)) ||
        (snapshot.uncertain && !t.team?.partyConfirmed) ||
        !t.sameLobby(snapshot) ||
        !Array.isArray(snapshot.cells) ||
        !Array.isArray(snapshot.obstacles)
      )
        return;
      const own = f.cells.filter((c) => c.isSelf);
      // A distant split can change the cell table between aiming and pressing
      // Space. Recheck both ends of a rapid pass and anything approaching them.
      const rapid = result.pass && result.outcome.turn?.rapid;
      const refreshLane = rapid && t.team?.turn?.rapid;
      if (refreshLane) {
        this.status = 'Rechecking pass lane';
        const previousCells = new Map(t.store.read().cells.map((c) => [c.serverId, c]));
        const cells = snapshot.cells.map((c) => {
          const old = previousCells.get(c.serverId);
          if (!old || old.ownerId !== c.ownerId || c.id !== old.id) return c;
          return { ...c, vx: old.vx, vy: old.vy, observedAt: snapshot.observedAt };
        });
        const updated = handoff(
          t.team,
          { cells },
          { ...snapshot, partyHash: snapshot.party },
          (reason) => {
            this.status = reason;
          },
        );
        if (updated?.action !== 'candidate' || updated.key !== result.key) return;
      }
      const ends = rapid
        ? f.cells.filter((c) => c.isSelf || c.ownerId === result.outcome.owner)
        : own;
      const largest = Math.max(...ends.map((p) => p.radius));
      const nearby = (c) => {
        const reach = 5 * largest + c.radius * 3 + 0.35 * Math.hypot(c.vx || 0, c.vy || 0);
        return ends.some((p) => Math.hypot(c.x - p.x, c.y - p.y) <= reach);
      };
      const relevant = (c) =>
        c.isSelf ||
        c.serverId === result.serverId ||
        (rapid
          ? c.ownerId === result.outcome.owner || (!refreshLane && nearby(c))
          : result.pass ||
            own.some((p) => Math.hypot(c.x - p.x, c.y - p.y) < p.radius * 5 + c.radius * 3));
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
      if (!target || (!result.pass && target.protected)) return;
      if (result.line) {
        const { source, hops, margin, reach, lead } = result.line;
        const origin = snapshot.cells.find((c) => c.isSelf && c.serverId === source);
        const tracked = t.store.read().cells.find((c) => c.serverId === target.serverId);
        if (
          !origin ||
          !tracked ||
          ![tracked.vx, tracked.vy].every(Number.isFinite) ||
          target.radius ** 2 * margin * 2 ** hops > origin.radius ** 2 ||
          Math.hypot(
            target.x + tracked.vx * lead - origin.x,
            target.y + tracked.vy * lead - origin.y,
          ) >
            reach * origin.radius
        )
          return;
      }
      const visible = (items) => (refreshLane ? [] : rapid ? items.filter(nearby) : items);
      const obstacles = new Map(visible(f.obstacles).map((o) => [o.id, o]));
      const latest = visible(snapshot.obstacles);
      if (
        latest.length !== obstacles.size ||
        latest.some((o) => {
          const old = obstacles.get(o.id);
          return !old || o.x !== old.x || o.y !== old.y || o.radius !== old.radius;
        })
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
      if (result.eject && snapshot.feedBlocked) {
        this.hold = { reason: 'Check W binding', until: Date.now() + 1500 };
        this.status = 'Check W binding';
        return;
      }
      if (!result.eject) {
        const split = splitBinding(result, snapshot);
        if (!split) {
          this.hold = { reason: 'Check Split in Hotkeys', until: Date.now() + 1500 };
          this.status = 'Check Split in Hotkeys';
          return;
        }
        this.binding = split.key;
        result.outcome.waves = split.waves;
        if (result.outcome.run) result.outcome.run.left -= split.waves - 1;
      }
      this.down = result.eject ? 'eject' : 'space';
      try {
        await this.input[this.down](true, this.binding);
        if (epoch !== this.epoch) return;
        const at = Date.now();
        this.pilot.sent(result, at);
        this.hold = null;
        const outcome = result.outcome;
        this.recent.unshift({
          label: result.eject ? 'W' : this.binding + ' ×' + 2 ** outcome.waves,
          play: playLabel(result),
          pass: result.pass,
          eject: result.eject,
          retry: result.retrySpawn,
          owner: outcome.owner,
          receiver: outcome.receiverId,
          before: outcome.received,
          at,
          packet: snapshot.networkAt,
          peerPacket: outcome.peerPacket,
          count: snapshot.count,
          peak: snapshot.count,
        });
        if (this.recent.length > 4) this.recent.pop();
      } finally {
        if (epoch === this.epoch) this.releaseTimer = setTimeout(() => this.release(), 22);
      }
      this.notify(result);
    } finally {
      this.checking = false;
    }
  }
}
export { Driver };
