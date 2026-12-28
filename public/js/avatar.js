// The spherical player: 3D cosmetic shapes and capped particle effects.
import * as M from './math.js';

export const HEAD_DIA = 0.34;
const GOLD = '#ffc83d', DARK = '#15131f', WHITE = '#ffffff', RED = '#e8404f', PINK = '#ff7ab8', BLUE = '#3d6fe0';
// part: [shape, position, size, colour, rotationDegrees?, emissive?]   units: head radius; -z is the face
const c = (p, k, col, r, e) => ['cube', p, k, col, r, e], s = (p, k, col, r, e) => ['sphere', p, k, col, r, e];
const cy = (p, k, col, r, e) => ['cyl', p, k, col, r, e], cn = (p, k, col, r, e) => ['cone', p, k, col, r, e];
const both = f => [...f(-1), ...f(1)];
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * Math.PI * 2, i));

const cap = col => () => [s([0,0.62,0], [1.95,1.15,1.95], col), c([0,0.72,-1.15], [1.1,0.14,0.85], col, [-8,0,0]), s([0,1.22,0], [0.22,0.14,0.22], WHITE)];
const hat = (brim, crown, col, band) => () => [cy([0,0.82,0], [brim,0.12,brim], col), cy([0,0.86+crown/2,0], [1.3,crown,1.3], col), cy([0,1.02,0], [1.34,0.22,1.34], band)];

export const SHAPES = {
  cap: cap(RED), cap_blue: cap('#27347a'),
  beanie: () => [s([0,0.55,0], [2.02,1.35,2.02], '#2bb3c9'), cy([0,0.55,0], [2.08,0.34,2.08], '#1c8093'), s([0,1.33,0], [0.55,0.55,0.55], WHITE)],
  party: () => [cn([0,1.65,0], [1.15,1.6,1.15], PINK), cy([0,1.15,0], [0.84,0.14,0.84], GOLD), cy([0,1.75,0], [0.46,0.12,0.46], '#4ade80'), s([0,2.5,0], [0.35,0.35,0.35], GOLD)],
  headphones: () => [c([0,1.12,0], [1.7,0.16,0.3], DARK), ...both(x => [c([x*0.95,0.75,0], [0.16,0.8,0.3], DARK, [0,0,x*30]), cy([x*1.1,0.1,0], [0.8,0.36,0.8], '#8a5cf0', [0,0,90])])],
  cat: () => both(x => [cn([x*0.55,1.1,0], [0.7,0.75,0.4], '#3a3550', [0,0,-x*22]), cn([x*0.55,1.08,-0.14], [0.4,0.45,0.2], PINK, [0,0,-x*22])]),
  cowboy: () => [cy([0,0.8,0], [2.9,0.1,2.3], '#8b5a2b'), ...both(x => [c([x*1.33,0.92,0], [0.45,0.1,1.3], '#8b5a2b', [0,0,x*30])]), cy([0,1.2,0], [1.25,0.75,1.25], '#8b5a2b'), cy([0,0.95,0], [1.3,0.18,1.3], DARK)],
  tophat: hat(2.1, 1.3, DARK, RED),
  viking: () => [s([0,0.55,0], [2.04,1.3,2.04], '#9aa2b5'), cy([0,0.62,0], [2.1,0.22,2.1], '#6b5a3a'), ...both(x => [cn([x*1.15,1.05,0], [0.45,1.1,0.45], '#f3ead2', [0,0,-x*48])])],
  wizard: () => [cy([0,0.78,0], [2.6,0.1,2.6], '#35288a'), cn([0,1.85,0], [1.45,2.1,1.45], '#4534b0'), ...ring(4, (a, i) => s([Math.sin(a)*0.52, 1.25+i*0.18, -Math.cos(a)*0.52+i*0.03], [0.17,0.17,0.17], GOLD, null, 1))],
  crown: () => [cy([0,1.0,0], [1.35,0.36,1.35], GOLD), ...ring(6, a => cn([Math.sin(a)*0.56, 1.42, Math.cos(a)*0.56], [0.3,0.5,0.3], GOLD)), ...ring(3, a => s([Math.sin(a+Math.PI)*0.68, 1.0, Math.cos(a+Math.PI)*0.68], [0.2,0.2,0.2], RED, null, 1))],
  propeller: t => [...cap(BLUE)(), cy([0,1.38,0], [0.1,0.4,0.1], DARK), ...ring(2, (a, i) => c([Math.sin(t*9+a)*0.5, 1.58, Math.cos(t*9+a)*0.5], [0.3,0.06,1.0], i ? GOLD : RED, [0, (t*9+a)*180/Math.PI, 0]))],
  halo: t => ring(16, a => s([Math.sin(a)*0.75, 1.55 + Math.sin(t*2)*0.12, Math.cos(a)*0.75], [0.22,0.16,0.22], Math.sin(t*3 + a) > 0 ? '#fff3b0' : GOLD, null, 1)),
  santa: () => [cy([0,0.82,0], [1.75,0.34,1.75], WHITE), cn([0.12,1.55,0], [1.4,1.3,1.4], RED, [0,0,-18]), s([0.46,2.18,0], [0.45,0.45,0.45], WHITE)],
  pumpkin: () => [s([0,0.75,0], [2.05,1.1,2.05], '#f28c28'), ...ring(6, a => s([Math.sin(a)*0.55,0.8,Math.cos(a)*0.55], [0.85,0.95,0.85], '#ff9d3a')), cy([0,1.4,0], [0.24,0.4,0.24], '#4d7c2f', [0,0,14])],
  flower: () => [...ring(6, a => s([0.5+Math.sin(a)*0.34, 1.02+Math.cos(a)*0.34, -0.45], [0.38,0.38,0.2], PINK)), s([0.5,1.02,-0.55], [0.34,0.34,0.24], GOLD), c([0.05,0.95,-0.42], [0.55,0.1,0.25], '#4ade80', [0,0,20])],
  sunhat: () => [cy([0,0.8,0], [3.0,0.1,3.0], '#e9d18a'), s([0,0.95,0], [1.45,0.8,1.45], '#e9d18a'), cy([0,0.95,0], [1.5,0.18,1.5], '#2bb3c9')],
  ny2027: t => [cn([0,1.7,0], [1.2,1.7,1.2], '#27347a'), cy([0,0.92,0], [1.22,0.16,1.22], GOLD), ...ring(6, a => s([Math.sin(a+t)*0.9, 2.55+Math.sin(a*2+t*3)*0.25, Math.cos(a+t)*0.9], [0.14,0.14,0.14], M.hsl((a/6.28 + t*0.3) % 1), null, 1)), s([0,2.6,0], [0.35,0.35,0.35], GOLD, null, 1)],
  wings: t => both(x => [0,1,2].map(i => c([x*(1.35+i*0.42), 0.35-i*0.2+Math.sin(t*5)*0.18*(i+1), 0.65], [0.5,0.95-i*0.22,0.12], i ? '#c4b5fd' : WHITE, [0, -x*20, x*(20+Math.sin(t*5)*18)]))),
  orbit: t => ring(3, a => c([Math.sin(a+t*1.8)*1.75, 0.55+Math.sin(t*2+a)*0.3, Math.cos(a+t*1.8)*1.75], [0.36,0.36,0.36], M.hsl((a/6.28 + t*0.15) % 1), [t*90, t*120, 0], 1)),
  founder: t => [c([0,1.95+Math.sin(t*2)*0.1,0], [0.45,0.45,0.45], '#ff4fd8', [45, t*80, 45], 1), ...ring(3, a => c([Math.sin(a-t*2)*0.55, 1.95, Math.cos(a-t*2)*0.55], [0.14,0.14,0.14], '#8af7ff', [45,45,0], 1))],

  shades: () => [...both(x => [c([x*0.38,0.2,-1.14], [0.6,0.38,0.12], DARK)]), c([0,0.3,-1.14], [0.24,0.08,0.1], DARK), ...both(x => [c([x*0.82,0.3,-0.75], [0.08,0.08,0.85], DARK, [0,-x*20,0])])],
  heart_glasses: () => both(x => [s([x*0.38-0.12,0.28,-1.13], [0.34,0.34,0.12], RED), s([x*0.38+0.12,0.28,-1.13], [0.34,0.34,0.12], RED), c([x*0.38,0.17,-1.13], [0.34,0.34,0.11], RED, [0,0,45])]),
  nerd: () => [...both(x => ring(12, a => s([x*0.4+Math.sin(a)*0.31, 0.2+Math.cos(a)*0.31, -1.14], [0.09,0.09,0.09], DARK))), c([0,0.25,-1.14], [0.2,0.07,0.07], DARK)],
  glasses3d: () => [c([0,0.2,-1.12], [1.65,0.6,0.08], WHITE), c([-0.38,0.2,-1.18], [0.56,0.38,0.06], RED), c([0.38,0.2,-1.18], [0.56,0.38,0.06], '#2bd9ff')],
  visor: t => [c([0,0.22,-1.14], [1.6,0.34,0.14], DARK), c([Math.sin(t*3)*0.55,0.22,-1.23], [0.34,0.14,0.05], '#22d3ee', null, 1), ...both(x => [c([x*0.82,0.22,-0.72], [0.12,0.2,0.9], '#8a5cf0', [0,-x*18,0])])],
  monocle: () => [...ring(12, a => s([0.4+Math.sin(a)*0.33, 0.2+Math.cos(a)*0.33, -1.14], [0.09,0.09,0.09], GOLD)), c([0.72,-0.3,-0.98], [0.04,0.8,0.04], GOLD, [0,0,15])],
  mask_med: () => [s([0,-0.38,-0.72], [1.35,0.8,0.7], '#9fd8ef'), ...both(x => [c([x*0.78,-0.25,-0.55], [0.06,0.06,0.8], WHITE, [0,-x*25,0])])],
  mask_ninja: () => [s([0,-0.34,-0.06], [2.04,1.3,2.04], '#22202e'), ...both(x => [c([x*0.25,-0.1,1.1], [0.22,0.75,0.1], '#22202e', [0,0,x*25])])],
  mask_robot: t => [c([0,-0.48,-0.86], [1.25,0.6,0.4], '#9aa2b5'), ...[-0.34,0,0.34].map((x, i) => c([x,-0.48,-1.09], [0.2,0.14,0.05], Math.sin(t*6 + i) > 0 ? '#4ade80' : '#1f6b3a', null, 1))],
  stache: () => both(x => [s([x*0.24,-0.25,-1.0], [0.52,0.2,0.2], '#3a2418', [0,x*16,x*8]), s([x*0.55,-0.17,-0.88], [0.18,0.18,0.16], '#3a2418')]),
  stache_big: () => both(x => [s([x*0.3,-0.34,-0.98], [0.7,0.42,0.32], '#b8b2a6', [0,x*18,-x*18]), s([x*0.56,-0.55,-0.86], [0.3,0.5,0.24], '#b8b2a6')]),
  blush: () => both(x => [s([x*0.62,-0.14,-0.8], [0.36,0.22,0.14], '#ff6f9f', [0,-x*38,0])]),
  bandage: () => [c([-0.55,0.62,-0.72], [0.55,0.18,0.1], '#e9c39b', [30,35,30]), c([-0.55,0.62,-0.74], [0.18,0.55,0.1], '#e9c39b', [30,35,30])],
  warpaint: () => both(x => [c([x*0.62,-0.06,-0.82], [0.5,0.09,0.1], RED, [0,-x*38,x*12]), c([x*0.62,-0.24,-0.82], [0.5,0.09,0.1], GOLD, [0,-x*38,x*12])]),
  star_sticker: () => [0, 36, 72, 108, 144].map(d => c([0.55,0.64,-0.75], [0.46,0.11,0.07], GOLD, [28,-36,d], 1)),
  smile: () => [-2,-1,0,1,2].map(i => s([i*0.16,-0.48+i*i*0.045,-0.9], [0.17,0.17,0.12], DARK)),
  frown: () => [-2,-1,0,1,2].map(i => s([i*0.16,-0.42-i*i*0.045,-0.9], [0.17,0.17,0.12], DARK)),
  surprised: () => [s([0,-0.48,-0.88], [0.34,0.44,0.2], DARK)],
  tongue: () => [...[-2,-1,0,1,2].map(i => s([i*0.16,-0.42+i*i*0.04,-0.91], [0.17,0.14,0.12], DARK)), s([0.08,-0.62,-0.9], [0.34,0.42,0.14], PINK)],
  grin: () => [c([0,-0.45,-0.91], [0.9,0.36,0.12], DARK), c([0,-0.4,-0.97], [0.78,0.14,0.04], WHITE), ...both(x => [s([x*0.45,-0.42,-0.9], [0.2,0.3,0.14], DARK)])],
};

function eyes(style, t) {
  const eye = (x, white, pupil, y = 0.2) => [s([x,y,-0.86], white, WHITE), s([x,y,-0.86-white[2]/2], pupil, '#101018')];
  if (style === 'eyes_cyclops') return eye(0, [0.85,0.85,0.45], [0.38,0.38,0.2]);
  const x = 0.38;
  if (style === 'eyes_big') return both(k => eye(k*0.4, [0.68,0.68,0.4], [0.4,0.4,0.2]));
  if (style === 'eyes_sleepy') return both(k => [...eye(k*x, [0.5,0.3,0.34], [0.2,0.16,0.14], 0.16), c([k*x,0.34,-0.99], [0.52,0.1,0.14], DARK)]);
  if (style === 'eyes_angry') return both(k => [...eye(k*x, [0.5,0.46,0.34], [0.22,0.22,0.14]), c([k*x,0.5,-0.98], [0.6,0.13,0.14], DARK, [0,0,k*24])]);
  if (style === 'eyes_star') return both(k => [s([k*x,0.2,-0.86], [0.52,0.52,0.34], DARK), ...[0,45,90,135].map(d => c([k*x,0.2,-1.05], [0.46,0.09,0.05], GOLD, [0,0,d + t*40], 1))]);
  return both(k => eye(k*x, [0.5,0.5,0.34], [0.24,0.24,0.16]));
}

const SHAPE_SLOTS = ['hat', 'glasses', 'mask', 'mustache', 'sticker', 'mouth', 'accessory'];
export function quatFromEuler([x, y, z]) {
  const k = Math.PI / 360;
  return M.qmul(M.qmul([0, Math.sin(y*k), 0, Math.cos(y*k)], [Math.sin(x*k), 0, 0, Math.cos(x*k)]), [0, 0, Math.sin(z*k), Math.cos(z*k)]);
}
export function headParts(look, t) {
  let parts = eyes(look.eyes, t);
  for (const slot of SHAPE_SLOTS) if (SHAPES[look[slot]]) parts = parts.concat(SHAPES[look[slot]](t));
  return parts;
}

// st: {h,q,l,r, headColor, leftColor, rightColor, headScale, handScale, look}
export function drawPlayer(r, st, { t, hideHead = false, handRadius = 0.07 }) {
  r.sphere(st.l, handRadius*2*st.handScale, st.leftColor);
  r.sphere(st.r, handRadius*2*st.handScale, st.rightColor);
  if (hideHead) return;                       // your own head is where the camera is
  const d = HEAD_DIA * st.headScale, R = d / 2;
  r.sphere(st.h, d, st.headColor);
  for (const [shape, p, k, col, rot, e] of headParts(st.look, t)) {
    const off = M.qrot(st.q, [p[0]*R, p[1]*R, p[2]*R]);
    r.part(shape, [st.h[0]+off[0], st.h[1]+off[1], st.h[2]+off[2]], [k[0]*R, k[1]*R, k[2]*R], col, rot ? M.qmul(st.q, quatFromEuler(rot)) : st.q, e || 0);
  }
}

// ---------------------------------------------------------------- effects
export const MAX_PARTICLES = 220;
const rainbow = t => M.hsl(((t % 1) + 1) % 1);
const rnd = k => (Math.random() - 0.5) * k;
const dist = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);

export class Effects {
  constructor(max = MAX_PARTICLES) { this.max = max; this.particles = []; this.state = new Map(); }
  clear() { this.particles.length = 0; this.state.clear(); }
  spawn(p, v, life, size, color, gravity = 0, shape = 'sphere') {
    if (this.particles.length >= this.max) this.particles.shift();   // hard cap: oldest goes first
    this.particles.push({ p: p.slice(), v, age: 0, life, size, color, gravity, shape });
  }
  burst(kind, at) {
    if (kind === 'land_dust') for (let i = 0; i < 10; i++) { const a = i*0.628; this.spawn(at, [Math.cos(a)*0.9, 0.4+rnd(0.3), Math.sin(a)*0.9], 0.5, 0.09, '#b9b3d6', 2); }
    if (kind === 'land_stars') for (let i = 0; i < 12; i++) { const a = i*0.524; this.spawn(at, [Math.cos(a)*1.4, 1.8+rnd(0.8), Math.sin(a)*1.4], 0.8, 0.06, i % 2 ? GOLD : WHITE, 6, 'cube'); }
    if (kind === 'land_shock') for (let i = 0; i < 24; i++) { const a = i*0.262; this.spawn(at, [Math.cos(a)*2.6, 0, Math.sin(a)*2.6], 0.45, 0.08, '#22d3ee', 0, 'cube'); }
  }

  // Called once per frame for each visible player. `view` = camera position, to keep it unobstructed.
  update(key, st, dt, t, view, detail = 1) {
    let m = this.state.get(key);
    if (!m) this.state.set(key, m = { h: st.h, l: st.l, r: st.r, vy: 0, timer: 0, fall: 0 });
    const look = st.look;
    if (detail <= 0 || dist(st.h, view) > 30) { Object.assign(m, { h: st.h, l: st.l, r: st.r, fall: 0 }); return; }
    const vy = dt > 0 ? (st.h[1] - m.h[1]) / dt : 0;
    // landing: falling fast, then suddenly not
    if (vy < -2.2) m.fall = Math.min(m.fall, vy);
    else if (m.fall && vy > -0.6) {
      if (look.landing && dist(st.h, m.h) < 1) this.burst(look.landing, [st.h[0], st.h[1] - 0.5, st.h[2]]);
      m.fall = 0;
    }
    m.timer += dt;
    const every = (detail >= 1 ? 0.035 : 0.09);
    if (m.timer >= every) {
      m.timer = 0;
      const R = HEAD_DIA * st.headScale / 2, around = k => [st.h[0]+rnd(k), st.h[1]+rnd(k), st.h[2]+rnd(k)];
      const clear = p => dist(p, view) > 0.55;          // never right in front of your eyes
      if (look.trail && dist(st.h, m.h) / Math.max(dt, 1e-3) > 0.6 && clear(st.h))
        this.spawn(st.h, [0,0,0], 0.55, R*1.2, look.trail === 'trail_rainbow' ? rainbow(t*0.8) : '#8a5cf0');
      if (look.aura === 'sparkle' && Math.random() < 0.5) { const p = around(R*4.5); if (clear(p)) this.spawn(p, [0,0.1,0], 0.5, 0.028, Math.random() < 0.5 ? WHITE : GOLD, 0, 'cube'); }
      if (look.aura === 'bubbles' && Math.random() < 0.3) { const p = around(R*3); if (clear(p)) this.spawn(p, [rnd(0.1),0.35,rnd(0.1)], 1.1, 0.045, '#8fdcff'); }
      if (look.aura === 'embers' && Math.random() < 0.5) { const p = around(R*2.5); if (clear(p)) this.spawn(p, [rnd(0.2),0.55,rnd(0.2)], 0.8, 0.035, Math.random() < 0.5 ? '#ff7a2f' : GOLD, 0, 'cube'); }
      if (look.handTrail) for (const k of ['l', 'r']) if (dist(st[k], m[k]) / Math.max(dt, 1e-3) > 0.5)
        this.spawn(st[k], look.handTrail === 'hands_fire' ? [rnd(0.2),0.4,rnd(0.2)] : [0,0,0], 0.35, 0.085*st.handScale,
          look.handTrail === 'hands_fire' ? (Math.random() < 0.5 ? '#ff5a1f' : GOLD) : look.handTrail === 'hands_rainbow' ? rainbow(t + (k === 'l' ? 0.5 : 0)) : '#3d8bff');
    }
    Object.assign(m, { h: st.h.slice(), l: st.l.slice(), r: st.r.slice(), vy });
  }

  step(dt) {
    for (const q of this.particles) {
      q.age += dt; q.v[1] -= q.gravity * dt;
      for (let i = 0; i < 3; i++) q.p[i] += q.v[i] * dt;
    }
    this.particles = this.particles.filter(q => q.age < q.life);
  }
  draw(r, players) {
    for (const q of this.particles) {
      const s = q.size * (1 - q.age / q.life);
      r.part(q.shape, q.p, [s,s,s], q.color, [0,0,0,1], 1);
    }
    for (const st of players) if (st.look.aura === 'glow' || st.look.aura === 'embers') {
      const d = HEAD_DIA * st.headScale;
      for (const k of [1.3, 1.6]) r.glow(st.h, d*k, st.look.aura === 'glow' ? '#8a5cf0' : '#ff7a2f');
    }
  }
}
