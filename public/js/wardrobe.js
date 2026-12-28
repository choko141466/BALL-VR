// The cosmetics screen: shop, inventory, customisation and inspecting other players.
import { ITEMS, BY_ID, SETS, RARITIES, rarityOf, SLOTS, CATEGORIES, PRESETS, available, daily, featured, priceOf } from './cosmetics.js';
import { drawPlayer, Effects, HEAD_DIA } from './avatar.js';
import { Renderer } from './renderer.js';
import { COLORS } from './menu.js';
import { W } from './ui.js';
import * as M from './math.js';

const PW = 340, PH = 360, BG = '#17132e';
const TABS = [['shop','Shop'], ['inventory','Inventory'], ['customize','Customize'], ['players','Players']];
const pill = (r, t) => r.id === 'mythic' ? M.hsl((t / 3) % 1) : r.color;

// A second small WebGL canvas renders the character and the item icons.
class Preview {
  constructor() {
    this.canvas = document.createElement('canvas'); this.canvas.width = PW; this.canvas.height = PH;
    this.r = new Renderer(this.canvas); this.fx = new Effects(80); this.icons = new Map(); this.last = 0;
  }
  render(st, yaw, t, { close = false, effects = true } = {}) {
    const r = this.r, gl = r.gl, sky = [0.09, 0.075, 0.18];
    const dt = Math.min(0.05, Math.max(0, t - this.last)); this.last = t;
    r.begin();
    const moving = effects && (st.look.trail || st.look.handTrail), swing = Math.sin(t * 3);
    const hop = effects && st.look.landing ? Math.max(0, Math.sin(t * 2.6)) ** 2 * 0.3 : 0;
    const body = { ...st, q: M.qyaw(yaw), h: [moving && st.look.trail ? Math.sin(t*2)*0.07 : 0, hop, 0] };
    const side = x => { const p = M.qrot(body.q, [x*0.27, -0.21 + (moving ? swing*x*0.07 : 0), -0.08]); return [p[0]+body.h[0], p[1]+hop, p[2]]; };
    body.l = side(-1); body.r = side(1);
    drawPlayer(r, body, { t });
    if (effects) { this.fx.update('p', body, dt, t, [0, 0, 5]); this.fx.step(dt); this.fx.draw(r, [body]); }
    r.upload();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(...sky, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const eye = close ? [0, 0.14, -0.98] : [0, 0.17, -1.45];
    r.drawScene(M.perspective(0.75, this.canvas.width / this.canvas.height, 0.05, 20), M.viewFrom(eye, M.qmul(M.qyaw(Math.PI), M.qpitch(close ? -0.03 : -0.08))), eye, sky);
  }
  // still picture of one item, made once
  icon(item) {
    let c = this.icons.get(item.id);
    if (c) return c;
    this.render({ look: { [item.slot]: item.id }, headColor: '#8a5cf0', leftColor: '#3d8bff', rightColor: '#3d8bff', headScale: 1, handScale: 1 }, 0.35, 0.4, { close: true, effects: false });
    if (item.cat === 'Effects') {                // effects have no shape, so show a colourful swatch
      this.r.begin();
      const col = { trail_purple: '#8a5cf0', glow: '#a78bfa', sparkle: '#ffc83d', bubbles: '#8fdcff', embers: '#ff7a2f', hands_blue: '#3d8bff', hands_fire: '#ff5a1f', land_dust: '#b9b3d6', land_stars: '#ffc83d', land_shock: '#22d3ee' }[item.id];
      for (let i = 0; i < 6; i++) this.r.sphere([0.2 - i*0.08, -0.06 + Math.sin(i)*0.05, 0], 0.13 - i*0.014, col || M.hsl(i/6));
      this.r.upload();
      const gl = this.r.gl, eye = [0, 0, -0.8];
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.r.drawScene(M.perspective(0.75, PW/PH, 0.05, 20), M.viewFrom(eye, M.qyaw(Math.PI)), eye, [0.09,0.075,0.18]);
    }
    c = document.createElement('canvas'); c.width = 96; c.height = 92;
    c.getContext('2d').drawImage(this.canvas, 0, (PH - PW*0.958)/2, PW, PW*0.958, 0, 0, 96, 92);
    this.icons.set(item.id, c);
    return c;
  }
}

export class WardrobeView {
  constructor(app) {
    Object.assign(this, { app, tab: 'shop', section: 'featured', filter: 'all', cat: null, rarity: null, search: '', page: 0,
      selected: null, confirm: null, yaw: 0.4, spin: true, watching: null, preset: 0 });
  }
  open(tab) { if (tab) this.tab = tab; this.confirm = null; this.selected = null; this.page = 0; this.preview ||= new Preview(); }
  close() { this.app.panel.view = null; this.app.panel.tab = 0; }
  drag(x, y, dx) { if (x < 380 && y > 140 && y < 510) { this.spin = false; this.yaw += dx * 0.012; } }
  changed() { this.app.lookChanged(); }

  // what the preview should show
  subject() {
    const app = this.app, s = app.settings, w = app.wardrobe;
    const mine = { headColor: s.headColor, leftColor: s.leftColor, rightColor: s.rightColor, headScale: 1, handScale: 1, look: { ...w.equipped } };
    if (this.tab === 'players') {
      const p = app.remotes.get(this.watching);
      if (!p) return mine;
      const st = p.shown || {};
      return { headColor: st.hc || '#8a5cf0', leftColor: st.lc || '#3d8bff', rightColor: st.rc || '#3d8bff', headScale: 1, handScale: 1, look: p.look || {} };
    }
    const sel = this.selected;
    if (sel?.items) for (const id of sel.items) mine.look[BY_ID.get(id).slot] = id;     // try on a set
    else if (sel) mine.look[sel.slot] = sel.id;                                          // try on one item
    return mine;
  }

  list() {
    const w = this.app.wardrobe;
    if (this.tab === 'inventory') return w.inventory({ filter: this.filter, cat: this.cat, rarity: this.rarity, search: this.search });
    if (this.section === 'sets') return SETS;
    const base = this.section === 'featured' ? featured() : this.section === 'daily' ? daily() : ITEMS.filter(i => available(i));
    return base.filter(i => (!this.cat || i.cat === this.cat) && (!this.rarity || i.rarity === this.rarity));
  }

  buy() {
    const sel = this.selected, w = this.app.wardrobe;
    if (this.confirm !== sel.id) { this.confirm = sel.id; return; }          // press twice to buy
    this.confirm = null;
    const err = sel.items ? w.buySet(sel) : w.buy(sel.id);
    if (err) return this.app.toast(err);
    this.app.toast(`${sel.name} ${sel.items ? 'bought and equipped' : 'unlocked'}!`);
    this.changed();
  }

  draw(p) {
    const app = this.app, w = app.wardrobe, t = performance.now() / 1000;
    p.label('Cosmetics', 28, 44, { size: 34, weight: 800 });
    p.rect(232, 22, 190, 46, '#2a2350', 23);
    p.rect(242, 31, 28, 28, '#fbbf24', 14);
    p.label(`${w.coins} coins`, 280, 46, { size: 22, max: 134 });
    TABS.forEach(([id, text], i) => p.button('tab2:' + id, text, 440 + i*128, 20, 120, 52, () => { this.tab = id; this.page = 0; this.selected = this.confirm = null; }, { active: this.tab === id, size: 20 }));
    p.button('ward:close', '✕', W-62, 20, 48, 52, () => this.close(), { size: 24 });

    // ---- 3D preview ----
    if (this.spin) this.yaw = t * 0.7;
    this.preview.render(this.subject(), this.yaw, t);
    p.rect(16, 86, PW + 12, PH + 12, BG);
    p.g.drawImage(this.preview.canvas, 22, 92);
    p.button('rot:left', '◀', 22, 466, 90, 46, () => { this.spin = false; this.yaw -= Math.PI/4; });
    p.button('rot:spin', this.spin ? 'Stop spin' : 'Spin', 120, 466, 146, 46, () => { this.spin = !this.spin; }, { size: 20 });
    p.button('rot:right', '▶', 274, 466, 90, 46, () => { this.spin = false; this.yaw += Math.PI/4; });

    if (this.tab === 'shop' || this.tab === 'inventory') this.drawBrowser(p, t);
    else if (this.tab === 'customize') this.drawCustomize(p);
    else this.drawPlayers(p, t);
  }

  drawBrowser(p, t) {
    const w = this.app.wardrobe, shop = this.tab === 'shop', x0 = 384;
    const reset = fn => () => { fn(); this.page = 0; this.selected = this.confirm = null; };
    const row = shop
      ? [['featured','Featured'], ['daily','Daily −25%'], ['all','All'], ['sets','Combos']].map(([id, text]) => ['sec:'+id, text, this.section === id, () => { this.section = id; }])
      : [['all','Owned'], ['equipped','Equipped'], ['recent','Recent'], ['favorites','★ Faves']].map(([id, text]) => ['inv:'+id, text, this.filter === id, () => { this.filter = id; }]);
    row.forEach(([id, text, on, fn], i) => p.button(id, text, x0 + i*156, 86, 150, 44, reset(fn), { active: on, size: 19 }));
    [null, ...CATEGORIES].forEach((c, i) => p.button('cat:' + (c || 'all'), c || 'Any type', x0 + i*125, 136, 120, 40, reset(() => { this.cat = c; }), { active: this.cat === c, size: 17 }));
    const ri = RARITIES.findIndex(r => r.id === this.rarity);
    p.button('rarity', this.rarity ? rarityOf(this.rarity).name : 'Any rarity', x0, 182, 200, 40, reset(() => { this.rarity = RARITIES[ri+1]?.id || null; }), { active: !!this.rarity, size: 18 });
    if (!shop) {
      p.button('search', this.search ? 'Search: ' + this.search : 'Search…', x0 + 208, 182, 300, 40, () => p.openKeyboard('Search inventory', this.search.toUpperCase(), 16, v => { this.search = v; this.page = 0; }), { size: 18 });
      p.button('search:clear', 'Clear', x0 + 516, 182, 108, 40, reset(() => { this.search = ''; this.rarity = this.cat = null; this.filter = 'all'; }), { size: 18 });
    } else p.label(this.section === 'daily' ? 'New picks every day' : this.section === 'sets' ? 'Sets are 30% off' : 'Earn coins by playing', x0 + 216, 203, { size: 18, color: '#8f87b8' });

    const list = this.list(), pages = Math.max(1, Math.ceil(list.length / 9));
    this.page = Math.min(this.page, pages - 1);
    if (!list.length) p.label(shop ? 'Nothing matches these filters.' : 'No items here yet. Visit the Shop.', x0 + 312, 380, { align: 'center', color: '#8f87b8' });
    list.slice(this.page*9, this.page*9 + 9).forEach((item, n) => this.card(p, item, n, x0 + (n%3)*209, 232 + Math.floor(n/3)*130, t));
    p.button('pg:prev', '‹', x0 + 180, 626, 80, 40, () => this.page--, { disabled: this.page === 0 });
    p.label(`${this.page+1} / ${pages}`, x0 + 312, 647, { align: 'center', size: 20 });
    p.button('pg:next', '›', x0 + 364, 626, 80, 40, () => this.page++, { disabled: this.page >= pages-1 });
    this.detail(p, t);
  }

  card(p, item, n, x, y, t) {
    const w = this.app.wardrobe, g = p.g, set = !!item.items;
    const r = rarityOf(set ? 'epic' : item.rarity), col = pill(r, t);
    const hov = p.hit('card:' + item.id, x, y, 203, 124, () => { this.selected = item; this.confirm = null; });
    const grad = g.createLinearGradient(x, y, x, y+124); grad.addColorStop(0, hov ? '#342a66' : '#1b1638'); grad.addColorStop(1, col + '55');
    p.rect(x, y, 203, 124, grad, 14);
    g.strokeStyle = this.selected?.id === item.id ? '#ffffff' : col; g.lineWidth = r.id === 'legendary' || r.id === 'mythic' ? 4 : 2;
    g.beginPath(); g.roundRect(x+1, y+1, 201, 122, 14); g.stroke();
    g.drawImage(this.preview.icon(set ? BY_ID.get(item.items[0]) : item), x+6, y+6, 82, 79);
    const equipped = !set && w.isEquipped(item.id), owned = set ? item.items.every(id => w.owns(id)) : w.owns(item.id);
    const tag = equipped ? 'Equipped' : owned ? 'Owned' : set ? `${w.setInfo(item).price} ●` : `${priceOf(item)} ●`;
    p.label(set ? 'Combo' : r.name, x+94, y+22, { size: 16, color: col, weight: 800 });
    p.label(set ? '3 pieces' : SLOTS[item.slot], x+94, y+46, { size: 15, color: '#8f87b8', max: 102 });
    p.label(tag, x+94, y+70, { size: 18, color: owned ? '#4ade80' : '#fbbf24', max: 102 });
    p.label(item.name, x+101, y+104, { size: 18, align: 'center', max: 190 });
    // rarity pips make the tier readable without relying on colour
    if (!set) for (let i = 0; i <= RARITIES.indexOf(r); i++) p.rect(x+95+i*13, y+82, 8, 8, col, 4);
    if (!set && w.favorites.includes(item.id)) p.label('★', x+188, y+20, { size: 20, align: 'center', color: '#fbbf24' });
  }

  detail(p, t) {
    const w = this.app.wardrobe, sel = this.selected;
    if (!sel) { p.label('Pick an item to try it on.', 190, 560, { align: 'center', size: 20, color: '#8f87b8' }); return; }
    const set = !!sel.items, r = rarityOf(set ? 'epic' : sel.rarity);
    p.label(sel.name, 22, 534, { size: 26, weight: 800, max: 340 });
    p.label(set ? 'Funny combo' : `${r.name} · ${SLOTS[sel.slot]}`, 22, 564, { size: 18, color: pill(r, t), weight: 800 });
    p.label(sel.desc, 22, 592, { size: 17, color: '#c9c3ee', max: 346 });
    const owned = set ? sel.items.every(id => w.owns(id)) : w.owns(sel.id);
    if (!owned) {
      const price = set ? w.setInfo(sel).price : priceOf(sel), ok = set ? w.setInfo(sel).available : available(sel);
      p.button('buy', !ok ? 'Out of season' : this.confirm === sel.id ? `Confirm: ${price} coins` : `Buy for ${price}`, 22, 614, 250, 56, () => this.buy(),
        { disabled: !ok, active: this.confirm === sel.id, size: 22 });
    } else if (set) p.button('equip', 'Wear combo', 22, 614, 250, 56, () => { for (const id of sel.items) w.equipped[BY_ID.get(id).slot] = id; w.save(); this.changed(); }, { active: true });
    else p.button('equip', w.isEquipped(sel.id) ? 'Unequip' : 'Equip', 22, 614, 250, 56, () => { w.toggleEquip(sel.id); this.selected = w.isEquipped(sel.id) ? sel : null; this.changed(); }, { active: !w.isEquipped(sel.id) });
    if (!set) p.button('fave', w.favorites.includes(sel.id) ? '★' : '☆', 282, 614, 82, 56, () => w.toggleFavorite(sel.id), { size: 32 });
  }

  drawCustomize(p) {
    const app = this.app, s = app.settings, w = app.wardrobe, x = 390;
    const colors = () => ({ headColor: s.headColor, leftColor: s.leftColor, rightColor: s.rightColor });
    [['Head colour','headColor'], ['Left hand','leftColor'], ['Right hand','rightColor']].forEach(([label, key], i) => {
      const y = 100 + i*84;
      p.label(label, x, y+14, { size: 20, color: '#8f87b8' });
      COLORS.forEach((col, n) => {
        p.hit(`col:${key}:${n}`, x + n*68, y+30, 52, 46, () => { s[key] = col; app.saveSettings(); });
        if (s[key] === col) p.rect(x + n*68 - 3, y+27, 52, 52, '#fff', 26);
        p.rect(x + n*68, y+30, 46, 46, col, 23);
      });
    });
    p.label('OUTFIT PRESETS', x, 372, { size: 20, color: '#8b5cf6', weight: 800 });
    for (let i = 0; i < PRESETS; i++)
      p.button('preset:' + i, `${i+1}${w.presets[i] ? ' ●' : ''}`, x + i*124, 394, 116, 52, () => { this.preset = i; }, { active: this.preset === i });
    p.button('preset:save', `Save to ${this.preset+1}`, x, 458, 300, 56, () => { w.savePreset(this.preset, colors()); app.toast(`Preset ${this.preset+1} saved`); });
    p.button('preset:load', `Load ${this.preset+1}`, x+312, 458, 300, 56, () => {
      const c = w.loadPreset(this.preset);
      Object.assign(s, c); app.saveSettings(); this.changed(); app.toast(`Preset ${this.preset+1} loaded`);
    }, { disabled: !w.presets[this.preset] });
    p.button('random', '🎲 Randomize', x, 540, 300, 60, () => {
      w.randomize();
      for (const k of ['headColor','leftColor','rightColor']) s[k] = COLORS[Math.floor(Math.random()*COLORS.length)];
      app.saveSettings(); this.changed();
    }, { active: true });
    p.button('unequip', 'Unequip all', x+312, 540, 300, 60, () => { w.unequipAll(); this.changed(); });
    p.label('Wearing: ' + (Object.values(w.equipped).map(id => BY_ID.get(id).name).join(', ') || 'nothing yet'), x, 634, { size: 17, color: '#8f87b8', max: 612 });
    p.label('Randomize picks from items you own.', x, 668, { size: 17, color: '#8f87b8' });
  }

  drawPlayers(p, t) {
    const app = this.app, x = 390;
    if (!app.remotes.size) { p.label('Join a room to inspect other players.', x + 300, 300, { align: 'center', color: '#8f87b8' }); return; }
    if (!app.remotes.has(this.watching)) this.watching = app.remotes.keys().next().value;
    [...app.remotes].slice(0, 16).forEach(([id, q], i) => p.button('inspect:' + id, q.name, x + (i%4)*155, 92 + Math.floor(i/4)*50, 147, 44, () => { this.watching = id; }, { active: this.watching === id, size: 18 }));
    const q = app.remotes.get(this.watching), ids = Object.values(q.look || {});
    p.label(`${q.name} is wearing:`, x, 318, { size: 24, weight: 800 });
    if (!ids.length) p.label('No cosmetics.', x, 356, { color: '#8f87b8', size: 20 });
    ids.forEach((id, i) => { const it = BY_ID.get(id), r = rarityOf(it.rarity);
      p.label(`${it.name}`, x + (i%2)*310, 356 + Math.floor(i/2)*44, { size: 20, max: 190 });
      p.label(r.name, x + (i%2)*310 + 195, 356 + Math.floor(i/2)*44, { size: 16, color: pill(r, t), max: 100 });
    });
  }
}
