const $ = (s) => document.querySelector(s);
const storage = chrome.storage.local;
const message = (type) => chrome.runtime.sendMessage({ type });
$('#build').textContent = 'v' + chrome.runtime.getManifest().version;
let online = false;
function status(connected) {
  online = connected;
  $('#connect').textContent = online ? 'Disconnect' : 'Connect';
  $('#connect').classList.toggle('online', online);
  $('#state').textContent = online ? 'Connected' : 'Optional';
  $('#state').classList.toggle('live', online);
  $('#download').hidden = online;
  $('#steps').textContent = online
    ? 'Choose Link game in Gota.io for rings, shared radar and Auto. Linking attaches the browser debugger.'
    : 'Connect first, then choose Link game in Gota.io. Rings, shared radar and Auto use the browser debugger.';
}
function showMemory(memory) {
  const counts = new Map();
  let total = 0;
  if (memory?.version === 1 && Array.isArray(memory.rows)) {
    for (const row of memory.rows) {
      if (typeof row?.key !== 'string' || !Number.isSafeInteger(row.count) || row.count < 1)
        continue;
      const mode = row.key.split('/')[0];
      if (!['Beta2', 'Duel', 'FFA', 'High cap'].includes(mode)) continue;
      counts.set(mode, (counts.get(mode) || 0) + row.count);
      total += row.count;
    }
  }
  $('#samples').textContent = total
    ? total.toLocaleString() + (total === 1 ? ' split' : ' splits')
    : 'No splits yet';
  $('#mode-counts').textContent = [...counts]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mode, count]) => mode + ' ' + count.toLocaleString())
    .join(' · ');
  $('#reset-learning').hidden = !total;
}
let confirmUntil = 0;
const reset = $('#reset-learning');
function cancelReset() {
  confirmUntil = 0;
  reset.textContent = 'Reset memory';
}
$('#memory').ontoggle = () => {
  if (!$('#memory').open) cancelReset();
};
reset.onclick = async () => {
  if (Date.now() >= confirmUntil) {
    confirmUntil = Date.now() + 4000;
    reset.textContent = 'Confirm reset';
    setTimeout(() => {
      if (Date.now() >= confirmUntil) cancelReset();
    }, 4050);
    return;
  }
  cancelReset();
  reset.disabled = true;
  try {
    const result = await message('resetLearning');
    if (!result?.ok) throw Error();
    $('#memory-status').textContent = 'Memory reset.';
  } catch {
    $('#memory-status').textContent = 'Could not save reset.';
  } finally {
    reset.disabled = false;
  }
};
async function render() {
  const settings = await storage.get({
    theme: true,
    hud: true,
    ads: false,
    layout: preset('Minimal'),
    splitMemory: null,
  });
  showMemory(settings.splitMemory);
  for (const name of ['hud', 'theme', 'ads']) $('#' + name).checked = settings[name];
  $('#layouts').hidden = !settings.hud;
  for (const button of document.querySelectorAll('[data-preset]')) {
    button.setAttribute(
      'aria-pressed',
      String(
        Object.keys(PRESETS.Minimal).every((name) => {
          const expected = PRESETS[button.dataset.preset][name];
          return Object.keys(expected).every(
            (k) => settings.layout.widgets?.[name]?.[k] === expected[k],
          );
        }),
      ),
    );
  }
}
for (const input of document.querySelectorAll('input'))
  input.onchange = async () => {
    try {
      if (input.id === 'ads') {
        await chrome.declarativeNetRequest.updateEnabledRulesets(
          input.checked ? { enableRulesetIds: ['game_ads'] } : { disableRulesetIds: ['game_ads'] },
        );
        $('#note').textContent = 'Reload the game between matches to refresh ads.';
      }
      await storage.set({ [input.id]: input.checked });
    } catch {
      await render();
      $('#note').textContent = 'Could not save this setting.';
    }
  };
for (const button of document.querySelectorAll('[data-preset]'))
  button.onclick = () => storage.set({ layout: preset(button.dataset.preset) });
$('#connect').onclick = async () => {
  const error = $('#error');
  error.hidden = true;
  $('#connect').disabled = true;
  try {
    if (!online && !(await chrome.permissions.request({ permissions: ['nativeMessaging'] }))) {
      error.textContent = 'Allow the Windows connection to use the companion.';
      error.hidden = false;
      return;
    }
    const action = online ? 'stop' : 'connect';
    const result = await message(action);
    status(result.connected);
    if (action === 'connect' && !result.connected) throw Error();
  } catch {
    status(false);
    error.textContent =
      'Your browser could not reach the companion. Check that the matching Windows build is installed and try Connect again.';
    error.hidden = false;
  } finally {
    $('#connect').disabled = false;
  }
};
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'state') status(msg.connected);
});
storage.onChanged.addListener((changes) => {
  if (changes.splitMemory) {
    $('#memory-status').textContent = '';
    showMemory(changes.splitMemory.newValue);
  }
  if (['layout', 'theme', 'hud', 'ads'].some((k) => changes[k])) render();
});
render();
message('status').then((data) => status(data.connected));
