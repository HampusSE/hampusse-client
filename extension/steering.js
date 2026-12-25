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
    if (
      aim &&
      event.isTrusted &&
      Math.abs(event.clientX - aim.x) < 1 &&
      Math.abs(event.clientY - aim.y) < 1 &&
      performance.now() < aim.until
    ) {
      if (event.type === 'mousemove') aim.received = Date.now();
      return;
    }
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
    if (sender.id !== chrome.runtime.id) return;
    if (message.type === 'checkAim') {
      reply(!!aim?.received && aim.id === message.id && enabled && performance.now() < until);
      return;
    }
    if (message.type !== 'aim') return;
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
    const previous = aim?.received;
    aim = { x, y, id: message.id, received: 0, until: performance.now() + 125 };
    reply({ previous });
  });
  return { set };
})();
