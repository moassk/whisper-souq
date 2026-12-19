export interface CircleCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface BoxCollider {
  id: string;
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}

export interface StallDef {
  id: string;
  x: number;
  z: number;
  rotY: number;
  halfX: number;
  halfZ: number;
  canopyColor: string;
  accentColor: string;
  labelAr: string;
  labelEn: string;
}

export interface AlcoveDef {
  id: string;
  index: number;
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  /** زاوية الفتحة التي تتجه نحو وسط الساحة */
  openDirX: number;
  openDirZ: number;
  curtainColor: string;
  labelAr: string;
  labelEn: string;
}

export interface SpawnPoint {
  x: number;
  z: number;
  yaw: number;
}

export type ZoneId = "plaza" | "stage" | "alcove_1" | "alcove_2" | "alcove_3" | "alcove_4";

export const SOUQ_LAYOUT = {
  arenaHalfSize: 15.5,
  playerRadius: 0.48,
  wallHeight: 5.2,
  wallThickness: 0.8,

  // إعدادات الحركة (لضبط الإحساس من مكان واحد)
  movement: {
    walkSpeed: 6.4,
    sprintSpeed: 9.2,
    acceleration: 20.0,
    deceleration: 22.0,
    turnSpeed: 14.0,
    cameraRotateKeySpeed: 2.0,
  },

  // منصة المزاد المركزية (يمكن الصعود عليها بسلاسة)
  stage: {
    x: 0,
    z: 0,
    radius: 4.2,
    height: 0.45,
    scalePedestal: { x: 0, z: 0, radius: 0.92 },
    parrotPerch: { x: 1.65, z: -1.15, radius: 0.36 },
  },

  // نافورة الواحة في الجهة الجنوبية
  fountain: {
    x: 0,
    z: 10.4,
    radius: 1.85,
  },

  // الأكشاك الستة الملاصقة للجدران
  stalls: [
    {
      id: "stall_west_n",
      x: -14.1,
      z: -4.2,
      rotY: Math.PI / 2,
      halfX: 1.15,
      halfZ: 2.05,
      canopyColor: "#2A9D8F",
      accentColor: "#FFB347",
      labelAr: "كشك التوابل",
      labelEn: "Spice Stall",
    },
    {
      id: "stall_west_s",
      x: -14.1,
      z: 4.2,
      rotY: Math.PI / 2,
      halfX: 1.15,
      halfZ: 2.05,
      canopyColor: "#E76F51",
      accentColor: "#F3E0B8",
      labelAr: "كشك العطور",
      labelEn: "Perfume Stall",
    },
    {
      id: "stall_east_n",
      x: 14.1,
      z: -4.2,
      rotY: -Math.PI / 2,
      halfX: 1.15,
      halfZ: 2.05,
      canopyColor: "#F4A300",
      accentColor: "#1B1B3A",
      labelAr: "كشك الأقمشة",
      labelEn: "Cloth Stall",
    },
    {
      id: "stall_east_s",
      x: 14.1,
      z: 4.2,
      rotY: -Math.PI / 2,
      halfX: 1.15,
      halfZ: 2.05,
      canopyColor: "#2A9D8F",
      accentColor: "#E76F51",
      labelAr: "كشك الجواهر",
      labelEn: "Gem Stall",
    },
    {
      id: "stall_north_w",
      x: -4.8,
      z: -14.1,
      rotY: 0,
      halfX: 2.05,
      halfZ: 1.15,
      canopyColor: "#E76F51",
      accentColor: "#FFB347",
      labelAr: "كشك الأدوات",
      labelEn: "Tools Stall",
    },
    {
      id: "stall_north_e",
      x: 4.8,
      z: -14.1,
      rotY: 0,
      halfX: 2.05,
      halfZ: 1.15,
      canopyColor: "#F4A300",
      accentColor: "#F3E0B8",
      labelAr: "كشك التحف",
      labelEn: "Curios Stall",
    },
  ] as StallDef[],

  // الخلوات الستائرية الأربع في زوايا السوق
  alcoves: [
    {
      id: "alcove_1",
      index: 1,
      x: -12.75,
      z: -12.75,
      halfX: 2.25,
      halfZ: 2.25,
      openDirX: 1,
      openDirZ: 1,
      curtainColor: "#9E3645",
      labelAr: "خلوة الهمس ١",
      labelEn: "Whisper Alcove 1",
    },
    {
      id: "alcove_2",
      index: 2,
      x: 12.75,
      z: -12.75,
      halfX: 2.25,
      halfZ: 2.25,
      openDirX: -1,
      openDirZ: 1,
      curtainColor: "#246B7A",
      labelAr: "خلوة الهمس ٢",
      labelEn: "Whisper Alcove 2",
    },
    {
      id: "alcove_3",
      index: 3,
      x: -12.75,
      z: 12.75,
      halfX: 2.25,
      halfZ: 2.25,
      openDirX: 1,
      openDirZ: -1,
      curtainColor: "#246B7A",
      labelAr: "خلوة الهمس ٣",
      labelEn: "Whisper Alcove 3",
    },
    {
      id: "alcove_4",
      index: 4,
      x: 12.75,
      z: 12.75,
      halfX: 2.25,
      halfZ: 2.25,
      openDirX: -1,
      openDirZ: -1,
      curtainColor: "#9E3645",
      labelAr: "خلوة الهمس ٤",
      labelEn: "Whisper Alcove 4",
    },
  ] as AlcoveDef[],

  // نقاط الظهور الـ 6 حول منصة المزاد (جميعها تواجه وسط الساحة)
  spawnPoints: [
    Math.PI / 3,
    (Math.PI * 2) / 3,
    Math.PI,
    (Math.PI * 4) / 3,
    (Math.PI * 5) / 3,
    0,
  ].map((angle): SpawnPoint => {
    const dist = 6.2;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    return {
      x,
      z,
      yaw: Math.atan2(x, z),
    };
  }),
};

export function getCircleColliders(): CircleCollider[] {
  return [
    {
      id: "scale_pedestal",
      x: SOUQ_LAYOUT.stage.scalePedestal.x,
      z: SOUQ_LAYOUT.stage.scalePedestal.z,
      radius: SOUQ_LAYOUT.stage.scalePedestal.radius,
    },
    {
      id: "parrot_perch",
      x: SOUQ_LAYOUT.stage.parrotPerch.x,
      z: SOUQ_LAYOUT.stage.parrotPerch.z,
      radius: SOUQ_LAYOUT.stage.parrotPerch.radius,
    },
    {
      id: "fountain",
      x: SOUQ_LAYOUT.fountain.x,
      z: SOUQ_LAYOUT.fountain.z,
      radius: SOUQ_LAYOUT.fountain.radius,
    },
  ];
}

export function getBoxColliders(): BoxCollider[] {
  return SOUQ_LAYOUT.stalls.map((stall) => ({
    id: stall.id,
    x: stall.x,
    z: stall.z,
    halfX: stall.halfX,
    halfZ: stall.halfZ,
  }));
}

export function getGroundHeightAt(x: number, z: number): number {
  const dx = x - SOUQ_LAYOUT.stage.x;
  const dz = z - SOUQ_LAYOUT.stage.z;
  const distSq = dx * dx + dz * dz;
  if (distSq <= SOUQ_LAYOUT.stage.radius * SOUQ_LAYOUT.stage.radius) {
    return SOUQ_LAYOUT.stage.height;
  }
  return 0;
}

export function detectZoneAt(x: number, z: number): ZoneId {
  for (const alcove of SOUQ_LAYOUT.alcoves) {
    if (
      Math.abs(x - alcove.x) <= alcove.halfX - 0.15 &&
      Math.abs(z - alcove.z) <= alcove.halfZ - 0.15
    ) {
      return alcove.id as ZoneId;
    }
  }
  const dx = x - SOUQ_LAYOUT.stage.x;
  const dz = z - SOUQ_LAYOUT.stage.z;
  if (dx * dx + dz * dz <= SOUQ_LAYOUT.stage.radius * SOUQ_LAYOUT.stage.radius) {
    return "stage";
  }
  return "plaza";
}
