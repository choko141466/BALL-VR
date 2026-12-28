// Screenshots, video recording and the on-device gallery (IndexedDB). Nothing is uploaded anywhere.
export const RESOLUTIONS = { '360p': [640, 360], '720p': [1280, 720], '1080p': [1920, 1080] };
export const QUALITY = { low: 0.06, medium: 0.1, high: 0.18 };     // bits per pixel per frame
export const MAX_SECONDS = 300;                                    // one clip, to protect headset memory
const MIN_FREE = 40e6;

export const fmtBytes = n => n >= 1e9 ? (n/1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n/1e6).toFixed(1) + ' MB' : Math.ceil(n/1e3) + ' KB';
export const fmtTime = s => `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;

export class Gallery {
  constructor() { this.items = []; this.db = null; this.quota = 0; this.usage = 0; this.ready = this.open(); }

  async open() {
    try {
      this.db = await new Promise((ok, bad) => {
        const r = indexedDB.open('ballvr-gallery', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
        r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
      });
      this.items = (await this.tx('readonly', s => s.getAll())).sort((a, b) => b.created - a.created);
    } catch { this.db = null; }                 // private browsing: gallery lasts for this visit only
    await this.estimate();
  }

  tx(mode, fn) {
    return new Promise((ok, bad) => {
      const t = this.db.transaction('items', mode), req = fn(t.objectStore('items'));
      t.oncomplete = () => ok(req.result);
      t.onerror = t.onabort = () => bad(t.error || req.error);
    });
  }

  async estimate() {
    try { const e = await navigator.storage.estimate(); this.quota = e.quota || 0; this.usage = e.usage || 0; } catch { this.quota = 0; }
    return this.free();
  }
  free() { return this.quota ? Math.max(0, this.quota - this.usage) : Infinity; }
  total() { return this.items.reduce((s, i) => s + i.size, 0); }
  hasRoom() { return this.free() > MIN_FREE; }

  // Returns false if the device is full; the item then stays in memory, marked unsaved.
  async add(item) {
    item.id = Date.now() + '-' + Math.floor(Math.random()*1e6);
    item.created = Date.now();
    item.size = item.blob.size;
    this.items.unshift(item);
    const ok = await this.write(item);
    await this.estimate();
    return ok;
  }
  async write(item) {
    if (!this.db) { item.unsaved = true; return false; }
    try { delete item.unsaved; await this.tx('readwrite', s => s.put(item)); return true; }
    catch { item.unsaved = true; return false; }
  }
  async remove(id) {
    this.items = this.items.filter(i => i.id !== id);
    if (this.db) await this.tx('readwrite', s => s.delete(id)).catch(() => {});
    await this.estimate();
  }
  async rename(id, name) {
    const item = this.items.find(i => i.id === id);
    const clean = name.replace(/[^\w \-]/g, '').trim().slice(0, 24);
    if (!item || !clean) return;
    item.name = clean;
    if (!item.unsaved) await this.write(item);
  }
  download(item) {
    const a = document.createElement('a'), ext = item.type === 'photo' ? 'jpg' : item.blob.type.includes('mp4') ? 'mp4' : 'webm';
    a.href = URL.createObjectURL(item.blob); a.download = `${item.name}.${ext}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
}

const stamp = () => new Date().toLocaleString('sv').slice(5).replace(/[:]/g, '-');

function thumbnail(source) {
  const c = document.createElement('canvas'); c.width = 240; c.height = 135;
  c.getContext('2d').drawImage(source, 0, 0, 240, 135);
  return c.toDataURL('image/jpeg', 0.7);
}

export function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  return ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find(t => MediaRecorder.isTypeSupported(t)) || null;
}

export class Capture {
  constructor(source, sound, gallery, notify) {
    Object.assign(this, { source, sound, gallery, notify });
    this.canvas = document.createElement('canvas');     // frames are copied here, then encoded
    this.state = 'idle';                                // idle | starting | recording | paused | saving
    this.elapsed = 0; this.mic = null;
  }

  size(res) { const [w, h] = RESOLUTIONS[res] || RESOLUTIONS['720p']; return { w, h }; }

  // Copy the rendered image into our canvas, cropping to 16:9.
  grab(res) {
    const { w, h } = this.size(res), s = this.source, c = this.canvas;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const k = Math.max(w / s.width, h / s.height), sw = w / k, sh = h / k;
    c.getContext('2d', { alpha: false }).drawImage(s, (s.width - sw)/2, (s.height - sh)/2, sw, sh, 0, 0, w, h);
    return c;
  }

  async screenshot(res) {
    // grab and copy before any await: the shared canvases change on the next frame
    this.grab(res);
    const shot = document.createElement('canvas'); shot.width = this.canvas.width; shot.height = this.canvas.height;
    shot.getContext('2d').drawImage(this.canvas, 0, 0);
    await this.gallery.ready;
    const thumb = thumbnail(shot);
    await this.gallery.estimate();
    const blob = await new Promise(ok => shot.toBlob(ok, 'image/jpeg', 0.92));
    if (!blob) { this.notify('Could not take the screenshot'); return null; }
    const item = { type: 'photo', name: 'Photo ' + stamp(), blob, thumb, w: shot.width, h: shot.height };
    const saved = await this.gallery.add(item);
    this.notify(saved ? 'Screenshot saved to the gallery' : 'Storage full! Screenshot kept until you close the game. Save it to device or free space.');
    return { item, canvas: shot };
  }

  async askMic() {
    if (this.mic?.active) return true;
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      return true;
    } catch { this.mic = null; this.notify('Microphone not allowed. Recording without your voice.'); return false; }
  }
  releaseMic() { this.mic?.getTracks().forEach(t => t.stop()); this.mic = null; }

  async start({ res, fps, quality, micOn, gameAudio }) {
    if (this.state !== 'idle') return;
    this.state = 'starting';
    try {
      await this.gallery.ready;
      await this.gallery.estimate();
      const mime = pickMime();
      if (!mime) throw new Error('This browser cannot record video');
      if (!this.gallery.hasRoom()) throw new Error('Not enough storage. Delete some items in the gallery.');
      if (micOn) await this.askMic();
      this.sound.unlock();
      this.res = res; this.fps = fps;
      this.grab(res);

      // Feed frames straight to the encoder where possible; it keeps working while the page is hidden in VR.
      let video;
      this.writer = null;
      if (window.MediaStreamTrackGenerator && window.VideoFrame) {
        video = new MediaStreamTrackGenerator({ kind: 'video' });
        this.writer = video.writable.getWriter();
      } else {
        this.stream = this.canvas.captureStream(0);
        video = this.stream.getVideoTracks()[0];
      }
      this.videoTrack = video;

      const tracks = [video];
      const ctx = this.sound.ctx;
      this.mix = null;
      if (ctx && (gameAudio || (micOn && this.mic))) {
        const dest = ctx.createMediaStreamDestination();
        this.mix = { dest, game: null, mic: null };
        if (gameAudio) { this.sound.master.connect(dest); this.mix.game = true; }
        if (micOn && this.mic) { this.mix.mic = ctx.createMediaStreamSource(this.mic); this.mix.mic.connect(dest); }
        // a silent source keeps the audio track running when nothing is playing
        this.mix.keep = ctx.createConstantSource(); this.mix.keep.offset.value = 0; this.mix.keep.connect(dest); this.mix.keep.start();
        tracks.push(...dest.stream.getAudioTracks());
      }

      const { w, h } = this.size(res);
      this.chunks = []; this.bytes = 0;
      this.recorder = new MediaRecorder(new MediaStream(tracks), {
        mimeType: mime, videoBitsPerSecond: Math.round(w*h*fps*(QUALITY[quality] || QUALITY.medium)), audioBitsPerSecond: 96000 });
      this.recorder.ondataavailable = e => {
        if (!e.data.size) return;
        this.chunks.push(e.data); this.bytes += e.data.size;
        if (this.state === 'recording' && this.gallery.free() - this.bytes < MIN_FREE / 2) { this.notify('Storage almost full. Saving the recording now.'); this.stop(); }
      };
      this.recorder.onerror = () => { this.notify('Recording failed. Saving what was captured.'); this.stop(); };
      this.recorder.start(1000);
      this.thumb = null; this.elapsed = 0; this.nextFrame = 0; this.last = performance.now();
      this.state = 'recording';
      this.notify('Recording started');
    } catch (err) {
      this.cleanup(); this.state = 'idle';
      this.notify(err.message || 'Could not start recording');
    }
  }

  pause() {
    if (this.state !== 'recording') return;
    this.tick(); this.state = 'paused'; this.recorder.pause(); this.notify('Recording paused');
  }
  resume() {
    if (this.state !== 'paused') return;
    this.recorder.resume(); this.state = 'recording'; this.last = performance.now(); this.notify('Recording resumed');
  }
  tick() {
    const now = performance.now();
    if (this.state === 'recording') this.elapsed += (now - this.last) / 1000;
    this.last = now;
  }

  // Is it time for another frame? Keeps the chosen frame rate without queueing extra work.
  due() {
    if (this.state !== 'recording') return false;
    this.tick();
    if (this.elapsed >= MAX_SECONDS) { this.notify('5 minute limit reached. Saving.'); this.stop(); return false; }
    const now = performance.now(), step = 1000 / this.fps;
    if (now < this.nextFrame - 2) return false;
    this.nextFrame = Math.max(this.nextFrame + step, now - step);
    return true;
  }
  frame() {
    const canvas = this.grab(this.res);
    this.thumb ||= thumbnail(canvas);
    if (this.writer) {
      if (this.writer.desiredSize <= 0) return;            // encoder busy: drop a frame instead of stalling the game
      this.writer.write(new VideoFrame(canvas, { timestamp: Math.round(performance.now()*1000) })).catch(() => {});
    } else this.videoTrack.requestFrame?.();
  }

  async stop() {
    if (this.state !== 'recording' && this.state !== 'paused') return;
    this.tick();
    this.state = 'saving';
    await new Promise(ok => { this.recorder.onstop = ok; try { this.recorder.stop(); } catch { ok(); } });
    const type = this.recorder.mimeType.split(';')[0];
    const blob = new Blob(this.chunks, { type });
    const duration = this.elapsed, { w, h } = this.size(this.res);
    this.cleanup();
    if (!blob.size) { this.state = 'idle'; this.notify('Nothing was recorded'); return; }
    const saved = await this.gallery.add({ type: 'video', name: 'Video ' + stamp(), blob, thumb: this.thumb, duration, w, h });
    this.state = 'idle';
    this.notify(saved ? 'Recording saved to the gallery' : 'Storage full! Recording kept until you close the game. Save it to device or free space.');
  }

  cleanup() {
    this.writer?.close().catch(() => {}); this.writer = null;
    this.videoTrack?.stop?.(); this.videoTrack = null;
    if (this.mix) {
      if (this.mix.game) try { this.sound.master.disconnect(this.mix.dest); } catch { /* already gone */ }
      this.mix.mic?.disconnect(); this.mix.keep.stop(); this.mix = null;
    }
    this.releaseMic();
    this.chunks = [];
  }
}
