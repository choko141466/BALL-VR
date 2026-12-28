// All sounds are synthesised, so there are no audio files to load.
export class Sound {
  constructor() { this.volume = 0.7; this.ctx = null; this.played = {}; }
  unlock() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();           // recordings tap the game audio here
        this.master.connect(this.ctx.destination);
        const n = this.ctx.sampleRate * 0.3;
        this.noiseBuf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      }
      this.ctx.resume();
    } catch { /* no audio device */ }
  }
  env(gain, dur, delay = 0) {
    const g = this.ctx.createGain(), t = this.ctx.currentTime + delay;
    g.gain.setValueAtTime(Math.max(0.0001, gain * this.volume), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.master);
    return [g, t];
  }
  tone(f0, f1, dur, gain, type = 'sine', delay = 0) {
    const [g, t] = this.env(gain, dur, delay), o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(g); o.start(t); o.stop(t + dur);
  }
  noise(cutoff, dur, gain) {
    const [g, t] = this.env(gain, dur), s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    s.buffer = this.noiseBuf; f.type = 'lowpass'; f.frequency.value = cutoff;
    s.connect(f).connect(g); s.start(t); s.stop(t + dur);
  }
  play(name, level = 1) {
    this.played[name] = (this.played[name] || 0) + 1;
    if (!this.ctx || this.volume <= 0) return;
    const v = Math.min(1, level);
    switch (name) {
      case 'slap': this.noise(900 + Math.random()*500, 0.07, 0.5*v); this.tone(170, 70, 0.08, 0.3*v, 'triangle'); break;
      case 'jump': this.tone(220, 520, 0.18, 0.22*v); this.noise(2500, 0.12, 0.12*v); break;
      case 'land': this.tone(120, 45, 0.18, 0.55*v); this.noise(400, 0.14, 0.45*v); break;
      case 'bounce': this.tone(180, 720, 0.3, 0.35*v, 'square'); break;
      case 'shutter': this.noise(6000, 0.04, 0.5); this.tone(1800, 900, 0.09, 0.2, 'square'); break;
      case 'click': this.tone(900, 620, 0.06, 0.2, 'square'); break;
      case 'join': this.tone(520, 520, 0.12, 0.2); this.tone(780, 780, 0.18, 0.2, 'sine', 0.1); break;
      case 'leave': this.tone(620, 620, 0.12, 0.2); this.tone(410, 410, 0.18, 0.2, 'sine', 0.1); break;
      case 'tag': this.tone(700, 120, 0.4, 0.3, 'sawtooth'); break;
      case 'finish': [523,659,784,1046].forEach((f, i) => this.tone(f, f, 0.22, 0.22, 'triangle', i*0.09)); break;
    }
  }
}
