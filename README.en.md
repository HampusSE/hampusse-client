# HampusSE Client for Gota.io

[Svenska](README.md) · **English**

HampusSE Client is a browser extension for Gota.io that lets you customize the HUD in Chrome and Brave. You can move and resize the minimap, leaderboard and stats panel. The optional Windows companion lets you link multiple game windows and share radar data between them.

**[Download for Chrome and Brave](https://github.com/HampusSE/hampusse-client/releases/latest/download/HampusSE-Chrome.zip)** · [Link two windows](#link-two-windows) · [Latest release](https://github.com/HampusSE/hampusse-client/releases/latest)

![Editing the HUD and checking recent plays in two linked windows during a simulated match](docs/hud.gif)

## Install the extension and customize the HUD

The extension saves your layout locally in your browser.

1. Extract the ZIP somewhere you’ll keep it.
2. Open `chrome://extensions` or `brave://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Reload [Gota.io](https://play.gota.io/). Click **Layout**, drag the minimap where you want it and click **Done**.

For finer control, press **Tab** in **Layout** until the minimap header has focus. Use the arrow keys to move it or hold **Shift** and use the arrows to resize it. **Undo** restores the last edit until you close **Layout**.

To update, replace the files in the same folder, click **Reload** on the extensions page and refresh your game tabs.

## Link two windows

The optional Windows companion adds shared radar, cell rings and **Auto**. [Download the companion](https://github.com/HampusSE/hampusse-client/releases/latest/download/HampusSE-Companion-Setup.exe) or [build it yourself](docs/build.md#windows). The installer is unsigned.

The extension needs the browser’s debugger permission to read game state and send inputs in linked windows. Use these features only where permitted.

1. Click **Connect** in the extension, then **Link game** in Gota.io.
2. Choose **Teammate** to open a second window and try to join your party with another player. Choose **Scout** to spectate instead.
3. Click the pulse icon to open **Recent plays**. **Sent** means the browser received the input. **Unconfirmed** means the client couldn’t verify the outcome in time.

**F2** toggles Auto for the current player. **F8** stops Auto for everyone and cancels pending team setup. Choose **HUD only** in the main window to detach the debugger from all games.

## How Auto uses previous results

Auto tracks hits and misses by split type. After three confirmed attempts of the same type, the results start influencing how Auto ranks targets. Recent results carry more weight. Safety checks always run first.

Results stay in your browser profile. Beta2, FFA, Duel and High cap have separate records. Open **Auto memory** in the extension to see the count. Choose **Reset memory** to clear it.

[Playing with a teammate](docs/playing.md) · [Split simulator](docs/build.md#split-simulator) · [Privacy](docs/privacy.md) · [Checksums](https://github.com/HampusSE/hampusse-client/releases/latest/download/SHA256SUMS.txt) · [MIT license](LICENSE)
