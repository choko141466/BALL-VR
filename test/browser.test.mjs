// End-to-end in headless Chrome. Needs Playwright: node test/browser.test.mjs
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createServer } from '../server.js';
const require = createRequire(execSync('npm root -g').toString().trim() + '/');
const { chromium } = require('playwright');

const { server } = createServer();
await new Promise(r => server.listen(0, r));
const url = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message); } };
const open = async (init) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  page.on('pageerror', e => { if (!errors.length) console.log('FIRST ERROR', e.stack); errors.push(e.message); });
  page.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
  if (init) await page.addInitScript(init);
  await page.goto(url);
  await page.waitForFunction(() => window.ballvr?.connected);
  return page;
};
const ev = (p, fn, a) => p.evaluate(fn, a);
// click a widget on the panel by id, scrolling to it first
const press = async (p, tab, id) => {
  const xy = await ev(p, ([tab, id]) => {
    const a = window.ballvr, u = a.panel; if (!a.menuOpen) a.toggleMenu(true);
    if (tab) u.setTab(u.tabs.findIndex(t => t.name === tab));
    let h;
    for (let s = 0; s < 3000 && !h; s += 100) { u.scroll = s; u.draw(true); h = u.hits.find(x => x.id === id && x.h > 20); if (s > u.maxScroll) break; }
    if (!h) return null;
    const r = u.canvas.getBoundingClientRect();
    u.canvas.style.display = 'block';
    return { x: h.x + h.w/2, y: h.y + h.h/2 };
  }, [tab, id]);
  assert.ok(xy, `widget "${id}" not found on ${tab}`);
  await ev(p, ({ x, y }) => window.ballvr.panel.click(x, y), xy);
  await sleep(60);
};

const a = await open();
await a.click('#preview');
await sleep(500);
await a.screenshot({ path: '/tmp/world.png' });

await check('solo: every movement mod toggles', async () => {
  for (const [label, key] of [['Speed Boost','speed'],['Super Jump','superJump'],['Low Gravity','lowGrav'],['High Gravity','highGrav'],['Air Jump (A / X button)','airJump'],['Freeze Movement','freeze'],['Fly Mode (hold trigger)','fly']]) {
    await press(a, 'Movement', label); assert.equal(await ev(a, k => window.ballvr.mods[k], key), true, label);
  }
  await press(a, 'Movement', 'All movement mods:Turn off');
  assert.ok(await ev(a, () => Object.values(window.ballvr.mods).every(v => !v)));
});
await a.screenshot({ path: '/tmp/menu.png' });
await check('player mods', async () => {
  await press(a, 'Player', 'Head colour:2'); await press(a, 'Player', 'Left hand:3'); await press(a, 'Player', 'Right hand:4');
  await press(a, 'Player', 'Rainbow Mode'); await press(a, 'Player', 'Head size:+'); await press(a, 'Player', 'Hand size:+'); await press(a, 'Player', 'Invisible Mode');
  const s = await ev(a, () => window.ballvr.settings);
  assert.deepEqual([s.headColor, s.leftColor, s.rightColor, s.rainbow, s.headSize, s.handSize, s.invisible], ['#22d3ee','#4ade80','#facc15', true, 1.25, 1.25, true]);
  await press(a, 'Player', 'Invisible Mode'); await press(a, 'Player', 'Rainbow Mode');
});
await check('world mods and sandbox building', async () => {
  const w = () => ev(a, () => window.ballvr.room.world);
  await press(a, 'World', 'World gravity:-'); assert.equal((await w()).gravity, 0.75);
  await press(a, 'World', 'Time scale:+'); assert.equal((await w()).timeScale, 1.25);
  await press(a, 'World', 'Platform colours:Neon Dusk ›'); assert.equal((await w()).palette, 1);
  await press(a, 'World', 'Crumbling platforms'); assert.equal((await w()).crumble, true);
  await press(a, 'World', 'Platform Respawn:Respawn now'); assert.equal((await w()).respawnSeq, 1);
  await press(a, 'Modes', 'mode:sandbox:Play');
  await press(a, 'World', 'New box size:+');
  await press(a, 'World', 'Box at right hand:Spawn'); await press(a, 'World', 'Box at right hand:Spawn'); assert.equal((await w()).boxes.length, 2);
  await press(a, 'World', 'Box at right hand:Undo'); assert.equal((await w()).boxes.length, 1);
  await press(a, 'World', 'Box at right hand:Clear'); assert.equal((await w()).boxes.length, 0);
  await press(a, 'World', 'Reset Map:Reset'); assert.deepEqual([(await w()).gravity, (await w()).palette], [1, 0]);
});
await check('modes, teleports, respawn', async () => {
  for (const m of ['casual','infection','parkour','timetrial']) { await press(a, 'Modes', `mode:${m}:Play`); assert.equal(await ev(a, () => window.ballvr.room.mode), m); }
  await press(a, 'Modes', 'mode:casual:Play');
  await press(a, 'Online', 'tp:Tower top:Teleport'); await sleep(300);
  assert.ok(await ev(a, () => window.ballvr.loco.head[1] > 7), 'not on tower');
  await press(a, 'Modes', 'Respawn me:Respawn'); await sleep(300);
  assert.ok(await ev(a, () => window.ballvr.loco.head[1] < 1.5));
});
await check('settings buttons', async () => {
  const s = () => ev(a, () => window.ballvr.settings);
  await press(a, 'Settings', 'Graphics quality:Low'); assert.equal((await s()).quality, 'low');
  await press(a, 'Settings', 'Graphics quality:High'); await press(a, 'Settings', 'Graphics quality:Medium');
  for (const [id, key] of [['Sound volume:-','volume'],['Arm reach:+','reach'],['Jump strength:+','push'],['Snap angle:+','snapAngle'],['Menu distance:+','menuDist'],['Menu size:+','menuSize']]) {
    const before = (await s())[key]; await press(a, 'Settings', id); assert.notEqual((await s())[key], before, id);
  }
  for (const [id, key] of [['Haptic feedback','haptics'],['Hand shadows','handShadow'],['Speed vignette','vignette'],['Seated mode','seated'],['Join / leave notices','notices'],['Player name tags','showNames']]) {
    const before = (await s())[key]; await press(a, 'Settings', id); assert.notEqual((await s())[key], before, id);
  }
  await press(a, 'Settings', 'Both hands:6'); assert.equal((await s()).rightColor, '#f472b6');
  await press(a, 'Settings', 'Turning:Smooth'); assert.equal((await s()).turn, 'smooth');
  await press(a, 'Settings', 'Open button:B'); assert.equal((await s()).menuButton, 'b');
  await press(a, 'Settings', 'Server:Reconnect');
  await press(a, 'Settings', 'Restore defaults:Restore'); assert.equal((await s()).menuButton, 'y');
});
await check('name keyboard', async () => {
  await press(a, 'Online', 'name:Edit');
  for (let i = 0; i < 8; i++) await press(a, null, 'key:back');
  for (const k of ['A','M','Y']) await press(a, null, 'key:' + k);
  await press(a, null, 'key:ok'); assert.equal(await ev(a, () => window.ballvr.settings.name), 'AMY');
});

await check('time trial: full run records a best time; crumbling works', async () => {
  await press(a, 'Modes', 'mode:timetrial:Play'); await ev(a, () => window.ballvr.toggleMenu(false));
  const goto = async (p, ms = 1000) => { await ev(a, p => window.ballvr.loco.reset(p), p); await sleep(ms); };
  await goto([0, 0.15, -12]); await goto([0, 0.45, -16.4]); await goto([6, 1.85, -25]); await goto([16, 2.85, -20.3], 1500); await goto([16, 6.05, -8.4]);
  assert.ok(await ev(a, () => window.ballvr.settings.best > 3), 'no best time');
  assert.equal(await ev(a, () => window.ballvr.room.board.length), 1);
  await press(a, 'World', 'Crumbling platforms'); await ev(a, () => window.ballvr.toggleMenu(false));
  await ev(a, () => window.ballvr.loco.reset([16, 1.05, 8])); await a.waitForFunction(() => window.ballvr.crumbling.size > 0);
  await press(a, 'World', 'Reset Map:Reset'); assert.equal(await ev(a, () => window.ballvr.crumbling.size), 0);
  await press(a, 'Modes', 'mode:casual:Play'); await ev(a, () => window.ballvr.toggleMenu(false));
});

const b = await open();
await b.click('#preview');
let code;
await check('two players: private room by code, synced, join notice', async () => {
  await press(a, 'Online', 'Private room:Create');
  await a.waitForFunction(() => !window.ballvr.room.offline);
  code = await ev(a, () => window.ballvr.room.code);
  await press(b, 'Online', 'Private room:Join code');
  for (const k of code) await press(b, null, 'key:' + k);
  await press(b, null, 'key:ok');
  await b.waitForFunction(c => window.ballvr.room.code === c, code);
  await a.waitForFunction(() => window.ballvr.toasts.some(t => /joined/.test(t.text)));
  await ev(a, () => window.ballvr.teleport([2, 0.1, 2]));
  await b.waitForFunction(() => { const p = [...window.ballvr.remotes.values()][0]; return p?.shown && Math.abs(p.shown.h[0]-2) < 0.2; });
});
await ev(a, () => { window.ballvr.toggleMenu(false); window.ballvr.loco.reset([0, 0.1, -1.4]); window.ballvr.yaw = Math.PI; });
await ev(b, () => { window.ballvr.toggleMenu(false); window.ballvr.loco.reset([0, 0.1, 0]); window.ballvr.yaw = 0; });
await sleep(1200); await b.screenshot({ path: '/tmp/player.png' });
await check('guest is locked until the host allows mods', async () => {
  assert.equal(await ev(b, () => window.ballvr.modsAllowed()), false);
  await press(b, 'Movement', 'Speed Boost'); assert.equal(await ev(b, () => window.ballvr.mods.speed), false);
  await press(a, 'Online', 'Guests can use mods');
  await b.waitForFunction(() => window.ballvr.modsAllowed());
  await press(a, 'Online', 'Max players:-'); await press(a, 'Online', 'Lock room');
  await b.waitForFunction(() => window.ballvr.room.settings.locked && window.ballvr.room.settings.maxPlayers === 9);
  const id = await ev(a, () => [...window.ballvr.remotes.keys()][0]);
  await press(a, 'Online', `player:${id}:Go to`);
  await press(a, 'World', 'World gravity:+');
  await b.waitForFunction(() => window.ballvr.room.world.gravity === 1.25);
});
await check('online infection tags by touch', async () => {
  await press(a, 'Modes', 'mode:infection:Play');
  await a.waitForFunction(() => window.ballvr.room.round.phase === 'active', null, { timeout: 15000 });
  const [it, other] = (await ev(a, () => window.ballvr.room.infected)) ? [a, b] : [b, a];
  await it.waitForFunction(() => window.ballvr.room.infected);
  await ev(a, () => window.ballvr.yaw = 0); await ev(b, () => window.ballvr.yaw = 0); await ev(other, () => window.ballvr.loco.reset([0, 0.1, 0])); await ev(it, () => window.ballvr.loco.reset([0, 0.1, 0.55]));
  await other.waitForFunction(() => window.ballvr.room.infected, null, { timeout: 8000 });
});
await check('leave notice and public room', async () => {
  await press(b, 'Online', 'Single-player:Leave room');
  await a.waitForFunction(() => window.ballvr.toasts.some(t => / left/.test(t.text)));
  await press(b, 'Online', 'Public room:Join');
  await b.waitForFunction(() => !window.ballvr.room.offline && !window.ballvr.room.isPrivate);
  assert.equal(await ev(b, () => window.ballvr.modsAllowed()), false);
});
await ev(b, () => window.ballvr.toggleMenu(false));

// ---- camera, recording and gallery ----
const c = await open();
await c.click('#preview'); await sleep(400);
const cap = () => ev(c, () => window.ballvr.capture.state);
const items = () => ev(c, () => window.ballvr.gallery.items.map(i => ({ type: i.type, name: i.name, size: i.size, w: i.w, duration: i.duration, unsaved: !!i.unsaved })));
// share of pixels in an image/video element that differ from its first pixel
const detail = `(el) => { const k = document.createElement('canvas'); k.width = 160; k.height = 90; const g = k.getContext('2d'); g.drawImage(el, 0, 0, 160, 90);
  const d = g.getImageData(0, 0, 160, 90).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i]-d[0]) + Math.abs(d[i+1]-d[1]) + Math.abs(d[i+2]-d[2]) > 30) n++; return n / (d.length/4); }`;

await check('camera: screenshot button saves a real picture with preview', async () => {
  await c.click('#camBtn'); await press(c, 'Camera', 'Capture:📷 Screenshot');
  await c.waitForFunction(() => window.ballvr.gallery.items.length === 1);
  assert.equal((await items())[0].w, 1280);
  assert.ok(await ev(c, async f => { const i = new Image(); i.src = URL.createObjectURL(window.ballvr.gallery.items[0].blob); await i.decode(); return eval(f)(i); }, detail) > 0.1, 'blank picture');
  assert.equal(await ev(c, () => getComputedStyle(document.getElementById('preview-img')).display), 'block');
});
await check('camera: every recording setting', async () => {
  const s = () => ev(c, () => window.ballvr.settings);
  for (const [id, key, val] of [['Resolution:1080p','recRes','1080p'],['Resolution:360p','recRes','360p'],['Frame rate:60 FPS','recFps',60],['Frame rate:30 FPS','recFps',30],['Quality:High','recQuality','high'],['Quality:Low','recQuality','low'],['Quality:Medium','recQuality','medium']]) {
    await press(c, 'Camera', id); assert.equal((await s())[key], val, id);
  }
  for (const [id, key] of [['Game audio','recGame'],['Show recording indicator','recIndicator'],['Smooth follow camera','camSmooth'],['Steady first-person video','camSteady']]) {
    await press(c, 'Camera', id); assert.equal((await s())[key], false, id); await press(c, 'Camera', id);
  }
  for (const [id, key] of [['Camera distance:+','camDist'],['Camera angle:+','camAngle'],['Camera height:+','camPitch']]) {
    const before = (await s())[key]; await press(c, 'Camera', id); assert.notEqual((await s())[key], before, id);
  }
  await press(c, 'Camera', 'Microphone'); await c.waitForFunction(() => window.ballvr.settings.recMic);
});
await check('recording: record, pause, resume, stop, with mic and game audio', async () => {
  await press(c, 'Camera', 'Resolution:720p');
  await press(c, 'Camera', 'Capture:⏺ Record'); await c.waitForFunction(() => window.ballvr.capture.state === 'recording');
  assert.equal(await ev(c, () => window.ballvr.capture.recorder.stream.getAudioTracks().length), 1);
  assert.ok(await ev(c, () => !!window.ballvr.capture.mix.mic && !!window.ballvr.capture.mix.game), 'audio sources');
  await ev(c, () => window.ballvr.toggleMenu(false));
  await c.keyboard.down('KeyW'); await sleep(2000); await c.keyboard.up('KeyW');
  assert.equal(await ev(c, () => getComputedStyle(document.getElementById('rec')).display), 'block');
  await press(c, 'Camera', 'Recording:❚❚ Pause'); assert.equal(await cap(), 'paused');
  const t = await ev(c, () => window.ballvr.capture.elapsed); await sleep(800);
  assert.equal(await ev(c, () => window.ballvr.capture.elapsed), t, 'timer ran while paused');
  await press(c, 'Camera', 'Recording:▶ Resume'); await sleep(800);
  await press(c, 'Camera', 'Recording:■ Stop');
  await c.waitForFunction(() => window.ballvr.gallery.items.some(i => i.type === 'video') && window.ballvr.capture.state === 'idle');
  const v = (await items())[0]; assert.ok(v.size > 20000 && v.duration > 1.5, JSON.stringify(v));
  assert.equal(await ev(c, () => window.ballvr.capture.mic), null, 'mic left open');
});
await check('gallery: watch, browse, rename, save to device, delete', async () => {
  await press(c, 'Camera', 'Capture:Gallery');
  await press(c, null, 'gal:item:0'); await c.waitForFunction(() => window.ballvr.galleryView.media.readyState >= 2);
  await press(c, null, 'gal:play'); await c.waitForFunction(() => window.ballvr.galleryView.media.currentTime > 0.5, null, { timeout: 10000 });
  assert.ok(await ev(c, f => eval(f)(window.ballvr.galleryView.media), detail) > 0.1, 'blank video');
  await ev(c, () => window.ballvr.panel.draw(true)); await c.screenshot({ path: '/tmp/gallery.png' });
  await press(c, null, 'gal:play'); assert.ok(await ev(c, () => window.ballvr.galleryView.media.paused));
  await press(c, null, 'gal:rename'); for (let i = 0; i < 24; i++) await press(c, null, 'key:back');
  for (const k of ['J','U','M','P']) await press(c, null, 'key:' + k); await press(c, null, 'key:ok');
  await c.waitForFunction(() => window.ballvr.gallery.items.some(i => i.name === 'JUMP'));
  const dl = c.waitForEvent('download'); await press(c, null, 'gal:save'); assert.match((await dl).suggestedFilename(), /^JUMP\.(mp4|webm)$/);
  await press(c, null, 'gal:next'); assert.ok(await ev(c, () => window.ballvr.galleryView.item().type === 'photo'));
  await press(c, null, 'gal:prev'); await press(c, null, 'gal:grid');
  await c.reload(); await c.waitForFunction(() => window.ballvr?.gallery.items.length === 2);
  await c.click('#preview'); await ev(c, () => window.ballvr.openGallery());
  await press(c, null, 'gal:item:0'); await press(c, null, 'gal:delete'); assert.equal((await items()).length, 2, 'deleted without confirm');
  await press(c, null, 'gal:delete'); await c.waitForFunction(() => window.ballvr.gallery.items.length === 1);
  await press(c, null, 'gal:grid'); await press(c, null, 'gal:close'); assert.equal(await ev(c, () => window.ballvr.panel.view), null);
});
await check('low storage and refused microphone are handled', async () => {
  await ev(c, () => { window.realEstimate = navigator.storage.estimate.bind(navigator.storage); navigator.storage.estimate = async () => ({ quota: 1e6, usage: 9e5 }); });
  await ev(c, () => window.ballvr.startRecording()); assert.equal(await cap(), 'idle');
  assert.ok(await ev(c, () => window.ballvr.toasts.some(t => /storage/i.test(t.text))));
  await ev(c, () => { navigator.storage.estimate = window.realEstimate; window.ballvr.gallery.db.close(); });   // writes now fail
  await ev(c, () => window.ballvr.screenshot()); await c.waitForFunction(() => window.ballvr.gallery.items.some(i => i.unsaved));
  await ev(c, () => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; window.ballvr.settings.recMic = false; });
  await press(c, 'Camera', 'Microphone'); await sleep(200); assert.equal(await ev(c, () => window.ballvr.settings.recMic), false);
});
await check('third person stays out of boxes; free camera flies', async () => {
  await ev(c, () => { const a = window.ballvr; a.settings.camDist = 6; a.settings.camAngle = 0; a.loco.reset([0, 0.1, 0]); a.yaw = 0; });
  await press(c, 'Camera', 'view:Third'); await ev(c, () => window.ballvr.toggleMenu(false)); await sleep(1500);
  assert.ok(await ev(c, () => { const a = window.ballvr, p = a.cam.pos; return Math.hypot(p[0]-a.loco.head[0], p[2]-a.loco.head[2]) > 3; }), 'not behind player');
  await c.screenshot({ path: '/tmp/third.png' });
  await ev(c, () => window.ballvr.loco.reset([-3.5, 0.1, -4.4])); await sleep(1200);     // back to a stacked box
  assert.ok(await ev(c, () => { const a = window.ballvr, p = a.cam.pos; return a.boxes().every(b => Math.abs(p[0]-b.x) >= b.w/2+0.19 || Math.abs(p[1]-b.y) >= b.h/2+0.19 || Math.abs(p[2]-b.z) >= b.d/2+0.19); }), 'camera inside a box');
  await press(c, 'Camera', 'view:Free'); await ev(c, () => window.ballvr.toggleMenu(false));
  const before = await ev(c, () => window.ballvr.cam.free.slice());
  await c.keyboard.down('Space'); await sleep(800); await c.keyboard.up('Space');
  assert.ok(await ev(c, y => window.ballvr.cam.free[1] > y + 1, before[1]), 'did not fly');
  await press(c, 'Camera', 'view:First'); assert.equal(await ev(c, () => window.ballvr.cam.mode), 'first');
});
await check('spectate: follow and switch players; no free camera in public rooms', async () => {
  const d = await open(), e = await open();
  for (const p of [c, d, e]) { await ev(p, () => window.ballvr.join({ kind: 'public', mode: 'sandbox' })); await p.waitForFunction(() => !window.ballvr.room.offline); }
  await c.waitForFunction(() => window.ballvr.remotes.size === 2); await sleep(500);
  await press(c, 'Camera', 'view:Free'); assert.equal(await ev(c, () => window.ballvr.cam.mode), 'first');
  await press(c, 'Camera', 'view:Spectate'); const one = await ev(c, () => window.ballvr.cam.target);
  await press(c, 'Camera', 'switch:Next ›'); const two = await ev(c, () => window.ballvr.cam.target); assert.notEqual(one, two);
  await press(c, 'Camera', 'switch:‹ Prev'); assert.equal(await ev(c, () => window.ballvr.cam.target), one);
  await press(c, 'Camera', `watch:${two}:Follow`); assert.equal(await ev(c, () => window.ballvr.cam.target), two);
  await ev(d, () => window.ballvr.send({ t: 'x' })); await d.context().close(); await e.context().close();
  await c.waitForFunction(() => window.ballvr.cam.mode === 'first' && window.ballvr.remotes.size === 0);
});

// ---- cosmetics ----
const w = await open(); await w.click('#preview'); await sleep(300);
const look = () => ev(w, () => window.ballvr.wardrobe.equipped);
const coins = () => ev(w, () => window.ballvr.wardrobe.coins);
const W = () => ev(w, () => { const v = window.ballvr.wardrobeView; return { tab: v.tab, sel: v.selected?.id, n: v.list().length }; });
await check('shop: open, sections, filters, preview before buying', async () => {
  await w.click('#styleBtn'); await sleep(300);
  for (const sec of ['daily','all','sets','featured']) { await press(w, null, 'sec:' + sec); assert.ok((await W()).n > 0, sec); }
  await press(w, null, 'sec:all');
  for (const c of ['Head','Face','Effects','Special','all']) await press(w, null, 'cat:' + c);
  for (let i = 0; i < 7; i++) await press(w, null, 'rarity');
  await press(w, null, 'card:cap');
  assert.equal(await ev(w, () => window.ballvr.wardrobeView.subject().look.hat), 'cap'); assert.deepEqual(await look(), {});
  await press(w, null, 'pg:next'); await press(w, null, 'pg:prev');
});
await check('shop: two-press buy, not enough coins, equip and unequip, combo', async () => {
  await press(w, null, 'card:cap'); const before = await coins();
  await press(w, null, 'buy'); assert.equal(await coins(), before, 'bought on first press');
  await press(w, null, 'buy'); assert.ok(await coins() < before);
  await press(w, null, 'equip'); assert.equal((await look()).hat, 'cap');
  await press(w, null, 'equip'); assert.equal((await look()).hat, undefined);
  await ev(w, () => { window.ballvr.wardrobe.coins = 0; }); await press(w, null, 'card:beanie'); await press(w, null, 'buy'); await press(w, null, 'buy');
  assert.equal(await ev(w, () => window.ballvr.wardrobe.owns('beanie')), false);
  await ev(w, () => window.ballvr.wardrobe.earn(60000));
  await press(w, null, 'sec:sets'); await press(w, null, 'card:gentleman'); await press(w, null, 'buy'); await press(w, null, 'buy');
  assert.equal((await look()).hat, 'tophat'); assert.equal((await look()).glasses, 'monocle');
});
await check('every single item can be bought, worn and drawn', async () => {
  const bad = await ev(w, async () => {
    const { ITEMS, available } = await import('/js/cosmetics.js'), a = window.ballvr, out = [];
    a.cam.set('third', a);
    for (const i of ITEMS) {
      if (!a.wardrobe.owns(i.id) && available(i)) a.wardrobe.buy(i.id);
      if (!a.wardrobe.owns(i.id)) { if (available(i)) out.push(i.id); continue; }
      if (!a.wardrobe.isEquipped(i.id)) a.wardrobe.toggleEquip(i.id);
      await new Promise(r => setTimeout(r, 30));
      a.wardrobeView.preview.icon(i);
    }
    a.cam.set('first', a);
    return out;
  });
  assert.deepEqual(bad, []);
});
await check('inventory: owned, equipped, recent, favourites, search', async () => {
  await ev(w, () => window.ballvr.openWardrobe('shop')); await press(w, null, 'tab2:inventory');
  await press(w, null, 'card:cap'); await press(w, null, 'fave');
  await press(w, null, 'inv:favorites'); assert.equal((await W()).n, 1);
  await press(w, null, 'inv:equipped'); assert.ok((await W()).n >= 8);
  await press(w, null, 'inv:recent'); assert.equal((await W()).n, 9);
  await press(w, null, 'inv:all'); assert.ok((await W()).n > 50);
  await press(w, null, 'search'); for (const k of ['H','A','T']) await press(w, null, 'key:' + k); await press(w, null, 'key:ok');
  const n = (await W()).n; assert.ok(n > 3 && n < 30, 'search ' + n);
  await press(w, null, 'search:clear'); assert.ok((await W()).n > 50);
});
await check('customise: colours, presets, randomise, rotate preview, menu tab', async () => {
  await press(w, null, 'tab2:customize');
  await press(w, null, 'col:headColor:3'); await press(w, null, 'col:leftColor:4'); await press(w, null, 'col:rightColor:5');
  assert.equal(await ev(w, () => window.ballvr.settings.headColor), '#4ade80');
  const saved = await look();
  await press(w, null, 'preset:1'); await press(w, null, 'preset:save');
  await press(w, null, 'unequip'); assert.deepEqual(await look(), {});
  await press(w, null, 'col:headColor:0'); await press(w, null, 'preset:load');
  assert.deepEqual(await look(), saved); assert.equal(await ev(w, () => window.ballvr.settings.headColor), '#4ade80');
  await press(w, null, 'random'); assert.notDeepEqual(await look(), saved);
  await press(w, null, 'rot:left'); const y0 = await ev(w, () => window.ballvr.wardrobeView.yaw);
  await press(w, null, 'rot:right'); assert.ok(await ev(w, y => window.ballvr.wardrobeView.yaw > y, y0));
  await press(w, null, 'rot:spin'); assert.ok(await ev(w, () => window.ballvr.wardrobeView.spin)); await press(w, null, 'rot:spin');
  const y1 = await ev(w, () => window.ballvr.wardrobeView.yaw);
  const box = await w.locator('#panel').boundingBox(), px = x => box.x + x*box.width/1024, py = y => box.y + y*box.height/720;
  await w.mouse.move(px(120), py(250)); await w.mouse.down(); await w.mouse.move(px(260), py(250), { steps: 5 }); await w.mouse.up();
  assert.ok(await ev(w, y => window.ballvr.wardrobeView.yaw > y + 0.5, y1), 'drag did not rotate');
  await press(w, null, 'ward:close'); await press(w, 'Cosmetics', 'tab:Cosmetics').catch(() => {});
});
await check('coins are earned by moving, and everything survives a reload', async () => {
  await ev(w, () => { window.ballvr.toggleMenu(false); window.ballvr.loco.reset([0, 0.1, 6]); window.ballvr.activity = 29.8; });
  const c0 = await coins(); await w.keyboard.down('KeyW'); await sleep(900); await w.keyboard.up('KeyW');
  assert.equal(await coins(), c0 + 10);
  const before = [await coins(), await look()];
  await w.reload(); await w.waitForFunction(() => window.ballvr?.connected);
  assert.deepEqual([await coins(), await look()], before);
});
await check('multiplayer: cosmetics sync, change live, and can be inspected', async () => {
  const x = await open(); await x.click('#preview'); await w.click('#preview');
  await ev(w, () => { const a = window.ballvr; a.wardrobe.equipped = { hat: 'wizard', glasses: 'shades', mustache: 'stache', trail: 'trail_rainbow', aura: 'glow', handTrail: 'hands_fire', accessory: 'wings' }; a.wardrobe.save(); });
  await ev(w, () => window.ballvr.join({ kind: 'create' })); await w.waitForFunction(() => !window.ballvr.room.offline);
  const code = await ev(w, () => window.ballvr.room.code);
  await ev(x, c => window.ballvr.join({ kind: 'code', code: c }), code);
  await x.waitForFunction(() => [...window.ballvr.remotes.values()][0]?.look.hat === 'wizard');
  await ev(w, () => { window.ballvr.wardrobe.toggleEquip('crown'); window.ballvr.lookChanged(); });
  await x.waitForFunction(() => [...window.ballvr.remotes.values()][0]?.look.hat === 'crown');
  await ev(w, () => window.ballvr.loco.reset([0, 0.1, -1.5])); await ev(x, () => window.ballvr.loco.reset([0, 0.1, 0])); await ev(w, () => window.ballvr.yaw = Math.PI);
  await sleep(1200); await ev(x, () => window.ballvr.toggleMenu(false)); await x.screenshot({ path: '/tmp/other.png' });
  await press(x, 'Online', 'player:' + await ev(x, () => [...window.ballvr.remotes.keys()][0]) + ':Inspect').catch(async () => ev(x, () => window.ballvr.inspect([...window.ballvr.remotes.keys()][0])));
  await sleep(300); assert.equal(await ev(x, () => window.ballvr.wardrobeView.subject().look.hat), 'crown');
  await ev(x, () => window.ballvr.panel.draw(true)); await x.screenshot({ path: '/tmp/inspect.png' });
  await x.context().close();
});
await check('shop screenshot', async () => {
  await ev(w, () => { window.ballvr.openWardrobe('shop'); window.ballvr.wardrobeView.section = 'all'; });
  await press(w, null, 'card:viking'); await sleep(300); await w.screenshot({ path: '/tmp/shop.png' });
});
// item sheet for visual checking
const sheet = await ev(w, async () => {
  const { ITEMS } = await import('/js/cosmetics.js'), v = window.ballvr.wardrobeView, c = document.createElement('canvas');
  const items = ITEMS.filter(i => i.cat !== 'Effects'); c.width = 8*170; c.height = Math.ceil(items.length/8)*190;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0,0,c.width,c.height);
  items.forEach((it, n) => { v.preview.render({ look: { [it.slot]: it.id }, headColor: '#8a5cf0', leftColor: '#3d8bff', rightColor: '#3d8bff', headScale: 1, handScale: 1 }, 0.5, 1.2, { close: true, effects: false });
    g.drawImage(v.preview.canvas, (n%8)*170, Math.floor(n/8)*190, 170, 180); g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText(it.id, (n%8)*170+6, Math.floor(n/8)*190+186); });
  return c.toDataURL();
});
(await import('node:fs')).writeFileSync('/tmp/sheet.png', Buffer.from(sheet.split(',')[1], 'base64'));

// ---- fake WebXR headset, to exercise the real VR code path ----
const fakeXR = () => {
  const fake = window.fake = { head: [0, 1.6, 0], hands: [[-0.25, 1.0, -0.3], [0.25, 1.0, -0.3]], btn: [[],[]], ax: [[0,0,0,0],[0,0,0,0]], q: [0,0,0,1], frames: 0 };
  const persp = f => new Float32Array([1/Math.tan(.8),0,0,0, 0,1/Math.tan(.8),0,0, 0,0,-1,-1, 0,0,-0.1,0]);
  const tr = (p, q = [0,0,0,1]) => ({ position: { x: p[0], y: p[1], z: p[2] }, orientation: { x: q[0], y: q[1], z: q[2], w: q[3] },
    inverse: { matrix: new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, -p[0],-p[1],-p[2],1]) } });
  window.XRWebGLLayer = class { constructor(s, gl) { this.framebuffer = null; this.gl = gl; } getViewport(v) { const w = this.gl.drawingBufferWidth/2; return { x: v.i*w, y: 0, width: w, height: this.gl.drawingBufferHeight }; } };
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => {};
  const source = i => ({ handedness: i ? 'right' : 'left', gripSpace: { i, k: 'grip' }, targetRaySpace: { i, k: 'ray' },
    get gamepad() { return { buttons: Array.from({ length: 6 }, (_, n) => ({ pressed: !!fake.btn[i][n] })), axes: fake.ax[i] }; } });
  const session = { inputSources: [source(0), source(1)], renderState: {}, addEventListener() {}, updateRenderState(s) { Object.assign(this.renderState, s); },
    requestReferenceSpace: async () => ({}), requestAnimationFrame(cb) {
      setTimeout(() => { fake.frames++; cb(performance.now(), {
        getViewerPose: () => ({ transform: tr(fake.head), views: [0,1].map(i => ({ i, projectionMatrix: persp(), transform: tr([fake.head[0] + (i-.5)*0.064, fake.head[1], fake.head[2]]) })) }),
        getPose: sp => ({ transform: tr(fake.hands[sp.i], sp.k === 'ray' ? fake.q : undefined) }) }); }, 14);
    } };
  Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => session } });
};
const v = await open(fakeXR);
const frames = () => ev(v, () => new Promise(done => { const f = fake.frames + 4; const t = setInterval(() => { if (fake.frames >= f) { clearInterval(t); done(); } }, 10); }));
const tap = async (i, n) => { await ev(v, ([i,n]) => fake.btn[i][n] = 1, [i,n]); await frames(); await ev(v, ([i,n]) => fake.btn[i][n] = 0, [i,n]); await frames(); };
await check('VR: session starts, renders, arm swing moves you', async () => {
  await v.click('#vr'); await v.waitForFunction(() => fake.frames > 40);
  const z0 = await ev(v, () => window.ballvr.loco.head[2]);
  for (let n = 0; n < 4; n++) {
    await ev(v, () => new Promise(done => { let k = 0; const t = setInterval(() => {
      k++; const u = k/24;                      // reach forward and down, then pull back
      const [y, z] = u < 0.25 ? [1.0 - u*1.6, -0.5] : u < 0.7 ? [0.6, -0.5 + (u-0.25)*1.6] : [1.0, -0.3];
      fake.hands = [[-0.25, y, z], [0.25, y, z]];
      if (k >= 24) { clearInterval(t); done(); } }, 28); }));
  }
  const z1 = await ev(v, () => window.ballvr.loco.head[2]);
  assert.ok(z0 - z1 > 0.6, 'moved forward ' + (z0 - z1).toFixed(2));
});
await check('VR: Y opens menu, laser + trigger presses a button', async () => {
  await ev(v, () => window.ballvr.loco.reset([0, 0.1, 0]));
  await tap(0, 5); await v.waitForFunction(() => window.ballvr.menuOpen && window.ballvr.menuPose);
  await sleep(500);
  // aim the right controller at the "World" tab
  await ev(v, () => {
    const a = window.ballvr, p = a.menuPose.pos, h = a.loco.head;
    const target = [p[0] + (120/1024 - .5)*1.0, p[1] + (0.5 - (92+12+140+30)/720)*(720/1024), p[2]];
    const hand = fake.hands[1], from = [h[0] + hand[0] - fake.head[0], h[1] + hand[1] - fake.head[1], h[2] + hand[2] - fake.head[2]];
    const d = target.map((t, i) => t - from[i]), l = Math.hypot(...d), n = d.map(x => x/l);
    const q = [n[1], -n[0], 0, 1 - n[2]], m = Math.hypot(...q); fake.q = q.map(x => x/m);   // rotate -Z onto n
  });
  await sleep(200); await tap(1, 0);
  assert.equal(await ev(v, () => window.ballvr.panel.tabs[window.ballvr.panel.tab].name), 'World');
  await v.screenshot({ path: '/tmp/vr.png' });
  await tap(0, 5); assert.equal(await ev(v, () => window.ballvr.menuOpen), false);
});
await check('VR: air jump, fly, snap turn', async () => {
  await ev(v, () => { const a = window.ballvr; a.mods.airJump = true; a.loco.reset([0, 4, 0]); });
  await sleep(200); await tap(1, 4);
  assert.ok(await ev(v, () => window.ballvr.loco.vel[1] > 1), 'no air jump');
  await ev(v, () => { const a = window.ballvr; a.mods.fly = true; fake.q = [0.7071, 0, 0, 0.7071]; a.loco.reset([0, 4, 0]); fake.btn[1][0] = 1; });
  await v.waitForFunction(() => window.ballvr.loco.head[1] > 6, null, { timeout: 8000 });
  await ev(v, () => { fake.btn[1][0] = 0; window.ballvr.resetMods(); fake.ax[1] = [0,0,1,0]; });
  await sleep(150); assert.ok(await ev(v, () => Math.abs(window.ballvr.yaw + Math.PI/4) < 0.01), 'no snap turn');
});
await check('VR: camera buttons take a photo and record while in the headset', async () => {
  await ev(v, () => { const a = window.ballvr; a.resetMods(); a.loco.reset([0, 0.1, 0]); a.settings.recRes = '360p'; });
  const n = await ev(v, () => window.ballvr.gallery.items.length);
  await tap(1, 5); await v.waitForFunction(n => window.ballvr.gallery.items.length === n + 1, n);
  await tap(0, 3); await v.waitForFunction(() => window.ballvr.capture.state === 'recording');
  await sleep(2500); await tap(0, 3);
  await v.waitForFunction(() => window.ballvr.capture.state === 'idle' && window.ballvr.gallery.items[0].type === 'video');
  const r = await ev(v, async () => { const el = document.createElement('video'); el.src = URL.createObjectURL(window.ballvr.gallery.items[0].blob); el.muted = true; await el.play(); await new Promise(r => setTimeout(r, 600)); return [el.videoWidth, el.videoHeight]; });
  assert.deepEqual(r, [640, 360]);
  await ev(v, () => window.ballvr.cam.set('third', window.ballvr)); await sleep(800);
  await v.screenshot({ path: '/tmp/vrthird.png' }); await ev(v, () => window.ballvr.cam.set('first', window.ballvr));
});
await check('installed-app launch: manifest is served and VR starts by itself', async () => {
  const res = await fetch(url + '/manifest.webmanifest');
  assert.equal(res.headers.get('content-type'), 'application/manifest+json');
  for (const icon of (await res.json()).icons) assert.equal((await fetch(url + icon.src)).status, 200);
  const p = await open(fakeXR);
  await p.goto(url + '/?app=1');
  await p.waitForFunction(() => window.ballvr?.xr && fake.frames > 5);
});
await check('no page errors', async () => assert.deepEqual(errors.slice(0,3), []));
await browser.close(); server.close(); server.closeAllConnections();
console.log(failed ? failed + ' FAILED' : 'all browser checks passed');
process.exit(failed ? 1 : 0);
