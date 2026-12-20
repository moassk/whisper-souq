import { Client, Room } from "colyseus.js";
import {
  GamePhase,
  GoodGeneration,
  ItemCondition,
  MarketCardId,
  RandomEventId,
  Trait1Id,
  Trait2Id,
  ZoneId,
} from "../../../shared/src";

export interface SyncedPlayer {
  sessionId: string;
  name: string;
  seatIndex: number;
  color: string;
  isHost: boolean;
  isReady: boolean;
  connected: boolean;
  coins: number;
  x: number;
  y: number;
  z: number;
  facingYaw: number;
  speed: number;
  zone: ZoneId;
  isBot: boolean;
  marketDone: boolean;
  draftDone: boolean;
}

export interface AuctionLotInfo {
  index: number;
  count: number;
  goodId: string;
  catalogId: string;
  sellerId: string;
  generation: GoodGeneration;
  trait1: Trait1Id;
  basePrice: number;
  highBid: number;
  highBidderId: string;
  extensionsUsed: number;
}

export interface SellingLotSecret {
  goodId: string;
  realPrice: number;
  condition: ItemCondition;
  trait2: Trait2Id;
}

export interface CardRevealInfo {
  cardId: MarketCardId;
  goodId?: string;
  trait2?: Trait2Id;
  realPrice?: number;
  condition?: ItemCondition;
  messageAr?: string;
  messageEn?: string;
}

export interface SpyReportInfo {
  rivalId: string;
  rivalName: string;
  items: Array<{
    catalogId: string;
    generation: GoodGeneration;
    condition: ItemCondition;
    trait1: Trait1Id;
    trait2: Trait2Id;
    realPrice: number;
  }>;
}

export interface LotResult {
  goodId: string;
  catalogId: string;
  generation: GoodGeneration;
  sellerId: string;
  buyerId: string;
  price: number;
  paidPrice: number;
  discountUsed: number;
  basePrice: number;
  realPrice: number;
  condition: ItemCondition;
  trait1: Trait1Id;
  trait2: Trait2Id;
  profitLoss: number;
  immediateDelta: number;
}

export interface DraftGood {
  id: string;
  catalogId: string;
  generation: GoodGeneration;
  basePrice: number;
  condition: ItemCondition;
  trait1: Trait1Id;
  trait2: Trait2Id;
  realPrice: number;
}

export interface InventoryItemInfo extends DraftGood {
  boughtRound: number;
  boughtPrice: number;
  purified: boolean;
  sealedBonus: number;
  accumulatedYield: number;
  accumulatedDecay: number;
  saleValue: number;
}

export interface GenBonusInfo {
  perGen: Record<GoodGeneration, { count: number; bonus: number; blocked: boolean }>;
  totalBonus: number;
}

export interface MyMarketState {
  inventory: InventoryItemInfo[];
  cards: MarketCardId[];
  boughtThisRound: number;
  genBonus: GenBonusInfo;
}

export interface StandingsRow {
  sessionId: string;
  name: string;
  color: string;
  cash: number;
  inventoryValue: number;
  genBonus: number;
  totalWealth: number;
  itemCount: number;
  isBot: boolean;
}

export interface SyncedRoomSnapshot {
  lot: AuctionLotInfo | null;
  roomCode: string;
  phase: GamePhase;
  round: number;
  phaseEndsAt: number;
  phaseRemainingMs: number;
  phaseDeadlineSeq: number;
  enableInspectionAndFines: boolean;
  marketReadyCount: number;
  marketTotalHumans: number;
  mySessionId: string;
  players: SyncedPlayer[];
}

export type DealStatus = "pending" | "checked_clean" | "checked_fraud" | "report_fraud" | "report_clean";
export interface InspectionDealInfo {
  goodId: string;
  catalogId: string;
  generation: GoodGeneration;
  sellerId: string;
  buyerId: string;
  price: number;
  status: DealStatus;
  reporterId: string;
}

export interface EventStateInfo {
  active: boolean;
  eventId?: RandomEventId;
  mode?: "1v1" | "ffa";
  stage?: "betting" | "playing" | "result";
  endsAt?: number;
  contestants?: string[];
  bets?: Record<string, { targetId: string; amount: number }>;
  scaleStartedAt?: number;
  scaleElapsedMs?: number;
  scaleDurationMs?: number;
  scaleLockedIds?: string[];
  scaleLocks?: Record<string, number>;
  vaultRound?: number;
  vaultHiderId?: string;
  vaultGuesserId?: string;
  vaultScores?: Record<string, number>;
  vaultHiddenBox?: number | null;
  vaultPhase?: "hide" | "guess" | "reveal";
  vaultLastHit?: boolean | null;
  reversePrice?: number;
  reverseCatalogId?: string;
  reverseBuyerId?: string;
  winnerId?: string;
  summaryAr?: string;
  summaryEn?: string;
  payouts?: Array<{ sessionId: string; delta: number }>;
}

export type EventStateListener = (state: EventStateInfo) => void;
export type PhaseTimerSyncListener = (remainingMs: number) => void;
export type DraftListener = (goods: DraftGood[]) => void;
export type MarketListener = (state: MyMarketState) => void;
export type LotResultListener = (r: LotResult) => void;
export type SellingSecretListener = (s: SellingLotSecret) => void;
export type CardRevealListener = (r: CardRevealInfo) => void;
export type SpyReportListener = (r: SpyReportInfo) => void;
export type InspectionListener = (deals: InspectionDealInfo[]) => void;
export type GameOverListener = (standings: StandingsRow[]) => void;
export type StateListener = (snapshot: SyncedRoomSnapshot) => void;
export type PlayersSyncListener = (players: SyncedPlayer[], mySessionId: string) => void;
export type ErrorListener = (messageAr: string, messageEn: string) => void;

const MOVE_SEND_INTERVAL_MS = 65;

export class NetworkClient {
  private client: Client;
  private httpUrl: string;
  private room: Room | null = null;
  private stateListener: StateListener | null = null;
  private playersSyncListener: PlayersSyncListener | null = null;
  private errorListener: ErrorListener | null = null;
  private draftListener: DraftListener | null = null;
  private marketListener: MarketListener | null = null;
  private lotResultListener: LotResultListener | null = null;
  private sellingSecretListener: SellingSecretListener | null = null;
  private cardRevealListener: CardRevealListener | null = null;
  private spyReportListener: SpyReportListener | null = null;
  private inspectionListener: InspectionListener | null = null;
  private gameOverListener: GameOverListener | null = null;
  private eventStateListener: EventStateListener | null = null;
  private phaseTimerSyncListener: PhaseTimerSyncListener | null = null;

  private lastDraft: DraftGood[] = [];
  private lastMarket: MyMarketState = {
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

  private lastStructuralKey = "";
  private lastMoveSendAt = 0;
  private lastSentX = Number.NaN;
  private lastSentZ = Number.NaN;
  private lastSentYaw = Number.NaN;
  private lastSentSpeed = 0;

  constructor(serverUrl?: string) {
    const httpProtocol = window.location.protocol === "https:" ? "https" : "http";
    const wsProtocol = window.location.protocol === "https:" ? "wss" : "ws";
    const rawEnvUrl = (serverUrl || import.meta.env.VITE_SERVER_URL || "").trim().replace(/\/+$/, "");

    let wsUrl: string;
    if (rawEnvUrl) {
      if (/^https:\/\//i.test(rawEnvUrl)) {
        wsUrl = rawEnvUrl.replace(/^https:\/\//i, "wss://");
      } else if (/^http:\/\//i.test(rawEnvUrl)) {
        wsUrl = rawEnvUrl.replace(/^http:\/\//i, "ws://");
      } else if (/^wss?:\/\//i.test(rawEnvUrl)) {
        wsUrl = rawEnvUrl;
      } else {
        wsUrl = `${wsProtocol}://${rawEnvUrl}`;
      }
      this.httpUrl = wsUrl
        .replace(/^wss:\/\//i, "https://")
        .replace(/^ws:\/\//i, "http://");
    } else if (window.location.port === "5173") {
      wsUrl = `${wsProtocol}://${window.location.hostname}:2567`;
      this.httpUrl = `${httpProtocol}://${window.location.hostname}:2567`;
    } else {
      wsUrl = `${wsProtocol}://${window.location.host}`;
      this.httpUrl = `${httpProtocol}://${window.location.host}`;
    }

    this.client = new Client(wsUrl);
  }

  onStateChange(listener: StateListener): void { this.stateListener = listener; }
  onPlayersSync(listener: PlayersSyncListener): void { this.playersSyncListener = listener; }
  onServerError(listener: ErrorListener): void { this.errorListener = listener; }
  onDraftOptions(listener: DraftListener): void { this.draftListener = listener; }
  onMarketState(listener: MarketListener): void { this.marketListener = listener; }
  onLotResult(listener: LotResultListener): void { this.lotResultListener = listener; }
  onSellingSecret(listener: SellingSecretListener): void { this.sellingSecretListener = listener; }
  onCardReveal(listener: CardRevealListener): void { this.cardRevealListener = listener; }
  onSpyReport(listener: SpyReportListener): void { this.spyReportListener = listener; }
  onInspection(listener: InspectionListener): void { this.inspectionListener = listener; }
  onGameOver(listener: GameOverListener): void { this.gameOverListener = listener; }
  onEventState(listener: EventStateListener): void { this.eventStateListener = listener; }
  onPhaseTimerSync(listener: PhaseTimerSyncListener): void { this.phaseTimerSyncListener = listener; }

  getDraftOptions(): DraftGood[] { return this.lastDraft; }
  getMarketState(): MyMarketState { return this.lastMarket; }

  toggleInspection(enabled: boolean): void { this.room?.send("toggle_inspection", { enabled }); }
  selectDraft(goodId: string): void { this.room?.send("select_draft", { goodId }); }
  placeBid(amount: number): void { this.room?.send("place_bid", { amount }); }
  sellItem(goodId: string): void { this.room?.send("sell_item", { goodId }); }
  buyCard(cardId: MarketCardId): void { this.room?.send("buy_card", { cardId }); }
  useCard(cardId: MarketCardId, targetGoodId?: string, targetPlayerId?: string): void {
    this.room?.send("use_card", { cardId, targetGoodId, targetPlayerId });
  }
  toggleMarketReady(): void { this.room?.send("market_ready"); }
  reportDeal(goodId: string): void { this.room?.send("report_deal", { goodId }); }
  skipPhase(): void { this.room?.send("skip_phase"); }
  toggleReady(): void { this.room?.send("toggle_ready"); }
  startGame(devBypassMinPlayers = false): void { this.room?.send("start_game", { devBypassMinPlayers }); }
  returnToLobby(): void { this.room?.send("return_to_lobby"); }
  toggleDummyBot(): void { this.room?.send("toggle_dummy_bot"); }
  sendEventBet(targetId: string, amount: number): void { this.room?.send("event_bet", { targetId, amount }); }
  sendEventAction(type: string, box?: number): void { this.room?.send("event_action", { type, box }); }

  async createRoom(playerName: string): Promise<void> {
    await this.leaveRoom();
    const room = await this.client.create("souq_room", { name: playerName });
    this.attachRoom(room);
  }

  async joinRoom(roomCode: string, playerName: string): Promise<void> {
    await this.leaveRoom();
    const cleanCode = roomCode.toUpperCase();

    const lookupRes = await fetch(`${this.httpUrl}/api/room/${encodeURIComponent(cleanCode)}`);
    if (!lookupRes.ok) {
      throw new Error("ROOM_NOT_FOUND");
    }

    const data = (await lookupRes.json()) as { roomId?: string };
    if (!data.roomId) {
      throw new Error("ROOM_NOT_FOUND");
    }

    const room = await this.client.joinById(data.roomId, { name: playerName });
    this.attachRoom(room);
  }

  sendMove(x: number, z: number, facingYaw: number, speed: number): void {
    if (!this.room) return;
    const now = performance.now();
    if (now - this.lastMoveSendAt < MOVE_SEND_INTERVAL_MS) return;

    const cleanSpeed = speed < 0.05 ? 0 : speed;
    const changed =
      Number.isNaN(this.lastSentX) ||
      Math.abs(x - this.lastSentX) > 0.01 ||
      Math.abs(z - this.lastSentZ) > 0.01 ||
      Math.abs(facingYaw - this.lastSentYaw) > 0.015 ||
      (cleanSpeed === 0 && this.lastSentSpeed > 0);

    if (!changed) return;

    this.lastMoveSendAt = now;
    this.lastSentX = x;
    this.lastSentZ = z;
    this.lastSentYaw = facingYaw;
    this.lastSentSpeed = cleanSpeed;

    this.room.send("move_player", {
      x: Math.round(x * 1000) / 1000,
      z: Math.round(z * 1000) / 1000,
      facingYaw: Math.round(facingYaw * 1000) / 1000,
      speed: Math.round(cleanSpeed * 100) / 100,
    });
  }

  async leaveRoom(): Promise<void> {
    this.resetSendTracking();
    if (this.room) {
      const active = this.room;
      this.room = null;
      await active.leave(true);
    }
  }

  private resetSendTracking(): void {
    this.lastDraft = [];
    this.lastStructuralKey = "";
    this.lastMoveSendAt = 0;
    this.lastSentX = Number.NaN;
    this.lastSentZ = Number.NaN;
    this.lastSentYaw = Number.NaN;
    this.lastSentSpeed = 0;
  }

  private attachRoom(room: Room): void {
    this.resetSendTracking();
    this.room = room;

    const emitSnapshot = () => {
      if (!this.room) return;
      const rawState = this.room.state as {
        roomCode?: string;
        phase?: GamePhase;
        round?: number;
        phaseEndsAt?: number;
        phaseRemainingMs?: number;
        phaseDeadlineSeq?: number;
        enableInspectionAndFines?: boolean;
        marketReadyCount?: number;
        marketTotalHumans?: number;
        auctionLotIndex?: number;
        auctionLotCount?: number;
        auctionGoodId?: string;
        auctionCatalogId?: string;
        auctionSellerId?: string;
        auctionGeneration?: string;
        auctionTrait1?: string;
        auctionBasePrice?: number;
        auctionHighBid?: number;
        auctionHighBidderId?: string;
        auctionExtensionsUsed?: number;
        players?: Map<string, Partial<SyncedPlayer>>;
      };

      const players: SyncedPlayer[] = [];
      if (rawState.players) {
        rawState.players.forEach((p, key) => {
          players.push({
            sessionId: p.sessionId || key,
            name: p.name || "",
            seatIndex: p.seatIndex ?? 0,
            color: p.color || "#FFB347",
            isHost: Boolean(p.isHost),
            isReady: Boolean(p.isReady),
            connected: p.connected !== false,
            coins: p.coins ?? 0,
            x: typeof p.x === "number" ? p.x : 0,
            y: typeof p.y === "number" ? p.y : 0,
            z: typeof p.z === "number" ? p.z : 0,
            facingYaw: typeof p.facingYaw === "number" ? p.facingYaw : 0,
            speed: typeof p.speed === "number" ? p.speed : 0,
            zone: (p.zone as ZoneId) || "plaza",
            isBot: Boolean(p.isBot),
            marketDone: Boolean(p.marketDone),
            draftDone: Boolean(p.draftDone),
          });
        });
      }

      players.sort((a, b) => a.seatIndex - b.seatIndex);

      if (this.playersSyncListener) {
        this.playersSyncListener(players, this.room.sessionId);
      }

      const roomCode = rawState.roomCode || this.room.id;
      const phase = rawState.phase || "lobby";
      const round = rawState.round || 0;
      const phaseEndsAt = rawState.phaseEndsAt || 0;
      const phaseRemainingMs = Math.max(0, rawState.phaseRemainingMs || 0);
      const phaseDeadlineSeq = rawState.phaseDeadlineSeq || 0;
      const enableInspectionAndFines = Boolean(rawState.enableInspectionAndFines);
      const marketReadyCount = rawState.marketReadyCount ?? 0;
      const marketTotalHumans = rawState.marketTotalHumans ?? 0;

      const lot: AuctionLotInfo | null =
        phase === "auction" && rawState.auctionGoodId
          ? {
              index: rawState.auctionLotIndex ?? 0,
              count: rawState.auctionLotCount ?? 0,
              goodId: rawState.auctionGoodId,
              catalogId: rawState.auctionCatalogId || "",
              sellerId: rawState.auctionSellerId || "",
              generation: (rawState.auctionGeneration || "royal") as GoodGeneration,
              trait1: (rawState.auctionTrait1 || "steady_demand") as Trait1Id,
              basePrice: rawState.auctionBasePrice ?? 0,
              highBid: rawState.auctionHighBid ?? 0,
              highBidderId: rawState.auctionHighBidderId || "",
              extensionsUsed: rawState.auctionExtensionsUsed ?? 0,
            }
          : null;

      const structuralKey =
        `${roomCode}|${phase}|${round}|${phaseEndsAt}|${phaseRemainingMs}|${phaseDeadlineSeq}|${enableInspectionAndFines ? 1 : 0}|${marketReadyCount}/${marketTotalHumans}|` +
        (lot ? `${lot.goodId}:${lot.highBid}:${lot.highBidderId}:${lot.extensionsUsed}|` : "") +
        players
          .map(
            (p) =>
              `${p.sessionId}:${p.name}:${p.seatIndex}:${p.color}:${p.isHost ? 1 : 0}:${p.isReady ? 1 : 0}:${p.connected ? 1 : 0}:${p.isBot ? 1 : 0}:${p.coins}:${p.draftDone ? 1 : 0}:${p.marketDone ? 1 : 0}`
          )
          .join(";");

      if (structuralKey !== this.lastStructuralKey && this.stateListener) {
        this.lastStructuralKey = structuralKey;
        this.stateListener({
          roomCode,
          phase,
          round,
          phaseEndsAt,
          phaseRemainingMs,
          phaseDeadlineSeq,
          enableInspectionAndFines,
          marketReadyCount,
          marketTotalHumans,
          lot,
          mySessionId: this.room.sessionId,
          players,
        });
      }
    };

    room.onStateChange(() => emitSnapshot());
    room.onMessage("my_draft_options", (goods: DraftGood[]) => {
      this.lastDraft = Array.isArray(goods) ? goods : [];
      this.draftListener?.(this.lastDraft);
    });
    room.onMessage("my_market_state", (state: MyMarketState) => {
      if (state) {
        this.lastMarket = state;
        this.marketListener?.(state);
      }
    });
    room.onMessage("lot_result", (r: LotResult) => this.lotResultListener?.(r));
    room.onMessage("my_selling_lot_secret", (s: SellingLotSecret) => this.sellingSecretListener?.(s));
    room.onMessage("card_reveal", (r: CardRevealInfo) => this.cardRevealListener?.(r));
    room.onMessage("spy_report", (r: SpyReportInfo) => this.spyReportListener?.(r));
    room.onMessage("inspection_state", (d: { deals?: InspectionDealInfo[] }) => {
      this.inspectionListener?.(Array.isArray(d?.deals) ? d.deals : []);
    });
    room.onMessage("game_over_summary", (d: { standings?: StandingsRow[] }) => {
      this.gameOverListener?.(Array.isArray(d?.standings) ? d.standings : []);
    });
    room.onMessage("event_state", (d: EventStateInfo) => {
      if (d) this.eventStateListener?.(d);
    });
    room.onMessage("phase_timer_sync", (d: { remainingMs?: number }) => {
      const rem = typeof d?.remainingMs === "number" && Number.isFinite(d.remainingMs) ? Math.max(0, d.remainingMs) : 0;
      this.phaseTimerSyncListener?.(rem);
    });
    room.onMessage("server_error", (data: { messageAr?: string; messageEn?: string }) => {
      if (this.errorListener) {
        this.errorListener(
          data.messageAr || "حدث خطأ غير متوقع.",
          data.messageEn || "An unexpected error occurred."
        );
      }
    });
    room.onLeave(() => {
      if (this.room === room) {
        this.room = null;
        this.resetSendTracking();
      }
    });

    emitSnapshot();
  }
}
