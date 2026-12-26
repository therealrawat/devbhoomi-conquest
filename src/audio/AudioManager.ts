const MUTE_STORAGE_KEY = 'banners_of_valoria_muted_v1';

export type ClashSoundKind = 'melee' | 'ranged' | 'cannon';
export type BattleAudioHook = 'drum' | 'hit' | 'arrow' | 'horn';

/**
 * Lightweight Web Audio synthesizer producing crisp tabletop-atlas SFX with zero external files,
 * plus optional manifest-backed battle audio hooks (drum, hit, arrow, horn) that stay silent if absent.
 * AudioContext unlocks strictly on the first user gesture.
 */
class AudioManagerImpl {
    private ctx: AudioContext | null = null;
    private muted = false;
    private initialized = false;
    private readonly hookElements = new Map<BattleAudioHook, HTMLAudioElement>();

    constructor() {
        this.muted = this.readStoredMute();
    }

    private readStoredMute(): boolean {
        try {
            if (typeof window === 'undefined' || !window.localStorage) return false;
            return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
        } catch {
            return false;
        }
    }

    private writeStoredMute(muted: boolean): void {
        try {
            if (typeof window === 'undefined' || !window.localStorage) return;
            window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
        } catch {
            // Ignore privacy mode errors.
        }
    }

    public isMuted(): boolean {
        return this.muted;
    }

    public unlock(): void {
        if (typeof window === 'undefined') return;
        const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        if (!this.ctx) {
            this.ctx = new AudioCtx();
            this.initialized = true;
        }
        if (this.ctx.state === 'suspended') {
            void this.ctx.resume().catch(() => {});
        }
    }

    public toggleMute(): boolean {
        this.unlock();
        this.muted = !this.muted;
        this.writeStoredMute(this.muted);
        if (!this.muted) {
            this.playSelect();
        }
        return this.muted;
    }

    private ready(): AudioContext | null {
        if (this.muted || !this.initialized || !this.ctx || this.ctx.state !== 'running') {
            return null;
        }
        return this.ctx;
    }

    private tone(
        ctx: AudioContext,
        type: OscillatorType,
        freqStart: number,
        freqEnd: number,
        durationSec: number,
        gainPeak: number,
        delaySec = 0
    ): void {
        const start = ctx.currentTime + delaySec;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freqStart, start);
        if (freqEnd !== freqStart) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + durationSec);
        }
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(gainPeak, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + durationSec + 0.02);
    }

    private noiseBurst(
        ctx: AudioContext,
        durationSec: number,
        gainPeak: number,
        filterFreq: number,
        delaySec = 0
    ): void {
        const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
        const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = filterFreq;
        filter.Q.value = 1.6;
        const gain = ctx.createGain();
        const start = ctx.currentTime + delaySec;
        gain.gain.setValueAtTime(gainPeak, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start(start);
        src.stop(start + durationSec + 0.02);
    }

    public playSelect(): void {
        const ctx = this.ready();
        if (!ctx) return;
        this.tone(ctx, 'triangle', 420, 260, 0.055, 0.08);
    }

    public playMove(): void {
        const ctx = this.ready();
        if (!ctx) return;
        this.tone(ctx, 'sine', 120, 58, 0.11, 0.14);
        this.noiseBurst(ctx, 0.07, 0.04, 420, 0.02);
    }

    public playClash(kind: ClashSoundKind = 'melee'): void {
        const ctx = this.ready();
        if (!ctx) return;
        if (kind === 'cannon') {
            this.tone(ctx, 'sawtooth', 95, 32, 0.28, 0.18);
            this.noiseBurst(ctx, 0.24, 0.16, 260);
        } else if (kind === 'ranged') {
            this.tone(ctx, 'triangle', 640, 240, 0.09, 0.09);
            this.noiseBurst(ctx, 0.08, 0.06, 1800, 0.02);
        } else {
            this.noiseBurst(ctx, 0.11, 0.12, 2400);
            this.tone(ctx, 'square', 320, 140, 0.08, 0.06);
        }
    }

    public playCapture(): void {
        const ctx = this.ready();
        if (!ctx) return;
        // Low brass horn fifth + subtle war drum thump
        this.tone(ctx, 'sine', 85, 42, 0.22, 0.18);
        this.tone(ctx, 'sawtooth', 196, 196, 0.36, 0.07, 0.04);
        this.tone(ctx, 'sawtooth', 293.66, 293.66, 0.44, 0.075, 0.14);
    }

    public playBuild(): void {
        const ctx = this.ready();
        if (!ctx) return;
        this.tone(ctx, 'triangle', 587, 880, 0.12, 0.08);
        this.tone(ctx, 'sine', 1174, 1174, 0.18, 0.045, 0.05);
    }

    public playTurn(): void {
        const ctx = this.ready();
        if (!ctx) return;
        this.noiseBurst(ctx, 0.09, 0.04, 1600);
        this.tone(ctx, 'triangle', 392, 523.25, 0.14, 0.06, 0.03);
    }

    /** Register optional manifest-listed audio files for battle hooks (no 404 probes if missing). */
    public registerManifestAudio(
        manifest: Record<string, string>,
        resolveUrl: (relPath: string) => string
    ): void {
        if (typeof Audio === 'undefined') return;
        const hooks: BattleAudioHook[] = ['drum', 'hit', 'arrow', 'horn'];
        for (const hook of hooks) {
            const rel = manifest[`audio.${hook}`] ?? manifest[`shared.audio.${hook}`];
            if (!rel) continue;
            try {
                const el = new Audio(resolveUrl(rel));
                el.preload = 'auto';
                this.hookElements.set(hook, el);
            } catch {
                // Ignore unsupported audio errors cleanly.
            }
        }
    }

    private playHook(hook: BattleAudioHook): void {
        if (this.muted) return;
        const el = this.hookElements.get(hook);
        if (!el) return;
        try {
            const inst = el.cloneNode(true) as HTMLAudioElement;
            inst.volume = 0.7;
            void inst.play().catch(() => {});
        } catch {
            // Play nothing if playback is blocked or unavailable.
        }
    }

    public playDrum(): void {
        this.playHook('drum');
    }

    public playHit(): void {
        this.playHook('hit');
    }

    public playArrow(): void {
        this.playHook('arrow');
    }

    public playHorn(): void {
        this.playHook('horn');
    }
}

export const audioManager = new AudioManagerImpl();
