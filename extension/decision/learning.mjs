// Only this small vocabulary can cross the boundary into persistent storage.
const valid = /^(Beta2|High cap|FFA|Duel)\/(solo|team)\/(near|far)\/(normal|counter)\/[123]$/;
export function shotKey(mode, { distance, reach, burst, hops = 1, team }) {
  return [
    mode,
    team ? 'team' : 'solo',
    distance >= 0.8 * reach ? 'far' : 'near',
    burst ? 'counter' : 'normal',
    hops,
  ].join('/');
}

// A decayed estimate for each kind of split. Four neutral observations keep
// the first games from dominating. Older results lose half their weight
// after about eight more attempts of the same kind.
export class SplitMemory {
  constructor(snapshot, onChange) {
    this.rows = new Map();
    this.onChange = onChange;
    this.generation = 0;
    if (snapshot?.version !== 1 || !Array.isArray(snapshot.rows)) return;
    for (const row of snapshot.rows.slice(0, 96)) {
      if (!row || typeof row.key !== 'string' || !valid.test(row.key)) continue;
      const { key, hits, misses, count } = row;
      if (
        !Number.isSafeInteger(count) ||
        count < 1 ||
        ![hits, misses].every((n) => Number.isFinite(n) && n >= 0) ||
        hits + misses > Math.min(count, 13) ||
        hits + misses < 1
      )
        continue;
      this.rows.set(key, { hits, misses, count });
    }
  }
  record(key, success) {
    if (typeof key !== 'string' || !valid.test(key) || typeof success !== 'boolean') return;
    const prev = this.rows.get(key) || { hits: 0, misses: 0, count: 0 };
    this.rows.set(key, {
      hits: prev.hits * 0.92 + Number(success),
      misses: prev.misses * 0.92 + Number(!success),
      count: Math.min(Number.MAX_SAFE_INTEGER, prev.count + 1),
    });
    this.onChange?.(this.snapshot());
  }
  weight(key) {
    const row = this.rows.get(key);
    if (!row || row.count < 3) return 1;
    const delta = (0.38 * (row.hits - row.misses)) / (row.hits + row.misses + 4);
    return Math.max(0.72, Math.min(1.28, 1 + delta));
  }
  snapshot() {
    return { version: 1, rows: Array.from(this.rows, ([key, row]) => ({ key, ...row })) };
  }
  reset() {
    this.generation++;
    this.rows.clear();
    this.onChange?.(this.snapshot());
  }
}

// An input being sent does not mean the server accepted a split. Unclear
// results (including a disappearing target without mass gain) teach nothing.
export function splitOutcome(pending, own, others, now, frame) {
  const age = now - pending.at;
  if (
    age < 50 ||
    age > 1600 ||
    frame.networkAt <= Math.max(pending.packet, pending.at) ||
    own.length <= pending.count ||
    own.length > pending.count * 2 ** (pending.waves || 1) ||
    !own.every((c) => c.serverId && c.radius > 0) ||
    !(pending.mass > 0 && pending.reward > 0)
  )
    return;
  const gain = own.reduce((sum, c) => sum + c.radius ** 2, 0) - pending.mass;
  const target = others.find((c) => c.serverId === pending.target);
  if (!target && gain >= pending.reward * 0.75) return true;
  if (
    age >= 750 &&
    target?.ownerId === pending.owner &&
    !target.protected &&
    gain <= pending.reward * 0.2 &&
    gain >= -pending.mass * 0.08
  )
    return false;
}
