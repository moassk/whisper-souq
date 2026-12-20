import "./styles/main.css";
import { SoundManager } from "./audio/SoundManager";
import { TRANSLATIONS, Lang, PHASE_NAMES } from "./i18n/translations";
import {
  CardRevealInfo,
  DraftGood,
  EventStateInfo,
  InspectionDealInfo,
  LotResult,
  MyMarketState,
  NetworkClient,
  SellingLotSecret,
  SpyReportInfo,
  StandingsRow,
  SyncedRoomSnapshot,
} from "./network/NetworkClient";
import { SouqEngine, SouqTelemetry } from "./scene/SouqEngine";
import { QualityMode } from "./scene/SouqWorld";
import {
  CONDITION_META,
  GAME_CONFIG,
  GENERATION_META,
  GOODS_BY_ID,
  MARKET_CARDS,
  MARKET_CARDS_BY_ID,
  RANDOM_EVENTS_META,
  TRAIT1_BY_ID,
  TRAIT2_BY_ID,
  ZoneId,
  isValidRoomCode,
  roundTo50,
  sanitizeRoomCode,
} from "../../shared/src";

const NAME_STORAGE_KEY = "whisper_souq_player_name";
const LANG_STORAGE_KEY = "whisper_souq_lang";
const QUALITY_STORAGE_KEY = "whisper_souq_quality";

class WhisperSouqApp {
  private root: HTMLElement;
  private network: NetworkClient;
  private lang: Lang;
  private playerName: string;
  private joinCodeInput: string;
  private snapshot: SyncedRoomSnapshot | null = null;
  private errorMessage: string | null = null;
  private isConnecting = false;
  private copiedFeedback: "code" | "link" | null = null;

  private engine: SouqEngine | null = null;
  private gameViewportMounted = false;
  private lastZone: ZoneId = "plaza";
  private quality: QualityMode;
  private lastStatsText = "";
  private phaseTickTimer: ReturnType<typeof setInterval> | null = null;
  private phaseLocalDeadline = 0;
  private lastPhaseDeadlineSeq = -1;
  private settingsOpen = false;

  private draftOptions: DraftGood[] = [];
  private selectedDraftId = "";
  private sellingSecret: SellingLotSecret | null = null;
  private cardReveals = new Map<string, Partial<SellingLotSecret>>();
  private auctionToast = "";
  private lastLotResult: LotResult | null = null;
  private lotResultTimer: ReturnType<typeof setTimeout> | null = null;
  private inspectionDeals: InspectionDealInfo[] = [];
  private marketState: MyMarketState = {
    inventory: [],
    cards: [],
    boughtThisRound: 0,
    genBonus: {
      perGen: {
        royal: { count: 0, bonus: 0, blocked: false },
        perfumer: { count: 0, bonus: 0, blocked: false },
        traveler: { count: 0, bonus: 0, blocked: false },
        treasure: { count: 0, bonus: 0, blocked: false },
      },
      totalBonus: 0,
    },
  };
  private spyReport: SpyReportInfo | null = null;
  private selectedSpyTargetId = "";
  private discountArmedLotId = "";
  private quickGavelUsedLotId = "";
  private standings: StandingsRow[] = [];
  private eventState: EventStateInfo | null = null;
  private selectedBetTargetId = "";
  private scaleRafId: number | null = null;
  private scaleLocalStartPerfMs = 0;
  private sound = new SoundManager();
  private lastAuctionBidSound = 0;
  private lastAuctionExtSound = 0;
  private lastUrgentSec = -1;
  private lastScaleTickBucket = -1;
  private lastReversePriceSound = -1;
  private lastVaultPhaseSound = "";
  private gameOverSoundPlayed = false;
  private showHelpModal = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.network = new NetworkClient();

    const savedLang = localStorage.getItem(LANG_STORAGE_KEY);
    this.lang = savedLang === "en" ? "en" : "ar";

    const savedQuality = localStorage.getItem(QUALITY_STORAGE_KEY);
    this.quality = savedQuality === "low" || savedQuality === "high" ? savedQuality : "balanced";

    this.playerName = localStorage.getItem(NAME_STORAGE_KEY) || "";
    const params = new URLSearchParams(window.location.search);
    this.joinCodeInput = sanitizeRoomCode(params.get("room") || "");

    this.network.onStateChange((snap) => {
      const prevLotId = this.snapshot?.lot?.goodId;
      const prevPhase = this.snapshot?.phase;
      this.snapshot = snap;
      this.isConnecting = false;
      this.errorMessage = null;

      if (snap.phaseDeadlineSeq !== this.lastPhaseDeadlineSeq) {
        this.lastPhaseDeadlineSeq = snap.phaseDeadlineSeq;
        this.phaseLocalDeadline =
          snap.phaseRemainingMs > 0 ? performance.now() + snap.phaseRemainingMs : 0;
      }

      if (snap.phase !== prevPhase) {
        if (snap.phase === "draft") {
          this.selectedDraftId = "";
          this.cardReveals.clear();
          this.sellingSecret = null;
          this.auctionToast = "";
        }
        if (snap.phase !== "auction") {
          this.sellingSecret = null;
          this.auctionToast = "";
        }
        if (snap.phase !== "market_break") {
          this.spyReport = null;
        }
        if (snap.phase !== "inspection") {
          this.inspectionDeals = [];
        }
        if (snap.phase !== "event") {
          this.stopScaleTicker();
          this.scaleLocalStartPerfMs = 0;
          this.eventState = null;
          this.selectedBetTargetId = "";
        }
      }
      if (snap.lot?.goodId && snap.lot.goodId !== prevLotId) {
        this.sellingSecret = null;
        this.auctionToast = "";
        this.discountArmedLotId = "";
        this.quickGavelUsedLotId = "";
        this.lastAuctionBidSound = snap.lot.highBid;
        this.lastAuctionExtSound = snap.lot.extensionsUsed;
        this.lastUrgentSec = -1;
      } else if (snap.phase === "auction" && snap.lot) {
        if (snap.lot.highBid > this.lastAuctionBidSound) {
          this.sound.playBid(snap.lot.highBid);
        }
        this.lastAuctionBidSound = snap.lot.highBid;
        if (snap.lot.extensionsUsed > this.lastAuctionExtSound) {
          this.sound.playUrgentTick();
          this.lastAuctionExtSound = snap.lot.extensionsUsed;
        }
      }
      if (snap.phase === "game_over" && !this.gameOverSoundPlayed) {
        this.gameOverSoundPlayed = true;
        this.sound.playGameOver();
      } else if (snap.phase !== "game_over") {
        this.gameOverSoundPlayed = false;
      }

      document.body.classList.toggle("phase-auction", snap.phase === "auction");
      this.syncRoomQueryParam(snap.roomCode);
      this.render();
    });

    this.network.onPlayersSync((players, mySessionId) => {
      this.syncPlayersToEngine(players, mySessionId);
    });

    this.network.onDraftOptions((goods) => {
      this.draftOptions = goods;
      this.selectedDraftId = "";
      this.renderDraftPanel();
    });

    this.network.onSellingSecret((secret) => {
      this.sellingSecret = secret;
      this.renderAuctionDock();
    });

    this.network.onCardReveal((info: CardRevealInfo) => {
      if (info.goodId) {
        const prev = this.cardReveals.get(info.goodId) ?? {};
        this.cardReveals.set(info.goodId, { ...prev, ...info });
      }
      if (info.cardId === "auction_discount" && this.snapshot?.lot?.goodId) {
        this.discountArmedLotId = this.snapshot.lot.goodId;
      }
      if (info.messageAr || info.messageEn) {
        this.auctionToast = this.lang === "ar" ? info.messageAr || "" : info.messageEn || "";
      }
      this.renderAuctionDock();
    });

    this.network.onLotResult((r) => {
      this.lastLotResult = r;
      this.sound.playGavel();
      if (r.buyerId && r.price > 0) {
        this.engine?.triggerSaleCelebration(r.generation);
        const isProfit = r.profitLoss >= 0;
        setTimeout(() => this.sound.playReveal(isProfit), 260);
      }
      if (this.lotResultTimer !== null) clearTimeout(this.lotResultTimer);
      this.lotResultTimer = setTimeout(() => {
        this.lastLotResult = null;
        this.lotResultTimer = null;
        this.renderRevealBanner();
      }, 3700);
      this.renderRevealBanner();
    });

    this.network.onInspection((deals) => {
      this.inspectionDeals = deals;
      this.renderInspectionPanel();
    });

    this.network.onMarketState((state) => {
      this.marketState = state;
      this.renderMarketPanel();
      this.renderAuctionDock();
    });

    this.network.onSpyReport((r) => {
      this.spyReport = r;
      this.renderSpyModal();
    });

    this.network.onGameOver((rows) => {
      this.standings = rows;
      if (rows.length > 0) {
        const topWealth = rows[0].totalWealth;
        this.engine?.setExplicitLeaders(rows.filter((s) => s.totalWealth === topWealth).map((s) => s.sessionId));
      }
      this.renderGameOverPanel();
    });

    this.network.onEventState((ev) => {
      const prevStage = this.eventState?.stage;
      const prevVaultPhase = this.eventState?.vaultPhase;
      const prevReversePrice = this.eventState?.reversePrice;
      this.eventState = ev.active ? ev : null;
      if (!this.eventState) {
        this.stopScaleTicker();
        this.scaleLocalStartPerfMs = 0;
        this.selectedBetTargetId = "";
        this.lastScaleTickBucket = -1;
        this.lastReversePriceSound = -1;
        this.lastVaultPhaseSound = "";
      } else {
        if (
          this.eventState.eventId === "sensitive_scale" &&
          this.eventState.stage === "playing" &&
          (prevStage !== "playing" || this.scaleLocalStartPerfMs === 0)
        ) {
          this.scaleLocalStartPerfMs = performance.now() - (this.eventState.scaleElapsedMs ?? 0);
        } else if (this.eventState.eventId !== "sensitive_scale" || this.eventState.stage !== "playing") {
          this.scaleLocalStartPerfMs = 0;
        }
        if (this.eventState.stage === "betting" && prevStage !== "betting") {
          const snap = this.snapshot;
          const myId = snap?.mySessionId || "";
          const contestants = this.eventState.contestants ?? [];
          if (this.eventState.mode === "1v1" && contestants.includes(myId)) {
            this.selectedBetTargetId = myId;
          } else {
            this.selectedBetTargetId = contestants[0] || myId;
          }
          this.sound.playEventStart();
        }
        if (this.eventState.eventId === "liars_vault" && this.eventState.stage === "playing") {
          const vp = this.eventState.vaultPhase || "";
          if (vp === "reveal" && prevVaultPhase !== "reveal" && this.lastVaultPhaseSound !== `rev_${this.eventState.vaultRound}`) {
            this.lastVaultPhaseSound = `rev_${this.eventState.vaultRound}`;
            this.sound.playVaultBox(Boolean(this.eventState.vaultLastHit));
          }
        }
        if (this.eventState.eventId === "reverse_auction" && this.eventState.stage === "playing") {
          const rp = this.eventState.reversePrice ?? -1;
          if (prevReversePrice !== undefined && rp < prevReversePrice && rp !== this.lastReversePriceSound) {
            this.lastReversePriceSound = rp;
            this.sound.playReverseDrop();
          }
        }
        if (this.eventState.stage === "result" && prevStage !== "result") {
          const myId = this.snapshot?.mySessionId || "";
          if (this.eventState.eventId === "reverse_auction" && this.eventState.winnerId) {
            this.sound.playReverseSnatch();
          } else {
            const won = Boolean(this.eventState.winnerId && this.eventState.winnerId === myId);
            this.sound.playEventResult(won);
          }
        }
      }
      this.renderEventPanel();
    });

    this.network.onPhaseTimerSync((remainingMs) => {
      this.phaseLocalDeadline = remainingMs > 0 ? performance.now() + remainingMs : 0;
      this.updatePhaseTimer();
    });

    this.network.onServerError((msgAr, msgEn) => {
      this.errorMessage = this.lang === "ar" ? msgAr : msgEn;
      this.render();
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (this.showHelpModal) {
          this.setHelpModalOpen(false);
        }
        if (this.settingsOpen) {
          this.setSettingsOpen(false);
        }
      }
    });

    window.addEventListener("click", (e) => {
      if (!this.settingsOpen) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("#hudSettingsPanel") || target.closest("#hudSettingsBtn")) return;
      this.setSettingsOpen(false);
    });

    this.applyDocumentDirection();
    this.render();
  }

  private formatMerchantName(rawName: string, isBot = false): string {
    const trimmed = rawName.trim();
    if (!trimmed) return "?";
    if (isBot && trimmed === "تاجر تجريبي") {
      return this.t.botDefaultName;
    }
    const defMatch = /^تاجر #(\d+)$/.exec(trimmed);
    if (defMatch) {
      return `${this.t.merchantDefaultPrefix} #${defMatch[1]}`;
    }
    return trimmed;
  }

  private syncPlayersToEngine(players: SyncedRoomSnapshot["players"], mySessionId: string): void {
    if (!this.engine) return;
    const localized =
      this.lang === "ar"
        ? players
        : players.map((p) => ({
            ...p,
            name: this.formatMerchantName(p.name, p.isBot),
          }));
    this.engine.syncRemotePlayers(localized, mySessionId);
  }

  private renderHelpModalHtml(): string {
    const t = this.t;
    return `
      <div id="helpModalBackdrop" class="help-modal-backdrop" ${this.showHelpModal ? "" : "hidden"}>
        <div class="help-modal-card" role="dialog" aria-modal="true" aria-labelledby="helpModalTitle">
          <div class="help-modal-head">
            <div id="helpModalTitle" class="help-modal-title">📖 ${t.howToPlayTitle}</div>
            <button id="helpCloseXBtn" class="help-close-x" type="button" aria-label="${t.closeBtn}">✕</button>
          </div>
          <p class="help-modal-intro">${t.howToPlayIntro}</p>
          <div class="help-rules-grid">
            <div class="help-rule-box">
              <strong>${t.helpRuleRoundsTitle}</strong>
              <p>${t.helpRuleRoundsBody}</p>
            </div>
            <div class="help-rule-box">
              <strong>${t.helpRuleTraitsTitle}</strong>
              <p>${t.helpRuleTraitsBody}</p>
            </div>
            <div class="help-rule-box">
              <strong>${t.helpRuleGenTitle}</strong>
              <p>${t.helpRuleGenBody}</p>
            </div>
            <div class="help-rule-box">
              <strong>${t.helpRuleCardsTitle}</strong>
              <p>${t.helpRuleCardsBody}</p>
            </div>
            <div class="help-rule-box">
              <strong>${t.helpRuleEventsTitle}</strong>
              <p>${t.helpRuleEventsBody}</p>
            </div>
            <div class="help-rule-box">
              <strong>${t.helpRuleInspectorTitle}</strong>
              <p>${t.helpRuleInspectorBody}</p>
            </div>
          </div>
          <button id="helpCloseBtn" class="btn btn-primary btn-small" type="button" style="width:100%">${t.closeBtn}</button>
        </div>
      </div>
    `;
  }

  private setHelpModalOpen(open: boolean): void {
    this.showHelpModal = open;
    if (this.gameViewportMounted) {
      this.renderInGameHelpModal();
    } else {
      this.render();
    }
  }

  private renderInGameHelpModal(): void {
    const host = document.getElementById("inGameHelpHost");
    if (!host) return;
    host.innerHTML = this.renderHelpModalHtml();
    this.bindHelpModalEvents();
  }

  private bindHelpModalEvents(): void {
    document.getElementById("helpOpenBtn")?.addEventListener("click", () => {
      this.sound.playClick();
      this.setHelpModalOpen(true);
    });
    document.getElementById("helpCloseXBtn")?.addEventListener("click", () => this.setHelpModalOpen(false));
    document.getElementById("helpCloseBtn")?.addEventListener("click", () => this.setHelpModalOpen(false));
    document.getElementById("helpModalBackdrop")?.addEventListener("click", (e) => {
      if (e.target === e.currentTarget) {
        this.setHelpModalOpen(false);
      }
    });
  }

  private get t() {
    return TRANSLATIONS[this.lang];
  }

  private getQualityLabel(mode: QualityMode): string {
    if (mode === "low") return this.t.qualityLow;
    if (mode === "high") return this.t.qualityHigh;
    return this.t.qualityBalanced;
  }

  private cycleQuality(): void {
    const order: QualityMode[] = ["balanced", "low", "high"];
    const next = order[(order.indexOf(this.quality) + 1) % order.length];
    this.quality = next;
    localStorage.setItem(QUALITY_STORAGE_KEY, next);
    this.engine?.setQuality(next);
    const btn = document.getElementById("hudQualityBtn");
    if (btn) btn.textContent = `⚙️ ${this.t.qualityLabel}: ${this.getQualityLabel(this.quality)}`;
  }

  private getSoundButtonLabel(): string {
    return this.sound.isMuted() ? `🔇 ${this.t.soundOffLabel}` : `🔊 ${this.t.soundOnLabel}`;
  }

  private toggleSound(): void {
    this.sound.toggleMute();
    const label = this.getSoundButtonLabel();
    const topBtn = document.getElementById("soundToggleBtn");
    if (topBtn) topBtn.textContent = label;
    const hudBtn = document.getElementById("hudSoundBtn");
    if (hudBtn) hudBtn.textContent = label;
  }

  private getBotButtonLabel(snap: SyncedRoomSnapshot): string {
    const hasBot = snap.players.some((p) => p.isBot);
    return hasBot ? `🤖 − ${this.t.removeBotBtn}` : `🤖 + ${this.t.addBotBtn}`;
  }

  private getZoneLabel(zone: ZoneId): string {
    switch (zone) {
      case "stage": return this.t.zoneStage;
      case "alcove_1": return this.t.zoneAlcove1;
      case "alcove_2": return this.t.zoneAlcove2;
      case "alcove_3": return this.t.zoneAlcove3;
      case "alcove_4": return this.t.zoneAlcove4;
      default: return this.t.zonePlaza;
    }
  }

  private setSettingsOpen(open: boolean): void {
    this.settingsOpen = open;
    const panel = document.getElementById("hudSettingsPanel");
    if (panel) panel.hidden = !open;
    const btn = document.getElementById("hudSettingsBtn");
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  private getTimingLabel(timing: string): string {
    if (timing === "auction") return this.lang === "ar" ? "للمزاد" : "Auction";
    if (timing === "market") return this.lang === "ar" ? "للسوق" : "Market";
    return this.lang === "ar" ? "مرنة" : "Any";
  }

  private getGenColor(gen: string): string {
    return GENERATION_META[gen as keyof typeof GENERATION_META]?.color || "#E9C46A";
  }

  private itemIcon(catalogId: string): string {
    return GOODS_BY_ID[catalogId]?.icon || "📦";
  }

  private itemShortName(catalogId: string): string {
    const item = GOODS_BY_ID[catalogId];
    if (!item) return catalogId;
    return this.lang === "ar" ? item.nameAr : item.nameEn;
  }

  private itemName(catalogId: string): string {
    const item = GOODS_BY_ID[catalogId];
    if (!item) return catalogId;
    return `${item.icon} ${this.lang === "ar" ? item.nameAr : item.nameEn}`;
  }

  private genLabel(gen: string): string {
    const meta = GENERATION_META[gen as keyof typeof GENERATION_META];
    if (!meta) return gen;
    return `${meta.icon} ${this.lang === "ar" ? meta.nameAr : meta.nameEn}`;
  }

  private condLabel(cond: string): string {
    const meta = CONDITION_META[cond as keyof typeof CONDITION_META];
    if (!meta) return cond;
    return `${meta.icon} ${this.lang === "ar" ? meta.nameAr : meta.nameEn}`;
  }

  private trait1Text(id: string): string {
    const d = TRAIT1_BY_ID[id as keyof typeof TRAIT1_BY_ID];
    if (!d) return id;
    return `${this.lang === "ar" ? d.nameAr : d.nameEn} (${this.lang === "ar" ? d.descAr : d.descEn})`;
  }

  private trait2Text(id: string): string {
    const d = TRAIT2_BY_ID[id as keyof typeof TRAIT2_BY_ID];
    if (!d) return id;
    return `${this.lang === "ar" ? d.nameAr : d.nameEn} (${this.lang === "ar" ? d.descAr : d.descEn})`;
  }

  private applyDocumentDirection(): void {
    document.documentElement.lang = this.lang;
    document.documentElement.dir = this.lang === "ar" ? "rtl" : "ltr";
  }

  private syncRoomQueryParam(code: string | null): void {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set("room", code);
    else url.searchParams.delete("room");
    window.history.replaceState({}, "", url.toString());
  }

  private toggleLanguage(): void {
    this.lang = this.lang === "ar" ? "en" : "ar";
    localStorage.setItem(LANG_STORAGE_KEY, this.lang);
    this.applyDocumentDirection();
    if (this.gameViewportMounted && this.snapshot) {
      this.syncPlayersToEngine(this.snapshot.players, this.snapshot.mySessionId);
      this.updateGameHudText();
    } else {
      this.render();
    }
  }

  private savePlayerName(value: string): void {
    this.playerName = value;
    localStorage.setItem(NAME_STORAGE_KEY, value);
  }

  private async handleCreateRoom(): Promise<void> {
    if (this.isConnecting) return;
    this.isConnecting = true;
    this.errorMessage = null;
    this.render();
    try {
      await this.network.createRoom(this.playerName);
    } catch {
      this.isConnecting = false;
      this.errorMessage = this.t.errServerOffline;
      this.render();
    }
  }

  private async handleJoinRoom(): Promise<void> {
    if (this.isConnecting) return;
    const cleanCode = sanitizeRoomCode(this.joinCodeInput);
    if (!isValidRoomCode(cleanCode)) {
      this.errorMessage = this.t.errEmptyCode;
      this.render();
      return;
    }
    this.isConnecting = true;
    this.errorMessage = null;
    this.render();
    try {
      await this.network.joinRoom(cleanCode, this.playerName);
    } catch {
      this.isConnecting = false;
      this.errorMessage = this.t.errRoomNotFound;
      this.render();
    }
  }

  private async handleLeaveRoom(): Promise<void> {
    this.destroyEngine();
    await this.network.leaveRoom();
    this.snapshot = null;
    this.errorMessage = null;
    this.syncRoomQueryParam(null);
    this.render();
  }

  private destroyEngine(): void {
    if (this.phaseTickTimer !== null) {
      clearInterval(this.phaseTickTimer);
      this.phaseTickTimer = null;
    }
    this.phaseLocalDeadline = 0;
    this.lastPhaseDeadlineSeq = -1;
    this.settingsOpen = false;
    this.lastLotResult = null;
    if (this.lotResultTimer !== null) {
      clearTimeout(this.lotResultTimer);
      this.lotResultTimer = null;
    }
    this.draftOptions = [];
    this.selectedDraftId = "";
    this.sellingSecret = null;
    this.cardReveals.clear();
    this.auctionToast = "";
    this.inspectionDeals = [];
    this.spyReport = null;
    this.standings = [];
    this.eventState = null;
    this.selectedBetTargetId = "";
    this.scaleLocalStartPerfMs = 0;
    this.stopScaleTicker();
    if (this.engine) {
      this.engine.dispose();
      this.engine = null;
    }
    this.gameViewportMounted = false;
    document.body.classList.remove("in-game", "phase-auction");
  }

  private async copyToClipboard(text: string, kind: "code" | "link"): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const temp = document.createElement("textarea");
      temp.value = text;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      document.body.removeChild(temp);
    }
    this.copiedFeedback = kind;
    this.render();
    setTimeout(() => {
      this.copiedFeedback = null;
      this.render();
    }, 1800);
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  private render(): void {
    if (this.snapshot && this.snapshot.phase !== "lobby") {
      if (!this.gameViewportMounted) {
        this.mountGameViewport(this.snapshot);
      } else {
        this.updateGameHudText();
      }
      return;
    }

    if (this.gameViewportMounted) {
      this.destroyEngine();
    }

    const topBarHtml = `
      <div class="top-bar">
        <span class="oasis-badge">🏮 ${this.t.milestoneTag}</span>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <button id="helpOpenBtn" class="lang-btn" type="button">❓ ${this.t.howToPlayBtn}</button>
          <button id="soundToggleBtn" class="lang-btn" type="button">${this.getSoundButtonLabel()}</button>
          <button id="langToggleBtn" class="lang-btn" type="button">${this.t.langToggle}</button>
        </div>
      </div>
    `;

    if (!this.snapshot) {
      this.root.innerHTML = `
        ${topBarHtml}
        <main class="parchment-card">
          <div class="header-block">
            <div class="lantern-icon">🏮</div>
            <h1 class="game-title">${this.t.title}</h1>
            <p class="game-subtitle">${this.t.subtitle}</p>
          </div>

          ${this.errorMessage ? `<div class="error-banner">${this.escapeHtml(this.errorMessage)}</div>` : ""}

          <div class="form-group">
            <label class="form-label" for="playerNameInput">${this.t.yourNameLabel}</label>
            <input id="playerNameInput" class="text-input" type="text" maxlength="20"
              placeholder="${this.t.yourNamePlaceholder}" value="${this.escapeHtml(this.playerName)}" />
          </div>

          <button id="createRoomBtn" class="btn btn-primary" type="button" ${this.isConnecting ? "disabled" : ""}>
            ${this.isConnecting ? this.t.connecting : `✨ ${this.t.createRoomBtn}`}
          </button>

          <div class="divider"><span>${this.t.orDivider}</span></div>

          <div class="form-group">
            <label class="form-label" for="roomCodeInput">${this.t.roomCodeLabel}</label>
            <div class="join-row">
              <input id="roomCodeInput" class="text-input code-input" type="text"
                maxlength="${GAME_CONFIG.roomCodeLength}" placeholder="${this.t.roomCodePlaceholder}"
                value="${this.escapeHtml(this.joinCodeInput)}" />
              <button id="joinRoomBtn" class="btn btn-teal" type="button" ${this.isConnecting ? "disabled" : ""}>
                🚪 ${this.t.joinRoomBtn}
              </button>
            </div>
          </div>
        </main>
        ${this.renderHelpModalHtml()}
      `;
      this.bindHomeEvents();
      this.bindHelpModalEvents();
      return;
    }

    const snap = this.snapshot;
    const me = snap.players.find((p) => p.sessionId === snap.mySessionId);
    const isHost = Boolean(me?.isHost);
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${snap.roomCode}`;

    const slotsHtml: string[] = [];
    for (let i = 0; i < GAME_CONFIG.maxPlayers; i++) {
      const player = snap.players.find((p) => p.seatIndex === i);
      if (player) {
        const isMe = player.sessionId === snap.mySessionId;
        slotsHtml.push(`
          <div class="merchant-slot">
            <div class="merchant-info">
              <span class="avatar-dot" style="background:${player.color}">${i + 1}</span>
              <strong>${this.escapeHtml(this.formatMerchantName(player.name, player.isBot))}</strong>
            </div>
            <div class="badges">
              ${isMe ? `<span class="tag tag-you">${this.t.youBadge}</span>` : ""}
              ${player.isHost ? `<span class="tag tag-host">👑 ${this.t.hostBadge}</span>` : ""}
              ${
                !player.connected
                  ? `<span class="tag tag-offline">${this.t.disconnectedBadge}</span>`
                  : player.isReady
                    ? `<span class="tag tag-ready">✓ ${this.t.readyBadge}</span>`
                    : `<span class="tag tag-waiting">${this.t.notReadyBadge}</span>`
              }
            </div>
          </div>
        `);
      } else {
        slotsHtml.push(`<div class="merchant-slot empty"><span>${i + 1}. ${this.t.emptySeat}</span></div>`);
      }
    }

    this.root.innerHTML = `
      ${topBarHtml}
      <main class="parchment-card">
        <div class="room-code-box">
          <div>
            <div class="room-code-label">${this.t.roomCodeTitle}</div>
            <div class="room-code-value">${snap.roomCode}</div>
          </div>
          <div class="copy-actions">
            <button id="copyCodeBtn" class="btn btn-primary btn-small" type="button">
              ${this.copiedFeedback === "code" ? `✓ ${this.t.copied}` : `📋 ${this.t.copyCode}`}
            </button>
            <button id="copyLinkBtn" class="btn btn-teal btn-small" type="button">
              ${this.copiedFeedback === "link" ? `✓ ${this.t.copied}` : `🔗 ${this.t.copyLink}`}
            </button>
          </div>
        </div>

        ${this.errorMessage ? `<div class="error-banner">${this.escapeHtml(this.errorMessage)}</div>` : ""}

        <div class="merchants-header">
          <span>${this.t.merchantsTitle}</span>
          <span>${snap.players.length} / ${GAME_CONFIG.maxPlayers}</span>
        </div>

        <div class="merchant-list">${slotsHtml.join("")}</div>

        <label class="lobby-toggle${isHost ? "" : " disabled"}${snap.enableInspectionAndFines ? " is-on" : " is-off"}">
          <span>⚖️ ${this.t.inspectionToggleLabel}</span>
          <span class="toggle-status-wrap">
            <input id="inspectionToggleInput" type="checkbox" ${snap.enableInspectionAndFines ? "checked" : ""} ${isHost ? "" : "disabled"} />
            <span class="toggle-state-pill ${snap.enableInspectionAndFines ? "on" : "off"}">
              ${snap.enableInspectionAndFines ? this.t.inspectionOn : this.t.inspectionOff}
            </span>
          </span>
        </label>

        <div class="lobby-actions">
          <button id="toggleReadyBtn" class="btn btn-teal" type="button">
            ${me?.isReady ? `✓ ${this.t.readyBadge}` : this.t.toggleReadyBtn}
          </button>
          ${
            isHost
              ? `
                <button id="startGameBtn" class="btn btn-primary" type="button" ${snap.players.length < GAME_CONFIG.minPlayers ? "disabled" : ""}>
                  🚀 ${this.t.startGameBtn} (${snap.players.length}/${GAME_CONFIG.minPlayers})
                </button>
                ${
                  snap.players.length < GAME_CONFIG.minPlayers
                    ? `<button id="devStartBtn" class="btn btn-secondary" type="button">🧪 ${this.t.devStartBtn}</button>`
                    : ""
                }
              `
              : `<p class="hint-text">${this.t.waitingForHost}</p>`
          }
          <p class="hint-text">${this.t.minPlayersHint}</p>
          <button id="leaveRoomBtn" class="btn btn-danger" type="button">${this.t.leaveRoomBtn}</button>
        </div>
      </main>
      ${this.renderHelpModalHtml()}
    `;

    this.bindLobbyEvents(snap.roomCode, inviteUrl);
    this.bindHelpModalEvents();
  }

  private mountGameViewport(snap: SyncedRoomSnapshot): void {
    document.body.classList.add("in-game");
    this.gameViewportMounted = true;
    const me = snap.players.find((p) => p.sessionId === snap.mySessionId);
    const isHost = Boolean(me?.isHost);
    const seatIndex = me?.seatIndex ?? 0;
    const myColor = me?.color ?? GAME_CONFIG.merchantColors[0];
    const myName = this.formatMerchantName(me?.name ?? this.playerName, me?.isBot);

    const settingsLabel = this.lang === "ar" ? "الإعدادات" : "Settings";
    const infoTitle = this.lang === "ar" ? "معلومات المجلس" : "Room Info";

    this.root.innerHTML = `
      <div class="game-viewport">
        <div id="souqCanvasHost" class="souq-canvas-host"></div>
        <div class="hud-overlay">
          <header id="phaseBar" class="hud-topbar">
            <div class="hud-topbar-start">
              <span class="hud-top-item hud-identity">
                <span class="hud-dot" style="background:${myColor}"></span>
                <strong id="hudMyName">${this.escapeHtml(myName)}</strong>
              </span>
              <span id="hudCoins" class="hud-top-item hud-coins">🪙 ${me?.coins ?? GAME_CONFIG.startingCoins}</span>
              <span class="hud-top-item hud-code">${snap.roomCode}</span>
            </div>

            <div class="hud-topbar-center">
              <span id="phaseRound" class="phase-round"></span>
              <span class="topbar-sep">•</span>
              <span id="phaseName" class="phase-name"></span>
              <span id="phaseTimer" class="phase-timer">--</span>
              <button id="hudSkipBtn" class="hud-btn phase-skip" type="button" hidden></button>
            </div>

            <div class="hud-topbar-end">
              <button id="hudSettingsBtn" class="hud-btn hud-settings-btn" type="button" aria-expanded="false" aria-controls="hudSettingsPanel">
                ⚙️ <span class="settings-btn-text">${settingsLabel}</span>
              </button>
              <div id="hudSettingsPanel" class="hud-settings-panel" hidden>
                <div class="settings-actions">
                  <button id="hudSoundBtn" class="hud-btn settings-item" type="button">${this.getSoundButtonLabel()}</button>
                  <button id="hudQualityBtn" class="hud-btn settings-item" type="button">⚙️ ${this.t.qualityLabel}: ${this.getQualityLabel(this.quality)}</button>
                  <button id="hudLangBtn" class="hud-btn settings-item" type="button">${this.t.langToggle}</button>
                  <button id="hudHelpBtn" class="hud-btn hud-help-btn settings-item" type="button" title="${this.t.howToPlayBtn}" aria-label="${this.t.howToPlayBtn}">❓ ${this.t.howToPlayBtn}</button>
                  <button id="hudBotBtn" class="hud-btn settings-item" type="button" ${isHost ? "" : "hidden"}>${this.getBotButtonLabel(snap)}</button>
                  <button id="hudBackToLobbyBtn" class="hud-btn settings-item" type="button" ${isHost ? "" : "hidden"}>↩️ ${this.t.backToLobbyBtn}</button>
                  <button id="hudLeaveBtn" class="hud-btn danger settings-item" type="button">${this.t.leaveRoomBtn}</button>
                </div>
                <div class="settings-divider"></div>
                <div class="settings-info-title">${infoTitle}</div>
                <div class="settings-info-grid">
                  <span id="hudStats" class="hud-pill hud-stats">60 FPS | 0.0, 0.0</span>
                  <span id="hudZone" class="hud-pill zone-pill">📍 ${this.getZoneLabel("plaza")}</span>
                  <span id="hudCount" class="hud-pill">${snap.players.length} ${this.t.merchantsOnline}</span>
                  <span class="hud-pill">🏮 <span id="hudMilestone">${this.t.milestoneTag}</span></span>
                </div>
              </div>
            </div>
          </header>

          <div id="draftPanel" class="draft-panel" hidden></div>
          <div id="auctionDock" class="auction-dock" hidden></div>
          <div id="revealBanner" class="reveal-banner" hidden></div>
          <div id="inspectionPanel" class="inspection-panel" hidden></div>
          <div id="marketPanel" class="market-panel" hidden></div>
          <div id="spyModal" class="spy-modal" hidden></div>
          <div id="eventPanel" class="event-panel" hidden></div>
          <div id="gameOverPanel" class="gameover-panel" hidden></div>
          <div id="inGameHelpHost"></div>

          <div class="hud-bottom">
            <div id="hudControls" class="controls-bar">
              <span>🎮 ${this.t.controlsMove}</span>
              <span>⚡ ${this.t.controlsRun}</span>
              <span>🎥 ${this.t.controlsOrbit}</span>
              <span>🔍 ${this.t.controlsZoom}</span>
            </div>
            <div id="hudNotice" class="m1-notice">${this.t.m1Notice}</div>
          </div>
        </div>
      </div>
    `;

    document.getElementById("hudSettingsBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.sound.playClick();
      this.setSettingsOpen(!this.settingsOpen);
    });
    document.getElementById("hudHelpBtn")?.addEventListener("click", () => {
      this.sound.playClick();
      this.setSettingsOpen(false);
      this.setHelpModalOpen(!this.showHelpModal);
    });
    document.getElementById("hudSoundBtn")?.addEventListener("click", () => this.toggleSound());
    document.getElementById("hudQualityBtn")?.addEventListener("click", () => this.cycleQuality());
    document.getElementById("hudLangBtn")?.addEventListener("click", () => this.toggleLanguage());
    document.getElementById("hudBotBtn")?.addEventListener("click", () => this.network.toggleDummyBot());
    document.getElementById("hudBackToLobbyBtn")?.addEventListener("click", () => this.network.returnToLobby());
    document.getElementById("hudLeaveBtn")?.addEventListener("click", () => void this.handleLeaveRoom());
    document.getElementById("hudSkipBtn")?.addEventListener("click", () => {
      this.sound.playClick();
      this.network.skipPhase();
    });

    document.getElementById("draftPanel")?.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-pick-draft]");
      if (!btn) return;
      const id = btn.dataset.pickDraft || "";
      this.selectedDraftId = id;
      this.network.selectDraft(id);
      this.renderDraftPanel();
    });

    document.getElementById("auctionDock")?.addEventListener("click", (e) => {
      const bidBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-bid]");
      if (bidBtn && !bidBtn.disabled) {
        this.network.placeBid(Number(bidBtn.dataset.bid));
        return;
      }
      const cardBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-use-card]");
      if (cardBtn && !cardBtn.disabled) {
        const cardId = cardBtn.dataset.useCard as MyMarketState["cards"][number];
        if (cardId === "quick_gavel" && this.snapshot?.lot?.goodId) {
          this.quickGavelUsedLotId = this.snapshot.lot.goodId;
        }
        this.sound.playCard();
        this.network.useCard(cardId);
      }
    });

    document.getElementById("inspectionPanel")?.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-report-deal]");
      if (btn && !btn.disabled) this.network.reportDeal(btn.dataset.reportDeal || "");
    });

    document.getElementById("marketPanel")?.addEventListener("click", (e) => {
      const sellBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-sell-item]");
      if (sellBtn && !sellBtn.disabled) {
        this.sound.playCoinSale();
        this.network.sellItem(sellBtn.dataset.sellItem || "");
        return;
      }
      const buyBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-buy-card]");
      if (buyBtn && !buyBtn.disabled) {
        this.sound.playCard();
        this.network.buyCard(buyBtn.dataset.buyCard as MyMarketState["cards"][number]);
        return;
      }
      const useBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-market-use-card]");
      if (useBtn && !useBtn.disabled) {
        const cardId = useBtn.dataset.marketUseCard as MyMarketState["cards"][number];
        const targetGoodId = useBtn.dataset.targetGood || undefined;
        let targetPlayerId: string | undefined;
        if (cardId === "warehouse_spy") {
          const selectEl = document.getElementById("spyTargetSelect") as HTMLSelectElement | null;
          targetPlayerId = selectEl?.value || this.selectedSpyTargetId || undefined;
        }
        this.sound.playCard();
        this.network.useCard(cardId, targetGoodId, targetPlayerId);
        return;
      }
      if ((e.target as HTMLElement).closest("#marketReadyBtn")) {
        this.sound.playClick();
        this.network.toggleMarketReady();
      }
    });

    document.getElementById("marketPanel")?.addEventListener("change", (e) => {
      const target = e.target as HTMLSelectElement;
      if (target && target.id === "spyTargetSelect") {
        this.selectedSpyTargetId = target.value;
      }
    });

    document.getElementById("spyModal")?.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("#closeSpyModalBtn")) {
        this.spyReport = null;
        this.renderSpyModal();
      }
    });

    document.getElementById("eventPanel")?.addEventListener("click", (e) => {
      const targetBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-bet-target]");
      if (targetBtn && !targetBtn.disabled) {
        this.selectedBetTargetId = targetBtn.dataset.betTarget || "";
        this.renderEventPanel();
        return;
      }
      const betBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-bet-amount]");
      if (betBtn && !betBtn.disabled) {
        const amt = Number(betBtn.dataset.betAmount);
        if (this.selectedBetTargetId && Number.isFinite(amt)) {
          this.sound.playBet();
          this.network.sendEventBet(this.selectedBetTargetId, amt);
        }
        return;
      }
      const lockBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-scale-lock]");
      if (lockBtn && !lockBtn.disabled) {
        this.sound.playClick();
        this.network.sendEventAction("scale_lock");
        return;
      }
      const vaultBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-vault-box]");
      if (vaultBtn && !vaultBtn.disabled) {
        const mode = vaultBtn.dataset.vaultMode || "";
        const box = Number(vaultBtn.dataset.vaultBox);
        this.sound.playVaultBox();
        this.network.sendEventAction(mode, box);
        return;
      }
      const revBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-reverse-buy]");
      if (revBtn && !revBtn.disabled) {
        this.network.sendEventAction("reverse_buy");
      }
    });

    this.updateGameHudText();
    this.phaseTickTimer = setInterval(() => this.updatePhaseTimer(), 250);

    const host = document.getElementById("souqCanvasHost");
    if (host) {
      this.engine = new SouqEngine({
        container: host,
        seatIndex,
        playerColor: myColor,
        initialQuality: this.quality,
        onTelemetry: (data) => this.handleTelemetry(data),
        onLocalMove: (x, z, facingYaw, speed) => this.network.sendMove(x, z, facingYaw, speed),
      });
      this.syncPlayersToEngine(snap.players, snap.mySessionId);
      this.syncEngineAuctionMode(snap);
    }
  }

  private syncEngineAuctionMode(snap: SyncedRoomSnapshot): void {
    if (!this.engine) return;
    if (snap.phase === "auction" && snap.lot) {
      this.engine.setAuctionMode({
        active: true,
        sellerId: snap.lot.sellerId,
        generation: snap.lot.generation,
        mySessionId: snap.mySessionId,
        players: snap.players.map((p) => ({ sessionId: p.sessionId, seatIndex: p.seatIndex })),
      });
    } else {
      this.engine.setAuctionMode(null);
    }
  }

  private handleTelemetry(data: SouqTelemetry): void {
    const statsEl = document.getElementById("hudStats");
    if (statsEl) {
      const nextText = `${data.fps} FPS | ${data.x.toFixed(1)}, ${data.z.toFixed(1)}`;
      if (nextText !== this.lastStatsText) {
        this.lastStatsText = nextText;
        statsEl.textContent = nextText;
      }
      statsEl.classList.toggle("fps-low", data.fps < 35);
    }
    if (data.zone !== this.lastZone) {
      this.lastZone = data.zone;
      this.updateZoneBadge();
    }
  }

  private updateZoneBadge(): void {
    const zoneEl = document.getElementById("hudZone");
    if (!zoneEl) return;
    zoneEl.textContent = `📍 ${this.getZoneLabel(this.lastZone)}`;
  }

  private updateGameHudText(): void {
    const snap = this.snapshot;
    if (!snap) return;
    const me = snap.players.find((p) => p.sessionId === snap.mySessionId);

    const milestoneEl = document.getElementById("hudMilestone");
    if (milestoneEl) milestoneEl.textContent = this.t.milestoneTag;

    const myNameEl = document.getElementById("hudMyName");
    if (myNameEl) myNameEl.textContent = this.formatMerchantName(me?.name ?? this.playerName, me?.isBot);

    const helpBtn = document.getElementById("hudHelpBtn");
    if (helpBtn) {
      helpBtn.textContent = `❓ ${this.t.howToPlayBtn}`;
      helpBtn.setAttribute("title", this.t.howToPlayBtn);
      helpBtn.setAttribute("aria-label", this.t.howToPlayBtn);
    }

    const settingsBtnText = document.querySelector("#hudSettingsBtn .settings-btn-text");
    if (settingsBtnText) {
      settingsBtnText.textContent = this.lang === "ar" ? "الإعدادات" : "Settings";
    }
    const infoTitleEl = document.querySelector(".settings-info-title");
    if (infoTitleEl) {
      infoTitleEl.textContent = this.lang === "ar" ? "معلومات المجلس" : "Room Info";
    }

    const controlsEl = document.getElementById("hudControls");
    if (controlsEl) {
      controlsEl.innerHTML = `
        <span>🎮 ${this.t.controlsMove}</span>
        <span>⚡ ${this.t.controlsRun}</span>
        <span>🎥 ${this.t.controlsOrbit}</span>
        <span>🔍 ${this.t.controlsZoom}</span>
      `;
    }

    const noticeEl = document.getElementById("hudNotice");
    if (noticeEl) noticeEl.textContent = this.t.m1Notice;

    const coinsEl = document.getElementById("hudCoins");
    if (coinsEl) coinsEl.textContent = `🪙 ${me?.coins ?? 0} ${this.t.coinsUnit}`;

    const countEl = document.getElementById("hudCount");
    if (countEl) countEl.textContent = `${snap.players.length} ${this.t.merchantsOnline}`;

    const qBtn = document.getElementById("hudQualityBtn");
    if (qBtn) qBtn.textContent = `⚙️ ${this.t.qualityLabel}: ${this.getQualityLabel(this.quality)}`;

    const sBtn = document.getElementById("hudSoundBtn");
    if (sBtn) sBtn.textContent = this.getSoundButtonLabel();

    const langBtn = document.getElementById("hudLangBtn");
    if (langBtn) langBtn.textContent = this.t.langToggle;

    const isHost = Boolean(me?.isHost);
    const botBtn = document.getElementById("hudBotBtn");
    if (botBtn) {
      botBtn.textContent = this.getBotButtonLabel(snap);
      botBtn.hidden = !isHost;
    }

    const backBtn = document.getElementById("hudBackToLobbyBtn");
    if (backBtn) {
      backBtn.textContent = `↩️ ${this.t.backToLobbyBtn}`;
      backBtn.hidden = !isHost;
    }

    const leaveBtn = document.getElementById("hudLeaveBtn");
    if (leaveBtn) leaveBtn.textContent = this.t.leaveRoomBtn;

    this.updateZoneBadge();
    this.updatePhaseBar();
    this.syncEngineAuctionMode(snap);
    this.renderDraftPanel();
    this.renderAuctionDock();
    this.renderRevealBanner();
    this.renderInspectionPanel();
    this.renderMarketPanel();
    this.renderSpyModal();
    this.renderEventPanel();
    this.renderGameOverPanel();
    this.renderInGameHelpModal();
  }

  private updatePhaseBar(): void {
    const snap = this.snapshot;
    if (!snap) return;
    const me = snap.players.find((p) => p.sessionId === snap.mySessionId);
    const names = PHASE_NAMES[snap.phase];
    const roundEl = document.getElementById("phaseRound");
    if (roundEl) roundEl.textContent = `${this.t.roundLabel} ${snap.round}/${GAME_CONFIG.totalRounds}`;
    const nameEl = document.getElementById("phaseName");
    if (nameEl) nameEl.textContent = names ? (this.lang === "ar" ? names.ar : names.en) : snap.phase;
    const skipBtn = document.getElementById("hudSkipBtn") as HTMLButtonElement | null;
    if (skipBtn) {
      skipBtn.textContent = this.t.skipPhaseBtn;
      skipBtn.hidden = !(me?.isHost && snap.phase !== "game_over");
    }
    this.updatePhaseTimer();
  }

  private updatePhaseTimer(): void {
    const snap = this.snapshot;
    const el = document.getElementById("phaseTimer");
    if (!snap || !el) return;
    if (this.phaseLocalDeadline <= 0) {
      el.textContent = "--";
      el.classList.remove("urgent");
      return;
    }
    const sec = Math.max(0, Math.ceil((this.phaseLocalDeadline - performance.now()) / 1000));
    const text = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle("urgent", sec <= 5);
    if (snap.phase === "auction" && sec <= 3 && sec > 0 && sec !== this.lastUrgentSec) {
      this.lastUrgentSec = sec;
      this.sound.playUrgentTick();
    }
  }

  private renderDraftPanel(): void {
    const panel = document.getElementById("draftPanel");
    if (!panel) return;
    const snap = this.snapshot;
    if (!snap || snap.phase !== "draft") {
      panel.hidden = true;
      return;
    }
    const t = this.t;
    const cardsHtml = this.draftOptions
      .map((g) => {
        const isSel = g.id === this.selectedDraftId;
        const t2Group = TRAIT2_BY_ID[g.trait2]?.group ?? "neutral";
        const genColor = this.getGenColor(g.generation);
        return `
          <div class="draft-card cond-${g.condition}${isSel ? " selected" : ""}" style="--gen-color:${genColor}">
            <div class="draft-stage">
              <div class="draft-glow"></div>
              <div class="draft-pedestal">
                <span class="draft-hero-icon">${this.itemIcon(g.catalogId)}</span>
              </div>
            </div>
            <div class="draft-name">${this.escapeHtml(this.itemShortName(g.catalogId))}</div>
            <div class="draft-tags">
              <span class="draft-tag gen" style="--gen-color:${genColor}">${this.genLabel(g.generation)}</span>
              <span class="draft-tag cond">${this.condLabel(g.condition)}</span>
            </div>
            <div class="draft-real-price">
              <span class="draft-price-label">${t.realPriceLabel}</span>
              <span class="draft-price-value">🪙 ${g.realPrice}</span>
            </div>
            <div class="draft-traits-compact">
              <div class="draft-trait-line">🔹 ${this.trait1Text(g.trait1)}</div>
              <div class="draft-trait-line ${t2Group}">🔒 ${this.trait2Text(g.trait2)}</div>
            </div>
            <button type="button" class="btn btn-primary btn-small draft-pick-btn" data-pick-draft="${g.id}">
              ${isSel ? t.draftChosen : t.pickThisBtn}
            </button>
          </div>
        `;
      })
      .join("");

    panel.innerHTML = `
      <div class="cargo-title">🎁 ${t.draftTitle}</div>
      <p class="cargo-hint">${t.draftHint}</p>
      <div class="draft-grid">${cardsHtml}</div>
    `;
    panel.hidden = false;
  }

  private renderAuctionDock(): void {
    const panel = document.getElementById("auctionDock");
    if (!panel) return;
    const snap = this.snapshot;
    const lot = snap?.lot;
    if (!snap || snap.phase !== "auction" || !lot) {
      panel.hidden = true;
      return;
    }
    const t = this.t;
    const me = snap.players.find((p) => p.sessionId === snap.mySessionId);
    const coins = me?.coins ?? 0;
    const nameOf = (id: string) => {
      const p = snap.players.find((pl) => pl.sessionId === id);
      return this.escapeHtml(p ? this.formatMerchantName(p.name, p.isBot) : "?");
    };
    const isSeller = lot.sellerId === snap.mySessionId;
    const isLeading = lot.highBidderId === snap.mySessionId;

    const revealed = this.cardReveals.get(lot.goodId);
    const secret = isSeller ? this.sellingSecret : null;
    const shownRealPrice = secret?.realPrice ?? revealed?.realPrice;
    const shownCond = secret?.condition ?? revealed?.condition;
    const shownTrait2 = secret?.trait2 ?? revealed?.trait2;

    const openingBid = Math.max(GAME_CONFIG.auctionMinBidIncrement, roundTo50(lot.basePrice * 0.5));
    const isOpening = lot.highBid === 0;
    const bidPrimary = isOpening ? openingBid : roundTo50(lot.highBid + 50);
    const bidSecondary = isOpening ? roundTo50(openingBid + 100) : roundTo50(lot.highBid + 100);
    const bidPrimaryLabel = isOpening
      ? `${this.lang === "ar" ? "فتح المزاد" : "Open"} → ${bidPrimary}`
      : `+50 → ${bidPrimary}`;
    const bidSecondaryLabel = isOpening
      ? `${this.lang === "ar" ? "فتح" : "Open"} +100 → ${bidSecondary}`
      : `+100 → ${bidSecondary}`;
    const canBid = !isSeller && !isLeading;

    const auctionCards = this.marketState.cards.filter(
      (c) => MARKET_CARDS_BY_ID[c]?.timing === "auction"
    );
    const isCardAllowed = (c: MyMarketState["cards"][number]): boolean => {
      switch (c) {
        case "retreat_card":
          return isLeading;
        case "auction_discount":
          return !isSeller && this.discountArmedLotId !== lot.goodId;
        case "quick_gavel":
          return this.phaseLocalDeadline - performance.now() > 3000 && this.quickGavelUsedLotId !== lot.goodId;
        case "secret_revealer":
          return shownTrait2 === undefined;
        case "master_appraiser":
          return shownRealPrice === undefined || shownCond === undefined;
        default:
          return true;
      }
    };
    const genColor = this.getGenColor(lot.generation);
    const cardBtns = auctionCards
      .map((c) => {
        const def = MARKET_CARDS_BY_ID[c];
        const allowed = isCardAllowed(c);
        const timingCls = def?.timing === "auction" ? "timing-auction" : "timing-market";
        const name = this.lang === "ar" ? def?.nameAr ?? c : def?.nameEn ?? c;
        const desc = this.lang === "ar" ? def?.descAr ?? "" : def?.descEn ?? "";
        return `
          <button type="button" class="playing-card mini-play-card ${timingCls}" data-use-card="${c}" ${allowed ? "" : "disabled"} title="${this.escapeHtml(desc)}">
            <span class="pc-top">
              <span class="pc-price">🪙 ${def?.price ?? 0}</span>
            </span>
            <span class="pc-icon-frame"><span class="pc-icon">${def?.icon ?? "🃏"}</span></span>
            <span class="pc-name">${this.escapeHtml(name)}</span>
            <span class="pc-desc">${this.escapeHtml(desc)}</span>
          </button>
        `;
      })
      .join("");

    const secretBadgesHtml = [
      shownRealPrice !== undefined
        ? `<span class="auction-chip secret">${t.realPriceLabel}: <b>${shownRealPrice}</b></span>`
        : "",
      shownCond ? `<span class="auction-chip secret">${this.condLabel(shownCond)}</span>` : "",
      shownTrait2
        ? `<span class="auction-chip secret">🔒 ${this.trait2Text(shownTrait2)}</span>`
        : `<span class="auction-chip muted">🔒 ${t.trait2Label}: ${t.hiddenLabel}</span>`,
    ]
      .filter(Boolean)
      .join("");

    panel.innerHTML = `
      <div class="auction-toast-strip${this.auctionToast ? " active" : ""}">
        ${this.auctionToast ? `✨ ${this.escapeHtml(this.auctionToast)}` : ""}
      </div>
      <div class="auction-dock-grid">
        <section class="auction-sec auction-item-sec" style="--gen-color:${genColor}">
          <div class="auction-item-hero">
            <div class="auction-icon-pedestal" style="--gen-color:${genColor}">
              <span>${this.itemIcon(lot.catalogId)}</span>
            </div>
            <div class="auction-item-info">
              <div class="auction-item-title">${this.escapeHtml(this.itemShortName(lot.catalogId))}</div>
              <div class="auction-item-tags">
                <span class="auction-chip">${this.genLabel(lot.generation)}</span>
                <span class="auction-chip">${t.lotLabel} ${lot.index + 1}/${lot.count}</span>
                <span class="auction-chip">${t.sellerLabel}: <b>${nameOf(lot.sellerId)}</b></span>
              </div>
              <div class="auction-price-row">
                <span class="auction-base-badge">${t.basePriceLabel}: <b>🪙 ${lot.basePrice}</b></span>
                ${secretBadgesHtml}
              </div>
            </div>
          </div>
          <div class="auction-trait-line">🔹 ${this.trait1Text(lot.trait1)}</div>
        </section>

        <section class="auction-sec auction-bid-sec">
          <div class="bid-podium-top">
            <div class="bid-high-box">
              <span class="bid-high-label">${t.highBidLabel}</span>
              <span class="bid-high-value">${lot.highBid > 0 ? `🪙 ${lot.highBid}` : "—"}</span>
              <span class="bid-leader">${lot.highBid > 0 ? nameOf(lot.highBidderId) : t.noBidsYet}</span>
            </div>
            <span class="ext-pill">${t.extLabel}: <b>${lot.extensionsUsed}/${GAME_CONFIG.phaseDurations.auctionMaxExtensions}</b></span>
          </div>
          <div class="bid-buttons-row">
            <button type="button" class="bid-step-btn brass-btn" data-bid="${bidPrimary}" ${canBid && bidPrimary <= coins ? "" : "disabled"}>${bidPrimaryLabel}</button>
            <button type="button" class="bid-step-btn brass-btn secondary" data-bid="${bidSecondary}" ${canBid && bidSecondary <= coins ? "" : "disabled"}>${bidSecondaryLabel}</button>
          </div>
          ${isSeller ? `<div class="bid-status-note seller">${t.youAreSeller}</div>` : isLeading ? `<div class="bid-status-note leading">✅ ${t.youLeading}</div>` : ""}
        </section>

        <section class="auction-sec auction-hand-sec">
          <div class="auction-hand-title">🃏 ${t.yourCardsLabel}</div>
          <div class="auction-mini-cards">
            ${cardBtns || `<span class="auction-no-cards">${this.lang === "ar" ? "لا بطايق مزاد بيدك" : "No auction cards"}</span>`}
          </div>
        </section>
      </div>
    `;
    panel.hidden = false;
  }

  private renderRevealBanner(): void {
    const el = document.getElementById("revealBanner");
    if (!el) return;
    const r = this.lastLotResult;
    const snap = this.snapshot;
    if (!r || !snap) {
      el.hidden = true;
      return;
    }
    const t = this.t;
    const nameOf = (id: string) => {
      const p = snap.players.find((pl) => pl.sessionId === id);
      return this.escapeHtml(p ? this.formatMerchantName(p.name, p.isBot) : "?");
    };
    const hasBuyer = Boolean(r.buyerId && r.price > 0);
    const isProfit = r.profitLoss >= 0;
    const verdictCls = hasBuyer ? (isProfit ? "profit" : "loss") : "unsold";
    const genColor = this.getGenColor(r.generation);
    const t2Group = TRAIT2_BY_ID[r.trait2]?.group ?? "neutral";

    el.className = `reveal-banner ${verdictCls}`;
    el.innerHTML = `
      <div class="reveal-verdict-bar">
        <span>🔨 ${t.revealTitle}</span>
      </div>
      <div class="reveal-body">
        <div class="reveal-hero" style="--gen-color:${genColor}">
          <div class="reveal-icon-pedestal">
            <span>${this.itemIcon(r.catalogId)}</span>
          </div>
          <div class="reveal-item">${this.escapeHtml(this.itemShortName(r.catalogId))}</div>
          <span class="draft-tag gen" style="--gen-color:${genColor}">${this.genLabel(r.generation)}</span>
        </div>
        <div class="reveal-stats">
          <div class="reveal-stat-col">
            <div class="reveal-stat"><span>${t.lotSoldTo}</span><b>${hasBuyer ? nameOf(r.buyerId) : t.lotUnsold}</b></div>
            <div class="reveal-stat"><span>${t.paidLabel}</span><b>${hasBuyer ? `🪙 ${r.paidPrice}` : "—"}${r.discountUsed > 0 ? ` <small>(-${r.discountUsed})</small>` : ""}</b></div>
          </div>
          <div class="reveal-stat-col">
            <div class="reveal-stat"><span>${t.realPriceLabel}</span><b>🪙 ${r.realPrice}</b></div>
            <div class="reveal-stat"><span>${t.conditionLabel}</span><b>${this.condLabel(r.condition)}</b></div>
          </div>
        </div>
        <div class="reveal-traits">
          <div class="draft-trait-line">🔹 ${this.trait1Text(r.trait1)}</div>
          <div class="draft-trait-line revealed ${t2Group}">🔓 ${this.trait2Text(r.trait2)}</div>
        </div>
        <div class="reveal-stamp ${hasBuyer ? (isProfit ? "pos" : "neg") : "neutral"}">
          ${
            hasBuyer
              ? `${t.profitLabel}: ${r.profitLoss > 0 ? "+" : ""}${r.profitLoss} ${t.coinsUnit}`
              : t.lotUnsold
          }
        </div>
      </div>
    `;
    el.hidden = false;
  }

  private renderInspectionPanel(): void {
    const panel = document.getElementById("inspectionPanel");
    if (!panel) return;
    const snap = this.snapshot;
    if (!snap || snap.phase !== "inspection" || !snap.enableInspectionAndFines) {
      panel.innerHTML = "";
      panel.hidden = true;
      return;
    }
    const t = this.t;
    const nameOf = (id: string) => {
      const p = snap.players.find((pl) => pl.sessionId === id);
      return this.escapeHtml(p ? this.formatMerchantName(p.name, p.isBot) : "?");
    };
    const me = snap.players.find((p) => p.sessionId === snap.mySessionId);
    const coins = me?.coins ?? 0;

    const statusLabel: Record<InspectionDealInfo["status"], string> = {
      pending: t.stPending,
      checked_clean: t.stCheckedClean,
      checked_fraud: t.stCheckedFraud,
      report_fraud: t.stReportFraud,
      report_clean: t.stReportClean,
    };

    const rows =
      this.inspectionDeals.length === 0
        ? `<p class="cargo-hint">${t.noDeals}</p>`
        : this.inspectionDeals
            .map((d) => {
              const cls = d.status.includes("fraud") ? "st-fraud" : d.status.includes("clean") ? "st-clean" : "";
              const canReport = d.status === "pending" && d.sellerId !== snap.mySessionId && coins >= GAME_CONFIG.reportFee;
              return `
                <div class="deal-row ${cls}">
                  <div class="deal-main">
                    <b>${this.itemName(d.catalogId)}</b> · ${t.sellerLabel}: ${nameOf(d.sellerId)} → ${t.buyerLabel}: ${nameOf(d.buyerId)} (${d.price})
                  </div>
                  <span class="deal-status">${statusLabel[d.status]}${d.reporterId ? ` · ${t.reportedBy}: ${nameOf(d.reporterId)}` : ""}</span>
                  ${
                    d.status === "pending"
                      ? `<button type="button" class="grade-btn report-btn" data-report-deal="${d.goodId}" ${canReport ? "" : "disabled"}>${t.reportBtn} (${GAME_CONFIG.reportFee})</button>`
                      : ""
                  }
                </div>
              `;
            })
            .join("");

    panel.innerHTML = `
      <div class="cargo-title">⚖️ ${t.inspectionTitle}</div>
      <p class="cargo-hint">${t.inspectionHint}</p>
      ${rows}
    `;
    panel.hidden = false;
  }

  private renderMarketPanel(): void {
    const panel = document.getElementById("marketPanel");
    if (!panel) return;
    const snap = this.snapshot;
    if (!snap || snap.phase !== "market_break") {
      panel.hidden = true;
      return;
    }
    const t = this.t;
    const me = snap.players.find((p) => p.sessionId === snap.mySessionId);
    const coins = me?.coins ?? 0;
    const isDone = Boolean(me?.marketDone);
    const ms = this.marketState;

    const genHtml = GAME_CONFIG.generations
      .map((g) => {
        const info = ms.genBonus.perGen[g];
        return `
          <div class="gen-pill${info.blocked ? " blocked" : ""}">
            <span>${this.genLabel(g)} (${info.count})</span>
            <b>${info.blocked ? t.genBlocked : `+${info.bonus}`}</b>
          </div>
        `;
      })
      .join("");

    const canPurify = ms.cards.includes("purify_card");
    const canSeal = ms.cards.includes("golden_seal");

    const invHtml =
      ms.inventory.length === 0
        ? `<p class="cargo-hint">${t.inventoryEmpty}</p>`
        : ms.inventory
            .map((item) => {
              const isBad = item.condition === "cursed" || TRAIT2_BY_ID[item.trait2]?.group === "bad";
              return `
                <div class="inv-row">
                  <div class="inv-row-top">
                    <strong>${this.itemName(item.catalogId)} (${this.genLabel(item.generation)})</strong>
                    <button type="button" class="bid-step-btn" data-sell-item="${item.id}">${t.sellBtn} +${item.saleValue}</button>
                  </div>
                  <div class="draft-meta">
                    <span>${this.condLabel(item.condition)}</span>
                    <span>${t.trait1Label}: ${this.trait1Text(item.trait1)}</span>
                    <span>${t.trait2Label}: ${this.trait2Text(item.trait2)}</span>
                    ${item.purified ? `<span class="auction-chip secret">${t.purifiedBadge}</span>` : ""}
                    ${item.sealedBonus > 0 ? `<span class="auction-chip highlight">${t.sealedBadge}</span>` : ""}
                  </div>
                  <div class="auction-cards-row">
                    ${canPurify && isBad && !item.purified ? `<button type="button" class="mini-card-btn" data-market-use-card="purify_card" data-target-good="${item.id}">✨ ${t.useCardBtn}</button>` : ""}
                    ${canSeal && item.sealedBonus === 0 ? `<button type="button" class="mini-card-btn" data-market-use-card="golden_seal" data-target-good="${item.id}">🏵️ ${t.useCardBtn}</button>` : ""}
                  </div>
                </div>
              `;
            })
            .join("");

    const canBuyMore =
      ms.boughtThisRound < GAME_CONFIG.caps.maxCardPurchasesPerRound &&
      ms.cards.length < GAME_CONFIG.caps.maxCardsInHand;

    const shopHtml = MARKET_CARDS.map((card) => {
      const canBuy = canBuyMore && coins >= card.price;
      const timingCls = card.timing === "auction" ? "timing-auction" : "timing-market";
      return `
        <div class="playing-card shop-play-card ${timingCls}">
          <div class="pc-top">
            <span class="pc-price">🪙 ${card.price}</span>
            <span class="pc-timing">${this.getTimingLabel(card.timing)}</span>
          </div>
          <div class="pc-icon-frame"><span class="pc-icon">${card.icon}</span></div>
          <div class="pc-name">${this.lang === "ar" ? card.nameAr : card.nameEn}</div>
          <div class="pc-desc">${this.lang === "ar" ? card.descAr : card.descEn}</div>
          <button type="button" class="pc-action-btn" data-buy-card="${card.id}" ${canBuy ? "" : "disabled"}>
            ${t.buyBtn}
          </button>
        </div>
      `;
    }).join("");

    const hasSpy = ms.cards.includes("warehouse_spy");
    const rivals = snap.players.filter((p) => p.sessionId !== snap.mySessionId);
    if (rivals.length > 0 && !rivals.some((r) => r.sessionId === this.selectedSpyTargetId)) {
      this.selectedSpyTargetId = rivals[0].sessionId;
    }
    const spySelectHtml =
      hasSpy && rivals.length > 1
        ? `<select id="spyTargetSelect" class="pc-select">${rivals
            .map(
              (r) =>
                `<option value="${r.sessionId}"${r.sessionId === this.selectedSpyTargetId ? " selected" : ""}>${this.escapeHtml(this.formatMerchantName(r.name, r.isBot))}</option>`
            )
            .join("")}</select>`
        : "";

    const handCardsHtml = ms.cards
      .map((cid) => {
        const card = MARKET_CARDS_BY_ID[cid];
        if (!card) return "";
        const timingCls = card.timing === "auction" ? "timing-auction" : "timing-market";
        const isSpy = cid === "warehouse_spy";
        const isMarketUse = cid === "warehouse_spy";
        return `
          <div class="playing-card hand-play-card ${timingCls}">
            <div class="pc-top">
              <span class="pc-price">🪙 ${card.price}</span>
              <span class="pc-timing">${this.getTimingLabel(card.timing)}</span>
            </div>
            <div class="pc-icon-frame"><span class="pc-icon">${card.icon}</span></div>
            <div class="pc-name">${this.lang === "ar" ? card.nameAr : card.nameEn}</div>
            <div class="pc-desc">${this.lang === "ar" ? card.descAr : card.descEn}</div>
            ${isSpy ? spySelectHtml : ""}
            ${
              isMarketUse
                ? `<button type="button" class="pc-action-btn use" data-market-use-card="warehouse_spy" ${rivals.length > 0 ? "" : "disabled"}>${this.lang === "ar" ? "تفعيل" : "Activate"}</button>`
                : `<span class="pc-hint-chip">${this.getTimingLabel(card.timing)}</span>`
            }
          </div>
        `;
      })
      .join("");

    panel.innerHTML = `
      <div class="market-header">
        <div>
          <span class="auction-item-title">🏪 ${t.marketTitle}</span>
          <span class="auction-chip highlight">🪙 ${t.myCoinsLabel}: ${coins}</span>
          <span class="auction-chip">${t.genBonusTotal}: +${ms.genBonus.totalBonus}</span>
        </div>
        <button id="marketReadyBtn" type="button" class="market-ready-btn${isDone ? " done" : ""}">
          ${isDone ? t.marketReadyDone : t.marketReadyBtn} (${snap.marketReadyCount}/${snap.marketTotalHumans})
        </button>
      </div>
      <div class="market-cols">
        <div class="market-box">
          <div class="market-box-title">${t.genBonusTitle}</div>
          <div class="gen-grid">${genHtml}</div>
          <div class="market-box-title">${t.inventoryTitle} (${ms.inventory.length})</div>
          ${invHtml}
        </div>
        <div class="market-box">
          <div class="market-box-title">🃏 ${t.cardsShopTitle} (${ms.cards.length}/${GAME_CONFIG.caps.maxCardsInHand}) • ${ms.boughtThisRound}/${GAME_CONFIG.caps.maxCardPurchasesPerRound}</div>
          <p class="cargo-hint">${t.cardsLimitHint}</p>
          ${ms.cards.length > 0 ? `<div class="market-hand-label">${t.yourCardsLabel}</div><div class="playing-cards-hand">${handCardsHtml}</div>` : ""}
          <div class="cards-grid playing-cards-shop">${shopHtml}</div>
        </div>
      </div>
    `;
    panel.hidden = false;
  }

  private renderSpyModal(): void {
    const el = document.getElementById("spyModal");
    if (!el) return;
    if (!this.spyReport) {
      el.hidden = true;
      return;
    }
    const r = this.spyReport;
    const rivalPlayer = this.snapshot?.players.find((p) => p.sessionId === r.rivalId);
    const rivalDisplayName = this.formatMerchantName(r.rivalName, rivalPlayer?.isBot);
    const rows =
      r.items.length === 0
        ? `<p class="cargo-hint">${this.t.inventoryEmpty}</p>`
        : r.items
            .map(
              (i) => `
              <div class="inv-row">
                <b>${this.itemName(i.catalogId)}</b> — ${this.condLabel(i.condition)} — ${this.t.realPriceLabel}: ${i.realPrice}
                <div style="font-size:.8rem">🔹 ${this.trait1Text(i.trait1)} | 🔒 ${this.trait2Text(i.trait2)}</div>
              </div>
            `
            )
            .join("");

    el.innerHTML = `
      <div class="reveal-title">🕵️ ${this.t.spyReportTitle}: ${this.escapeHtml(rivalDisplayName)}</div>
      ${rows}
      <button id="closeSpyModalBtn" type="button" class="btn btn-primary btn-small" style="margin-top:8px">${this.t.closeBtn}</button>
    `;
    el.hidden = false;
  }

  private renderGameOverPanel(): void {
    const panel = document.getElementById("gameOverPanel");
    if (!panel) return;
    const snap = this.snapshot;
    if (!snap || snap.phase !== "game_over") {
      panel.hidden = true;
      return;
    }
    const t = this.t;
    const rows = this.standings
      .map(
        (s, idx) => `
        <div class="standing-row${idx === 0 ? " winner" : ""}">
          <div>
            <strong>#${idx + 1} ${this.escapeHtml(this.formatMerchantName(s.name, s.isBot))}</strong>
          </div>
          <div class="auction-chips">
            <span class="auction-chip">${t.cashLabel}: ${s.cash}</span>
            <span class="auction-chip">${t.invValueLabel}: ${s.inventoryValue}</span>
            <span class="auction-chip">${t.bonusLabel}: +${s.genBonus}</span>
            <span class="auction-chip highlight">${t.totalWealthLabel}: <b>${s.totalWealth}</b></span>
          </div>
        </div>
      `
      )
      .join("");

    panel.innerHTML = `
      <div class="reveal-title">🏆 ${t.gameOverTitle}</div>
      ${rows}
    `;
    panel.hidden = false;
  }

  private stopScaleTicker(): void {
    if (this.scaleRafId !== null) {
      cancelAnimationFrame(this.scaleRafId);
      this.scaleRafId = null;
    }
  }

  private startScaleTicker(): void {
    this.stopScaleTicker();
    const tick = () => {
      const ev = this.eventState;
      const el = document.getElementById("eventScaleNum");
      if (!ev || !ev.active || ev.eventId !== "sensitive_scale" || ev.stage !== "playing" || !el) {
        this.scaleRafId = null;
        return;
      }
      if (this.scaleLocalStartPerfMs === 0) {
        this.scaleLocalStartPerfMs = performance.now() - (ev.scaleElapsedMs ?? 0);
      }
      const dur = ev.scaleDurationMs ?? GAME_CONFIG.events.sensitiveScaleClimbMs;
      const val = Math.floor((Math.max(0, performance.now() - this.scaleLocalStartPerfMs) / dur) * 100);
      if (val <= 50) {
        el.textContent = String(val);
        el.classList.remove("hidden-num");
        const bucket = Math.floor(val / 10);
        if (bucket !== this.lastScaleTickBucket && val > 0) {
          this.lastScaleTickBucket = bucket;
          this.sound.playScaleTick(val);
        }
      } else {
        el.textContent = this.t.eventScaleHidden;
        el.classList.add("hidden-num");
      }
      this.scaleRafId = requestAnimationFrame(tick);
    };
    this.scaleRafId = requestAnimationFrame(tick);
  }

  private renderEventPanel(): void {
    const panel = document.getElementById("eventPanel");
    if (!panel) return;
    const snap = this.snapshot;
    const ev = this.eventState;
    if (!snap || snap.phase !== "event" || !ev || !ev.active || !ev.eventId) {
      this.stopScaleTicker();
      panel.hidden = true;
      return;
    }

    const t = this.t;
    const meta = RANDOM_EVENTS_META[ev.eventId];
    const nameOf = (id: string) => {
      const p = snap.players.find((pl) => pl.sessionId === id);
      return this.escapeHtml(p ? this.formatMerchantName(p.name, p.isBot) : "?");
    };
    const myId = snap.mySessionId;
    const me = snap.players.find((p) => p.sessionId === myId);
    const coins = me?.coins ?? 0;
    const contestants = ev.contestants ?? [];
    const isContestant = contestants.includes(myId);
    const is1v1 = ev.mode === "1v1";
    const bets = ev.bets ?? {};
    const myBet = bets[myId];

    const headerHtml = `
      <div class="event-header">
        <span class="event-badge">🎲 ${t.eventBadge}</span>
        <span class="event-mode-chip">${is1v1 ? t.eventMode1v1 : t.eventModeFfa}</span>
      </div>
      <div class="event-title">${meta.icon} ${this.lang === "ar" ? meta.nameAr : meta.nameEn}</div>
      <p class="event-desc">${this.lang === "ar" ? meta.descAr : meta.descEn}</p>
    `;

    const betsListHtml = Object.entries(bets)
      .map(
        ([bettorId, b]) =>
          `<span class="auction-chip">${nameOf(bettorId)} → ${nameOf(b.targetId)} (${b.amount})</span>`
      )
      .join("");

    if (ev.stage === "betting") {
      this.stopScaleTicker();
      const targetPool = is1v1
        ? isContestant
          ? [myId]
          : contestants
        : snap.players.map((p) => p.sessionId);

      if (!this.selectedBetTargetId || !targetPool.includes(this.selectedBetTargetId)) {
        this.selectedBetTargetId = targetPool[0] || "";
      }

      const targetsHtml = targetPool
        .map(
          (tid) => `
          <button type="button" class="event-target-btn${tid === this.selectedBetTargetId ? " selected" : ""}"
            data-bet-target="${tid}" ${myBet ? "disabled" : ""}>
            ${tid === myId ? `${nameOf(tid)} (${t.youBadge})` : nameOf(tid)}
          </button>`
        )
        .join("");

      const amountBtnsHtml = GAME_CONFIG.events.betOptions
        .map(
          (amt) => `
          <button type="button" class="event-bet-btn" data-bet-amount="${amt}"
            ${myBet || coins < amt || !this.selectedBetTargetId ? "disabled" : ""}>
            🪙 ${amt}
          </button>`
        )
        .join("");

      panel.innerHTML = `
        ${headerHtml}
        <div class="auction-chip highlight" style="margin-bottom:8px">⏳ ${t.eventBettingTitle}</div>
        <p class="cargo-hint">
          ${is1v1 && isContestant ? t.eventBetSelfOnly : is1v1 ? t.eventSpectatorLabel : t.eventBetPickTarget}
        </p>
        <div class="event-targets">${targetsHtml}</div>
        <div class="cargo-hint">${t.eventBetAmountLabel} ${t.eventBetPayoutHint}</div>
        <div class="event-bet-buttons">${amountBtnsHtml}</div>
        ${myBet ? `<div class="event-result-box">✅ ${t.eventBetPlaced}: ${nameOf(myBet.targetId)} (${myBet.amount})</div>` : ""}
        ${betsListHtml ? `<div class="event-bet-list">${betsListHtml}</div>` : ""}
      `;
      panel.hidden = false;
      return;
    }

    if (ev.stage === "result") {
      this.stopScaleTicker();
      const myPayout = (ev.payouts ?? []).find((p) => p.sessionId === myId);
      const summary = this.lang === "ar" ? ev.summaryAr || "" : ev.summaryEn || "";
      panel.innerHTML = `
        ${headerHtml}
        <div class="event-result-box">
          <div>🏁 ${t.eventResultTitle}</div>
          <div style="margin-top:6px;font-size:1.05rem">${this.escapeHtml(summary)}</div>
          ${myPayout ? `<div style="margin-top:6px;color:#b8fff5">🪙 ${t.eventYourPayout}: +${myPayout.delta} ${t.coinsUnit}</div>` : ""}
        </div>
        ${betsListHtml ? `<div class="event-bet-list">${betsListHtml}</div>` : ""}
      `;
      panel.hidden = false;
      return;
    }

    // Playing stage
    if (ev.eventId === "sensitive_scale") {
      const lockedIds = ev.scaleLockedIds ?? [];
      const iLocked = lockedIds.includes(myId);
      panel.innerHTML = `
        ${headerHtml}
        <p class="cargo-hint">${t.eventScaleHint}</p>
        <div id="eventScaleNum" class="event-scale-display">0</div>
        ${
          isContestant
            ? `<button type="button" class="event-cta-btn" data-scale-lock="1" ${iLocked ? "disabled" : ""}>
                ${iLocked ? `✓ ${t.eventScaleLocked}` : `✋ ${t.eventScaleLockBtn}`}
              </button>`
            : `<div class="auction-chip">${t.eventSpectatorLabel}</div>`
        }
        <div class="event-bet-list">
          ${contestants
            .map((id) => `<span class="auction-chip">${nameOf(id)}: ${lockedIds.includes(id) ? "✓" : "⏳"}</span>`)
            .join("")}
        </div>
      `;
      panel.hidden = false;
      this.startScaleTicker();
      return;
    }

    this.stopScaleTicker();

    if (ev.eventId === "liars_vault") {
      const roundNum = ev.vaultRound ?? 1;
      const scores = ev.vaultScores ?? {};
      const vPhase = ev.vaultPhase ?? "hide";
      const isHider = ev.vaultHiderId === myId;
      const isGuesser = ev.vaultGuesserId === myId;
      const canActHide = vPhase === "hide" && isHider;
      const canActGuess = vPhase === "guess" && isGuesser;
      const hiddenBox = ev.vaultHiddenBox;

      let statusText = "";
      if (vPhase === "hide") statusText = isHider ? t.eventVaultHidePrompt : t.eventVaultWaitHide;
      else if (vPhase === "guess") statusText = isGuesser ? t.eventVaultGuessPrompt : t.eventVaultWaitGuess;
      else statusText = ev.vaultLastHit ? t.eventVaultHit : t.eventVaultMiss;

      const scoreBadges = contestants
        .map((id) => `<span class="auction-chip highlight">${nameOf(id)}: <b>${scores[id] ?? 0}</b></span>`)
        .join("");

      const boxesHtml = [0, 1, 2]
        .map((boxIdx) => {
          const showGem = hiddenBox === boxIdx;
          const actionMode = canActHide ? "vault_hide" : canActGuess ? "vault_guess" : "";
          const disabled = !(canActHide || canActGuess);
          return `
            <button type="button" class="event-vault-box${showGem ? " has-gem" : ""}"
              data-vault-box="${boxIdx}" data-vault-mode="${actionMode}" ${disabled ? "disabled" : ""}>
              <span style="font-size:1.7rem">${showGem ? "💎" : "🧰"}</span>
              <span>${t.eventVaultBox} ${boxIdx + 1}</span>
            </button>
          `;
        })
        .join("");

      panel.innerHTML = `
        ${headerHtml}
        <div class="event-bet-list">
          <span class="auction-chip">${t.eventVaultRound} ${roundNum}/${GAME_CONFIG.events.liarsVaultMaxRounds}</span>
          ${scoreBadges}
        </div>
        <p class="cargo-hint" style="margin-top:8px;font-weight:800;color:#fff2d6">${statusText}</p>
        <div class="event-vault-boxes">${boxesHtml}</div>
      `;
      panel.hidden = false;
      return;
    }

    // Reverse auction
    const price = ev.reversePrice ?? GAME_CONFIG.events.reverseAuctionStartPrice;
    const catName = ev.reverseCatalogId ? this.itemName(ev.reverseCatalogId) : "💎";
    const canBuy = coins >= price;
    const existingPriceEl = document.getElementById("eventReversePrice");
    const existingBuyBtn = document.getElementById("eventReverseBuyBtn") as HTMLButtonElement | null;
    if (!panel.hidden && existingPriceEl && existingBuyBtn && panel.dataset.eventView === "reverse_playing") {
      existingPriceEl.textContent = `🪙 ${price}`;
      existingBuyBtn.textContent = `🛒 ${t.eventReverseBuyBtn} (${price})`;
      existingBuyBtn.disabled = !canBuy;
      return;
    }
    panel.dataset.eventView = "reverse_playing";
    panel.innerHTML = `
      ${headerHtml}
      <div style="font-size:1.25rem;font-weight:800;margin:6px 0">${catName}</div>
      <div class="cargo-hint">${t.eventReversePriceLabel}</div>
      <div id="eventReversePrice" class="event-reverse-price">🪙 ${price}</div>
      <p class="cargo-hint">${t.eventReverseHint}</p>
      <button id="eventReverseBuyBtn" type="button" class="event-cta-btn" data-reverse-buy="1" ${canBuy ? "" : "disabled"}>
        🛒 ${t.eventReverseBuyBtn} (${price})
      </button>
      ${betsListHtml ? `<div class="event-bet-list">${betsListHtml}</div>` : ""}
    `;
    panel.hidden = false;
  }

  private bindHomeEvents(): void {
    document.getElementById("soundToggleBtn")?.addEventListener("click", () => this.toggleSound());
    document.getElementById("langToggleBtn")?.addEventListener("click", () => this.toggleLanguage());

    const nameInput = document.getElementById("playerNameInput") as HTMLInputElement | null;
    nameInput?.addEventListener("input", (e) => {
      this.savePlayerName((e.target as HTMLInputElement).value);
    });

    const codeInput = document.getElementById("roomCodeInput") as HTMLInputElement | null;
    codeInput?.addEventListener("input", (e) => {
      const target = e.target as HTMLInputElement;
      const clean = sanitizeRoomCode(target.value);
      target.value = clean;
      this.joinCodeInput = clean;
    });
    codeInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void this.handleJoinRoom();
    });

    document.getElementById("createRoomBtn")?.addEventListener("click", () => void this.handleCreateRoom());
    document.getElementById("joinRoomBtn")?.addEventListener("click", () => void this.handleJoinRoom());
  }

  private bindLobbyEvents(roomCode: string, inviteUrl: string): void {
    document.getElementById("soundToggleBtn")?.addEventListener("click", () => this.toggleSound());
    document.getElementById("langToggleBtn")?.addEventListener("click", () => this.toggleLanguage());
    document.getElementById("copyCodeBtn")?.addEventListener("click", () => void this.copyToClipboard(roomCode, "code"));
    document.getElementById("copyLinkBtn")?.addEventListener("click", () => void this.copyToClipboard(inviteUrl, "link"));
    document.getElementById("toggleReadyBtn")?.addEventListener("click", () => this.network.toggleReady());
    document.getElementById("inspectionToggleInput")?.addEventListener("change", (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.network.toggleInspection(checked);
    });
    document.getElementById("startGameBtn")?.addEventListener("click", () => this.network.startGame(false));
    document.getElementById("devStartBtn")?.addEventListener("click", () => this.network.startGame(true));
    document.getElementById("leaveRoomBtn")?.addEventListener("click", () => void this.handleLeaveRoom());
  }
}

const appContainer = document.getElementById("app");
if (appContainer) {
  new WhisperSouqApp(appContainer);
}
