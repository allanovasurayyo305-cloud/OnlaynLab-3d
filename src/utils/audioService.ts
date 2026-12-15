import { AudioExplanationPayload } from '../types/chemistry';

type AudioListener = (state: {
  isPlaying: boolean;
  isLoading: boolean;
  activePayload: AudioExplanationPayload | null;
}) => void;

class LabAudioService {
  private audioCtx: AudioContext | null = null;
  private currentAudioEl: HTMLAudioElement | null = null;
  private activeAbortController: AbortController | null = null;
  private clientCache = new Map<string, string>(); // normalized script -> objectURL
  private readonly maxClientCache = 80;
  private listeners = new Set<AudioListener>();
  private muted = false;
  private currentPayload: AudioExplanationPayload | null = null;
  private isPlaying = false;
  private isLoading = false;
  private geminiQuotaCooldownUntil = 0;
  private pendingUtterance: SpeechSynthesisUtterance | null = null;

  public subscribe(listener: AudioListener): () => void {
    this.listeners.add(listener);
    listener({
      isPlaying: this.isPlaying,
      isLoading: this.isLoading,
      activePayload: this.currentPayload,
    });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    for (const listener of this.listeners) {
      listener({
        isPlaying: this.isPlaying,
        isLoading: this.isLoading,
        activePayload: this.currentPayload,
      });
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopSpeech();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.audioCtx = new Ctx();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  /**
   * Procedural Web Audio tactile sound effects (zero 404 external files)
   */
  public playEffect(kind: 'click' | 'pour' | 'bubble' | 'ignite' | 'atom' | 'reaction' | 'crack' | 'melt' | 'burst') {
    if (this.muted) return;
    const ctx = this.getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (kind === 'burst') {
      const bufferSize = Math.floor(ctx.sampleRate * 0.42);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const env = Math.exp(-i / (ctx.sampleRate * 0.11));
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(620, now);
      filter.Q.setValueAtTime(0.8, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.24, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.41);
      noise.connect(filter).connect(nGain).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.42);

      const popOsc = ctx.createOscillator();
      const popGain = ctx.createGain();
      popOsc.type = 'sine';
      popOsc.frequency.setValueAtTime(160, now);
      popOsc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
      popGain.gain.setValueAtTime(0.18, now);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      popOsc.connect(popGain).connect(ctx.destination);
      popOsc.start(now);
      popOsc.stop(now + 0.25);
      return;
    }

    if (kind === 'crack') {
      const bufferSize = Math.floor(ctx.sampleRate * 0.28);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const env = Math.exp(-i / (ctx.sampleRate * 0.045));
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1400, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.24, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
      noise.connect(filter).connect(nGain).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.28);
      return;
    }

    if (kind === 'melt') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.42);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.45);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'click') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (kind === 'pour') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.16);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (kind === 'ignite') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.14);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (kind === 'atom') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(1040, now + 0.14);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (kind === 'reaction') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(660, now + 0.07);
      osc.frequency.setValueAtTime(880, now + 0.14);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480 + Math.random() * 240, now);
      osc.frequency.exponentialRampToValueAtTime(960, now + 0.06);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    }
  }

  public stopSpeech() {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    if (this.currentAudioEl) {
      this.currentAudioEl.pause();
      this.currentAudioEl.currentTime = 0;
      this.currentAudioEl = null;
    }
    this.pendingUtterance = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.isPlaying = false;
    this.isLoading = false;
    this.notify();
  }

  public async explain(payload: AudioExplanationPayload) {
    this.stopSpeech();
    this.currentPayload = payload;
    this.playEffect('click');

    if (this.muted) {
      this.isPlaying = false;
      this.isLoading = false;
      this.notify();
      return;
    }

    const text = payload.scriptUz.trim();
    if (!text) return;

    const cacheKey = text.replace(/\s+/g, ' ').trim();
    const cachedUrl = this.clientCache.get(cacheKey);
    if (cachedUrl) {
      this.playAudioUrl(cachedUrl);
      return;
    }

    if (Date.now() < this.geminiQuotaCooldownUntil) {
      this.isLoading = false;
      this.speakWithBrowserFallback(text);
      return;
    }

    const controller = new AbortController();
    this.activeAbortController = controller;
    this.isLoading = true;
    this.notify();

    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, id: payload.id }),
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status === 429 || response.status >= 500) {
          this.geminiQuotaCooldownUntil = Date.now() + 15 * 60 * 1000;
        }
        this.isLoading = false;
        this.speakWithBrowserFallback(text);
        return;
      }

      const data = (await response.json()) as {
        audioBase64?: string | null;
        mimeType?: string;
        fallback?: string;
        cooldownMs?: number;
      };

      if (controller.signal.aborted) return;

      if (!data.audioBase64) {
        const cooldownMs =
          typeof data.cooldownMs === 'number' && data.cooldownMs > 0
            ? data.cooldownMs
            : 15 * 60 * 1000;
        this.geminiQuotaCooldownUntil = Date.now() + cooldownMs;
        this.isLoading = false;
        this.speakWithBrowserFallback(text);
        return;
      }

      const binaryStr = atob(data.audioBase64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      const url = URL.createObjectURL(blob);
      if (this.clientCache.size >= this.maxClientCache) {
        const oldestKey = this.clientCache.keys().next().value;
        if (oldestKey) {
          const oldestUrl = this.clientCache.get(oldestKey);
          if (oldestUrl) URL.revokeObjectURL(oldestUrl);
          this.clientCache.delete(oldestKey);
        }
      }
      this.clientCache.set(cacheKey, url);
      this.playAudioUrl(url);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      this.geminiQuotaCooldownUntil = Date.now() + 60_000;
      this.isLoading = false;
      this.speakWithBrowserFallback(text);
    }
  }

  private playAudioUrl(url: string) {
    const audio = new Audio(url);
    this.currentAudioEl = audio;
    this.isLoading = false;
    this.isPlaying = true;
    this.notify();

    audio.onended = () => {
      if (this.currentAudioEl === audio) {
        this.isPlaying = false;
        this.currentAudioEl = null;
        this.notify();
      }
    };
    audio.onerror = () => {
      if (this.currentAudioEl === audio) {
        this.isPlaying = false;
        this.currentAudioEl = null;
        this.notify();
      }
    };

    audio.play().catch(() => {
      this.isPlaying = false;
      this.notify();
    });
  }

  private speakWithBrowserFallback(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.isPlaying = false;
      this.notify();
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      const uzVoice = voices.find((v) => v.lang.toLowerCase().startsWith('uz'))
        || voices.find((v) => v.lang.toLowerCase().startsWith('tr'))
        || voices.find((v) => v.lang.toLowerCase().startsWith('ru'))
        || voices[0];
      if (uzVoice) {
        utterance.voice = uzVoice;
        utterance.lang = uzVoice.lang;
      } else {
        utterance.lang = 'uz-UZ';
      }
      utterance.rate = 0.96;

      this.pendingUtterance = utterance;
      this.isPlaying = true;
      this.notify();

      utterance.onend = () => {
        if (this.pendingUtterance === utterance) {
          this.pendingUtterance = null;
        }
        this.isPlaying = false;
        this.notify();
      };
      utterance.onerror = () => {
        if (this.pendingUtterance === utterance) {
          this.pendingUtterance = null;
        }
        this.isPlaying = false;
        this.notify();
      };
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      window.speechSynthesis.speak(utterance);
    } catch {
      this.pendingUtterance = null;
      this.isPlaying = false;
      this.notify();
    }
  }
}

export const labAudio = new LabAudioService();
