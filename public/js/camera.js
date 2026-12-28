// Where the view comes from: your head, a third-person rig, another player, or a free camera.
import { sweep, slide, depenetrate } from './physics.js';
import * as M from './math.js';

export const VIEWS = { first: 'First person', third: 'Third person', spectate: 'Spectating', free: 'Free camera' };
const HALF = [0.2, 0.2, 0.2];
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const add = (a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const lerp = (a, b, k) => [a[0]+(b[0]-a[0])*k, a[1]+(b[1]-a[1])*k, a[2]+(b[2]-a[2])*k];

// Keep the camera out of boxes: travel from the subject towards the wanted spot and stop early.
export function clearPath(from, to, boxes) {
  const start = depenetrate(from, HALF, boxes);
  return sweep(start, to, HALF, boxes).pos;
}

export class CameraRig {
  constructor() { this.mode = 'first'; this.target = null; this.targetName = ''; this.pos = null; this.free = [0, 3, 0]; this.stable = null; }

  set(mode, app) {
    if (mode === 'free' && !app.modsAllowed()) return app.toast('Free camera works in single-player and private rooms only');
    if (mode === 'spectate') {
      if (!app.remotes.size) return app.toast('Nobody else is here to watch');
      if (!app.remotes.has(this.target)) this.target = app.remotes.keys().next().value;
      this.targetName = app.remotes.get(this.target).name;
    }
    if (mode === 'free') this.free = add(app.loco.head, [0, 0.8, 0]);
    this.mode = mode; this.pos = null;
    app.onViewChange?.();
    app.toast(VIEWS[mode] + (mode === 'spectate' ? ': ' + this.targetName : ''), 2);
  }

  cycle(dir, app) {
    const ids = [...app.remotes.keys()];
    if (!ids.length) return this.set('spectate', app);
    const i = ids.indexOf(this.target);
    this.watch(ids[(i < 0 ? 0 : i + dir + ids.length) % ids.length], app);
  }
  watch(id, app) { if (app.remotes.has(id)) { this.target = id; this.set('spectate', app); } }

  // Leave views that are no longer valid (player left, joined a public room).
  validate(app) {
    if (this.mode === 'free' && !app.modsAllowed()) this.set('first', app);
    if (this.mode === 'spectate' && !app.remotes.has(this.target)) {
      if (app.remotes.size) this.cycle(1, app); else this.set('first', app);
    }
  }

  fly(dt, move, boxes) {
    const r = slide(this.free, add(this.free, [move[0]*dt*5, move[1]*dt*4, move[2]*dt*5]), HALF, boxes);
    this.free = r.pos.map(v => Math.max(-60, Math.min(60, v)));
  }

  // Returns {pos, q?}. q is the suggested look direction; VR keeps the headset's own rotation.
  update(dt, app, boxes, baseYaw, basePitch = 0) {
    const s = app.settings;
    if (this.mode === 'first') return { pos: app.loco.head, q: null };
    if (this.mode === 'free') return { pos: this.free, q: null };
    const p = this.mode === 'spectate' ? app.remotes.get(this.target)?.shown : null;
    const subject = this.mode === 'spectate' ? p?.h : app.loco.head;
    if (!subject) return { pos: this.pos || app.loco.head, q: null };
    const yaw = baseYaw + s.camAngle * Math.PI / 180;
    const pitch = Math.max(-1.3, Math.min(0.6, -s.camPitch * Math.PI / 180 + basePitch));
    const q = M.qmul(M.qyaw(yaw), M.qpitch(pitch));
    const want = clearPath(subject, add(subject, M.qrot(q, [0, 0, s.camDist])), boxes);
    const k = s.camSmooth ? 1 - Math.exp(-dt * 8) : 1;
    // smoothing could cut a corner, so test the smoothed spot again
    this.pos = this.pos ? clearPath(subject, lerp(this.pos, want, k), boxes) : want;
    const d = sub(subject, this.pos);
    return { pos: this.pos, q: M.qmul(M.qyaw(Math.atan2(-d[0], -d[2])), M.qpitch(Math.atan2(d[1], Math.hypot(d[0], d[2])))) };
  }

  // Gentle smoothing for first-person footage. Never applied to what you see in the headset.
  steady(dt, pos, q, on) {
    if (!on || !this.stable || Math.hypot(...sub(pos, this.stable.pos)) > 2) return (this.stable = { pos, q });
    const k = 1 - Math.exp(-dt * 14), sign = q.reduce((t, v, i) => t + v*this.stable.q[i], 0) < 0 ? -1 : 1;
    const nq = this.stable.q.map((v, i) => v + (q[i]*sign - v)*k), l = Math.hypot(...nq) || 1;
    return (this.stable = { pos: lerp(this.stable.pos, pos, k), q: nq.map(v => v/l) });
  }
}
