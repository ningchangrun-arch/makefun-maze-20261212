// Synthesized sound effects with WebAudio — no audio files, no network.
// The context is created lazily on the first user gesture (browser rule),
// and every effect is a short oscillator or noise envelope.

export class SoundBank {
  constructor() {
    this.context = null;
    this.master = null;
    this.muted = false;
    this.stepFlip = false;
  }

  ensureStarted() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    this.context = new AudioCtor();
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.context.destination);
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  // One soft tone with a gentle attack and exponential decay.
  tone(frequency, seconds, options = {}) {
    if (!this.ensureStarted()) return;
    const ctx = this.context;
    const start = ctx.currentTime + (options.delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = options.type || 'sine';
    osc.frequency.setValueAtTime(frequency, start);
    if (options.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(options.slideTo, start + seconds);
    }
    const peak = options.volume ?? 0.22;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  // Filtered noise burst, used for the flare whoosh and thorn squelch.
  noise(seconds, filterFrequency, volume = 0.18) {
    if (!this.ensureStarted()) return;
    const ctx = this.context;
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFrequency;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
  }

  click() { this.tone(660, 0.07, { type: 'triangle', volume: 0.12 }); }

  step() {
    this.stepFlip = !this.stepFlip;
    this.tone(this.stepFlip ? 190 : 165, 0.06, { type: 'triangle', volume: 0.05 });
  }

  bump() { this.tone(110, 0.09, { type: 'square', volume: 0.06 }); }

  pickupShard() {
    this.tone(880, 0.16, { volume: 0.2 });
    this.tone(1318, 0.22, { delay: 0.08, volume: 0.2 });
  }

  pickupOil() { this.tone(520, 0.18, { type: 'triangle', slideTo: 780, volume: 0.16 }); }

  checkpointLit() {
    this.tone(587, 0.2, { type: 'triangle', volume: 0.16 });
    this.tone(880, 0.26, { delay: 0.1, type: 'triangle', volume: 0.16 });
  }

  portalUnlocked() {
    [523, 659, 784, 1046].forEach((note, i) => {
      this.tone(note, 0.34, { delay: i * 0.11, type: 'triangle', volume: 0.2 });
    });
  }

  thornSting() {
    this.noise(0.18, 700, 0.16);
    this.tone(220, 0.22, { type: 'sawtooth', slideTo: 130, volume: 0.1 });
  }

  wispCatch() {
    this.tone(980, 0.4, { slideTo: 240, volume: 0.2 });
    this.noise(0.3, 1400, 0.12);
  }

  flareWhoosh() {
    this.noise(0.55, 900, 0.22);
    this.tone(392, 0.4, { type: 'triangle', slideTo: 784, volume: 0.12 });
  }

  chalkMark() { this.noise(0.09, 2600, 0.08); }

  compassPing() {
    this.tone(1568, 0.28, { volume: 0.14 });
    this.tone(1568, 0.2, { delay: 0.22, volume: 0.08 });
  }

  winFanfare() {
    [523, 659, 784, 1046, 784, 1046, 1318].forEach((note, i) => {
      this.tone(note, 0.42, { delay: i * 0.13, type: 'triangle', volume: 0.2 });
    });
  }
}
