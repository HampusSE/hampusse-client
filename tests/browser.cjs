const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const fixture = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#10120f;color:white;font:16px system-ui}
#main{position:absolute}#canvas{position:absolute;inset:0}#watermark{position:absolute;bottom:20px;right:24px;color:#abb2a0;font-size:12px}
#chat-panel{position:absolute;bottom:20px;left:20px;width:300px;padding:12px}
</style><body><div id="mount"></div><script>
window.mount=()=>{
document.querySelector('#mount').innerHTML='<canvas id="canvas" width="1280" height="800"></canvas><div id="watermark">Simulated match</div><div id="score-panel"><div id="pMass"><span>24 610</span></div><div id="pCells"><span>2/16</span></div><div id="pPing"><span>36 ms</span></div><div id="pFps"><span>144</span></div></div><div id="leaderboard-panel"><canvas width="200" height="180" id="leaderboard-canvas"></canvas></div><div id="minimap-panel"><canvas id="minimap-canvas" width="256" height="256"></canvas></div><div id="main" class="main" hidden><div class="main-panel-wrapper"><div class="main-content"><div class="main-top"></div><button id="btn-play">Play</button><button class="bottom-btn" onclick="document.getElementById(&quot;main-options&quot;).hidden=false">Options</button></div><div id="main-right"><div id="main-servers">Servers</div><div id="main-options" hidden><div class="options-container"><input class="options-search-input" placeholder="Search"><label><input id="names" type="checkbox">Names</label></div></div></div></div></div>';
const ctx=id=>document.getElementById(id).getContext('2d');
const circle=(ctx,x,y,r,color)=>{ctx.beginPath();ctx.fillStyle=color;ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()};
const map=ctx('minimap-canvas');
map.strokeStyle='#373e32';for(let i=0;i<5;i++)for(let j=0;j<5;j++)map.strokeRect(i*51,j*51,51,51);
circle(map,124,165,7,'#e2ee78');circle(map,128,165,4,'#e2ee78');
const board=ctx('leaderboard-canvas');board.font='15px system-ui';
['01   North','02   Aspen','03   HampusSE','04   Saffron','05   Moss','06   River'].forEach((t,i)=>{board.fillStyle=i===2?'#e2ee78':'#cbd0c2';board.fillText(t,8,20+26*i)});
const field=ctx('canvas');
field.fillStyle='#10130f';field.fillRect(0,0,1280,800);
for(let i=1;i<110;i++) circle(field,(i*2137)%1280,(i*i*113)%800,2+i%3,['#3d4c30','#564235','#343d46'][i%3]);
for(const [x,y,r,bg,fg,title] of [[304,511,79,'#344358','#9abde5','River'],[727,364,118,'#373f26','#e2ee78','HampusSE'],[556,456,71,'#373f26','#e2ee78','HampusSE'],[933,543,48,'#543b2b','#ecaf76','Moss']]){
circle(field,x,y,r,fg);circle(field,x,y,r-3,bg);field.fillStyle=fg;field.font='600 '+Math.round(r*.19+4)+'px system-ui';field.textAlign='center';field.fillText(title,x,y+6)}
};
</script>`;
async function run() {
  const ext = path.resolve('extension');
  const results = path.resolve('test-results');
  fs.mkdirSync(results, { recursive: true });
  const ctx = await chromium.launchPersistentContext(
    fs.mkdtempSync(path.join(results, 'profile-')),
    {
      channel: 'chromium',
      executablePath: process.env.CHROMIUM || chromium.executablePath(),
      headless: true,
      viewport: { width: 1280, height: 800 },
      args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
    },
  );
  try {
    const { nativeAction } = require('../extension/team-setup.mjs');
    const invite = await ctx.newPage();
    await invite.setContent(
      '<div id="pId"><span>28</span></div><div id="pServer"><span>Beta2</span></div><div id="popup-party"><p id="popup-party-text">Captain has invited you to a party.</p><button id="btn-accept" onclick="window.accepted=true">Accept</button></div><canvas hidden id="party-canvas"></canvas>',
    );
    const accept = (options = {}) =>
      invite.evaluate(
        '(' +
          nativeAction.toString() +
          ')("accept",' +
          JSON.stringify({
            sent: true,
            sentAt: Date.now(),
            id: 28,
            other: 12,
            server: 'Beta2',
            leader: 'Captain',
            ...options,
          }) +
          ')',
      );
    for (const options of [
      { leader: 'Other' },
      { sent: false },
      { sentAt: Date.now() - 4000 },
      { other: 28 },
    ])
      assert.equal(await accept(options), false);
    await invite.locator('#popup-party').evaluate((p) => (p.dataset.senderId = '11'));
    assert.equal(await accept(), false);
    await invite.locator('#popup-party').evaluate((p) => delete p.dataset.senderId);
    assert.equal(await invite.evaluate(() => !!window.accepted), false);
    assert.equal(await accept(), true);
    assert.equal(await invite.evaluate(() => window.accepted), true);
    await invite.close();
    const errors = [];
    ctx.on('weberror', (err) => errors.push(err.error().message));
    await ctx.route('https://play.gota.io/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: fixture }),
    );
    const worker =
      ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 6000 }));
    const id = new URL(worker.url()).hostname;
    const game = ctx.pages()[0];
    game.setDefaultTimeout(4000);
    await game.goto('https://play.gota.io/');
    assert.equal(await game.locator('#hampusse-hud').count(), 0);
    await game.evaluate(() => mount());
    await game.locator('#mass-value').filter({ hasText: '24 610' }).waitFor();
    assert(await game.evaluate(() => window.HampusHud === undefined && !window.hampusseHUD));
    const popup = await ctx.newPage();
    popup.setDefaultTimeout(4000);
    await popup.goto('chrome-extension://' + id + '/popup.html');
    await popup.locator('#theme:checked').waitFor();
    await popup.screenshot({
      path: 'test-results/popup.png',
      clip: await popup.locator('body').boundingBox(),
    });
    await popup.locator('#theme').uncheck();
    await game.waitForFunction(() => !document.documentElement.classList.contains('hse-theme'));
    await popup.locator('#theme').check();
    await game.evaluate(() => (document.querySelector('#main').hidden = false));
    await game.waitForFunction(
      () =>
        getComputedStyle(document.getElementById('btn-play')).backgroundColor ===
        'rgb(222, 247, 139)',
    );
    await game.bringToFront();
    for (const width of [1280, 680]) {
      await game.setViewportSize({ width, height: 800 });
      await game.getByText('Options', { exact: true }).click();
      await game.locator('.options-search-input').fill('names');
      await game.locator('#names').click();
      assert.equal(await game.locator('#names').isChecked(), width === 1280);
    }
    await game.setViewportSize({ width: 1280, height: 800 });
    await game.evaluate(() => (document.querySelector('#main').hidden = true));
    await popup.locator('#hud').uncheck();
    await game.locator('#hampusse-hud').waitFor({ state: 'hidden' });
    await popup.locator('#hud').check();
    await popup.locator('#ads').check();
    await game.waitForFunction(() => document.documentElement.classList.contains('hse-ads'));
    assert.deepEqual(
      await worker.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets()),
      ['game_ads'],
    );
    await popup.locator('#ads').uncheck();
    await popup.getByText('Competitive').click();
    await game.bringToFront();
    await game.locator('#edit').click();
    await game.locator('#fps-value').filter({ hasText: '144' }).waitFor();
    await delay(400);
    await game.screenshot({ path: 'test-results/layout.png' });
    const widget = game.locator('[data-widget=mass]');
    const start = await widget.boundingBox();
    await widget.locator('header').press('ArrowRight');
    await game.locator('#undo:enabled').waitFor();
    assert((await widget.boundingBox()).x > start.x + 6);
    await game.locator('#undo').click();
    assert(Math.abs((await widget.boundingBox()).x - start.x) < 2);
    await widget.locator('header').press('Shift+ArrowRight');
    assert((await widget.boundingBox()).width > start.width + 6);
    await game.locator('#undo').click();
    assert.equal((await widget.boundingBox()).width, start.width);
    await game.mouse.move(start.x + 24, start.y + 15);
    await game.mouse.down();
    await game.mouse.move(170, 165, { steps: 10 });
    await game.mouse.up();
    await game.locator('#status').filter({ hasText: 'Layout saved' }).waitFor();
    const after = await widget.boundingBox();
    assert(after.x > 95);
    const download = game.waitForEvent('download');
    await game.locator('#save').click();
    const saved = await download;
    const preset = JSON.parse(fs.readFileSync(await saved.path(), 'utf8'));
    assert(preset.widgets.mass.x > 0);
    const file = game.waitForEvent('filechooser');
    await game.locator('#load').click();
    await (
      await file
    ).setFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await game.locator('#status').filter({ hasText: 'Invalid' }).waitFor();
    await popup.getByText('Minimal').click();
    await game.locator('[data-widget=telemetry]').waitFor({ state: 'hidden' });
    const restore = game.waitForEvent('filechooser');
    await game.locator('#load').click();
    await (
      await restore
    ).setFiles({
      name: 'layout.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(preset)),
    });
    await game.locator('#status').filter({ hasText: 'Preset imported' }).waitFor();
    await game.reload();
    await game.evaluate(() => mount());
    await game.locator('#mass-value').waitFor();
    assert(Math.abs((await widget.boundingBox()).x - after.x) < 2);
    const stats = await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: 'https://play.gota.io/*' });
      return chrome.tabs.sendMessage(tab.id, { type: 'stats' });
    });
    assert.deepEqual(stats, { mass: 24610, pieces: 2, fps: 144, ping: 36 });
    assert.equal(
      await popup.locator('#download').getAttribute('href'),
      'https://github.com/HampusSE/hampusse-client/releases',
    );
    assert.equal(
      await worker.evaluate(() =>
        chrome.permissions.contains({ permissions: ['nativeMessaging'] }),
      ),
      false,
    );
    const other = await ctx.newPage();
    await other.goto('https://play.gota.io/');
    await other.evaluate(() => mount());
    await other.locator('#mass-value').waitFor();
    await worker.evaluate(async () => {
      const tabs = (await chrome.tabs.query({ url: 'https://play.gota.io/*' })).sort(
        (a, b) => a.id - b.id,
      );
      await chrome.tabs.sendMessage(tabs[0].id, {
        type: 'dock',
        views: [
          { mass: 24610, key: 1 },
          { mass: 7000, key: 2 },
        ],
        self: 0,
      });
    });
    await game.bringToFront();
    await game.waitForFunction(() => document.querySelector('#hse-dock'));
    await popup.getByText('Competitive').click();
    await game.bringToFront();
    await worker.evaluate(async () => {
      const [tab] = (await chrome.tabs.query({ url: 'https://play.gota.io/*' })).sort(
        (a, b) => a.id - b.id,
      );
      await chrome.tabs.sendMessage(tab.id, {
        type: 'match',
        linked: true,
        auto: true,
        rings: true,
        leader: true,
        role: 'player',
        tile: true,
        label: 'Covering return',
        team: 'P2 · Passing mass',
        details: {
          index: 1,
          mode: 'Beta2',
          plan: 'Covering return',
          keys: { 1: 'SPACE', 3: 'R' },
          recent: [],
        },
        radar: {
          sources: 2,
          bounds: { minX: 0, maxX: 2000, minY: 0, maxY: 2000 },
          cells: [
            { x: 1000, y: 1100, radius: 103, relation: 'self' },
            { x: 835, y: 1230, radius: 55, relation: 'self' },
            { x: 480, y: 720, radius: 62, relation: 'ally' },
            { x: 1520, y: 1530, radius: 140, relation: 'other', motion: { vx: -330, vy: -490 } },
            { x: 1400, y: 535, radius: 38, kind: 'virus', relation: 'other' },
          ].map((c) => ({ current: true, age: 0, ...c })),
        },
      });
    });
    const controls = game.locator('#hse-dock');
    for (const width of [1280, 600, 390]) {
      await game.setViewportSize({ width, height: 800 });
      await delay(350);
      const bar = await controls.boundingBox(),
        mass = await widget.boundingBox();
      assert(bar && bar.x >= 0 && bar.x + bar.width <= width, 'dock stays in viewport');
      assert(mass.x + mass.width <= bar.x || mass.y >= bar.y + bar.height, 'mass clears dock');
      const boxes = await game
        .locator('[data-widget]')
        .evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().toJSON()));
      for (const [index, b] of boxes.entries())
        for (const other of boxes.slice(index + 1))
          assert(
            b.right <= other.left ||
              b.left >= other.right ||
              b.bottom <= other.top ||
              b.top >= other.bottom,
            'widgets overlap at ' + width,
          );
      assert(bar.height < 142, 'keep active play visible');
      await game.screenshot({
        path: 'test-results/views-' + width + '.png',
        animations: 'disabled',
      });
    }
    await game.setViewportSize({ width: 1280, height: 800 });
    await game.screenshot({ path: 'test-results/views.png', animations: 'disabled' });
    await worker.evaluate(async () => {
      const tabs = (await chrome.tabs.query({ url: 'https://play.gota.io/*' })).sort(
        (a, b) => a.id - b.id,
      );
      await chrome.tabs.sendMessage(tabs[0].id, { type: 'dock', views: [] });
    });
    assert.equal(await game.locator('#hse-dock').count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      'Chrome passed:',
      id,
      'game mount, popup, theme, HUD, ad rules, drag, persistence, export, invalid import and local stats.',
    );
  } finally {
    await ctx.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
