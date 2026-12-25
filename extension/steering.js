// Capture movement before the game installs its input handlers. The OS cursor stays free.
const steering = (() => {
  let until = 0;
  let aim = null;
  let enabled = false;

  function set(active) {
    enabled = active;
    until = active ? performance.now() + 700 : 0;
    if (!active) aim = null;
  }

  function intercept(event) {
    if (!enabled || performance.now() > until || event.pointerType === 'touch') return;
    if (aim && event.clientX === aim.x && event.clientY === aim.y && performance.now() < aim.until)
      return;
    const target = event.target;
    if (target.closest?.('#main, .popup-panel, input, textarea, select, [contenteditable=true]'))
      return;
    if (document.getElementById('hampusse-hud')?.classList.contains('editing')) return;
    event.stopImmediatePropagation();
  }
  for (const name of ['pointermove', 'mousemove', 'pointerrawupdate'])
    window.addEventListener(name, intercept, { capture: true, passive: true });
  window.addEventListener('pagehide', () => set(false));

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message.type !== 'aim') return;
    const { x, y } = message;
    if (
      !enabled ||
      performance.now() > until ||
      document.getElementById('hampusse-hud')?.classList.contains('editing') ||
      document.getElementById('main')?.checkVisibility({ visibilityProperty: true }) ||
      document.activeElement?.matches('input,textarea,select,[contenteditable=true]')
    ) {
      reply(false);
      return;
    }
    aim = { x, y, until: performance.now() + 80 };
    reply(true);
  });
  return { set };
})();
