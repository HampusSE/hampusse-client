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
async function render() {
  const settings = await storage.get({
    theme: true,
    hud: true,
    ads: false,
    layout: preset('Minimal'),
  });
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
storage.onChanged.addListener(render);
render();
message('status').then((data) => status(data.connected));
