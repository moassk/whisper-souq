import { Schema, MapSchema, type } from "@colyseus/schema";
import { GAME_CONFIG, GamePhase, ZoneId } from "../../../shared/src";

export class PlayerState extends Schema {
  @type("string") sessionId: string = "";
  @type("string") name: string = "";
  @type("number") seatIndex: number = 0;
  @type("string") color: string = GAME_CONFIG.merchantColors[0];
  @type("boolean") isHost: boolean = false;
  @type("boolean") isReady: boolean = false;
  @type("boolean") connected: boolean = true;
  @type("number") coins: number = GAME_CONFIG.startingCoins;
  @type("number") x: number = 0;
  @type("number") y: number = 0;
  @type("number") z: number = 0;
  @type("number") facingYaw: number = 0;
  @type("number") speed: number = 0;
  @type("string") zone: ZoneId = "plaza";
  @type("boolean") isBot: boolean = false;
  @type("boolean") marketDone: boolean = false;
  @type("boolean") draftDone: boolean = false;
}

export class SouqState extends Schema {
  @type("string") roomCode: string = "";
  @type("string") phase: GamePhase = "lobby";
  @type("number") round: number = 0;
  @type("number") phaseEndsAt: number = 0;
  @type("number") phaseRemainingMs: number = 0;
  @type("number") phaseDeadlineSeq: number = 0;
  @type("boolean") enableInspectionAndFines: boolean = GAME_CONFIG.enableInspectionAndFinesDefault;
  // المزاد العلني: معلومات البضاعة الظاهرة للجميع فقط (الأسرار لا تُزامَن هنا)
  @type("number") auctionLotIndex: number = 0;
  @type("number") auctionLotCount: number = 0;
  @type("string") auctionGoodId: string = "";
  @type("string") auctionCatalogId: string = "";
  @type("string") auctionSellerId: string = "";
  @type("string") auctionGeneration: string = "";
  @type("string") auctionTrait1: string = "";
  @type("number") auctionBasePrice: number = 0;
  @type("number") auctionHighBid: number = 0;
  @type("string") auctionHighBidderId: string = "";
  @type("number") auctionExtensionsUsed: number = 0;
  @type("number") marketReadyCount: number = 0;
  @type("number") marketTotalHumans: number = 0;
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
}
