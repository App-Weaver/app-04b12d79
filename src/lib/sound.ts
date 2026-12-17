"use client";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private holidayMode = false;

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setHolidayMode(enabled: boolean) {
    this.holidayMode = enabled;
  }

  isHolidayMode(): boolean {
    return this.holidayMode;
  }

  /**
   * Synthesize a sparkling glockenspiel / music-box holiday bell tone.
   */
  private playBellTone(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration: number,
    volume = 0.08,
  ) {
    const fundamental = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const overtoneGain = ctx.createGain();

    fundamental.type = "sine";
    fundamental.frequency.setValueAtTime(freq, startTime);

    // Classic metallic bell partial (~2.76x fundamental, quiet & quick decay)
    overtone.type = "sine";
    overtone.frequency.setValueAtTime(freq * 2.756, startTime);

    gain.gain.setValueAtTime(0.0008, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0006, startTime + duration);

    overtoneGain.gain.setValueAtTime(0.0004, startTime);
    overtoneGain.gain.linearRampToValueAtTime(volume * 0.28, startTime + 0.005);
    overtoneGain.gain.exponentialRampToValueAtTime(
      0.0004,
      startTime + Math.min(duration * 0.45, 0.16),
    );

    fundamental.connect(gain);
    overtone.connect(overtoneGain);
    gain.connect(ctx.destination);
    overtoneGain.connect(ctx.destination);

    fundamental.start(startTime);
    overtone.start(startTime);
    fundamental.stop(startTime + duration + 0.02);
    overtone.stop(startTime + duration + 0.02);
  }

  /**
   * Synthesize a subtle, crisp sleigh-bell jingle shimmer.
   */
  private playSleighShimmer(
    ctx: AudioContext,
    startTime: number,
    duration = 0.14,
    volume = 0.035,
  ) {
    const sampleRate = ctx.sampleRate;
    const frameCount = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      const env = Math.pow(1 - i / frameCount, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(6200, startTime);
    filter.Q.setValueAtTime(2.5, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(startTime);
    noise.stop(startTime + duration + 0.01);

    // Delicate metallic jingle partials
    [3520, 4698.6].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      const t = startTime + idx * 0.018;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      oscGain.gain.setValueAtTime(0.0005, t);
      oscGain.gain.linearRampToValueAtTime(volume * 0.35, t + 0.005);
      oscGain.gain.exponentialRampToValueAtTime(0.0004, t + duration * 0.75);
      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + duration + 0.01);
    });
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private vibrate(pattern: number | number[]) {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore unsupported environments
      }
    }
  }

  /**
   * Ascending pitch shift (+1 semitone per step in active chain) for tactile path tracing.
   * In Holiday mode, plays a sparkling celesta/glockenspiel scale with subtle sleigh-bell shimmer.
   */
  playTraceStep(stepIndex: number) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.holidayMode) {
      // Bright C-major festive glockenspiel scale (C5 -> G6)
      const holidayScale = [
        523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77, 1046.5, 1174.66,
        1318.51, 1396.91, 1567.98,
      ];
      const note =
        holidayScale[
          Math.max(0, Math.min(stepIndex, holidayScale.length - 1))
        ];
      this.playBellTone(ctx, note, now, 0.2, 0.07);
      if (stepIndex > 0 && stepIndex % 3 === 0) {
        this.playSleighShimmer(ctx, now + 0.01, 0.09, 0.022);
      }
      return;
    }

    // Pentatonic-ish warm semitone climb clamped at 16 steps
    const semitones = Math.min(stepIndex, 16);
    const freq = 330 * Math.pow(2, semitones / 12);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.03, now + 0.055);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playBacktrack() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.holidayMode) {
      this.playBellTone(ctx, 659.25, now, 0.11, 0.05);
      this.playBellTone(ctx, 523.25, now + 0.03, 0.13, 0.045);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.06);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playCross(isCrossed: boolean) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.holidayMode) {
      // Crisp icicle / frost chime tap
      this.playBellTone(ctx, isCrossed ? 1174.66 : 987.77, now, 0.12, 0.045);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isCrossed ? 520 : 380, now);
    osc.frequency.exponentialRampToValueAtTime(isCrossed ? 310 : 480, now + 0.045);

    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playRimSatisfied() {
    this.vibrate(12);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.holidayMode) {
      // Sparkling festive sleigh-bell triad ding
      this.playSleighShimmer(ctx, now, 0.14, 0.032);
      [783.99, 1046.5, 1318.51].forEach((freq, i) => {
        this.playBellTone(ctx, freq, now + i * 0.04, 0.26, 0.065);
      });
      return;
    }

    [523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.045);

      gain.gain.setValueAtTime(0.001, now + i * 0.045);
      gain.gain.linearRampToValueAtTime(0.07, now + i * 0.045 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.045 + 0.16);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.18);
    });
  }

  playError() {
    this.vibrate([18, 25, 18]);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.holidayMode) {
      // Gentle muted nutcracker chime dissonance
      [311.13, 293.66].forEach((freq, idx) => {
        const t = now + idx * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.055, t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.13);
      });
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.linearRampToValueAtTime(145, now + 0.11);

    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playVictory() {
    this.vibrate([16, 35, 24, 35, 36]);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.holidayMode) {
      // Festive "Jingle Bells" glockenspiel fanfare + sleigh bells
      const motif: Array<[number, number, number]> = [
        // [freq, offsetSec, durationSec]
        [659.25, 0.0, 0.18], // E5 - Jin-
        [659.25, 0.13, 0.18], // E5 - gle
        [659.25, 0.26, 0.3], // E5 - bells!
        [659.25, 0.48, 0.16], // E5 - Jin-
        [783.99, 0.6, 0.18], // G5 - gle
        [523.25, 0.73, 0.22], // C5 - all
        [587.33, 0.87, 0.18], // D5 - the
        [659.25, 0.99, 0.55], // E5 - way!
      ];
      motif.forEach(([freq, offset, dur]) => {
        this.playBellTone(ctx, freq, now + offset, dur, 0.085);
      });
      // Sparkling final C-major holiday chord + sleigh-bell shimmer
      this.playSleighShimmer(ctx, now + 0.26, 0.16, 0.036);
      this.playSleighShimmer(ctx, now + 0.99, 0.24, 0.042);
      [523.25, 783.99, 1046.5].forEach((freq) => {
        this.playBellTone(ctx, freq, now + 0.99, 0.65, 0.055);
      });
      return;
    }

    // Warm major-9th editorial chime chord
    const notes = [392.0, 493.88, 587.33, 739.99, 783.99];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.095, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  playStampUnlock() {
    this.vibrate([22, 40, 28]);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Tactile ink-stamp thud
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = "sine";
    thudOsc.frequency.setValueAtTime(145, now);
    thudOsc.frequency.exponentialRampToValueAtTime(52, now + 0.09);
    thudGain.gain.setValueAtTime(0.13, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thudOsc.connect(thudGain);
    thudGain.connect(ctx.destination);
    thudOsc.start(now);
    thudOsc.stop(now + 0.11);

    if (this.holidayMode) {
      this.playSleighShimmer(ctx, now + 0.06, 0.2, 0.04);
      [783.99, 987.77, 1174.66, 1567.98].forEach((freq, i) => {
        this.playBellTone(ctx, freq, now + 0.07 + i * 0.055, 0.42, 0.07);
      });
      return;
    }

    // Bright celebratory bell shimmer right after the stamp impression
    [659.25, 880, 1174.66].forEach((freq, i) => {
      const t = now + 0.07 + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.42);
    });
  }
}

export const soundEngine = new SoundEngine();
