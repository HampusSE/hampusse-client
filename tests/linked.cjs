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
  const uiFile = path.join(ext, 'dock.js');
  fs.writeFileSync(
    uiFile,
    fs.readFileSync(uiFile, 'utf8').replace(/mode:\s*'closed'/, "mode: 'open'"),
  );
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
    const button = (page, action) => page.locator('#hse-dock [data-id="' + action + '"]');
    const auto = (page, on) =>
      button(page, 'toggle')
        .filter({ hasText: on ? 'Auto on' : 'Auto off' })
        .waitFor();
    await button(p, 'link').click();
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
    await auto(p, true);
    await p.mouse.move(42, 443);
    assert.equal(await p.evaluate(() => manualMoves), 0);
    await p.keyboard.press('F2');
    await auto(p, false);
    await p.mouse.move(45, 443);
    assert.equal(await p.evaluate(() => manualMoves), 1);
    await button(p, 'toggle').click();
    await auto(p, true);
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
    await auto(p, false);
    await p.mouse.move(50, 443);
    assert.equal(await p.evaluate(() => manualMoves), 2);
    const opened = ctx.waitForEvent('page');
    await button(p, 'mate').click();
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
    await mate.evaluate(
      () => (document.getElementById('popup-party-text').dataset.senderId = '500'),
    );
    await mate.waitForFunction(() => accepted === 1);
    assert.equal(await p.evaluate(() => invited), 1);
    const map = p.locator('[data-widget=radar] header');
    await map.filter({ hasText: '2 views' }).waitFor();
    await p.screenshot({ path: 'test-results/shared.png' });
    await button(mate, 'style').filter({ hasText: 'Teammate' }).waitFor();
    assert.equal(await button(p, 'style').isVisible(), false);
    await button(mate, 'style').click();
    await button(mate, 'style').filter({ hasText: 'Regular' }).waitFor();
    await button(mate, 'style').click();
    await button(mate, 'style').filter({ hasText: 'Teammate' }).waitFor();
    await mate
      .locator('#hse-dock nav button[aria-current="true"]')
      .filter({ hasText: 'P2' })
      .waitFor({ timeout: 5000 });
    const mateDock = mate.locator('#hse-dock');
    await mateDock.locator('.fold').click();
    assert.equal(await button(mate, 'style').isVisible(), false);
    assert(await button(mate, 'toggle').isVisible());
    await mateDock.locator('.fold').click();
    await mate.screenshot({ path: 'test-results/teammate-mode.png' });
    console.log('P2 switched between Teammate and Regular without changing Auto.');
    await auto(mate, false);
    await button(p, 'toggle').click();
    await auto(p, true);
    await auto(mate, false);
    await button(p, 'toggle').click();
    await auto(p, false);
    await button(mate, 'toggle').click();
    await auto(mate, true);
    await mate.evaluate(() => (document.querySelector('#pMode span').textContent = ''));
    await mate.waitForFunction(() => window.moves > 2);
    await p.bringToFront();
    // Simulate the renderer pausing animation frames while packets keep arriving.
    await mate.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      window.nativeFrame = window.requestAnimationFrame;
      window.requestAnimationFrame = () => 0;
      window.baseline = window.moves;
    });
    await mate.waitForFunction(() => window.moves > window.baseline + 5, null, { polling: 60 });
    await mate.evaluate(() => (window.freeze = true));
    await delay(550);
    const frozen = await mate.evaluate(() => window.moves);
    await delay(400);
    assert.equal(await mate.evaluate(() => window.moves), frozen);
    await mate.evaluate(() => (window.freeze = false));
    await mate.waitForFunction((n) => window.moves > n, frozen, { polling: 60 });
    console.log(
      'Unfocused player kept moving with painting suspended, paused on stale packets and resumed.',
    );
    await mate.evaluate(() => {
      delete document.hidden;
      window.requestAnimationFrame = window.nativeFrame;
    });
    await p.evaluate(() => window.preparePass());
    await mate.evaluate(() => window.preparePass());
    await mate.waitForFunction(() => window.presses.length > 0, null, { polling: 50 });
    assert.deepEqual(await mate.evaluate(() => presses), [[510, 263]]);
    assert.deepEqual(await p.evaluate(() => presses), []);
    console.log(
      'Unfocused support split towards the verified manual player after visibility returned.',
    );

    await delay(120);
    await auto(mate, true);
    assert.notEqual(await mate.evaluate(() => document.activeElement?.id), 'hse-dock');
    await p.keyboard.press('F8');
    await delay(350);
    const stopped = await mate.evaluate(() => window.moves);
    await delay(450);
    assert.equal(await mate.evaluate(() => window.moves), stopped);
    await Promise.all([p, mate].map((page) => page.evaluate(() => window.prepareFour())));
    await auto(mate, false);
    await button(mate, 'toggle').click();
    await auto(mate, true);
    await button(p, 'toggle').click();
    await auto(p, true);
    await p.waitForFunction(() => window.presses.length > 0, null, { polling: 50 });
    await bar.locator('output').filter({ hasText: 'P1 passed mass' }).waitFor();
    assert.deepEqual(await p.evaluate(() => presses[0]), [800, 263]);
    assert.deepEqual(await mate.evaluate(() => presses), []);
    console.log('Four-piece P1 transfer confirmed by matching P2 gain, without a return split.');
    await p.keyboard.press('F8');
    await auto(mate, false);
    await auto(p, false);
    for (const page of [p, mate])
      await page.evaluate(() => (document.querySelector('#pCells span').textContent = '0/384'));
    await delay(350);
    await Promise.all([p, mate].map((page) => page.evaluate(() => window.prepareOpening())));
    await delay(400);
    await button(mate, 'toggle').click();
    await auto(mate, true);
    await button(p, 'toggle').click();
    await auto(p, true);
    await mate.waitForFunction(() => presses.length >= 4, null, { polling: 50 });
    await delay(550);
    assert.deepEqual(await mate.evaluate(() => presses), Array(4).fill([510, 263]));
    assert.deepEqual(await p.evaluate(() => presses), []);
    const duration = await mate.evaluate(() => Math.round(times[3] - times[0]));
    assert(duration < 1000, 'Four-tap opening took ' + duration + ' ms');
    console.log(
      'Opening: four confirmed P2 taps in ' + duration + ' ms and stopped at the split floor.',
    );
    await Promise.all([p, mate].map((page) => page.evaluate(() => window.finishOpening())));
    await mate
      .waitForFunction(() => presses.length >= 8, null, { timeout: 5500, polling: 50 })
      .catch(async (e) => {
        console.log(
          await mate.evaluate(() => [
            window.respawnDelay,
            presses,
            times,
            document.body.innerText.slice(-450),
          ]),
        );
        throw e;
      });
    const restart = await mate.evaluate(() => [window.respawnDelay, times[4] - window.diedAt]);
    assert(restart[0] >= 450 && restart[1] > restart[0]);
    assert.deepEqual(await p.evaluate(() => presses), []);
    console.log('P2 respawned and resumed feeding after ' + Math.round(restart[1]) + ' ms.');
    await p.keyboard.press('F8');
    await auto(mate, false);
    await auto(p, false);
    await Promise.all([p, mate].map((page) => page.evaluate(() => window.prepareNative())));
    await delay(400);
    await button(mate, 'toggle').click();
    await auto(mate, true);
    await mate
      .waitForFunction(() => presses.length >= 1, null, { timeout: 4200, polling: 50 })
      .catch(async (e) => {
        console.log(
          await mate.evaluate(() => [
            nativeKeys,
            presses,
            document.querySelector('#hse-dock')?.shadowRoot?.querySelector('output')?.textContent,
          ]),
        );
        throw e;
      });
    await delay(300);
    assert.deepEqual(await mate.evaluate(() => nativeKeys), [
      ['KeyR', 82, [510, 263]],
      ['up', 82],
    ]);
    assert.deepEqual(await mate.evaluate(() => presses), [[510, 263]]);
    assert.deepEqual(await p.evaluate(() => [nativeKeys, presses]), [[], []]);
    console.log(
      'Crowded view: native R down/up, confirmed 8x catch, one Space follow-up, manual P1 untouched.',
    );
    await p.keyboard.press('F8');
    await auto(mate, false);
    await Promise.all([p, mate].map((page) => page.evaluate(() => window.prepareNativeAttack())));
    await delay(400);
    await button(p, 'toggle').click();
    await auto(p, true);
    await button(mate, 'toggle').click();
    await auto(mate, true);
    await p.waitForFunction(() => nativeKeys.length >= 2, null, { timeout: 4200, polling: 50 });
    await delay(250);
    assert.deepEqual(await p.evaluate(() => nativeKeys), [
      ['KeyR', 82, [986, 263]],
      ['up', 82],
    ]);
    assert.deepEqual(await mate.evaluate(() => [nativeKeys, presses]), [[], []]);
    assert.deepEqual(await p.evaluate(() => presses), []);
    await bar.locator('.inspect').click();
    await bar.locator('.events').filter({ hasText: 'R ×8' }).waitFor();
    assert.match(await bar.locator('.events').innerText(), /Attack/);
    await bar.locator('.keys').filter({ hasText: 'R' }).waitFor();
    await p.screenshot({ path: 'test-results/activity.png', animations: 'disabled' });
    await bar.locator('.inspect').click();
    assert.equal(await bar.locator('.details').isVisible(), false);
    console.log(
      'Triple attack with a distant unknown sprite. One R, no repeated split. Recent plays verified.',
    );
    await p.keyboard.press('F8');
    await auto(mate, false);
    await auto(p, false);
    await Promise.all([p, mate].map((page) => page.evaluate(() => window.prepareRelay())));
    await delay(400);
    await button(p, 'toggle').click();
    await auto(p, true);
    await button(mate, 'toggle').click();
    await auto(mate, true);
    await p
      .waitForFunction(() => presses.length >= 3, null, { timeout: 4800, polling: 50 })
      .catch(async (e) => {
        console.log(await p.evaluate(() => [presses, times, document.body.innerText.slice(-450)]));
        throw e;
      });
    const shots = await p.evaluate(() => [presses, times]);
    assert.deepEqual(shots[0], [
      [949, 263],
      [949, 263],
      [510, 263],
    ]);
    assert.deepEqual(await mate.evaluate(() => presses), []);
    console.log(
      'Linked P1 double and return pass in ' + Math.round(shots[1][2] - shots[1][0]) + ' ms.',
    );
    await p.keyboard.press('F8');
    await auto(mate, false);
    await auto(p, false);
    await Promise.all([p, mate].map((page) => page.evaluate(() => window.prepareBurst())));
    await delay(350);
    await button(mate, 'toggle').click();
    await auto(mate, true);
    await mate.waitForFunction(() => presses.length >= 2, null, { timeout: 5500, polling: 50 });
    await delay(950);
    assert.deepEqual(await mate.evaluate(() => presses), [
      [510, 263],
      [510, 263],
    ]);
    assert.deepEqual(await p.evaluate(() => presses), []);
    assert.equal(await p.locator('#pCells span').textContent(), '2/384');
    console.log(
      'Rapid feed: P2 split twice without waiting for a gain and stopped when manual P1 split.',
    );
    await p.keyboard.press('F8');
    await auto(mate, false);
    await Promise.all([p, mate].map((page) => page.evaluate(() => window.prepareFeed())));
    await mate.evaluate(() => (document.getElementById('kEject').textContent = 'Q'));
    await delay(350);
    await button(mate, 'toggle').click();
    await auto(mate, true);
    await delay(650);
    assert.deepEqual(await mate.evaluate(() => [feeds, presses]), [[], []]);
    await mate.evaluate(() => (document.getElementById('kEject').textContent = 'W'));
    await mate.waitForFunction(() => presses.length > 0, null, { timeout: 5500, polling: 50 });
    await p.keyboard.press('F8');
    await auto(mate, false);
    assert.deepEqual(await mate.evaluate(() => [feeds, releases, presses]), [
      [
        [510, 263],
        [510, 263],
        [510, 263],
      ],
      3,
      [[510, 263]],
    ]);
    assert.deepEqual(await p.evaluate(() => [feeds, presses]), [[], []]);
    console.log('P2 respected the rebound key, then sent W three times and Space to manual P1.');
    await mate.evaluate(() => (document.querySelector('#pServer span').textContent = 'Another'));
    await map.filter({ hasText: '2 views' }).waitFor({ state: 'hidden' });
    console.log(
      'Party passed: server, play, targeted invite, wrong sender ignored, accepted, merged radar and lobby change.',
    );
    await mate.close();
    await delay(1000);
    await p.keyboard.press('F2');
    await auto(p, true);
    const nextWindow = ctx.waitForEvent('page');
    await button(p, 'mate').click();
    const next = await nextWindow;
    await next.waitForURL('https://play.gota.io/');
    await auto(next, true);
    await p.keyboard.press('F2');
    await auto(p, false);
    await auto(next, true);
    const system = (message) =>
      next.evaluate((text) => {
        const row = document.querySelector('#chat-container tbody').insertRow();
        row.insertCell().textContent = text;
      }, message);
    await system('[All] player: [System] You will be kicked for being idle in 1 minute.');
    await delay(200);
    assert.doesNotMatch(await bar.locator('output').innerText(), /Idle warning/);
    await system('[System] You will be kicked for being idle in 1 minute.');
    await bar.locator('output').filter({ hasText: 'P2 · Idle warning' }).waitFor();
    await next.evaluate(() => (window.sim.readyState = 3));
    await auto(next, false);
    await system(
      '[System] You have been disconnected from the server. Reason: Kicked for being idle too long (1008)',
    );
    await bar
      .locator('output')
      .filter({ hasText: 'P2 · Disconnected · game reported inactivity' })
      .waitFor();
    assert(await button(next, 'toggle').isDisabled());
    console.log('P1 saw the simulated system warning. P2 released Auto after the socket closed.');
    await next.close();
    await p.keyboard.press('F2');
    await auto(p, true);
    const scoutWindow = ctx.waitForEvent('page');
    await button(p, 'scout').click();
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
    await p.evaluate(() => {
      const alert = document.createElement('div');
      alert.setAttribute('role', 'alert');
      alert.textContent = 'Disconnected for inactivity';
      document.body.append(alert);
      window.sim.readyState = 3;
    });
    await bar
      .locator('output')
      .filter({ hasText: /game reported inactivity · last aim [0-9]+s before close/ })
      .waitFor({ timeout: 4500 });
    await p.mouse.move(55, 443);
    assert.equal(await p.evaluate(() => manualMoves), 3);
    console.log('Closed game connection reported inactivity and released steering.');
    await button(p, 'unlink').click();
    await button(p, 'link').waitFor();
    await p.locator('#hampusse-state-rings').waitFor({ state: 'detached' });
    await p.mouse.move(60, 443);
    assert.equal(await p.evaluate(() => manualMoves), 4);
    await bar.locator('nav button').nth(1).click();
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
