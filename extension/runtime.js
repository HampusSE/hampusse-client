// Runs in Chrome’s isolated content script, after the game is mounted.
function installHud(bridge) {
  if (window.HampusHud) return;
  const host = document.createElement('div');
  host.id = 'hampusse-hud';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483645';
  document.documentElement.append(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = /* HTML */ `<style>
      :host {
        font:
          13px system-ui,
          sans-serif;
        color: #f6f7fa;
        --accent: #def78b;
      }
      * {
        box-sizing: border-box;
      }
      button,
      select {
        font: inherit;
        color: inherit;
        background: #292b32;
        border: 1px solid #ffffff21;
        border-radius: 7px;
        padding: 6px 9px;
        cursor: pointer;
      }
      button:hover,
      button[aria-pressed='true'] {
        color: #14160d;
        background: var(--accent);
      }
      button:focus-visible,
      select:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
      .toolbar {
        position: absolute;
        left: 50%;
        transform: translateX(-50%);
        bottom: 12px;
        display: flex;
        gap: 6px;
        align-items: center;
        padding: 7px;
        background: #18191ef2;
        border: 1px solid #ffffff22;
        border-radius: 11px;
        pointer-events: auto;
        max-width: calc(100vw - 24px);
        flex-wrap: wrap;
        box-shadow: 0 8px 26px #0005;
      }
      .brand {
        font-weight: 750;
        color: var(--accent);
        padding: 0 6px;
        font-size: 11px;
        letter-spacing: 1px;
      }
      .editor {
        display: none;
        gap: 6px;
        align-items: center;
        flex-wrap: wrap;
      }
      :host(.editing) .editor {
        display: flex;
      }
      .widget {
        position: absolute;
        overflow: hidden;
        background: linear-gradient(140deg, #272930ed, #121318ef);
        border: 1px solid #ffffff20;
        border-radius: 17px;
        box-shadow:
          0 6px 24px #0003,
          inset 0 1px #ffffff08;
        container-type: inline-size;
        pointer-events: none;
        min-width: 150px;
        min-height: 70px;
      }
      .widget header {
        height: 31px;
        padding: 9px 12px;
        font-size: 10px;
        font-weight: 750;
        letter-spacing: 1.6px;
        color: #b8bdcb;
        display: flex;
        justify-content: space-between;
      }
      :host(.editing) .widget {
        pointer-events: auto;
        border: 1px dashed var(--accent);
      }
      :host(.editing) header {
        cursor: grab;
        touch-action: none;
      }
      .resize {
        display: none;
        position: absolute;
        right: 0;
        bottom: 0;
        width: 20px;
        height: 20px;
        cursor: nwse-resize;
        touch-action: none;
      }
      .resize:after {
        content: '';
        position: absolute;
        right: 5px;
        bottom: 5px;
        border-right: 2px solid var(--accent);
        border-bottom: 2px solid var(--accent);
        width: 7px;
        height: 7px;
      }
      :host(.editing) .resize {
        display: block;
      }
      .body {
        height: calc(100% - 31px);
        padding: 0 12px 10px;
      }
      .numbers {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        align-items: center;
        height: 100%;
      }
      .numbers strong {
        display: block;
        font-size: clamp(16px, 2vw, 25px);
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        letter-spacing: -0.7px;
      }
      .numbers small {
        font-size: 10px;
        color: #aeb4c2;
        text-transform: uppercase;
        letter-spacing: 1px;
      }
      canvas {
        display: block;
        width: 100%;
        height: 100%;
      }
      .radar-body {
        padding: 0 8px 8px;
      }
      .status {
        max-width: 270px;
        color: #c3cad7;
        font-size: 11px;
      }
      .hidden {
        display: none !important;
      }
      @media (prefers-reduced-motion: no-preference) {
        button {
          transition:
            background 0.12s,
            color 0.12s;
        }
        .widget {
          animation: appear 0.18s ease-out;
        }
        @keyframes appear {
          from {
            opacity: 0;
            transform: translateY(4px);
          }
          to {
            opacity: 1;
            transform: none;
          }
        }
      }
      .toolbar {
        z-index: 5;
        width: max-content;
        max-height: 90vh;
        overflow: auto;
      }
      .editor {
        justify-content: center;
      }
      #toggles {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
      }
      .numbers strong {
        font-size: clamp(12px, 9.4cqw, 26px);
      }
      .widget header span:last-child {
        letter-spacing: 0.5px;
        color: #def78b;
      }
      .toolbar button:active {
        transform: translateY(1px);
      }
      :host(:not(.editing)) .toolbar {
        opacity: 0.6;
        padding: 2px;
        box-shadow: none;
        background: #17181fe6;
      }
      :host(:not(.editing)) .toolbar:hover {
        opacity: 1;
      }
      :host(:not(.editing)) #edit {
        font-size: 11px;
        background: none;
        border: 0;
        color: #e7e9ef;
      }
      :host(:not(.editing)) .status {
        display: none;
      }
      :host(.lobby:not(.editing)) .widget,
      :host(.lobby:not(.editing)) .toolbar {
        display: none;
      }
      .numbers div:last-child {
        text-align: right;
      }
      .numbers strong {
        white-space: nowrap;
        letter-spacing: -0.45px;
        font-weight: 625;
      }
      .widget header {
        font-weight: 650;
        letter-spacing: 0.8px;
      }
      .widget header:focus-visible {
        outline: 1px solid var(--accent);
        outline-offset: -3px;
        border-radius: 11px;
      }
      :host(:not(.editing)) .grip {
        visibility: hidden;
      }
      [data-widget='mass']::after {
        content: '';
        position: absolute;
        left: 13px;
        right: 13px;
        height: 2px;
        bottom: 6px;
        border-radius: 2px;
        background: linear-gradient(
          to right,
          var(--accent) var(--used, 0%),
          #ffffff1c var(--used, 0%)
        );
      }
      [data-widget='telemetry'] #ping-value[data-lag='high'] {
        color: #ffb488;
      }
      [data-widget='telemetry'] #ping-value[data-lag='good'] {
        color: #a7e8d2;
      }
      .toolbar {
        border-radius: 16px;
        justify-content: center;
      }
      button:disabled {
        opacity: 0.45;
        cursor: default;
      }
      .widget {
        translate: 0 var(--lift, 0px);
      }
      :host(.editing) .widget {
        translate: none;
      }
      @media (prefers-reduced-motion: no-preference) {
        :host(:not(.editing)) .widget {
          transition: translate 0.18s ease-out;
        }
      }
      @media (max-width: 800px) {
        :host(:not(.editing)) [data-widget='radar'] {
          transform: scale(0.75);
          transform-origin: bottom right;
        }
        :host(:not(.editing)) :is([data-widget='mass'], [data-widget='telemetry']) {
          transform: scale(0.8);
          transform-origin: top left;
        }
        :host(:not(.editing)) [data-widget='leaderboard'] {
          transform: scale(0.8);
          transform-origin: top right;
        }
      }
      @media (max-width: 470px) {
        :host(:not(.editing)) .widget {
          transform: scale(0.7);
        }
        :host(:not(.editing)) .widget header {
          font-size: 12px;
        }
        :host(:not(.editing)) .numbers small {
          font-size: 11px;
        }
        :host(:not(.editing)) [data-widget='radar'] {
          transform: scale(0.66);
        }
      }
    </style>
    <div class="toolbar">
      <button id="edit" aria-pressed="false" title="Edit HUD" aria-label="Edit HUD">Layout</button>
      <div class="editor">
        <select id="presets" aria-label="HUD preset">
          <option>Competitive</option>
          <option>Minimal</option>
          <option>Multibox</option></select
        ><button id="apply">Apply</button><button id="undo" disabled>Undo</button
        ><button id="save">Export JSON</button><button id="load">Import JSON</button
        ><span id="toggles"></span>
      </div>
      <span class="status" id="status"></span>
    </div>`;
  // Return keyboard control to the game after closing the HUD editor.
  root.addEventListener('click', (event) => {
    if (event.isTrusted && !host.classList.contains('editing'))
      event.target.closest('button')?.blur();
  });
  const widgets = {};
  let layout = null,
    editing = false,
    drag = null,
    stopped = false;
  for (const [name, title, content] of [
    ['radar', 'MINIMAP', '<canvas></canvas>'],
    ['leaderboard', 'LEADERBOARD', '<canvas></canvas>'],
    [
      'mass',
      'YOUR CELLS',
      '<div class="numbers"><div><strong id="mass-value">-</strong><small>Mass</small></div><div><strong id="pieces-value">-</strong><small>Pieces</small></div></div>',
    ],
    [
      'telemetry',
      'PERFORMANCE',
      '<div class="numbers"><div><strong id="fps-value">-</strong><small>FPS</small></div><div><strong id="ping-value">-</strong><small>Ping</small></div></div>',
    ],
  ]) {
    const el = document.createElement('section');
    el.className = 'widget';
    el.dataset.widget = name;
    el.innerHTML = `<header><span>${title}</span><span>${name === 'radar' ? 'Gota.io' : '⋮⋮'}</span></header><div class="body ${name === 'radar' ? 'radar-body' : ''}">${content}</div><div class="resize" aria-label="Resize ${name}"></div>`;
    root.append(el);
    if (name !== 'radar') el.querySelector('header span:last-child').className = 'grip';
    const handle = el.querySelector('header');
    handle.title = 'Drag to move. Arrow keys move, Shift + arrows resize.';
    handle.addEventListener('keydown', (e) => {
      const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[
        e.key
      ];
      if (!editing || !dir || !e.isTrusted) return;
      e.preventDefault();
      if (!e.repeat) remember();
      const w = layout.widgets[name],
        step = e.altKey ? 1 : 8;
      if (e.shiftKey) {
        w.width = Math.max(150, Math.min(innerWidth - 24, 1000, el.offsetWidth + step * dir[0]));
        w.height = Math.max(
          name === 'radar' ? 155 : 80,
          Math.min(innerHeight - 62, 1000, el.offsetHeight + step * dir[1]),
        );
      } else {
        w.x = Math.max(
          0,
          Math.min(1, w.x + (step * dir[0]) / Math.max(1, innerWidth - el.offsetWidth - 24)),
        );
        w.y = Math.max(
          0,
          Math.min(1, w.y + (step * dir[1]) / Math.max(1, innerHeight - el.offsetHeight - 62)),
        );
      }
      place();
      save();
    });
    widgets[name] = el;
    const toggle = document.createElement('button');
    toggle.textContent = el.querySelector('header span').textContent.toLowerCase();
    toggle.dataset.toggle = name;
    toggle.onclick = () => {
      remember();
      layout.widgets[name].visible = !layout.widgets[name].visible;
      place();
      save();
    };
    root.querySelector('#toggles').append(toggle);
    el.querySelector('header').onpointerdown = (e) => begin(e, name, false);
    el.querySelector('.resize').onpointerdown = (e) => begin(e, name, true);
  }
  const undo = root.querySelector('#undo');
  const past = [];
  function remember() {
    if (!layout) return;
    past.push(structuredClone(layout));
    if (past.length > 16) past.shift();
    undo.disabled = false;
  }
  undo.onclick = () => {
    if (!past.length) return;
    layout = past.pop();
    undo.disabled = !past.length;
    place();
    save();
  };
  function place() {
    if (!layout) return;
    for (const [name, el] of Object.entries(widgets)) {
      const w = layout.widgets[name],
        width = Math.min(w.width, Math.max(150, innerWidth - 24)),
        height = Math.min(
          Math.max(w.height, name === 'radar' ? 155 : 80),
          Math.max(70, innerHeight - 62),
        );
      Object.assign(el.style, {
        width: width + 'px',
        height: height + 'px',
        left: 12 + w.x * Math.max(0, innerWidth - width - 24) + 'px',
        top: 12 + w.y * Math.max(0, innerHeight - height - 62) + 'px',
      });
      el.classList.toggle('hidden', !w.visible);
      root.querySelector(`[data-toggle=${name}]`).setAttribute('aria-pressed', String(w.visible));
    }
  }
  function begin(e, name, resize) {
    if (!editing || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag = {
      moved: false,
      name,
      resize,
      x: e.clientX,
      y: e.clientY,
      rect: widgets[name].getBoundingClientRect(),
    };
  }
  root.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const w = layout.widgets[drag.name],
      dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && (dx || dy)) {
      remember();
      drag.moved = true;
    }
    if (drag.resize) {
      w.width = Math.max(150, Math.min(1000, innerWidth - 24, drag.rect.width + dx));
      w.height = Math.max(70, Math.min(1000, innerHeight - 62, drag.rect.height + dy));
    } else {
      w.x = Math.max(
        0,
        Math.min(1, (drag.rect.left + dx - 12) / Math.max(1, innerWidth - drag.rect.width - 24)),
      );
      w.y = Math.max(
        0,
        Math.min(1, (drag.rect.top + dy - 12) / Math.max(1, innerHeight - drag.rect.height - 62)),
      );
    }
    place();
  });
  const end = () => {
    if (drag) {
      drag = null;
      save();
    }
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  for (const type of [
    'pointerdown',
    'pointerup',
    'mousedown',
    'mouseup',
    'click',
    'dblclick',
    'wheel',
    'keydown',
    'keyup',
  ])
    root.addEventListener(type, (e) => e.stopPropagation());
  function message(text) {
    root.querySelector('#status').textContent = text;
  }
  async function action(name, value) {
    try {
      return await bridge?.action(name, value);
    } catch (e) {
      message(e.message);
      return null;
    }
  }
  async function save() {
    const result = await action('layout', layout);
    message(result ? 'Layout saved' : 'Layout not saved');
  }
  root.querySelector('#edit').onclick = () => {
    editing = !editing;
    for (const w of Object.values(widgets)) w.querySelector('header').tabIndex = editing ? 0 : -1;
    if (!editing) {
      past.length = 0;
      undo.disabled = true;
    }
    host.classList.toggle('editing', editing);
    root.querySelector('#edit').setAttribute('aria-pressed', String(editing));
    root.querySelector('#edit').textContent = editing ? 'Done' : 'Layout';
  };

  root.querySelector('#apply').onclick = async () => {
    remember();
    const result = await action('preset', root.querySelector('#presets').value);
    if (result) {
      layout = result;
      place();
      message('Preset applied');
    }
  };
  root.querySelector('#save').onclick = async () => {
    if (await action('export')) message('Preset exported');
  };
  root.querySelector('#load').onclick = async () => {
    const before = structuredClone(layout);
    const result = await action('import');
    if (result) {
      past.push(before);
      if (past.length > 16) past.shift();
      undo.disabled = false;
      layout = result;
      place();
      message('Preset imported');
    }
  };
  let lastLayout = '',
    lastOptions = '';
  function setOptions(next) {
    const options = next;
    host.hidden = !options.enabled;
    if (editing && !options.enabled) root.querySelector('#edit').click();
    document.documentElement.classList.toggle('hse-hud', options.enabled);
  }
  function update(data) {
    const layoutKey = JSON.stringify(data.layout),
      optionsKey = JSON.stringify(data.options);
    if (data.radar) radar = { ...data.radar, received: Date.now() };
    if (data.options && optionsKey !== lastOptions) {
      lastOptions = optionsKey;
      setOptions(data.options);
    }
    if (data.layout && !drag && layoutKey !== lastLayout) {
      lastLayout = layoutKey;
      layout = data.layout;
      place();
    }
  }
  const unsubscribe = bridge?.onState(update);
  window.addEventListener('resize', place);
  function canvasContext(canvas) {
    const box = canvas.getBoundingClientRect(),
      ratio = Math.min(devicePixelRatio || 1, 3),
      width = Math.round(box.width * ratio),
      height = Math.round(box.height * ratio);
    if (width <= 0 || height <= 0) return null;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, box.width, box.height);
    return { ctx, w: box.width, h: box.height };
  }
  let radar = { cells: [] };
  function drawMinimap() {
    const c = widgets.radar.querySelector('canvas'),
      out = canvasContext(c);
    if (!out) return;
    const { ctx, w, h } = out;
    const map = document.querySelector('#minimap-canvas');
    if (map?.width && map.height) {
      const scale = Math.min(w / map.width, h / map.height);
      ctx.drawImage(
        map,
        (w - map.width * scale) / 2,
        (h - map.height * scale) / 2,
        map.width * scale,
        map.height * scale,
      );
    } else {
      ctx.fillStyle = '#c3c9d6';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('Waiting for minimap', w / 2, h / 2);
    }
  }
  function drawRadar() {
    const c = widgets.radar.querySelector('canvas'),
      out = canvasContext(c);
    if (!out) return;
    const { ctx, w, h } = out;
    let b = radar.bounds;
    const visible = radar.cells.filter((c) => c.current);
    const relative = !b && radar.sources > 1 && visible.length;
    if (relative) {
      const center = visible.find((c) => c.relation === 'self') || visible[0];
      const reach =
        visible.reduce(
          (r, c) =>
            Math.max(r, Math.abs(c.x - center.x) + c.radius, Math.abs(c.y - center.y) + c.radius),
          500,
        ) * 1.12;
      b = {
        minX: center.x - reach,
        maxX: center.x + reach,
        minY: center.y - reach,
        maxY: center.y + reach,
      };
    }
    const label = widgets.radar.querySelector('header span:last-child');
    label.textContent = radar.sources > 1 ? radar.sources + ' views' : 'A1–E5';
    if (w < 32 || h < 32) return;
    if (!b) {
      const native = document.querySelector('#minimap-canvas');
      if (native) {
        const size = Math.min(w, h - 24);
        ctx.drawImage(native, (w - size) / 2, 0, size, size);
      }
      ctx.fillStyle = '#c3c9d6';
      ctx.font = '11px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('Native map · calibrating', w / 2, h - 6);
      return;
    }
    const scale = Math.min((w - 16) / (b.maxX - b.minX), (h - 16) / (b.maxY - b.minY)),
      mw = (b.maxX - b.minX) * scale,
      mh = (b.maxY - b.minY) * scale,
      left = (w - mw) / 2,
      top = (h - mh) / 2;
    const x = (v) => left + (v - b.minX) * scale,
      y = (v) => top + (v - b.minY) * scale;
    ctx.strokeStyle = '#525664';
    ctx.lineWidth = 1;
    ctx.strokeRect(left, top, mw, mh);
    ctx.font = '9px system-ui';
    ctx.textAlign = 'left';
    for (let i = 0; i < 5; i++) {
      if (i) {
        ctx.strokeStyle = '#373b47';
        ctx.beginPath();
        ctx.moveTo(left + (mw * i) / 5, top);
        ctx.lineTo(left + (mw * i) / 5, top + mh);
        ctx.moveTo(left, top + (mh * i) / 5);
        ctx.lineTo(left + mw, top + (mh * i) / 5);
        ctx.stroke();
      }
      if (!relative)
        for (let j = 0; j < 5; j++) {
          ctx.fillStyle = '#777e91';
          ctx.fillText(
            String.fromCharCode(65 + j) + (i + 1),
            left + (mw * i) / 5 + 3,
            top + (mh * j) / 5 + 11,
          );
        }
    }
    const elapsed = Date.now() - (radar.received || 0),
      own = radar.cells.filter((c) => c.relation === 'self' && c.current),
      ownRadius = Math.min(...own.map((c) => c.radius));
    if (relative) label.textContent = radar.sources + ' views · local';
    else if (own.length) {
      const me = own.reduce((a, b) => (a.radius > b.radius ? a : b));
      const sector =
        String.fromCharCode(
          65 + Math.max(0, Math.min(4, Math.floor(((me.y - b.minY) * 5) / (b.maxY - b.minY)))),
        ) +
        (1 + Math.max(0, Math.min(4, Math.floor(((me.x - b.minX) * 5) / (b.maxX - b.minX)))));
      label.textContent = sector + (radar.sources > 1 ? ' · ' + radar.sources + ' views' : '');
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, mw, mh);
    ctx.clip();
    const largest = (a, b) => (!a || a.radius < b.radius ? b : a);
    const lead = own.reduce(largest, null);
    const ally = visible.filter((c) => c.relation === 'ally').reduce(largest, null);
    if (lead && ally) {
      ctx.save();
      ctx.strokeStyle = '#99cfff8a';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(x(lead.x), y(lead.y));
      ctx.lineTo(x(ally.x), y(ally.y));
      ctx.stroke();
      ctx.restore();
    }
    for (const c of radar.cells) {
      const age = c.age + elapsed;
      if (age > 3000) continue;
      const live = c.current && age < 500;
      ctx.globalAlpha = live ? 1 : Math.max(0, 1 - age / 3000);
      ctx.strokeStyle = ctx.fillStyle =
        c.relation === 'self'
          ? '#9ae39d'
          : c.relation === 'ally'
            ? '#82cfff'
            : c.kind === 'virus' || c.kind === 'unknown'
              ? '#bd97f4'
              : c.radius > ownRadius
                ? '#ff8b79'
                : '#e5d47a';
      const px = x(c.x),
        py = y(c.y),
        r = Math.max(2, Math.min(18, c.radius * scale));
      if (live && age <= 220 && c.motion && c.radius > ownRadius && c.relation === 'other') {
        const { vx, vy } = c.motion;
        const speed = Math.hypot(vx, vy);
        const length = Math.min(15, 0.27 * scale * speed);
        if (length > 3) {
          const dx = vx / speed,
            dy = vy / speed;
          const tx = px + dx * (r + length),
            ty = py + dy * (r + length);
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(tx, ty);
          ctx.lineTo(tx - 3 * dx - 2 * dy, ty - 3 * dy + 2 * dx);
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx - 3 * dx + 2 * dy, ty - 3 * dy - 2 * dx);
          ctx.stroke();
        }
      }
      ctx.beginPath();
      if (live) {
        ctx.arc(px, py, r, 0, Math.PI * 2);
        if (c.kind === 'virus' || c.kind === 'unknown') ctx.stroke();
        else ctx.fill();
        if (c.remote && c.relation === 'other') {
          ctx.beginPath();
          ctx.arc(px, py, r + 2, 0, Math.PI * 2);
          ctx.strokeStyle = '#b9daef';
          ctx.stroke();
        }
      } else {
        ctx.moveTo(px, py - r - 2);
        ctx.lineTo(px + r + 2, py);
        ctx.lineTo(px, py + r + 2);
        ctx.lineTo(px - r - 2, py);
        ctx.closePath();
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    for (const c of own) {
      ctx.strokeStyle = '#e7ffd1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x(c.x), y(c.y), Math.max(4, Math.min(20, c.radius * scale + 2)), 0, Math.PI * 2);
      ctx.stroke();
    }
    if (lead && ally && Math.hypot(lead.x - ally.x, lead.y - ally.y) * scale > 29) {
      ctx.font = '600 10px system-ui';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#18191f';
      ctx.fillStyle = '#b9defe';
      const px = Math.max(left + 14, Math.min(left + mw - 14, x(ally.x)));
      const py = y(ally.y) < top + 25 ? y(ally.y) + 18 : y(ally.y) - 10;
      ctx.strokeText('Ally', px, py);
      ctx.fillText('Ally', px, py);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  function revealPanel(event) {
    if (!event.target.closest?.('#main .bottom-btn')) return;
    requestAnimationFrame(() => {
      const panel = document.querySelector('#main-right');
      if (!panel?.checkVisibility()) return;
      panel.scrollTop = 0;
      if (innerWidth <= 770) panel.scrollIntoView({ block: 'start' });
    });
  }
  document.addEventListener('click', revealPanel, true);
  // The game scales its own panes independently of the browser viewport.
  // Move only the inner panel so its native controls and drag handle still work.
  function dockPanel(id, side) {
    const panel = document.getElementById(id);
    if (!panel?.checkVisibility({ visibilityProperty: true }) || !panel.offsetHeight) return;
    const rect = panel.getBoundingClientRect();
    const scale = rect.height / panel.offsetHeight;
    if (!scale) return;
    const top = rect.top - (parseFloat(panel.style.getPropertyValue('--hse-offset')) || 0) * scale;
    let y = top;
    const current = (parseFloat(panel.style.getPropertyValue('--hse-inset')) || 0) * scale;
    const margin = side === 'left' ? rect.left - current : innerWidth - rect.right + current;
    let dx = 0;
    if (margin < Math.max(80, innerWidth * 0.065) && top < innerHeight * 0.45) {
      y = 12;
      dx = (side === 'left' ? 1 : -1) * (12 - margin);
      const left = rect.left - current + dx;
      const boxes = Object.values(widgets)
        .filter((w) => !w.classList.contains('hidden'))
        .concat(document.getElementById('hse-dock') || [])
        .map((w) => w.getBoundingClientRect())
        .sort((a, b) => a.top - b.top);
      for (const box of boxes) {
        if (
          left < box.right &&
          left + rect.width > box.left &&
          y + rect.height + 8 > box.top &&
          y < box.bottom + 8
        )
          y = box.bottom + 8;
      }
    }
    const inset = Math.round(dx / scale) + 'px';
    if (panel.style.getPropertyValue('--hse-inset') !== inset)
      panel.style.setProperty('--hse-inset', inset);
    const offset = Math.round((Math.min(y, innerHeight - rect.height - 8) - top) / scale) + 'px';
    if (panel.style.getPropertyValue('--hse-offset') !== offset)
      panel.style.setProperty('--hse-offset', offset);
  }
  // Positions are preferences. Move top widgets below the controls on
  // narrow windows without writing the temporary adjustment to the preset.
  function avoidControls() {
    if (editing) return;
    const dock = document.getElementById('hse-dock')?.getBoundingClientRect();
    const boxes = dock ? [dock] : [];
    const nodes = [widgets.mass, widgets.telemetry, widgets.leaderboard]
      .filter((el) => !el.classList.contains('hidden'))
      .sort((a, b) => a.offsetTop - b.offsetTop);
    for (const el of nodes) {
      const { left, right, height } = el.getBoundingClientRect();
      let top = el.offsetTop;
      for (const b of boxes) {
        if (
          left < b.right + 6 &&
          right > b.left - 6 &&
          top < b.bottom + 8 &&
          top + height > b.top - 8
        )
          top = b.bottom + 8;
      }
      const lift = Math.max(0, Math.min(innerHeight - height - 48, top) - el.offsetTop);
      const px = lift + 'px';
      if (el.style.getPropertyValue('--lift') !== px) el.style.setProperty('--lift', px);
      top = el.offsetTop + lift;
      boxes.push({ left, right, top, bottom: top + height });
    }
  }
  function tick() {
    if (stopped) return;
    const menu = document.querySelector('#main');
    host.classList.toggle(
      'lobby',
      !!menu &&
        !menu.hidden &&
        menu.getAttribute('aria-hidden') !== 'true' &&
        menu.checkVisibility({ visibilityProperty: true }),
    );
    if (editing && host.classList.contains('lobby')) root.querySelector('#edit').click();
    if (!host.hidden && !host.classList.contains('lobby') && !document.hidden) {
      avoidControls();
      dockPanel('party-panel', 'left');
      dockPanel('extra-panel', 'right');
      for (const [target, source] of [
        ['mass-value', 'pMass'],
        ['pieces-value', 'pCells'],
        ['fps-value', 'pFps'],
        ['ping-value', 'pPing'],
      ]) {
        const el = root.getElementById(target);
        const value = document.querySelector('#' + source + ' span')?.textContent?.trim() || '-';
        if (el.textContent === value) continue;
        el.textContent = value;
        if (target === 'pieces-value') {
          const [count, cap] = value.split('/').map(Number);
          widgets.mass.style.setProperty(
            '--used',
            cap && count >= 0 ? Math.min(100, (count / cap) * 100) + '%' : '0%',
          );
        }
        if (target === 'ping-value') {
          const ping = parseInt(value, 10);
          el.dataset.lag = ping > 160 ? 'high' : ping <= 80 ? 'good' : '';
        }
      }
      const original = document.querySelector('#leaderboard-canvas'),
        out = canvasContext(widgets.leaderboard.querySelector('canvas'));
      if (original?.width && original.height && out) {
        const scale = Math.min(out.w / original.width, out.h / original.height);
        out.ctx.drawImage(
          original,
          (out.w - original.width * scale) / 2,
          0,
          original.width * scale,
          original.height * scale,
        );
      }
      if (radar.sources && Date.now() - radar.received < 650) drawRadar();
      else {
        widgets.radar.querySelector('header span:last-child').textContent = 'Gota.io';
        drawMinimap();
      }
    }
  }
  const timer = setInterval(tick, 100);
  const protectKeys = (e) => {
    if (editing && !e.composedPath().includes(host)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };
  window.addEventListener('keydown', protectKeys, true);
  window.addEventListener('keyup', protectKeys, true);
  window.HampusHud = {
    update,
    dispose() {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('click', revealPanel, true);
      unsubscribe?.();
      window.removeEventListener('keydown', protectKeys, true);
      window.removeEventListener('keyup', protectKeys, true);

      window.removeEventListener('resize', place);
      document.documentElement.classList.remove('hse-hud');
      host.remove();
      delete window.HampusHud;
    },
  };
  tick();
  action('ready');
}
