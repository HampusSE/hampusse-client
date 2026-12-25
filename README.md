# HampusSE Client

I wanted to move the minimap and see what was happening in my other Gota.io windows.

[Watch the HUD demo](docs/demo.mp4) · Simulated match

## Test build

Open `brave://extensions` or `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the `extension` folder. Reload [Gota.io](https://play.gota.io/). Click **Layout** to rearrange the HUD.

This build requests the browser’s debugger permission for tracking and game input. It attaches only when you link a game or add a teammate or scout.

## Windows companion

Build and install the [unsigned companion](docs/build.md). Click **Connect** in the extension and **Link game** in your main window.

- **F2** toggles Auto for just this player. The mouse stays free for the UI. **F8** stops all players and cancels pending setup.
- **Teammate** opens a second window, matches your server and tries to join your party. It copies your Auto setting once. For manual play with support, turn off Auto in P1 after opening a teammate.
- **Scout** spectates your server. Linked views of the same lobby share radar sightings. Move on both axes to calibrate the map.
- **HUD only** on P1 detaches tracking for everyone. Closing the dashboard ends the session.

Windows share your browser login. Pairing needs distinct in-game IDs. Move within sight for invitations if the game has no player row. Use **Join P1** to retry from a secondary player. Check ambiguous invites yourself.

Auto can keep playing in an unfocused window while the game sends fresh data. Suspended games pause. In supported modes a confirmed pair can pass mass by splitting toward the receiver. The client checks the gain before another pass and keeps a piece in play.

Use only where permitted. The tests simulate the Gota.io 3.9.2 renderer. Live compatibility is unverified.

[Build and test](docs/build.md) · [Privacy](extension/privacy.html) · [MIT](LICENSE)

Unofficial project by HampusSE.
