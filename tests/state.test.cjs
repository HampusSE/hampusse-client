const test = require('node:test');
const assert = require('node:assert/strict');
const { createPixiAdapter } = require('../extension/tracking/pixi-adapter.mjs');
test('scene adapter uses body size, camera transform, render IDs and current screen size', () => {
  const body = { label: 'Sprite', width: 256, height: 256 };
  const cell = {
    uid: 7,
    x: 100,
    y: 200,
    scale: { x: 2, y: 2 },
    visible: true,
    renderable: true,
    worldAlpha: 1,
    children: [body, { width: 2000 }],
  };
  const layer = {
    worldTransform: { a: 0.5, b: 0, c: 0, d: 0.5, tx: 20, ty: 30 },
    children: [cell],
  };
  let screen = { width: 1000, height: 500 };
  const adapter = createPixiAdapter({
    camera: {},
    playerLayer: layer,
    surface: {
      isConnected: true,
      getBoundingClientRect: () => ({ width: 1000, height: 500, left: 10, top: 15 }),
    },
    screenWidth: 1000,
    screenHeight: 500,
    getScreen: () => screen,
  });
  assert.deepEqual(adapter.read(), {
    matrix: [0.5, 0, 0, 0.5, 30, 45],
    cells: [{ id: 7, x: 100, y: 200, radius: 256, isPlayer: true }],
  });
  screen = { width: 2000, height: 1000 };
  assert.deepEqual(adapter.read().matrix, [0.25, 0, 0, 0.25, 20, 30]);
  cell.visible = false;
  assert.equal(adapter.read().cells.length, 0);
  layer.destroyed = true;
  assert.throws(() => adapter.read(), /detached/);
});
