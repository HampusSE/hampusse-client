import { Session, playable } from './tracking/session.mjs';
import { CellStore } from './tracking/cell-store.mjs';
import { RadarStore } from './tracking/radar-store.mjs';
import { Driver } from './decision/driver.mjs';
import { squad, pairing } from './decision/team.mjs';
import { readMode } from './decision/mode.mjs';
import { setupMate } from './team-setup.mjs';

const games = new Map(),
  pending = new Map(),
  radar = new RadarStore();
const players = () => [...games.values()];
const send = (id, data) =>
  chrome.tabs.sendMessage(id, { type: 'match', ...data }, { frameId: 0 }).catch(() => {});
let primary = null,
  generation = 0;
function room(f, id) {
  if (!f.server || !f.endpoint) return '';
  const endpoint = new URL(f.endpoint);
  if (endpoint.protocol !== 'wss:' || !endpoint.hostname.endsWith('.gota.io')) return '';
  const privateRoom = /duel|match|scrim/i.test(f.server + ' ' + f.mode);
  return JSON.stringify([
    endpoint.origin,
    endpoint.pathname,
    f.server,
    privateRoom ? f.party || id : '',
  ]);
}

function setAuto(game, on) {
  game.auto = on && game.role !== 'scout';
  game.driver.pause(true);
  game.publish();
}
export function stopAll() {
  generation++;
  pending.clear();
  for (const game of games.values()) {
    if (game.setup) {
      game.setup.cancelled = true;
      game.setup.label = '';
    }
    setAuto(game, false);
  }
}
export function status(id) {
  const game = games.get(id);
  return {
    scout: game?.role === 'scout',
    linked: !!game,
    auto: !!game?.auto,
    tracked: game?.tracker.store.read().cells.length || 0,
  };
}
export function unlink(id, reason = '') {
  const game = games.get(id);
  pending.delete(id);
  if (!game) return;
  games.delete(id);
  clearInterval(game.timer);
  game.ready = false;
  game.driver.pause(true);
  game.session.close().catch(() => {});
  radar.remove(id);
  send(id, { linked: false, reason, radar: { cells: [], sources: 0 } });
  if (primary === game) {
    primary = null;
    for (const buddy of players()) unlink(buddy.id, 'P1 disconnected');
    pending.clear();
  } else for (const other of games.values()) other.driver.pause(true);
}
export function disconnect() {
  generation++;
  for (const g of players()) unlink(g.id);
  pending.clear();
}
function create(id, setup) {
  const session = new Session(id);
  const store = new CellStore();
  const tracker = {
    store,
    allies: [],
    radarSnapshot: null,
    sameLobby: (f) =>
      room(f, id) === tracker.radarSnapshot?.lobby &&
      (f.party || null) === tracker.radarSnapshot.partyHash,
  };
  const game = {
    id,
    session,
    setup,
    tracker,
    role: setup?.role || 'player',
    ready: false,
    index: [0, 1, 2, 3].find((i) => !players().some((g) => g.index === i)),
    auto: false,
    rings: true,
    editing: false,
    isDestroyed: () => games.get(id) !== game,
    label: 'Looking for game',
    nextScan: 0,
    sent: 0,
  };
  const allowed = () => {
    const f = tracker.radarSnapshot;
    return (
      game.ready &&
      game.auto &&
      !game.editing &&
      !game.isDestroyed() &&
      f &&
      !f.menu &&
      !f.hidden &&
      !f.editing &&
      (!game.setup || (primary && pairing(game, primary)))
    );
  };
  game.driver = new Driver(
    session,
    tracker,
    allowed,
    () => {},
    (owner, f) => {
      const group = squad(game, players());
      return (
        !group.uncertain &&
        !group.allies.includes(owner) &&
        (!f.uncertain || group.team?.partyConfirmed) &&
        group.allies.length === tracker.allies.length &&
        group.allies.every((n) => tracker.allies.includes(n))
      );
    },
  );
  game.publish = () => {
    game.sent = Date.now();
    const f = tracker.radarSnapshot;
    const good = f && store.read().ownershipVerified;
    const mode = good ? readMode(f).name : '';
    const label =
      Date.now() - game.noticeAt < 2800
        ? game.notice
        : good
          ? game.auto
            ? game.driver.status
            : mode + ' · ' + f.cells.length + ' cells'
          : game.label;
    send(id, {
      linked: true,
      auto: game.auto,
      rings: game.rings,
      role: game.role,
      leader: primary === game,
      label,
      team: game.setup?.label || '',
      radar: radar.read(id),
    });
  };
  return game;
}

async function observe(game) {
  const { session, tracker, id, driver } = game;
  if (!session.handle) {
    if (Date.now() < game.nextScan) return;
    game.nextScan = Date.now() + 3500;
    if (!(await session.discover())) {
      game.label = 'Waiting for supported renderer';
      return;
    }
    game.label = 'Reading cells';
  }
  const f = await session.read({
    rings: game.rings,
    targetId: tracker.targetId,
    allies: tracker.allies,
  });
  if (game.isDestroyed()) return;
  if (!f || f.error) {
    game.label = 'Waiting for game scene';
    tracker.store.clear();
    tracker.radarSnapshot = null;
    radar.remove(id);
    driver.pause(true);
    await session.reset();
    return;
  }
  // The menu can connect to chat before a player picks a server.
  if (!f.hasMemory && !f.menu && Date.now() > (game.retryFeed || game.nextScan)) {
    game.retryFeed = Date.now() + 12000;
    await session.reset();
    game.nextScan = 0;
    game.label = 'Checking game connection';
    return;
  }
  f.lobby = room(f, id);
  f.partyHash = f.party || null;
  if (
    tracker.radarSnapshot &&
    (f.lobby !== tracker.radarSnapshot.lobby || f.selfOwnerId !== tracker.radarSnapshot.selfOwnerId)
  ) {
    driver.pause(true);
    tracker.store.clear();
    radar.remove(id);
  }
  if (!f.lobby || !tracker.store.update(f)) {
    if (f.observedAt && f.cells.length && !f.lobby) game.label = 'Rings only · checking server';
    driver.pause();
    tracker.radarSnapshot = null;
    radar.remove(id);
    if (f.lobby || !f.cells.length) game.label = 'Waiting for fresh cells';
    return;
  }
  tracker.radarSnapshot = f;
  game.editing = f.editing;
  if (game.setup?.role === 'scout') tracker.radarSnapshot.alive = false;
  if (f.hidden && (!f.networkAt || Date.now() - f.networkAt > 300)) radar.remove(id);
  else radar.update(id, f);
  const group = squad(game, players());
  tracker.team = group.team;
  tracker.allies = group.allies;
  tracker.allyUncertain = group.uncertain;
  game.label = f.menu
    ? 'Join a match'
    : f.hidden
      ? 'Tab paused'
      : !f.hasMemory
        ? 'Rings only · unknown game version'
        : f.cells.length + ' cells · checking owner';
  if (game.auto) await driver.tick();
}

async function poll(game) {
  if (!game.ready || game.busy || game.isDestroyed()) return;
  game.busy = true;
  try {
    if (game.setup && !game.setup.cancelled && primary && Date.now() - game.setup.at >= 350) {
      await setupMate(primary, game);
    }
    if (!game.isDestroyed()) await observe(game);
  } catch (e) {
    if (game.isDestroyed()) return;
    game.driver.pause(true);
    game.tracker.store.clear();
    game.tracker.radarSnapshot = null;
    radar.remove(game.id);
    game.label =
      e.message === 'Waiting for game connection' ? e.message : 'Waiting for compatible scene';
    game.nextScan = Date.now() + 3500;
    await game.session.reset();
  } finally {
    game.busy = false;
    if (!game.isDestroyed() && Date.now() - game.sent > 120) game.publish();
  }
}
async function link(id, setup = null) {
  if (games.has(id) || games.size >= 4 || (setup && !primary)) return;
  const game = create(id, setup);
  games.set(id, game);
  primary ??= game;
  try {
    await game.session.attach();
    if (game.isDestroyed()) return;
    game.ready = true;
    game.timer = setInterval(() => poll(game), 33);
    setAuto(game, !!setup?.auto && !setup.cancelled);
    await poll(game);
  } catch (e) {
    if (!game.isDestroyed()) unlink(id, 'Cannot attach · close DevTools and retry');
  }
}

let opening = false;
async function add(game, role) {
  const token = generation;
  if (
    game.isDestroyed() ||
    game !== primary ||
    opening ||
    games.size + pending.size >= 4 ||
    !['mate', 'scout'].includes(role)
  )
    return;
  opening = true;
  try {
    // Give a second renderer its own visible window. Hidden tabs can suspend animation frames.
    const win = await chrome.windows.create({
      url: 'about:blank',
      type: 'popup',
      width: 840,
      height: 640,
      focused: false,
    });
    const id = win.tabs?.[0]?.id;
    if (!id || game.isDestroyed() || generation !== token) return;
    pending.set(id, {
      role: role === 'mate' ? 'player' : 'scout',
      auto: role === 'mate',
      at: 0,
      spawn: true,
      label: 'Joining P1',
    });
    await chrome.tabs.update(id, { url: 'https://play.gota.io/' });
    setTimeout(() => pending.delete(id), 120000);
  } catch {
    game.label = 'Could not open game window';
  } finally {
    opening = false;
  }
}

export async function control(id, action) {
  const game = games.get(id);
  if (action === 'stopAll') return stopAll();
  if (action === 'link' && !game) return link(id);
  if (action === 'mounted' && pending.has(id)) {
    const setup = pending.get(id);
    pending.delete(id);
    return link(id, setup);
  }
  if (!game) return;
  if (action === 'unlink') unlink(id);
  if (action === 'toggle') setAuto(game, !game.auto);
  if (action === 'rings') {
    game.rings = !game.rings;
    game.publish();
  }
  if (action === 'mate' || action === 'scout') {
    const open = (await chrome.tabs.query({ url: 'https://play.gota.io/*' })).filter(
      (t) => !t.incognito,
    );
    if (open.length >= 4) {
      game.notice = 'Four games open · close one first';
      game.noticeAt = Date.now();
      game.publish();
      return;
    }
    await add(game, action);
  }
  if (action === 'manual' && game.setup) {
    game.setup.manualName = true;
    game.setup.cancelled = true;
    game.setup.label = 'Manual setup';
    setAuto(game, false);
  }
}

chrome.tabs.onRemoved.addListener((id) => unlink(id));
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (games.has(id) && (change.status === 'loading' || !playable(tab))) unlink(id, 'Page changed');
});
chrome.debugger.onDetach.addListener(({ tabId }) => unlink(tabId, 'Tracking stopped'));
