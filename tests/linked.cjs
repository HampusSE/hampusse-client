const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

async function run() {
  const dir = process.env.HSE_LINK_TEST;
  if (!dir) throw Error('Use tests/linked.ps1');
  const ext = path.join(dir, 'extension');
  fs.cpSync('extension', ext, { recursive: true, filter: (f) => path.basename(f) !== '_metadata' });
  const manifest = require('../extension/manifest.json');
  // The headless browser can't interact with the permission prompt.
  manifest.permissions.push('nativeMessaging');
  delete manifest.optional_permissions;
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(manifest));
  const workerFile = path.join(ext, 'worker.js');
  fs.writeFileSync(
    workerFile,
    fs.readFileSync(workerFile, 'utf8').replace('se.hampusse.gota', process.env.HSE_TEST_HOST),
  );
  const ctx = await chromium.launchPersistentContext(path.join(dir, 'chrome'), {
    executablePath: process.env.CHROMIUM || chromium.executablePath(),
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
  });
  try {
    ctx.setDefaultTimeout(5000);
    const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
    const id = new URL(worker.url()).hostname;
    await ctx.route('https://play.gota.io/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<canvas id="canvas"></canvas><div id="pMass"><span>217</span></div><div id="pCells"><span>4/16</span></div><div id="pPing"><span>45 ms</span></div>',
      }),
    );
    const players = [ctx.pages()[0], await ctx.newPage()];
    for (const p of players) {
      await p.goto('https://play.gota.io/');
      await p.locator('#hampusse-hud').waitFor({ state: 'attached' });
    }
    const popup = await ctx.newPage();
    await popup.goto('chrome-extension://' + id + '/popup.html');
    await popup.locator('#connect').click();
    await popup.waitForFunction(
      () =>
        document.querySelector('#state').textContent === 'Connected' ||
        !document.querySelector('#error').hidden,
    );
    assert.equal(await popup.locator('#state').innerText(), 'Connected');
    await players[0].bringToFront();
    const bar = players[0].locator('#hse-dock');
    await bar.waitFor();
    const box = await bar.boundingBox();
    assert(box.width > 100);
    await players[0].mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.5);
    for (let i = 0; i < 30 && !(await players[1].evaluate(() => !document.hidden)); i++)
      await delay(60);
    assert(await players[1].evaluate(() => !document.hidden));
    await popup.bringToFront();
    await popup.locator('#connect').click();
    await bar.waitFor({ state: 'detached' });
    assert.equal(await popup.locator('#state').innerText(), 'Optional');
    console.log('Chrome and Windows connected, switched game tabs and disconnected.');
  } finally {
    await ctx.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
