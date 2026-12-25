# Playing with a teammate

- **F2** toggles Auto for just this player. The mouse stays free for the UI. **F8** stops all players and cancels pending setup.
- **Teammate** opens a second window, matches your server and tries to join your party. It copies your Auto setting once. For manual play with support, leave Auto off on P1 and switch it on in P2.
- **Scout** spectates your server. Linked views of the same lobby share radar sightings. Move on both axes to calibrate the map.
- **HUD only** on P1 detaches tracking for everyone. Closing the dashboard ends the session.

Use the chevron to collapse the controls. Click the pulse icon for **Recent plays**. It shows the split bindings the game reports and the last four Auto inputs in this window. **Sent** means the browser received the input. A piece count or **Pass caught** needs a later game update. **Unconfirmed** means there was no matching observation in time. Switching Auto off clears the list.

In **Layout**, drag the widgets or press Tab to focus a widget header. Use the arrow keys to move it, Shift with arrows to resize, or Alt for single pixels. **Undo** restores the last edit until you close Layout. The HUD moves widgets clear of the dock on narrow windows without changing your saved positions.

On the shared map a dotted line connects your largest piece to the largest visible ally. Short arrows show recent movement of larger opponents. Diamonds are last sightings. The local view has no absolute sectors until the map is calibrated.

Windows share your browser login. Pairing needs distinct in-game IDs. P1 sends `/invite <player ID>` through an empty game chat. The players can be in different sectors. Use **Join P1** to retry from a secondary player. Check ambiguous invites yourself.

Use **Tile** to keep both games rendering. A hidden player can steer on fresh positions, but splits need a verified view. A stale feed pauses Auto.

P2 starts in **Teammate · feed P1** mode. Click that button to switch to **Regular** Auto. F2 still toggles just that window.

- With one P1 cell, P2 approaches to split range and feeds in bursts. Each tap needs fresh positions and evidence that the previous split or catch happened.
- In Beta2 with both players on Auto, either player can take a double or triple split if the other can cover the return. After a catch, the attacker turns back to pass. When the receiver is too small, the donor can use **W** first. Keep W bound to eject. Five missed feeds pause ejection until the receiver gains mass.
- When manual P1 splits, P2 comes back to receive. It can take a nearby shot after a catch, then returns the mass when P1 is back in one piece and the lane is clear.
- In Beta2, a freshly spawned teammate far from P1 can split into a larger opponent for another chance to spawn nearby. This costs starter mass. P2 tries at most twice in 45 seconds. The server chooses where you spawn.

Check **Hotkeys** for the current split bindings. In Beta2 the client reads single, double, triple and quad split keys. A clear feed can use a bound triple (8x), then a single split after the game updates. The HUD shows the key sent and whether the client saw a change. A native multi-split runs inside the game and cannot be cancelled between waves.

In Beta2, solo Auto can use a bound double or triple when an opponent splits and leaves enough mass along the path. It can also sweep an existing line of three or more targets if it stays open across three updates. These are estimates from visible positions. With a teammate close behind, both players weigh the exposed mass against the angle and distance back to the catcher.

An idle warning from the game also appears on P1. Switch to manual play in the affected window. Auto turns off after a disconnect. Use **Join P1** to retry from P2.

Use only where permitted. The tests simulate the Gota.io 3.9.2 renderer. I also tested joining a private party and sharing radar in Beta2 on Brave. Game updates can break tracking.
