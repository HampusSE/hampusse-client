const WIDGETS = ['radar', 'leaderboard', 'mass', 'telemetry'];
const widget = (x, y, width, height, visible = true) => ({ x, y, width, height, visible });
const PRESETS = {
  Competitive: {
    radar: widget(1, 1, 260, 290),
    leaderboard: widget(1, 0, 220, 260),
    mass: widget(0, 0, 220, 100),
    telemetry: widget(0, 0.18, 220, 90),
  },
  Minimal: {
    radar: widget(1, 1, 210, 240),
    leaderboard: widget(1, 0, 220, 260, false),
    mass: widget(0, 0, 190, 90),
    telemetry: widget(0, 0.16, 190, 80, false),
  },
  Multibox: {
    radar: widget(1, 1, 320, 350),
    leaderboard: widget(1, 0, 200, 230, false),
    mass: widget(0, 0, 190, 90),
    telemetry: widget(0, 0.16, 190, 90),
  },
};
function validateLayout(value) {
  if (!value || value.version !== 1 || !value.widgets || typeof value.widgets !== 'object')
    throw Error('Expected a version 1 HUD preset');
  const widgets = {};
  for (const name of WIDGETS) {
    const w = value.widgets[name];
    if (
      !w ||
      ![w.x, w.y, w.width, w.height].every(Number.isFinite) ||
      typeof w.visible !== 'boolean' ||
      w.x < 0 ||
      w.x > 1 ||
      w.y < 0 ||
      w.y > 1 ||
      w.width < 150 ||
      w.width > 1000 ||
      w.height < 70 ||
      w.height > 1000
    )
      throw Error('Invalid HUD widget: ' + name);
    widgets[name] = { x: w.x, y: w.y, width: w.width, height: w.height, visible: w.visible };
  }
  return { version: 1, widgets };
}
function preset(name) {
  if (!Object.hasOwn(PRESETS, name)) throw Error('Unknown HUD preset');
  return { version: 1, widgets: structuredClone(PRESETS[name]) };
}
