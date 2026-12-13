// Procedural Street Fighter arcade SFX synthesizer (punch, heavy kick, guard clang, super, reversal)
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _tone(f0, f1, dur, type = 'triangle', gain = 0.14) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, f1), now + dur);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  _noise(dur, freq = 1000, gain = 0.12) {
    if (this.muted || !this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    src.start();
  }

  playWhoosh(heavy = false) {
    this._noise(heavy ? 0.13 : 0.07, heavy ? 900 : 1800, heavy ? 0.10 : 0.07);
    this._tone(heavy ? 240 : 420, heavy ? 90 : 180, heavy ? 0.11 : 0.06, 'sine', 0.06);
  }

  playHit(shake = 2) {
    if (shake >= 9) {
      this._tone(136, 36, 0.24, 'sine', 0.32);
      this._tone(280, 53, 0.09, 'triangle', 0.14);
      this._noise(0.042, 3100, 0.19);
      this._noise(0.22, 600, 0.22);
    } else if (shake >= 5) {
      this._tone(175, 48, 0.16, 'sine', 0.28);
      this._tone(355, 79, 0.055, 'triangle', 0.16);
      this._noise(0.03, 2800, 0.16);
      this._noise(0.12, 950, 0.14);
    } else {
      this._tone(230, 80, 0.08, 'triangle', 0.13);
      this._noise(0.06, 1300, 0.10);
    }
  }

  playBlock() {
    // Crisp metallic guard clang!
    this._tone(740, 420, 0.08, 'square', 0.11);
    this._tone(1120, 680, 0.06, 'triangle', 0.09);
  }

  playReversal() {
    this._tone(320, 820, 0.16, 'sawtooth', 0.15);
    this._noise(0.16, 1400, 0.15);
  }

  playSkill() {
    this._tone(340, 680, 0.16, 'triangle', 0.12);
    this._noise(0.14, 1300, 0.10);
  }

  playSuper() {
    this._tone(220, 960, 0.36, 'sawtooth', 0.17);
    this._noise(0.32, 1100, 0.16);
  }

  playJump() {
    this._tone(190, 420, 0.10, 'sine', 0.08);
  }

  playKO() {
    this._tone(150, 38, 0.55, 'sawtooth', 0.24);
    this._noise(0.45, 480, 0.2);
  }
}

export const sound = new SoundEngine();
