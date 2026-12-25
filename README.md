# HampusSE Client

I wanted to move the minimap and see what was happening in my other Gota.io windows.

[Watch the HUD demo](docs/demo.mp4) · Simulated match

## Test build

Open `brave://extensions` or `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the `extension` folder. Reload [Gota.io](https://play.gota.io/). Click **Layout** to rearrange the HUD.

This build requests the browser’s debugger permission for tracking and game input. It attaches only when you link a game or add a teammate or scout.

## Windows companion

Build and install the [unsigned companion](docs/build.md). Click **Connect** in the extension and **Link game** in your main window.

- **F2** toggles Auto for that player. **F8** stops all players and cancels pending team setup.
- **+ Teammate** opens a second browser window, tries to join your server and party, and starts Auto for that player. You can keep playing manually.
- **+ Scout** opens a spectator window. Linked views of the same lobby share radar sightings. Move on both axes to calibrate the map.
- **Unlink** detaches tracking. Closing the dashboard ends the session.

Keep the player windows visible. They share your browser login and need distinct in-game IDs to pair. The client leaves ambiguous invites for you to check.

Use only where permitted. The tests simulate the Gota.io 3.9.2 renderer. Live compatibility is unverified.

[Build and test](docs/build.md) · [Privacy](extension/privacy.html) · [MIT](LICENSE)

Unofficial project by HampusSE.
