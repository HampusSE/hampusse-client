# HampusSE Client

I wanted to move the minimap and keep an eye on my other Gota.io tabs without leaving Chrome.

[Watch the 11-second HUD demo](docs/demo.mp4) · Simulated match

## Try it in Chrome

1. Download `HampusSE-Chrome.zip` from [Releases](https://github.com/HampusSE/hampusse-client/releases) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, then **Load unpacked** and select the folder containing `manifest.json`. If you cloned this repo, select `extension`.
3. Open or reload [Gota.io](https://play.gota.io/). Pick a preset in the extension, then click **Layout** during a match. Drag a header to move a widget or its bottom right corner to resize it.

## Optional Windows companion

Install `HampusSE-Companion-Setup.exe` from the same release. Click **Connect** in the extension and allow the Windows connection. The installer is unsigned.

Open up to four game tabs in one Chrome profile. Click a tab in the game or a row in the pinned stats window to switch. Closing the window ends the session and clears peak mass.

Tabs share a login. This version uses the game's own minimap and doesn't automate play or party invites.

[Build and test](docs/build.md) · [Privacy](extension/privacy.html) · [MIT](LICENSE)

Unofficial project by HampusSE.
