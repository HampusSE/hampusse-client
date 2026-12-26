# HampusSE Client

I wanted to move the minimap in Gota.io. That turned into a custom HUD and a way to keep an eye on two games at once.

**[Download for Chrome and Brave](https://github.com/HampusSE/hampusse-client/releases/latest/download/HampusSE-Chrome.zip)** · [Windows companion](https://github.com/HampusSE/hampusse-client/releases/latest/download/HampusSE-Companion-Setup.exe) · [What's new](https://github.com/HampusSE/hampusse-client/releases/latest)

![Editing the HUD and checking recent plays with two linked windows in a simulated match](docs/hud.gif)

## Set up the HUD

1. Extract the ZIP somewhere you’ll keep it.
2. Open `chrome://extensions` or `brave://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Reload [Gota.io](https://play.gota.io/). Click **Layout** to move or resize a widget, then **Done**.

Updating? Replace the files in the same folder, click **Reload** on the extension and refresh your game tabs.

## Play across windows

The optional [Windows companion](https://github.com/HampusSE/hampusse-client/releases/latest/download/HampusSE-Companion-Setup.exe) adds cell rings, shared radar, party setup and Auto. The installer is unsigned. You can [build it yourself](docs/build.md).

Click **Connect** in the extension, then **Link game** in Gota.io. Choose **Teammate** for another player or **Scout** to spectate. The pulse icon shows recent inputs and which ones the game confirmed.

**F2** toggles Auto for the current player. **F8** stops it for everyone.

## Auto memory

Auto keeps a small record of the splits it can verify. After three clear results for a particular kind of shot, it starts adjusting how it ranks similar targets. Beta2, FFA, Duel and High cap have separate records. More recent outcomes carry more weight. The safety checks still run first.

Open the extension and expand **Auto memory** to check the count or reset it. Results stay in the current browser profile. [How to run the simulator](docs/build.md#split-simulator)

The extension requests debugger access to read game state and send inputs in linked games. Use these features only where permitted. The demo uses a simulated match.

[Playing with a teammate](docs/playing.md) · [Privacy](docs/privacy.md) · [Checksums](https://github.com/HampusSE/hampusse-client/releases/latest/download/SHA256SUMS.txt) · [MIT](LICENSE)
