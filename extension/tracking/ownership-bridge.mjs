async function findGameMemory(command) {
  const proto = await command('Runtime.evaluate', {
    expression: 'WebSocket.prototype',
    objectGroup: 'gota-state',
  });
  const sockets = await command('Runtime.queryObjects', {
    prototypeObjectId: proto.result.objectId,
    objectGroup: 'gota-state',
  });
  const socket = await command('Runtime.callFunctionOn', {
    objectId: sockets.objects.objectId,
    functionDeclaration:
      'function(){return this.find(s=>s.readyState===1 && new URL(s.url).hostname.endsWith(".gota.io") && typeof s.onmessage==="function")}',
    objectGroup: 'gota-state',
  });
  if (!socket.result.objectId) return null;
  const callback = await command('Runtime.callFunctionOn', {
    objectId: socket.result.objectId,
    functionDeclaration: 'function(){return this.onmessage}',
    objectGroup: 'gota-state',
  });
  const properties = await command('Runtime.getProperties', { objectId: callback.result.objectId });
  const scopes = properties.internalProperties?.find((p) => p.name === '[[Scopes]]');
  if (!scopes?.value.objectId) return null;
  const list = await command('Runtime.getProperties', { objectId: scopes.value.objectId });
  for (const scope of list.result.filter((p) => /^\d+$/.test(p.name))) {
    if (scope.value.description !== 'Closure (mF.early)') continue;
    const fields = await command('Runtime.getProperties', {
      objectId: scope.value.objectId,
      ownProperties: true,
    });
    const memory = fields.result.find((f) => f.name === 'o' && f.value?.className === 'Memory');
    if (memory) return { memory: memory.value.objectId, socket: socket.result.objectId };
  }
  return { memory: null, socket: socket.result.objectId };
}
export { findGameMemory };
