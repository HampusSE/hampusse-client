// The caller must verify the player layer and renderer's logical screen size.
function createPixiAdapter({ camera, playerLayer, surface, screenWidth, screenHeight, getScreen }) {
  if (!camera || !playerLayer || !surface || !(screenWidth > 0) || !(screenHeight > 0)) {
    throw Error('A verified scene, canvas and logical screen size are required');
  }
  return {
    name: 'PIXI player layer (render IDs)',
    read() {
      if (camera.destroyed || playerLayer.destroyed || !surface.isConnected)
        throw Error('Scene detached');
      const rect = surface.getBoundingClientRect();
      const screen = getScreen ? getScreen() : { width: screenWidth, height: screenHeight };
      if (!(screen.width > 0) || !(screen.height > 0)) throw Error('Invalid logical screen size');
      const sx = rect.width / screen.width,
        sy = rect.height / screen.height;
      const m = playerLayer.worldTransform;
      const cells = [];
      for (const object of playerLayer.children) {
        if (object.destroyed || !object.visible || !object.renderable || object.worldAlpha <= 0)
          continue;
        const body = object.children[0];
        // Body dimensions exclude nickname and mass labels extending past the cell.
        if (
          !body ||
          body.label !== 'Sprite' ||
          body.width <= 0 ||
          Math.abs(body.width - body.height) > 1
        )
          continue;
        if (Math.abs(object.scale.x - object.scale.y) > 0.001) continue;
        cells.push({
          id: object.uid,
          x: object.x,
          y: object.y,
          radius: (body.width * Math.abs(object.scale.x)) / 2,
          isPlayer: true,
        });
      }
      return {
        matrix: [
          m.a * sx,
          m.b * sy,
          m.c * sx,
          m.d * sy,
          m.tx * sx + rect.left,
          m.ty * sy + rect.top,
        ],
        cells,
      };
    },
  };
}
export { createPixiAdapter };
