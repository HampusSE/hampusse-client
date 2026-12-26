# HampusSE Client privacy

HampusSE Client is an unofficial extension for play.gota.io. The extension and Windows companion have no analytics, accounts or tracking servers.

## In Chrome

The extension reads the game’s visible HUD and displays the native minimap, leaderboard and stats in movable widgets. It saves your theme, layout and ad filter choices in local browser storage. JSON layout files contain only widget positions, sizes and visibility. To clear your settings, remove the extension.

Auto memory stores aggregate split results in the local browser profile. It groups them by game mode, solo or team play, range, type of attack and number of splits. It saves no names, player IDs, game recordings or chat messages. This memory stays between sessions until you select Reset memory in the extension popup or remove the extension.

## Optional Windows companion

When you click Connect and grant native messaging access, the Windows companion gets a temporary number, mass, piece count, FPS, ping, tracked cell count and control state for up to four Gota.io tabs. It can switch views, toggle Auto and stop all players. The dashboard stores these values and peak mass in memory until you disconnect.

## Linked games

The browser’s debugger permission is broad. This build only attaches to play.gota.io after you choose Link game or add a teammate or scout. Your browser displays a debugging notice. Tracking reads the game scene, camera, update events and cell data from the game's local WebAssembly memory. The extension compares server and player IDs and party membership in memory. It shares radar observations between linked views of the same lobby. Large cell markers fade over three seconds.

Auto checks mouse movement in the game to separate your cursor from its steering commands. It sends mouse movements, split key presses and W to eject mass to the linked game. It can steer in the background, use the configured respawn key in Beta2 and split towards a confirmed partner to pass mass. In Beta2, a new teammate far from the main player can give up starter mass to try spawning closer.

While linked, the extension checks new game chat rows locally for system idle warnings and idle disconnects. Only the type of notice goes to the extension worker.

Adding a teammate can select a server, start play, exchange a party code or send /invite with a player ID through the game chat. The extension checks whether the chat box already has a draft and leaves it alone if it does. It compares the invitation with P1’s ID or nickname in memory before accepting. Adding a scout selects a server and starts spectating. Code and player IDs stay in your browser and the game. The Windows dashboard receives no party code, chat, nickname, cookie or page URL.

Only the game receives game commands and party invitations. The developer does not receive or sell player data, use it for advertising or share it for credit decisions.

F8 stops Auto and pending team setup. HUD only on P1 detaches the debugger from all games. Disconnect or close the dashboard to end the session. GitHub only opens when you follow a link. Gota.io and GitHub handle visits under their own privacy policies.

[Contact HampusSE on GitHub](https://github.com/HampusSE/hampusse-client/issues)

The Recent plays panel holds up to four Auto inputs and their observed results in memory for the active player. Switching Auto off or unlinking clears them. The panel does not store a recording.
