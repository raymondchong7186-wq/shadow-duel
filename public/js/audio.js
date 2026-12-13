// Procedural Web Audio SFX synthesizer for crisp Naruto-style combat feedback (zero external audio files)
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _tone(freq, endFreq, dur, type = 'triangle', gain = 0.14) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + dur);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  _noise(dur, filterFreq = 900, gain = 0.12) {
    if (this.muted || !this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start();
  }

  playAtk() {
    this._noise(0.08, 1600, 0.08);
    this._tone(340, 140, 0.07, 'sine', 0.06);
  }

  playHit(shake = 2) {
    if (shake >= 10) {
      this._tone(130, 35, 0.25, 'sawtooth', 0.22);
      this._noise(0.22, 650, 0.22);
    } else if (shake >= 5) {
      this._tone(180, 48, 0.14, 'square', 0.15);
      this._noise(0.12, 950, 0.14);
    } else {
      this._tone(210, 75, 0.08, 'triangle', 0.12);
      this._noise(0.06, 1200, 0.09);
    }
  }

  playSubstitute() {
    // Wooden pop + smoke whoosh!
    this._tone(420, 180, 0.06, 'sine', 0.18);
    setTimeout(() => this._tone(580, 240, 0.07, 'triangle', 0.14), 35);
    this._noise(0.18, 1800, 0.14);
  }

  playSkill(kind) {
    if (kind === 'ultimate') {
      this._tone(220, 880, 0.35, 'sawtooth', 0.16);
      this._noise(0.32, 1100, 0.15);
    } else if (kind === 'teleport') {
      this._tone(900, 320, 0.09, 'sine', 0.14);
    } else {
      this._tone(380, 640, 0.16, 'triangle', 0.12);
      this._noise(0.14, 1300, 0.10);
    }
  }

  playBeanFull() {
    this._tone(523, 784, 0.14, 'sine', 0.12);
    setTimeout(() => this._tone(784, 1046, 0.18, 'sine', 0.12), 90);
  }

  playKO() {
    this._tone(160, 40, 0.55, 'sawtooth', 0.24);
    this._noise(0.45, 500, 0.2);
  }
}

export const sound = new SoundEngine();
