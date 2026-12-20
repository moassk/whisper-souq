export type GoodGeneration = "royal" | "perfumer" | "traveler" | "treasure";
export type GoodCategory = GoodGeneration;
export type ItemCondition = "normal" | "flawed" | "treasure" | "cursed";
export type HiddenMark = ItemCondition;
export type DeclaredGrade = "excellent" | "good" | "plain";

export type Trait1Id =
  | "steady_demand"
  | "light_cargo"
  | "sturdy_pack"
  | "hot_now"
  | "set_friendly"
  | "odd_season"
  | "even_night"
  | "baraka_deposit";

export type Trait2Group = "good" | "bad" | "neutral";

export type Trait2Id =
  | "authentic_antique"
  | "hidden_gem"
  | "profit_yield"
  | "gen_joker"
  | "gold_magnet"
  | "sultan_wanted"
  | "counterfeit"
  | "perishable"
  | "set_breaker"
  | "hidden_tax"
  | "plain_item"
  | "small_tip";

export type MarketCardId =
  | "warehouse_spy"
  | "retreat_card"
  | "quick_gavel"
  | "auction_discount"
  | "purify_card"
  | "golden_seal"
  | "secret_revealer"
  | "master_appraiser";

export type GamePhase =
  | "lobby"
  | "event"
  | "draft"
  | "auction"
  | "inspection"
  | "market_break"
  | "game_over";

export type RandomEventId = "sensitive_scale" | "liars_vault" | "reverse_auction";

export interface RandomEventMeta {
  id: RandomEventId;
  mode: "1v1" | "ffa";
  icon: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
}

export const RANDOM_EVENTS_META: Record<RandomEventId, RandomEventMeta> = {
  sensitive_scale: {
    id: "sensitive_scale",
    mode: "1v1",
    icon: "⚖️",
    nameAr: "الميزان الحساس",
    nameEn: "Sensitive Scale",
    descAr: "العدّاد يصعد لـ 100 ويختفي بعد 50! ثبّت أقرب رقم لـ 100 دون تجاوزها.",
    descEn: "Counter climbs to 100 and hides after 50! Lock closest to 100 without busting.",
  },
  liars_vault: {
    id: "liars_vault",
    mode: "1v1",
    icon: "🧰",
    nameAr: "خزنة الكذّاب",
    nameEn: "Liar's Vault",
    descAr: "3 جولات خاطفة (5 ثوانٍ): واحد يخفي الجوهرة والآخر يكشفها. من يجمع نقطتين يفوز!",
    descEn: "3 rapid rounds (5s each): hide the gem in 1 of 3 boxes. First to 2 points wins!",
  },
  reverse_auction: {
    id: "reverse_auction",
    mode: "ffa",
    icon: "📉",
    nameAr: "المزاد المقلوب",
    nameEn: "Reverse Auction",
    descAr: "يبدأ السعر من 2200 وينزل 100 كل ثانية! أول تاجر يضغط «أشتري!» يفوز بها.",
    descEn: "Starts at 2200 and drops 100 every second! First merchant to Buy! wins it.",
  },
};

export interface GoodCatalogItem {
  id: string;
  generation: GoodGeneration;
  tier: 1 | 2 | 3 | 4 | 5;
  nameAr: string;
  nameEn: string;
  minPrice: number;
  maxPrice: number;
  icon: string;
}

export interface TraitDef<TId extends string> {
  id: TId;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
}

export interface Trait2Def extends TraitDef<Trait2Id> {
  group: Trait2Group;
}

export interface MarketCardDef {
  id: MarketCardId;
  price: number;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  icon: string;
  timing: "pre_bid" | "auction" | "market" | "any";
}

export interface PriceTierBand {
  tier: 1 | 2 | 3 | 4 | 5;
  minPrice: number;
  maxPrice: number;
}

/** قاعدة مضاعفات الـ 50 الإلزامية */
export function roundTo50(n: number): number {
  return Math.round(n / 50) * 50;
}

export function clamp50(n: number, min: number, max: number): number {
  const r = roundTo50(n);
  return Math.max(roundTo50(min), Math.min(roundTo50(max), r));
}

export const GENERATION_META: Record<
  GoodGeneration,
  { nameAr: string; nameEn: string; icon: string; color: string }
> = {
  royal: { nameAr: "الجيل الملكي", nameEn: "Royal", icon: "👑", color: "#E9C46A" },
  perfumer: { nameAr: "جيل العطّارين", nameEn: "Perfumers", icon: "🧴", color: "#2A9D8F" },
  traveler: { nameAr: "جيل الرحّالة", nameEn: "Travelers", icon: "🧭", color: "#6FA8DC" },
  treasure: { nameAr: "جيل الكنوز", nameEn: "Treasures", icon: "💎", color: "#E76F51" },
};

export const PRICE_TIERS: PriceTierBand[] = [
  { tier: 1, minPrice: 150, maxPrice: 350 },
  { tier: 2, minPrice: 400, maxPrice: 650 },
  { tier: 3, minPrice: 700, maxPrice: 950 },
  { tier: 4, minPrice: 1000, maxPrice: 1400 },
  { tier: 5, minPrice: 1450, maxPrice: 2000 },
];

export const GOODS_CATALOG: GoodCatalogItem[] = [
  // الجيل الملكي
  { id: "royal_1", generation: "royal", tier: 1, nameAr: "خاتم الوالي", nameEn: "Governor's Ring", minPrice: 150, maxPrice: 350, icon: "💍" },
  { id: "royal_2", generation: "royal", tier: 2, nameAr: "سيف مذهّب", nameEn: "Gilded Sword", minPrice: 400, maxPrice: 650, icon: "⚔️" },
  { id: "royal_3", generation: "royal", tier: 3, nameAr: "عباءة القصر", nameEn: "Palace Cloak", minPrice: 700, maxPrice: 950, icon: "🧥" },
  { id: "royal_4", generation: "royal", tier: 4, nameAr: "صندوق الخزينة", nameEn: "Treasury Chest", minPrice: 1000, maxPrice: 1400, icon: "🧰" },
  { id: "royal_5", generation: "royal", tier: 5, nameAr: "تاج الواحة", nameEn: "Crown of Oasis", minPrice: 1450, maxPrice: 2000, icon: "👑" },

  // جيل العطّارين
  { id: "perfumer_1", generation: "perfumer", tier: 1, nameAr: "قرنفل بري", nameEn: "Wild Cloves", minPrice: 150, maxPrice: 350, icon: "🌿" },
  { id: "perfumer_2", generation: "perfumer", tier: 2, nameAr: "زعفران أحمر", nameEn: "Red Saffron", minPrice: 400, maxPrice: 650, icon: "🌺" },
  { id: "perfumer_3", generation: "perfumer", tier: 3, nameAr: "دهن عود قديم", nameEn: "Aged Oud Oil", minPrice: 700, maxPrice: 950, icon: "🪵" },
  { id: "perfumer_4", generation: "perfumer", tier: 4, nameAr: "عنبر أزرق", nameEn: "Blue Ambergris", minPrice: 1000, maxPrice: 1400, icon: "🫙" },
  { id: "perfumer_5", generation: "perfumer", tier: 5, nameAr: "قارورة المسك النادر", nameEn: "Rare Musk Vial", minPrice: 1450, maxPrice: 2000, icon: "🧴" },

  // جيل الرحّالة
  { id: "traveler_1", generation: "traveler", tier: 1, nameAr: "بوصلة نحاسية", nameEn: "Brass Compass", minPrice: 150, maxPrice: 350, icon: "🧭" },
  { id: "traveler_2", generation: "traveler", tier: 2, nameAr: "خريطة القوافل", nameEn: "Caravan Map", minPrice: 400, maxPrice: 650, icon: "🗺️" },
  { id: "traveler_3", generation: "traveler", tier: 3, nameAr: "إسطرلاب فضي", nameEn: "Silver Astrolabe", minPrice: 700, maxPrice: 950, icon: "⚙️" },
  { id: "traveler_4", generation: "traveler", tier: 4, nameAr: "منظار النجوم", nameEn: "Star Spyglass", minPrice: 1000, maxPrice: 1400, icon: "🔭" },
  { id: "traveler_5", generation: "traveler", tier: 5, nameAr: "مخطوطة الطريق المفقود", nameEn: "Lost Road Codex", minPrice: 1450, maxPrice: 2000, icon: "📜" },

  // جيل الكنوز
  { id: "treasure_1", generation: "treasure", tier: 1, nameAr: "حرير دمشقي", nameEn: "Damask Silk", minPrice: 150, maxPrice: 350, icon: "🧵" },
  { id: "treasure_2", generation: "treasure", tier: 2, nameAr: "سجادة القمر", nameEn: "Moon Rug", minPrice: 400, maxPrice: 650, icon: "🧶" },
  { id: "treasure_3", generation: "treasure", tier: 3, nameAr: "زمردة الليل", nameEn: "Night Emerald", minPrice: 700, maxPrice: 950, icon: "💚" },
  { id: "treasure_4", generation: "treasure", tier: 4, nameAr: "ياقوتة الصحراء", nameEn: "Desert Ruby", minPrice: 1000, maxPrice: 1400, icon: "❤️" },
  { id: "treasure_5", generation: "treasure", tier: 5, nameAr: "لؤلؤة الخليج الكبرى", nameEn: "Grand Gulf Pearl", minPrice: 1450, maxPrice: 2000, icon: "🦪" },
];

export const GOODS_BY_ID: Record<string, GoodCatalogItem> = Object.fromEntries(
  GOODS_CATALOG.map((item) => [item.id, item])
);

export const TRAIT1_LIST: TraitDef<Trait1Id>[] = [
  { id: "steady_demand", nameAr: "طلب مستقر", nameEn: "Steady Demand", descAr: "+50 عند البيع", descEn: "+50 on sale" },
  { id: "light_cargo", nameAr: "خفيفة الحمل", nameEn: "Light Cargo", descAr: "+50 عند البيع", descEn: "+50 on sale" },
  { id: "sturdy_pack", nameAr: "تغليف متين", nameEn: "Sturdy Pack", descAr: "تحمي من التلف", descEn: "Blocks decay" },
  { id: "hot_now", nameAr: "مطلوبة فوراً", nameEn: "Hot Demand", descAr: "+100 إذا انباعت بنفس الجولة", descEn: "+100 if sold same round" },
  { id: "set_friendly", nameAr: "مناسبة للمجموعات", nameEn: "Set Friendly", descAr: "+100 عند تقفيل جيلها", descEn: "+100 when completing gen" },
  { id: "odd_season", nameAr: "موسمية فردية", nameEn: "Odd Season", descAr: "+100 بالجولة 1/3/5", descEn: "+100 in rounds 1/3/5" },
  { id: "even_night", nameAr: "تجارة ليلية زوجية", nameEn: "Even Night", descAr: "+100 بالجولة 2/4", descEn: "+100 in rounds 2/4" },
  { id: "baraka_deposit", nameAr: "عربون بركة", nameEn: "Blessing Deposit", descAr: "+50 كاش فور الشراء", descEn: "+50 cash on purchase" },
];

export const TRAIT1_BY_ID: Record<Trait1Id, TraitDef<Trait1Id>> = Object.fromEntries(
  TRAIT1_LIST.map((t) => [t.id, t])
) as Record<Trait1Id, TraitDef<Trait1Id>>;

export const TRAIT2_LIST: Trait2Def[] = [
  // كويسة مرة (45% — 6 ميزات)
  { id: "authentic_antique", group: "good", nameAr: "أثرية أصلية", nameEn: "Authentic Antique", descAr: "+50% من الأساسي (أقصى +450)", descEn: "+50% base (max +450)" },
  { id: "hidden_gem", group: "good", nameAr: "جوهرة مخفية", nameEn: "Hidden Gem", descAr: "+500 عند البيع", descEn: "+500 on sale" },
  { id: "profit_yield", group: "good", nameAr: "مُدرّة للربح", nameEn: "Profit Yield", descAr: "+200 نهاية كل جولة (أقصى +600)", descEn: "+200 each round end (max +600)" },
  { id: "gen_joker", group: "good", nameAr: "جوكر الأجيال", nameEn: "Generation Joker", descAr: "تُحسب لأي جيل لتقفيل البونص", descEn: "Wildcard for any generation bonus" },
  { id: "gold_magnet", group: "good", nameAr: "مغناطيس الذهب", nameEn: "Gold Magnet", descAr: "+250 لكل قطعة أخرى من نفس الجيل (أقصى +500)", descEn: "+250 per same-gen item (max +500)" },
  { id: "sultan_wanted", group: "good", nameAr: "مطلوبة للسلطان", nameEn: "Sultan's Request", descAr: "+400 عند بيعها في مرحلة البيع", descEn: "+400 when sold in Market Break" },

  // سيئة مرة (45% — 4 ميزات)
  { id: "counterfeit", group: "bad", nameAr: "مقلّدة", nameEn: "Counterfeit", descAr: "-50% من الأساسي (-100 إلى -700)", descEn: "-50% base (-100 to -700)" },
  { id: "perishable", group: "bad", nameAr: "قابلة للتلف", nameEn: "Perishable", descAr: "-150 كل جولة (أقصى -450)", descEn: "-150 per round (max -450)" },
  { id: "set_breaker", group: "bad", nameAr: "مخرّبة الجيل", nameEn: "Set Breaker", descAr: "تلغي بونص جيلها طالما في المخزن", descEn: "Cancels its generation bonus while held" },
  { id: "hidden_tax", group: "bad", nameAr: "ضريبة خفية", nameEn: "Hidden Tax", descAr: "-150 كاش فور الشراء", descEn: "-150 cash on purchase" },

  // عادية نادرة (10% — ميزتان)
  { id: "plain_item", group: "neutral", nameAr: "سليمة بلا مفاجآت", nameEn: "Clean & Plain", descAr: "بلا تعديل (0)", descEn: "No modifier (0)" },
  { id: "small_tip", group: "neutral", nameAr: "إكرامية بسيطة", nameEn: "Small Tip", descAr: "+100 عند البيع", descEn: "+100 on sale" },
];

export const TRAIT2_BY_ID: Record<Trait2Id, Trait2Def> = Object.fromEntries(
  TRAIT2_LIST.map((t) => [t.id, t])
) as Record<Trait2Id, Trait2Def>;

export const MARKET_CARDS: MarketCardDef[] = [
  { id: "warehouse_spy", price: 150, icon: "🕵️", timing: "market", nameAr: "جاسوس المخزن", nameEn: "Warehouse Spy", descAr: "يكشف تفاصيل مخزون منافس", descEn: "Reveals a rival's inventory details" },
  { id: "retreat_card", price: 150, icon: "↩️", timing: "auction", nameAr: "بطاقة الانسحاب", nameEn: "Retreat Card", descAr: "تلغي آخر مزايدة لك في المزاد", descEn: "Cancels your highest bid on current lot" },
  { id: "quick_gavel", price: 200, icon: "⚡", timing: "auction", nameAr: "المطرقة السريعة", nameEn: "Quick Gavel", descAr: "تقفل عدّاد المزاد إلى 3 ثوانٍ", descEn: "Drops auction timer to 3 seconds" },
  { id: "auction_discount", price: 250, icon: "🏷️", timing: "auction", nameAr: "خصم المزاد", nameEn: "Auction Discount", descAr: "خصم 25% عند الشراء (أقصى 450)", descEn: "25% off purchase (max 450)" },
  { id: "purify_card", price: 250, icon: "✨", timing: "market", nameAr: "بطاقة التطهير", nameEn: "Purify Card", descAr: "تزيل اللعنة أو الميزة الثانية السيئة", descEn: "Removes curse or bad 2nd trait" },
  { id: "golden_seal", price: 300, icon: "🏵️", timing: "market", nameAr: "الختم الذهبي", nameEn: "Golden Seal", descAr: "+450 لقطعة واحدة (ضمن سقف +800)", descEn: "+450 on one item (within +800 cap)" },
  { id: "secret_revealer", price: 300, icon: "🔮", timing: "auction", nameAr: "كاشف السر", nameEn: "Secret Revealer", descAr: "يكشف الميزة الثانية قبل المزايدة", descEn: "Reveals hidden 2nd trait during auction" },
  { id: "master_appraiser", price: 350, icon: "🔍", timing: "auction", nameAr: "خبير التثمين", nameEn: "Master Appraiser", descAr: "يكشف السعر الحقيقي والحالة", descEn: "Reveals true price and condition" },
];

export const MARKET_CARDS_BY_ID: Record<MarketCardId, MarketCardDef> = Object.fromEntries(
  MARKET_CARDS.map((c) => [c.id, c])
) as Record<MarketCardId, MarketCardDef>;

export const CONDITION_META: Record<
  ItemCondition,
  { nameAr: string; nameEn: string; icon: string }
> = {
  normal: { nameAr: "عادي", nameEn: "Normal", icon: "⚪" },
  flawed: { nameAr: "معيب", nameEn: "Flawed", icon: "🟠" },
  treasure: { nameAr: "كنز", nameEn: "Treasure", icon: "✨" },
  cursed: { nameAr: "ملعون", nameEn: "Cursed", icon: "☠️" },
};

export const GAME_CONFIG = {
  // إعدادات الغرفة واللاعبين
  minPlayers: 3,
  maxPlayers: 6,
  roomCodeLength: 5,
  roomCodeAlphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ",

  // زر الصالة الواحد للتفتيش والمحتسب والغرامات
  enableInspectionAndFinesDefault: false,

  // الاقتصاد والجولات (كل الأرقام بمضاعفات 50)
  startingCoins: 2000,
  totalRounds: 5,
  draftOptionsPerPlayer: 3,

  // أزمنة المراحل بالثواني
  phaseDurations: {
    draft: 30,
    auctionPerLot: 20,
    auctionExtendSec: 3,
    auctionMaxExtensions: 5,
    inspection: 18,
    marketBreak: 60,
  },

  // المزاد العلني
  auctionMinBidIncrement: 50,
  auctionBidIncrements: [50, 100] as const,

  // الفعاليات العشوائية ونظام الرهان (كل الأرقام بمضاعفات 50)
  events: {
    allowedRounds: [2, 3, 4, 5] as const,
    eventsPerMatch: 2,
    allIds: ["sensitive_scale", "liars_vault", "reverse_auction"] as RandomEventId[],
    bettingDurationSec: 8,
    betOptions: [100, 200, 300] as const,
    maxBet: 300,
    sensitiveScaleClimbMs: 6000,
    sensitiveScaleGraceMs: 1500,
    liarsVaultStepSec: 5,
    liarsVaultMaxRounds: 3,
    liarsVaultWinsNeeded: 2,
    liarsVaultRevealMs: 1500,
    reverseAuctionStartPrice: 2200,
    reverseAuctionMinPrice: 200,
    reverseAuctionStep: 100,
    reverseAuctionTickMs: 1000,
    reverseAuctionDurationSec: 20,
    resultDurationMs: 3600,
  },

  // توزيع فئات الأسعار حسب الجولة (مجموع كل جدول = 100)
  tierWeightsRound1: { 1: 25, 2: 45, 3: 30, 4: 0, 5: 0 } as Record<1 | 2 | 3 | 4 | 5, number>,
  tierWeightsLaterRounds: { 1: 15, 2: 25, 3: 30, 4: 20, 5: 10 } as Record<1 | 2 | 3 | 4 | 5, number>,

  // احتمالات حالة القطعة (المجموع = 1.0)
  conditionProbabilities: {
    normal: 0.5,
    flawed: 0.2,
    treasure: 0.15,
    cursed: 0.15,
  } as Record<ItemCondition, number>,

  // احتمالات مجموعة الميزة الثانية (المجموع = 1.0)
  trait2GroupProbabilities: {
    good: 0.45,
    bad: 0.45,
    neutral: 0.1,
  } as Record<Trait2Group, number>,

  // السقوف العامة
  caps: {
    maxPositiveAdjustOnItem: 800,
    maxItemFinalValue: 3000,
    minSaleValue: 0,
    minCursedLiquidationValue: -350,
    flawedMinDelta: -350,
    flawedMaxDelta: -100,
    treasureMinDelta: 150,
    treasureMaxDelta: 350,
    cursedFixedDelta: -350,
    antiqueMaxBonus: 450,
    counterfeitMinDelta: -700,
    counterfeitMaxDelta: -100,
    profitYieldPerRound: 200,
    profitYieldItemCap: 600,
    profitYieldPlayerRoundCap: 400,
    perishablePerRound: -150,
    perishableItemCap: -450,
    goldMagnetPerOther: 250,
    goldMagnetItemCap: 500,
    genBonusTwoItems: 300,
    genBonusThreeItems: 900,
    genBonusPerGenCap: 900,
    genBonusTotalPlayerCap: 1800,
    discountRate: 0.25,
    discountMaxAmount: 450,
    goldenSealBonus: 450,
    maxCardsInHand: 2,
    maxCardPurchasesPerRound: 2,
  },

  // المحتسب والتبليغ (تعمل فقط عند تفعيل زر enableInspectionAndFines)
  inspectorRandomChecksPerRound: 2,
  reportFee: 100,
  reportSuccessRewardFromSeller: 150,
  fraudFineFromSellerToHolder: 200,

  // الأجيال
  generations: ["royal", "perfumer", "traveler", "treasure"] as GoodGeneration[],
  categories: ["royal", "perfumer", "traveler", "treasure"] as GoodGeneration[],

  // الخلوات (متروكة للتوافق المكاني فقط)
  alcoveMaxPlayers: 2,

  // ألوان مقاعد التجار
  merchantColors: [
    "#FFB347",
    "#2A9D8F",
    "#E76F51",
    "#F4A300",
    "#8AB17D",
    "#E9C46A",
  ],
} as const;

/** حساب تعديل الحالة على السعر الأساسي (بمضاعفات 50) */
export function computeConditionDelta(basePrice: number, condition: ItemCondition): number {
  const { caps } = GAME_CONFIG;
  switch (condition) {
    case "flawed":
      return clamp50(-basePrice * 0.3, caps.flawedMinDelta, caps.flawedMaxDelta);
    case "treasure":
      return clamp50(basePrice * 0.5, caps.treasureMinDelta, caps.treasureMaxDelta);
    case "cursed":
      return caps.cursedFixedDelta;
    default:
      return 0;
  }
}

/** حساب السعر الحقيقي للقطعة بعد الحالة فقط (مقرّب لـ 50) */
export function computeRealPrice(basePrice: number, condition: ItemCondition): number {
  const delta = computeConditionDelta(basePrice, condition);
  const raw = roundTo50(basePrice + delta);
  if (condition === "cursed") {
    return Math.max(GAME_CONFIG.caps.minCursedLiquidationValue, raw);
  }
  return Math.max(0, Math.min(GAME_CONFIG.caps.maxItemFinalValue, raw));
}

/** حساب قيمة خصم بطاقة خصم المزاد (مقرّب لـ 50 وبحد أقصى 450) */
export function computeAuctionDiscount(price: number): number {
  return clamp50(price * GAME_CONFIG.caps.discountRate, 0, GAME_CONFIG.caps.discountMaxAmount);
}

/** حساب قيمة بيع/تصفية قطعة كاملة مع احترام السقوف ومضاعفات 50 */
export interface ItemValuationInput {
  basePrice: number;
  condition: ItemCondition;
  trait1: Trait1Id;
  trait2: Trait2Id;
  boughtRound: number;
  currentRound: number;
  isMarketSale: boolean;
  sameGenOtherCount: number;
  completedItsGen: boolean;
  sealedBonus: number;
  accumulatedYield: number;
  accumulatedDecay: number;
  purified: boolean;
}

export function computeItemValue(input: ItemValuationInput): number {
  const { caps } = GAME_CONFIG;
  const effCondition: ItemCondition = input.purified && input.condition === "cursed" ? "normal" : input.condition;
  const effTrait2: Trait2Id =
    input.purified && TRAIT2_BY_ID[input.trait2].group === "bad" ? "plain_item" : input.trait2;

  const base = roundTo50(input.basePrice);
  let pos = 0;
  let neg = 0;

  // الحالة
  const condDelta = computeConditionDelta(base, effCondition);
  if (condDelta > 0) pos += condDelta;
  else neg += condDelta;

  // الميزة الأولى
  switch (input.trait1) {
    case "steady_demand":
      pos += 50;
      break;
    case "light_cargo":
      pos += 50;
      break;
    case "hot_now":
      if (input.isMarketSale && input.boughtRound === input.currentRound) pos += 100;
      break;
    case "set_friendly":
      if (input.completedItsGen) pos += 100;
      break;
    case "odd_season":
      if (input.currentRound % 2 === 1) pos += 100;
      break;
    case "even_night":
      if (input.currentRound % 2 === 0) pos += 100;
      break;
    default:
      break;
  }

  // الميزة الثانية
  switch (effTrait2) {
    case "authentic_antique":
      pos += clamp50(base * 0.5, 0, caps.antiqueMaxBonus);
      break;
    case "hidden_gem":
      pos += 500;
      break;
    case "gold_magnet":
      pos += clamp50(input.sameGenOtherCount * caps.goldMagnetPerOther, 0, caps.goldMagnetItemCap);
      break;
    case "sultan_wanted":
      if (input.isMarketSale) pos += 400;
      break;
    case "small_tip":
      pos += 100;
      break;
    case "counterfeit":
      neg += clamp50(-base * 0.5, caps.counterfeitMinDelta, caps.counterfeitMaxDelta);
      break;
    default:
      break;
  }

  // الختم الذهبي
  pos += Math.max(0, roundTo50(input.sealedBonus));

  // سقف الزيادات الإيجابية على القطعة
  const cappedPos = Math.min(roundTo50(pos), caps.maxPositiveAdjustOnItem);
  // التراكمات (الدخل والتلف)
  const decay = input.trait1 === "sturdy_pack" ? 0 : Math.max(caps.perishableItemCap, roundTo50(input.accumulatedDecay));
  const rawTotal = roundTo50(base + cappedPos + neg + decay);

  if (effCondition === "cursed" && !input.isMarketSale) {
    return Math.max(caps.minCursedLiquidationValue, Math.min(caps.maxItemFinalValue, rawTotal));
  }
  return Math.max(caps.minSaleValue, Math.min(caps.maxItemFinalValue, rawTotal));
}
