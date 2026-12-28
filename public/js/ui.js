// Canvas-drawn panel: the same pixels are used in VR (as a texture) and on a flat screen.
export const W = 1024, H = 720;
const TAB_W = 220, HEAD = 92, ROW = 70;
const C = { bg:'#0e0b1e', side:'#141029', row:'#1b1638', hover:'#282052', purple:'#8b5cf6', blue:'#3b82f6', text:'#eeeaff', dim:'#8f87b8', on:'#4ade80', off:'#4a4470' };

export class Panel {
  constructor(tabs, { title, status, onClick }) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W; this.canvas.height = H;
    this.g = this.canvas.getContext('2d');
    Object.assign(this, { tabs, title, status, onClick });
    this.tab = 0; this.scroll = 0; this.hover = null; this.hits = []; this.keyboard = null;
    this.view = null; this.anim = new Map(); this.tabY = HEAD; this.maxScroll = 0; this.version = 0; this.last = 0;
  }

  setTab(i) { this.tab = i; this.scroll = 0; this.view = null; this.tabs[i].open?.(); }
  scrollBy(dy) { this.scroll = Math.max(0, Math.min(this.maxScroll, this.scroll + dy)); }
  openKeyboard(title, value, max, done) { this.keyboard = { title, value, max, done }; }

  pointer(x, y) { this.hover = x == null ? null : [x, y]; }
  drag(x, y, dx) { this.view?.drag?.(x, y, dx); }
  click(x, y) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && x <= h.x+h.w && y >= h.y && y <= h.y+h.h) { this.onClick(); h.fn(); this.draw(true); return h.id; }
    }
    return null;
  }

  rect(x, y, w, h, fill, r = 16) { const g = this.g; g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
  label(t, x, y, { size = 26, color = C.text, align = 'left', weight = 600, max } = {}) {
    const g = this.g; g.fillStyle = color; g.font = `${weight} ${size}px system-ui, sans-serif`;
    g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, x, y, max);
  }
  hit(id, x, y, w, h, fn, clipTop = 0) {
    if (y + h < clipTop || y > H) return false;
    const top = Math.max(y, clipTop);
    this.hits.push({ id, x, y: top, w, h: y + h - top, fn });
    const p = this.hover;
    return !!p && p[0] >= x && p[0] <= x+w && p[1] >= top && p[1] <= y+h;
  }
  button(id, text, x, y, w, h, fn, { active, disabled, clipTop, size = 24 } = {}) {
    const hov = this.hit(id, x, y, w, h, disabled ? () => {} : fn, clipTop);
    let fill = disabled ? '#211d3a' : hov ? '#4c3a9e' : '#2d2560';
    if (active) { const g = this.g.createLinearGradient(x, y, x+w, y); g.addColorStop(0, C.purple); g.addColorStop(1, C.blue); fill = g; }
    this.rect(x, y, w, h, fill, 14);
    this.label(text, x + w/2, y + h/2 + 1, { size, align: 'center', color: disabled ? C.dim : C.text, max: w - 12 });
  }

  draw(force) {
    const now = performance.now();
    if (!force && now - this.last < 33) return false;
    this.last = now;
    const g = this.g;
    this.hits = [];
    g.clearRect(0, 0, W, H);
    this.rect(0, 0, W, H, C.bg, 30);
    if (this.keyboard) this.drawKeyboard(); else if (this.view) this.view.draw(this); else this.drawMenu();
    this.version++;
    return true;
  }

  drawMenu() {
    const g = this.g;
    const grad = g.createLinearGradient(0, 0, W, 0); grad.addColorStop(0, C.purple); grad.addColorStop(1, C.blue);
    this.label('BALL VR', 28, 46, { size: 38, weight: 800, color: grad });
    this.label(this.status(), 240, 46, { size: 22, color: C.dim, max: 690 });
    this.button('close', '✕', W-80, 20, 56, 52, this.title.close, { size: 28 });
    g.fillStyle = grad; g.fillRect(0, HEAD-6, W, 3);

    this.rect(0, HEAD, TAB_W, H-HEAD, C.side, 0);
    this.tabY += (HEAD + 12 + this.tab*70 - this.tabY) * 0.35;
    this.rect(10, this.tabY, TAB_W-20, 60, C.purple);
    this.tabs.forEach((t, i) => {
      const y = HEAD + 12 + i*70;
      const hov = this.hit('tab:' + t.name, 10, y, TAB_W-20, 60, () => this.setTab(i));
      if (hov && i !== this.tab) this.rect(10, y, TAB_W-20, 60, C.hover);
      this.label(t.name, 30, y+31, { size: 24 });
    });

    const rows = this.tabs[this.tab].rows();
    g.save(); g.beginPath(); g.rect(TAB_W, HEAD, W-TAB_W, H-HEAD); g.clip();
    let y = HEAD + 12 - this.scroll;
    const x = TAB_W + 18, w = W - TAB_W - 48, clipTop = HEAD;
    for (const r of rows) {
      if (r.header) { this.label(r.header, x+4, y+28, { size: 20, color: C.purple, weight: 800 }); y += 46; continue; }
      if (r.text) { this.label(r.text, x+4, y+18, { size: 20, color: r.color || C.dim, max: w }); y += 38; continue; }
      const id = r.id || r.label;
      this.rect(x, y, w, ROW-8, C.row);
      this.label(r.locked ? '🔒 ' + r.label : r.label, x+20, y+32, { color: r.locked ? C.dim : C.text, max: w*0.5 });
      const right = x + w - 14;
      if (r.toggle) {
        const on = !!r.toggle.get();
        let k = this.anim.get(id) ?? (on ? 1 : 0); k += ((on ? 1 : 0) - k) * 0.4; this.anim.set(id, k);
        const hov = this.hit(id, x, y, w, ROW-8, r.locked ? () => {} : () => r.toggle.set(!on), clipTop);
        if (hov) { g.strokeStyle = C.blue; g.lineWidth = 3; g.beginPath(); g.roundRect(x, y, w, ROW-8, 16); g.stroke(); }
        this.label(on ? 'ON' : 'OFF', right-110, y+32, { align: 'right', color: on ? C.on : C.dim, weight: 800, size: 22 });
        this.rect(right-94, y+12, 90, 40, on ? (r.locked ? '#5b4a99' : C.purple) : C.off, 20);
        this.rect(right-90 + k*50, y+16, 32, 32, '#fff', 16);
      } else if (r.stepper) {
        const s = r.stepper;
        this.button(id+':+', '+', right-70, y+6, 70, 50, s.inc, { disabled: r.locked, clipTop, size: 32 });
        this.label(s.get(), right-170, y+32, { align: 'center', max: 180 });
        this.button(id+':-', '−', right-340, y+6, 70, 50, s.dec, { disabled: r.locked, clipTop, size: 32 });
      } else if (r.swatches) {
        const s = r.swatches, n = s.colors.length, step = 46;
        s.colors.forEach((col, i) => {
          const sx = right - (n-i)*step;
          const hov = this.hit(`${id}:${i}`, sx, y+11, 40, 40, r.locked ? () => {} : () => s.set(col), clipTop);
          if (s.get() === col || hov) this.rect(sx-3, y+8, 46, 46, '#fff', 23);
          this.rect(sx, y+11, 40, 40, col, 20);
        });
      } else if (r.buttons) {
        const n = r.buttons.length, bw = Math.min(170, (w*0.64 - n*8) / n);
        r.buttons.forEach((b, i) => this.button(`${id}:${b.text}`, b.text, right - (n-i)*(bw+8) + 8, y+6, bw, 50, b.fn,
          { active: b.active, disabled: r.locked || b.disabled, clipTop, size: 21 }));
      }
      y += ROW;
    }
    g.restore();
    const total = y + this.scroll - HEAD, view = H - HEAD;
    this.maxScroll = Math.max(0, total - view + 10);
    this.scroll = Math.min(this.scroll, this.maxScroll);
    if (this.maxScroll) {
      this.button('scrollUp', '▲', W-26, HEAD+4, 24, 40, () => this.scrollBy(-280), { size: 14 });
      this.button('scrollDown', '▼', W-26, H-46, 24, 40, () => this.scrollBy(280), { size: 14 });
      const track = view - 100, th = Math.max(40, track * view / total);
      this.rect(W-18, HEAD+50 + (track-th) * this.scroll / this.maxScroll, 8, th, C.purple, 4);
    }
  }

  drawKeyboard() {
    const k = this.keyboard;
    this.label(k.title, W/2, 60, { size: 34, align: 'center' });
    this.rect(212, 100, 600, 90, C.row);
    this.label(k.value + '▏', W/2, 147, { size: 48, align: 'center', weight: 800 });
    ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].forEach((row, j) => {
      const x0 = (W - row.length*92) / 2;
      [...row].forEach((ch, i) => this.button('key:'+ch, ch, x0 + i*92, 220 + j*90, 82, 78,
        () => { if (k.value.length < k.max) k.value += ch; }, { size: 34 }));
    });
    this.button('key:cancel', 'Cancel', 120, 600, 220, 80, () => { this.keyboard = null; });
    this.button('key:space', 'Space', 360, 600, 200, 80, () => { if (k.value.length < k.max) k.value += ' '; });
    this.button('key:back', '⌫ Delete', 580, 600, 160, 80, () => { k.value = k.value.slice(0, -1); });
    this.button('key:ok', 'OK', 760, 600, 140, 80, () => { this.keyboard = null; k.done(k.value.trim()); }, { active: true });
  }
}
