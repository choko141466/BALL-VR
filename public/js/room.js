// Room rules. Runs on the server for online play and in the browser for single-player.
import { cleanLook } from './cosmetics.js';

export const MODES = ['casual', 'infection', 'parkour', 'sandbox', 'timetrial'];
export const MODE_NAMES = { casual:'Casual', infection:'Infection', parkour:'Parkour', sandbox:'Sandbox', timetrial:'Time Trial' };
export const MAX_SPAWNED = 60;

const num = (v, lo, hi, dflt) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
const vec3 = (v, dflt = [0,0,0]) => Array.isArray(v) && v.length === 3 ? v.map((n, i) => num(n, -200, 200, dflt[i])) : dflt;
const color = (c, d) => /^#[0-9a-f]{6}$/i.test(c) ? c : d;
export const cleanName = n => String(n ?? '').replace(/[^\w \-]/g, '').trim().slice(0, 14) || 'Player';

export function defaultWorld() { return { gravity: 1, timeScale: 1, palette: 0, crumble: false, boxes: [], respawnSeq: 0, resetSeq: 0 }; }

export class Room {
  constructor({ code, isPrivate = false, mode = 'casual', offline = false, send }) {
    Object.assign(this, { code, isPrivate: isPrivate || offline, offline, send });
    this.mode = MODES.includes(mode) ? mode : 'casual';
    this.players = new Map();
    this.hostId = null;
    this.settings = { maxPlayers: 10, guestMods: false, locked: false };
    this.world = defaultWorld();
    this.board = [];
    this.round = { phase: 'waiting', t: 0 };
    this.boxSeq = 0;
  }

  modsAllowed(id) { return this.isPrivate && (id === this.hostId || this.settings.guestMods); }
  isHost(id) { return this.isPrivate && id === this.hostId; }
  broadcast(msg, except) { for (const id of this.players.keys()) if (id !== except) this.send(id, msg); }
  info(id) {
    return { t: 'room', code: this.code, isPrivate: this.isPrivate, mode: this.mode, host: this.hostId,
      settings: this.settings, world: this.world, round: this.round, board: this.board,
      you: id, modsAllowed: this.modsAllowed(id),
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, infected: p.infected, state: p.state, look: p.look })) };
  }
  sync() { for (const id of this.players.keys()) this.send(id, this.info(id)); }

  join(id, name) {
    if (this.players.size >= this.settings.maxPlayers) return 'Room is full';
    if (this.settings.locked) return 'Room is locked';
    const p = { id, name: cleanName(name), infected: false, state: null, look: {} };
    this.broadcast({ t: 'joined', id, name: p.name });
    this.players.set(id, p);
    if (!this.hostId) this.hostId = id;
    if (this.mode === 'infection' && this.round.phase === 'active') p.infected = true;
    this.sync();
    return null;
  }

  leave(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (this.hostId === id) this.hostId = this.players.keys().next().value ?? null;
    this.broadcast({ t: 'left', id, name: p.name });
    this.checkRound();
    this.sync();
  }

  sanitizeState(id, s) {
    const out = {
      h: vec3(s.h), q: Array.isArray(s.q) && s.q.length === 4 ? s.q.map(n => num(n, -1, 1, 0)) : [0,0,0,1],
      l: vec3(s.l), r: vec3(s.r), hc: color(s.hc, '#8a5cf0'), lc: color(s.lc, '#3d8bff'), rc: color(s.rc, '#3d8bff'),
      rb: !!s.rb, hs: num(s.hs, 0.4, 3, 1), ms: num(s.ms, 0.4, 3, 1), inv: !!s.inv,
    };
    if (!this.modsAllowed(id)) { out.hs = 1; out.ms = 1; out.inv = false; }
    return out;
  }

  handle(id, m) {
    const p = this.players.get(id);
    if (!p || !m || typeof m !== 'object') return;
    switch (m.t) {
      case 'state': if (m.s) p.state = this.sanitizeState(id, m.s); break;
      case 'look': p.look = cleanLook(m.look); this.broadcast({ t: 'look', id, look: p.look }, id); break;
      case 'name': p.name = cleanName(m.name); this.sync(); break;
      case 'world': this.worldAction(id, m); break;
      case 'crumble': if (this.world.crumble && Number.isInteger(m.box)) this.broadcast({ t: 'crumbled', box: m.box }); break;
      case 'mode':
        if (!this.isHost(id) || !MODES.includes(m.mode)) return this.deny(id);
        this.mode = m.mode; this.board = []; this.resetRound(); this.sync(); break;
      case 'settings': {
        if (!this.isHost(id)) return this.deny(id);
        const s = m.settings || {};
        if ('maxPlayers' in s) this.settings.maxPlayers = Math.round(num(s.maxPlayers, 2, 16, 10));
        if ('guestMods' in s) this.settings.guestMods = !!s.guestMods;
        if ('locked' in s) this.settings.locked = !!s.locked;
        this.sync(); break;
      }
      case 'tag': this.tag(id, m.target); break;
      case 'finish': {
        if (!(m.time > 3 && m.time < 3600) || (this.mode !== 'timetrial' && this.mode !== 'parkour')) return;
        const time = Math.round(m.time * 100) / 100;
        this.broadcast({ t: 'notice', text: `${p.name} finished in ${time.toFixed(2)}s${m.modded ? ' (modded)' : ''}` });
        if (!m.modded) {
          const old = this.board.find(e => e.id === id);
          if (!old) this.board.push({ id, name: p.name, time }); else if (time < old.time) old.time = time;
          this.board.sort((a, b) => a.time - b.time); this.board.length = Math.min(8, this.board.length);
          this.sync();
        }
        break;
      }
    }
  }

  deny(id) { this.send(id, { t: 'notice', text: 'Only allowed for the host of a private room' }); }

  worldAction(id, m) {
    if (!this.modsAllowed(id)) return this.deny(id);
    const w = this.world;
    switch (m.action) {
      case 'gravity': w.gravity = num(m.value, 0.1, 3, 1); break;
      case 'timeScale': w.timeScale = num(m.value, 0.25, 2, 1); break;
      case 'palette': w.palette = Math.round(num(m.value, 0, 3, 0)); break;
      case 'crumble': w.crumble = !!m.value; break;
      case 'respawn': w.respawnSeq++; break;
      case 'reset': this.world = { ...defaultWorld(), respawnSeq: w.respawnSeq + 1, resetSeq: w.resetSeq + 1 }; this.resetRound(); break;
      case 'spawnBox': {
        if (this.mode !== 'sandbox' || w.boxes.length >= MAX_SPAWNED) return;
        const [x, y, z] = vec3(m.pos), s = num(m.size, 0.3, 2, 0.6);
        w.boxes.push({ id: 1000 + this.boxSeq++, x, y, z, w: s, h: s, d: s, c: 'abcd'[this.boxSeq % 4], t: 'solid' });
        break;
      }
      case 'removeBox': w.boxes.pop(); break;
      case 'clearBoxes': w.boxes = []; break;
      default: return;
    }
    this.sync();
  }

  // ---- Infection ----
  resetRound() {
    this.round = { phase: 'waiting', t: 0 };
    for (const p of this.players.values()) p.infected = false;
  }
  tag(id, targetId) {
    const a = this.players.get(id), b = this.players.get(targetId);
    if (this.mode !== 'infection' || this.round.phase !== 'active' || !a?.infected || !b || b.infected || !a.state || !b.state) return;
    const dist = h => Math.hypot(h[0]-b.state.h[0], h[1]-b.state.h[1], h[2]-b.state.h[2]);
    if (Math.min(dist(a.state.l), dist(a.state.r)) > 1.0) return;   // server-side reach check (with lag slack)
    b.infected = true;
    this.broadcast({ t: 'tagged', id: b.id, name: b.name, by: a.name, byId: a.id });
    this.checkRound();
    this.sync();
  }
  checkRound() {
    if (this.mode !== 'infection' || this.round.phase !== 'active') return;
    const all = [...this.players.values()];
    if (all.length < 2) { this.resetRound(); return; }
    if (all.every(p => p.infected)) {
      this.round = { phase: 'over', t: 6 };
      this.broadcast({ t: 'notice', text: 'Everyone is infected! New round soon.' });
    } else if (!all.some(p => p.infected)) this.infectRandom();
  }
  infectRandom() {
    const all = [...this.players.values()];
    const p = all[Math.floor(Math.random() * all.length)];
    p.infected = true;
    this.broadcast({ t: 'notice', text: `${p.name} is infected. Run!` });
  }
  tick(dt) {
    if (this.mode !== 'infection') return;
    const r = this.round;
    if (r.phase === 'waiting' && this.players.size >= 2) { this.round = { phase: 'countdown', t: 5 }; this.sync(); return; }
    if (r.phase === 'countdown' && this.players.size < 2) { this.resetRound(); this.sync(); return; }
    if (r.phase === 'countdown' || r.phase === 'over') {
      r.t -= dt;
      if (r.t > 0) return;
      if (r.phase === 'over') this.resetRound();
      else { this.round = { phase: 'active', t: 0 }; this.infectRandom(); }
      this.sync();
    }
  }
}
