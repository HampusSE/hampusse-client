// The server label is a hint. The HUD's actual piece limit wins over the name.
function readMode(frame = {}) {
  const clean = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 40) : '');
  const server = clean(frame.server),
    mode = clean(frame.mode);
  const limit =
    Number.isSafeInteger(frame.limit) && frame.limit > 0 && frame.limit <= 4096
      ? frame.limit
      : null;
  const genericMode =
    /^(mega[ -]?split|rush[ -]?split(?:\s*\(\d+x\))?|ffa|free[ -]?for[ -]?all|solo)$/i.test(mode);
  const label = genericMode && /\bbeta\s*2\b/i.test(server) ? server : mode || server;
  const rules = {
    minRadius: 40,
    reach: 2,
    eatMarginRatio: 1.55,
    marginGrowthPerExtraCell: 0.1,
    maxCellsBeforeSkip: 4,
    dangerRadiusPx: 150,
    leadMs: 155,
    cooldown: 1150,
    confirmations: 3,
    caution: 1,
    attack: !!limit,
    hunt: true,
    reward: 0.18,
  };
  let name = label || 'Detecting';
  if (/team|[2-9]\s*v(?:s)?\s*[2-9]|party battle|infection/i.test(label)) {
    name = 'Teams';
    Object.assign(rules, { attack: false, hunt: false, caution: 1.25 });
  } else if (/power[ -]?ups?/i.test(label)) {
    name = 'Powerups';
    Object.assign(rules, { attack: false, caution: 1.45, hunt: false });
  } else if (/\bbeta\s*2\b/i.test(label)) {
    name = 'Beta2';
    Object.assign(rules, {
      reach: 2.35,
      eatMarginRatio: 1.37,
      maxCellsBeforeSkip: 10,
      cooldown: 800,
      confirmations: 2,
      leadMs: 125,
      reward: 0.12,
    });
  } else if (/duel|1\s*v(?:s)?\s*1|scrim|ranked/i.test(label)) {
    name = 'Duel';
    Object.assign(rules, { reach: 1.95, caution: 1.2, reward: 0.23, cooldown: 1450 });
    if (/scrim|ranked/i.test(label) && !/duel|1\s*v(?:s)?\s*1/i.test(label)) {
      name = 'Scrimmage';
      rules.attack = false;
      rules.hunt = false;
    }
  } else if (
    /mega|extreme|\b(64|128|256|384)\s*x/i.test(label) ||
    (!mode && limit >= 64 && !/ffa/i.test(server))
  ) {
    name = 'High cap';
    Object.assign(rules, {
      reach: 2.2,
      maxCellsBeforeSkip: 8,
      cooldown: 950,
      reward: 0.14,
      leadMs: 130,
    });
  } else if (/\bffa\b|free[ -]?for[ -]?all/i.test(label)) {
    name = 'FFA';
    Object.assign(rules, { reach: 2.1, eatMarginRatio: 1.48, caution: 1.12 });
  } else {
    name = label ? 'Standard' : 'Detecting';
    rules.attack = false;
  }
  if (!limit || limit < 2) rules.attack = false;
  rules.maxCellsBeforeSkip = Math.min(rules.maxCellsBeforeSkip, Math.floor((limit || 1) / 2) + 1);
  const ping = Number.isFinite(frame.ping) ? Math.min(350, Math.max(0, frame.ping)) : 0;
  rules.leadMs += Math.round(ping / 2);
  if (ping > 225) rules.attack = false;
  return { name, server, limit, key: JSON.stringify([server, mode, limit]), rules };
}
export { readMode };

// A key with two assignments cannot describe an unambiguous split.
export function uniqueKey(keys, waves) {
  const key = keys[waves];
  return typeof key === 'string' &&
    /^(SPACE|[A-Z0-9])$/.test(key) &&
    key !== 'W' &&
    Object.values(keys).filter((k) => k === key).length === 1
    ? key
    : null;
}
