// Gorilla-style locomotion. Pure math (no browser APIs) so it can be unit-tested.
export const HAND_R = 0.07;
export const BODY_HALF = [0.18, 0.35, 0.18];
export const BODY_DROP = 0.2;          // body box centre sits this far below the head
export const GRAVITY = 9.8;
const EPS = 0.0015;
const WINDOW = 6;                      // frames of momentum remembered

const add = (a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const mul = (a, s) => [a[0]*s, a[1]*s, a[2]*s];
const len = a => Math.hypot(a[0], a[1], a[2]);
export const vec = { add, sub, mul, len };

function bounds(b, half) {
  return [[b.x-b.w/2-half[0], b.y-b.h/2-half[1], b.z-b.d/2-half[2]],
          [b.x+b.w/2+half[0], b.y+b.h/2+half[1], b.z+b.d/2+half[2]]];
}

// Push a point (with half extents) out of any box it is already inside.
export function depenetrate(p, half, boxes) {
  const out = p.slice();
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const b of boxes) {
      const [lo, hi] = bounds(b, half);
      if (out[0]<=lo[0]||out[0]>=hi[0]||out[1]<=lo[1]||out[1]>=hi[1]||out[2]<=lo[2]||out[2]>=hi[2]) continue;
      let best = Infinity, axis = 1, to = hi[1];
      for (let i = 0; i < 3; i++) {
        if (out[i]-lo[i] < best) { best = out[i]-lo[i]; axis = i; to = lo[i]-EPS; }
        if (hi[i]-out[i] < best) { best = hi[i]-out[i]; axis = i; to = hi[i]+EPS; }
      }
      out[axis] = to; moved = true;
    }
    if (!moved) break;
  }
  return out;
}

// Swept box-vs-box: first hit along from->to (Minkowski sum, so no tunnelling).
export function sweep(from, to, half, boxes) {
  const d = sub(to, from);
  let hit = null;
  for (const b of boxes) {
    const [lo, hi] = bounds(b, half);
    let tin = -Infinity, tout = Infinity, axis = -1, sign = 0, miss = false;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (from[i] <= lo[i] || from[i] >= hi[i]) { miss = true; break; } continue; }
      let t1 = (lo[i]-from[i])/d[i], t2 = (hi[i]-from[i])/d[i], s = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
      if (t1 > tin) { tin = t1; axis = i; sign = s; }
      if (t2 < tout) tout = t2;
    }
    if (miss || axis < 0 || tin >= tout || tin > 1 || tin < -1e-6) continue;
    if (!hit || tin < hit.t) hit = { t: Math.max(0, tin), axis, sign, box: b };
  }
  if (!hit) return { pos: to.slice(), hit: null };
  const pos = add(from, mul(d, hit.t));
  const [lo, hi] = bounds(hit.box, half);
  pos[hit.axis] = hit.sign > 0 ? hi[hit.axis] + EPS : lo[hit.axis] - EPS;
  return { pos, hit };
}

export function slide(from, to, half, boxes) {
  let pos = depenetrate(from, half, boxes), target = add(pos, sub(to, from));
  const hits = [];
  for (let i = 0; i < 4; i++) {
    const r = sweep(pos, target, half, boxes);
    pos = r.pos;
    if (!r.hit) break;
    hits.push(r.hit);
    target[r.hit.axis] = pos[r.hit.axis];
  }
  return { pos, hits };
}

const HALF_HAND = [HAND_R, HAND_R, HAND_R];

export class Locomotion {
  constructor(spawn = [0, 0.1, 0]) { this.reset(spawn); }

  // head = world position of the head; velocity in m/s
  reset(feet) {
    this.head = [feet[0], feet[1] + BODY_HALF[1] + BODY_DROP + 0.05, feet[2]];
    this.vel = [0, 0, 0];
    this.hands = [null, null];       // resolved world hand positions
    this.touch = [null, null];       // surface contact per hand {axis,sign,box}
    this.anchor = [null, null];      // grip-climb anchors
    this.history = [];
    this.wasHolding = false;
    this.grounded = false;
  }

  /**
   * input.headDelta : real-world head motion this frame (roomscale)
   * input.hands     : [{offset:[x,y,z] from head, grip:bool}, x2]
   * mods            : {speed,jump,gravity,timeScale,freeze,fly}
   * returns events  : {slaps:[handIndex], jumped, landed, contacts:Set<box>}
   */
  step(dt, input, boxes, mods = {}) {
    const ev = { slaps: [], jumped: false, landed: 0, contacts: new Set(), bounced: false };
    dt = Math.min(Math.max(dt, 1e-4), 1 / 30);
    const speed = mods.speed || 1, jump = mods.jump || 1, ts = mods.timeScale ?? 1;
    const gravity = GRAVITY * (mods.gravity ?? 1);
    const body = h => [h[0], h[1] - BODY_DROP, h[2]];
    const unbody = c => [c[0], c[1] + BODY_DROP, c[2]];
    const start = this.head.slice();

    // Real head movement, blocked by walls.
    if (input.headDelta) {
      const r = slide(body(this.head), body(add(this.head, input.headDelta)), BODY_HALF, boxes);
      this.head = unbody(r.pos);
    }

    if (mods.freeze) {
      this.vel = [0,0,0]; this.history = []; this.wasHolding = false;
      for (let i = 0; i < 2; i++) { this.hands[i] = add(this.head, input.hands[i].offset); this.anchor[i] = this.touch[i] = null; }
      return ev;
    }

    // 1. Each touching hand asks the body to move so that the hand stays planted.
    const pushes = [];
    for (let i = 0; i < (input.noHands ? 0 : 2); i++) {
      const h = input.hands[i];
      const want = add(this.head, h.offset);
      if (!this.hands[i]) this.hands[i] = depenetrate(want, HALF_HAND, boxes);

      if (h.grip) {
        if (!this.anchor[i]) {
          const at = slide(this.hands[i], want, HALF_HAND, boxes).pos;
          const near = this.nearSurface(at, boxes);
          if (near) { this.anchor[i] = this.hands[i] = at; ev.slaps.push(i); this.touch[i] = near; }
        }
      } else this.anchor[i] = null;

      if (this.anchor[i]) {
        ev.contacts.add(this.touch[i].box);
        pushes.push(sub(this.anchor[i], want));
        continue;
      }
      const probe = want.slice();
      if (this.touch[i]) probe[1] -= gravity * dt * dt * 2;
      const r = sweep(this.hands[i], probe, HALF_HAND, boxes);
      if (r.hit) {
        if (!this.touch[i]) ev.slaps.push(i);
        this.touch[i] = r.hit;
        ev.contacts.add(r.hit.box);
        const contact = r.pos;
        // walls are slightly slippery unless gripped
        if (r.hit.axis !== 1) contact[1] += Math.max(want[1] - contact[1], -0.6 * dt);
        pushes.push(sub(contact, want));
        this.hands[i] = contact;
      } else { this.touch[i] = null; this.hands[i] = r.pos; }
    }

    const holding = pushes.length > 0;
    if (holding) {
      const move = pushes.length === 2 ? mul(add(pushes[0], pushes[1]), 0.5) : pushes[0];
      const r = slide(body(this.head), body(add(this.head, move)), BODY_HALF, boxes);
      const next = unbody(r.pos);
      this.remember(mul(sub(next, this.head), 1 / dt));
      this.head = next;
      this.vel = [0, 0, 0];
    } else if (this.wasHolding && this.history.length) {
      // 2. Release: keep the momentum of the push, averaged over a fixed window so a tap stays a tap.
      let v = mul(this.history.reduce(add, [0,0,0]), 1 / WINDOW);
      if (len(v) > 0.5) {
        v = [v[0]*1.2*speed, v[1]*1.2*jump, v[2]*1.2*speed];
        const h = Math.hypot(v[0], v[2]), maxH = 6.5 * speed, maxV = 6.0 * jump;
        if (h > maxH) { v[0] *= maxH/h; v[2] *= maxH/h; }
        v[1] = Math.max(-maxV, Math.min(maxV, v[1]));
        if (v[1] > 1.5) ev.jumped = true;
      }
      this.vel = v;
    }

    // 3. Flight / free fall.
    if (!holding) {
      const t = dt * ts;
      if (mods.fly) {
        const f = mods.flyDir || [0,0,0], k = Math.min(1, dt * 8);
        this.vel = add(this.vel, mul(sub(mul(f, 6 * speed), this.vel), k));
      } else this.vel[1] -= gravity * t;
      const drag = Math.max(0, 1 - 0.15 * t);
      this.vel[0] *= drag; this.vel[2] *= drag;
      const r = slide(body(this.head), body(add(this.head, mul(this.vel, t))), BODY_HALF, boxes);
      this.head = unbody(r.pos);
      const wasGrounded = this.grounded;
      this.grounded = false;
      for (const hit of r.hits) {
        ev.contacts.add(hit.box);
        const v = this.vel[hit.axis];
        if (hit.box.t === 'bounce' && hit.axis === 1 && hit.sign > 0) {
          this.vel[1] = Math.min(12, Math.max(8, -v * 0.95)); ev.bounced = true; continue;
        }
        if (hit.axis === 1 && hit.sign > 0) {
          this.grounded = true;
          if (!wasGrounded && v < -2) ev.landed = -v;
          this.vel[0] *= 0.8; this.vel[2] *= 0.8;
        }
        this.vel[hit.axis] = Math.abs(v) > 3 ? -v * 0.25 : 0;
      }
      this.remember(this.vel);
    } else this.grounded = true;

    // Hand slaps on bounce pads launch you.
    for (const i of ev.slaps) {
      const t = this.touch[i];
      if (t && t.box.t === 'bounce' && t.axis === 1 && t.sign > 0) {
        this.vel = [this.vel[0], 9, this.vel[2]]; this.history = [];
        this.touch = [null, null]; ev.bounced = true; this.wasHolding = false;
        this.head[1] += 0.12;
      }
    }

    // 4. Hands follow the body without passing through anything.
    for (let i = 0; i < 2; i++) {
      if (this.anchor[i]) { this.hands[i] = this.anchor[i].slice(); }
      const want = add(this.head, input.hands[i].offset);
      const stuck = this.hands[i] ? len(sub(this.hands[i], want)) : Infinity;
      if (this.anchor[i] ? stuck > 0.9 : (!this.touch[i] || stuck > 0.6)) {
        this.anchor[i] = null; this.touch[i] = null;
        this.hands[i] = sweep(depenetrate(this.head, HALF_HAND, boxes), want, HALF_HAND, boxes).pos;
      }
    }
    this.wasHolding = holding && !ev.bounced;
    this.lastDisplacement = sub(this.head, start);
    return ev;
  }

  nearSurface(p, boxes) {
    const m = HAND_R + 0.06;
    for (const b of boxes) {
      const d = [p[0]-b.x, p[1]-b.y, p[2]-b.z], half = [b.w/2, b.h/2, b.d/2];
      if (d.every((v, i) => Math.abs(v) <= half[i] + m)) {
        const axis = [0,1,2].reduce((a, i) => Math.abs(d[i])-half[i] > Math.abs(d[a])-half[a] ? i : a, 0);
        return { box: b, axis, sign: Math.sign(d[axis]) || 1 };
      }
    }
    return null;
  }

  remember(v) {
    this.history.push(v.slice());
    if (this.history.length > WINDOW) this.history.shift();
  }

  airJump(power = 1) { this.vel[1] = 5 * power; this.history = []; this.wasHolding = false; }
}
