/**
 * Procedural Web Audio synthesizer for BriefReady UI interactions.
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.lastHoverTime = 0;
  }

  _ensureCtx() {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
  }

  _noiseImpulse(ctx, startTime, durationSec, decaySec, filterType, freqHz, qVal, peakGain) {
    const sampleCount = Math.max(16, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      const env = Math.exp(-i / (ctx.sampleRate * decaySec));
      // Add slight asymmetric transient snap at sample 0-4
      const punch = i < 5 ? 1.35 : 1.0;
      data[i] = Math.max(-1, Math.min(1, (Math.random() * 2 - 1) * env * punch));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqHz, startTime);
    if (qVal) filter.Q.setValueAtTime(qVal, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
  }

  _playRockerSnap(isOn) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;

    // 1. Over-center spring pivot tick ("tik-" at t=0ms)
    this._noiseImpulse(ctx, t, 0.008, 0.0014, 'highpass', isOn ? 3400 : 2800, 0.9, 0.24);

    // 2. Hard polycarbonate rocker + brass contact snap ("-KACK!" / "-CLUCK" at t=9-11ms)
    const impactTime = t + (isOn ? 0.009 : 0.011);
    this._noiseImpulse(ctx, impactTime, 0.016, 0.0022, 'bandpass', isOn ? 3100 : 2150, 1.4, isOn ? 0.85 : 0.72);
    this._noiseImpulse(ctx, impactTime, 0.012, 0.0018, 'highpass', isOn ? 4400 : 3500, 0.8, 0.42);

    // 3. Hollow plastic switchboard back-box damped thud (no oscillator beep!)
    this._noiseImpulse(ctx, impactTime, 0.028, 0.0055, 'bandpass', isOn ? 230 : 175, 2.8, 0.52);
  }

  playPowerOn() {
    this._playRockerSnap(true);
  }

  playPowerOff() {
    this._playRockerSnap(false);
  }

  playHoverTick(index = 0) {
    const nowMs = performance.now();
    if (nowMs - this.lastHoverTime < 45) return;
    this.lastHoverTime = nowMs;

    const ctx = this._ensureCtx();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const baseFreq = 540 + (index % 6) * 70;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.32, t + 0.03);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.042, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  playSelectChime() {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const t = ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + i * 0.045;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.07, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  playResolveSuccess() {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const t = ctx.currentTime;
    [523.25, 659.25, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + i * 0.055;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.068, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  playButtonTap() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Real mechanical tactile push-button press ("thock-tik!"):
    // 1. Soft finger pad touching plastic cap at t=0
    this._noiseImpulse(ctx, t, 0.006, 0.0014, 'lowpass', 1400, 0.8, 0.34);
    // 2. Internal microswitch snap-action dome click at t=7ms
    this._noiseImpulse(ctx, t + 0.007, 0.011, 0.0016, 'bandpass', 2950, 1.5, 0.72);
    // 3. Solid panel housing bottom-out "thock" body thud
    this._noiseImpulse(ctx, t + 0.007, 0.02, 0.0038, 'bandpass', 310, 2.6, 0.58);
    // 4. Spring detent upward release tick at t=46ms
    this._noiseImpulse(ctx, t + 0.046, 0.009, 0.0014, 'bandpass', 3450, 1.6, 0.28);
  }

  playCountdownBeep(step = 3, delaySec = 0) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime + Math.max(0, delaySec);

    // Pure Mission-Control Telemetry Countdown Beep (3 & 2 crisp tick, 1 final ignition lock pitch)
    const baseFreq = step === 1 ? 1174.66 : step === 2 ? 783.99 : 698.46;
    const harmonic = baseFreq * 1.5;

    [baseFreq, harmonic].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const peak = idx === 0 ? 0.25 : 0.09;
      const dur = step === 1 ? 0.26 : 0.16;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });

    // Crisp radio comms click transient aligned to digit pop
    this._noiseImpulse(ctx, t, 0.009, 0.0016, 'bandpass', 2600, 2.0, 0.24);
  }

  playRocketLaunch(dur = 3.9) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;

    // 1. Heavy metallic hold-down clamp release clank at T-0
    this._noiseImpulse(ctx, t, 0.028, 0.0045, 'bandpass', 980, 1.8, 0.45);

    // 2. Continuous turbulent brown/pink rocket booster combustion roar
    const sampleCount = Math.floor(ctx.sampleRate * dur);
    const noiseBuf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < sampleCount; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.08 * white) / 1.08;
      // Supersonic mach crackle pops
      const crackle = Math.random() > 0.991 ? (Math.random() * 2 - 1) * 0.62 : 0;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.5 + crackle));
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;

    // Deep chest rumble filter swelling as rocket accelerates
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.setValueAtTime(115, t + 0.04);
    lowFilter.frequency.exponentialRampToValueAtTime(520, t + 1.3);
    lowFilter.frequency.exponentialRampToValueAtTime(210, t + dur - 0.15);
    lowFilter.Q.setValueAtTime(1.4, t);

    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.0001, t);
    roarGain.gain.linearRampToValueAtTime(0.68, t + 0.36);
    roarGain.gain.setValueAtTime(0.65, t + 2.1);
    roarGain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    noiseSrc.connect(lowFilter);
    lowFilter.connect(roarGain);
    roarGain.connect(ctx.destination);
    noiseSrc.start(t + 0.02);
    noiseSrc.stop(t + dur + 0.05);

    // 3. High-velocity exhaust tear / star-warp rush
    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = noiseBuf;
    const whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = 'bandpass';
    whooshFilter.frequency.setValueAtTime(620, t + 0.12);
    whooshFilter.frequency.exponentialRampToValueAtTime(2600, t + 1.9);
    whooshFilter.frequency.exponentialRampToValueAtTime(880, t + dur - 0.2);
    whooshFilter.Q.setValueAtTime(0.85, t);

    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.0001, t);
    whooshGain.gain.linearRampToValueAtTime(0.25, t + 0.55);
    whooshGain.gain.exponentialRampToValueAtTime(0.001, t + dur - 0.15);

    whooshSrc.connect(whooshFilter);
    whooshFilter.connect(whooshGain);
    whooshGain.connect(ctx.destination);
    whooshSrc.start(t + 0.08);
    whooshSrc.stop(t + dur + 0.05);

    // 4. Deep combustion chamber sub-bass throb (46Hz -> 82Hz)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sawtooth';
    subOsc.frequency.setValueAtTime(46, t + 0.04);
    subOsc.frequency.exponentialRampToValueAtTime(84, t + 1.8);
    subOsc.frequency.exponentialRampToValueAtTime(52, t + dur - 0.25);

    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(145, t);

    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.22, t + 0.35);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + dur - 0.2);

    subOsc.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(ctx.destination);
    subOsc.start(t + 0.03);
    subOsc.stop(t + dur);

    // 5. Celestial arrival chord as the rocket arrives inside the BriefiFy Galaxy
    [440, 554.37, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + Math.max(2.4, dur - 0.7) + idx * 0.07;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.048, start + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 1.3);
    });
  }

  playWheelReturn() {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const t = ctx.currentTime;
    [660, 440].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + i * 0.04;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.82, start + 0.12);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.16);
    });
  }

  playStarImpact() {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const t = ctx.currentTime;
    // 1. Z-axis cosmic light-streak incoming whoosh (0s -> 0.52s)
    const dur = 0.54;
    const count = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, count, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < count; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(380, t);
    filter.frequency.exponentialRampToValueAtTime(3400, t + 0.48);
    filter.Q.setValueAtTime(1.6, t);

    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.0001, t);
    whooshGain.gain.exponentialRampToValueAtTime(0.085, t + 0.44);
    whooshGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(whooshGain);
    whooshGain.connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);

    // 2. Soft sub-thump on screen impact (~0.48s)
    const impactAt = t + 0.47;
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(138, impactAt);
    subOsc.frequency.exponentialRampToValueAtTime(52, impactAt + 0.22);
    subGain.gain.setValueAtTime(0.0001, impactAt);
    subGain.gain.linearRampToValueAtTime(0.16, impactAt + 0.014);
    subGain.gain.exponentialRampToValueAtTime(0.0001, impactAt + 0.26);
    subOsc.connect(subGain);
    subGain.connect(ctx.destination);
    subOsc.start(impactAt);
    subOsc.stop(impactAt + 0.28);

    // 3. Crystalline star-burst bloom chord into wheel open
    [523.25, 783.99, 1046.5, 1318.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = impactAt + idx * 0.028;
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.048, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  }
}

export const soundFx = new SoundEngine();
