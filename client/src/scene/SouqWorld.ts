import * as THREE from "three";
import { GoodGeneration, SOUQ_LAYOUT } from "../../../shared/src";

export type QualityMode = "low" | "balanced" | "high";

export interface GenerationModelRefs {
  root: THREE.Group;
  lidPivot: THREE.Group;
}

export interface SaleParticleSlot {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  baseScale: number;
}

export interface SouqAnimatedRefs {
  curtains: THREE.Mesh[];
  halos: THREE.Mesh[];
  haloMaterial: THREE.MeshBasicMaterial;
  scaleBeam: THREE.Group;
  waterRing: THREE.Mesh;
  centerLight: THREE.PointLight;
  moonLight: THREE.DirectionalLight;
  auctionItemGroup: THREE.Group;
  auctionItemMesh: THREE.Group;
  generationModels: Record<GoodGeneration, GenerationModelRefs>;
  saleParticles: SaleParticleSlot[];
  auctionHaloMat: THREE.MeshBasicMaterial;
  auctionHaloRing: THREE.Mesh;
  auctionSeatPositions: Array<{ x: number; y: number; z: number; yaw: number }>;
  auctionSellerSpot: { x: number; y: number; z: number; yaw: number };
  dispose: () => void;
}

export interface MerchantAvatarRefs {
  root: THREE.Group;
  body: THREE.Group;
  leftFoot: THREE.Mesh;
  rightFoot: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  sellerBadge: THREE.Group;
  leaderCrown: THREE.Group;
  setNameLabel: (name: string) => void;
  setRoleBadges: (isSeller: boolean, isLeader: boolean) => void;
  dispose: () => void;
}

/**
 * إنشاء خريطة إضاءة دائرية ناعمة (CanvasTexture) لاستبدال المصابيح النقطية الثقيلة
 */
function createGlowDiscTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, "rgba(255, 206, 112, 0.66)");
    grad.addColorStop(0.42, "rgba(255, 178, 72, 0.30)");
    grad.addColorStop(0.75, "rgba(244, 152, 42, 0.10)");
    grad.addColorStop(1.0, "rgba(244, 152, 42, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * إنشاء ظل ملامس دائري ناعم تحت التاجر
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, "rgba(11, 11, 29, 0.62)");
    grad.addColorStop(0.6, "rgba(11, 11, 29, 0.28)");
    grad.addColorStop(1.0, "rgba(11, 11, 29, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function freezeStatic(obj: THREE.Object3D): void {
  obj.updateMatrix();
  obj.matrixAutoUpdate = false;
}

/**
 * إنشاء لوحة اسم خفيفة فوق رأس التاجر البعيد (تُنشأ مرة واحدة فقط وتُحدَّث عند تغيّر الاسم)
 */
function createNameTagTexture(label: string): THREE.CanvasTexture {
  const width = 256;
  const height = 64;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    const padX = 12;
    const padY = 10;
    const r = 20;
    const w = width - padX * 2;
    const h = height - padY * 2;

    ctx.beginPath();
    ctx.moveTo(padX + r, padY);
    ctx.lineTo(padX + w - r, padY);
    ctx.quadraticCurveTo(padX + w, padY, padX + w, padY + r);
    ctx.lineTo(padX + w, padY + h - r);
    ctx.quadraticCurveTo(padX + w, padY + h, padX + w - r, padY + h);
    ctx.lineTo(padX + r, padY + h);
    ctx.quadraticCurveTo(padX, padY + h, padX, padY + h - r);
    ctx.lineTo(padX, padY + r);
    ctx.quadraticCurveTo(padX, padY, padX + r, padY);
    ctx.closePath();

    ctx.fillStyle = "rgba(20, 20, 44, 0.86)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#e0ad48";
    ctx.stroke();

    const clean = label.trim().slice(0, 18);
    ctx.fillStyle = "#f3e0b8";
    ctx.font = '700 24px "Cairo", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(clean, width / 2, height / 2 + 1, w - 20);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * بناء مجسم التاجر (خفيف الأداء مع ظل ملامس ناعم واسم اختياري فوق الرأس)
 */
export function createMerchantAvatar(colorHex: string, labelName?: string): MerchantAvatarRefs {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const makeMat = (color: string | number): THREE.MeshLambertMaterial =>
    trackMat(new THREE.MeshLambertMaterial({ color }));

  // ظل ملامس ناعم للأرض (أوضح وأخف من حساب ظل متحرك كل إطار)
  const shadowTex = createContactShadowTexture();
  textures.push(shadowTex);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  const shadowBlob = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.18, 1.18)), shadowMat);
  shadowBlob.rotation.x = -Math.PI / 2;
  shadowBlob.position.y = 0.03;
  freezeStatic(shadowBlob);
  root.add(shadowBlob);

  // قدمان بسيطتان
  const footMat = makeMat("#3a2618");
  const footGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.14, 0.32));
  const leftFoot = new THREE.Mesh(footGeo, footMat);
  leftFoot.position.set(-0.16, 0.07, 0.05);
  root.add(leftFoot);

  const rightFoot = new THREE.Mesh(footGeo, footMat);
  rightFoot.position.set(0.16, 0.07, 0.05);
  root.add(rightFoot);

  // الجلباب / العباءة
  const robeMat = makeMat(colorHex);
  const torso = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.44, 0.92, 10)), robeMat);
  torso.position.y = 0.62;
  freezeStatic(torso);
  body.add(torso);

  // الحزام والوشاح الأمامي لتوضيح اتجاه النظر
  const belt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.35, 0.37, 0.14, 10)), makeMat("#1B1B3A"));
  belt.position.y = 0.45;
  freezeStatic(belt);
  body.add(belt);

  const sashFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.48, 0.09)), makeMat("#F4A300"));
  sashFront.position.set(0, 0.72, 0.34);
  freezeStatic(sashFront);
  body.add(sashFront);

  // إبزيم ذهبي وجراب نقود صغير على الحزام لإغناء تفاصيل التاجر
  const goldTrimMat = makeMat("#E9C46A");
  const buckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.11, 0.06)), goldTrimMat);
  buckle.position.set(0, 0.46, 0.36);
  freezeStatic(buckle);
  body.add(buckle);

  const coinPouch = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 7, 6)), makeMat("#8a542d"));
  coinPouch.scale.set(1, 1.18, 0.85);
  coinPouch.position.set(0.33, 0.41, 0.16);
  freezeStatic(coinPouch);
  body.add(coinPouch);

  const collarTrim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.038, 6, 12)), goldTrimMat);
  collarTrim.rotation.x = Math.PI / 2 + 0.08;
  collarTrim.position.set(0, 1.04, 0.02);
  freezeStatic(collarTrim);
  body.add(collarTrim);

  // أكمام وأيادي بسيطة تتأرجح بسلاسة أثناء المشي (مفصل عند الكتف)
  const skinMat = makeMat("#e8be96");
  const sleeveGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.125, 0.44, 7));
  const handGeo = trackGeo(new THREE.SphereGeometry(0.09, 7, 6));

  const createArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.42, 0.96, 0);

    const sleeve = new THREE.Mesh(sleeveGeo, robeMat);
    sleeve.position.set(0, -0.2, 0);
    sleeve.rotation.z = side * 0.12;
    freezeStatic(sleeve);
    pivot.add(sleeve);

    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(side * 0.03, -0.44, 0.02);
    freezeStatic(hand);
    pivot.add(hand);

    return pivot;
  };

  const leftArm = createArm(-1);
  body.add(leftArm);

  const rightArm = createArm(1);
  body.add(rightArm);

  // الرأس
  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.31, 10, 8)), skinMat);
  head.position.y = 1.32;
  freezeStatic(head);
  body.add(head);

  // العيون والأنف نحو الاتجاه +Z
  const eyeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1b1b3a }));
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.042, 6, 5));
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.1, 1.35, 0.27);
  freezeStatic(leftEye);
  body.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.1, 1.35, 0.27);
  freezeStatic(rightEye);
  body.add(rightEye);

  const nose = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.045, 0.11, 6)), makeMat("#d8a378"));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.29, 0.32);
  freezeStatic(nose);
  body.add(nose);

  // العمامة
  const turban = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.25, 0.12, 7, 12)), makeMat("#F3E0B8"));
  turban.rotation.x = Math.PI / 2 - 0.12;
  turban.position.set(0, 1.54, 0);
  freezeStatic(turban);
  body.add(turban);

  const turbanCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 10, 7)), robeMat);
  turbanCap.scale.y = 0.72;
  turbanCap.position.set(0, 1.58, -0.02);
  freezeStatic(turbanCap);
  body.add(turbanCap);

  const brooch = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 6, 5)), trackMat(new THREE.MeshBasicMaterial({ color: "#FFB347" })));
  brooch.position.set(0, 1.56, 0.33);
  freezeStatic(brooch);
  body.add(brooch);

  // ريشة خفيفة وزينة عمامة شرقية
  const plume = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.055, 0.24, 5)), makeMat("#F3E0B8"));
  plume.position.set(0.04, 1.72, 0.29);
  plume.rotation.x = -0.28;
  plume.rotation.z = -0.18;
  freezeStatic(plume);
  body.add(plume);

  // شارة البائع الحالي (طوق أرضي مضيء + قلادة البائع الذهبية)
  const sellerBadge = new THREE.Group();
  sellerBadge.visible = false;
  const sellerRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: "#FFB347",
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const sellerRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.48, 0.62, 18)), sellerRingMat);
  sellerRing.rotation.x = -Math.PI / 2;
  sellerRing.position.y = 0.045;
  freezeStatic(sellerRing);
  sellerBadge.add(sellerRing);

  const sellerMedallion = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.09, 0)),
    trackMat(new THREE.MeshBasicMaterial({ color: "#FFE082" }))
  );
  sellerMedallion.position.set(0, 0.9, 0.39);
  freezeStatic(sellerMedallion);
  sellerBadge.add(sellerMedallion);
  root.add(sellerBadge);

  // تاج المتصدر الحالي في الثروة (Low-poly فوق العمامة)
  const leaderCrown = new THREE.Group();
  leaderCrown.position.set(0, 1.82, -0.01);
  leaderCrown.visible = false;
  const crownGoldMat = trackMat(new THREE.MeshBasicMaterial({ color: "#FFD166", side: THREE.DoubleSide }));
  const crownGemMat = trackMat(new THREE.MeshBasicMaterial({ color: "#E76F51" }));
  const crownBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.155, 0.09, 8, 1, true)), crownGoldMat);
  freezeStatic(crownBand);
  leaderCrown.add(crownBand);

  const crownSpikeGeo = trackGeo(new THREE.ConeGeometry(0.045, 0.12, 4));
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const spike = new THREE.Mesh(crownSpikeGeo, crownGoldMat);
    spike.position.set(Math.cos(ang) * 0.16, 0.095, Math.sin(ang) * 0.16);
    freezeStatic(spike);
    leaderCrown.add(spike);
  }
  const crownFrontGem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.04, 0)), crownGemMat);
  crownFrontGem.position.set(0, 0.02, 0.175);
  freezeStatic(crownFrontGem);
  leaderCrown.add(crownFrontGem);
  body.add(leaderCrown);

  const setRoleBadges = (isSeller: boolean, isLeader: boolean) => {
    if (sellerBadge.visible !== isSeller) sellerBadge.visible = isSeller;
    if (leaderCrown.visible !== isLeader) leaderCrown.visible = isLeader;
  };

  // لوحة اسم فوق رأس اللاعبين الآخرين (تُنشأ فقط عند تمرير اسم لتخفيف العبء)
  let nameSprite: THREE.Sprite | null = null;
  let nameMat: THREE.SpriteMaterial | null = null;
  let nameTex: THREE.CanvasTexture | null = null;

  const setNameLabel = (nextName: string) => {
    const clean = nextName.trim();
    if (!clean) {
      if (nameSprite) {
        nameSprite.visible = false;
      }
      return;
    }
    const nextTex = createNameTagTexture(clean);
    if (!nameSprite || !nameMat) {
      nameMat = new THREE.SpriteMaterial({
        map: nextTex,
        transparent: true,
        depthWrite: false,
      });
      nameSprite = new THREE.Sprite(nameMat);
      nameSprite.position.set(0, 2.34, 0);
      nameSprite.scale.set(2.2, 0.55, 1);
      root.add(nameSprite);
      nameTex = nextTex;
    } else {
      nameTex?.dispose();
      nameTex = nextTex;
      nameMat.map = nextTex;
      nameMat.needsUpdate = true;
      nameSprite.visible = true;
    }
  };

  if (labelName) {
    setNameLabel(labelName);
  }

  return {
    root,
    body,
    leftFoot,
    rightFoot,
    leftArm,
    rightArm,
    sellerBadge,
    leaderCrown,
    setNameLabel,
    setRoleBadges,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      nameTex?.dispose();
      nameMat?.dispose();
    },
  };
}

/**
 * بناء ساحة سوق واحة القمر محسّنة للأداء العالي (60 FPS على اللابتوب المتوسط)
 * مع مشاركة الخامات والأشكال وإضاءة أرضية مرسومة بدل المصابيح النقطية المتعددة
 */
export function buildSouqWorld(scene: THREE.Scene): SouqAnimatedRefs {
  const curtains: THREE.Mesh[] = [];
  const halos: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const matCache = new Map<string, THREE.MeshLambertMaterial>();
  const basicMatCache = new Map<string, THREE.MeshBasicMaterial>();
  const extraMaterials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const getLambert = (color: string): THREE.MeshLambertMaterial => {
    const key = color.toLowerCase();
    const existing = matCache.get(key);
    if (existing) return existing;
    const mat = new THREE.MeshLambertMaterial({ color });
    matCache.set(key, mat);
    return mat;
  };
  const getBasic = (color: string): THREE.MeshBasicMaterial => {
    const key = color.toLowerCase();
    const existing = basicMatCache.get(key);
    if (existing) return existing;
    const mat = new THREE.MeshBasicMaterial({ color });
    basicMatCache.set(key, mat);
    return mat;
  };

  const arena = SOUQ_LAYOUT.arenaHalfSize;
  const wallH = SOUQ_LAYOUT.wallHeight;
  const wallT = SOUQ_LAYOUT.wallThickness;

  // السماء والضباب الليلي الكحلي المتوازن لإبراز المنصة الدافئة بوضوح أعلى
  scene.background = new THREE.Color("#161733");
  scene.fog = new THREE.FogExp2("#171836", 0.0115);

  // إضاءة أساسية مضبوطة التباين والدفء (دون إضافة مصابيح جديدة أو رفع دقة الظلال)
  const hemiLight = new THREE.HemisphereLight(0x98a6ea, 0x885834, 1.18);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0xfff0d4, 1.08);
  moonLight.position.set(14, 24, -18);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.width = 512;
  moonLight.shadow.mapSize.height = 512;
  moonLight.shadow.camera.near = 4;
  moonLight.shadow.camera.far = 62;
  const d = 18;
  moonLight.shadow.camera.left = -d;
  moonLight.shadow.camera.right = d;
  moonLight.shadow.camera.top = d;
  moonLight.shadow.camera.bottom = -d;
  moonLight.shadow.bias = -0.0008;
  scene.add(moonLight);

  // مصباح مركزي واحد يُفعَّل فقط في وضع الجودة «عالية»
  const centerLight = new THREE.PointLight(0xffbe5c, 54, 26, 1.25);
  centerLight.position.set(0, 6.2, 0);
  centerLight.visible = false;
  scene.add(centerLight);

  // خريطة وهج دافئ مشتركة للأرضية (تعطي نفس دفء الفوانيس بصفر تكلفة ضوئية)
  const glowTex = createGlowDiscTexture();
  textures.push(glowTex);
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  extraMaterials.push(glowMat);
  const glowPlaneGeo = trackGeo(new THREE.PlaneGeometry(1, 1));

  const addLightPool = (parent: THREE.Object3D, x: number, y: number, z: number, size: number) => {
    const disc = new THREE.Mesh(glowPlaneGeo, glowMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, y, z);
    disc.scale.set(size, size, 1);
    freezeStatic(disc);
    parent.add(disc);
  };

  // قمر الهلال
  const moonMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.8, 14, 12)), getBasic("#F3E0B8"));
  moonMesh.position.set(-18, 22, -32);
  freezeStatic(moonMesh);
  scene.add(moonMesh);

  const moonCut = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.55, 14, 12)), getBasic("#161733"));
  moonCut.position.set(-16.9, 22.8, -30.8);
  freezeStatic(moonCut);
  scene.add(moonCut);

  // نجوم ليلية (draw call واحد)
  const starPositions: number[] = [];
  for (let i = 0; i < 110; i++) {
    const theta = Math.random() * Math.PI * 2;
    const radius = 32 + Math.random() * 24;
    starPositions.push(Math.cos(theta) * radius, 12 + Math.random() * 22, Math.sin(theta) * radius);
  }
  const starGeo = trackGeo(new THREE.BufferGeometry());
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
  const starsMat = new THREE.PointsMaterial({ color: "#F3E0B8", size: 0.25, transparent: true, opacity: 0.85 });
  extraMaterials.push(starsMat);
  const stars = new THREE.Points(starGeo, starsMat);
  freezeStatic(stars);
  scene.add(stars);

  // أرضية السوق الحجرية
  const floor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(arena * 2 + 2, arena * 2 + 2)),
    getLambert("#8b6c4e")
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  freezeStatic(floor);
  scene.add(floor);

  // صحراء خارج السور
  const outerSand = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(140, 140)), getBasic("#211d38"));
  outerSand.rotation.x = -Math.PI / 2;
  outerSand.position.y = -0.05;
  freezeStatic(outerSand);
  scene.add(outerSand);

  // حلقات زخرفية حول وسط الساحة
  const outerRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.6, 5.4, 28)), getLambert("#b68d5d"));
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.015;
  freezeStatic(outerRing);
  scene.add(outerRing);

  const plazaRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(7.2, 7.6, 28)), getLambert("#6d523c"));
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.y = 0.012;
  freezeStatic(plazaRing);
  scene.add(plazaRing);

  // السجاد الإرشادي
  const carpetMat = getLambert("#6e2e3d");
  const nsCarpet = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.8, 17.5)), carpetMat);
  nsCarpet.rotation.x = -Math.PI / 2;
  nsCarpet.position.set(0, 0.01, -4.0);
  freezeStatic(nsCarpet);
  scene.add(nsCarpet);

  const ewCarpet = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(24.0, 1.8)), carpetMat);
  ewCarpet.rotation.x = -Math.PI / 2;
  ewCarpet.position.set(0, 0.01, 0);
  freezeStatic(ewCarpet);
  scene.add(ewCarpet);

  // الجدران الطينية المحيطة
  const wallMat = getLambert("#c99d6e");
  const wallTrimMat = getLambert("#a67a4e");
  const wallConfigs: Array<{ x: number; z: number; sx: number; sz: number }> = [
    { x: 0, z: -(arena + wallT / 2), sx: arena * 2 + wallT * 2, sz: wallT },
    { x: 0, z: arena + wallT / 2, sx: arena * 2 + wallT * 2, sz: wallT },
    { x: -(arena + wallT / 2), z: 0, sx: wallT, sz: arena * 2 + wallT * 2 },
    { x: arena + wallT / 2, z: 0, sx: wallT, sz: arena * 2 + wallT * 2 },
  ];

  for (const w of wallConfigs) {
    const wall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.sx, wallH, w.sz)), wallMat);
    wall.position.set(w.x, wallH / 2, w.z);
    wall.receiveShadow = true;
    freezeStatic(wall);
    scene.add(wall);

    const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.sx + 0.15, 0.45, w.sz + 0.15)), wallTrimMat);
    trim.position.set(w.x, wallH + 0.15, w.z);
    freezeStatic(trim);
    scene.add(trim);
  }

  // قوس بوابة السوق الجنوبية
  const archGroup = new THREE.Group();
  archGroup.position.set(0, 0, arena - 0.1);
  const archPillarGeo = trackGeo(new THREE.BoxGeometry(1.1, 4.4, 1.0));
  const archPillarMat = getLambert("#b58555");

  const leftGatePillar = new THREE.Mesh(archPillarGeo, archPillarMat);
  leftGatePillar.position.set(-2.3, 2.2, 0);
  freezeStatic(leftGatePillar);
  archGroup.add(leftGatePillar);

  const rightGatePillar = new THREE.Mesh(archPillarGeo, archPillarMat);
  rightGatePillar.position.set(2.3, 2.2, 0);
  freezeStatic(rightGatePillar);
  archGroup.add(rightGatePillar);

  const gateLint = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.0, 0.9, 1.2)), getLambert("#2A9D8F"));
  gateLint.position.set(0, 4.6, 0);
  freezeStatic(gateLint);
  archGroup.add(gateLint);

  const gateDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.5, 3.8, 0.25)), getLambert("#472e1f"));
  gateDoor.position.set(0, 1.9, 0.25);
  freezeStatic(gateDoor);
  archGroup.add(gateDoor);

  freezeStatic(archGroup);
  scene.add(archGroup);

  // أشكال وخامات الفوانيس المشتركة (draw calls وهيكلة أخف بكثير)
  const lanternCapGeo = trackGeo(new THREE.ConeGeometry(1.15, 0.8, 5));
  const lanternBulbGeo = trackGeo(new THREE.SphereGeometry(1, 7, 6));
  const lanternHaloGeo = trackGeo(new THREE.SphereGeometry(1.6, 7, 5));
  const lanternCapMat = getBasic("#2c1d11");
  const haloAmberMat = new THREE.MeshBasicMaterial({
    color: "#FFB347",
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });
  extraMaterials.push(haloAmberMat);

  const addLantern = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    radius: number,
    colorHex: string,
    withHalo: boolean
  ) => {
    const cap = new THREE.Mesh(lanternCapGeo, lanternCapMat);
    cap.position.set(x, y + radius * 1.1, z);
    cap.scale.setScalar(radius);
    freezeStatic(cap);
    parent.add(cap);

    const bulb = new THREE.Mesh(lanternBulbGeo, getBasic(colorHex));
    bulb.position.set(x, y, z);
    bulb.scale.setScalar(radius);
    freezeStatic(bulb);
    parent.add(bulb);

    if (withHalo) {
      const halo = new THREE.Mesh(lanternHaloGeo, haloAmberMat);
      halo.position.set(x, y, z);
      halo.scale.setScalar(radius);
      freezeStatic(halo);
      parent.add(halo);
      halos.push(halo);
    }
  };

  // منصة المزاد المركزية
  const stageCfg = SOUQ_LAYOUT.stage;
  const stageGroup = new THREE.Group();
  const stageDeck = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(stageCfg.radius, stageCfg.radius + 0.25, stageCfg.height, 22)),
    getLambert("#c89d68")
  );
  stageDeck.position.y = stageCfg.height / 2;
  stageDeck.receiveShadow = true;
  stageDeck.castShadow = true;
  freezeStatic(stageDeck);
  stageGroup.add(stageDeck);

  const stageTrim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(stageCfg.radius, 0.08, 6, 26)),
    getLambert("#F4A300")
  );
  stageTrim.rotation.x = Math.PI / 2;
  stageTrim.position.y = stageCfg.height + 0.02;
  freezeStatic(stageTrim);
  stageGroup.add(stageTrim);

  // هالة إضاءة دافئة مرسومة على المنصة وحول طاولة المزاد لإبرازها بدون مصابيح إضافية
  addLightPool(stageGroup, 0, stageCfg.height + 0.03, 0, 10.4);
  addLightPool(stageGroup, 0, stageCfg.height + 0.038, 0.28, 5.2);
  addLightPool(scene, 0, 0.025, 0, 16.5);

  // الميزان النحاسي العملاق (موضوع خلف طاولة المزاد كخلفية ملكية)
  const brassMat = getLambert("#e0ad48");
  const darkBrassMat = getLambert("#9c6d1d");
  const scaleOffsetZ = -2.45;

  const pedestal = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(stageCfg.scalePedestal.radius * 0.72, stageCfg.scalePedestal.radius * 0.85, 0.9, 12)),
    darkBrassMat
  );
  pedestal.position.set(0, stageCfg.height + 0.45, scaleOffsetZ);
  pedestal.castShadow = true;
  freezeStatic(pedestal);
  stageGroup.add(pedestal);

  const scalePole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 2.3, 8)), brassMat);
  scalePole.position.set(0, stageCfg.height + 1.95, scaleOffsetZ);
  scalePole.castShadow = true;
  freezeStatic(scalePole);
  stageGroup.add(scalePole);

  const scaleBeam = new THREE.Group();
  scaleBeam.position.set(0, stageCfg.height + 2.9, scaleOffsetZ);

  const beamBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.12, 0.14)), brassMat);
  freezeStatic(beamBar);
  scaleBeam.add(beamBar);

  const rodGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 5));
  const panGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.3, 0.1, 10));
  for (const side of [-1.18, 1.18]) {
    const rod = new THREE.Mesh(rodGeo, darkBrassMat);
    rod.position.set(side, -0.45, 0);
    freezeStatic(rod);
    scaleBeam.add(rod);

    const pan = new THREE.Mesh(panGeo, brassMat);
    pan.position.set(side, -0.88, 0);
    freezeStatic(pan);
    scaleBeam.add(pan);
  }
  stageGroup.add(scaleBeam);

  // طاولة المزاد الدائرية في وسط المنصة + 6 مقاعد للتجار حولها
  const tableCenterZ = 0.28;
  const tableRadius = 1.48;
  const tableHeight = 0.68;
  const tabletopY = stageCfg.height + tableHeight;

  const auctionTableGroup = new THREE.Group();
  auctionTableGroup.position.set(0, stageCfg.height, tableCenterZ);

  // قاعدة الطاولة المنحوتة
  const tableBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.55, 0.82, 0.16, 14)),
    darkBrassMat
  );
  tableBase.position.y = 0.08;
  freezeStatic(tableBase);
  auctionTableGroup.add(tableBase);

  const tablePedestal = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.32, 0.44, tableHeight - 0.16, 12)),
    getLambert("#543520")
  );
  tablePedestal.position.y = 0.08 + (tableHeight - 0.16) / 2;
  freezeStatic(tablePedestal);
  auctionTableGroup.add(tablePedestal);

  // سطح الطاولة الدائري الأنيق
  const tableTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(tableRadius, tableRadius * 0.96, 0.14, 24)),
    getLambert("#6b3f23")
  );
  tableTop.position.y = tableHeight - 0.04;
  tableTop.receiveShadow = true;
  freezeStatic(tableTop);
  auctionTableGroup.add(tableTop);

  // إطار ذهبي أنيق حول حافة الطاولة
  const tableRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(tableRadius - 0.02, 0.055, 6, 28)),
    brassMat
  );
  tableRim.rotation.x = Math.PI / 2;
  tableRim.position.y = tableHeight + 0.01;
  freezeStatic(tableRim);
  auctionTableGroup.add(tableRim);

  // بساط قماشي داخلي فوق الطاولة
  const tableCloth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(tableRadius - 0.18, tableRadius - 0.18, 0.025, 22)),
    getLambert("#6e2e3d")
  );
  tableCloth.position.y = tableHeight + 0.035;
  freezeStatic(tableCloth);
  auctionTableGroup.add(tableCloth);

  const tableClothTrim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(tableRadius - 0.19, 0.025, 5, 24)),
    getBasic("#E9C46A")
  );
  tableClothTrim.rotation.x = Math.PI / 2;
  tableClothTrim.position.y = tableHeight + 0.045;
  freezeStatic(tableClothTrim);
  auctionTableGroup.add(tableClothTrim);

  freezeStatic(auctionTableGroup);
  stageGroup.add(auctionTableGroup);

  // 6 مقاعد دائرية حول الطاولة (خالية عند البائع الشمالي)
  const seatBaseGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.24, 10));
  const seatCushionGeo = trackGeo(new THREE.CylinderGeometry(0.3, 0.31, 0.1, 10));
  const seatRingGeo = trackGeo(new THREE.TorusGeometry(0.31, 0.028, 5, 14));
  const seatBaseMat = getLambert("#4a2e1b");
  const seatAnglesDeg = [140, 100, 60, -60, -100, -140]; // موزّعة حول الجوانب والأمام والخلف وتُبقي جهة البائع واضحة
  // نرتّب المقاعد حول قوس جميل من اليسار للجنوب لليمين بحيث تكون جميعها ظاهرة أمام الكاميرا
  const seatArcAngles = [
    Math.PI * 0.88,
    Math.PI * 0.62,
    Math.PI * 0.38,
    Math.PI * 0.12,
    -Math.PI * 0.16,
    Math.PI * 1.16,
  ];
  void seatAnglesDeg;
  const seatRadius = 2.48;
  const auctionSeatPositions: Array<{ x: number; y: number; z: number; yaw: number }> = [];

  for (let i = 0; i < 6; i++) {
    const ang = seatArcAngles[i];
    const sx = Math.cos(ang) * seatRadius;
    const sz = tableCenterZ + Math.sin(ang) * seatRadius;
    const syaw = Math.atan2(-sx, tableCenterZ - sz);
    auctionSeatPositions.push({ x: sx, y: stageCfg.height, z: sz, yaw: syaw });

    const stool = new THREE.Group();
    stool.position.set(sx, stageCfg.height, sz);

    const sBase = new THREE.Mesh(seatBaseGeo, seatBaseMat);
    sBase.position.y = 0.12;
    freezeStatic(sBase);
    stool.add(sBase);

    const cushionColor = i % 2 === 0 ? "#9E3645" : "#2A9D8F";
    const sCushion = new THREE.Mesh(seatCushionGeo, getLambert(cushionColor));
    sCushion.position.y = 0.28;
    freezeStatic(sCushion);
    stool.add(sCushion);

    const sRing = new THREE.Mesh(seatRingGeo, brassMat);
    sRing.rotation.x = Math.PI / 2;
    sRing.position.y = 0.24;
    freezeStatic(sRing);
    stool.add(sRing);

    freezeStatic(stool);
    stageGroup.add(stool);
  }

  // موضع البائع الحالي في وسط المنصة بجانب الطاولة (الجهة الشمالية مواجه للكاميرا والطاولة)
  const auctionSellerSpot = {
    x: 0,
    y: stageCfg.height,
    z: tableCenterZ - tableRadius - 0.52,
    yaw: 0,
  };

  // مجسّم البضاعة المعروضة فوق الطاولة + هالة خفيفة بلون الجيل (بدون PointLight)
  const auctionItemGroup = new THREE.Group();
  auctionItemGroup.position.set(0, tabletopY + 0.05, tableCenterZ);
  auctionItemGroup.visible = false;

  const auctionHaloMat = new THREE.MeshBasicMaterial({
    color: "#E9C46A",
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  extraMaterials.push(auctionHaloMat);

  const auctionHaloRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.46, 0.78, 22)),
    auctionHaloMat
  );
  auctionHaloRing.rotation.x = -Math.PI / 2;
  auctionHaloRing.position.y = 0.02;
  auctionItemGroup.add(auctionHaloRing);

  const auctionHaloDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.56, 20)),
    auctionHaloMat
  );
  auctionHaloDisc.rotation.x = -Math.PI / 2;
  auctionHaloDisc.position.y = 0.015;
  auctionItemGroup.add(auctionHaloDisc);

  const auctionItemMesh = new THREE.Group();
  auctionItemMesh.position.y = 0.34;

  // 1) نموذج الجيل الملكي (صندوق خزينة مذهّب بتاج ملكي فوق الغطاء المتحرك)
  const royalRoot = new THREE.Group();
  const royalBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.68, 0.38, 0.56)),
    getLambert("#5c361c")
  );
  royalBase.position.y = -0.05;
  royalRoot.add(royalBase);

  const royalBand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.72, 0.08, 0.6)),
    brassMat
  );
  royalBand.position.y = 0.06;
  royalRoot.add(royalBand);

  const royalClasp = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.15, 0.16, 0.07)),
    getBasic("#FFD166")
  );
  royalClasp.position.set(0, 0.1, 0.3);
  royalRoot.add(royalClasp);

  const royalLidPivot = new THREE.Group();
  royalLidPivot.position.set(0, 0.14, -0.26);
  const royalLid = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.7, 0.13, 0.58)),
    getLambert("#8c5628")
  );
  royalLid.position.set(0, 0.065, 0.26);
  royalLidPivot.add(royalLid);

  const royalCrownRing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.2, 0.16, 0.12, 8)),
    getLambert("#E9C46A")
  );
  royalCrownRing.position.set(0, 0.19, 0.26);
  royalLidPivot.add(royalCrownRing);

  const royalSpikeGeo = trackGeo(new THREE.ConeGeometry(0.05, 0.13, 4));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const sp = new THREE.Mesh(royalSpikeGeo, getBasic("#FFD166"));
    sp.position.set(Math.cos(a) * 0.15, 0.29, 0.26 + Math.sin(a) * 0.15);
    royalLidPivot.add(sp);
  }
  const royalGem = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.1, 0)),
    getBasic("#FFE082")
  );
  royalGem.position.set(0, 0.34, 0.26);
  royalLidPivot.add(royalGem);
  royalRoot.add(royalLidPivot);
  auctionItemMesh.add(royalRoot);

  // 2) نموذج جيل العطّارين (قارورة مسك وعود فيروزية مزخرفة بغطاء مخروطي)
  const perfumerRoot = new THREE.Group();
  perfumerRoot.visible = false;
  const flaskFoot = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.3, 0.1, 12)),
    brassMat
  );
  flaskFoot.position.y = -0.2;
  perfumerRoot.add(flaskFoot);

  const flaskBelly = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.32, 12, 10)),
    getLambert("#2A9D8F")
  );
  flaskBelly.scale.set(1, 0.92, 1);
  flaskBelly.position.y = 0.02;
  perfumerRoot.add(flaskBelly);

  const flaskCollar = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.25, 0.038, 6, 16)),
    brassMat
  );
  flaskCollar.rotation.x = Math.PI / 2;
  flaskCollar.position.y = 0.14;
  perfumerRoot.add(flaskCollar);

  const flaskNeck = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.1, 0.15, 0.24, 10)),
    getLambert("#1f7a70")
  );
  flaskNeck.position.y = 0.28;
  perfumerRoot.add(flaskNeck);

  const perfumerLidPivot = new THREE.Group();
  perfumerLidPivot.position.set(0, 0.4, 0);
  const flaskStopper = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.13, 0.24, 8)),
    getBasic("#80dad0")
  );
  flaskStopper.position.y = 0.11;
  perfumerLidPivot.add(flaskStopper);
  const flaskFinial = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.06, 7, 6)),
    getBasic("#FFD166")
  );
  flaskFinial.position.y = 0.24;
  perfumerLidPivot.add(flaskFinial);
  perfumerRoot.add(perfumerLidPivot);
  auctionItemMesh.add(perfumerRoot);

  // 3) نموذج جيل الرحّالة (إسطرلاب وبوصلة فلكية بحلقات دوّارة)
  const travelerRoot = new THREE.Group();
  travelerRoot.visible = false;
  const astroBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.26, 0.34, 0.12, 12)),
    darkBrassMat
  );
  astroBase.position.y = -0.19;
  travelerRoot.add(astroBase);

  const astroStem = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 8)),
    brassMat
  );
  astroStem.position.y = -0.07;
  travelerRoot.add(astroStem);

  const astroOuterRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.32, 0.042, 7, 20)),
    brassMat
  );
  astroOuterRing.position.y = 0.24;
  travelerRoot.add(astroOuterRing);

  const travelerLidPivot = new THREE.Group();
  travelerLidPivot.position.set(0, 0.24, 0);
  const astroInnerRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.22, 0.03, 6, 16)),
    getLambert("#6FA8DC")
  );
  astroInnerRing.rotation.y = Math.PI / 3;
  travelerLidPivot.add(astroInnerRing);

  const astroCrossBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.42, 0.04, 0.04)),
    brassMat
  );
  astroCrossBar.rotation.z = Math.PI / 5;
  travelerLidPivot.add(astroCrossBar);

  const astroStarCore = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.11, 0)),
    getBasic("#9ad0ff")
  );
  travelerLidPivot.add(astroStarCore);
  travelerRoot.add(travelerLidPivot);
  auctionItemMesh.add(travelerRoot);

  // 4) نموذج جيل الكنوز (علبة مخملية مفتوحة بياقوتة وجواهر متلألئة)
  const treasureRoot = new THREE.Group();
  treasureRoot.visible = false;
  const casketBase = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.36, 0)),
    getLambert("#782935")
  );
  casketBase.scale.set(1.15, 0.52, 1.0);
  casketBase.position.y = -0.06;
  treasureRoot.add(casketBase);

  const casketRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.34, 0.04, 6, 14)),
    brassMat
  );
  casketRim.rotation.x = Math.PI / 2;
  casketRim.position.y = 0.05;
  treasureRoot.add(casketRim);

  const mainRuby = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.2, 0)),
    getBasic("#FF7B5C")
  );
  mainRuby.scale.set(0.95, 1.25, 0.95);
  mainRuby.position.y = 0.22;
  treasureRoot.add(mainRuby);

  const sideGemGeo = trackGeo(new THREE.OctahedronGeometry(0.085, 0));
  const sideEmerald = new THREE.Mesh(sideGemGeo, getBasic("#52e3c2"));
  sideEmerald.position.set(-0.18, 0.12, 0.12);
  treasureRoot.add(sideEmerald);

  const sidePearl = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.075, 8, 7)),
    getBasic("#FFF3D6")
  );
  sidePearl.position.set(0.18, 0.12, 0.11);
  treasureRoot.add(sidePearl);

  const treasureLidPivot = new THREE.Group();
  treasureLidPivot.position.set(0, 0.08, -0.26);
  const casketOpenBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.54, 0.09, 0.42)),
    getLambert("#9E3645")
  );
  casketOpenBack.position.set(0, 0.12, 0.06);
  casketOpenBack.rotation.x = -0.78;
  treasureLidPivot.add(casketOpenBack);
  treasureRoot.add(treasureLidPivot);
  auctionItemMesh.add(treasureRoot);

  const generationModels: Record<GoodGeneration, GenerationModelRefs> = {
    royal: { root: royalRoot, lidPivot: royalLidPivot },
    perfumer: { root: perfumerRoot, lidPivot: perfumerLidPivot },
    traveler: { root: travelerRoot, lidPivot: travelerLidPivot },
    treasure: { root: treasureRoot, lidPivot: treasureLidPivot },
  };

  // حوض عملات وشرارات مُعاد استخدامه في الذاكرة للحظة البيع (صفر تخصيص أثناء اللعب وبدون مصابيح)
  const saleCoinGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.022, 8));
  const saleSparkGeo = trackGeo(new THREE.OctahedronGeometry(0.055, 0));
  const saleGoldMat = getBasic("#FFD166");
  const saleAmberMat = getBasic("#FFB347");
  const saleParticles: SaleParticleSlot[] = [];

  for (let i = 0; i < 18; i++) {
    const isCoin = i % 3 !== 0;
    const pMesh = new THREE.Mesh(
      isCoin ? saleCoinGeo : saleSparkGeo,
      i % 2 === 0 ? saleGoldMat : saleAmberMat
    );
    pMesh.visible = false;
    auctionItemGroup.add(pMesh);
    saleParticles.push({
      mesh: pMesh,
      vx: 0,
      vy: 0,
      vz: 0,
      spinX: 0,
      spinY: 0,
      baseScale: isCoin ? 1 : 0.9,
    });
  }

  auctionItemGroup.add(auctionItemMesh);
  stageGroup.add(auctionItemGroup);

  // مجثم الببغاء
  const perch = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.12, 1.65, 8)), darkBrassMat);
  perch.position.set(stageCfg.parrotPerch.x, stageCfg.height + 0.82, stageCfg.parrotPerch.z);
  freezeStatic(perch);
  stageGroup.add(perch);

  const perchTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.6, 0.08, 0.1)), brassMat);
  perchTop.position.set(stageCfg.parrotPerch.x, stageCfg.height + 1.68, stageCfg.parrotPerch.z);
  freezeStatic(perchTop);
  stageGroup.add(perchTop);

  const parrotPlaceholder = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.18, 0.42, 6)),
    getLambert("#FFB347")
  );
  parrotPlaceholder.position.set(stageCfg.parrotPerch.x, stageCfg.height + 1.92, stageCfg.parrotPerch.z);
  freezeStatic(parrotPlaceholder);
  stageGroup.add(parrotPlaceholder);

  scene.add(stageGroup);

  // الفانوس الرئيسي فوق المنصة
  addLantern(scene, 0, 5.2, 0, 0.46, "#FFB347", true);

  // نافورة الواحة في الجنوب
  const fCfg = SOUQ_LAYOUT.fountain;
  const fountainGroup = new THREE.Group();
  fountainGroup.position.set(fCfg.x, 0, fCfg.z);

  const basinOuter = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(fCfg.radius, fCfg.radius + 0.12, 0.65, 10)),
    getLambert("#d9bd93")
  );
  basinOuter.position.y = 0.325;
  basinOuter.castShadow = true;
  freezeStatic(basinOuter);
  fountainGroup.add(basinOuter);

  const waterDisk = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(fCfg.radius - 0.22, 14)),
    getBasic("#2A9D8F")
  );
  waterDisk.rotation.x = -Math.PI / 2;
  waterDisk.position.y = 0.66;
  freezeStatic(waterDisk);
  fountainGroup.add(waterDisk);

  const waterRingMat = new THREE.MeshBasicMaterial({ color: "#F3E0B8", transparent: true, opacity: 0.55 });
  extraMaterials.push(waterRingMat);
  const waterRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.45, 0.6, 14)), waterRingMat);
  waterRing.rotation.x = -Math.PI / 2;
  waterRing.position.y = 0.675;
  fountainGroup.add(waterRing);

  const fountainSpout = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.32, 1.35, 8)), getLambert("#c8a87e"));
  fountainSpout.position.y = 0.95;
  freezeStatic(fountainSpout);
  fountainGroup.add(fountainSpout);

  const waterTop = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 8, 7)), getBasic("#80dad0"));
  waterTop.position.y = 1.65;
  freezeStatic(waterTop);
  fountainGroup.add(waterTop);

  freezeStatic(fountainGroup);
  scene.add(fountainGroup);

  // الأكشاك الستة بأشكال مشتركة
  const woodMat = getLambert("#6e472b");
  const counterTopMat = getLambert("#a87544");
  const stallCounterGeo = trackGeo(new THREE.BoxGeometry(3.8, 1.05, 1.75));
  const stallTopGeo = trackGeo(new THREE.BoxGeometry(4.0, 0.14, 1.95));
  const stallPostGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 2.75, 6));
  const stallCanopyGeo = trackGeo(new THREE.BoxGeometry(4.15, 0.2, 2.55));
  const stallTrimGeo = trackGeo(new THREE.BoxGeometry(4.18, 0.18, 0.35));
  const stallCrateGeo = trackGeo(new THREE.BoxGeometry(0.55, 0.42, 0.5));
  const stallJarGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 0.55, 7));

  for (const stall of SOUQ_LAYOUT.stalls) {
    const g = new THREE.Group();
    g.position.set(stall.x, 0, stall.z);
    g.rotation.y = stall.rotY;

    const counter = new THREE.Mesh(stallCounterGeo, woodMat);
    counter.position.set(0, 0.525, 0);
    counter.castShadow = true;
    freezeStatic(counter);
    g.add(counter);

    const counterTop = new THREE.Mesh(stallTopGeo, counterTopMat);
    counterTop.position.set(0, 1.08, 0.05);
    freezeStatic(counterTop);
    g.add(counterTop);

    for (const px of [-1.75, 1.75]) {
      for (const pz of [-0.75, 0.75]) {
        const post = new THREE.Mesh(stallPostGeo, woodMat);
        post.position.set(px, 1.375, pz);
        freezeStatic(post);
        g.add(post);
      }
    }

    const canopyMain = new THREE.Mesh(stallCanopyGeo, getLambert(stall.canopyColor));
    canopyMain.position.set(0, 2.82, 0.15);
    canopyMain.rotation.x = 0.2;
    canopyMain.castShadow = true;
    freezeStatic(canopyMain);
    g.add(canopyMain);

    const canopyTrim = new THREE.Mesh(stallTrimGeo, getLambert(stall.accentColor));
    canopyTrim.position.set(0, 2.55, 1.38);
    freezeStatic(canopyTrim);
    g.add(canopyTrim);

    const crate1 = new THREE.Mesh(stallCrateGeo, getLambert(stall.accentColor));
    crate1.position.set(-0.9, 1.35, 0.25);
    freezeStatic(crate1);
    g.add(crate1);

    const jar = new THREE.Mesh(stallJarGeo, getLambert("#F3E0B8"));
    jar.position.set(0.85, 1.42, 0.1);
    freezeStatic(jar);
    g.add(jar);

    addLantern(g, 0, 2.28, 1.32, 0.17, "#FFB347", false);

    freezeStatic(g);
    scene.add(g);
  }

  // الخلوات الستائرية الأربع (بإضاءة مرسومة دافئة بدل 4 مصابيح نقطية ثقيلة)
  const alcovePillarGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 3.6, 6));
  const alcovePillarMat = getLambert("#85572d");
  const alcoveRoofMat = getLambert("#2d2240");
  const alcoveCurtainGeo = trackGeo(new THREE.PlaneGeometry(1.9, 3.1));
  const alcoveBorderGeo = trackGeo(new THREE.RingGeometry(1.4, 1.62, 4));
  const alcoveBorderMat = getBasic("#FFB347");
  const curtainMatCache = new Map<string, THREE.MeshLambertMaterial>();

  for (const alcove of SOUQ_LAYOUT.alcoves) {
    const ag = new THREE.Group();
    ag.position.set(alcove.x, 0, alcove.z);

    const rug = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(alcove.halfX * 2 - 0.15, alcove.halfZ * 2 - 0.15)),
      getLambert(alcove.curtainColor)
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.y = 0.02;
    freezeStatic(rug);
    ag.add(rug);

    const rugBorder = new THREE.Mesh(alcoveBorderGeo, alcoveBorderMat);
    rugBorder.rotation.x = -Math.PI / 2;
    rugBorder.rotation.z = Math.PI / 4;
    rugBorder.position.y = 0.028;
    freezeStatic(rugBorder);
    ag.add(rugBorder);

    // هالة دافئة أرضية بدل PointLight
    addLightPool(ag, 0, 0.035, 0, 5.2);

    const innerX = alcove.openDirX * alcove.halfX;
    const innerZ = alcove.openDirZ * alcove.halfZ;
    const postCorner = new THREE.Mesh(alcovePillarGeo, alcovePillarMat);
    postCorner.position.set(innerX, 1.8, innerZ);
    freezeStatic(postCorner);
    ag.add(postCorner);

    const roof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(alcove.halfX * 2 + 0.35, 0.25, alcove.halfZ * 2 + 0.35)),
      alcoveRoofMat
    );
    roof.position.set(0, 3.65, 0);
    freezeStatic(roof);
    ag.add(roof);

    let curtainMat = curtainMatCache.get(alcove.curtainColor);
    if (!curtainMat) {
      curtainMat = new THREE.MeshLambertMaterial({
        color: alcove.curtainColor,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      curtainMatCache.set(alcove.curtainColor, curtainMat);
      extraMaterials.push(curtainMat);
    }

    const curtainSideA = new THREE.Mesh(alcoveCurtainGeo, curtainMat);
    curtainSideA.position.set(innerX * 0.45, 1.75, innerZ);
    ag.add(curtainSideA);
    curtains.push(curtainSideA);

    const curtainSideB = new THREE.Mesh(alcoveCurtainGeo, curtainMat);
    curtainSideB.rotation.y = Math.PI / 2;
    curtainSideB.position.set(innerX, 1.75, innerZ * 0.45);
    ag.add(curtainSideB);
    curtains.push(curtainSideB);

    addLantern(ag, 0, 2.95, 0, 0.25, "#FFB347", true);

    freezeStatic(ag);
    scene.add(ag);
  }

  // حبال فوانيس ديكورية عبر الساحة
  const stringAngles = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];
  const ropeMat = new THREE.LineBasicMaterial({ color: 0x3b2a22 });
  extraMaterials.push(ropeMat);

  for (const ang of stringAngles) {
    const start = new THREE.Vector3(0, 5.4, 0);
    const end = new THREE.Vector3(Math.cos(ang) * arena * 0.94, 4.6, Math.sin(ang) * arena * 0.94);
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const p = new THREE.Vector3().lerpVectors(start, end, t);
      p.y -= Math.sin(t * Math.PI) * 0.85;
      points.push(p);
    }
    const lineGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(points));
    const line = new THREE.Line(lineGeo, ropeMat);
    freezeStatic(line);
    scene.add(line);

    for (const idx of [2, 3, 4]) {
      const lp = points[idx];
      addLantern(scene, lp.x, lp.y - 0.16, lp.z, 0.16, idx === 3 ? "#F4A300" : "#FFB347", false);
    }
  }

  return {
    curtains,
    halos,
    haloMaterial: haloAmberMat,
    scaleBeam,
    waterRing,
    centerLight,
    moonLight,
    auctionItemGroup,
    auctionItemMesh,
    generationModels,
    saleParticles,
    auctionHaloMat,
    auctionHaloRing,
    auctionSeatPositions,
    auctionSellerSpot,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      matCache.forEach((m) => m.dispose());
      basicMatCache.forEach((m) => m.dispose());
      extraMaterials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
