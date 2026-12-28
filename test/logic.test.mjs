import assert from 'node:assert/strict';
import { Locomotion, sweep } from '../public/js/physics.js';
import { buildMap } from '../public/js/map.js';
import { Room } from '../public/js/room.js';
import { createServer } from '../server.js';
import { Wardrobe, ITEMS, SETS, BY_ID, RARITIES, SLOTS, available, daily, priceOf, cleanLook } from '../public/js/cosmetics.js';
import { SHAPES, headParts, Effects } from '../public/js/avatar.js';

const map = buildMap(), dt = 1/72;
let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n    ', e.message); process.exitCode = 1; } };
const rest = () => [{ offset: [-0.3, -0.2, -0.35], grip: false }, { offset: [0.3, -0.2, -0.35], grip: false }];
const run = (loco, n, hands, extra = {}, boxes = map) => { let last; const all = { jumped: false, bounced: false };
  for (let i = 0; i < n; i++) { last = loco.step(dt, { hands: typeof hands === 'function' ? hands(i) : hands }, boxes, extra); all.jumped ||= last.jumped; all.bounced ||= last.bounced; } return all; };
const settle = (at = [0, 0, 0]) => { const l = new Locomotion(at); run(l, 90, rest()); return l; };
// swing both hands through `from`->`to` over n frames
const swing = (from, to, n) => i => { const k = Math.min(1, (i+1)/n); const o = from.map((v, a) => v + (to[a]-v)*k); return [-0.3, 0.3].map(x => ({ offset: [x + o[0], o[1], o[2]], grip: false })); };

await test('body settles on the floor without sinking', () => {
  const l = settle(); assert.ok(Math.abs(l.head[1] - 0.55) < 0.03, 'head y ' + l.head[1]); assert.ok(l.grounded);
});
await test('pushing hands down and back jumps forward', () => {
  const l = settle(); run(l, 10, swing([0,-0.2,-0.35], [0,-0.45,-0.5], 10));
  const before = l.head.slice(); let peak = 0;
  run(l, 9, swing([0,-0.45,-0.5], [0,-0.85,0.1], 9));
  for (let i = 0; i < 90; i++) { run(l, 1, swing([0,-0.85,0.1], [0,-0.2,-0.3], 12)(Math.min(i, 11))); peak = Math.max(peak, l.head[1]); }
  assert.ok(l.head[2] < before[2] - 0.8, 'moved ' + (before[2] - l.head[2]));
  assert.ok(peak > before[1] + 0.25, 'peak ' + (peak - before[1]));
});
await test('super jump goes higher than normal', () => {
  const peak = jump => { const l = settle(); run(l, 10, swing([0,-0.2,-0.3], [0,-0.5,-0.3], 10), { jump }); let p = 0;
    for (let i = 0; i < 100; i++) { run(l, 1, i < 8 ? swing([0,-0.5,-0.3], [0,-0.95,-0.3], 8)(i) : rest(), { jump }); p = Math.max(p, l.head[1]); } return p; };
  const a = peak(1), b = peak(1.9); assert.ok(b > a + 0.4, `${a} vs ${b}`);
});
await test('hands never pass through the floor or walls', () => {
  const l = settle(); run(l, 40, swing([0,-0.2,-0.3], [0,-3,-0.3], 40)); assert.ok(l.hands[0][1] > 0, 'hand y ' + l.hands[0][1]);
  const wall = [{ id: 0, x: 0, y: 1, z: -2, w: 4, h: 4, d: 0.2, t: 'solid' }];
  assert.ok(sweep([0,1,0], [0,1,-10], [0.07,0.07,0.07], wall).pos[2] > -1.9, 'tunnelled');
});
await test('grip climbing lifts the body', () => {
  const boxes = [...map, { id: 999, x: 0, y: 2, z: -1, w: 3, h: 4, d: 0.5, t: 'solid' }];
  const l = new Locomotion([0, 0, -0.3]); run(l, 60, rest(), {}, boxes);
  const reach = y => [-0.25, 0.25].map(x => ({ offset: [x, y, -0.65], grip: true }));
  run(l, 5, reach(0.4), {}, boxes); const y0 = l.head[1];
  run(l, 40, i => reach(0.4 - i*0.025), {}, boxes);
  assert.ok(l.head[1] > y0 + 0.6, 'climbed ' + (l.head[1] - y0));
});
await test('bounce pad launches', () => {
  const l = new Locomotion([9, 2.5, 9]); const r = run(l, 60, rest()); assert.ok(r.bounced); 
});
await test('low gravity, freeze, fly and time scale', () => {
  const fall = mods => { const l = new Locomotion([0, 8, 0]); run(l, 36, rest(), mods); return 8 - (l.head[1] - 0.6); };
  assert.ok(fall({ gravity: 0.35 }) < fall({}) * 0.6); assert.ok(fall({ gravity: 2 }) > fall({}) * 1.5);
  assert.ok(fall({ timeScale: 0.25 }) < fall({}) * 0.3);
  const f = new Locomotion([0, 3, 0]), y = f.head[1]; run(f, 30, rest(), { freeze: true }); assert.equal(f.head[1], y);
  run(f, 60, rest(), { fly: true, flyDir: [0,1,0] }); assert.ok(f.head[1] > y + 3);
});
await test('course gaps are all within jumping range', () => {
  const course = map.filter(b => b.t === 'start' || b.t === 'check' || b.t === 'finish' || (b.float && b.z < -10 && b.y < 6 && b.x < 20 && b.x > -3));
  for (let i = 1; i < course.length; i++) {
    const a = course[i-1], b = course[i];
    const gx = Math.max(0, Math.abs(a.x-b.x) - (a.w+b.w)/2), gz = Math.max(0, Math.abs(a.z-b.z) - (a.d+b.d)/2);
    assert.ok(Math.hypot(gx, gz) < 2.6 && (b.y+b.h/2) - (a.y+a.h/2) <= 1.05, `gap ${i}: ${Math.hypot(gx,gz)}`);
  }
});

const mk = opts => { const out = []; const room = new Room({ code: 'TEST', send: (id, m) => out.push([id, m]), ...opts }); return { room, out }; };
const st = x => ({ h: [x,1,0], q: [0,0,0,1], l: [x,1,0], r: [x,1,0], hs: 2, ms: 2, inv: true, hc: '#ff0000', lc: 'bad', rc: '#000000' });

await test('public rooms reject world mods and cosmetic cheats', () => {
  const { room } = mk({}); room.join(1, 'a');
  room.handle(1, { t: 'world', action: 'gravity', value: 0.25 }); assert.equal(room.world.gravity, 1);
  room.handle(1, { t: 'state', s: st(0) }); const s = room.players.get(1).state;
  assert.deepEqual([s.hs, s.ms, s.inv, s.lc], [1, 1, false, '#3d8bff']);
});
await test('private room: host only, unless guests are allowed', () => {
  const { room } = mk({ isPrivate: true }); room.join(1, 'host'); room.join(2, 'guest');
  room.handle(2, { t: 'world', action: 'gravity', value: 2 }); assert.equal(room.world.gravity, 1);
  room.handle(1, { t: 'world', action: 'gravity', value: 2 }); assert.equal(room.world.gravity, 2);
  room.handle(1, { t: 'settings', settings: { guestMods: true } });
  room.handle(2, { t: 'world', action: 'gravity', value: 0.5 }); assert.equal(room.world.gravity, 0.5);
  room.handle(1, { t: 'world', action: 'reset' }); assert.equal(room.world.gravity, 1);
  room.leave(1); assert.equal(room.hostId, 2);
});
await test('infection: countdown, tag by touch, round ends', () => {
  const { room, out } = mk({ mode: 'infection' }); room.join(1, 'a'); room.join(2, 'b');
  for (let i = 0; i < 130; i++) room.tick(0.05);
  assert.equal(room.round.phase, 'active');
  const it = [...room.players.values()].find(p => p.infected), other = it.id === 1 ? 2 : 1;
  room.handle(it.id, { t: 'state', s: st(0) }); room.handle(other, { t: 'state', s: st(10) });
  room.handle(it.id, { t: 'tag', target: other }); assert.ok(!room.players.get(other).infected, 'tagged from far away');
  room.handle(other, { t: 'state', s: st(0.3) }); room.handle(it.id, { t: 'tag', target: other });
  assert.equal(room.round.phase, 'over'); assert.ok(out.some(([, m]) => m.t === 'tagged'));
  for (let i = 0; i < 140; i++) room.tick(0.05); assert.notEqual(room.round.phase, 'over');
});

await test('server: codes, join/leave notices, position sync, public matchmaking', async () => {
  const { server, rooms } = createServer();
  await new Promise(r => server.listen(0, r));
  const url = `ws://localhost:${server.address().port}`;
  const client = async () => { const ws = new WebSocket(url), msgs = []; ws.onmessage = e => msgs.push(JSON.parse(e.data));
    await new Promise(r => ws.onopen = r);
    return { ws, msgs, send: m => ws.send(JSON.stringify(m)), wait: async (pred) => { for (let i = 0; i < 200; i++) { const m = msgs.find(pred); if (m) return m; await new Promise(r => setTimeout(r, 10)); } throw new Error('timeout'); } }; };
  const a = await client(), b = await client(), c = await client();
  a.send({ t: 'join', kind: 'create', name: 'Alice' });
  const room = await a.wait(m => m.t === 'room'); assert.match(room.code, /^[A-Z2-9]{4}$/); assert.ok(room.isPrivate);
  b.send({ t: 'join', kind: 'code', code: room.code.toLowerCase(), name: 'Bob' });
  await a.wait(m => m.t === 'joined' && m.name === 'Bob');
  b.send({ t: 'state', s: st(5) });
  const snap = await a.wait(m => m.t === 'snap'); assert.equal(snap.states[0][1].h[0], 5);
  c.send({ t: 'join', kind: 'code', code: 'ZZZZ' }); await c.wait(m => m.t === 'error');
  c.send({ t: 'join', kind: 'public', name: 'Cat' }); const pub = await c.wait(m => m.t === 'room'); assert.ok(!pub.isPrivate);
  b.ws.close(); await a.wait(m => m.t === 'left' && m.name === 'Bob');
  a.ws.send('not json'); a.ws.send('null');
  a.send({ t: 'join', kind: 'public', name: 'Alice' }); await a.wait(m => m.t === 'room' && m.code === pub.code);
  assert.equal(rooms.size, 1, 'empty rooms are removed');
  assert.equal((await fetch(url.replace('ws', 'http') + '/')).status, 200);
  assert.notEqual((await fetch(url.replace('ws', 'http') + '/..%2fserver.js')).status, 200);
  a.ws.close(); c.ws.close(); server.close(); server.closeAllConnections();
});
const store = () => { const d = {}; return { getItem: k => d[k] ?? null, setItem: (k, v) => { d[k] = v; } }; };
await test('cosmetics: every requested item exists and has a working shape or effect', () => {
  for (const id of ['cap','crown','tophat','beanie','party','viking','cat','headphones','cowboy','wizard']) assert.ok(BY_ID.has(id), id);
  assert.equal(new Set(ITEMS.map(i => i.id)).size, ITEMS.length);
  assert.deepEqual([...new Set(ITEMS.map(i => i.rarity))].sort(), RARITIES.map(r => r.id).sort());
  for (const i of ITEMS) {
    if (['hat','glasses','mask','mustache','sticker','mouth','accessory'].includes(i.slot)) assert.ok(SHAPES[i.id], 'no shape: ' + i.id);
    for (const part of headParts({ [i.slot]: i.id }, 1.3)) assert.ok([...part[1], ...part[2]].every(Number.isFinite), i.id);
  }
});
await test('cosmetics: buying, equipping, season limits and saving', () => {
  const st = store(), w = new Wardrobe(st), july = new Date(2026, 6, 1), dec = new Date(2026, 11, 28);
  assert.match(w.buy('crown', dec), /more coins/); w.earn(20000);
  const c = w.coins; assert.equal(w.buy('crown', dec), null); assert.equal(w.coins, c - priceOf(BY_ID.get('crown'), dec));
  assert.equal(w.buy('crown', dec), 'Already owned');
  assert.ok(w.buy('santa', july)); assert.equal(w.buy('santa', dec), null);
  assert.ok(!available(BY_ID.get('ny2027'), new Date(2027, 0, 11))); assert.ok(available(BY_ID.get('ny2027'), dec));
  w.toggleEquip('crown'); w.toggleEquip('santa'); assert.deepEqual(w.equipped, { hat: 'santa' });
  w.toggleFavorite('crown'); w.savePreset(0, { headColor: '#ffffff' }); w.unequipAll();
  const again = new Wardrobe(st);
  assert.deepEqual([again.coins, again.favorites], [w.coins, ['crown']]); assert.equal(again.loadPreset(0).headColor, '#ffffff'); assert.equal(again.equipped.hat, 'santa');
  assert.equal(again.inventory({ search: 'winter' }).length, 1); assert.equal(again.inventory({ rarity: 'legendary' })[0].id, 'crown');
  assert.equal(again.dailyBonus(dec), 50); assert.equal(again.dailyBonus(dec), 0);
  assert.equal(daily(dec).length, 6); assert.deepEqual(daily(dec), daily(dec));
  for (const set of SETS) assert.equal(again.buySet(set, dec), null, set.id);
  assert.equal(new Wardrobe({ getItem: () => '{bad', setItem() {} }).coins, 150);
});
await test('cosmetics: server only relays real items, and effects stay capped', () => {
  assert.deepEqual(cleanLook({ hat: 'crown', glasses: 'crown', x: 1, mouth: '<b>' }), { hat: 'crown' });
  const { room, out } = mk({}); room.join(1, 'a'); room.join(2, 'b');
  room.handle(1, { t: 'look', look: { hat: 'wizard', eyes: 'nope' } });
  assert.deepEqual(out.find(([to, m]) => to === 2 && m.t === 'look')[1].look, { hat: 'wizard' });
  const fx = new Effects(50); for (let i = 0; i < 100; i++) fx.burst('land_shock', [0,0,0]); assert.equal(fx.particles.length, 50);
  for (let i = 0; i < 90; i++) fx.step(1/72); assert.equal(fx.particles.length, 0);
});
console.log(passed, 'passed'); 
