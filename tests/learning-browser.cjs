// Run on a disposable Chromium profile. All game packets come from a local fixture.
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const scene = require('./scene.cjs');
async function run() {
  const temp = fs.realpathSync(require('node:os').tmpdir());
  const dir = fs.mkdtempSync(path.join(temp, 'hse-memory-'));
  const ext = path.join(dir, 'extension');
  fs.cpSync('extension', ext, { recursive: true, filter: (f) => path.basename(f) !== '_metadata' });
  // Expose an entry point only to Playwright in the copy. No native host or extension
  // permission changes are needed to drive the simulated match.
  fs.appendFileSync(path.join(ext, 'worker.js'), '\nglobalThis.testControl=control;\n');
  const ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.CHROMIUM || chromium.executablePath(),
    headless: true,
    viewport: { width: 1000, height: 500 },
    args: [
      '--disable-extensions-except=' + ext,
      '--load-extension=' + ext,
      '--disable-background-networking',
      '--host-resolver-rules=MAP * ~NOTFOUND',
    ],
  });
  try {
    ctx.setDefaultTimeout(8500);
    const errors = [];
    ctx.on('weberror', (e) => errors.push(e.error().message));
    await ctx.route('https://play.gota.io/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: scene() }),
    );
    const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
    const id = new URL(worker.url()).host;
    const page = ctx.pages()[0];
    await page.goto('https://play.gota.io/');
    await page.locator('#hampusse-hud').waitFor({ state: 'attached' });
    const send = (action) =>
      worker.evaluate(async (a) => {
        const [tab] = await chrome.tabs.query({ url: 'https://play.gota.io/*' });
        await globalThis.testControl(tab.id, a);
      }, action);
    await send('link');
    await page.locator('#hampusse-state-rings').waitFor();
    await page.evaluate(() => (document.querySelector('#pMode span').textContent = 'Beta2'));
    await send('toggle');
    await page.waitForFunction(() => window.presses.length > 0);
    const rows = () =>
      worker.evaluate(
        async () => (await chrome.storage.local.get('splitMemory')).splitMemory?.rows || [],
      );
    const start = Date.now();
    while (!(await rows()).length && Date.now() - start < 5000)
      await new Promise((r) => setTimeout(r, 60));
    await send('stopAll');
    assert.deepEqual(await rows(), [
      { key: 'Beta2/solo/near/normal/1', count: 1, hits: 1, misses: 0 },
    ]);
    await send('unlink');
    const popup = await ctx.newPage();
    await popup.goto('chrome-extension://' + id + '/popup.html');
    await popup.locator('#theme:checked').waitFor();
    assert.equal(await popup.locator('#samples').textContent(), '1 split');
    await popup.locator('#memory summary').click();
    await popup.getByText('Beta2 1').waitFor();
    await popup.getByRole('button', { name: 'Reset memory' }).click();
    assert.equal((await rows()).length, 1);
    await popup.getByRole('button', { name: 'Confirm reset' }).click();
    await popup.getByText('Memory reset.').waitFor();
    assert.deepEqual(await rows(), []);
    await popup.reload();
    await popup.locator('#theme:checked').waitFor();
    assert.equal(await popup.locator('#samples').textContent(), 'No splits yet');
    assert.deepEqual(errors, []);
    console.log('Passed simulated Beta2 split, mass gain, local persistence, popup and reset.');
  } finally {
    await ctx.close();
    if (path.dirname(fs.realpathSync(dir)) === temp && path.basename(dir).startsWith('hse-memory-'))
      fs.rmSync(dir, { recursive: true });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
