import { buildMap, colorFor, PALETTES, LANDMARKS, CHECKPOINT_COUNT } from './map.js';
import { Locomotion, vec, sweep, HAND_R } from './physics.js';
import { Room, MODE_NAMES } from './room.js';
import { Renderer } from './renderer.js';
import { Sound } from './audio.js';
import { Panel, W, H } from './ui.js';
import { buildTabs } from './menu.js';
import * as M from './math.js';
import { Gallery, Capture, fmtTime } from './media.js';
import { CameraRig, clearPath } from './camera.js';
import { GalleryView } from './cameraui.js';
import { Wardrobe } from './cosmetics.js';
import { drawPlayer, Effects } from './avatar.js';
import { WardrobeView } from './wardrobe.js';

const DEFAULTS = {
  name: 'Ball' + Math.floor(100 + Math.random()*900), headColor: '#8a5cf0', leftColor: '#3d8bff', rightColor: '#3d8bff',
  rainbow: false, headSize: 1, handSize: 1, invisible: false, quality: 'medium', volume: 0.7, reach: 1.35, push: 1,
  haptics: true, handShadow: true, turn: 'snap', snapAngle: 45, vignette: true, seated: false, notices: true,
  showNames: true, menuButton: 'y', menuDist: 1.1, menuSize: 1, boxSize: 0.6, best: 0,
  camDist: 2.5, camAngle: 0, camPitch: 15, camSmooth: true, camSteady: true,
  recRes: '720p', recFps: 30, recQuality: 'medium', recMic: false, recGame: true, recIndicator: true, effects: 'full',
};
const load = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('ballvr') || '{}') }; } catch { return { ...DEFAULTS }; } };

const $ = id => document.getElementById(id);
const canvas = $('game');
const renderer = new Renderer(canvas);
const sound = new Sound();
const MAP = buildMap();
const START = LANDMARKS['Course start'];

const app = {
  settings: load(),
  mods: { speed: false, superJump: false, lowGrav: false, highGrav: false, airJump: false, freeze: false, fly: false },
  room: null, ws: null, connected: false, offlineRoom: null,
  remotes: new Map(), crumbling: new Map(),
  loco: new Locomotion(), yaw: 0, pitch: 0, headQuat: [0,0,0,1],
  run: { armed: false, active: false, start: 0, cp: 0, modded: false, checkpoint: [...LANDMARKS.Spawn] },
  menuOpen: false, menuAnim: 0, menuPose: null, toasts: [], xr: null, handPos: [[0,0,0],[0,0,0]],

  // ---- cosmetics ----
  wardrobe: new Wardrobe((() => { try { return localStorage; } catch { return null; } })()),
  effects: new Effects(), activity: 0, lastFinishPay: 0,
  reward(n, why) { this.wardrobe.earn(n); this.toast(`+${n} coins: ${why}`, 2.5); },
  lookChanged() { if (!this.room.offline) this.send({ t: 'look', look: this.wardrobe.equipped }); },
  openWardrobe(tab) {
    if (!this.menuOpen) this.toggleMenu(true);
    this.panel.tab = this.panel.tabs.findIndex(t => t.name === 'Cosmetics');
    this.panel.view = this.wardrobeView; this.wardrobeView.open(tab);
  },
  inspect(id) { this.openWardrobe('players'); this.wardrobeView.watching = id; },

  // ---- camera ----
  cam: new CameraRig(), gallery: new Gallery(), shotRequest: false, flash: 0, preview: null,
  screenshot() { this.shotRequest = true; },        // taken on the next frame, from a clean render
  startRecording() {
    const s = this.settings;
    return this.capture.start({ res: s.recRes, fps: s.recFps, quality: s.recQuality, micOn: s.recMic, gameAudio: s.recGame });
  },
  toggleRecording() { this.capture.state === 'idle' ? this.startRecording() : this.capture.stop(); },
  openGallery() {
    if (!this.menuOpen) this.toggleMenu(true);
    this.panel.view = this.galleryView; this.galleryView.id = null; this.galleryView.page = 0;
  },
  openCamera() {
    if (!this.menuOpen) this.toggleMenu(true);
    this.panel.setTab(this.panel.tabs.findIndex(t => t.name === 'Camera'));
  },
  onViewChange() {
    this.loco.touch = [null, null]; this.loco.anchor = [null, null]; this.loco.hands = [null, null]; this.loco.history = [];
    if (this.xr) { this.xr.anchor = null; this.xr.orbitYaw = null; }
  },

  saveSettings() {
    try { localStorage.setItem('ballvr', JSON.stringify(this.settings)); } catch { /* private browsing */ }
    sound.volume = this.settings.volume;
  },
  restoreDefaults() {
    this.settings = Object.assign(this.settings, DEFAULTS, { name: this.settings.name, best: this.settings.best });
    this.resetMods(); this.saveSettings(); this.applyQuality();
  },
  resetMods() { for (const k in this.mods) this.mods[k] = false; },
  applyQuality() {
    renderer.quality = this.settings.quality;
    const layer = this.xr?.session.renderState.baseLayer;
    if (layer && 'fixedFoveation' in layer) layer.fixedFoveation = { low: 1, medium: 0.6, high: 0.2 }[this.settings.quality];
    resize();
  },

  world() { return this.room.world; },
  modsAllowed() { return this.room.modsAllowed; },
  playerList() {
    const me = { id: this.room.you, name: this.settings.name, infected: this.room.infected, me: true };
    return [me, ...[...this.remotes].map(([id, p]) => ({ id, name: p.name, infected: p.infected }))];
  },
  boxes() {
    const now = performance.now();
    return [...MAP, ...this.world().boxes].filter(b => {
      const t = this.crumbling.get(b.id);
      if (t === undefined) return true;
      const age = (now - t) / 1000;
      if (age > 5) { this.crumbling.delete(b.id); return true; }
      return age < 1.2;
    });
  },

  toast(text, secs = 3.5) {
    this.toasts.push({ text, until: performance.now() + secs*1000 });
    if (this.toasts.length > 4) this.toasts.shift();
    this.toastDirty = true;
    const el = $('toast'); el.textContent = text; el.style.opacity = 1;
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => { el.style.opacity = 0; }, secs*1000);
  },

  // ---- rooms and networking ----
  send(msg) {
    if (!this.room.offline) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); return; }
    this.offlineRoom.handle(1, msg);
  },
  goOffline(note, keepServer) {
    if (!keepServer && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'leave' }));
    this.remotes.clear(); this.resetMods();
    const mode = this.room?.mode || 'casual';
    this.offlineRoom = new Room({ code: 'SOLO', offline: true, mode, send: (id, msg) => this.receive(structuredClone(msg), true) });
    this.room = { offline: true, you: 1, mode, world: this.offlineRoom.world, settings: this.offlineRoom.settings, round: this.offlineRoom.round, board: [], modsAllowed: true, isPrivate: true };
    this.offlineRoom.join(1, this.settings.name);
    if (note) this.toast(note);
  },
  connect(announce) {
    if (this.ws && this.ws.readyState <= 1) { if (announce) this.toast(this.connected ? 'Already connected' : 'Connecting…'); return; }
    const url = new URLSearchParams(location.search).get('server') || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
    let ws;
    try { ws = new WebSocket(url); } catch { this.toast('Cannot reach the server'); return; }
    this.ws = ws;
    ws.onopen = () => { this.connected = true; if (announce) this.toast('Connected to server'); };
    ws.onmessage = e => this.receive(JSON.parse(e.data), false);
    ws.onclose = () => {
      const wasOnline = this.room && !this.room.offline;
      this.connected = false;
      if (wasOnline) this.goOffline('Disconnected. Now in single-player.', true);
      else if (announce) this.toast('Cannot reach the server');
    };
  },
  join({ kind, code, mode }) {
    if (!this.connected) { this.toast('No server connection. Try Settings → Reconnect.'); return; }
    this.ws.send(JSON.stringify({ t: 'join', kind, code, mode: mode || this.room.mode, name: this.settings.name }));
  },
  receive(m, local) {
    if (!local && m.t !== 'room' && m.t !== 'hello' && m.t !== 'error' && this.room.offline) return;
    switch (m.t) {
      case 'room': {
        const prev = this.room, changedRoom = !local && (prev.offline || prev.code !== m.code);
        const me = m.players.find(p => p.id === m.you);
        this.room = { offline: local, you: m.you, code: m.code, isPrivate: m.isPrivate, mode: m.mode, host: m.host,
          settings: structuredClone(m.settings), world: structuredClone(m.world), round: m.round, board: m.board, modsAllowed: m.modsAllowed, infected: me?.infected };
        if (!local) {
          const ids = new Set(m.players.map(p => p.id));
          for (const id of this.remotes.keys()) if (!ids.has(id)) this.remotes.delete(id);
          for (const p of m.players) if (p.id !== m.you) {
            const r = this.remotes.get(p.id) || { buf: p.state ? [{ at: performance.now(), s: p.state }] : [] };
            Object.assign(r, { name: p.name, infected: p.infected, look: p.look || {} }); this.remotes.set(p.id, r);
          }
        }
        if (changedRoom) {
          this.effects.clear(); this.lookChanged();
          this.crumbling.clear(); this.run.best = 0;
          this.toast(`${m.isPrivate ? 'Private' : 'Public'} ${MODE_NAMES[m.mode]} room ${m.code}`, 6);
        }
        if (!m.modsAllowed) this.resetMods();
        if (changedRoom || prev.mode !== m.mode) this.enterMode();
        if (!changedRoom && prev.world) {
          if (prev.world.respawnSeq !== m.world.respawnSeq) this.crumbling.clear();
          if (prev.world.resetSeq !== m.world.resetSeq) { this.enterMode(); this.toast('Map reset'); }
        }
        break;
      }
      case 'snap': {
        const at = performance.now();
        for (const [id, s] of m.states) {
          const r = this.remotes.get(id);
          if (!r) continue;
          r.buf.push({ at, s }); if (r.buf.length > 6) r.buf.shift();
        }
        break;
      }
      case 'look': { const r = this.remotes.get(m.id); if (r) r.look = m.look; break; }
      case 'joined': if (this.settings.notices) this.toast(`${m.name} joined`); sound.play('join'); break;
      case 'left': this.remotes.delete(m.id); if (this.settings.notices) this.toast(`${m.name} left`); sound.play('leave'); break;
      case 'tagged': if (m.byId === this.room.you) this.reward(15, 'tag'); this.toast(m.id === this.room.you ? `${m.by} got you! You are infected.` : `${m.by} infected ${m.name}`); sound.play('tag'); break;
      case 'crumbled': if (!this.crumbling.has(m.box) && MAP[m.box]?.float) this.crumbling.set(m.box, performance.now()); break;
      case 'notice': this.toast(m.text); break;
      case 'error': this.toast(m.text); break;
    }
  },

  // ---- moving around ----
  teleport(feet) {
    if (!this.modsAllowed()) return;
    this.run.active = this.run.armed = false;
    this.loco.reset(feet);
  },
  teleportToPlayer(id) {
    const s = this.remotes.get(id)?.buf.at(-1)?.s;
    if (s) this.teleport([s.h[0], s.h[1] + 0.2, s.h[2]]); else this.toast('That player has no position yet');
  },
  respawn() { this.loco.reset(this.run.checkpoint); },
  enterMode() {
    const racing = this.room.mode === 'parkour' || this.room.mode === 'timetrial';
    Object.assign(this.run, { armed: false, active: false, cp: 0, checkpoint: [...(racing ? START : LANDMARKS.Spawn)] });
    this.respawn();
    if (racing) { this.yaw = 0; this.toast('The course runs north from the green pad', 5); }
  },
  spawnBox() {
    const h = this.handPos[1], s = this.settings.boxSize;
    const q = this.headQuat, f = M.qrot(q, [0,0,-1]);
    this.send({ t: 'world', action: 'spawnBox', size: s, pos: [h[0] + f[0]*(s/2+0.35), h[1] + f[1]*(s/2+0.35), h[2] + f[2]*(s/2+0.35)] });
  },

  // ---- menu ----
  toggleMenu(force) {
    this.menuOpen = force ?? !this.menuOpen;
    if (!this.menuOpen) this.galleryView?.media?.pause?.();
    if (this.menuOpen) { this.menuPose = null; this.panel.keyboard = null; this.panel.draw(true); sound.play('click'); }
  },
};

app.panel = new Panel(buildTabs(app), {
  title: { close: () => app.toggleMenu(false) },
  status: () => {
    const r = app.room;
    return `${MODE_NAMES[r.mode]} · ${r.offline ? 'Single-player' : (r.isPrivate ? 'Private ' : 'Public ') + r.code} · ${app.remotes.size + 1} player${app.remotes.size ? 's' : ''}`;
  },
  onClick: () => sound.play('click'),
});
sound.volume = app.settings.volume;
app.capture = new Capture(canvas, sound, app.gallery, text => app.toast(text));
app.galleryView = new GalleryView(app);
app.wardrobeView = new WardrobeView(app);
{ const bonus = app.wardrobe.dailyBonus(); if (bonus) app.toast(`Daily bonus: +${bonus} coins`); }
app.goOffline();
app.applyQuality();

// ---------------------------------------------------------------- simulation
let tagCooldown = 0, netClock = 0;

function effectiveMods(flyDir) {
  const ok = app.modsAllowed(), m = app.mods, w = app.world(), s = app.settings;
  const personal = ok ? (m.lowGrav ? 0.35 : m.highGrav ? 2 : 1) : 1;
  const hunter = app.room.infected ? 1.08 : 1;
  return {
    speed: (ok && m.speed ? 1.7 : 1) * hunter * s.push, jump: (ok && m.superJump ? 1.9 : 1) * s.push,
    gravity: personal * w.gravity, timeScale: w.timeScale, freeze: ok && m.freeze, fly: ok && m.fly, flyDir,
  };
}

function simulate(dt, input, flyDir) {
  const mods = effectiveMods(flyDir);
  const ev = app.loco.step(dt, input, app.boxes(), mods);
  const now = performance.now(), run = app.run, mode = app.room.mode, head = app.loco.head;

  for (const i of ev.slaps) { sound.play('slap', 0.8); app.pulse?.(i, 0.5, 25); }
  if (ev.jumped) sound.play('jump');
  if (ev.landed) sound.play('land', ev.landed / 8);
  if (ev.bounced) sound.play('bounce');

  // coins for actively playing
  const moving = !mods.freeze && !mods.fly && app.cam.mode !== 'spectate' && app.cam.mode !== 'free' && Math.hypot(app.loco.lastDisplacement?.[0] ?? 0, app.loco.lastDisplacement?.[2] ?? 0) / dt > 0.5;
  if (moving && (app.activity += dt) >= 30) { app.activity = 0; app.reward(10, 'playing'); }

  if (app.world().crumble) for (const b of ev.contacts) if (b.float && !app.crumbling.has(b.id)) app.send({ t: 'crumble', box: b.id });

  if (mode === 'parkour' || mode === 'timetrial') {
    const dirty = mods.speed > 1.25 || mods.jump > 1.25 || mods.gravity !== 1 || mods.timeScale !== 1 || mods.fly || (app.modsAllowed() && app.mods.airJump);
    if (run.active && dirty) run.modded = true;
    for (const b of ev.contacts) {
      if (b.t === 'start') Object.assign(run, { armed: true, active: false, cp: 0, checkpoint: [...START] });
      else if (b.t === 'check' && b.cp === run.cp + 1 && run.active) {
        run.cp = b.cp; sound.play('finish'); app.toast(`Checkpoint ${b.cp}/${CHECKPOINT_COUNT}`);
        if (!run.modded) app.reward(5, 'checkpoint');
        if (mode === 'parkour') run.checkpoint = [b.x, b.y + b.h/2 + 0.05, b.z];
      } else if (b.t === 'finish' && run.active && run.cp === CHECKPOINT_COUNT) {
        const time = (now - run.start) / 1000;
        run.active = false; sound.play('finish');
        if (!run.modded && (!app.settings.best || time < app.settings.best)) { app.settings.best = time; app.saveSettings(); }
        app.send({ t: 'finish', time, modded: run.modded });
        if (!run.modded && now - app.lastFinishPay > 60000) { app.lastFinishPay = now; app.reward(50, 'course finished'); }
      }
    }
    if (run.armed && Math.hypot(head[0] - START[0], head[2] - START[2]) > 1.7) Object.assign(run, { armed: false, active: true, start: now, modded: dirty });
  }

  if (head[1] < -10 || Math.abs(head[0]) > 80 || Math.abs(head[2]) > 80) {
    if (mode === 'timetrial') Object.assign(run, { active: false, armed: false, checkpoint: [...START] });
    app.respawn();
  }

  // Infection tagging: my hand touches someone's head/body.
  if (app.cam.mode !== 'spectate' && app.cam.mode !== 'free' && app.room.infected && app.room.round.phase === 'active' && now > tagCooldown) {
    for (const [id, p] of app.remotes) {
      if (p.infected || !p.shown) continue;
      const body = [p.shown.h[0], p.shown.h[1] - 0.2, p.shown.h[2]];
      if (app.loco.hands.some(h => h && Math.min(vec.len(vec.sub(h, p.shown.h)), vec.len(vec.sub(h, body))) < 0.45)) {
        app.send({ t: 'tag', target: id }); tagCooldown = now + 300;
      }
    }
  }
  app.handPos = [0,1].map(i => app.loco.hands[i] || vec.add(head, input.hands[i].offset));

  if (app.room.offline) app.offlineRoom.tick(dt);
  else if ((netClock += dt) >= 0.05) {
    netClock = 0;
    const s = app.settings, ok = app.modsAllowed();
    const r3 = v => v.map(n => Math.round(n*1000)/1000);
    app.send({ t: 'state', s: { h: r3(head), q: r3(app.headQuat), l: r3(app.handPos[0]), r: r3(app.handPos[1]),
      hc: s.headColor, lc: s.leftColor, rc: s.rightColor, rb: s.rainbow,
      hs: ok ? s.headSize : 1, ms: ok ? s.handSize : 1, inv: ok && s.invisible } });
  }
}

function airJump() {
  if (app.modsAllowed() && app.mods.airJump && !app.mods.freeze && !app.loco.wasHolding) {
    app.loco.airJump(app.mods.superJump ? 1.6 : 1); sound.play('jump');
  }
}

// ---------------------------------------------------------------- drawing
function avatarState(st, infected, look) {
  const hue = M.hsl((performance.now() / 4000) % 1);
  const hand = c => infected ? '#ff8a3d' : st.rb ? hue : c;
  return { h: st.h, q: st.q, l: st.l, r: st.r, headColor: infected ? '#ff4d1f' : st.rb ? hue : st.hc,
    leftColor: hand(st.lc), rightColor: hand(st.rc), headScale: st.hs, handScale: st.ms, look, hidden: st.inv };
}

function remoteState(p, now) {
  const b = p.buf;
  if (!b.length) return null;
  const t = now - 100;                    // render slightly in the past and interpolate
  let i = b.length - 1;
  while (i > 0 && b[i-1].at > t) i--;
  const a = b[Math.max(0, i-1)], c = b[i];
  const k = c.at === a.at ? 1 : Math.max(0, Math.min(1, (t - a.at) / (c.at - a.at)));
  const lerp = (x, y) => x.map((v, n) => v + (y[n]-v)*k);
  let q1 = c.s.q; if (a.s.q.reduce((s, v, n) => s + v*q1[n], 0) < 0) q1 = q1.map(v => -v);
  const q = lerp(a.s.q, q1), l = Math.hypot(...q) || 1;
  return { ...c.s, h: lerp(a.s.h, c.s.h), l: lerp(a.s.l, c.s.l), r: lerp(a.s.r, c.s.r), q: q.map(v => v/l) };
}

function ownState() {
  const s = app.settings, ok = app.modsAllowed();
  return avatarState({ h: app.loco.head, q: app.headQuat, l: app.handPos[0], r: app.handPos[1], hc: s.headColor, lc: s.leftColor, rc: s.rightColor,
    rb: s.rainbow, hs: ok ? s.headSize : 1, ms: ok ? s.handSize : 1, inv: ok && s.invisible }, app.room.infected, app.wardrobe.equipped);
}

let sceneTime = 0;
function buildScene(showHead = app.cam.mode !== 'first') {
  const now = performance.now(), t = now / 1000, w = app.world(), s = app.settings;
  const dt = Math.min(0.05, Math.max(0, t - sceneTime)); sceneTime = t;
  renderer.begin();
  const boxes = app.boxes();
  for (const b of boxes) {
    const at = app.crumbling.get(b.id);
    const shake = at === undefined ? 0 : Math.sin(now / 18) * 0.03;
    renderer.cube(b.x + shake, b.y, b.z, b.w, b.h, b.d, at === undefined ? colorFor(b, w.palette) : '#ffffff');
  }
  if (s.handShadow) for (const h of app.handPos) {
    const r = sweep(h, [h[0], h[1]-4, h[2]], [0,0,0], boxes);
    if (r.hit) renderer.cube(r.pos[0], r.pos[1]+0.003, r.pos[2], 0.09, 0.004, 0.09, '#0a0814');
  }
  const detail = s.effects === 'off' ? 0 : s.effects === 'reduced' || s.quality === 'low' ? 0.5 : 1;
  const view = showHead ? app.cam.pos || app.cam.free : app.loco.head;
  const visible = [];
  const player = (key, st, hideHead) => {
    if (st.hidden) return;
    drawPlayer(renderer, st, { t, hideHead, handRadius: HAND_R });
    app.effects.update(key, st, dt, t, view, detail);
    if (!hideHead && detail) visible.push(st);
  };
  player('me', ownState(), !showHead);
  for (const [id, p] of app.remotes) {
    p.shown = remoteState(p, now);
    if (p.shown) player(id, avatarState(p.shown, p.infected, p.look || {}), false);
  }
  app.effects.step(dt);
  if (detail) app.effects.draw(renderer, visible);
  renderer.upload();
}

const textCache = new Map();
function textTexture(lines, key = lines.join('\n'), color = '#ffffff') {
  let e = textCache.get(key);
  if (e) return e;
  if (textCache.size > 60) { for (const v of textCache.values()) renderer.gl.deleteTexture(v.tex); textCache.clear(); }
  const c = document.createElement('canvas'); c.width = 512; c.height = 64 * lines.length;
  const g = c.getContext('2d'); g.font = '700 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((t, i) => {
    const tw = Math.min(500, g.measureText(t).width + 36);
    g.fillStyle = 'rgba(14,11,30,0.78)'; g.beginPath(); g.roundRect(256 - tw/2, i*64 + 6, tw, 52, 14); g.fill();
    g.fillStyle = color; g.fillText(t, 256, i*64 + 33, 480);
  });
  textCache.set(key, e = { tex: renderer.texture(c), ratio: c.height / c.width });
  return e;
}

function hudLines() {
  const now = performance.now();
  app.toasts = app.toasts.filter(t => t.until > now);
  const lines = app.toasts.map(t => t.text);
  const r = app.room;
  if (app.run.active) lines.unshift(`⏱ ${((now - app.run.start)/1000).toFixed(1)}s${app.run.modded ? ' (modded)' : ''}`);
  if (r.mode === 'infection') lines.unshift(r.round.phase === 'waiting' ? 'Infection: waiting for 2 players' : r.round.phase === 'countdown' ? 'Round starting…' : r.round.phase === 'over' ? 'Round over' : r.infected ? 'You are INFECTED: tag them!' : 'Survive!');
  return lines;
}

let uploaded = -1, panelTex = null, hudPos = null;
function drawTags(proj, view, head) {
  if (app.settings.showNames) for (const p of app.remotes.values()) {
    if (!p.shown || p.shown.inv) continue;
    const pos = [p.shown.h[0], p.shown.h[1] + 0.2*p.shown.hs + (p.look?.hat ? 0.4*p.shown.hs : 0.18), p.shown.h[2]];
    const t = textTexture([p.name], 'n:' + p.name + p.infected, p.infected ? '#ff8a3d' : '#ffffff');
    const yaw = Math.atan2(head[0]-pos[0], head[2]-pos[2]);
    renderer.drawQuad(proj, view, M.model(pos, M.qyaw(yaw), [1.1, 1.1*t.ratio, 1]), t.tex);
  }
}

// Things only you see: HUD, recording light, photo preview, flash and menu.
function drawOverlays(proj, view, head, headQ) {
  drawTags(proj, view, head);
  const at = (x, y, z) => vec.add(head, M.qrot(headQ, [x, y, z]));
  if (app.xr) {
    const st = app.capture.state;
    if (app.settings.recIndicator && (st === 'recording' || st === 'paused')) {
      const text = `${st === 'paused' ? '❚❚' : '●'} ${fmtTime(app.capture.elapsed)}`;
      const t = textTexture([text], 'rec:' + text, st === 'paused' ? '#ffd23f' : '#ff4455');
      renderer.drawQuad(proj, view, M.model(at(-0.27, 0.24, -0.8), headQ, [0.34, 0.34*t.ratio, 1]), t.tex, { onTop: true });
    }
    if (app.preview && performance.now() < app.preview.until)
      renderer.drawQuad(proj, view, M.model(at(0.24, -0.16, -0.8), headQ, [0.3, 0.17, 1]), app.preview.tex, { onTop: true });
    const lines = hudLines();
    if (lines.length) {
      const t = textTexture(lines);
      renderer.drawQuad(proj, view, M.model(hudPos, headQ, [0.7, 0.7*t.ratio, 1]), t.tex, { onTop: true });
    }
    if (app.menuOpen && app.menuPose) {
      if (uploaded !== app.panel.version) { panelTex = renderer.texture(app.panel.canvas, panelTex); uploaded = app.panel.version; }
      const { pos, q } = app.menuPose, k = (0.9 + 0.1*app.menuAnim) * app.settings.menuSize;
      renderer.drawQuad(proj, view, M.model(pos, q, [1.0*k, 1.0*H/W*k, 1]), panelTex, { alpha: app.menuAnim, onTop: true });
    }
  }
}

// ---------------------------------------------------------------- WebXR
// ---------------------------------------------------------------- photo and video
// Renders one clean mono picture (no menus or HUD) into the canvas for the camera.
function renderShot(pos, q) {
  const gl = renderer.gl, sky = PALETTES[app.world().palette].sky;
  if (app.xr) {                             // the canvas is not on screen in VR, so size it for the camera
    const { w, h } = app.capture.size(app.capture.state === 'idle' ? app.settings.recRes : app.capture.res);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  const aspect = canvas.width / canvas.height;
  // same framing on tall and wide screens: the 16:9 crop always covers about 100 degrees across
  const tanX = 1.19, fovY = 2 * Math.atan(aspect > 16/9 ? tanX * 9/16 : tanX / aspect);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(...sky, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const proj = M.perspective(fovY, aspect, 0.05, 200), view = M.viewFrom(pos, q);
  renderer.drawScene(proj, view, pos, sky);
  drawTags(proj, view, pos);
}

function runCamera(dt, pos, q) {
  const cap = app.capture, record = cap.due(), shot = app.shotRequest;
  if (app.cam.mode === 'first') ({ pos, q } = app.cam.steady(dt, pos, q, app.settings.camSteady && !shot));
  if (!record && !shot) return;
  renderShot(pos, q);
  if (record) cap.frame();
  if (shot) {
    app.shotRequest = false;
    app.flash = 1; sound.play('shutter');
    $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
    cap.screenshot(app.settings.recRes).then(r => {
      if (!r) return;
      if (app.preview) renderer.gl.deleteTexture(app.preview.tex);
      app.preview = { tex: renderer.texture(r.canvas), until: performance.now() + 3500 };
      $('preview-img').src = r.item.thumb; $('preview-img').style.display = 'block';
      clearTimeout(app.previewTimer); app.previewTimer = setTimeout(() => { $('preview-img').style.display = 'none'; }, 3500);
    }).catch(() => app.toast('Could not save the screenshot'));
  }
}

function rayPanel(origin, dir) {
  if (!app.menuOpen || !app.menuPose) return null;
  const { pos, q } = app.menuPose, k = app.settings.menuSize;
  const n = M.qrot(q, [0,0,1]), denom = dir[0]*n[0] + dir[1]*n[1] + dir[2]*n[2];
  if (denom > -0.05) return null;
  const t = vec.sub(pos, origin).reduce((s, v, i) => s + v*n[i], 0) / denom;
  if (t < 0) return null;
  const local = M.qrot([-q[0],-q[1],-q[2],q[3]], vec.sub(vec.add(origin, vec.mul(dir, t)), pos));
  const x = (local[0]/k + 0.5) * W, y = (0.5 - local[1]/(k*H/W)) * H;
  return x >= 0 && x <= W && y >= 0 && y <= H ? { x, y, t } : null;
}

async function enterVR() {
  sound.unlock();
  const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
  await renderer.gl.makeXRCompatible();
  const layer = new XRWebGLLayer(session, renderer.gl, { framebufferScaleFactor: { low: 0.8, medium: 1, high: 1.2 }[app.settings.quality] });
  session.updateRenderState({ baseLayer: layer, depthNear: 0.05, depthFar: 200 });
  const space = await session.requestReferenceSpace('local-floor');
  app.xr = { session, space, prevLocal: null, prev: [{}, {}], lastT: 0, snapped: false, pads: [null, null] };
  app.applyQuality();
  app.loco.hands = [null, null];
  for (const type of ['selectstart', 'squeezestart']) session.addEventListener(type, () => sound.unlock());
  $('start').style.display = 'none'; app.menuOpen = false;
  app.pulse = (i, strength, ms) => {
    if (app.settings.haptics) app.xr?.pads[i]?.hapticActuators?.[0]?.pulse(strength, ms)?.catch?.(() => {});
  };
  session.addEventListener('end', () => { app.capture.stop(); app.xr = null; app.pulse = null; app.menuOpen = false; app.loco.hands = [null, null]; $('start').style.display = ''; resize(); requestAnimationFrame(flatFrame); });
  session.requestAnimationFrame(xrFrame);
  app.toast(`Push off surfaces with your hands. ${app.settings.menuButton.toUpperCase()} opens the menu.`, 8);
}

function xrFrame(t, frame) {
  const x = app.xr;
  if (!x) return;
  x.session.requestAnimationFrame(xrFrame);
  const viewer = frame.getViewerPose(x.space);
  if (!viewer) return;
  const dt = x.lastT ? Math.min(0.05, (t - x.lastT) / 1000) : 1/72;
  x.lastT = t;
  const s = app.settings;
  const vp = p => [p.x, p.y, p.z], vq = o => [o.x, o.y, o.z, o.w];
  const local = vp(viewer.transform.position), localQ = vq(viewer.transform.orientation);

  const hands = [{ offset: [-0.25, -0.4, -0.2], grip: false }, { offset: [0.25, -0.4, -0.2], grip: false }];
  const ctl = [null, null];
  for (const src of x.session.inputSources) {
    const i = src.handedness === 'left' ? 0 : src.handedness === 'right' ? 1 : -1;
    if (i < 0 || !src.gripSpace) continue;
    const grip = frame.getPose(src.gripSpace, x.space), ray = frame.getPose(src.targetRaySpace, x.space);
    if (!grip) continue;
    const pad = src.gamepad;
    ctl[i] = { grip, ray, pad, btn: n => !!pad?.buttons[n]?.pressed, ax: pad?.axes[2] || 0, ay: pad?.axes[3] || 0 };
    x.pads[i] = pad;
  }
  const pressed = (i, n) => { const now = ctl[i]?.btn(n) || false, was = x.prev[i][n]; x.prev[i][n] = now; return now && !was; };

  // menu button (Y / X on the left controller, B on the right)
  const [mi, mb] = { y: [0, 5], x: [0, 4], b: [1, 5] }[s.menuButton];
  if (pressed(mi, mb)) app.toggleMenu();
  // camera buttons: B takes a photo (right stick click if B opens the menu); left stick click records
  if (pressed(1, s.menuButton === 'b' ? 3 : 5)) app.screenshot();
  if (pressed(0, 3)) app.toggleRecording();
  for (const [i, n] of [[0, 4], [1, 4]]) if (!(mi === i && mb === n) && pressed(i, n)) airJump();

  // turning
  let turn = 0;
  app.cam.validate(app);
  const watching = app.cam.mode === 'spectate' || app.cam.mode === 'free';
  const stick = ctl[1]?.ax || 0, pointing = x.hover;
  if (s.turn === 'snap') {
    if (Math.abs(stick) > 0.7 && !x.snapped && !pointing) { turn = -Math.sign(stick) * s.snapAngle * Math.PI/180; x.snapped = true; }
    if (Math.abs(stick) < 0.3) x.snapped = false;
  } else if (s.turn === 'smooth' && Math.abs(stick) > 0.15 && !pointing) turn = -stick * dt * 2.2;
  if (turn) { app.yaw += turn; app.loco.hands = [null, null]; app.loco.touch = [null, null]; app.loco.anchor = [null, null]; app.loco.history = []; }

  const yq = M.qyaw(app.yaw);
  let headDelta = x.prevLocal ? M.qrot(yq, vec.sub(local, x.prevLocal)) : [0,0,0];
  if (vec.len(headDelta) > 0.4) headDelta = [0,0,0];        // recentre / tracking jump
  x.prevLocal = local;
  app.headQuat = M.qmul(yq, localQ);

  for (let i = 0; i < 2; i++) if (ctl[i]) {
    const off = M.qrot(yq, vec.mul(vec.sub(vp(ctl[i].grip.transform.position), local), s.reach));
    if (s.seated) off[1] -= 0.25;
    hands[i] = { offset: off, grip: ctl[i].btn(1) };
  }

  const fly = [0,0,0];
  for (let i = 0; i < 2; i++) if (ctl[i]?.ray && ctl[i].btn(0) && !(i === 1 && x.hover)) {
    const d = M.qrot(M.qmul(yq, vq(ctl[i].ray.transform.orientation)), [0,0,-1]);
    for (let k = 0; k < 3; k++) fly[k] = d[k];
  }
  if (app.cam.mode === 'free') {
    const dead = v => Math.abs(v) > 0.2 ? v : 0;
    const move = M.qrot(app.headQuat, [dead(ctl[0]?.ax || 0), 0, dead(ctl[0]?.ay || 0)]);
    if (!x.hover) move[1] -= dead(ctl[1]?.ay || 0);
    app.cam.fly(dt, move, app.boxes());
  }
  simulate(dt, watching ? { hands, noHands: true } : { headDelta, hands }, watching ? [0,0,0] : fly);

  buildScene();
  // world-space camera origin. In first person the view sits exactly at your head (full 6DoF).
  // Other views move the rig; the headset still controls where you look and leaning still works.
  let eye = app.loco.head, origin = vec.sub(app.loco.head, M.qrot(yq, local)), rig = null;
  if (app.cam.mode !== 'first') {
    if (x.orbitYaw == null) { const f = M.qrot(app.headQuat, [0,0,-1]); x.orbitYaw = Math.atan2(-f[0], -f[2]) - app.yaw; }
    x.anchor ||= local.slice();
    rig = app.cam.update(dt, app, app.boxes(), app.yaw + x.orbitYaw);
    eye = clearPath(rig.pos, vec.add(rig.pos, M.qrot(yq, vec.sub(local, x.anchor))), app.boxes());
    origin = vec.sub(eye, M.qrot(yq, local));
  }
  const toWorld = p => vec.add(origin, M.qrot(yq, p));

  // floating menu: appears in front of you and stays put
  if (app.menuOpen && (!app.menuPose || vec.len(vec.sub(app.menuPose.pos, eye)) > s.menuDist + 0.8)) {
    const f = M.qrot(app.headQuat, [0,0,-1]), yaw = Math.atan2(-f[0], -f[2]);
    const off = M.qrot(M.qyaw(yaw), [0, -0.12, -s.menuDist]);
    app.menuPose = { pos: vec.add(eye, off), q: M.qyaw(yaw), rel: off };
  }
  if (app.menuOpen) app.menuPose.pos = vec.add(eye, app.menuPose.rel);
  app.menuAnim = app.menuOpen ? Math.min(1, app.menuAnim + dt*6) : 0;

  // laser pointer on the right controller
  x.hover = null;
  if (ctl[1]?.ray) {
    const o = toWorld(vp(ctl[1].ray.transform.position));
    const d = M.qrot(M.qmul(yq, vq(ctl[1].ray.transform.orientation)), [0,0,-1]);
    const hit = rayPanel(o, d);
    const click = pressed(1, 0);
    if (hit) {
      x.hover = hit; app.panel.pointer(hit.x, hit.y);
      if (click) { app.panel.click(hit.x, hit.y); app.pulse?.(1, 0.3, 15); x.dragX = hit.x; }
      else if (ctl[1].btn(0) && x.dragX != null) { app.panel.drag(hit.x, hit.y, hit.x - x.dragX); x.dragX = hit.x; }
      else x.dragX = null;
      const sy = ctl[1].ay;
      if (Math.abs(sy) > 0.2) app.panel.scrollBy(sy * dt * 700);
    } else app.panel.pointer(null);
  }
  if (app.menuOpen) app.panel.draw();

  // the camera films first, before the laser pointer is added to the scene
  runCamera(dt, rig ? rig.pos : app.loco.head, rig?.q || app.headQuat);
  if (x.hover) {   // laser beam dots
    const o = toWorld(vp(ctl[1].ray.transform.position)), d = M.qrot(M.qmul(yq, vq(ctl[1].ray.transform.orientation)), [0,0,-1]);
    for (let k = 1; k <= 8; k++) renderer.sphere(vec.add(o, vec.mul(d, x.hover.t * k/8)), k === 8 ? 0.015 : 0.006, '#c4b5fd');
    renderer.upload();
  }

  const want = vec.add(eye, M.qrot(app.headQuat, [0, -0.22, -1]));
  hudPos = hudPos && vec.len(vec.sub(hudPos, want)) < 1.5 ? vec.add(hudPos, vec.mul(vec.sub(want, hudPos), Math.min(1, dt*8))) : want;

  const gl = renderer.gl, layer = x.session.renderState.baseLayer, sky = PALETTES[app.world().palette].sky;
  gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
  gl.clearColor(...sky, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const originInv = M.viewFrom(origin, yq);
  const speed = vec.len(app.loco.vel);
  for (const view of viewer.views) {
    const vpRect = layer.getViewport(view);
    gl.viewport(vpRect.x, vpRect.y, vpRect.width, vpRect.height);
    const vm = M.mul(view.transform.inverse.matrix, originInv);
    const eye = toWorld(vp(view.transform.position));
    renderer.drawScene(view.projectionMatrix, vm, eye, sky);
    drawOverlays(view.projectionMatrix, vm, eye, app.headQuat);
    if (s.vignette && speed > 3 && app.cam.mode === 'first') renderer.vignette(Math.min(0.85, (speed-3)/4));
    if (app.flash > 0) renderer.vignette(0, app.flash * 0.8);
  }
  app.flash = Math.max(0, app.flash - dt*4);
}

// ---------------------------------------------------------------- flat-screen preview
const keys = {};
let lastFlat = 0;
function resize() {
  if (app.xr) return;
  const dpr = Math.min(devicePixelRatio || 1, { low: 0.75, medium: 1.25, high: 2 }[app.settings.quality]);
  canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
}
function flatFrame(t) {
  if (app.xr) return;
  requestAnimationFrame(flatFrame);
  const dt = lastFlat ? Math.min(0.05, (t - lastFlat) / 1000) : 1/60;
  lastFlat = t;
  const q = M.qmul(M.qyaw(app.yaw), M.qpitch(app.pitch));
  app.headQuat = q;
  const fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), side = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const move = M.qrot(M.qyaw(app.yaw), [side, 0, -fwd]), n = Math.hypot(move[0], move[2]) || 1;
  app.cam.validate(app);
  const watching = app.cam.mode === 'spectate' || app.cam.mode === 'free';
  if (app.cam.mode === 'free') {
    const m3 = M.qrot(q, [side, 0, -fwd]);
    m3[1] += (keys.Space ? 1 : 0) - (keys.ShiftLeft ? 1 : 0);
    app.cam.fly(dt, m3, app.boxes());
  }
  const mods = effectiveMods();
  const fly = vec.add(M.qrot(q, [0,0,-fwd]), M.qrot(q, [side,0,0]));
  if (!watching && !mods.fly && !mods.freeze && (fwd || side)) { app.loco.vel[0] = move[0]/n * 3.2 * mods.speed; app.loco.vel[2] = move[2]/n * 3.2 * mods.speed; }
  const hands = [-1, 1].map(k => ({ offset: M.qrot(q, [k*0.28, -0.2, -0.5]), grip: false }));
  app.loco.hands = [null, null];
  simulate(dt, { hands, noHands: true }, watching ? [0,0,0] : fly);
  if (app.menuOpen) app.panel.draw();
  app.panel.canvas.style.display = app.menuOpen ? 'block' : 'none';

  buildScene();
  const rig = app.cam.update(dt, app, app.boxes(), app.yaw, app.cam.mode === 'first' ? 0 : app.pitch);
  const eye = rig.pos, eyeQ = app.cam.mode === 'spectate' || app.cam.mode === 'third' ? rig.q || q : q;
  runCamera(dt, eye, eyeQ);
  const gl = renderer.gl, sky = PALETTES[app.world().palette].sky;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(...sky, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const proj = M.perspective(1.25, canvas.width / canvas.height, 0.05, 200);
  const view = M.viewFrom(eye, eyeQ);
  renderer.drawScene(proj, view, eye, sky);
  drawOverlays(proj, view, eye, eyeQ);
  const extra = hudLines().filter(l => !app.toasts.some(x => x.text === l));
  $('hud').textContent = extra.join('  ·  ');
  const st = app.capture.state, rec = $('rec');
  rec.style.display = app.settings.recIndicator && (st === 'recording' || st === 'paused') ? 'block' : 'none';
  rec.textContent = `${st === 'paused' ? '❚❚' : '●'} ${fmtTime(app.capture.elapsed)}`;
}

// ---- DOM events ----
addEventListener('resize', resize);
addEventListener('keydown', e => {
  keys[e.code] = true;
  if ((e.code === 'KeyM' || e.code === 'Tab') && !app.xr) { e.preventDefault(); $('start').style.display = 'none'; app.toggleMenu(); }
  if (!app.xr && !app.panel.keyboard && !e.repeat) { if (e.code === 'KeyP') app.screenshot(); if (e.code === 'KeyV') app.toggleRecording(); }
  if (e.code === 'Space') { e.preventDefault(); if (app.cam.mode === 'free') return; if (app.loco.grounded && !app.mods.freeze) { app.loco.vel[1] = 4.2 * effectiveMods().jump; sound.play('jump'); } else airJump(); }
  if (e.code === 'KeyR') app.respawn();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
let drag = null;
canvas.addEventListener('pointerdown', e => { sound.unlock(); drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  app.yaw -= (e.clientX - drag[0]) * 0.005;
  app.pitch = Math.max(-1.45, Math.min(1.45, app.pitch - (e.clientY - drag[1]) * 0.005));
  drag = [e.clientX, e.clientY];
});
const panelXY = e => { const r = app.panel.canvas.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
app.panel.canvas.id = 'panel';
document.body.appendChild(app.panel.canvas);
let panelDrag = null;
app.panel.canvas.addEventListener('pointermove', e => {
  const [x, y] = panelXY(e); app.panel.pointer(x, y);
  if (panelDrag != null && e.buttons) { app.panel.drag(x, y, x - panelDrag); panelDrag = x; }
});
addEventListener('pointerup', () => { panelDrag = null; });
app.panel.canvas.addEventListener('pointerdown', e => { sound.unlock(); const [x, y] = panelXY(e); panelDrag = x; app.panel.click(x, y); });
app.panel.canvas.addEventListener('wheel', e => { e.preventDefault(); app.panel.scrollBy(e.deltaY); }, { passive: false });
$('preview').onclick = () => { sound.unlock(); $('start').style.display = 'none'; };
$('styleBtn').onclick = () => { sound.unlock(); $('start').style.display = 'none'; app.openWardrobe(); };
$('camBtn').onclick = () => { sound.unlock(); $('start').style.display = 'none'; app.openCamera(); };
$('menuBtn').onclick = () => { sound.unlock(); $('start').style.display = 'none'; app.toggleMenu(); };

const vrButton = $('vr');
if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then(ok => {
  if (!ok) return;
  vrButton.disabled = false; vrButton.textContent = 'Enter VR';
  vrButton.onclick = () => enterVR().catch(err => app.toast('Could not start VR: ' + err.message, 8));
  // launched as an installed app: go straight into VR (the button stays as a fallback)
  if (new URLSearchParams(location.search).has('app')) enterVR().catch(() => {});
});
if (!isSecureContext) $('note').textContent = 'VR needs HTTPS (or localhost). See README.';

app.connect();
// keep the link alive, and reconnect quietly if the server or Wi-Fi drops
setInterval(() => { if (app.ws?.readyState === 1) app.ws.send('{"t":"ping"}'); else app.connect(); }, 8000);
resize();
requestAnimationFrame(flatFrame);
window.ballvr = app;   // handy for debugging from the console
window.ballvrSound = sound;
