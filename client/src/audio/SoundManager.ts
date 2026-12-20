const MUTE_STORAGE_KEY = "whisper_souq_muted";

/**
 * مدير أصوات خفيف يعمل بـ Web Audio API المدمجة فقط (بدون ملفات صوتية أو مكتبات خارجية).
 * يُفعَّل تلقائياً عند أول نقرة، ويحفظ حالة الكتم في localStorage.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted: boolean;
  private unlockBound: () => void;
  private visibilityBound: () => void;

  constructor() {
    this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === "1";
    this.unlockBound = () => {
      if (!this.ctx || this.ctx.state === "suspended") {
        this.unlock();
      }
    };
    this.visibilityBound = () => {
      if (document.visibilityState === "visible" && this.ctx && this.ctx.state === "suspended") {
        this.unlock();
      }
    };
    window.addEventListener("pointerdown", this.unlockBound, { passive: true });
    window.addEventListener("keydown", this.unlockBound, { passive: true });
    document.addEventListener("visibilitychange", this.visibilityBound);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? "1" : "0");
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.28, this.ctx.currentTime, 0.02);
    }
    if (!this.muted) {
      this.unlock();
      this.playClick();
    }
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.28;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
  }

  private ready(): { ctx: AudioContext; out: GainNode } | null {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== "running") return null;
    return { ctx: this.ctx, out: this.masterGain };
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = "sine",
    gainPeak = 0.22,
    delay = 0,
    endFreq?: number
  ): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), t0);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + duration);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(out);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  public playClick(): void {
    this.tone(520, 0.06, "triangle", 0.16, 0, 390);
  }

  /** نقرة مزايدة (+50 / +100) ترتفع نبرتها مع ارتفاع السعر */
  public playBid(currentBid: number): void {
    const step = Math.min(18, Math.max(0, Math.floor(currentBid / 150)));
    const base = 360 + step * 28;
    this.tone(base, 0.09, "triangle", 0.22, 0, base * 1.18);
  }

  /** نبضة هادئة لآخر 3 ثوانٍ أو عند التمديد */
  public playUrgentTick(): void {
    this.tone(660, 0.075, "sine", 0.14, 0, 620);
  }

  /** ضربة مطرقة المزاد عند إتمام البيع */
  public playGavel(): void {
    this.tone(180, 0.14, "square", 0.22, 0, 75);
    this.tone(135, 0.18, "triangle", 0.26, 0.16, 60);
  }

  /** رنّة كشف الصفقة (ربح مشرق أو هبوط خفيف للخسارة) */
  public playReveal(isProfit: boolean): void {
    if (isProfit) {
      this.tone(523.25, 0.12, "triangle", 0.2, 0);
      this.tone(659.25, 0.14, "triangle", 0.2, 0.09);
      this.tone(783.99, 0.24, "sine", 0.22, 0.18);
    } else {
      this.tone(392, 0.16, "triangle", 0.18, 0, 320);
      this.tone(293.66, 0.26, "sine", 0.18, 0.13, 240);
    }
  }

  /** رنّة عملات عند البيع في مرحلة السوق */
  public playCoinSale(): void {
    this.tone(987.77, 0.08, "sine", 0.18, 0);
    this.tone(1318.51, 0.18, "sine", 0.22, 0.075);
  }

  /** نغمة شراء / تفعيل بطاقة */
  public playCard(): void {
    this.tone(440, 0.08, "triangle", 0.18, 0);
    this.tone(660, 0.14, "triangle", 0.18, 0.07);
  }

  /** تنبيه بداية فعالية عشوائية */
  public playEventStart(): void {
    this.tone(392, 0.11, "triangle", 0.2, 0);
    this.tone(523.25, 0.11, "triangle", 0.2, 0.1);
    this.tone(659.25, 0.2, "triangle", 0.22, 0.2);
  }

  /** رنّة تثبيت الرهان */
  public playBet(): void {
    this.tone(587.33, 0.09, "sine", 0.2, 0);
    this.tone(880, 0.14, "sine", 0.18, 0.06);
  }

  /** دقّة خفيفة للميزان الحساس */
  public playScaleTick(val: number): void {
    const f = 320 + Math.min(50, Math.max(0, val)) * 6;
    this.tone(f, 0.04, "sine", 0.09);
  }

  /** نغمة فوز أو تجاوز (بست) في الفعاليات */
  public playEventResult(won: boolean): void {
    if (won) {
      this.tone(523.25, 0.1, "triangle", 0.2, 0);
      this.tone(659.25, 0.1, "triangle", 0.2, 0.08);
      this.tone(783.99, 0.12, "triangle", 0.2, 0.16);
      this.tone(1046.5, 0.28, "sine", 0.22, 0.24);
    } else {
      this.tone(311.13, 0.16, "sawtooth", 0.1, 0, 220);
      this.tone(220, 0.28, "triangle", 0.16, 0.14, 150);
    }
  }

  /** صوت اختيار / كشف صندوق في خزنة الكذّاب */
  public playVaultBox(revealedHit?: boolean): void {
    if (revealedHit === undefined) {
      this.tone(300, 0.09, "triangle", 0.18, 0, 420);
    } else if (revealedHit) {
      this.tone(740, 0.12, "sine", 0.2, 0);
      this.tone(1108.73, 0.2, "sine", 0.22, 0.08);
    } else {
      this.tone(260, 0.14, "triangle", 0.18, 0, 180);
    }
  }

  /** نبضة نزول السعر في المزاد المقلوب */
  public playReverseDrop(): void {
    this.tone(420, 0.06, "sine", 0.1, 0, 340);
  }

  /** خطف الصفقة في المزاد المقلوب */
  public playReverseSnatch(): void {
    this.tone(523.25, 0.08, "triangle", 0.22, 0);
    this.tone(783.99, 0.1, "triangle", 0.22, 0.06);
    this.tone(1046.5, 0.22, "sine", 0.22, 0.12);
  }

  /** مقطوعة قصيرة لنهاية السوق والفوز */
  public playGameOver(): void {
    this.tone(392, 0.14, "triangle", 0.18, 0);
    this.tone(523.25, 0.14, "triangle", 0.2, 0.14);
    this.tone(659.25, 0.14, "triangle", 0.2, 0.28);
    this.tone(783.99, 0.36, "sine", 0.24, 0.42);
  }

  public dispose(): void {
    window.removeEventListener("pointerdown", this.unlockBound);
    window.removeEventListener("keydown", this.unlockBound);
    document.removeEventListener("visibilitychange", this.visibilityBound);
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
