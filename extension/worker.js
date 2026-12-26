import { control, disconnect, resetLearning, status as matchStatus, stopAll } from './match.mjs';
const host = 'se.hampusse.gota';
const gameURL = 'https://play.gota.io/*';
let port,
  timer,
  connected = false,
  views = [],
  serial = 0;
const notify = () => chrome.runtime.sendMessage({ type: 'state', connected }).catch(() => {});
const sendTab = (id, msg) => chrome.tabs.sendMessage(id, msg, { frameId: 0 }).catch(() => null);

function stop() {
  disconnect();
  const previous = port;
  port = null;
  connected = false;
  clearTimeout(timer);
  previous?.disconnect();
  for (const view of views) sendTab(view.id, { type: 'dock', views: [] });
  views = [];
  notify();
}

async function focusView(key) {
  const target = views.find((view) => view.key === key);
  if (!target) return;
  const tab = await chrome.tabs.get(target.id);
  if (!tab.url?.startsWith('https://play.gota.io/') || tab.incognito) return;
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

let sampling,
  again = false;
function refresh(delay = 24) {
  if (!connected) return;
  if (sampling === port) {
    again = true;
    return;
  }
  clearTimeout(timer);
  const active = port;
  timer = setTimeout(async () => {
    sampling = active;
    try {
      await sample(active);
    } catch {
      if (port === active) stop();
    } finally {
      if (sampling === active) sampling = null;
      if (active === port) {
        refresh(again ? 24 : 420);
        again = false;
      }
    }
  }, delay);
}
chrome.tabs.onRemoved.addListener((id) => {
  if (views.some((v) => v.id === id)) refresh();
});
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (change.status && tab.url?.startsWith('https://play.gota.io/')) refresh();
});
async function sample(active) {
  if (active !== port || !connected) return;
  const games = await chrome.tabs.query({ url: gameURL });
  const rank = (id) => {
    const view = matchStatus(id);
    return view.leader ? 0 : view.scout ? 2 : view.linked ? 1 : 3;
  };
  const current = games
    .filter((t) => !t.incognito)
    .sort((a, b) => rank(a.id) - rank(b.id) || a.id - b.id)
    .slice(0, 4);
  if (active !== port) return;
  if (!current.length && views.length) {
    stop();
    return;
  }
  const snapshot = await Promise.all(
    current.map(async (tab) => {
      const previous = views.find((v) => v.id === tab.id);
      const key = previous?.key ?? ++serial;
      const stats = await Promise.race([
        sendTab(tab.id, { type: 'stats' }),
        new Promise((resolve) => setTimeout(() => resolve(undefined), 220)),
      ]);
      return { id: tab.id, key, stats: stats === undefined ? previous?.stats : stats };
    }),
  );
  if (active !== port) return;
  views = snapshot;
  active.postMessage({
    type: 'snapshot',
    views: views.map(({ id, key, stats }) => ({ key, ...stats, ...matchStatus(id) })),
  });
}

function showViews(message) {
  if (!Array.isArray(message.views) || message.views.length !== views.length) return;
  if (views.some((v, i) => v.key !== message.views[i]?.key)) return;
  const rows = message.views.map((row, i) => ({ ...row, ...matchStatus(views[i].id) }));
  for (const [self, v] of views.entries()) {
    sendTab(v.id, { type: 'dock', views: v.stats ? rows : [], self });
  }
}
function connect() {
  if (port) return Promise.resolve(connected);
  return new Promise((resolve) => {
    const active = chrome.runtime.connectNative(host);
    port = active;
    const timeout = setTimeout(() => {
      if (port === active && !connected) stop();
      resolve(false);
    }, 5000);
    active.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      clearTimeout(timeout);
      if (active === port) stop();
      resolve(false);
    });
    active.onMessage.addListener((msg) => {
      if (active !== port) return;
      if (msg.type === 'ready' && !connected && msg.version === 1) {
        clearTimeout(timeout);
        connected = true;
        resolve(true);
        notify();
        refresh(0);
      } else if (connected && msg.type === 'views') showViews(msg);
      else if (connected && msg.type === 'pause') stopAll();
      else if (connected && msg.type === 'toggle') {
        const v = views.find((view) => view.key === msg.key);
        if (v) control(v.id, 'toggle').catch(() => {});
      } else if (connected && msg.type === 'focus') focusView(msg.key).catch(() => {});
    });
  });
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (
    sender.tab?.url?.startsWith('https://play.gota.io/') &&
    sender.frameId === 0 &&
    views.some((view) => view.id === sender.tab.id) &&
    connected &&
    message.type === 'focus'
  ) {
    focusView(message.key).catch(() => {});
    return;
  }
  if (
    connected &&
    message.type === 'control' &&
    sender.tab?.url?.startsWith('https://play.gota.io/') &&
    !sender.tab.incognito &&
    sender.frameId === 0
  ) {
    const id = sender.tab.id;
    if (
      message.action === 'mounted' ||
      message.action === 'stopAll' ||
      views.some((view) => view.id === id)
    )
      control(id, message.action)
        .catch(() => {})
        .finally(() => refresh());
    return;
  }
  if (sender.url !== chrome.runtime.getURL('popup.html')) return;
  if (message.type === 'status') reply({ connected });
  if (message.type === 'resetLearning') {
    resetLearning().then(
      (ok) => reply({ ok }),
      () => reply({ ok: false }),
    );
    return true;
  }
  if (message.type === 'stop') {
    stop();
    reply({ connected: false });
  }
  if (message.type === 'connect') {
    connect()
      .then((ok) => reply({ connected: ok }))
      .catch(() => {
        stop();
        reply({ connected: false });
      });
    return true;
  }
});
chrome.permissions.onRemoved.addListener(({ permissions }) => {
  if (permissions?.includes('nativeMessaging')) stop();
});
chrome.runtime.onInstalled.addListener(async () => {
  const { ads } = await chrome.storage.local.get({ ads: false });
  if (ads)
    await chrome.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: ['game_ads'] });
});
