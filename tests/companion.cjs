const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { key } = require('../extension/manifest.json');
const manifest = require('../companion/host.json');
const id = crypto
  .createHash('sha256')
  .update(Buffer.from(key, 'base64'))
  .digest('hex')
  .slice(0, 32)
  .replace(/./g, (c) => 'abcdefghijklmnop'[parseInt(c, 16)]);
const origin = 'chrome-extension://' + id + '/';
assert.deepEqual(manifest.allowed_origins, [origin]);

function start(allowed = origin) {
  const proc = spawn(path.resolve('build/HeadlessTest.exe'), [allowed], { windowsHide: true });
  const exit = once(proc, 'exit').then(([code]) => code);
  const buffer = proc.stdout[Symbol.asyncIterator]();
  let current = Buffer.alloc(0);
  async function read() {
    async function ensure(size) {
      while (current.length < size) {
        const { value, done } = await buffer.next();
        assert(!done, 'Pipe closed');
        current = Buffer.concat([current, value]);
      }
    }
    await ensure(4);
    const length = current.readUInt32LE();
    assert(length > 0 && length < 8192);
    await ensure(4 + length);
    const data = JSON.parse(current.subarray(4, length + 4));
    current = current.subarray(length + 4);
    return data;
  }
  function send(views) {
    const data = Buffer.from(JSON.stringify({ type: 'snapshot', views }));
    const header = Buffer.alloc(4);
    header.writeUInt32LE(data.length);
    proc.stdin.write(header.subarray(0, 2));
    proc.stdin.write(header.subarray(2));
    proc.stdin.write(data);
  }
  return { proc, exit, send, read };
}
async function run() {
  const wrong = start('chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/');
  assert.equal(await wrong.exit, 2);
  const host = start();
  try {
    assert.deepEqual(await host.read(), { type: 'ready', version: 1 });
    host.send([
      { key: 1, mass: 120, peak: 5000, ping: 40 },
      { key: 2, mass: 50 },
    ]);
    const first = await host.read();
    assert.equal(first.type, 'views');
    assert.deepEqual(
      first.views.map((x) => x.peak),
      [120, 50],
    );
    host.send([
      { key: 1, mass: 70 },
      { key: 2, mass: 260 },
    ]);
    assert.deepEqual(
      (await host.read()).views.map((x) => x.peak),
      [120, 260],
    );
    host.send([]);
    assert.deepEqual((await host.read()).views, []);
    host.send([{ key: 1, mass: 10 }]);
    assert.equal((await host.read()).views[0].peak, 10);
    host.proc.stdin.end();
    assert.equal(await host.exit, 0);
  } finally {
    host.proc.kill();
  }
  for (const invalid of [
    [{ key: 1, auto: true, scout: true, linked: true }],
    [{ key: 1, auto: true, linked: false }],
    [{ key: 1, tracked: 25000 }],
    [{ key: 1 }, { key: 1 }],
    [{ key: 2, mass: -1 }],
    Array.from({ length: 5 }, (_, i) => ({ key: i + 1 })),
    null,
  ]) {
    const bad = start();
    try {
      await bad.read();
      if (invalid) bad.send(invalid);
      else bad.proc.stdin.write(Buffer.from([0xff, 0xff, 0xff, 0x7f]));
      assert.equal(await bad.exit, 1);
    } finally {
      bad.proc.kill();
    }
  }
  console.log(
    'Native protocol passed. Store ID, framing, view limit, peaks, disconnect and invalid input.',
  );
}
const deadline = setTimeout(() => {
  console.error('Host timeout');
  process.exit(1);
}, 15000);
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => clearTimeout(deadline));
