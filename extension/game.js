// Content scripts run only on play.gota.io. Wait for the game, including late loads.
let mounted = false;
const storage = chrome.storage.local;
const defaults = { theme: true, hud: true, ads: false, layout: preset('Minimal') };
const settings = { ...defaults };
let update;
function render() {
  document.documentElement.classList.toggle('hse-theme', settings.theme);
  document.documentElement.classList.toggle('hse-ads', settings.ads);
  let layout;
  try {
    layout = validateLayout(settings.layout);
  } catch {
    layout = preset('Minimal');
  }
  update?.({ options: { enabled: settings.hud }, layout });
}

function importLayout() {
  return new Promise((resolve, reject) => {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.json,application/json';
    picker.oncancel = () => resolve(null);
    picker.onchange = async () => {
      try {
        const file = picker.files[0];
        if (!file || file.size > 16384 || !/\.json$/i.test(file.name))
          throw Error('Choose a JSON preset under 16 KB');
        resolve(validateLayout(JSON.parse(await file.text())));
      } catch {
        reject(Error('Invalid layout. Choose a HampusSE JSON preset under 16 KB.'));
      }
    };
    picker.click();
  });
}

async function action(name, value) {
  if (name === 'ready') {
    render();
    return true;
  }
  if (name === 'export') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(validateLayout(settings.layout), null, 2)], {
        type: 'application/json',
      }),
    );
    a.download = 'HampusSE-layout.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    return true;
  }
  let layout;
  if (name === 'layout') layout = validateLayout(value);
  else if (name === 'preset') layout = preset(value);
  else if (name === 'import') layout = await importLayout();
  if (!layout) return null;
  await storage.set({ layout });
  return layout;
}

async function mount() {
  if (mounted || !document.querySelector('#canvas,#main-servers,#canvas-container')) return;
  observer.disconnect();
  Object.assign(settings, await storage.get(defaults));
  storage.onChanged.addListener((changes) => {
    if (!Object.keys(defaults).some((key) => changes[key])) return;
    for (const key of Object.keys(defaults))
      if (changes[key]) settings[key] = changes[key].newValue ?? defaults[key];
    render();
  });
  installHud({
    action,
    onState(fn) {
      update = fn;
      return () => {
        update = null;
      };
    },
  });
  mounted = true;
  control('mounted');
}

function readNumber(id) {
  const text =
    document
      .querySelector('#' + id + ' span')
      ?.textContent?.trim()
      .replace(/\s/g, '') || '';
  const match = text.match(/^(\d+(?:[.,]\d+)?)([kmb])?(?:\/\d+|ms|fps)?$/i);
  if (!match) return null;
  const n =
    Number(match[1].replace(',', '.')) * ({ k: 1e3, m: 1e6, b: 1e9 }[match[2]?.toLowerCase()] || 1);
  return Number.isFinite(n) && n >= 0 && n <= 1e12 ? Math.round(n) : null;
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message.type === 'workArea')
    reply({
      left: screen.availLeft,
      top: screen.availTop,
      width: screen.availWidth,
      height: screen.availHeight,
    });
  if (message.type === 'stats') {
    reply(
      mounted
        ? {
            mass: readNumber('pMass'),
            pieces: readNumber('pCells'),
            fps: readNumber('pFps'),
            ping: readNumber('pPing'),
          }
        : null,
    );
  }
  if (message.type === 'match') {
    steering.set(message.linked && message.auto && message.steering);
    update?.({ radar: message.radar });
    showMatch(message);
  }
  if (message.type === 'dock') showDock(message.views, message.self);
});

// The page only sees the drawn labels. Chrome tab IDs stay in the worker.
let dock,
  expiry,
  latest,
  linked = false;
function control(action) {
  if (action === 'stopAll' || action === 'unlink') steering.set(false);
  chrome.runtime.sendMessage({ type: 'control', action }).catch(() => {});
}
function showMatch({ radar, ...data }) {
  linked = !!data.linked;
  const currentChat = linked && document.querySelector('#chat-container,.chat-table');
  if (currentChat !== chatRoot) {
    notices.disconnect();
    chatRoot = currentChat;
    if (chatRoot) notices.observe(chatRoot, { childList: true, subtree: true });
  }
  latest = data;
  dock?.match(data);
}
window.addEventListener(
  'keydown',
  (e) => {
    if (!e.isTrusted || e.repeat || !dock?.host.isConnected || e.altKey || e.ctrlKey || e.metaKey)
      return;
    const target = e.composedPath()[0];
    if (
      e.key === 'F8' ||
      (linked &&
        e.key === 'F2' &&
        !target.matches?.('input,select,textarea') &&
        !target.isContentEditable)
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      control(e.key === 'F8' ? 'stopAll' : 'toggle');
    }
  },
  true,
);
document.addEventListener(
  'input',
  (e) => {
    if (e.isTrusted && e.target.id === 'name-box') control('manual');
  },
  true,
);

function showDock(views, self) {
  clearTimeout(expiry);
  if (!mounted || !views?.length) {
    dock?.remove();
    dock = null;
    latest = null;
    linked = false;
    notices.disconnect();
    chatRoot = null;
    steering.set(false);
    return;
  }
  if (!dock?.host.isConnected) {
    dock = createDock(control, (key) =>
      chrome.runtime.sendMessage({ type: 'focus', key }).catch(() => {}),
    );
    if (latest) dock.match(latest);
  }
  dock.tabs(views, self);
  expiry = setTimeout(() => showDock([], 0), 4000);
}
// Beta2 reports idle warnings in system chat, sometimes after the socket closes.
// Only pass the type of notice to the worker, never chat text.
let chatRoot = null;
const notices = new MutationObserver((changes) => {
  if (!linked) return;
  for (const change of changes) {
    if (!change.addedNodes.length) continue;
    for (const node of change.addedNodes) {
      const row = node.closest?.('tr') || change.target.closest('tr') || node;
      const message = row.textContent?.trim().replace(/\s+/g, ' ');
      if (
        /^\[System\]\s*You will be kicked for being idle in \d+ (?:minute|second)s?\.?$/i.test(
          message,
        )
      )
        control('idleWarning');
      if (
        /^\[System\]\s*You have been disconnected from the server\. Reason: Kicked for being idle too long(?: \(1008\))?$/i.test(
          message,
        )
      )
        control('idleClosed');
    }
  }
});
const observer = new MutationObserver(mount);
observer.observe(document.documentElement, { childList: true, subtree: true });
mount();
