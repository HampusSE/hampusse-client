# HampusSE Client

I started this because I wanted to move the minimap in Gota.io. Now I can see what’s happening in my other windows too.

**[Download for Chrome and Brave](https://github.com/HampusSE/hampusse-client/releases/download/v0.2.6/HampusSE-Chrome.zip)** · [HUD demo](docs/demo.mp4) (simulated)

## Install

1. Extract the ZIP somewhere you’ll keep it.
2. Open `chrome://extensions` or `brave://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the folder with `manifest.json` in it.
4. Reload [Gota.io](https://play.gota.io/) and click **Layout** to move or resize the HUD.

The unlisted Chrome Web Store version is awaiting review. You can install the ZIP now.

## Play across windows

The [Windows companion](https://github.com/HampusSE/hampusse-client/releases/download/v0.2.6/HampusSE-Companion-Setup.exe) adds cell rings, shared radar, party setup and Auto. The installer is unsigned. You can also [build it yourself](docs/build.md).

Install it, click **Connect** in the extension, then **Link game** in Gota.io. Pick **Teammate** for a second player or **Scout** to spectate. **F2** toggles Auto for one player. **F8** stops Auto for everyone.

The extension requests debugger access to read game state and send inputs in linked games. Use these features only where permitted.

[Playing with a teammate](docs/playing.md) · [Privacy](docs/privacy.md) · [Checksums](https://github.com/HampusSE/hampusse-client/releases/download/v0.2.6/SHA256SUMS.txt) · [MIT](LICENSE)

Unofficial project by HampusSE.
