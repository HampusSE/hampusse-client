# HampusSE Client för Gota.io

**Svenska** · [English](README.en.md)

HampusSE Client är ett webbläsartillägg för Gota.io som låter dig anpassa spelets HUD i Chrome och Brave. Du kan flytta och ändra storlek på minikartan, topplistan och statistikpanelen. Med det valfria Windows-programmet kan du även koppla ihop flera spelfönster och dela radar mellan dem.

**[Hämta tillägget för Chrome och Brave](https://github.com/HampusSE/hampusse-client/releases/latest/download/HampusSE-Chrome.zip)** · [Koppla ihop två fönster](#koppla-ihop-två-fönster) · [Senaste versionen](https://github.com/HampusSE/hampusse-client/releases/latest)

![Två länkade spelfönster i en simulerad match. Här syns hur du flyttar delar av HUD:en och ser de senaste kommandona.](docs/hud.gif)

## Installera tillägget och anpassa HUD:en

Tillägget sparar din layout lokalt i webbläsaren.

1. Packa upp ZIP-filen där du vill ha tillägget. Låt mappen ligga kvar efter installationen.
2. Öppna `chrome://extensions` eller `brave://extensions` och slå på **Programmerarläge**.
3. Välj **Läs in opaketerat tillägg** och öppna mappen som innehåller `manifest.json`.
4. Ladda om [Gota.io](https://play.gota.io/). Klicka på **Layout**, dra minikartan dit du vill ha den och klicka på **Done**.

För att finjustera placeringen öppnar du **Layout** och trycker på **Tab** tills rätt panel är markerad. Använd piltangenterna för att flytta panelen och **Skift** + piltangenterna för att ändra storleken. Med **Undo** kan du ångra den senaste ändringen innan du stänger **Layout**.

När du uppdaterar tillägget ersätter du filerna i samma mapp. Klicka på **Ladda om** på tilläggssidan och ladda sedan om spelflikarna.

## Koppla ihop två fönster

Med det valfria Windows-programmet kan du dela radar mellan fönstren, se ringar runt cellerna och använda **Auto**. [Hämta Windows-programmet](https://github.com/HampusSE/hampusse-client/releases/latest/download/HampusSE-Companion-Setup.exe) eller [bygg det själv](docs/build.md#windows). Installationsfilen är osignerad.

Tillägget behöver behörighet att använda webbläsarens felsökare för att läsa av spelet och skicka kommandon i länkade fönster. Använd funktionerna bara där de är tillåtna.

1. Klicka på **Connect** i tillägget och sedan på **Link game** i Gota.io.
2. Välj **Teammate** för att öppna ett andra spelfönster. Klienten försöker ansluta den andra spelaren till din grupp. Med **Scout** öppnas fönstret i åskådarläge.
3. Öppna **Recent plays** via pulsikonen. **Sent** betyder att webbläsaren tog emot kommandot. **Unconfirmed** betyder att klienten inte kunde bekräfta resultatet i tid.

**F2** slår på eller av Auto för spelaren i det aktuella fönstret. **F8** stoppar Auto för alla spelare och avbryter pågående försök att koppla ihop dem. Välj **HUD only** i huvudfönstret för att koppla bort felsökaren från alla spel.

## Så använder Auto tidigare resultat

Auto registrerar träffar och missar för olika typer av splits. Efter tre bekräftade försök av samma typ börjar resultaten påverka hur Auto prioriterar mål. Nyare resultat väger tyngre. Säkerhetskontrollerna körs alltid först.

Resultaten sparas i din webbläsarprofil, separat för Beta2, FFA, Duel och High cap. Öppna **Auto memory** i tillägget för att se antalet sparade resultat. Välj **Reset memory** för att rensa dem.

Guiderna är på engelska.

[Spela med en lagkamrat](docs/playing.md) · [Testa split-simulatorn](docs/build.md#split-simulator) · [Vilka uppgifter sparas?](docs/privacy.md) · [Kontrollsummor](https://github.com/HampusSE/hampusse-client/releases/latest/download/SHA256SUMS.txt) · [MIT-licens](LICENSE)
