// The camera toolbar, camera settings and the in-game gallery.
import { W, H } from './ui.js';
import { fmtBytes, fmtTime, pickMime } from './media.js';
import { VIEWS } from './camera.js';

export function cameraRows(app) {
  const s = app.settings, cap = app.capture, cam = app.cam, st = cap.state;
  const set = (k, v) => { s[k] = v; app.saveSettings(); };
  const choice = (label, key, options, locked) => ({ label, locked, buttons: options.map(([v, text]) => ({ text, active: s[key] === v, fn: () => set(key, v) })) });
  const toggle = (label, key, after) => ({ label, toggle: { get: () => s[key], set: v => { set(key, v); after?.(v); } } });
  const step = (label, key, d, lo, hi, fmt) => ({ label, stepper: { get: () => fmt(s[key]),
    dec: () => set(key, Math.round(Math.max(lo, s[key]-d)*100)/100), inc: () => set(key, Math.round(Math.min(hi, s[key]+d)*100)/100) } });
  const busy = st !== 'idle', g = app.gallery;
  const status = st === 'recording' ? `● REC ${fmtTime(cap.elapsed)}  (${fmtBytes(cap.bytes)})` : st === 'paused' ? `❚❚ PAUSED ${fmtTime(cap.elapsed)}`
    : st === 'saving' ? 'Saving…' : st === 'starting' ? 'Starting…' : 'Ready';
  return [
    { header: 'CAMERA', },
    { text: status, color: st === 'recording' ? '#ff5a6a' : undefined },
    { label: 'Capture', buttons: [
      { text: '📷 Screenshot', fn: () => app.screenshot() },
      { text: '⏺ Record', disabled: busy, fn: () => app.startRecording() },
      { text: 'Gallery', fn: () => app.openGallery() }] },
    { label: 'Recording', buttons: [
      st === 'paused' ? { text: '▶ Resume', fn: () => cap.resume() } : { text: '❚❚ Pause', disabled: st !== 'recording', fn: () => cap.pause() },
      { text: '■ Stop', disabled: st !== 'recording' && st !== 'paused', active: st === 'recording', fn: () => cap.stop() }] },
    { header: 'CAMERA VIEW' },
    { label: VIEWS[cam.mode], id: 'view', buttons: [['first','First'],['third','Third'],['spectate','Spectate'],['free','Free']]
      .map(([v, text]) => ({ text, active: cam.mode === v, disabled: v === 'free' && !app.modsAllowed(), fn: () => cam.set(v, app) })) },
    { label: cam.mode === 'spectate' ? 'Watching ' + cam.targetName : 'Switch player', id: 'switch', buttons: [
      { text: '‹ Prev', disabled: !app.remotes.size, fn: () => cam.cycle(-1, app) },
      { text: 'Next ›', disabled: !app.remotes.size, fn: () => cam.cycle(1, app) }] },
    ...[...app.remotes].map(([id, p]) => ({ label: p.name, id: 'watch:' + id, buttons: [{ text: 'Follow', active: cam.mode === 'spectate' && cam.target === id, fn: () => cam.watch(id, app) }] })),
    { text: 'Free camera: left stick moves, right stick up/down. Private rooms only.' },
    step('Camera distance', 'camDist', 0.5, 1, 6, v => v.toFixed(1) + ' m'),
    step('Camera angle', 'camAngle', 15, -180, 180, v => v + '°'),
    step('Camera height', 'camPitch', 5, -20, 60, v => v + '°'),
    toggle('Smooth follow camera', 'camSmooth'),
    toggle('Steady first-person video', 'camSteady'),
    { header: 'RECORDING SETTINGS' },
    choice('Resolution', 'recRes', [['360p','360p'],['720p','720p'],['1080p','1080p']], busy),
    choice('Frame rate', 'recFps', [[30,'30 FPS'],[60,'60 FPS']], busy),
    choice('Quality', 'recQuality', [['low','Low'],['medium','Medium'],['high','High']], busy),
    { label: 'Microphone', locked: busy, toggle: { get: () => s.recMic, set: async v => {
      set('recMic', v);
      if (v) { if (!(await cap.askMic())) set('recMic', false); else if (cap.state === 'idle') cap.releaseMic(); } } } },
    { label: 'Game audio', locked: busy, toggle: { get: () => s.recGame, set: v => set('recGame', v) } },
    toggle('Show recording indicator', 'recIndicator'),
    { text: pickMime() ? `Format: ${pickMime().includes('mp4') ? 'MP4' : 'WebM'} · 1080p and 60 FPS can lower headset frame rate.` : 'This browser cannot record video. Screenshots still work.' },
    { header: 'STORAGE' },
    { text: `Gallery: ${g.items.length} items, ${fmtBytes(g.total())}` },
    { text: g.quota ? `Free for this game: ${fmtBytes(g.free())} of ${fmtBytes(g.quota)}` : 'Free space: not reported by this browser' },
  ];
}

// Full-panel gallery: a grid of thumbnails, then a viewer for one item.
export class GalleryView {
  constructor(app) { this.app = app; this.page = 0; this.id = null; this.confirm = null; this.media = null; this.url = null; }

  item() { return this.app.gallery.items.find(i => i.id === this.id); }

  show(id) {
    this.release();
    this.id = id; this.confirm = null;
    const item = this.item();
    if (!item) return;
    this.url = URL.createObjectURL(item.blob);
    if (item.type === 'photo') { this.media = new Image(); this.media.src = this.url; }
    else {
      const v = this.media = document.createElement('video');
      v.src = this.url; v.playsInline = true; v.preload = 'auto';
    }
  }
  release() {
    this.media?.pause?.();
    if (this.url) URL.revokeObjectURL(this.url);
    this.media = this.url = null;
  }
  close() { this.release(); this.id = null; this.app.panel.view = null; }
  step(d) {
    const items = this.app.gallery.items, i = items.findIndex(x => x.id === this.id);
    if (items.length) this.show(items[(i + d + items.length) % items.length].id);
  }
  async remove() {
    if (this.confirm !== this.id) { this.confirm = this.id; return; }   // press twice to delete
    const items = this.app.gallery.items, i = items.findIndex(x => x.id === this.id), id = this.id;
    this.release(); this.id = null; this.confirm = null;
    await this.app.gallery.remove(id);
    const next = this.app.gallery.items[Math.min(i, this.app.gallery.items.length - 1)];
    if (next) this.show(next.id);
  }
  playPause() {
    const v = this.media;
    if (!v?.play) return;
    if (v.paused || v.ended) v.play().catch(() => this.app.toast('Could not play this video')); else v.pause();
  }

  draw(p) {
    if (this.id && !this.item()) this.id = null;
    this.id ? this.drawItem(p) : this.drawGrid(p);
  }

  drawGrid(p) {
    const g = this.app.gallery, pages = Math.max(1, Math.ceil(g.items.length / 9));
    this.page = Math.min(this.page, pages - 1);
    p.label('Gallery', 36, 46, { size: 36, weight: 800 });
    p.label(`${g.items.length} items · ${fmtBytes(g.total())}`, 230, 48, { size: 22, color: '#8f87b8' });
    p.button('gal:close', 'Back', W-170, 20, 140, 54, () => this.close());
    if (!g.items.length) p.label('Nothing here yet. Take a screenshot or record a video.', W/2, H/2, { align: 'center', color: '#8f87b8' });
    g.items.slice(this.page*9, this.page*9 + 9).forEach((item, n) => {
      const x = 46 + (n%3)*318, y = 96 + Math.floor(n/3)*178;
      const hov = p.hit('gal:item:' + n, x, y, 296, 168, () => this.show(item.id));
      p.rect(x, y, 296, 168, hov ? '#4c3a9e' : '#1b1638');
      if (item.thumb) {
        if (!item.img) Object.defineProperty(item, 'img', { value: Object.assign(new Image(), { src: item.thumb }), enumerable: false, configurable: true, writable: true });
        if (item.img.complete) p.g.drawImage(item.img, x+28, y+6, 240, 135);
      }
      p.label(`${item.type === 'video' ? '▶ ' + fmtTime(item.duration) + ' · ' : ''}${item.name}${item.unsaved ? ' (not saved)' : ''}`, x+148, y+154, { size: 18, align: 'center', max: 280 });
    });
    p.button('gal:prevPage', '‹ Page', 260, 645, 160, 56, () => this.page--, { disabled: this.page === 0 });
    p.label(`${this.page+1} / ${pages}`, W/2, 674, { align: 'center' });
    p.button('gal:nextPage', 'Page ›', 604, 645, 160, 56, () => this.page++, { disabled: this.page >= pages-1 });
  }

  drawItem(p) {
    const item = this.item(), video = item.type === 'video', m = this.media;
    p.label(item.name, 36, 46, { size: 30, weight: 800, max: 700 });
    p.button('gal:grid', 'All items', W-190, 20, 160, 54, () => { this.release(); this.id = null; });
    const bx = 112, by = 90, bw = 800, bh = 450;
    p.rect(bx, by, bw, bh, '#000', 8);
    if (m && (video ? m.readyState >= 2 : m.complete && m.naturalWidth)) p.g.drawImage(m, bx, by, bw, bh);
    else if (item.thumb && item.img?.complete) p.g.drawImage(item.img, bx, by, bw, bh);
    const info = `${item.w}×${item.h} · ${fmtBytes(item.size)}${video ? ` · ${fmtTime(m?.currentTime || 0)} / ${fmtTime(item.duration)}` : ''}`;
    p.label(info, W/2, 564, { size: 22, align: 'center', color: '#8f87b8' });
    if (video) {
      p.rect(bx, 540, bw * Math.min(1, (m?.currentTime || 0) / Math.max(0.1, item.duration)), 6, '#8b5cf6', 3);
      p.button('gal:play', m && !m.paused && !m.ended ? '❚❚ Pause' : '▶ Play', 412, 590, 200, 52, () => this.playPause(), { active: true });
    }
    p.button('gal:prev', '‹', 112, 590, 90, 52, () => this.step(-1));
    p.button('gal:next', '›', 822, 590, 90, 52, () => this.step(1));
    p.button('gal:rename', 'Rename', 112, 652, 200, 52, () => p.openKeyboard('Rename', item.name.toUpperCase().slice(0, 24), 24, n => this.app.gallery.rename(item.id, n)));
    p.button('gal:save', 'Save to device', 412, 652, 200, 52, () => { this.app.gallery.download(item); this.app.toast('Saved to your Downloads folder'); });
    p.button('gal:delete', this.confirm === this.id ? 'Confirm delete' : 'Delete', 712, 652, 200, 52, () => this.remove(), { active: this.confirm === this.id });
    if (item.unsaved) p.button('gal:retry', 'Retry save', 632, 590, 170, 52, async () => this.app.toast(await this.app.gallery.write(item) ? 'Saved' : 'Still not enough storage'));
  }
}
