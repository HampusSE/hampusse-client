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
    worker.on('console', (msg) => console.log(msg.text().slice(0, 200)));
    ctx.on('weberror', (e) => console.log(e.error().message));
    const id = new URL(worker.url()).hostname;
    let request = 0;
    await ctx.route('https://play.gota.io/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body:
          request++ !== 1
            ? require('./scene.cjs')(request > 2)
            : '<canvas id="canvas"></canvas><div id="pMass"><span>217</span></div><div id="pCells"><span>4/16</span></div><div id="pPing"><span>45 ms</span></div>',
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
    const p = players[0];
    await p.mouse.click(box.x + box.width / 2, box.y + box.height - 17);
    await p
      .locator('#hampusse-state-rings')
      .waitFor({ timeout: 9000 })
      .catch(async (e) => {
        await p.screenshot({ path: 'test-results/game-error.png' });
        throw e;
      });
    await delay(800);
    await p.keyboard.press('F2');
    await delay(600);
    assert.deepEqual(await p.evaluate(() => presses), []);
    await p.screenshot({ path: 'test-results/auto.png' });
    await p.locator('#chat').focus();
    await p.evaluate(() => (document.querySelector('#pMode span').textContent = ''));
    await delay(450);
    assert.deepEqual(await p.evaluate(() => presses), []);
    await p.locator('#chat').blur();
    await p.waitForFunction(() => presses.length === 1, null, { timeout: 6500 });
    await delay(650);
    console.log('Split', await p.evaluate(() => presses));
    assert.equal(await p.evaluate(() => presses.length), 1);
    await p.keyboard.press('F8');
    const greenPieces = await p.evaluate(() => {
      const canvas = document.querySelector('#hampusse-state-rings');
      const ctx = canvas.getContext('2d');
      return [
        [510, 192],
        [640, 184],
      ].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[1]);
    });
    assert(
      greenPieces.every((g) => g > 160),
      greenPieces.join(','),
    );
    const controls = await bar.boundingBox();
    const opened = ctx.waitForEvent('page');
    await p.mouse.click(controls.x + controls.width / 2, controls.y + 60);
    const mate = await opened;
    await mate.waitForURL('https://play.gota.io/');
    await mate.waitForFunction(
      () => window.joins === 1 && document.getElementById('main').className === 'playing',
      null,
      { timeout: 8500 },
    );
    await mate.locator('#hampusse-state-rings').waitFor();
    await mate.waitForFunction(() => !document.getElementById('popup-party').hidden, null, {
      timeout: 9000,
    });
    await delay(800);
    assert.equal(await mate.evaluate(() => accepted), 0);
    await mate.evaluate(() => (document.getElementById('popup-party').dataset.senderId = '500'));
    await mate.waitForFunction(() => accepted === 1);
    assert.equal(await p.evaluate(() => invited), 1);
    const map = p.locator('[data-widget=radar] header');
    await map.filter({ hasText: '2 views' }).waitFor();
    await p.screenshot({ path: 'test-results/shared.png' });
    await mate.evaluate(() => (document.querySelector('#pMode span').textContent = ''));
    await mate.waitForFunction(() => window.moves > 2);
    await p.keyboard.press('F8');
    await delay(350);
    const stopped = await mate.evaluate(() => window.moves);
    await delay(450);
    assert.equal(await mate.evaluate(() => window.moves), stopped);
    await mate.evaluate(() => (document.querySelector('#pServer span').textContent = 'Another'));
    await map.filter({ hasText: '2 views' }).waitFor({ state: 'hidden' });
    console.log(
      'Party passed: server, play, targeted invite, wrong sender ignored, accepted, merged radar and lobby change.',
    );
    await mate.close();
    await delay(1000);
    const scoutWindow = ctx.waitForEvent('page');
    await p.mouse.click(controls.x + controls.width / 2 + 74, controls.y + 60);
    const scout = await scoutWindow;
    await scout.waitForURL('https://play.gota.io/');
    await scout.waitForFunction(() => window.scouting === true);
    await scout.keyboard.press('F2');
    await map.filter({ hasText: '2 views' }).waitFor();
    assert.deepEqual(await scout.evaluate(() => presses), []);
    assert.equal(await scout.evaluate(() => window.accepted), 0);
    await scout.goto('https://play.gota.io/again');
    await delay(1050);
    assert.equal(await scout.locator('#hampusse-state-rings').count(), 0);
    await map.filter({ hasText: '2 views' }).waitFor({ state: 'hidden' });
    console.log('Scout spectated, stayed manual and detached on navigation. F8 stopped teammate.');
    await scout.close();
    await delay(1000);
    const dock = await bar.boundingBox();
    await players[0].mouse.click(dock.x + dock.width / 2 + 29, dock.y + 19);
    for (let i = 0; i < 30 && !(await players[1].evaluate(() => !document.hidden)); i++)
      await delay(60);
    assert(await players[1].evaluate(() => !document.hidden));
    await popup.bringToFront();
    await popup.locator('#connect').click();
    await bar.waitFor({ state: 'detached' });
    assert.equal(await popup.locator('#state').innerText(), 'Optional');
    console.log('Chrome and Windows connected, switched game tabs and disconnected.');
  } catch (e) {
    for (const [i, p] of ctx.pages().entries())
      await p
        .screenshot({ path: 'test-results/failed-' + i + '.png', timeout: 1500 })
        .catch(() => {});
    throw e;
  } finally {
    await ctx.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
