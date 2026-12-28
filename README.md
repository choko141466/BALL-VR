# BALL VR

Physics-based multiplayer VR playground for Meta Quest (and other WebXR headsets).
It runs in the headset's browser. Nothing to compile and no packages to install.

## Run it
You need Node.js 18 or newer on a computer.

    npm start

Open http://localhost:8080 on that computer for the flat-screen preview.

## Play on a Quest
VR only works over HTTPS (or localhost). Pick one:

**A. Put it online (best for playing with friends).** Upload this folder to a GitHub
repository and create a Node web service on a host such as Render or Railway.
Start command: `npm start`. No build step. Open the https:// address in the Quest browser.

**B. Same Wi-Fi.** In this folder, make a certificate, then start the server:

    openssl req -x509 -newkey rsa:2048 -nodes -days 365 -keyout key.pem -out cert.pem -subj "/CN=ballvr"
    npm start

On the Quest open `https://<computer-ip>:8080`, choose Advanced, then proceed past the warning.

**C. USB cable** (developer mode on): `adb reverse tcp:8080 tcp:8080`, then open
http://localhost:8080 on the Quest.

## Controls
| Action | VR |
|---|---|
| Move / jump | Push your hands off any surface |
| Climb | Hold grip near a surface, then pull |
| Menu | Y (changeable in Settings) |
| Click / scroll | Point right controller, trigger / right stick |
| Turn | Right stick (snap, smooth or off) |
| Air jump / fly (mods) | A or X / hold trigger |

Screen preview: WASD, Space, drag to look, M menu, R respawn. It is for looking
around and using the menus; it does not simulate hand movement.

## Camera and recording
Open the menu and choose **Camera**.
- **B** takes a photo (right stick click if B opens your menu). **Left stick click** starts and stops recording.
- Views: first person, third person, spectate other players, free camera (single-player and private rooms).
- The gallery plays, renames, deletes and saves items to your device's Downloads folder.
- Recordings are stored in the headset's browser, not on the server. Clearing browser data erases them.
- Microphone is off until you turn it on, and the browser asks for permission first.
- One clip is limited to 5 minutes. Video is MP4 where the browser supports it, otherwise WebM.

## Cosmetics
Menu, then **Cosmetics**. Shop, inventory, outfit presets and other players' looks.
- Coins: 10 for every 30 seconds of moving, 5 per checkpoint, 50 for finishing the course,
  15 per infection tag, and a 50 daily bonus. No real money.
- Press Buy twice to confirm. Drag the preview or use the arrows to turn it.
- Coins and items are saved in that browser only, so a different device starts fresh.
  They are not checked by the server.
- Settings has **Cosmetic effects**: Full, Reduced or Off.

## Mod rules
- Single-player and private rooms: mods allowed. In private rooms only the host,
  unless the host turns on "Guests can use mods".
- Public rooms: movement, size, invisibility and world mods are locked. Colours and
  rainbow are cosmetic and stay available.
- Times set with mods are not ranked.

## Limits to know about
- Tested with automated tests and a simulated headset in Chrome, not on a physical Quest.
  Expect to tune feel: Settings has Arm reach and Jump strength.
- Each player's movement is computed on their own device. The server blocks room-wide
  mods and size cheats, but a modified client could still cheat its own movement.
- No voice chat. Rooms live in memory and vanish when the server restarts.

## Code
    server.js            web server + multiplayer (no dependencies)
    public/js/physics.js hand locomotion and collision
    public/js/room.js    rooms, permissions, game modes (server and single-player)
    public/js/map.js     the box world
    public/js/menu.js    mod menu contents   ui.js  menu drawing
    public/js/main.js    game loop, VR input, networking
    test/                npm test ; node test/browser.test.mjs (needs Playwright)

## APK
See BUILD-APK.md to package the game as a Quest app.
