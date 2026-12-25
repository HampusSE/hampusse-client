// Layout corroborated against rendered positions and incoming cell-update tuples.
// A base address is discovered per session; it is never carried across launches.
function createMemoryOwnership(memory, anchors, socket) {
  // Eight words: x, y, radius, target x/y/radius, kind/flags/owner, reserved.
  // Only the player kind and active flag are used; other entity types are unverified.
  const stride = 8,
    slots = 65536;
  let base = null,
    networkAt = 0,
    lastScan = 0,
    consistent = 0;
  let metadata = { ownershipVerified: false, selfOwnerId: null, alive: false, networkAt: 0 };
  const bindings = new Map(),
    votes = new Map();
  const f = new Float32Array(memory.buffer),
    u = new Uint32Array(memory.buffer);
  const candidates = [];
  const byX = new Map();
  for (const anchor of anchors.slice(0, 6)) {
    if (!byX.has(anchor.x)) byX.set(anchor.x, []);
    byX.get(anchor.x).push(anchor);
  }
  if (memory.buffer.byteLength > 128 * 1024 * 1024) throw Error('Unsupported game memory size');
  for (let i = 0; i < f.length - 8; i++) {
    const group = byX.get(f[i]);
    if (!group) continue;
    for (const a of group)
      if (
        Math.abs(f[i + 1] - a.y) < 0.001 &&
        Math.abs(f[i + 2] - a.radius) < 0.001 &&
        (u[i + 6] & 255) === 2 &&
        u[i + 6] & 256
      )
        candidates.push({ offset: i * 4, renderId: a.id });
    if (candidates.length > 30) throw Error('Ambiguous cell memory layout');
  }
  const uniqueCandidates = candidates.filter(
    (a) => candidates.filter((b) => b.renderId === a.renderId).length === 1,
  );
  function observePacket(data, now = Date.now()) {
    if (!(data instanceof ArrayBuffer) || data.byteLength < 9 || data.byteLength > 1024 * 1024)
      return;
    const v = new DataView(data);
    if (v.getUint8(0) !== 2) return;
    networkAt = now;
    if (base !== null) return;
    const f = new Float32Array(memory.buffer);
    for (const a of uniqueCandidates) {
      const i = a.offset / 4,
        x = f[i + 3],
        y = f[i + 4],
        radius = f[i + 5];
      for (let p = 2; p + 6 <= v.byteLength; p++) {
        if (
          v.getInt16(p, true) !== x ||
          v.getInt16(p + 2, true) !== y ||
          v.getUint16(p + 4, true) !== radius
        )
          continue;
        const id = v.getUint16(p - 2, true),
          candidate = a.offset - id * 32;
        if (!id || candidate < 0 || candidate + slots * 32 > memory.buffer.byteLength) continue;
        if (!votes.has(candidate)) {
          if (votes.size >= 64) continue;
          votes.set(candidate, { ids: new Set(), hits: 0 });
        }
        const vote = votes.get(candidate);
        vote.ids.add(id);
        vote.hits++;
        if (vote.ids.size >= 2 && vote.hits >= 6) base = candidate / 4;
      }
    }
  }
  const listener = (e) => observePacket(e.data);
  socket?.addEventListener('message', listener);
  function enrich(cells, hud, now = Date.now()) {
    const f = new Float32Array(memory.buffer),
      u = new Uint32Array(memory.buffer);
    const fresh = networkAt > 0 && now - networkAt <= 300;
    const selfId = Number(hud?.id);
    if (metadata.selfOwnerId !== selfId) {
      consistent = 0;
      lastScan = 0;
    }
    if (base === null || !fresh || !Number.isInteger(selfId) || selfId <= 0 || selfId >= slots) {
      consistent = 0;
      return {
        cells,
        issue: !fresh ? 'Feed paused' : base === null ? 'Matching feed' : 'Missing HUD ID',
        ownershipVerified: false,
        selfOwnerId: null,
        alive: false,
        networkAt,
        ownershipSource: 'wasm-correlated-v1',
      };
    }
    if (
      now - lastScan >= 90 ||
      (now - lastScan >= 24 &&
        (cells.length !== bindings.size || cells.some((c) => !bindings.has(c.id))))
    ) {
      lastScan = now;
      const lookup = new Map();
      const obstacles = [];
      const clusters = new Map();
      let ownCount = 0;
      for (let id = 1; id < slots; id++) {
        const i = base + id * stride,
          w = u[i + 6];
        if (!(w & 256) || !(f[i + 2] > 0)) continue;
        if ((w & 255) !== 2) {
          // Small neutral objects are grouped for steering. Their exact type is unknown.
          if (f[i + 2] <= 20 && !(w >>> 16) && Number.isFinite(f[i]) && Number.isFinite(f[i + 1])) {
            const key = Math.floor(f[i] / 300) + ',' + Math.floor(f[i + 1] / 300);
            if (!clusters.has(key) && clusters.size < 1024)
              clusters.set(key, { x: 0, y: 0, count: 0 });
            const group = clusters.get(key);
            if (group) {
              group.x += f[i];
              group.y += f[i + 1];
              group.count++;
            }
          }
          if (f[i + 2] >= 50 && Number.isFinite(f[i]) && Number.isFinite(f[i + 1]))
            obstacles.push({ id, x: f[i], y: f[i + 1], radius: f[i + 2] });
          continue;
        }
        if (w >>> 16 === selfId) ownCount++;
        const key = f[i] + ':' + f[i + 1] + ':' + f[i + 2];
        // Identical overlapping records cannot be assigned a render ID confidently.
        lookup.set(key, lookup.has(key) ? null : { id, index: i });
      }
      bindings.clear();
      for (const cell of cells) {
        const match = lookup.get(cell.x + ':' + cell.y + ':' + cell.radius);
        if (match) bindings.set(cell.id, match);
      }
      consistent = ownCount === hud.cells ? consistent + 1 : 0;
      metadata = {
        obstacles,
        patches: Array.from(clusters.values())
          .filter((c) => c.count >= 3)
          .map((c) => ({ x: c.x / c.count, y: c.y / c.count, count: c.count })),
        ownCount,
        ownershipVerified: consistent >= 3,
        selfOwnerId: selfId,
        alive: hud.cells > 0,
        networkAt,
      };
    }
    let complete = true;
    const result = cells.map((cell) => {
      const match = bindings.get(cell.id),
        i = match?.index,
        w = u[i + 6];
      if (
        !match ||
        (w & 255) !== 2 ||
        !(w & 256) ||
        Math.abs(f[i] - cell.x) > 0.001 ||
        Math.abs(f[i + 1] - cell.y) > 0.001 ||
        Math.abs(f[i + 2] - cell.radius) > 0.001
      ) {
        complete = false;
        return { ...cell, ownerId: null, isSelf: null };
      }
      const ownerId = w >>> 16;
      if (!ownerId) complete = false;
      return { ...cell, serverId: match.id, ownerId, isSelf: ownerId === selfId };
    });
    // An ambiguous opponent should not erase a verified local identity.
    const own = result.filter((c) => c.isSelf);
    const selfVerified =
      metadata.ownershipVerified &&
      metadata.selfOwnerId === selfId &&
      hud.cells > 0 &&
      own.length === hud.cells &&
      new Set(own.map((c) => c.serverId)).size === own.length;
    return {
      ...metadata,
      networkAt,
      selfVerified,
      issue: selfVerified
        ? ''
        : metadata.ownCount !== hud.cells
          ? 'Count ' + metadata.ownCount + '/' + hud.cells
          : 'Matching pieces ' + own.length + '/' + hud.cells,
      ownershipVerified: selfVerified && complete,
      cells: result,
      ownershipSource: 'wasm-correlated-v1',
    };
  }
  // A covered window can stop updating Pixi. Read the game's last network targets
  // only after the table and this player have both been verified while visible.
  function background(hud, now = Date.now()) {
    if (
      base === null ||
      !metadata.ownershipVerified ||
      metadata.selfOwnerId !== hud.id ||
      !hud.cells ||
      !networkAt ||
      now - networkAt > 210 ||
      networkAt > now + 25
    )
      return null;
    const pos = new Float32Array(memory.buffer),
      words = new Uint32Array(memory.buffer);
    const cells = [],
      obstacles = [];
    let mine = 0;
    for (let id = 1; id < slots; id++) {
      const i = base + id * stride,
        w = words[i + 6];
      if (!(w & 256)) continue;
      const x = pos[i + 3],
        y = pos[i + 4],
        radius = pos[i + 5];
      if ((w & 255) !== 2) {
        if (pos[i + 2] >= 50) obstacles.push({ id, x: pos[i], y: pos[i + 1], radius: pos[i + 2] });
        continue;
      }
      const ownerId = w >>> 16;
      if (!ownerId || !Number.isFinite(x + y + radius) || !(radius > 0) || cells.length >= 2048)
        return null;
      const isSelf = ownerId === hud.id;
      if (isSelf) mine++;
      cells.push({ id: 'net-' + id, serverId: id, x, y, radius, ownerId, isSelf, isPlayer: true });
    }
    if (mine !== hud.cells) return null;
    return {
      cells,
      obstacles,
      selfOwnerId: hud.id,
      alive: true,
      networkAt,
      selfVerified: true,
      ownershipVerified: false,
      ownershipSource: 'wasm-correlated-v1',
      background: true,
    };
  }
  return {
    background,
    enrich,
    observePacket,
    status: () => ({ calibrated: base !== null, anchors: uniqueCandidates.length, networkAt }),
    dispose: () => socket?.removeEventListener('message', listener),
  };
}
export { createMemoryOwnership };
