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
  if (message.type === 'dock') showDock(message.views, message.self);
});

// The page only sees the drawn labels. Chrome tab IDs stay in the worker.
let dock, bar, expiry;
function showDock(views, self) {
  clearTimeout(expiry);
  if (!mounted || !views?.length) {
    dock?.remove();
    return;
  }
  if (!dock?.isConnected) {
    dock = document.createElement('div');
    dock.id = 'hse-dock';
    dock.style.cssText =
      'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483644';
    const shadow = dock.attachShadow({ mode: 'closed' });
    bar = document.createElement('nav');
    bar.style.cssText =
      'display:flex;gap:4px;padding:4px;background:#151713f2;border:1px solid #444938;border-radius:12px;box-shadow:0 6px 25px #0004';
    shadow.append(bar);
    document.documentElement.append(dock);
  }
  while (bar.children.length > views.length) bar.lastChild.remove();
  const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  for (const [i, view] of views.entries()) {
    const button = bar.children[i] || document.createElement('button');
    button.style.cssText =
      'cursor:pointer;white-space:nowrap;border:none;border-radius:8px;padding:7px 10px;font:600 12px system-ui;' +
      (i === self ? 'color:#14170e;background:#e2ee78' : 'color:#e6ebdb;background:#292d24');
    button.textContent =
      'P' + (i + 1) + '   ' + (view.mass == null ? '—' : compact.format(view.mass));
    button.title = 'Peak mass ' + (view.peak ?? '—') + ' · ' + (view.ping ?? '—') + ' ms';
    button.onclick = (e) => {
      if (e.isTrusted) chrome.runtime.sendMessage({ type: 'focus', key: view.key });
    };
    if (!button.parentNode) bar.append(button);
  }
  expiry = setTimeout(() => dock.remove(), 4000);
}

const observer = new MutationObserver(mount);
observer.observe(document.documentElement, { childList: true, subtree: true });
mount();
