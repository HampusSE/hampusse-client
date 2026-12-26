# Build and test

Use Node.js 24 and run these from the project root.

```sh
npm ci
npx playwright install chromium
npm test
npm run package
```

The browser tests load a local simulation of the game in a disposable profile. Set `CHROMIUM` to an existing Chrome for Testing executable to use that instead.

The two ZIPs in `dist` have different purposes. `HampusSE-Chrome.zip` keeps the public key for a stable unpacked ID. The versioned ZIP is for the Chrome Web Store. The store supplies its own key.

## Windows

Use 64-bit Windows with .NET Framework 4.8 and NSIS 3. Add the directory containing `makensis.exe` to PATH or pass its full path with `-MakeNSIS` to `tools/build.ps1`.

```powershell
npm run companion
npm run test:companion
npm run test:linked
npm run test:linked -- -Brave
```

The dashboard test checks the Windows controls without showing a window. The linked test temporarily registers a uniquely named native host for the current user. It pre-grants native messaging to a test copy of the extension, checks tracking and inputs against simulated game windows, then removes the registration. The fixture emulates the previously observed Gota.io 3.9.2 scene, ownership layout and account controls. Current game compatibility needs a live check.

The installer registers the host for the current Windows user. Google Chrome uses the Google\Chrome registry branch. Brave on Windows uses the Chromium branch. The Brave test requires Brave in Program Files. It only accepts the extension ID in `companion/host.json`. If you fork this under a different store ID, update that file, the origin check in `companion/Host.cs` and the public key in `extension/manifest.json`.

## Split simulator

Run `node tools/simulate-auto.cjs 9075384 100` on Node 24 for a repeatable comparison. Lower the last argument to 2 for a quick check.

Each trial gives the same moving targets to three versions of Auto. One has empty memory, one uses a saved snapshot, and one keeps updating. The simulator scores aim against a simple model of travel, delay and evasion. It includes a change in conditions to check whether the saved preference can become harmful. The mass columns measure captured area relative to starting area.

The simulator runs offline. It leaves browser storage untouched. A higher catch rate in these scenarios does not predict a live win rate.
