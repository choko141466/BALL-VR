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
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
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
