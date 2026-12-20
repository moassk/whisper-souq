import { Room, Client } from "colyseus";
import { SouqState, PlayerState } from "../schema/SouqState";
import {
  GAME_CONFIG,
  GOODS_BY_ID,
  GOODS_CATALOG,
  MARKET_CARDS_BY_ID,
  RANDOM_EVENTS_META,
  SOUQ_LAYOUT,
  TRAIT1_LIST,
  TRAIT2_BY_ID,
  TRAIT2_LIST,
  BoxCollider,
  CircleCollider,
  GamePhase,
  GoodCatalogItem,
  GoodGeneration,
  ItemCondition,
  MarketCardId,
  RandomEventId,
  Trait1Id,
  Trait2Group,
  Trait2Id,
  computeAuctionDiscount,
  computeItemValue,
  computeRealPrice,
  detectZoneAt,
  generateRoomCode,
  getBoxColliders,
  getCircleColliders,
  getGroundHeightAt,
  roundTo50,
} from "../../../shared/src";
import {
  hasRoomCode,
  registerRoomCode,
  unregisterRoomCode,
} from "./roomCodeRegistry";

interface JoinOptions {
  name?: string;
}

interface MovePayload {
  x?: number;
  z?: number;
  facingYaw?: number;
  speed?: number;
}

export interface SouqGood {
  id: string;
  catalogId: string;
  generation: GoodGeneration;
  basePrice: number;
  condition: ItemCondition;
  trait1: Trait1Id;
  trait2: Trait2Id;
  realPrice: number;
}

export interface InventoryItem extends SouqGood {
  boughtRound: number;
  boughtPrice: number;
  purified: boolean;
  sealedBonus: number;
  accumulatedYield: number;
  accumulatedDecay: number;
}

interface AuctionLot {
  good: SouqGood;
  sellerId: string;
}

interface SoldLot extends AuctionLot {
  buyerId: string;
  price: number;
  paidPrice: number;
}

type DealStatus = "pending" | "checked_clean" | "checked_fraud" | "report_fraud" | "report_clean";

interface InspectionDeal {
  goodId: string;
  catalogId: string;
  generation: GoodGeneration;
  sellerId: string;
  buyerId: string;
  price: number;
  condition: ItemCondition;
  trait2: Trait2Id;
  status: DealStatus;
  reporterId: string;
}

interface PlayerStandingsRow {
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

export interface GenBonusBreakdown {
  perGen: Record<GoodGeneration, { count: number; bonus: number; blocked: boolean }>;
  totalBonus: number;
}

interface ActiveEventRuntime {
  eventId: RandomEventId;
  mode: "1v1" | "ffa";
  stage: "betting" | "playing" | "result";
  endsAt: number;
  contestants: string[];
  bets: Map<string, { targetId: string; amount: number }>;
  // Sensitive scale
  scaleStartedAt: number;
  scaleDurationMs: number;
  scaleLocks: Map<string, number>;
  // Liar's vault
  vaultRound: number;
  vaultHiderId: string;
  vaultGuesserId: string;
  vaultScores: Map<string, number>;
  vaultHiddenBox: number | null;
  vaultPhase: "hide" | "guess" | "reveal";
  vaultLastHit: boolean | null;
  // Reverse auction
  reversePrice: number;
  reverseCatalogId: string;
  reverseBuyerId: string;
  reverseBotBuyAtPrice: number;
  // Result
  winnerId: string;
  summaryAr: string;
  summaryEn: string;
  payouts: Array<{ sessionId: string; delta: number }>;
}

const MIN_MOVE_INTERVAL_MS = 40;
const DUMMY_BOT_ID = "__dummy_bot__";
const DUMMY_BOT_TICK_MS = 100;
const DUMMY_BOT_SPEED = 4.2;
const AUCTION_EXTEND_MS = GAME_CONFIG.phaseDurations.auctionExtendSec * 1000;

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function pickCondition(): ItemCondition {
  const r = Math.random();
  const p = GAME_CONFIG.conditionProbabilities;
  let acc = p.normal;
  if (r < acc) return "normal";
  acc += p.flawed;
  if (r < acc) return "flawed";
  acc += p.treasure;
  if (r < acc) return "treasure";
  return "cursed";
}

function pickTrait1(): Trait1Id {
  return TRAIT1_LIST[Math.floor(Math.random() * TRAIT1_LIST.length)].id;
}

function pickTrait2(): Trait2Id {
  const r = Math.random();
  const gp = GAME_CONFIG.trait2GroupProbabilities;
  let group: Trait2Group = "neutral";
  if (r < gp.good) group = "good";
  else if (r < gp.good + gp.bad) group = "bad";
  const pool = TRAIT2_LIST.filter((t) => t.group === group);
  return pool[Math.floor(Math.random() * pool.length)].id;
}

function pickTierForRound(round: number): 1 | 2 | 3 | 4 | 5 {
  const weights = round <= 1 ? GAME_CONFIG.tierWeightsRound1 : GAME_CONFIG.tierWeightsLaterRounds;
  const r = Math.random() * 100;
  let acc = 0;
  const tiers: Array<1 | 2 | 3 | 4 | 5> = [1, 2, 3, 4, 5];
  for (const t of tiers) {
    acc += weights[t];
    if (r < acc) return t;
  }
  return round <= 1 ? 2 : 3;
}

function randomPriceInBand(minPrice: number, maxPrice: number): number {
  const steps = Math.max(0, Math.floor((maxPrice - minPrice) / 50));
  const idx = Math.floor(Math.random() * (steps + 1));
  return roundTo50(minPrice + idx * 50);
}

function pickCatalogItemForRound(round: number, excludeIds: Set<string>): GoodCatalogItem {
  const tier = pickTierForRound(round);
  let pool = GOODS_CATALOG.filter((g) => g.tier === tier && !excludeIds.has(g.id));
  if (pool.length === 0) {
    pool = GOODS_CATALOG.filter((g) => g.tier === tier);
  }
  if (pool.length === 0) {
    pool = GOODS_CATALOG.filter((g) => (round <= 1 ? g.tier <= 3 : true));
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

function isBadDeal(condition: ItemCondition, trait2: Trait2Id): boolean {
  return condition === "cursed" || condition === "flawed" || TRAIT2_BY_ID[trait2].group === "bad";
}

function computeGenBonuses(items: InventoryItem[]): GenBonusBreakdown {
  const { caps, generations } = GAME_CONFIG;
  const baseCounts: Record<GoodGeneration, number> = {
    royal: 0,
    perfumer: 0,
    traveler: 0,
    treasure: 0,
  };
  const blocked: Record<GoodGeneration, boolean> = {
    royal: false,
    perfumer: false,
    traveler: false,
    treasure: false,
  };
  let jokers = 0;

  for (const item of items) {
    const effTrait2 = item.purified && TRAIT2_BY_ID[item.trait2].group === "bad" ? "plain_item" : item.trait2;
    if (effTrait2 === "gen_joker") {
      jokers += 1;
      continue;
    }
    baseCounts[item.generation] += 1;
    if (effTrait2 === "set_breaker") {
      blocked[item.generation] = true;
    }
  }

  // توزيع الجوكر بذكاء لتعظيم بونص الأجيال غير المخربة
  const counts = { ...baseCounts };
  while (jokers > 0) {
    let bestGen: GoodGeneration | null = null;
    let bestGain = -1;
    for (const g of generations) {
      if (blocked[g]) continue;
      const cur = counts[g];
      const gain =
        cur === 1 ? caps.genBonusTwoItems : cur === 2 ? caps.genBonusThreeItems - caps.genBonusTwoItems : cur === 0 ? 50 : 0;
      if (gain > bestGain) {
        bestGain = gain;
        bestGen = g;
      }
    }
    if (!bestGen) break;
    counts[bestGen] += 1;
    jokers -= 1;
  }

  const perGen: GenBonusBreakdown["perGen"] = {
    royal: { count: counts.royal, bonus: 0, blocked: blocked.royal },
    perfumer: { count: counts.perfumer, bonus: 0, blocked: blocked.perfumer },
    traveler: { count: counts.traveler, bonus: 0, blocked: blocked.traveler },
    treasure: { count: counts.treasure, bonus: 0, blocked: blocked.treasure },
  };

  let rawTotal = 0;
  for (const g of generations) {
    if (blocked[g]) {
      perGen[g].bonus = 0;
      continue;
    }
    let b = 0;
    if (counts[g] >= 3) b = caps.genBonusThreeItems;
    else if (counts[g] === 2) b = caps.genBonusTwoItems;
    b = Math.min(b, caps.genBonusPerGenCap);
    perGen[g].bonus = roundTo50(b);
    rawTotal += perGen[g].bonus;
  }

  const totalBonus = Math.min(roundTo50(rawTotal), caps.genBonusTotalPlayerCap);
  return { perGen, totalBonus };
}

function getPhaseDurationSec(phase: GamePhase): number {
  const d = GAME_CONFIG.phaseDurations;
  switch (phase) {
    case "draft":
      return d.draft;
    case "auction":
      return d.auctionPerLot;
    case "inspection":
      return d.inspection;
    case "market_break":
      return d.marketBreak;
    default:
      return 0;
  }
}

export class SouqRoom extends Room<SouqState> {
  maxClients = GAME_CONFIG.maxPlayers;
  private roomCode: string = "";
  private readonly moveLimit = SOUQ_LAYOUT.arenaHalfSize - SOUQ_LAYOUT.playerRadius - 0.15;
  private readonly circles: CircleCollider[] = getCircleColliders();
  private readonly boxes: BoxCollider[] = getBoxColliders();
  private readonly lastMoveAt = new Map<string, number>();

  // بيانات المرحلة الحالية (خادم فقط)
  private readonly draftOptions = new Map<string, SouqGood[]>();
  private readonly draftSelected = new Map<string, SouqGood>();
  private readonly playerInventory = new Map<string, InventoryItem[]>();
  private readonly playerCards = new Map<string, MarketCardId[]>();
  private readonly cardsBoughtRound = new Map<string, number>();
  private readonly armedDiscountByPlayer = new Set<string>();
  private readonly savedSellerPos = new Map<string, { x: number; y: number; z: number; yaw: number }>();

  private auctionLots: AuctionLot[] = [];
  private soldLots: SoldLot[] = [];
  private inspectionDeals: InspectionDeal[] = [];
  private lastLotResult: Record<string, unknown> | null = null;
  private lotTransitionTimer: ReturnType<typeof setTimeout> | null = null;
  private quickGavelUsedOnLot = false;

  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private goodSeq = 1;

  // الفعاليات العشوائية ونظام الرهان
  private scheduledEvents = new Map<number, RandomEventId>();
  private activeEvent: ActiveEventRuntime | null = null;
  private eventTimer: ReturnType<typeof setTimeout> | null = null;
  private eventInterval: ReturnType<typeof setInterval> | null = null;
  private eventBotTimer: ReturnType<typeof setTimeout> | null = null;

  // تاجر تجريبي اختياري 🤖
  private dummyBotTimer: ReturnType<typeof setInterval> | null = null;
  private dummyTargetX = 0;
  private dummyTargetZ = 6;
  private dummyPauseUntil = 0;
  private dummyRetargetAt = 0;

  onCreate(): void {
    this.setState(new SouqState());

    this.roomCode = this.generateUniqueRoomCode();
    this.state.roomCode = this.roomCode;
    registerRoomCode(this.roomCode, this.roomId);
    void this.setMetadata({ roomCode: this.roomCode });

    this.onMessage("toggle_ready", (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || this.state.phase !== "lobby") return;
      player.isReady = !player.isReady;
    });

    this.onMessage("toggle_inspection", (client, payload?: { enabled?: boolean }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.isHost || this.state.phase !== "lobby") return;
      if (typeof payload?.enabled === "boolean") {
        this.state.enableInspectionAndFines = payload.enabled;
      } else {
        this.state.enableInspectionAndFines = !this.state.enableInspectionAndFines;
      }
    });

    this.onMessage("update_name", (client, payload: { name?: string }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || typeof payload?.name !== "string") return;
      const cleanName = payload.name.trim().slice(0, 20);
      if (cleanName.length > 0) {
        player.name = cleanName;
      }
    });

    this.onMessage("move_player", (client, payload: MovePayload) => {
      if (this.state.phase === "lobby") return;
      const player = this.state.players.get(client.sessionId);
      if (!player || player.isBot) return;
      // أثناء عرض بضاعة البائع على المنصة يظل ثابتاً بالوسط
      if (this.state.phase === "auction" && this.state.auctionSellerId === client.sessionId) return;

      const now = Date.now();
      const prevTime = this.lastMoveAt.get(client.sessionId) ?? 0;
      if (now - prevTime < MIN_MOVE_INTERVAL_MS) return;

      if (
        typeof payload?.x !== "number" ||
        typeof payload?.z !== "number" ||
        typeof payload?.facingYaw !== "number" ||
        typeof payload?.speed !== "number" ||
        !Number.isFinite(payload.x) ||
        !Number.isFinite(payload.z) ||
        !Number.isFinite(payload.facingYaw) ||
        !Number.isFinite(payload.speed)
      ) {
        return;
      }

      this.lastMoveAt.set(client.sessionId, now);

      const clampedX = Math.max(-this.moveLimit, Math.min(this.moveLimit, payload.x));
      const clampedZ = Math.max(-this.moveLimit, Math.min(this.moveLimit, payload.z));
      player.x = Math.round(clampedX * 1000) / 1000;
      player.z = Math.round(clampedZ * 1000) / 1000;
      player.y = getGroundHeightAt(player.x, player.z);
      player.facingYaw = Math.round(normalizeAngle(payload.facingYaw) * 1000) / 1000;
      player.speed = Math.max(0, Math.min(SOUQ_LAYOUT.movement.sprintSpeed + 1, payload.speed));
      player.zone = detectZoneAt(player.x, player.z);
    });

    this.onMessage("toggle_dummy_bot", (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.isHost || this.state.phase === "lobby") return;
      if (this.state.players.has(DUMMY_BOT_ID)) {
        this.removeDummyBot();
      } else {
        this.spawnDummyBot();
      }
    });

    this.onMessage("select_draft", (client, payload: { goodId?: string }) => {
      if (this.state.phase !== "draft") return;
      const goodId = typeof payload?.goodId === "string" ? payload.goodId : "";
      const options = this.draftOptions.get(client.sessionId);
      if (!options) return;
      const chosen = options.find((g) => g.id === goodId);
      if (!chosen) return;
      this.draftSelected.set(client.sessionId, chosen);
      const p = this.state.players.get(client.sessionId);
      if (p) p.draftDone = true;
      client.send("draft_confirmed", { goodId: chosen.id });
      this.checkAllDraftDone();
    });

    this.onMessage("place_bid", (client, payload: { amount?: number }) => {
      if (this.state.phase !== "auction") return;
      this.tryBid(client.sessionId, payload?.amount);
    });

    this.onMessage("buy_card", (client, payload: { cardId?: string }) => {
      if (this.state.phase !== "market_break") return;
      const cardId = payload?.cardId as MarketCardId;
      const card = MARKET_CARDS_BY_ID[cardId];
      const player = this.state.players.get(client.sessionId);
      if (!card || !player || player.isBot) return;

      const hand = this.playerCards.get(client.sessionId) ?? [];
      const bought = this.cardsBoughtRound.get(client.sessionId) ?? 0;
      if (bought >= GAME_CONFIG.caps.maxCardPurchasesPerRound) return;
      if (hand.length >= GAME_CONFIG.caps.maxCardsInHand) return;
      if (player.coins < card.price) return;

      player.coins = roundTo50(player.coins - card.price);
      hand.push(cardId);
      this.playerCards.set(client.sessionId, hand);
      this.cardsBoughtRound.set(client.sessionId, bought + 1);
      this.sendPlayerMarketState(client);
    });

    this.onMessage(
      "use_card",
      (client, payload: { cardId?: string; targetGoodId?: string; targetPlayerId?: string }) => {
        const cardId = payload?.cardId as MarketCardId;
        const card = MARKET_CARDS_BY_ID[cardId];
        const player = this.state.players.get(client.sessionId);
        if (!card || !player || player.isBot) return;

        const hand = this.playerCards.get(client.sessionId) ?? [];
        const cardIndex = hand.indexOf(cardId);
        if (cardIndex === -1) return;

        let consumed = false;

        if (this.state.phase === "auction" && this.state.auctionGoodId) {
          const lot = this.auctionLots[this.state.auctionLotIndex];
          if (!lot) return;

          if (cardId === "retreat_card") {
            if (this.state.auctionHighBidderId === client.sessionId) {
              this.state.auctionHighBid = 0;
              this.state.auctionHighBidderId = "";
              if (this.state.phaseEndsAt - Date.now() < AUCTION_EXTEND_MS) {
                this.scheduleLotEnd(AUCTION_EXTEND_MS);
              }
              consumed = true;
            }
          } else if (cardId === "quick_gavel") {
            if (!this.quickGavelUsedOnLot && this.state.phaseEndsAt - Date.now() > 3000) {
              this.quickGavelUsedOnLot = true;
              this.scheduleLotEnd(3000);
              consumed = true;
            }
          } else if (cardId === "auction_discount") {
            if (!this.armedDiscountByPlayer.has(client.sessionId) && this.state.auctionSellerId !== client.sessionId) {
              this.armedDiscountByPlayer.add(client.sessionId);
              client.send("card_reveal", {
                cardId,
                messageAr: "تم تفعيل خصم 25% (بحد أقصى 450) لهذا المزاد!",
                messageEn: "25% discount (max 450) armed for this auction!",
              });
              consumed = true;
            }
          } else if (cardId === "secret_revealer") {
            client.send("card_reveal", {
              cardId,
              goodId: lot.good.id,
              trait2: lot.good.trait2,
            });
            consumed = true;
          } else if (cardId === "master_appraiser") {
            client.send("card_reveal", {
              cardId,
              goodId: lot.good.id,
              realPrice: lot.good.realPrice,
              condition: lot.good.condition,
            });
            consumed = true;
          }
        } else if (this.state.phase === "market_break") {
          const inv = this.playerInventory.get(client.sessionId) ?? [];
          if (cardId === "purify_card") {
            const target = inv.find((i) => i.id === payload?.targetGoodId) ?? inv.find((i) => i.condition === "cursed" || TRAIT2_BY_ID[i.trait2].group === "bad");
            if (target && !target.purified && (target.condition === "cursed" || TRAIT2_BY_ID[target.trait2].group === "bad")) {
              target.purified = true;
              consumed = true;
            }
          } else if (cardId === "golden_seal") {
            const target = inv.find((i) => i.id === payload?.targetGoodId) ?? inv[0];
            if (target && target.sealedBonus === 0) {
              target.sealedBonus = GAME_CONFIG.caps.goldenSealBonus;
              consumed = true;
            }
          } else if (cardId === "warehouse_spy") {
            const rivalId =
              payload?.targetPlayerId && payload.targetPlayerId !== client.sessionId
                ? payload.targetPlayerId
                : Array.from(this.state.players.keys()).find((id) => id !== client.sessionId);
            if (rivalId) {
              const rival = this.state.players.get(rivalId);
              const rivalInv = (this.playerInventory.get(rivalId) ?? []).map((i) => ({
                catalogId: i.catalogId,
                generation: i.generation,
                condition: i.condition,
                trait1: i.trait1,
                trait2: i.trait2,
                realPrice: i.realPrice,
              }));
              client.send("spy_report", {
                rivalId,
                rivalName: rival?.name ?? "?",
                items: rivalInv,
              });
              consumed = true;
            }
          }
        }

        if (consumed) {
          hand.splice(cardIndex, 1);
          this.playerCards.set(client.sessionId, hand);
          this.sendPlayerMarketState(client);
        }
      }
    );

    this.onMessage("sell_item", (client, payload: { goodId?: string }) => {
      if (this.state.phase !== "market_break") return;
      const player = this.state.players.get(client.sessionId);
      if (!player || player.isBot || typeof payload?.goodId !== "string") return;

      const inv = this.playerInventory.get(client.sessionId) ?? [];
      const idx = inv.findIndex((i) => i.id === payload.goodId);
      if (idx === -1) return;

      const item = inv[idx];
      const value = this.evaluateInventoryItem(item, inv, true);
      inv.splice(idx, 1);
      this.playerInventory.set(client.sessionId, inv);

      player.coins = roundTo50(Math.max(0, player.coins + value));
      client.send("sale_confirmed", {
        goodId: item.id,
        catalogId: item.catalogId,
        value,
      });
      this.sendPlayerMarketState(client);
    });

    this.onMessage("market_ready", (client) => {
      if (this.state.phase !== "market_break") return;
      const player = this.state.players.get(client.sessionId);
      if (!player || player.isBot) return;
      player.marketDone = !player.marketDone;
      this.updateMarketReadyCounts();
      if (this.state.marketTotalHumans > 0 && this.state.marketReadyCount >= this.state.marketTotalHumans) {
        this.advancePhase();
      }
    });

    this.onMessage("report_deal", (client, payload: { goodId?: string }) => {
      if (this.state.phase !== "inspection" || !this.state.enableInspectionAndFines) return;
      if (typeof payload?.goodId !== "string") return;
      const reporter = this.state.players.get(client.sessionId);
      const deal = this.inspectionDeals.find((d) => d.goodId === payload.goodId);
      if (!reporter || reporter.isBot || !deal || deal.status !== "pending") return;
      if (deal.sellerId === reporter.sessionId) return;
      if (reporter.coins < GAME_CONFIG.reportFee) return;

      deal.reporterId = reporter.sessionId;
      const seller = this.state.players.get(deal.sellerId);
      const holder = this.state.players.get(deal.buyerId);
      if (isBadDeal(deal.condition, deal.trait2)) {
        deal.status = "report_fraud";
        this.transfer(seller, reporter, GAME_CONFIG.reportSuccessRewardFromSeller);
        this.transfer(seller, holder, GAME_CONFIG.fraudFineFromSellerToHolder);
      } else {
        deal.status = "report_clean";
        reporter.coins = roundTo50(Math.max(0, reporter.coins - GAME_CONFIG.reportFee));
      }
      this.broadcastInspection();
    });

    this.onMessage("skip_phase", (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.isHost) return;
      if (this.state.phase === "lobby" || this.state.phase === "game_over") return;
      this.advancePhase();
    });

    this.onMessage("event_bet", (client, payload: { targetId?: string; amount?: number }) => {
      if (this.state.phase !== "event" || !this.activeEvent || this.activeEvent.stage !== "betting") return;
      const player = this.state.players.get(client.sessionId);
      if (!player || player.isBot) return;
      this.placeEventBet(client.sessionId, String(payload?.targetId || ""), Number(payload?.amount));
    });

    this.onMessage("event_action", (client, payload: { type?: string; box?: number }) => {
      if (this.state.phase !== "event" || !this.activeEvent || this.activeEvent.stage !== "playing") return;
      const player = this.state.players.get(client.sessionId);
      if (!player || player.isBot) return;
      this.handleEventAction(client.sessionId, String(payload?.type || ""), Number(payload?.box));
    });

    this.onMessage("start_game", (client, payload: { devBypassMinPlayers?: boolean }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.isHost || this.state.phase !== "lobby") return;

      const playerCount = this.countRealPlayers();
      const allowBypass = Boolean(payload?.devBypassMinPlayers) && playerCount >= 1;

      if (playerCount < GAME_CONFIG.minPlayers && !allowBypass) {
        client.send("server_error", {
          code: "NOT_ENOUGH_PLAYERS",
          messageAr: `يلزم وجود ${GAME_CONFIG.minPlayers} تجار على الأقل لبدء السوق.`,
          messageEn: `At least ${GAME_CONFIG.minPlayers} merchants are required to open the souq.`,
        });
        return;
      }

      this.resetGameData();
      this.state.players.forEach((p) => {
        if (!p.isBot) {
          p.coins = GAME_CONFIG.startingCoins;
          this.resetPlayerToSpawn(p);
        }
      });

      this.state.round = 1;
      this.pickRandomEventsForMatch();
      void this.lock();
      this.enterPhase("draft");
    });

    this.onMessage("return_to_lobby", (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.isHost) return;
      this.clearAllTimers();
      this.resetGameData();
      this.removeDummyBot();
      this.state.players.forEach((p) => {
        p.coins = GAME_CONFIG.startingCoins;
        this.resetPlayerToSpawn(p);
      });
      this.broadcast("my_draft_options", []);
      this.broadcast("my_market_state", { inventory: [], cards: [], boughtThisRound: 0, genBonus: computeGenBonuses([]) });
      this.broadcast("inspection_state", { deals: [] });
      this.broadcast("game_over_summary", { standings: [] });
      this.broadcast("event_state", { active: false });
      this.state.phase = "lobby";
      this.state.round = 0;
      this.clearPhaseDeadline();
      this.state.marketReadyCount = 0;
      this.state.marketTotalHumans = 0;
      void this.unlock();
    });
  }

  onJoin(client: Client, options: JoinOptions): void {
    const seatIndex = this.findAvailableSeat();
    const player = new PlayerState();
    player.sessionId = client.sessionId;
    player.seatIndex = seatIndex;
    player.color = GAME_CONFIG.merchantColors[seatIndex % GAME_CONFIG.merchantColors.length];
    player.name = this.sanitizePlayerName(options?.name, seatIndex);
    player.isHost = this.countRealPlayers() === 0;
    player.isReady = false;
    player.connected = true;
    player.coins = GAME_CONFIG.startingCoins;
    player.isBot = false;
    this.resetPlayerToSpawn(player);

    this.state.players.set(client.sessionId, player);
  }

  async onLeave(client: Client, consented: boolean): Promise<void> {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    player.connected = false;
    if (this.state.phase === "market_break") this.updateMarketReadyCounts();
    if (this.state.phase === "draft") this.checkAllDraftDone();

    try {
      if (consented) {
        throw new Error("Consented leave");
      }
      await this.allowReconnection(client, 20);
      player.connected = true;
      if (this.state.phase === "auction" && this.state.auctionSellerId === client.sessionId) {
        const curLot = this.auctionLots[this.state.auctionLotIndex];
        if (curLot) {
          client.send("my_selling_lot_secret", {
            goodId: curLot.good.id,
            realPrice: curLot.good.realPrice,
            condition: curLot.good.condition,
            trait2: curLot.good.trait2,
          });
        }
      }
      if (this.state.phase === "inspection") {
        client.send("inspection_state", { deals: this.inspectionPayload() });
      }
      if (this.state.phase === "draft") {
        client.send("my_draft_options", this.draftOptions.get(client.sessionId) ?? []);
      }
      if (this.state.phase !== "lobby") {
        this.sendPlayerMarketState(client);
      }
      if (this.state.phase === "market_break") {
        this.updateMarketReadyCounts();
      }
      if (this.state.phase === "game_over") {
        client.send("game_over_summary", { standings: this.computeStandings() });
      }
      if (this.state.phase === "event") {
        this.sendEventStateToClient(client);
      }
      client.send("phase_timer_sync", {
        remainingMs: Math.max(0, this.state.phaseEndsAt - Date.now()),
      });
    } catch {
      const wasHost = player.isHost;
      this.state.players.delete(client.sessionId);
      this.cleanupRemovedParticipant(client.sessionId);

      const realPlayers = Array.from(this.state.players.values()).filter((p) => !p.isBot);
      if (realPlayers.length === 0) {
        this.clearAllTimers();
        this.removeDummyBot();
      } else {
        if (wasHost) realPlayers[0].isHost = true;
        this.handleActivePhaseAfterRemoval(client.sessionId);
      }
    }
  }

  onDispose(): void {
    this.clearAllTimers();
    this.resetGameData();
    this.removeDummyBot();
    this.lastMoveAt.clear();
    if (this.roomCode) {
      unregisterRoomCode(this.roomCode);
    }
  }

  private cleanupRemovedParticipant(sessionId: string): void {
    this.lastMoveAt.delete(sessionId);
    this.draftOptions.delete(sessionId);
    this.draftSelected.delete(sessionId);
    this.playerInventory.delete(sessionId);
    this.playerCards.delete(sessionId);
    this.cardsBoughtRound.delete(sessionId);
    this.armedDiscountByPlayer.delete(sessionId);
    this.savedSellerPos.delete(sessionId);
  }

  private handleActivePhaseAfterRemoval(removedId: string): void {
    if (this.state.phase === "market_break") {
      this.updateMarketReadyCounts();
      if (this.state.marketTotalHumans > 0 && this.state.marketReadyCount >= this.state.marketTotalHumans) {
        this.advancePhase();
      }
      return;
    }

    if (this.state.phase === "draft") {
      this.checkAllDraftDone();
      return;
    }

    if (this.state.phase === "auction") {
      // إذا كان المغادر هو أعلى مزايد على القطعة الجارية نلغي مزايدته حتى لا يعلّق السعر
      if (this.lotTransitionTimer === null && this.state.auctionHighBidderId === removedId) {
        this.state.auctionHighBid = 0;
        this.state.auctionHighBidderId = "";
      }
      // إذا كان المغادر هو البائع الحالي ولم يزايد أحد بعد ننهي عرضه فوراً بدل انتظار 20 ثانية
      if (
        this.lotTransitionTimer === null &&
        this.state.auctionSellerId === removedId &&
        this.state.auctionHighBid === 0
      ) {
        this.startLot(this.state.auctionLotIndex + 1);
      }
      return;
    }

    if (this.state.phase === "event" && this.activeEvent) {
      const ev = this.activeEvent;
      ev.bets.delete(removedId);

      if (ev.stage === "result") return;

      if (ev.mode === "1v1" && ev.contestants.includes(removedId)) {
        const survivorId = ev.contestants.find((id) => id !== removedId && this.state.players.has(id)) || "";
        if (ev.stage === "betting") {
          // إعادة الرهانات عند انسحاب أحد المتسابقين قبل بدء التحدي لمنع التعليق أو الاستغلال
          ev.bets.forEach((bet, bettorId) => {
            const bettor = this.state.players.get(bettorId);
            if (bettor) bettor.coins = roundTo50(bettor.coins + bet.amount);
          });
          ev.bets.clear();
          this.finishEvent(
            "",
            "غادر أحد المتسابقين قبل بدء التحدي وأُعيدت الرهانات.",
            "A contestant left before the duel started; bets were refunded."
          );
        } else if (survivorId) {
          const winName = this.state.players.get(survivorId)?.name ?? "?";
          this.finishEvent(
            survivorId,
            `فاز ${winName} لانسحاب المنافس!`,
            `${winName} wins by opponent forfeit!`
          );
        } else {
          this.finishEvent("", "انتهت الفعالية لمغادرة المتسابقين.", "Event ended as contestants left.");
        }
      } else {
        this.broadcastEventState();
      }
    }
  }

  private clearAllTimers(): void {
    this.clearPhaseTimer();
    if (this.lotTransitionTimer !== null) {
      clearTimeout(this.lotTransitionTimer);
      this.lotTransitionTimer = null;
    }
    this.clearEventTimers();
  }

  private clearEventTimers(): void {
    if (this.eventTimer !== null) {
      clearTimeout(this.eventTimer);
      this.eventTimer = null;
    }
    if (this.eventInterval !== null) {
      clearInterval(this.eventInterval);
      this.eventInterval = null;
    }
    if (this.eventBotTimer !== null) {
      clearTimeout(this.eventBotTimer);
      this.eventBotTimer = null;
    }
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private setPhaseDeadline(ms: number): number {
    const cleanMs = Math.max(0, Math.round(ms));
    const now = Date.now();
    this.state.phaseEndsAt = now + cleanMs;
    this.state.phaseRemainingMs = cleanMs;
    this.state.phaseDeadlineSeq += 1;
    return this.state.phaseEndsAt;
  }

  private clearPhaseDeadline(): void {
    this.state.phaseEndsAt = 0;
    this.state.phaseRemainingMs = 0;
    this.state.phaseDeadlineSeq += 1;
  }

  private resetGameData(): void {
    this.draftOptions.clear();
    this.draftSelected.clear();
    this.playerInventory.clear();
    this.playerCards.clear();
    this.cardsBoughtRound.clear();
    this.armedDiscountByPlayer.clear();
    this.savedSellerPos.clear();
    this.auctionLots = [];
    this.soldLots = [];
    this.inspectionDeals = [];
    this.lastLotResult = null;
    this.scheduledEvents.clear();
    this.activeEvent = null;
    this.resetAuctionState();
    this.state.players.forEach((p) => {
      p.draftDone = false;
      p.marketDone = false;
    });
  }

  private enterPhase(phase: GamePhase): void {
    this.clearAllTimers();
    this.restoreAllSellers();
    this.state.phase = phase;

    if (phase !== "auction") {
      this.resetAuctionState();
    }

    if (phase === "event") {
      const eventId = this.scheduledEvents.get(this.state.round);
      if (!eventId) {
        this.enterPhase("draft");
        return;
      }
      this.scheduledEvents.delete(this.state.round);
      this.startRandomEvent(eventId);
      return;
    } else {
      this.activeEvent = null;
      this.broadcast("event_state", { active: false });
    }

    if (phase === "draft") {
      this.soldLots = [];
      this.inspectionDeals = [];
      this.dealDraftOptionsToAll();
    }

    if (phase === "auction") {
      this.finalizeDraftSelections();
      this.startAuction();
      return;
    }

    if (phase === "inspection") {
      if (!this.state.enableInspectionAndFines) {
        this.enterPhase("market_break");
        return;
      }
      this.startInspection();
    } else if (this.inspectionDeals.length > 0) {
      this.inspectionDeals = [];
      this.broadcast("inspection_state", { deals: [] });
    }

    if (phase === "market_break") {
      this.cardsBoughtRound.clear();
      this.state.players.forEach((p) => {
        p.marketDone = false;
      });
      this.updateMarketReadyCounts();
      this.broadcastMarketStates();
    }

    if (phase === "game_over") {
      this.clearPhaseDeadline();
      this.broadcast("game_over_summary", { standings: this.computeStandings() });
      return;
    }

    if (phase === "lobby") {
      this.clearPhaseDeadline();
      return;
    }

    const durationSec = getPhaseDurationSec(phase);
    this.setPhaseDeadline(durationSec * 1000);
    this.phaseTimer = setTimeout(() => {
      this.advancePhase();
    }, durationSec * 1000);
  }

  private advancePhase(): void {
    switch (this.state.phase) {
      case "event":
        this.activeEvent = null;
        this.broadcast("event_state", { active: false });
        this.enterPhase("draft");
        break;
      case "draft":
        this.enterPhase("auction");
        break;
      case "auction":
        if (this.state.enableInspectionAndFines) {
          this.enterPhase("inspection");
        } else {
          this.enterPhase("market_break");
        }
        break;
      case "inspection":
        this.enterPhase("market_break");
        break;
      case "market_break":
        this.applyEndOfRoundTraits();
        if (this.state.round < GAME_CONFIG.totalRounds) {
          this.state.round += 1;
          if (this.scheduledEvents.has(this.state.round)) {
            this.enterPhase("event");
          } else {
            this.enterPhase("draft");
          }
        } else {
          this.enterPhase("game_over");
        }
        break;
      default:
        break;
    }
  }

  // ===== الفعاليات العشوائية ونظام الرهان =====
  private pickRandomEventsForMatch(): void {
    this.scheduledEvents.clear();
    const rounds = [...GAME_CONFIG.events.allowedRounds];
    const events = [...GAME_CONFIG.events.allIds];

    for (let i = rounds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rounds[i], rounds[j]] = [rounds[j], rounds[i]];
    }
    for (let i = events.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [events[i], events[j]] = [events[j], events[i]];
    }

    const count = Math.min(GAME_CONFIG.events.eventsPerMatch, rounds.length, events.length);
    for (let i = 0; i < count; i++) {
      this.scheduledEvents.set(rounds[i], events[i]);
    }
  }

  private startRandomEvent(requestedId: RandomEventId): void {
    const allIds = Array.from(this.state.players.keys());
    let eventId: RandomEventId = requestedId;
    if (RANDOM_EVENTS_META[eventId].mode === "1v1" && allIds.length < 2) {
      eventId = "reverse_auction";
    }

    const meta = RANDOM_EVENTS_META[eventId];
    let contestants: string[] = [];
    if (meta.mode === "1v1") {
      const shuffled = [...allIds];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      contestants = shuffled.slice(0, 2);
    } else {
      contestants = [...allIds];
    }

    const tier5Pool = GOODS_CATALOG.filter((g) => g.tier === 5);
    const reverseCat = tier5Pool[Math.floor(Math.random() * tier5Pool.length)] ?? GOODS_CATALOG[0];

    const endsAt = this.setPhaseDeadline(GAME_CONFIG.events.bettingDurationSec * 1000);

    this.activeEvent = {
      eventId,
      mode: meta.mode,
      stage: "betting",
      endsAt,
      contestants,
      bets: new Map(),
      scaleStartedAt: 0,
      scaleDurationMs: GAME_CONFIG.events.sensitiveScaleClimbMs,
      scaleLocks: new Map(),
      vaultRound: 1,
      vaultHiderId: contestants[0] ?? "",
      vaultGuesserId: contestants[1] ?? "",
      vaultScores: new Map(contestants.map((id) => [id, 0])),
      vaultHiddenBox: null,
      vaultPhase: "hide",
      vaultLastHit: null,
      reversePrice: GAME_CONFIG.events.reverseAuctionStartPrice,
      reverseCatalogId: reverseCat.id,
      reverseBuyerId: "",
      reverseBotBuyAtPrice: roundTo50(1000 + Math.random() * 450),
      winnerId: "",
      summaryAr: "",
      summaryEn: "",
      payouts: [],
    };

    this.broadcastEventState();
    this.scheduleBotBet();

    this.eventTimer = setTimeout(() => {
      this.beginEventPlaying();
    }, GAME_CONFIG.events.bettingDurationSec * 1000);
  }

  private placeEventBet(sessionId: string, targetId: string, rawAmount: number): void {
    const ev = this.activeEvent;
    if (!ev || ev.stage !== "betting") return;
    if (ev.bets.has(sessionId)) return;

    const player = this.state.players.get(sessionId);
    if (!player) return;

    const validAmounts: readonly number[] = GAME_CONFIG.events.betOptions;
    const amount = roundTo50(rawAmount);
    if (!validAmounts.includes(amount) || amount > GAME_CONFIG.events.maxBet) return;
    if (player.coins < amount) return;

    // الشرط الأهم: في 1 ضد 1 المتسابق لا يمكنه الرهان إلا على نفسه فقط
    if (ev.mode === "1v1") {
      if (!ev.contestants.includes(targetId)) return;
      if (ev.contestants.includes(sessionId) && targetId !== sessionId) return;
    } else {
      if (!this.state.players.has(targetId)) return;
    }

    player.coins = roundTo50(Math.max(0, player.coins - amount));
    ev.bets.set(sessionId, { targetId, amount });
    this.broadcastEventState();
  }

  private scheduleBotBet(): void {
    const bot = this.state.players.get(DUMMY_BOT_ID);
    const ev = this.activeEvent;
    if (!bot || !ev || ev.stage !== "betting") return;

    this.eventBotTimer = setTimeout(() => {
      if (!this.activeEvent || this.activeEvent.stage !== "betting") return;
      const b = this.state.players.get(DUMMY_BOT_ID);
      if (!b) return;
      const affordable = GAME_CONFIG.events.betOptions.filter((amt) => amt <= b.coins);
      if (affordable.length === 0) return;
      const amt = affordable[Math.floor(Math.random() * affordable.length)];

      let targetId = DUMMY_BOT_ID;
      if (this.activeEvent.mode === "1v1") {
        if (this.activeEvent.contestants.includes(DUMMY_BOT_ID)) {
          targetId = DUMMY_BOT_ID;
        } else {
          targetId =
            this.activeEvent.contestants[
              Math.floor(Math.random() * this.activeEvent.contestants.length)
            ];
        }
      } else {
        const ids = Array.from(this.state.players.keys());
        targetId = ids[Math.floor(Math.random() * ids.length)];
      }
      this.placeEventBet(DUMMY_BOT_ID, targetId, amt);
    }, 1800 + Math.random() * 1400);
  }

  private beginEventPlaying(): void {
    const ev = this.activeEvent;
    if (!ev || ev.stage !== "betting") return;
    this.clearEventTimers();
    ev.stage = "playing";

    if (ev.eventId === "sensitive_scale") {
      ev.scaleStartedAt = Date.now();
      ev.scaleDurationMs = GAME_CONFIG.events.sensitiveScaleClimbMs;
      const totalMs = ev.scaleDurationMs + GAME_CONFIG.events.sensitiveScaleGraceMs;
      ev.endsAt = this.setPhaseDeadline(totalMs);
      this.broadcastEventState();

      if (ev.contestants.includes(DUMMY_BOT_ID)) {
        const botTargetVal = 84 + Math.random() * 19; // قد يصيب قريباً من 100 أو يتعداها قليلاً
        const botDelay = Math.max(800, Math.round((botTargetVal / 100) * ev.scaleDurationMs));
        this.eventBotTimer = setTimeout(() => {
          this.handleEventAction(DUMMY_BOT_ID, "scale_lock", 0);
        }, botDelay);
      }

      this.eventTimer = setTimeout(() => {
        this.resolveSensitiveScale();
      }, totalMs);
      return;
    }

    if (ev.eventId === "liars_vault") {
      this.startVaultSubRound();
      return;
    }

    // reverse_auction
    const durMs = GAME_CONFIG.events.reverseAuctionDurationSec * 1000;
    ev.endsAt = this.setPhaseDeadline(durMs);
    this.broadcastEventState();

    this.eventInterval = setInterval(() => {
      const cur = this.activeEvent;
      if (!cur || cur.stage !== "playing" || cur.eventId !== "reverse_auction") return;
      cur.reversePrice = Math.max(
        GAME_CONFIG.events.reverseAuctionMinPrice,
        roundTo50(cur.reversePrice - GAME_CONFIG.events.reverseAuctionStep)
      );
      this.broadcastEventState();

      const bot = this.state.players.get(DUMMY_BOT_ID);
      if (bot && cur.reversePrice <= cur.reverseBotBuyAtPrice && bot.coins >= cur.reversePrice) {
        this.handleEventAction(DUMMY_BOT_ID, "reverse_buy", 0);
      }
    }, GAME_CONFIG.events.reverseAuctionTickMs);

    this.eventTimer = setTimeout(() => {
      const cur = this.activeEvent;
      if (!cur || cur.stage !== "playing" || cur.eventId !== "reverse_auction") return;
      this.finishEvent("", "انتهى المزاد المقلوب دون مشترٍ!", "Reverse Auction ended with no buyer!");
    }, durMs);
  }

  private startVaultSubRound(): void {
    const ev = this.activeEvent;
    if (!ev || ev.eventId !== "liars_vault") return;
    this.clearEventTimers();
    ev.vaultPhase = "hide";
    ev.vaultHiddenBox = null;
    ev.vaultLastHit = null;
    ev.vaultHiderId = ev.contestants[(ev.vaultRound - 1) % 2];
    ev.vaultGuesserId = ev.contestants[ev.vaultRound % 2];
    const stepMs = GAME_CONFIG.events.liarsVaultStepSec * 1000;
    ev.endsAt = this.setPhaseDeadline(stepMs);
    this.broadcastEventState();

    if (ev.vaultHiderId === DUMMY_BOT_ID) {
      this.eventBotTimer = setTimeout(() => {
        this.handleEventAction(DUMMY_BOT_ID, "vault_hide", Math.floor(Math.random() * 3));
      }, 1200 + Math.random() * 800);
    }

    this.eventTimer = setTimeout(() => {
      if (this.activeEvent === ev && ev.stage === "playing" && ev.vaultPhase === "hide") {
        this.handleEventAction(ev.vaultHiderId, "vault_hide", Math.floor(Math.random() * 3));
      }
    }, stepMs);
  }

  private handleEventAction(sessionId: string, type: string, box: number): void {
    const ev = this.activeEvent;
    if (!ev || ev.stage !== "playing") return;

    if (ev.eventId === "sensitive_scale" && type === "scale_lock") {
      if (!ev.contestants.includes(sessionId) || ev.scaleLocks.has(sessionId)) return;
      const elapsed = Math.max(0, Date.now() - ev.scaleStartedAt);
      const val = Math.round((elapsed / ev.scaleDurationMs) * 100);
      ev.scaleLocks.set(sessionId, val);
      this.broadcastEventState();
      if (ev.contestants.every((id) => ev.scaleLocks.has(id))) {
        this.resolveSensitiveScale();
      }
      return;
    }

    if (ev.eventId === "liars_vault") {
      const cleanBox = Math.max(0, Math.min(2, Math.floor(Number.isFinite(box) ? box : 0)));
      if (type === "vault_hide" && ev.vaultPhase === "hide" && sessionId === ev.vaultHiderId) {
        this.clearEventTimers();
        ev.vaultHiddenBox = cleanBox;
        ev.vaultPhase = "guess";
        const stepMs = GAME_CONFIG.events.liarsVaultStepSec * 1000;
        ev.endsAt = this.setPhaseDeadline(stepMs);
        this.broadcastEventState();

        if (ev.vaultGuesserId === DUMMY_BOT_ID) {
          this.eventBotTimer = setTimeout(() => {
            this.handleEventAction(DUMMY_BOT_ID, "vault_guess", Math.floor(Math.random() * 3));
          }, 1200 + Math.random() * 800);
        }

        this.eventTimer = setTimeout(() => {
          if (this.activeEvent === ev && ev.stage === "playing" && ev.vaultPhase === "guess") {
            this.handleEventAction(ev.vaultGuesserId, "vault_guess", Math.floor(Math.random() * 3));
          }
        }, stepMs);
        return;
      }

      if (type === "vault_guess" && ev.vaultPhase === "guess" && sessionId === ev.vaultGuesserId) {
        this.clearEventTimers();
        const hit = cleanBox === ev.vaultHiddenBox;
        ev.vaultLastHit = hit;
        ev.vaultPhase = "reveal";
        const scorer = hit ? ev.vaultGuesserId : ev.vaultHiderId;
        ev.vaultScores.set(scorer, (ev.vaultScores.get(scorer) ?? 0) + 1);
        ev.endsAt = this.setPhaseDeadline(GAME_CONFIG.events.liarsVaultRevealMs);
        this.broadcastEventState();

        this.eventTimer = setTimeout(() => {
          const cur = this.activeEvent;
          if (!cur || cur.eventId !== "liars_vault") return;
          const [a, b] = cur.contestants;
          const scoreA = cur.vaultScores.get(a) ?? 0;
          const scoreB = cur.vaultScores.get(b) ?? 0;
          if (
            scoreA >= GAME_CONFIG.events.liarsVaultWinsNeeded ||
            scoreB >= GAME_CONFIG.events.liarsVaultWinsNeeded ||
            cur.vaultRound >= GAME_CONFIG.events.liarsVaultMaxRounds
          ) {
            const winnerId = scoreA >= scoreB ? a : b;
            const winName = this.state.players.get(winnerId)?.name ?? "?";
            this.finishEvent(
              winnerId,
              `فاز ${winName} في خزنة الكذّاب (${scoreA} - ${scoreB})!`,
              `${winName} won Liar's Vault (${scoreA} - ${scoreB})!`
            );
          } else {
            cur.vaultRound += 1;
            this.startVaultSubRound();
          }
        }, GAME_CONFIG.events.liarsVaultRevealMs);
        return;
      }
    }

    if (ev.eventId === "reverse_auction" && type === "reverse_buy") {
      const buyer = this.state.players.get(sessionId);
      if (!buyer || buyer.coins < ev.reversePrice) return;
      this.clearEventTimers();
      buyer.coins = roundTo50(Math.max(0, buyer.coins - ev.reversePrice));
      ev.reverseBuyerId = sessionId;

      const cat = GOODS_CATALOG.find((g) => g.id === ev.reverseCatalogId) ?? GOODS_CATALOG[0];
      const basePrice = randomPriceInBand(Math.max(cat.minPrice, 1450), Math.min(cat.maxPrice, 1800));
      const inv = this.playerInventory.get(sessionId) ?? [];
      inv.push({
        id: `rev_${this.state.round}_${this.goodSeq++}`,
        catalogId: cat.id,
        generation: cat.generation,
        basePrice,
        condition: "normal",
        trait1: "steady_demand",
        trait2: "plain_item",
        realPrice: computeRealPrice(basePrice, "normal"),
        boughtRound: this.state.round,
        boughtPrice: ev.reversePrice,
        purified: false,
        sealedBonus: 0,
        accumulatedYield: 0,
        accumulatedDecay: 0,
      });
      this.playerInventory.set(sessionId, inv);

      this.finishEvent(
        sessionId,
        `اشترى ${buyer.name} البضاعة النادرة بسعر ${ev.reversePrice}!`,
        `${buyer.name} bought the rare item for ${ev.reversePrice}!`
      );
    }
  }

  private resolveSensitiveScale(): void {
    const ev = this.activeEvent;
    if (!ev || ev.stage !== "playing" || ev.eventId !== "sensitive_scale") return;
    this.clearEventTimers();

    const [a, b] = ev.contestants;
    const valA = ev.scaleLocks.get(a) ?? 999;
    const valB = ev.scaleLocks.get(b) ?? 999;
    const okA = valA <= 100;
    const okB = valB <= 100;

    let winnerId = "";
    if (okA && !okB) winnerId = a;
    else if (okB && !okA) winnerId = b;
    else if (okA && okB) {
      winnerId = Math.abs(100 - valA) <= Math.abs(100 - valB) ? a : b;
    }

    const fmt = (v: number) => (v > 500 ? "—" : `${v}`);
    const nameA = this.state.players.get(a)?.name ?? "?";
    const nameB = this.state.players.get(b)?.name ?? "?";
    const winName = winnerId ? this.state.players.get(winnerId)?.name ?? "?" : "";

    if (winnerId) {
      this.finishEvent(
        winnerId,
        `فاز ${winName}! (${nameA}: ${fmt(valA)} | ${nameB}: ${fmt(valB)})`,
        `${winName} wins! (${nameA}: ${fmt(valA)} | ${nameB}: ${fmt(valB)})`
      );
    } else {
      this.finishEvent(
        "",
        `تجاوز الاثنان 100! (${nameA}: ${fmt(valA)} | ${nameB}: ${fmt(valB)})`,
        `Both busted over 100! (${nameA}: ${fmt(valA)} | ${nameB}: ${fmt(valB)})`
      );
    }
  }

  private finishEvent(winnerId: string, summaryAr: string, summaryEn: string): void {
    const ev = this.activeEvent;
    if (!ev) return;
    this.clearEventTimers();
    ev.stage = "result";
    ev.winnerId = winnerId;
    ev.summaryAr = summaryAr;
    ev.summaryEn = summaryEn;
    ev.payouts = [];

    if (winnerId) {
      ev.bets.forEach((bet, bettorId) => {
        if (bet.targetId === winnerId) {
          const p = this.state.players.get(bettorId);
          const reward = roundTo50(bet.amount * 2);
          if (p) {
            p.coins = roundTo50(p.coins + reward);
            ev.payouts.push({ sessionId: bettorId, delta: reward });
          }
        }
      });
    }

    ev.endsAt = this.setPhaseDeadline(GAME_CONFIG.events.resultDurationMs);
    this.broadcastEventState();

    this.eventTimer = setTimeout(() => {
      if (this.state.phase === "event") {
        this.advancePhase();
      }
    }, GAME_CONFIG.events.resultDurationMs);
  }

  private buildEventPayloadFor(sessionId: string): Record<string, unknown> {
    const ev = this.activeEvent;
    if (!ev) return { active: false };
    const betsObj: Record<string, { targetId: string; amount: number }> = {};
    ev.bets.forEach((v, k) => {
      betsObj[k] = v;
    });
    const scoresObj: Record<string, number> = {};
    ev.vaultScores.forEach((v, k) => {
      scoresObj[k] = v;
    });
    const locksObj: Record<string, number> = {};
    if (ev.stage === "result") {
      ev.scaleLocks.forEach((v, k) => {
        locksObj[k] = v;
      });
    }
    const canSeeHiddenBox =
      ev.vaultPhase === "reveal" || ev.stage === "result" || sessionId === ev.vaultHiderId;

    return {
      active: true,
      eventId: ev.eventId,
      mode: ev.mode,
      stage: ev.stage,
      endsAt: ev.endsAt,
      contestants: ev.contestants,
      bets: betsObj,
      scaleStartedAt: ev.scaleStartedAt,
      scaleElapsedMs:
        ev.stage === "playing" && ev.eventId === "sensitive_scale" && ev.scaleStartedAt > 0
          ? Math.max(0, Date.now() - ev.scaleStartedAt)
          : 0,
      scaleDurationMs: ev.scaleDurationMs,
      scaleLockedIds: Array.from(ev.scaleLocks.keys()),
      scaleLocks: locksObj,
      vaultRound: ev.vaultRound,
      vaultHiderId: ev.vaultHiderId,
      vaultGuesserId: ev.vaultGuesserId,
      vaultScores: scoresObj,
      vaultHiddenBox: canSeeHiddenBox ? ev.vaultHiddenBox : null,
      vaultPhase: ev.vaultPhase,
      vaultLastHit: ev.vaultLastHit,
      reversePrice: ev.reversePrice,
      reverseCatalogId: ev.reverseCatalogId,
      reverseBuyerId: ev.reverseBuyerId,
      winnerId: ev.winnerId,
      summaryAr: ev.summaryAr,
      summaryEn: ev.summaryEn,
      payouts: ev.payouts,
    };
  }

  private sendEventStateToClient(client: Client): void {
    client.send("event_state", this.buildEventPayloadFor(client.sessionId));
  }

  private broadcastEventState(): void {
    for (const c of this.clients) {
      c.send("event_state", this.buildEventPayloadFor(c.sessionId));
    }
  }

  // ===== اختيار البضاعة (Draft) =====
  private generateGoodForRound(round: number, excludeIds: Set<string>): SouqGood {
    const cat = pickCatalogItemForRound(round, excludeIds);
    excludeIds.add(cat.id);
    const basePrice = randomPriceInBand(cat.minPrice, cat.maxPrice);
    const condition = pickCondition();
    const trait1 = pickTrait1();
    const trait2 = pickTrait2();
    const realPrice = computeRealPrice(basePrice, condition);
    return {
      id: `g_${round}_${this.goodSeq++}`,
      catalogId: cat.id,
      generation: cat.generation,
      basePrice,
      condition,
      trait1,
      trait2,
      realPrice,
    };
  }

  private dealDraftOptionsToAll(): void {
    this.draftOptions.clear();
    this.draftSelected.clear();

    this.state.players.forEach((player, sessionId) => {
      player.draftDone = false;
      const exclude = new Set<string>();
      const opts: SouqGood[] = [];
      for (let i = 0; i < GAME_CONFIG.draftOptionsPerPlayer; i++) {
        opts.push(this.generateGoodForRound(this.state.round, exclude));
      }
      this.draftOptions.set(sessionId, opts);

      if (player.isBot) {
        const pick = opts[Math.floor(Math.random() * opts.length)];
        this.draftSelected.set(sessionId, pick);
        player.draftDone = true;
      } else {
        const client = this.clients.find((c) => c.sessionId === sessionId);
        client?.send("my_draft_options", opts);
      }
    });
  }

  private checkAllDraftDone(): void {
    const humans = Array.from(this.state.players.values()).filter((p) => !p.isBot && p.connected);
    if (humans.length > 0 && humans.every((p) => p.draftDone)) {
      this.advancePhase();
    }
  }

  private finalizeDraftSelections(): void {
    this.state.players.forEach((_p, sessionId) => {
      if (!this.draftSelected.has(sessionId)) {
        const opts = this.draftOptions.get(sessionId);
        if (opts && opts.length > 0) {
          this.draftSelected.set(sessionId, opts[0]);
        }
      }
    });
  }

  // ===== المزاد العلني (Auction) =====
  private resetAuctionState(): void {
    const s = this.state;
    s.auctionLotIndex = 0;
    s.auctionLotCount = 0;
    s.auctionGoodId = "";
    s.auctionCatalogId = "";
    s.auctionSellerId = "";
    s.auctionGeneration = "";
    s.auctionTrait1 = "";
    s.auctionBasePrice = 0;
    s.auctionHighBid = 0;
    s.auctionHighBidderId = "";
    s.auctionExtensionsUsed = 0;
    this.quickGavelUsedOnLot = false;
  }

  private placeSellerOnStage(sellerId: string): void {
    this.restoreAllSellers();
    const seller = this.state.players.get(sellerId);
    if (!seller) return;
    this.savedSellerPos.set(sellerId, {
      x: seller.x,
      y: seller.y,
      z: seller.z,
      yaw: seller.facingYaw,
    });
    seller.x = SOUQ_LAYOUT.stage.x;
    seller.z = SOUQ_LAYOUT.stage.z + 1.15;
    seller.y = getGroundHeightAt(seller.x, seller.z);
    seller.facingYaw = 0;
    seller.speed = 0;
    seller.zone = "stage";
  }

  private restoreAllSellers(): void {
    this.savedSellerPos.forEach((pos, sessionId) => {
      const p = this.state.players.get(sessionId);
      if (!p) return;
      p.x = pos.x;
      p.y = pos.y;
      p.z = pos.z;
      p.facingYaw = pos.yaw;
      p.zone = detectZoneAt(p.x, p.z);
    });
    this.savedSellerPos.clear();
  }

  private startAuction(): void {
    const lots: AuctionLot[] = [];
    this.draftSelected.forEach((good, sellerId) => {
      if (this.state.players.has(sellerId)) {
        lots.push({ good, sellerId });
      }
    });
    // خلط عشوائي لترتيب البائعين
    for (let i = lots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lots[i], lots[j]] = [lots[j], lots[i]];
    }
    this.auctionLots = lots;
    this.state.auctionLotCount = lots.length;
    this.startLot(0);
  }

  private startLot(index: number): void {
    this.clearPhaseTimer();
    this.armedDiscountByPlayer.clear();
    this.quickGavelUsedOnLot = false;
    let nextIdx = index;
    while (nextIdx < this.auctionLots.length && !this.state.players.has(this.auctionLots[nextIdx].sellerId)) {
      nextIdx++;
    }
    const lot = this.auctionLots[nextIdx];
    if (!lot) {
      this.restoreAllSellers();
      this.advancePhase();
      return;
    }
    this.placeSellerOnStage(lot.sellerId);
    const s = this.state;
    s.auctionLotIndex = nextIdx;
    s.auctionGoodId = lot.good.id;
    s.auctionCatalogId = lot.good.catalogId;
    s.auctionSellerId = lot.sellerId;
    s.auctionGeneration = lot.good.generation;
    s.auctionTrait1 = lot.good.trait1;
    s.auctionBasePrice = lot.good.basePrice;
    s.auctionHighBid = 0;
    s.auctionHighBidderId = "";
    s.auctionExtensionsUsed = 0;

    // إرسال تفاصيل البضاعة السرية للبائع وحده
    const sellerClient = this.clients.find((c) => c.sessionId === lot.sellerId);
    sellerClient?.send("my_selling_lot_secret", {
      goodId: lot.good.id,
      realPrice: lot.good.realPrice,
      condition: lot.good.condition,
      trait2: lot.good.trait2,
    });

    this.scheduleLotEnd(GAME_CONFIG.phaseDurations.auctionPerLot * 1000);
  }

  private scheduleLotEnd(ms: number): void {
    this.clearPhaseTimer();
    this.setPhaseDeadline(ms);
    this.phaseTimer = setTimeout(() => this.endLot(), ms);
  }

  private endLot(): void {
    this.clearPhaseTimer();
    const index = this.state.auctionLotIndex;
    const lot = this.auctionLots[index];
    if (lot) {
      const buyer = this.state.players.get(this.state.auctionHighBidderId);
      const seller = this.state.players.get(lot.sellerId);
      const price = roundTo50(this.state.auctionHighBid);

      let paidPrice = 0;
      let discountUsed = 0;
      let immediateDelta = 0;
      let estimatedSaleValue = lot.good.realPrice;

      if (buyer && price > 0) {
        if (this.armedDiscountByPlayer.has(buyer.sessionId)) {
          discountUsed = computeAuctionDiscount(price);
        }
        paidPrice = Math.max(0, roundTo50(price - discountUsed));
        buyer.coins = roundTo50(Math.max(0, buyer.coins - paidPrice));
        if (seller) seller.coins = roundTo50(seller.coins + price);

        // أثر فوري عند الشراء: عربون بركة (+50) أو ضريبة خفية (-150)
        if (lot.good.trait1 === "baraka_deposit") {
          buyer.coins = roundTo50(buyer.coins + 50);
          immediateDelta += 50;
        }
        if (lot.good.trait2 === "hidden_tax") {
          buyer.coins = roundTo50(Math.max(0, buyer.coins - 150));
          immediateDelta -= 150;
        }

        const inv = this.playerInventory.get(buyer.sessionId) ?? [];
        const purchasedItem: InventoryItem = {
          ...lot.good,
          boughtRound: this.state.round,
          boughtPrice: paidPrice,
          purified: false,
          sealedBonus: 0,
          accumulatedYield: 0,
          accumulatedDecay: 0,
        };
        inv.push(purchasedItem);
        estimatedSaleValue = this.evaluateInventoryItem(purchasedItem, inv, true);
        this.playerInventory.set(buyer.sessionId, inv);
        this.soldLots.push({ ...lot, buyerId: buyer.sessionId, price, paidPrice });
      }

      const profitLoss =
        buyer && price > 0
          ? roundTo50(estimatedSaleValue - paidPrice + immediateDelta)
          : 0;

      const result = {
        goodId: lot.good.id,
        catalogId: lot.good.catalogId,
        generation: lot.good.generation,
        sellerId: lot.sellerId,
        buyerId: buyer && price > 0 ? buyer.sessionId : "",
        price: buyer && price > 0 ? price : 0,
        paidPrice,
        discountUsed,
        basePrice: lot.good.basePrice,
        realPrice: lot.good.realPrice,
        condition: lot.good.condition,
        trait1: lot.good.trait1,
        trait2: lot.good.trait2,
        profitLoss,
        immediateDelta,
      };
      this.lastLotResult = result;
      this.broadcast("lot_result", result);
    }

    // مهلة كشف سريعة في وجه جميع اللاعبين قبل القطعة التالية
    this.clearPhaseDeadline();
    this.lotTransitionTimer = setTimeout(() => {
      this.lotTransitionTimer = null;
      if (this.state.phase === "auction") {
        this.startLot(index + 1);
      }
    }, 3800);
  }

  private tryBid(bidderId: string, rawAmount: unknown): void {
    const s = this.state;
    const bidder = s.players.get(bidderId);
    if (!bidder || !s.auctionGoodId || this.lotTransitionTimer !== null) return;
    if (typeof rawAmount !== "number" || !Number.isFinite(rawAmount)) return;
    const amount = roundTo50(rawAmount);
    if (bidderId === s.auctionSellerId || bidderId === s.auctionHighBidderId) return;

    const openingBid = Math.max(GAME_CONFIG.auctionMinBidIncrement, roundTo50(s.auctionBasePrice * 0.5));
    const minBid =
      s.auctionHighBid === 0
        ? openingBid
        : s.auctionHighBid + GAME_CONFIG.auctionMinBidIncrement;
    if (amount < minBid) return;
    if (amount > bidder.coins) return;

    s.auctionHighBid = amount;
    s.auctionHighBidderId = bidderId;

    // تمديد +3 ثوانٍ عند المزايدة في آخر 3 ثوانٍ (حد أقصى 5 تمديدات)
    if (
      !this.quickGavelUsedOnLot &&
      s.phaseEndsAt - Date.now() <= AUCTION_EXTEND_MS &&
      s.auctionExtensionsUsed < GAME_CONFIG.phaseDurations.auctionMaxExtensions
    ) {
      s.auctionExtensionsUsed += 1;
      this.scheduleLotEnd(AUCTION_EXTEND_MS);
    }
  }

  private stepBotAuction(bot: PlayerState): void {
    if (this.state.phase !== "auction" || !this.state.auctionGoodId || this.lotTransitionTimer !== null) return;
    if (this.state.auctionSellerId === bot.sessionId || this.state.auctionHighBidderId === bot.sessionId) return;
    if (Math.random() > 0.04) return;

    const targetMax = roundTo50(this.state.auctionBasePrice * (0.85 + Math.random() * 0.3));
    const openingBid = Math.max(GAME_CONFIG.auctionMinBidIncrement, roundTo50(this.state.auctionBasePrice * 0.5));
    const inc = Math.random() < 0.7 ? 50 : 100;
    const next = this.state.auctionHighBid === 0 ? openingBid : roundTo50(this.state.auctionHighBid + inc);
    if (next <= targetMax && next <= bot.coins) {
      this.tryBid(bot.sessionId, next);
    }
  }

  // ===== التفتيش الاختياري والمحتسب =====
  private transfer(from: PlayerState | undefined, to: PlayerState | undefined, amount: number): void {
    const clean = roundTo50(amount);
    const pay = Math.max(0, Math.min(clean, from?.coins ?? 0));
    if (from) from.coins = roundTo50(Math.max(0, from.coins - pay));
    if (to) to.coins = roundTo50(to.coins + pay);
  }

  private startInspection(): void {
    this.inspectionDeals = this.soldLots.map((l) => ({
      goodId: l.good.id,
      catalogId: l.good.catalogId,
      generation: l.good.generation,
      sellerId: l.sellerId,
      buyerId: l.buyerId,
      price: l.price,
      condition: l.good.condition,
      trait2: l.good.trait2,
      status: "pending" as DealStatus,
      reporterId: "",
    }));
    const pool = [...this.inspectionDeals];
    for (let i = 0; i < GAME_CONFIG.inspectorRandomChecksPerRound && pool.length > 0; i++) {
      const deal = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      if (isBadDeal(deal.condition, deal.trait2)) {
        deal.status = "checked_fraud";
        this.transfer(
          this.state.players.get(deal.sellerId),
          this.state.players.get(deal.buyerId),
          GAME_CONFIG.fraudFineFromSellerToHolder
        );
      } else {
        deal.status = "checked_clean";
      }
    }
    this.broadcastInspection();
  }

  private inspectionPayload() {
    return this.inspectionDeals.map(({ condition: _c, trait2: _t2, ...pub }) => pub);
  }

  private broadcastInspection(): void {
    this.broadcast("inspection_state", { deals: this.inspectionPayload() });
  }

  // ===== مرحلة البيع والبطايق (Market Break) =====
  private evaluateInventoryItem(item: InventoryItem, allItems: InventoryItem[], isMarketSale: boolean): number {
    const othersSameGen = allItems.filter((o) => o.id !== item.id && o.generation === item.generation).length;
    const gb = computeGenBonuses(allItems);
    const completedItsGen = !gb.perGen[item.generation].blocked && gb.perGen[item.generation].count >= 2;
    return computeItemValue({
      basePrice: item.basePrice,
      condition: item.condition,
      trait1: item.trait1,
      trait2: item.trait2,
      boughtRound: item.boughtRound,
      currentRound: this.state.round,
      isMarketSale,
      sameGenOtherCount: othersSameGen,
      completedItsGen,
      sealedBonus: item.sealedBonus,
      accumulatedYield: item.accumulatedYield,
      accumulatedDecay: item.accumulatedDecay,
      purified: item.purified,
    });
  }

  private sendPlayerMarketState(client: Client): void {
    const inv = this.playerInventory.get(client.sessionId) ?? [];
    const cards = this.playerCards.get(client.sessionId) ?? [];
    const boughtThisRound = this.cardsBoughtRound.get(client.sessionId) ?? 0;
    const genBonus = computeGenBonuses(inv);
    const enriched = inv.map((item) => ({
      ...item,
      saleValue: this.evaluateInventoryItem(item, inv, true),
    }));
    client.send("my_market_state", {
      inventory: enriched,
      cards,
      boughtThisRound,
      genBonus,
    });
  }

  private broadcastMarketStates(): void {
    for (const client of this.clients) {
      this.sendPlayerMarketState(client);
    }
  }

  private updateMarketReadyCounts(): void {
    const humans = Array.from(this.state.players.values()).filter((p) => !p.isBot && p.connected);
    this.state.marketTotalHumans = humans.length;
    this.state.marketReadyCount = humans.filter((p) => p.marketDone).length;
  }

  private applyEndOfRoundTraits(): void {
    const { caps } = GAME_CONFIG;
    this.state.players.forEach((player, sessionId) => {
      const inv = this.playerInventory.get(sessionId) ?? [];
      let roundYieldForPlayer = 0;

      for (const item of inv) {
        const effTrait2 = item.purified && TRAIT2_BY_ID[item.trait2].group === "bad" ? "plain_item" : item.trait2;
        if (effTrait2 === "profit_yield" && item.accumulatedYield < caps.profitYieldItemCap && roundYieldForPlayer < caps.profitYieldPlayerRoundCap) {
          const add = Math.min(
            caps.profitYieldPerRound,
            caps.profitYieldItemCap - item.accumulatedYield,
            caps.profitYieldPlayerRoundCap - roundYieldForPlayer
          );
          const rAdd = roundTo50(add);
          if (rAdd > 0) {
            item.accumulatedYield += rAdd;
            roundYieldForPlayer += rAdd;
            player.coins = roundTo50(player.coins + rAdd);
          }
        }
        if (effTrait2 === "perishable" && item.trait1 !== "sturdy_pack") {
          const nextDecay = Math.max(caps.perishableItemCap, item.accumulatedDecay + caps.perishablePerRound);
          item.accumulatedDecay = roundTo50(nextDecay);
        }
      }
    });
  }

  private computeStandings(): PlayerStandingsRow[] {
    const rows: PlayerStandingsRow[] = [];
    this.state.players.forEach((p, sessionId) => {
      const inv = this.playerInventory.get(sessionId) ?? [];
      let invValue = 0;
      for (const item of inv) {
        invValue += this.evaluateInventoryItem(item, inv, false);
      }
      const gb = computeGenBonuses(inv);
      const cash = roundTo50(p.coins);
      const inventoryValue = roundTo50(invValue);
      const genBonus = roundTo50(gb.totalBonus);
      rows.push({
        sessionId,
        name: p.name,
        color: p.color,
        cash,
        inventoryValue,
        genBonus,
        totalWealth: roundTo50(cash + inventoryValue + genBonus),
        itemCount: inv.length,
        isBot: p.isBot,
      });
    });
    rows.sort((a, b) => b.totalWealth - a.totalWealth);
    return rows;
  }

  // ===== مساعدات عامة + التاجر التجريبي =====
  private countRealPlayers(): number {
    let count = 0;
    this.state.players.forEach((p) => {
      if (!p.isBot) count++;
    });
    return count;
  }

  private resetPlayerToSpawn(player: PlayerState): void {
    const spawn = SOUQ_LAYOUT.spawnPoints[player.seatIndex % SOUQ_LAYOUT.spawnPoints.length];
    player.x = spawn.x;
    player.z = spawn.z;
    player.y = getGroundHeightAt(spawn.x, spawn.z);
    player.facingYaw = spawn.yaw + Math.PI;
    player.speed = 0;
    player.zone = detectZoneAt(spawn.x, spawn.z);
  }

  private spawnDummyBot(): void {
    if (this.state.players.has(DUMMY_BOT_ID)) return;
    if (this.state.players.size >= GAME_CONFIG.maxPlayers) return;

    const seatIndex = this.findAvailableSeat();
    const bot = new PlayerState();
    bot.sessionId = DUMMY_BOT_ID;
    bot.seatIndex = seatIndex;
    bot.color = GAME_CONFIG.merchantColors[seatIndex % GAME_CONFIG.merchantColors.length];
    bot.name = "تاجر تجريبي";
    bot.isHost = false;
    bot.isReady = true;
    bot.connected = true;
    bot.coins = GAME_CONFIG.startingCoins;
    bot.isBot = true;
    this.resetPlayerToSpawn(bot);
    this.state.players.set(DUMMY_BOT_ID, bot);

    if (this.state.phase === "draft" && !this.draftSelected.has(DUMMY_BOT_ID)) {
      const exclude = new Set<string>();
      const opts = [
        this.generateGoodForRound(this.state.round, exclude),
        this.generateGoodForRound(this.state.round, exclude),
        this.generateGoodForRound(this.state.round, exclude),
      ];
      this.draftOptions.set(DUMMY_BOT_ID, opts);
      this.draftSelected.set(DUMMY_BOT_ID, opts[0]);
      bot.draftDone = true;
    }

    this.pickNextDummyTarget();
    this.dummyBotTimer = setInterval(() => this.stepDummyBot(), DUMMY_BOT_TICK_MS);
  }

  private removeDummyBot(): void {
    if (this.dummyBotTimer !== null) {
      clearInterval(this.dummyBotTimer);
      this.dummyBotTimer = null;
    }
    const hadBot = this.state.players.has(DUMMY_BOT_ID);
    if (hadBot) {
      this.state.players.delete(DUMMY_BOT_ID);
    }
    this.cleanupRemovedParticipant(DUMMY_BOT_ID);
    if (hadBot && this.state.phase !== "lobby" && this.countRealPlayers() > 0) {
      this.handleActivePhaseAfterRemoval(DUMMY_BOT_ID);
    }
  }

  private pickNextDummyTarget(): void {
    const range = Math.max(4, this.moveLimit - 2.4);
    for (let attempt = 0; attempt < 20; attempt++) {
      const x = (Math.random() * 2 - 1) * range;
      const z = (Math.random() * 2 - 1) * range;
      if (!this.isInsideObstacle(x, z, SOUQ_LAYOUT.playerRadius + 0.6)) {
        this.dummyTargetX = x;
        this.dummyTargetZ = z;
        this.dummyRetargetAt = Date.now() + 6500;
        return;
      }
    }
    this.dummyTargetX = 0;
    this.dummyTargetZ = 6.2;
    this.dummyRetargetAt = Date.now() + 5000;
  }

  private isInsideObstacle(x: number, z: number, pad: number): boolean {
    for (const c of this.circles) {
      const dx = x - c.x;
      const dz = z - c.z;
      const minDist = c.radius + pad;
      if (dx * dx + dz * dz < minDist * minDist) return true;
    }
    for (const b of this.boxes) {
      if (Math.abs(x - b.x) < b.halfX + pad && Math.abs(z - b.z) < b.halfZ + pad) {
        return true;
      }
    }
    return false;
  }

  private stepDummyBot(): void {
    const bot = this.state.players.get(DUMMY_BOT_ID);
    if (!bot || this.state.phase === "lobby") {
      this.removeDummyBot();
      return;
    }

    this.stepBotAuction(bot);

    // إذا كان البوت هو البائع على المنصة لا يتحرك
    if (this.state.phase === "auction" && this.state.auctionSellerId === DUMMY_BOT_ID) {
      bot.speed = 0;
      return;
    }

    const now = Date.now();
    if (now < this.dummyPauseUntil) {
      bot.speed = 0;
      return;
    }

    const dx = this.dummyTargetX - bot.x;
    const dz = this.dummyTargetZ - bot.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.55 || now >= this.dummyRetargetAt) {
      bot.speed = 0;
      this.dummyPauseUntil = now + 700 + Math.random() * 900;
      this.pickNextDummyTarget();
      return;
    }

    const dt = DUMMY_BOT_TICK_MS / 1000;
    const step = Math.min(dist, DUMMY_BOT_SPEED * dt);
    let nextX = bot.x + (dx / dist) * step;
    let nextZ = bot.z + (dz / dist) * step;

    nextX = Math.max(-this.moveLimit, Math.min(this.moveLimit, nextX));
    nextZ = Math.max(-this.moveLimit, Math.min(this.moveLimit, nextZ));

    const pRadius = SOUQ_LAYOUT.playerRadius;
    for (const circle of this.circles) {
      const cdx = nextX - circle.x;
      const cdz = nextZ - circle.z;
      const minDist = circle.radius + pRadius;
      const distSq = cdx * cdx + cdz * cdz;
      if (distSq < minDist * minDist) {
        const d = Math.sqrt(distSq) || 0.001;
        nextX = circle.x + (cdx / d) * minDist;
        nextZ = circle.z + (cdz / d) * minDist;
      }
    }
    for (const box of this.boxes) {
      const closestX = Math.max(box.x - box.halfX, Math.min(nextX, box.x + box.halfX));
      const closestZ = Math.max(box.z - box.halfZ, Math.min(nextZ, box.z + box.halfZ));
      const bdx = nextX - closestX;
      const bdz = nextZ - closestZ;
      const distSq = bdx * bdx + bdz * bdz;
      if (distSq < pRadius * pRadius) {
        const d = Math.sqrt(distSq) || 0.001;
        nextX = closestX + (bdx / d) * pRadius;
        nextZ = closestZ + (bdz / d) * pRadius;
      }
    }

    const moveDx = nextX - bot.x;
    const moveDz = nextZ - bot.z;
    const actualSpeed = Math.hypot(moveDx, moveDz) / dt;

    bot.x = Math.round(Math.max(-this.moveLimit, Math.min(this.moveLimit, nextX)) * 1000) / 1000;
    bot.z = Math.round(Math.max(-this.moveLimit, Math.min(this.moveLimit, nextZ)) * 1000) / 1000;
    bot.y = getGroundHeightAt(bot.x, bot.z);
    bot.speed = Math.round(actualSpeed * 100) / 100;
    if (actualSpeed > 0.2) {
      bot.facingYaw = Math.round(Math.atan2(moveDx, moveDz) * 1000) / 1000;
    }
    bot.zone = detectZoneAt(bot.x, bot.z);
  }

  private findAvailableSeat(): number {
    const usedSeats = new Set<number>();
    this.state.players.forEach((p) => usedSeats.add(p.seatIndex));
    for (let i = 0; i < GAME_CONFIG.maxPlayers; i++) {
      if (!usedSeats.has(i)) return i;
    }
    return this.state.players.size;
  }

  private sanitizePlayerName(raw: string | undefined, seatIndex: number): string {
    const cleaned = (raw ?? "").trim().slice(0, 20);
    if (cleaned.length > 0) return cleaned;
    return `تاجر #${seatIndex + 1}`;
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      const candidate = generateRoomCode(GAME_CONFIG.roomCodeLength);
      if (!hasRoomCode(candidate)) {
        return candidate;
      }
    }
    return generateRoomCode(GAME_CONFIG.roomCodeLength);
  }
}
