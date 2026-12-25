export function installStateInspector() {
  const cells = new Map();
  let ownershipState = {};
  let observedAt = 0,
    ringsVisible = true,
    allies = [],
    targetId = null;
  let adapter = null,
    canvas = null,
    enabled = false,
    frame = 0;
  let nextPanelCheck = 0,
    panels = [];
  let error = null,
    drawn = 0;
  const finite = (...v) => v.every(Number.isFinite);
  function stop() {
    adapter?.dispose?.();
    adapter = null;
    ownershipState = {};
    enabled = false;
    cancelAnimationFrame(frame);
    canvas?.remove();
    canvas = null;
    cells.clear();
    observedAt = 0;
    drawn = 0;
  }
  function render(scheduled = true) {
    if (!enabled) return;
    if (scheduled) frame = requestAnimationFrame(() => render());
    try {
      // Adapter supplies the game's already interpolated positions and transform.
      const snapshot = adapter.read();
      ownershipState = {
        ownershipVerified: snapshot.ownershipVerified === true,
        selfVerified: snapshot.selfVerified === true,
        ownershipSource: snapshot.ownershipSource,
        background: !!snapshot.background,
        issue: snapshot.issue,
        selfOwnerId: snapshot.selfOwnerId,
        alive: snapshot.alive === true,
        networkAt: snapshot.networkAt,
        matrix: snapshot.matrix,
        width: innerWidth,
        height: innerHeight,
        count: snapshot.count,
        mass: snapshot.mass,
        limit: snapshot.limit,
        menu: snapshot.menu,
        obstacles: snapshot.obstacles,
        bounds: snapshot.bounds,
        endpoint: snapshot.endpoint,
        party: snapshot.party,
        inParty: snapshot.inParty,
        server: snapshot.server,
        mode: snapshot.mode,
        ping: snapshot.ping,
        patches: snapshot.patches,
        disrupted: snapshot.disrupted,
        uncertain: snapshot.uncertain,
      };
      const m = snapshot.matrix;
      if (!Array.isArray(m) || m.length !== 6 || !finite(...m))
        throw Error('Expected CSS-pixel affine matrix [a,b,c,d,e,f]');
      const [a, b, c, d, e, f] = m;
      const sx = Math.hypot(a, b),
        sy = Math.hypot(c, d);
      if (sx <= 0 || Math.abs(sx - sy) > sx * 0.001 || Math.abs(a * c + b * d) > sx * sy * 0.001)
        throw Error('Camera transform must have uniform scale and no skew');
      const ratio = devicePixelRatio || 1;
      const width = Math.round(innerWidth * ratio),
        height = Math.round(innerHeight * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      const next = new Map();
      drawn = 0;
      let count = 0;
      for (const cell of snapshot.cells) {
        if (++count > 20000) throw Error('Cell snapshot exceeds limit');
        if (
          !cell ||
          !['string', 'number'].includes(typeof cell.id) ||
          !finite(cell.x, cell.y, cell.radius) ||
          cell.radius <= 0
        )
          continue;
        next.set(cell.id, { ...cell });
        if (cell.isPlayer !== true || !ringsVisible || snapshot.menu || document.hidden) continue;
        const x = a * cell.x + c * cell.y + e,
          y = b * cell.x + d * cell.y + f,
          r = cell.radius * sx;
        if (x + r < 0 || y + r < 0 || x - r > innerWidth || y - r > innerHeight) continue;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.strokeStyle = allies.includes(cell.ownerId)
          ? '#64c1ff'
          : cell.id === targetId
            ? '#ff9067'
            : cell.isSelf === true
              ? '#85e3ac'
              : '#f5d547';
        const enemy = !cell.isSelf && cell.id !== targetId && !allies.includes(cell.ownerId);
        ctx.globalAlpha = enemy && snapshot.cells.length > 60 ? 0.57 : 1;
        ctx.lineWidth = enemy && r < 35 ? 1 : 1.5;
        ctx.stroke();
        drawn++;
      }
      ctx.globalAlpha = 1;
      if (drawn && Date.now() >= nextPanelCheck) {
        nextPanelCheck = Date.now() + 150;
        panels = ['chat-panel', 'party-panel', 'extra-panel']
          .map((id) => document.getElementById(id))
          .filter((p) => p?.checkVisibility({ visibilityProperty: true }))
          .map((p) => p.getBoundingClientRect());
      }
      if (drawn) for (const p of panels) ctx.clearRect(p.x, p.y, p.width, p.height);
      cells.clear();
      for (const [id, cell] of next) cells.set(id, cell);
      observedAt = Date.now();
      error = null;
    } catch (e) {
      error = String(e.message || e);
      cells.clear();
      observedAt = 0;
      drawn = 0;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.resetTransform();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
  }
  function start(nextAdapter) {
    if (!nextAdapter || typeof nextAdapter.read !== 'function') throw Error('Adapter needs read()');
    stop();
    adapter = nextAdapter;
    error = null;
    canvas = document.createElement('canvas');
    canvas.id = 'hampusse-state-rings';
    canvas.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483643;';
    document.documentElement.append(canvas);
    enabled = true;
    frame = requestAnimationFrame(() => render());
  }
  return Object.freeze({
    start,
    stop,
    status: () => ({
      enabled,
      adapter: adapter?.name || null,
      cells: cells.size,
      drawn,
      error,
    }),
    snapshot: () => Array.from(cells.values()),
    state: () => {
      // A background tab can stop painting while its server feed is still active.
      if (Date.now() - observedAt >= 50) render(false);
      return { ...ownershipState, observedAt, error, cells: Array.from(cells.values()) };
    },
    setDisplay: (options) => {
      ringsVisible = options.rings === true;
      allies = options.allies || [];
      targetId = options.targetId ?? null;
    },
  });
}

// The controller stays in the renderer. Chrome keeps its reference private to this session.
export function openScene(
  camera,
  memory,
  socket,
  createPixiAdapter,
  createMemoryOwnership,
  createMapCalibration,
  installStateInspector,
  nativeAction,
) {
  const layer = camera.children.find((o) => o.uid === 9);
  const surface = document.querySelector('#canvas');
  if (!surface || !layer || !layer.worldTransform || camera.x <= 0 || camera.y <= 0)
    throw Error('Waiting for camera');
  const scene = createPixiAdapter({
    camera,
    playerLayer: layer,
    surface,
    screenWidth: camera.x * 2,
    screenHeight: camera.y * 2,
    getScreen: () => ({ width: camera.x * 2, height: camera.y * 2 }),
  });
  let ownership = null;
  if (memory && scene.read().cells.length)
    try {
      ownership = createMemoryOwnership(memory, scene.read().cells, socket);
    } catch {}
  let retryAt = ownership ? Date.now() + 5000 : 0;
  const read = scene.read;
  const getHud = () => {
    const text = document.querySelector('.top-left')?.textContent || '';
    return {
      id: Number(
        document.querySelector('#pId span')?.textContent || (text.match(/ID:\s*(\d+)/) || [])[1],
      ),
      cells: Number(
        document.querySelector('#pCells span')?.textContent?.split('/')[0] ||
          (text.match(/Cells:\s*(\d+)/) || [])[1],
      ),
    };
  };
  const map = createMapCalibration(() => {
    if (!ownership) return null;
    const hud = getHud(),
      data = ownership.enrich(read().cells, hud);
    if (!data.selfVerified) return null;
    const own = data.cells.filter((c) => c.isSelf === true);
    return own.length === hud.cells && hud.cells > 0 ? own : null;
  });
  let lastMatrix = null,
    missingSince = 0;
  scene.read = () => {
    const hud = getHud();
    const background = document.hidden && lastMatrix && ownership?.background(hud);
    const snapshot = {
      ...(background ? { cells: background.cells, matrix: lastMatrix } : read()),
      endpoint:
        socket?.readyState === 1 ? new URL(socket.url).origin + new URL(socket.url).pathname : null,
      bounds: map.read(),
    };
    const code = document.querySelector('#party-code-input');
    snapshot.party = code?.readOnly ? code.value.trim() : '';
    snapshot.inParty = !!document
      .getElementById('party-canvas')
      ?.checkVisibility({ visibilityProperty: true });
    snapshot.server = document.querySelector('#pServer span')?.textContent?.trim() || '';
    snapshot.mode =
      document.querySelector('#pMode span,#pGamemode span,#pGameMode span')?.textContent?.trim() ||
      '';
    if (!snapshot.mode) {
      const row = document.querySelector('.server-row.server-selected');
      const name =
        row?.querySelector('.server-table-name')?.textContent?.trim() ||
        row?.cells?.[0]?.textContent?.trim();
      if (name && name === snapshot.server)
        snapshot.mode =
          row.querySelector('.server-table-mode')?.textContent?.trim() ||
          row.cells?.[2]?.textContent?.trim() ||
          '';
    }
    snapshot.ping = parseFloat(document.querySelector('#pPing span')?.textContent);
    snapshot.disrupted = !!document.querySelector('[data-effect="disrupt"].active');
    snapshot.uncertain =
      !!code?.readOnly && !!snapshot.party && !/1v1|duel/i.test(snapshot.mode || snapshot.server);
    if (
      memory &&
      snapshot.cells.length &&
      Date.now() > retryAt &&
      !ownership?.status().calibrated
    ) {
      retryAt = Date.now() + 5000;
      ownership?.dispose();
      ownership = null;
      try {
        ownership = createMemoryOwnership(memory, snapshot.cells, socket);
      } catch {}
    }

    const pieces = document.querySelector('#pCells span')?.textContent?.split('/');
    const massText = document.querySelector('#pMass span')?.textContent || '';
    snapshot.mass = Number(massText.replace(/[\s,]/g, ''));
    snapshot.count = Number(pieces?.[0]);
    snapshot.limit = Number(pieces?.[1]);
    const menu = document.querySelector('#main');
    snapshot.menu =
      !!menu &&
      !menu.hidden &&
      menu.getAttribute('aria-hidden') !== 'true' &&
      menu.checkVisibility({ visibilityProperty: true });
    if (background && !snapshot.menu) return { ...snapshot, ...background };
    if (!document.hidden && snapshot.matrix?.[0]) lastMatrix = snapshot.matrix;
    if (!ownership) return snapshot;
    const player = ownership.enrich(snapshot.cells, hud);
    if (player.ownCount === 0 && hud.cells > 0 && !document.hidden && !snapshot.menu) {
      missingSince ||= Date.now();
      if (Date.now() - missingSince > 2200) {
        ownership.dispose();
        ownership = null;
        retryAt = 0;
        missingSince = 0;
      }
    } else missingSince = 0;
    return { ...snapshot, ...player };
  };
  scene.dispose = () => {
    ownership?.dispose();
    map.dispose();
  };

  const tracker = installStateInspector();
  tracker.start(scene);
  let touched = Date.now();
  const guard = setInterval(() => {
    if (Date.now() - touched > 1800) stop();
  }, 500);
  function stop() {
    clearInterval(guard);
    tracker.stop();
  }
  function splitKeys() {
    // Read the same controls the player edits. Never guess a multi-split key.
    const keys = {};
    for (const [waves, id] of ['kSplit', 'kDoubleSplit', 'kTripleSplit', 'kQuadSplit'].entries()) {
      const button = document.getElementById(id);
      if (!button) continue;
      const label = button.getAttribute('aria-label') || button.title || button.textContent;
      const key = label
        ?.trim()
        .toUpperCase()
        .match(/(?:^|:\s*)([A-Z0-9]|SPACE)$/)?.[1];
      keys[waves + 1] = key || null;
    }
    return keys;
  }
  function editing() {
    const el = document.activeElement;
    return !!(
      el?.matches('input,textarea,select') ||
      el?.isContentEditable ||
      document.querySelector('#hampusse-hud.editing') ||
      ['popup-party', 'popup-login'].some((id) =>
        document.getElementById(id)?.checkVisibility({ visibilityProperty: true }),
      )
    );
  }
  return {
    stop,
    read(display) {
      touched = Date.now();
      if (display) tracker.setDisplay(display);
      const state = tracker.state();
      const menu = document.querySelector('#main');
      if (socket?.readyState > 1) {
        const idle = [...document.querySelectorAll('.popup-panel, [role=alert]')].some(
          (panel) =>
            panel.checkVisibility({ visibilityProperty: true }) &&
            /\b(?:afk|inactivity|inactive|idle)\b/i.test(panel.textContent),
        );
        return { error: 'disconnected', idle };
      }
      if (!tracker.status().enabled || socket?.readyState !== 1 || !surface.isConnected)
        return null;
      const binding = document.querySelector('#kEject, #kEjectMass, #kFeed');
      const key = binding?.getAttribute('aria-label') || binding?.title || binding?.textContent;
      return {
        ...state,
        splitKeys: splitKeys(),
        feedBlocked: !!binding && !/(?:^|:\s*)W$/i.test(key?.trim()),
        hasMemory: !!memory,
        editing: editing(),
        hidden: document.hidden,
        menu:
          state.menu ||
          !menu ||
          (!menu.hidden && menu.checkVisibility({ visibilityProperty: true })),
      };
    },
    party(action, data) {
      return nativeAction(action, data, tracker.state());
    },
  };
}
