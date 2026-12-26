const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const files = [
  'manifest.json',
  'decision/bursts.mjs',
  'decision/driver.mjs',
  'decision/handoff.mjs',
  'decision/learning.mjs',
  'decision/mode.mjs',
  'decision/pilot.mjs',
  'decision/rotation.mjs',
  'decision/spawn.mjs',
  'decision/target.mjs',
  'decision/team.mjs',
  'match.mjs',
  'team-setup.mjs',
  'tracking/cell-store.mjs',
  'tracking/map-calibration.mjs',
  'tracking/memory-ownership.mjs',
  'tracking/ownership-bridge.mjs',
  'tracking/pixi-adapter.mjs',
  'tracking/radar-store.mjs',
  'tracking/scene.mjs',
  'tracking/session.mjs',

  'popup.html',
  'popup.css',
  'popup.js',
  'worker.js',
  'dock.js',
  'game.js',
  'steering.js',
  'theme.css',
  'presets.js',
  'runtime.js',
  'privacy.html',
  'game-ads.json',
  'icon16.png',
  'icon32.png',
  'icon48.png',
  'icon128.png',
];
const src = path.resolve('extension');
const out = path.resolve('dist');
fs.mkdirSync(out, { recursive: true });
const manifest = require('../extension/manifest.json');
const zip = path.join(out, 'HampusSE-Client-' + manifest.version + '.zip');
const staging = fs.mkdtempSync(path.resolve('dist/package-'));
for (const file of files) {
  const dst = path.join(staging, file);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(path.join(src, file), dst);
}
archive(path.join(out, 'HampusSE-Chrome.zip'));
delete manifest.key;
fs.writeFileSync(path.join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2));
archive(zip);
function archive(zip) {
  fs.rmSync(zip, { force: true });
  if (process.platform === 'win32')
    execFileSync('tar.exe', ['-a', '-cf', zip, ...files], { cwd: staging });
  else execFileSync('zip', ['-q', zip, ...files], { cwd: staging });
  console.log(zip);
}
for (const file of files) fs.unlinkSync(path.join(staging, file));
for (const name of ['decision', 'tracking']) fs.rmdirSync(path.join(staging, name));
fs.rmdirSync(staging);
