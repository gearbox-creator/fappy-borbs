import type { MusicTrack } from '../types';

/**
 * Dual-format (.ogg for Chrome/Android/Firefox, .mp3 for iOS Safari/WebKit)
 * music + subtle retro Web Audio SFX manager with first-tap unlock for iOS Safari.
 */
class SoundManager {
  private audioCtx: AudioContext | null = null;
  private tracks: Partial<Record<MusicTrack, HTMLAudioElement>> = {};
  private currentTrack: MusicTrack | null = null;
  private muted = false;
  private unlocked = false;
  private listeners = new Set<() => void>();

  private pickUrl(track: MusicTrack): string {
    const probe = document.createElement('audio');
    const canOgg = probe.canPlayType('audio/ogg; codecs="vorbis"');
    // Prefer .ogg when natively supported (Chrome/Android/Firefox), .mp3 on iOS Safari / WebKit
    const ext = canOgg === 'probably' || canOgg === 'maybe' ? 'ogg' : 'mp3';
    return `/assets/audio/${track}.${ext}`;
  }

  private getOrCreateTrack(track: MusicTrack): HTMLAudioElement {
    const existing = this.tracks[track];
    if (existing) return existing;

    const el = new Audio(this.pickUrl(track));
    el.loop = true;
    el.preload = 'auto';
    el.volume = 0.65;
    // Fallback to mp3 if ogg ever errors
    el.addEventListener('error', () => {
      if (el.src.endsWith('.ogg')) {
        el.src = `/assets/audio/${track}.mp3`;
        if (this.currentTrack === track && !this.muted && this.unlocked) {
          void el.play().catch(() => {});
        }
      }
    });
    this.tracks[track] = el;
    return el;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        try {
          this.audioCtx = new Ctx();
        } catch {
          return null;
        }
      }
    }
    return this.audioCtx;
  }

  /**
   * Call synchronously inside any user gesture (pointerdown, touchstart, click, keydown)
   * to unlock HTMLAudioElement + WebAudio AudioContext on iOS Safari and Android Chrome.
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    if (!this.unlocked) {
      this.unlocked = true;
      // Prime both tracks quietly on iOS Safari during first user gesture
      for (const name of ['title', 'world'] as MusicTrack[]) {
        this.getOrCreateTrack(name);
      }
      this.notify();
    }

    if (this.currentTrack && !this.muted) {
      const el = this.getOrCreateTrack(this.currentTrack);
      if (el.paused) {
        void el.play().catch(() => {});
      }
    }
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    for (const el of Object.values(this.tracks)) {
      if (!el) continue;
      el.muted = muted;
      if (muted) {
        el.pause();
      }
    }
    if (!muted && this.currentTrack && this.unlocked) {
      const active = this.getOrCreateTrack(this.currentTrack);
      active.muted = false;
      void active.play().catch(() => {});
    }
    this.notify();
  }

  public playMusic(track: MusicTrack): void {
    if (this.currentTrack === track) {
      const active = this.getOrCreateTrack(track);
      if (!this.muted && this.unlocked && active.paused) {
        void active.play().catch(() => {});
      }
      return;
    }

    if (this.currentTrack) {
      const prev = this.tracks[this.currentTrack];
      if (prev) {
        prev.pause();
        prev.currentTime = 0;
      }
    }

    this.currentTrack = track;
    const next = this.getOrCreateTrack(track);
    next.muted = this.muted;
    if (!this.muted && this.unlocked) {
      void next.play().catch(() => {});
    }
  }

  public pauseForBackground(): void {
    if (this.currentTrack) {
      this.tracks[this.currentTrack]?.pause();
    }
  }

  public resumeFromBackground(): void {
    if (this.currentTrack && !this.muted && this.unlocked) {
      const el = this.tracks[this.currentTrack];
      if (el && el.paused) {
        void el.play().catch(() => {});
      }
    }
  }

  public playFlap(inverted = false): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(inverted ? 360 : 250, now);
      osc.frequency.exponentialRampToValueAtTime(inverted ? 180 : 460, now + 0.085);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } catch {
      // Ignore Web Audio errors on constrained devices
    }
  }

  public playScore(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(990, now + 0.06);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } catch {
      // Ignore
    }
  }

  public playDie(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.24);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);
    } catch {
      // Ignore
    }
  }

  public playWarp(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const notes = [440, 587, 784, 1046];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.06);
        gain.gain.setValueAtTime(0.08, now + i * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + 0.18);
      });
    } catch {
      // Ignore
    }
  }

  public playFireball(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.18);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.21);
    } catch {
      // Ignore
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }
}

export const soundManager = new SoundManager();
