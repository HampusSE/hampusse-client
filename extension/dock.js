function createDock(onAction, focus) {
  const host = document.createElement('div');
  host.id = 'hse-dock';
  host.style.cssText =
    'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483644;width:max-content;max-width:calc(100vw - 20px)';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
    *{box-sizing:border-box}
    [hidden]{display:none!important}
    .rail{font:600 12px/1.3 "Segoe UI",system-ui,sans-serif;font-variant-numeric:tabular-nums;
      color:#e7eae3;padding:5px;border:1px solid #ffffff24;background:#141612f7;
      border-radius:16px;box-shadow:0 4px 14px #0003,0 1px 3px #0003;animation:enter 180ms ease-out}
    .row,nav,.tools{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:3px}
    .row{gap:7px}
    button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;
      padding:0 10px;color:#dfe3d8;background:transparent;border:0;border-radius:10px;font:inherit;
      cursor:pointer;white-space:nowrap;transition:background .15s,color .15s,transform .12s}
    button:hover{background:#ffffff14;color:#fff}
    button:active{transform:scale(.94)}
    button:focus-visible{outline:2px solid #e2ee78;outline-offset:1px}
    button:disabled{opacity:.6;cursor:progress;transform:none}
    button[aria-current=true]{background:#34392d;color:#eef6b3}
    nav button{gap:5px;color:#b8c0b1;min-width:66px;animation:enter 140ms ease-out}
    nav button b{font-weight:500;opacity:.8}
    nav button:before{content:'';border-radius:50%;width:6px;height:6px;background:#72776a}
    nav button[data-state=live]:before{background:#86dcb0}
    nav button[data-state=auto]:before{background:#e2ee78;box-shadow:0 0 0 3px #e2ee7814}
    nav button[data-state=scout]:before{background:#88c6f7}
    nav button[data-state=opening]:before{animation:pulse .7s ease-in-out infinite alternate}
    svg{width:16px;height:16px;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;fill:none}
    [data-id=toggle]{min-width:86px;background:#2c3028}
    [data-id=link],[data-id=toggle][aria-pressed=true]{background:#e2ee78;color:#1b2010}
    [data-id=toggle]:before{content:'';width:5px;height:5px;border-radius:50%;background:currentColor;opacity:.7}
    [data-id=style]{color:#b4bba9;gap:6px}
    [data-id=style][aria-pressed=true]{color:#e2ee78;background:#252a21}
    [data-id=style]:after{content:'⇄';opacity:.75}
    [data-id=rings]{width:32px;padding:0;color:#8f9788}
    [data-id=rings][aria-pressed=true]{color:#e2ee78}
    [data-id=unlink]{color:#b4bba9;font-weight:500}
    output{display:block;color:#b6bfad;text-align:center;padding:4px 6px 2px;font:500 11px/15px "Segoe UI",system-ui;max-width:min(90vw,540px);margin:auto;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}
    output:empty{display:none}
    @keyframes enter{from{transform:translateY(-4px);opacity:0}}
    @keyframes pulse{to{background:#e2ee78}}
    @media(max-width:820px){nav button b{display:none}nav button{min-width:44px;padding:0 7px}.tools button{padding:0 7px}}
    @media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
    </style>
    <div class="rail">
      <div class="row"><nav aria-label="Game windows"></nav>
      <div class="tools">
        <button data-id="link" title="Link this game using the browser debugger">Link game</button>
        <button data-id="style" hidden title="Switch between supporting P1 and regular Auto">Teammate</button>
        <button data-id="toggle" hidden title="F2 toggles Auto · F8 stops everyone">Auto off</button>
        <button data-id="rings" hidden title="Toggle cell rings" aria-label="Cell rings">
          <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.5"/><circle cx="10" cy="10" r="3"/></svg></button>
        <button data-id="mate" hidden title="Match my server and start with my current Auto setting"><svg viewBox="0 0 20 20"><circle cx="7" cy="6" r="3"/><path d="M1.5 16v-1a5.5 4 0 0 1 11 0v1M16 5v6m-3-3h6"/></svg>Teammate</button>
        <button data-id="scout" hidden title="Spectate this server in another window"><svg viewBox="0 0 20 20"><path d="M1 10Q10-3 19 10Q10 23 1 10Z"/><circle cx="10" cy="10" r="2.7"/></svg>Scout</button>
        <button data-id="tile" hidden title="Keep both games visible side by side">Tile</button>
        <button data-id="retry" hidden title="Match the main player’s server and try the party again">Join P1</button>
        <button data-id="unlink" hidden>HUD only</button>
      </div></div>
      <output></output>
    </div>`;
  const nav = root.querySelector('nav'),
    output = root.querySelector('output');
  const buttons = Object.fromEntries(
    [...root.querySelectorAll('.tools button')].map((btn) => [btn.dataset.id, btn]),
  );
  // A split sends Space. A focused button would also click on keyup, even
  // if F8 had already stopped both players in the meantime.
  root.addEventListener(
    'click',
    (event) => {
      if (event.isTrusted) event.target.closest('button')?.blur();
    },
    true,
  );
  root.addEventListener('keydown', (event) => {
    if (event.code === 'Space' && buttons.toggle.getAttribute('aria-pressed') === 'true')
      event.preventDefault();
  });
  const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  let waiting = '',
    timer,
    signature = '';
  function text(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }
  for (const [action, button] of Object.entries(buttons)) {
    button.onclick = (event) => {
      if (!event.isTrusted || button.disabled) return;
      if (action === 'link' || action === 'mate' || action === 'scout') {
        if (waiting) buttons[waiting].disabled = false;
        waiting = action;
        button.disabled = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          waiting = '';
          signature = '';
          button.disabled = false;
        }, 1200);
      }
      onAction(action);
    };
  }
  function match(data) {
    const { linked, role, leader, auto, rings, pending } = data;
    const label = [data.reason, data.label, data.team].filter(Boolean).join(' · ');
    text(output, label);
    const next = [
      linked,
      role,
      leader,
      auto,
      rings,
      pending,
      data.teammate,
      data.retry,
      data.tile,
      data.tiled,
      waiting,
    ].join(',');
    if (next === signature) return;
    signature = next;
    buttons.link.hidden = !!linked;
    buttons.tile.hidden = !data.tile;
    text(buttons.tile, data.tiled ? 'Restore' : 'Tile');
    buttons.retry.hidden = !data.retry;
    buttons.style.hidden = !linked || leader || role === 'scout';
    text(buttons.style, data.teammate ? 'Teammate' : 'Regular');
    buttons.style.setAttribute('aria-pressed', String(!!data.teammate));
    buttons.style.title = data.teammate
      ? 'Feed P1 and receive returns · click for regular Auto'
      : 'Regular Auto · click to support P1';
    buttons.toggle.hidden = !linked || role === 'scout';
    buttons.rings.hidden = buttons.unlink.hidden = !linked;
    buttons.scout.hidden = buttons.mate.hidden = !linked || !leader;
    buttons.unlink.title = leader
      ? 'Stop all tracking and detach the debugger from all games'
      : 'Detach tracking from this window';
    text(buttons.unlink, leader ? 'HUD only' : 'Unlink');
    text(buttons.toggle, auto ? 'Auto on' : 'Auto off');
    buttons.toggle.setAttribute('aria-pressed', String(!!auto));
    buttons.rings.setAttribute('aria-pressed', String(!!rings));
    buttons.link.disabled = !!linked;
    for (const action of ['mate', 'scout'])
      buttons[action].disabled = !!pending || action === waiting;
  }
  function tabs(views, self) {
    while (nav.children.length > views.length) nav.lastChild.remove();
    for (const [i, v] of views.entries()) {
      let btn = nav.children[i];
      if (!btn) {
        btn = document.createElement('button');
        btn.innerHTML = '<span></span><b></b>';
        btn.onclick = (e) => {
          if (e.isTrusted) focus(Number(btn.dataset.key));
        };
        nav.append(btn);
      }
      btn.dataset.key = v.key;
      btn.dataset.state = v.opening
        ? 'opening'
        : v.scout
          ? 'scout'
          : v.auto
            ? 'auto'
            : v.linked
              ? 'live'
              : 'manual';
      btn.setAttribute('aria-current', String(i === self));
      text(btn.firstChild, 'P' + (i + 1));
      text(
        btn.lastChild,
        v.opening ? '…' : v.scout ? 'Scout' : v.mass == null ? '-' : compact.format(v.mass),
      );
      btn.title = v.opening
        ? 'Opening game…'
        : (v.scout ? 'Scout' : v.auto ? 'Auto' : 'Manual') +
          ' · Peak ' +
          (v.peak ?? '-') +
          ' · ' +
          (v.ping ?? '-') +
          ' ms';
    }
  }
  document.documentElement.append(host);
  return { host, match, tabs };
}
