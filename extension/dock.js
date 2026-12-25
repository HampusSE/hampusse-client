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

    :host{--lime:#def78b;--muted:#afb4c1;--glass:linear-gradient(150deg,#25262cef,#101115f5);--edge:1px solid #ffffff20}
    .rail,.details{font:550 12px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;
      font-variant-numeric:tabular-nums;color:#f4f5f8;padding:6px;border:var(--edge);background:var(--glass);
      border-radius:20px;box-shadow:0 6px 24px #0004,0 1px 3px #0004,inset 0 1px #ffffff08;
      backdrop-filter:blur(20px) saturate(135%);animation:enter 180ms ease-out}
    .row,nav,.tools{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:2px}
    .row{gap:7px}
    nav{padding:2px;background:#0004;border-radius:13px;border:1px solid #ffffff09}
    button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;
      padding:0 10px;color:#e3e5ea;background:transparent;border:0;border-radius:12px;font:inherit;
      cursor:pointer;white-space:nowrap;transition:background .16s,color .16s,transform .12s}
    button:hover{background:#ffffff17;color:#fff}
    button:active{transform:scale(.955)}
    button:focus-visible{outline:2px solid var(--lime);outline-offset:1px}
    button:disabled{opacity:.6;cursor:progress;transform:none}
    button[aria-current=true]{background:#ffffff1a;box-shadow:0 1px 3px #0003,inset 0 1px #ffffff12;color:white}
    nav button{gap:6px;color:#c0c4ce;min-height:30px;border-radius:10px;animation:enter 140ms ease-out}
    nav button b{font-weight:500;opacity:.8}
    nav button:before{content:'';border-radius:50%;width:6px;height:6px;background:#767985}
    nav button[data-state=live]:before{background:#8adabc}
    nav button[data-state=auto]:before{background:var(--lime);box-shadow:0 0 0 3px #def78b14}
    nav button[data-state=scout]:before{background:#88c6f7}
    nav button[data-state=opening]:before{animation:pulse .7s ease-in-out infinite alternate}
    svg{width:16px;height:16px;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;fill:none}
    [data-id=toggle]{min-width:90px;background:#ffffff12;font-weight:650}
    [data-id=link],[data-id=toggle][aria-pressed=true]{background:var(--lime);color:#182008;box-shadow:inset 0 1px #ffffff80}
    [data-id=toggle]:before{content:'';width:12px;height:12px;border:1.5px solid currentColor;border-radius:50%}
    [data-id=toggle][aria-pressed=true]:before{background:currentColor;box-shadow:inset 0 0 0 2px var(--lime)}
    [data-id=style]{color:var(--muted)}
    [data-id=style][aria-pressed=true]{color:#a8d7ff;background:#67b9ff14}
    [data-id=style]:after{content:'⇄';opacity:.75}
    [data-id=rings],.inspect,.fold{width:31px;padding:0;color:var(--muted)}
    [data-id=rings][aria-pressed=true]{color:var(--lime)}
    [data-id=unlink]{color:var(--muted);font-weight:500}
    .inspect[aria-expanded=true]{background:#ffffff18;color:white}
    .fold[aria-expanded=false] svg{transform:rotate(180deg)}
    .rail.compact [data-id]:not([data-id=toggle],[data-id=link]),.rail.compact nav b,.rail.compact .inspect{display:none}
    .rail.compact output:not(.alert){display:none}
    .rail.compact{border-radius:17px}
    output{display:flex;align-items:center;justify-content:center;color:#d9dce4;padding:5px 8px 2px;gap:8px;
      font-size:11.5px;font-weight:500;line-height:16px;width:0;min-width:100%;white-space:nowrap}
    output span{min-width:0;overflow:hidden;text-overflow:ellipsis}
    output .team{color:#a9d8ff}
    output .team:not(:empty){border-left:1px solid #ffffff30;padding-left:9px}
    output:has(span:empty+span:empty), output span:empty{display:none}
    output.alert{color:#ffcb8c;white-space:normal}
    .details{position:absolute;top:calc(100% + 7px);left:50%;translate:-50% 0;width:min(344px,94vw);
      text-align:left;padding:14px 16px;max-height:60vh;overflow:auto;background:linear-gradient(150deg,#23252bfc,#151619fc)}
    .details header,.keys,.events div,.keys span,footer{display:flex;align-items:center;justify-content:space-between;gap:6px}
    .details header{font-size:13px;font-weight:650}
    .plan{color:var(--lime);font-weight:500;font-size:12px}
    .keys{justify-content:flex-start;gap:12px;padding:12px 0;color:#d5d8e0;flex-wrap:wrap}
    kbd{font-weight:600;font-family:inherit;font-size:11px;color:#f4f5f7;background:#ffffff12;padding:2px 6px;border:var(--edge);border-radius:6px}
    .events{color:var(--muted);border-top:var(--edge);padding-top:5px;font-size:12px}
    .events div{padding:5px 0;justify-content:flex-start}
    .events b{min-width:66px;color:white;font-weight:600}
    .events em{margin-left:auto;font-style:normal;color:#a8d7ff}
    footer{margin-top:7px;border-top:var(--edge);padding-top:11px;font-size:11px;color:#c9ccd4}
    @keyframes enter{from{transform:translateY(-4px);opacity:0}}
    @keyframes pulse{to{background:var(--lime)}}
    @media(max-width:940px){nav button b{display:none}nav button{padding:0 8px}.tools button{padding-inline:7px}.row{gap:4px}}
    @media(max-width:660px){nav button{padding:0 5px}.tools button{padding-inline:6px}button{gap:4px} .rail{font-size:11.5px}}
    @media(max-width:599px){
      .tools{display:contents}
      .row{gap:4px}
      .tools button:not([data-id=toggle],[data-id=link]){order:2;min-height:28px}
      .row:has([data-id=toggle]:not([hidden])) .fold{margin-left:3px}
      nav{max-width:100%}
      .rail:not(.compact) .row:has([data-id=tile]:not([hidden])):after{content:'';flex-basis:100%;height:0;order:1}
      output{flex-wrap:wrap;gap:4px}
      output .team:not(:empty){border:0;padding:0 3px}
    }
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
      </div>
      <button class="inspect" hidden aria-controls="activity" aria-expanded="false" aria-label="Recent plays" title="Recent plays and split keys"><svg viewBox="0 0 20 20"><path d="M1 10h4l3-7 4 14 3-7h4"/></svg></button>
      <button class="fold" hidden aria-expanded="true" aria-label="Collapse controls" title="Collapse controls"><svg viewBox="0 0 20 20"><path d="m5 12 5-5 5 5"/></svg></button>
      </div>
      <output aria-live="off"><span></span><span class="team"></span></output>
    </div>
    <section class="details" id="activity" aria-label="Recent plays" hidden>
      <header><span></span><span class="plan"></span></header>
      <div class="keys"></div>
      <div class="events"></div>
      <footer><span><kbd>F2</kbd> Toggle Auto</span><span><kbd>F8</kbd> Stop all players</span></footer>
    </section>`;
  const nav = root.querySelector('nav'),
    output = root.querySelector('output');
  const buttons = Object.fromEntries(
    [...root.querySelectorAll('.tools button')].map((btn) => [btn.dataset.id, btn]),
  );
  const rail = root.querySelector('.rail'),
    inspect = root.querySelector('.inspect'),
    fold = root.querySelector('.fold');
  const panel = root.querySelector('.details');
  const keyList = panel.querySelector('.keys'),
    events = panel.querySelector('.events');
  let detail,
    lastRows = '',
    lastKeys = '';
  function review() {
    if (panel.hidden || !detail) return;
    text(
      panel.querySelector('header span'),
      'P' + detail.index + ' · ' + (detail.mode || 'Linking'),
    );
    text(panel.querySelector('.plan'), detail.plan);
    const bindings = Object.entries(detail.keys || {}).filter(([, key]) => key);
    const keySig = JSON.stringify(bindings);
    if (keySig !== lastKeys) {
      lastKeys = keySig;
      keyList.replaceChildren();
      for (const [waves, key] of bindings) {
        const span = document.createElement('span');
        const k = document.createElement('kbd');
        k.textContent = key;
        span.append(k, '×' + 2 ** waves);
        keyList.append(span);
      }
      if (!bindings.length) text(keyList, 'Waiting for game hotkeys');
    }
    const rows = JSON.stringify(detail.recent);
    if (lastRows === rows) return;
    lastRows = rows;
    events.replaceChildren();
    for (const entry of detail.recent) {
      const row = document.createElement('div');
      row.innerHTML = '<b></b><span></span><em></em>';
      text(row.children[0], entry.key);
      text(row.children[1], entry.play);
      text(row.children[2], entry.result);
      events.append(row);
    }
    if (!detail.recent.length) text(events, 'Auto inputs appear here during play.');
  }
  function showDetail(open) {
    inspect.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    review();
  }
  inspect.onclick = (e) => {
    if (e.isTrusted) showDetail(panel.hidden);
  };
  fold.onclick = (e) => {
    if (!e.isTrusted) return;
    showDetail(false);
    const compact = rail.classList.toggle('compact');
    fold.setAttribute('aria-expanded', String(!compact));
    fold.title = compact ? 'Expand controls' : 'Collapse controls';
    fold.setAttribute('aria-label', fold.title);
  };
  const dismiss = new AbortController();
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!panel.hidden && !e.composedPath().includes(host)) showDetail(false);
    },
    { capture: true, signal: dismiss.signal },
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !panel.hidden) showDetail(false);
    },
    { capture: true, signal: dismiss.signal },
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
    text(output.firstChild, [data.reason, data.label].filter(Boolean).join(' · '));
    text(output.lastChild, data.team || '');
    output.title = label;
    output.classList.toggle('alert', !!data.warning);
    detail = data.details;
    inspect.hidden = !linked || !detail || role === 'scout';
    if (inspect.hidden) showDetail(false);
    else review();
    if (!linked || data.retry) {
      rail.classList.remove('compact');
      fold.setAttribute('aria-expanded', 'true');
      fold.title = 'Collapse controls';
      fold.setAttribute('aria-label', fold.title);
    }
    fold.hidden = !linked || !!data.retry;
    const next = [
      linked,
      role,
      leader,
      auto,
      rings,
      pending,
      data.teammate,
      data.disconnected,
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
    text(buttons.style, data.teammate ? 'Teammate · feed P1' : 'Regular');
    buttons.style.setAttribute('aria-pressed', String(!!data.teammate));
    buttons.style.title = data.teammate
      ? 'Feed P1 and receive returns · click for regular Auto'
      : 'Regular Auto · click to support P1';
    buttons.toggle.hidden = !linked || role === 'scout';
    buttons.toggle.disabled = !!data.disconnected;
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
  return {
    host,
    match,
    tabs,
    remove() {
      dismiss.abort();
      host.remove();
    },
  };
}
