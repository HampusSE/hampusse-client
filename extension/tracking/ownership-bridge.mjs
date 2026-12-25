// Gota opens separate connections for chat and cell updates. The binary feed owns
// the game table. Bundle updates can rename both the handler and the local variable.
export async function findGameMemory(command) {
  const objectGroup = 'gota-state';
  const proto = await command('Runtime.evaluate', {
    expression: 'location.origin==="https://play.gota.io" ? WebSocket.prototype : null',
    objectGroup,
  });
  if (!proto.result.objectId) return null;
  const sockets = await command('Runtime.queryObjects', {
    prototypeObjectId: proto.result.objectId,
    objectGroup,
  });
  const result = await command('Runtime.callFunctionOn', {
    objectId: sockets.objects.objectId,
    objectGroup,
    functionDeclaration: function () {
      return this.filter((s) => {
        try {
          const url = new URL(s.url);
          return (
            s.readyState === 1 &&
            url.protocol === 'wss:' &&
            url.hostname.endsWith('.gota.io') &&
            typeof s.onmessage === 'function'
          );
        } catch {
          return false;
        }
      })
        .sort(
          (a, b) => Number(b.binaryType === 'arraybuffer') - Number(a.binaryType === 'arraybuffer'),
        )
        .slice(0, 6);
    }.toString(),
  });
  if (!result.result.objectId) return null;
  const properties = (objectId) =>
    command('Runtime.getProperties', { objectId, ownProperties: true });
  const entries = async (objectId) =>
    (await properties(objectId)).result.filter((p) => /^\d+$/.test(p.name) && p.value?.objectId);
  let fallback = null;
  for (const entry of await entries(result.result.objectId)) {
    const socket = entry.value.objectId;
    fallback ??= { socket, memory: null };
    const callback = await command('Runtime.callFunctionOn', {
      objectId: socket,
      functionDeclaration: 'function(){return this.onmessage}',
      objectGroup,
    });
    if (!callback.result.objectId) continue;
    const props = await properties(callback.result.objectId);
    const scopes = props.internalProperties?.find((p) => p.name === '[[Scopes]]')?.value?.objectId;
    if (!scopes) continue;
    for (const scope of await entries(scopes)) {
      if (!/^Closure\b/.test(scope.value.description)) continue;
      const fields = await properties(scope.value.objectId);
      const memories = fields.result.filter(
        (f) => f.value?.className === 'Memory' && f.value.objectId,
      );
      if (memories.length !== 1) continue;
      const memory = memories[0].value.objectId;
      const check = await command('Runtime.callFunctionOn', {
        objectId: memory,
        returnByValue: true,
        objectGroup,
        functionDeclaration: function () {
          return (
            this instanceof WebAssembly.Memory &&
            this.buffer.byteLength >= 65536 * 32 &&
            this.buffer.byteLength <= 128 * 1024 * 1024
          );
        }.toString(),
      });
      if (check.result.value === true) return { socket, memory };
    }
  }
  return fallback;
}
