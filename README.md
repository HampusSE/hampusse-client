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

Windows share your browser login. Pairing needs distinct in-game IDs. P1 sends `/invite <player ID>` through an empty game chat. The players can be in different sectors. Use **Join P1** to retry from a secondary player. Check ambiguous invites yourself.

Use **Tile** to keep both games rendering. A hidden player can steer on fresh positions, but splits need a verified view. A stale feed pauses Auto.

In Beta2, P2 feeds a single-cell P1 at spawn and during quiet stretches. Split manually on P1 and P2 stays close for the return. When both players use Auto, a clean line can set up a pass into an attack. A fresh enemy split can interrupt the feed.

Both views must agree on the pieces and the lane must be clear. Each follow-up needs a matching loss and gain. Auto keeps a piece in play.

Use only where permitted. The tests simulate the Gota.io 3.9.2 renderer. I also tested joining a private party and sharing radar in Beta2 on Brave. Game updates can break tracking.

[Build and test](docs/build.md) · [Privacy](extension/privacy.html) · [MIT](LICENSE)

Unofficial project by HampusSE.
