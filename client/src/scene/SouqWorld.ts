import * as THREE from "three";
import { GoodGeneration, SOUQ_LAYOUT } from "../../../shared/src";
import { createAvatarTextures, createProceduralTextures } from "./ProceduralTextures";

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
  goldenDust: THREE.Points;
  goldenDustBase: Float32Array;
  goldenDustSeeds: Float32Array;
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

function freezeStatic(obj: THREE.Object3D): void {
  obj.updateMatrix();
  obj.matrixAutoUpdate = false;
}

/**
 * إنشاء لوحة اسم أنيقة فوق رأس التاجر البعيد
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

    ctx.fillStyle = "rgba(18, 18, 42, 0.90)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#e6b85c";
    ctx.stroke();

    const clean = label.trim().slice(0, 18);
    ctx.fillStyle = "#f5e4c0";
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
 * بناء مجسم التاجر الفاخر (Stylized-Realism):
 * عباءة مطرّزة بالذهب، بشت ملكي فوق الأكتاف، حزام نحاسي وجراب نقود،
 * خف جلدي شرقي، عيون وحواجب معبّرة، وعمامة متعددة الطبقات بريشة ودبوس ذهبي.
 */
export function createMerchantAvatar(colorHex: string, labelName?: string): MerchantAvatarRefs {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const avatarTex = createAvatarTextures();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const baseColor = new THREE.Color(colorHex);
  const bishtColor = baseColor.clone().multiplyScalar(0.36).offsetHSL(0.02, 0.05, 0.02);

  const robeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: baseColor,
      bumpMap: avatarTex.fabricBumpTex,
      bumpScale: 0.015,
      roughness: 0.68,
      metalness: 0.06,
    })
  );

  const bishtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: bishtColor,
      bumpMap: avatarTex.fabricBumpTex,
      bumpScale: 0.02,
      roughness: 0.56,
      metalness: 0.12,
      side: THREE.DoubleSide,
    })
  );

  const hemTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: avatarTex.hemGoldTrimTex,
      roughness: 0.36,
      metalness: 0.52,
    })
  );

  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#efc462",
      roughness: 0.25,
      metalness: 0.86,
    })
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#c9923b",
      roughness: 0.32,
      metalness: 0.78,
    })
  );

  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#432717",
      roughness: 0.54,
      metalness: 0.08,
    })
  );

  const pouchLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#7e4925",
      roughness: 0.6,
      metalness: 0.08,
    })
  );

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#eabfa0",
      roughness: 0.62,
      metalness: 0.02,
    })
  );

  const creamTurbanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#f5e6c8",
      bumpMap: avatarTex.fabricBumpTex,
      bumpScale: 0.018,
      roughness: 0.64,
      metalness: 0.04,
    })
  );

  // ظل ملامس ناعم للأرض
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: avatarTex.contactShadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  const shadowBlob = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.28, 1.28)), shadowMat);
  shadowBlob.rotation.x = -Math.PI / 2;
  shadowBlob.position.y = 0.028;
  freezeStatic(shadowBlob);
  root.add(shadowBlob);

  // خف / حذاء جلدي شرقي بمقدمة معقوفة أنيقة
  const buildSlipper = (): THREE.Mesh => {
    const shoeBaseGeo = trackGeo(new THREE.BoxGeometry(0.19, 0.12, 0.33));
    const shoe = new THREE.Mesh(shoeBaseGeo, leatherMat);

    const toeTip = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.075, 0.15, 7)),
      leatherMat
    );
    toeTip.rotation.x = Math.PI * 0.36;
    toeTip.position.set(0, 0.035, 0.18);
    freezeStatic(toeTip);
    shoe.add(toeTip);

    const shoeTrim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.195, 0.03, 0.18)),
      goldMat
    );
    shoeTrim.position.set(0, 0.055, 0.02);
    freezeStatic(shoeTrim);
    shoe.add(shoeTrim);

    return shoe;
  };

  const leftFoot = buildSlipper();
  leftFoot.position.set(-0.16, 0.065, 0.05);
  root.add(leftFoot);

  const rightFoot = buildSlipper();
  rightFoot.position.set(0.16, 0.065, 0.05);
  root.add(rightFoot);

  // العباءة الأساسية المنسدلة
  const torso = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.31, 0.45, 0.94, 16)),
    robeMat
  );
  torso.position.y = 0.62;
  freezeStatic(torso);
  body.add(torso);

  // الحافة السفلية المطرزة بالذهب
  const robeHemBand = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.438, 0.462, 0.15, 16, 1, true)),
    hemTrimMat
  );
  robeHemBand.position.y = 0.22;
  freezeStatic(robeHemBand);
  body.add(robeHemBand);

  const robeGoldPiping = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.452, 0.018, 6, 18)),
    goldMat
  );
  robeGoldPiping.rotation.x = Math.PI / 2;
  robeGoldPiping.position.y = 0.155;
  freezeStatic(robeGoldPiping);
  body.add(robeGoldPiping);

  // البشت / الوشاح الفاخر المنسدل فوق الأكتاف والظهر (يمنح هيبة وحجماً أوضح)
  const bishtCloak = new THREE.Mesh(
    trackGeo(
      new THREE.CylinderGeometry(
        0.37,
        0.5,
        0.84,
        16,
        1,
        true,
        Math.PI * 0.22,
        Math.PI * 1.56
      )
    ),
    bishtMat
  );
  bishtCloak.position.y = 0.64;
  freezeStatic(bishtCloak);
  body.add(bishtCloak);

  // كتفيّة البشت المستديرة لإبراز عرض الأكتاف
  const shoulderCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.33, 0.41, 0.2, 16)),
    bishtMat
  );
  shoulderCap.scale.set(1.16, 1, 0.96);
  shoulderCap.position.set(0, 0.98, -0.01);
  freezeStatic(shoulderCap);
  body.add(shoulderCap);

  // حاشيتا الزري الذهبي الأماميتان على البشت
  for (const side of [-1, 1]) {
    const lapel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.065, 0.78, 0.075)),
      goldMat
    );
    lapel.position.set(side * 0.22, 0.67, 0.31);
    lapel.rotation.z = side * -0.11;
    lapel.rotation.x = -0.12;
    freezeStatic(lapel);
    body.add(lapel);
  }

  // تطريز الصدر والطوق الذهبي
  const placket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.44, 0.06)), hemTrimMat);
  placket.position.set(0, 0.8, 0.33);
  placket.rotation.x = -0.09;
  freezeStatic(placket);
  body.add(placket);

  const collarTrim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.245, 0.04, 7, 16)),
    goldMat
  );
  collarTrim.rotation.x = Math.PI / 2 + 0.08;
  collarTrim.position.set(0, 1.07, 0.01);
  freezeStatic(collarTrim);
  body.add(collarTrim);

  // حزام جلدي مطعّم بالنحاس + إبزيم منقوش + جراب نقود ممتلئ
  const belt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.365, 0.385, 0.14, 16)),
    leatherMat
  );
  belt.position.y = 0.49;
  freezeStatic(belt);
  body.add(belt);

  const studGeo = trackGeo(new THREE.SphereGeometry(0.024, 6, 5));
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + 0.4;
    const stud = new THREE.Mesh(studGeo, brassMat);
    stud.position.set(Math.sin(ang) * 0.38, 0.49, Math.cos(ang) * 0.38);
    freezeStatic(stud);
    body.add(stud);
  }

  const buckleFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.16, 0.13, 0.065)),
    goldMat
  );
  buckleFrame.position.set(0, 0.495, 0.375);
  freezeStatic(buckleFrame);
  body.add(buckleFrame);

  const sashTail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.28, 0.045)),
    hemTrimMat
  );
  sashTail.position.set(-0.08, 0.33, 0.39);
  sashTail.rotation.x = -0.14;
  freezeStatic(sashTail);
  body.add(sashTail);

  const coinPouch = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.095, 9, 8)),
    pouchLeatherMat
  );
  coinPouch.scale.set(1.05, 1.22, 0.9);
  coinPouch.position.set(0.36, 0.42, 0.17);
  freezeStatic(coinPouch);
  body.add(coinPouch);

  const pouchNeck = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.05, 0.016, 5, 10)),
    goldMat
  );
  pouchNeck.rotation.x = Math.PI / 2;
  pouchNeck.position.set(0.36, 0.52, 0.17);
  freezeStatic(pouchNeck);
  body.add(pouchNeck);

  // الأكمام الواسعة ذات الأساور المذهّبة والأيدي
  const sleeveGeo = trackGeo(new THREE.CylinderGeometry(0.105, 0.15, 0.45, 10));
  const cuffGeo = trackGeo(new THREE.TorusGeometry(0.138, 0.022, 6, 12));
  const handGeo = trackGeo(new THREE.SphereGeometry(0.092, 9, 8));

  const createArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.45, 0.97, 0);

    const sleeve = new THREE.Mesh(sleeveGeo, bishtMat);
    sleeve.position.set(side * 0.02, -0.2, 0);
    sleeve.rotation.z = side * 0.13;
    freezeStatic(sleeve);
    pivot.add(sleeve);

    const cuff = new THREE.Mesh(cuffGeo, goldMat);
    cuff.position.set(side * 0.045, -0.39, 0);
    cuff.rotation.x = Math.PI / 2;
    cuff.rotation.y = side * -0.13;
    freezeStatic(cuff);
    pivot.add(cuff);

    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(side * 0.05, -0.45, 0.025);
    freezeStatic(hand);
    pivot.add(hand);

    return pivot;
  };

  const leftArm = createArm(-1);
  body.add(leftArm);

  const rightArm = createArm(1);
  body.add(rightArm);

  // الرأس الكرتوني المصقول والملامح المعبّرة اللطيفة
  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.315, 16, 14)), skinMat);
  head.position.y = 1.34;
  freezeStatic(head);
  body.add(head);

  const earGeo = trackGeo(new THREE.SphereGeometry(0.062, 7, 6));
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.6, 1.05, 0.85);
    ear.position.set(side * 0.3, 1.33, 0.01);
    freezeStatic(ear);
    body.add(ear);
  }

  // عيون لامعة مع بريق ضوئي أبيض وحواجب معبّرة
  const eyeWhiteMat = trackMat(new THREE.MeshBasicMaterial({ color: "#fffaf0" }));
  const eyePupilMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#19152c", roughness: 0.15, metalness: 0.1 })
  );
  const browMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#331e14", roughness: 0.65 })
  );

  const eyeWhiteGeo = trackGeo(new THREE.SphereGeometry(0.056, 8, 7));
  const pupilGeo = trackGeo(new THREE.SphereGeometry(0.04, 8, 7));
  const sparkGeo = trackGeo(new THREE.SphereGeometry(0.015, 6, 5));
  const browGeo = trackGeo(new THREE.BoxGeometry(0.115, 0.032, 0.042));

  for (const side of [-1, 1]) {
    const eyeWhite = new THREE.Mesh(eyeWhiteGeo, eyeWhiteMat);
    eyeWhite.scale.set(1.05, 1.15, 0.55);
    eyeWhite.position.set(side * 0.105, 1.355, 0.272);
    freezeStatic(eyeWhite);
    body.add(eyeWhite);

    const pupil = new THREE.Mesh(pupilGeo, eyePupilMat);
    pupil.scale.set(1, 1.1, 0.7);
    pupil.position.set(side * 0.102, 1.353, 0.296);
    freezeStatic(pupil);
    body.add(pupil);

    const spark = new THREE.Mesh(sparkGeo, eyeWhiteMat);
    spark.position.set(side * 0.102 + 0.016, 1.372, 0.318);
    freezeStatic(spark);
    body.add(spark);

    const brow = new THREE.Mesh(browGeo, browMat);
    brow.position.set(side * 0.108, 1.435, 0.276);
    brow.rotation.z = side * -0.14;
    brow.rotation.y = side * 0.22;
    freezeStatic(brow);
    body.add(brow);
  }

  // أنف وابتسامة/شارب شرقي لطيف
  const noseMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#dc9f79", roughness: 0.58 })
  );
  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.052, 8, 7)), noseMat);
  nose.scale.set(0.88, 0.95, 1.25);
  nose.position.set(0, 1.305, 0.318);
  freezeStatic(nose);
  body.add(nose);

  for (const side of [-1, 1]) {
    const mustache = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.036, 0.12, 6)),
      browMat
    );
    mustache.position.set(side * 0.055, 1.24, 0.298);
    mustache.rotation.z = side * (Math.PI * 0.44);
    mustache.rotation.y = side * -0.22;
    freezeStatic(mustache);
    body.add(mustache);
  }

  // عمامة ملكية متعددة الطبقات مع عقال ذهبي ودبوس ياقوتي وريشة أنيقة
  const turbanLayer1 = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.255, 0.118, 10, 18)),
    creamTurbanMat
  );
  turbanLayer1.rotation.x = Math.PI / 2 - 0.1;
  turbanLayer1.position.set(0, 1.545, -0.005);
  freezeStatic(turbanLayer1);
  body.add(turbanLayer1);

  const turbanLayer2 = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.225, 0.095, 9, 16)),
    creamTurbanMat
  );
  turbanLayer2.rotation.x = Math.PI / 2 + 0.14;
  turbanLayer2.rotation.y = 0.28;
  turbanLayer2.position.set(0, 1.635, -0.015);
  freezeStatic(turbanLayer2);
  body.add(turbanLayer2);

  const turbanDome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.235, 12, 9)),
    robeMat
  );
  turbanDome.scale.y = 0.78;
  turbanDome.position.set(0, 1.67, -0.02);
  freezeStatic(turbanDome);
  body.add(turbanDome);

  // عقال ذهبي مجدول يحيط بالعمامة
  const agalRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.325, 0.024, 7, 20)),
    goldMat
  );
  agalRing.rotation.x = Math.PI / 2 - 0.08;
  agalRing.position.set(0, 1.59, 0.0);
  freezeStatic(agalRing);
  body.add(agalRing);

  // دبوس ذهبي مرصع بالياقوت + ريشة مزدوجة
  const broochSetting = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.068, 0.055, 0.04, 10)),
    goldMat
  );
  broochSetting.rotation.x = Math.PI / 2;
  broochSetting.position.set(0, 1.61, 0.345);
  freezeStatic(broochSetting);
  body.add(broochSetting);

  const broochGem = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.048, 0)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: "#ff5c4d",
        emissive: "#8f1d14",
        emissiveIntensity: 0.55,
        roughness: 0.16,
        metalness: 0.2,
      })
    )
  );
  broochGem.position.set(0, 1.61, 0.37);
  freezeStatic(broochGem);
  body.add(broochGem);

  const plumeQuill = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.018, 0.22, 6)),
    goldMat
  );
  plumeQuill.position.set(0.03, 1.72, 0.33);
  plumeQuill.rotation.x = -0.26;
  plumeQuill.rotation.z = -0.18;
  freezeStatic(plumeQuill);
  body.add(plumeQuill);

  const plumeFeather = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.068, 0.28, 7)),
    creamTurbanMat
  );
  plumeFeather.scale.set(1, 1, 0.45);
  plumeFeather.position.set(0.055, 1.81, 0.295);
  plumeFeather.rotation.x = -0.32;
  plumeFeather.rotation.z = -0.22;
  freezeStatic(plumeFeather);
  body.add(plumeFeather);

  // شارة البائع الحالي (طوق أرضي مضيء + قلادة البائع الذهبية)
  const sellerBadge = new THREE.Group();
  sellerBadge.visible = false;
  const sellerRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: "#FFB347",
      transparent: true,
      opacity: 0.76,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const sellerRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.5, 0.65, 22)),
    sellerRingMat
  );
  sellerRing.rotation.x = -Math.PI / 2;
  sellerRing.position.y = 0.045;
  freezeStatic(sellerRing);
  sellerBadge.add(sellerRing);

  const sellerMedallion = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.095, 0)),
    goldMat
  );
  sellerMedallion.position.set(0, 0.9, 0.4);
  freezeStatic(sellerMedallion);
  sellerBadge.add(sellerMedallion);
  root.add(sellerBadge);

  // تاج المتصدر الحالي في الثروة فوق العمامة
  const leaderCrown = new THREE.Group();
  leaderCrown.position.set(0, 1.89, -0.015);
  leaderCrown.visible = false;
  const crownGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#ffd166",
      emissive: "#6b4700",
      emissiveIntensity: 0.4,
      roughness: 0.2,
      metalness: 0.9,
      side: THREE.DoubleSide,
    })
  );
  const crownGemMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#ff5e4d",
      emissive: "#9e1c1c",
      emissiveIntensity: 0.55,
      roughness: 0.15,
    })
  );
  const crownBand = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.185, 0.16, 0.095, 10, 1, true)),
    crownGoldMat
  );
  freezeStatic(crownBand);
  leaderCrown.add(crownBand);

  const crownSpikeGeo = trackGeo(new THREE.ConeGeometry(0.045, 0.13, 5));
  for (let i = 0; i < 5; i++) {
    const ang = (i * Math.PI * 2) / 5;
    const spike = new THREE.Mesh(crownSpikeGeo, crownGoldMat);
    spike.position.set(Math.cos(ang) * 0.165, 0.1, Math.sin(ang) * 0.165);
    freezeStatic(spike);
    leaderCrown.add(spike);
  }
  const crownFrontGem = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.045, 0)),
    crownGemMat
  );
  crownFrontGem.position.set(0, 0.02, 0.18);
  freezeStatic(crownFrontGem);
  leaderCrown.add(crownFrontGem);
  body.add(leaderCrown);

  const setRoleBadges = (isSeller: boolean, isLeader: boolean) => {
    if (sellerBadge.visible !== isSeller) sellerBadge.visible = isSeller;
    if (leaderCrown.visible !== isLeader) leaderCrown.visible = isLeader;
  };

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
      nameSprite.position.set(0, 2.42, 0);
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
      avatarTex.dispose();
      nameTex?.dispose();
      nameMat?.dispose();
    },
  };
}

/**
 * بناء ساحة سوق الهمس الليلي الفاخر (V6-S1 Stylized-Realism):
 * فناء مفتوح السقف محاط بواجهات شرقية من طابقين (~11.8م) وأبراج ركنية مقبّبة وطبقة ظلية خلفية
 * تمنع رؤية خارج الماب نهائياً من أي زاوية، مع الحفاظ الكامل على مواقع الاصطدام والأداء العالي.
 */
export function buildSouqWorld(
  scene: THREE.Scene,
  renderer?: THREE.WebGLRenderer
): SouqAnimatedRefs {
  const curtains: THREE.Mesh[] = [];
  const halos: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const stdColorCache = new Map<string, THREE.MeshStandardMaterial>();
  const basicColorCache = new Map<string, THREE.MeshBasicMaterial>();

  const texSet = createProceduralTextures(renderer);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const getStdColor = (
    color: string,
    roughness = 0.72,
    metalness = 0.06
  ): THREE.MeshStandardMaterial => {
    const key = `${color.toLowerCase()}_${roughness}_${metalness}`;
    const found = stdColorCache.get(key);
    if (found) return found;
    const mat = trackMat(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
    stdColorCache.set(key, mat);
    return mat;
  };
  const getBasic = (color: string): THREE.MeshBasicMaterial => {
    const key = color.toLowerCase();
    const found = basicColorCache.get(key);
    if (found) return found;
    const mat = trackMat(new THREE.MeshBasicMaterial({ color }));
    basicColorCache.set(key, mat);
    return mat;
  };

  const arena = SOUQ_LAYOUT.arenaHalfSize; // 15.5

  // بيئة الإضاءة المنعكسة للذهب والنحاس والجواهر + خلفية وضباب ليلي متوازن
  if (texSet.envMap) {
    scene.environment = texSet.envMap;
    scene.environmentIntensity = 0.85;
  }
  scene.background = new THREE.Color("#0c1028");
  scene.fog = new THREE.FogExp2("#151636", 0.0082);

  // إضاءة المشهد: Hemisphere متوازن + قمر دافئ + مصباح نقطي وحيد فوق طاولة المزاد
  const hemiLight = new THREE.HemisphereLight(0x8ea4ef, 0x9b6438, 1.16);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0xffe9c8, 1.24);
  moonLight.position.set(16, 28, -20);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.width = 512;
  moonLight.shadow.mapSize.height = 512;
  moonLight.shadow.camera.near = 4;
  moonLight.shadow.camera.far = 74;
  const shadowSpan = 20;
  moonLight.shadow.camera.left = -shadowSpan;
  moonLight.shadow.camera.right = shadowSpan;
  moonLight.shadow.camera.top = shadowSpan;
  moonLight.shadow.camera.bottom = -shadowSpan;
  moonLight.shadow.bias = -0.0007;
  scene.add(moonLight);

  // المصباح النقطي الوحيد في المشهد فوق طاولة المزاد (يُفعّل في balanced و high فقط)
  const centerLight = new THREE.PointLight(0xffb957, 64, 28, 1.2);
  centerLight.position.set(0, 5.8, 0.15);
  centerLight.visible = true;
  scene.add(centerLight);

  // الخامات الأساسية المشتركة (PBR Stylized-Realism)
  const floorStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texSet.stoneColor,
      bumpMap: texSet.stoneBump,
      bumpScale: 0.045,
      roughnessMap: texSet.stoneRoughness,
      roughness: 0.92,
      metalness: 0.04,
    })
  );

  const stageStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texSet.stageStoneColor,
      bumpMap: texSet.stageStoneBump,
      bumpScale: 0.038,
      roughnessMap: texSet.stageStoneRoughness,
      roughness: 0.82,
      metalness: 0.06,
    })
  );

  const lowerWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texSet.plasterColor,
      bumpMap: texSet.plasterBump,
      bumpScale: 0.045,
      roughness: 0.84,
      metalness: 0.03,
    })
  );

  const upperWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texSet.upperPlasterColor,
      bumpMap: texSet.upperPlasterBump,
      bumpScale: 0.038,
      roughness: 0.82,
      metalness: 0.03,
    })
  );

  const carvedStoneTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#d4ab7b",
      bumpMap: texSet.upperPlasterBump,
      bumpScale: 0.025,
      roughness: 0.72,
      metalness: 0.05,
    })
  );

  const darkStoneTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#8a623f",
      roughness: 0.76,
      metalness: 0.06,
    })
  );

  const walnutWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texSet.woodColor,
      bumpMap: texSet.woodBump,
      bumpScale: 0.04,
      roughness: 0.64,
      metalness: 0.06,
    })
  );

  const lightCedarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#d9b086",
      map: texSet.woodColor,
      bumpMap: texSet.woodBump,
      bumpScale: 0.03,
      roughness: 0.6,
      metalness: 0.06,
    })
  );

  const carpetSquareMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texSet.carpetColor,
      bumpMap: texSet.carpetBump,
      bumpScale: 0.028,
      roughness: 0.86,
      metalness: 0.04,
    })
  );

  const carpetRunnerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texSet.carpetRunnerColor,
      bumpMap: texSet.carpetBump,
      bumpScale: 0.025,
      roughness: 0.86,
      metalness: 0.04,
    })
  );

  const makeVelvetMat = (hex: string): THREE.MeshStandardMaterial =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: hex,
        map: texSet.velvetColor,
        bumpMap: texSet.velvetBump,
        bumpScale: 0.03,
        roughness: 0.74,
        metalness: 0.08,
      })
    );

  const crimsonVelvetMat = makeVelvetMat("#8e2235");
  const tealVelvetMat = makeVelvetMat("#1e7e74");
  const saffronVelvetMat = makeVelvetMat("#d98b1e");
  const indigoVelvetMat = makeVelvetMat("#282c64");

  const mashrabiyaLitMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texSet.mashrabiyaColor,
      emissiveMap: texSet.mashrabiyaColor,
      emissive: new THREE.Color("#ffb54c"),
      emissiveIntensity: 0.92,
      bumpMap: texSet.mashrabiyaBump,
      bumpScale: 0.04,
      roughness: 0.55,
      metalness: 0.08,
    })
  );

  const warmArchGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#ffcf7c",
      emissive: new THREE.Color("#eb8c28"),
      emissiveIntensity: 0.72,
      roughness: 0.65,
    })
  );

  const mosaicMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texSet.mosaicColor,
      bumpMap: texSet.mosaicBump,
      bumpScale: 0.03,
      roughness: 0.34,
      metalness: 0.14,
    })
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#e6b450",
      roughness: 0.25,
      metalness: 0.86,
    })
  );

  const darkBrassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#9e6e24",
      roughness: 0.35,
      metalness: 0.8,
    })
  );

  const gildedDomeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#f4c862",
      emissive: new THREE.Color("#472e05"),
      emissiveIntensity: 0.22,
      roughness: 0.22,
      metalness: 0.9,
    })
  );

  const glowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: texSet.glowDiscTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const glowPlaneGeo = trackGeo(new THREE.PlaneGeometry(1, 1));

  const addLightPool = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    size: number
  ) => {
    const disc = new THREE.Mesh(glowPlaneGeo, glowMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, y, z);
    disc.scale.set(size, size, 1);
    freezeStatic(disc);
    parent.add(disc);
  };

  // ==================== 1) قبة السماء الليلية المتدرجة والنجوم والقمر ====================
  const skyDomeMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: texSet.skyDomeColor,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    })
  );
  const skyDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(76, 24, 18)), skyDomeMat);
  skyDome.position.y = -2;
  skyDome.renderOrder = -10;
  freezeStatic(skyDome);
  scene.add(skyDome);

  // هلال القمر المتوهج في السماء المفتوحة أعلى الجدران ذات الطابقين
  const moonGroup = new THREE.Group();
  moonGroup.position.set(-15, 34, -27);

  const moonGlowDisc = new THREE.Mesh(glowPlaneGeo, glowMat);
  moonGlowDisc.scale.set(16, 16, 1);
  moonGlowDisc.lookAt(15, -32, 27);
  freezeStatic(moonGlowDisc);
  moonGroup.add(moonGlowDisc);

  const moonBodyMat = trackMat(
    new THREE.MeshBasicMaterial({ color: "#fff1c9", fog: false })
  );
  const moonMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.9, 16, 14)), moonBodyMat);
  freezeStatic(moonMesh);
  moonGroup.add(moonMesh);

  const moonCutMat = trackMat(
    new THREE.MeshBasicMaterial({ color: "#111637", fog: false })
  );
  const moonCut = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.65, 16, 14)), moonCutMat);
  moonCut.position.set(1.12, 0.72, 1.05);
  freezeStatic(moonCut);
  moonGroup.add(moonCut);

  freezeStatic(moonGroup);
  scene.add(moonGroup);

  // النجوم المتلألئة عبر السقف المفتوح
  const starPositions: number[] = [];
  let starSeed = 13579;
  const nextRand = () => {
    starSeed = (starSeed * 16807) % 2147483647;
    return (starSeed - 1) / 2147483646;
  };
  for (let i = 0; i < 165; i++) {
    const theta = nextRand() * Math.PI * 2;
    const phi = 0.12 + nextRand() * 0.92; // فوق مستوى السور العالي
    const r = 54 + nextRand() * 14;
    starPositions.push(
      Math.sin(phi) * Math.cos(theta) * r,
      Math.cos(phi) * r,
      Math.sin(phi) * Math.sin(theta) * r
    );
  }
  const starGeo = trackGeo(new THREE.BufferGeometry());
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
  const starsMat = trackMat(
    new THREE.PointsMaterial({
      color: "#fff3d1",
      size: 0.34,
      transparent: true,
      opacity: 0.9,
      fog: false,
      depthWrite: false,
    })
  );
  const stars = new THREE.Points(starGeo, starsMat);
  freezeStatic(stars);
  scene.add(stars);

  // ==================== 2) الفوانيس المشتركة ====================
  const lanternCapGeo = trackGeo(new THREE.ConeGeometry(1.18, 0.85, 6));
  const lanternBottomGeo = trackGeo(new THREE.ConeGeometry(0.75, 0.55, 6));
  const lanternBulbGeo = trackGeo(new THREE.CylinderGeometry(0.82, 0.68, 1.35, 6));
  const lanternHaloGeo = trackGeo(new THREE.SphereGeometry(1.8, 8, 6));
  const haloAmberMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: "#FFB347",
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );

  const addLantern = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    radius: number,
    colorHex: string,
    withHalo: boolean
  ) => {
    const cap = new THREE.Mesh(lanternCapGeo, darkBrassMat);
    cap.position.set(x, y + radius * 1.05, z);
    cap.scale.setScalar(radius);
    freezeStatic(cap);
    parent.add(cap);

    const bulb = new THREE.Mesh(lanternBulbGeo, getBasic(colorHex));
    bulb.position.set(x, y, z);
    bulb.scale.setScalar(radius);
    freezeStatic(bulb);
    parent.add(bulb);

    const baseCone = new THREE.Mesh(lanternBottomGeo, darkBrassMat);
    baseCone.rotation.x = Math.PI;
    baseCone.position.set(x, y - radius * 0.88, z);
    baseCone.scale.setScalar(radius);
    freezeStatic(baseCone);
    parent.add(baseCone);

    if (withHalo) {
      const halo = new THREE.Mesh(lanternHaloGeo, haloAmberMat);
      halo.position.set(x, y, z);
      halo.scale.setScalar(radius);
      freezeStatic(halo);
      parent.add(halo);
      halos.push(halo);
    }
  };

  // ==================== 3) أرضية الساحة الحجرية والسجاد الفاخر ====================
  const floor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(arena * 2 + 4, arena * 2 + 4)),
    floorStoneMat
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  freezeStatic(floor);
  scene.add(floor);

  // حلقات نحاسية وفسيفسائية مطعّمة في بلاط الساحة حول المنصة
  const mosaicPlazaRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(4.45, 5.15, 36)),
    mosaicMat
  );
  mosaicPlazaRing.rotation.x = -Math.PI / 2;
  mosaicPlazaRing.position.y = 0.014;
  freezeStatic(mosaicPlazaRing);
  scene.add(mosaicPlazaRing);

  const brassInnerBorder = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(5.15, 5.3, 36)),
    brassMat
  );
  brassInnerBorder.rotation.x = -Math.PI / 2;
  brassInnerBorder.position.y = 0.016;
  freezeStatic(brassInnerBorder);
  scene.add(brassInnerBorder);

  const outerPlazaRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(7.35, 7.65, 36)),
    carvedStoneTrimMat
  );
  outerPlazaRing.rotation.x = -Math.PI / 2;
  outerPlazaRing.position.y = 0.011;
  freezeStatic(outerPlazaRing);
  scene.add(outerPlazaRing);

  // ممرات السجاد الشرقي الفاخر المؤدية للمنصة المركزية
  const northCarpet = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.3, 9.6)),
    carpetRunnerMat
  );
  northCarpet.rotation.x = -Math.PI / 2;
  northCarpet.position.set(0, 0.018, -9.2);
  northCarpet.receiveShadow = true;
  freezeStatic(northCarpet);
  scene.add(northCarpet);

  const southCarpet = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.3, 3.8)),
    carpetRunnerMat
  );
  southCarpet.rotation.x = -Math.PI / 2;
  southCarpet.position.set(0, 0.018, 6.4);
  southCarpet.receiveShadow = true;
  freezeStatic(southCarpet);
  scene.add(southCarpet);

  for (const side of [-1, 1]) {
    const ewCarpet = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(2.3, 8.2)),
      carpetRunnerMat
    );
    ewCarpet.rotation.x = -Math.PI / 2;
    ewCarpet.rotation.z = Math.PI / 2;
    ewCarpet.position.set(side * 8.6, 0.018, 0);
    ewCarpet.receiveShadow = true;
    freezeStatic(ewCarpet);
    scene.add(ewCarpet);
  }

  // ==================== 4) واجهات السوق الشرقية المهيبة من طابقين (~11.8م) ====================
  const lowerStoryH = 5.5;
  const upperStoryH = 5.8;
  const totalWallH = lowerStoryH + upperStoryH; // 11.3m + شرفات مسننة حتى 12.25m
  const wallDepth = 2.4;
  const spanLen = arena * 2 + wallDepth * 2;

  const facadesGroup = new THREE.Group();

  const wallSides: Array<{
    nx: number;
    nz: number;
    cx: number;
    cz: number;
    rotY: number;
  }> = [
    { nx: 0, nz: 1, cx: 0, cz: -arena, rotY: 0 }, // الشمال (يواجه +Z نحو الساحة)
    { nx: 0, nz: -1, cx: 0, cz: arena, rotY: Math.PI }, // الجنوب (يواجه -Z نحو الساحة)
    { nx: 1, nz: 0, cx: -arena, cz: 0, rotY: Math.PI / 2 }, // الغرب (يواجه +X نحو الساحة)
    { nx: -1, nz: 0, cx: arena, cz: 0, rotY: -Math.PI / 2 }, // الشرق (يواجه -X نحو الساحة)
  ];

  // أشكال معمارية مشتركة لتقليل الـ Draw Calls
  const lowerWallGeo = trackGeo(new THREE.BoxGeometry(spanLen, lowerStoryH, wallDepth));
  const upperWallGeo = trackGeo(new THREE.BoxGeometry(spanLen, upperStoryH, wallDepth));
  const midBeltStoneGeo = trackGeo(new THREE.BoxGeometry(spanLen, 0.42, wallDepth + 0.46));
  const midBeltWoodGeo = trackGeo(new THREE.BoxGeometry(spanLen, 0.22, wallDepth + 0.58));
  const topCorniceGeo = trackGeo(new THREE.BoxGeometry(spanLen, 0.48, wallDepth + 0.56));
  const merlonBodyGeo = trackGeo(new THREE.BoxGeometry(0.92, 0.72, 0.48));
  const merlonCapGeo = trackGeo(new THREE.ConeGeometry(0.56, 0.42, 4));
  const pilasterGeo = trackGeo(new THREE.BoxGeometry(0.58, totalWallH - 0.3, 0.36));

  // قوس سفلي غائر مضيء (Recessed Illuminated Ground Arch)
  const archFramePillarGeo = trackGeo(new THREE.BoxGeometry(0.42, 3.3, 0.46));
  const archTopRingGeo = trackGeo(
    new THREE.TorusGeometry(1.12, 0.22, 7, 14, Math.PI)
  );
  const archBackRectGeo = trackGeo(new THREE.PlaneGeometry(2.05, 3.1));
  const archBackCircleGeo = trackGeo(new THREE.CircleGeometry(1.03, 14, 0, Math.PI));
  const archSillGeo = trackGeo(new THREE.BoxGeometry(2.75, 0.28, 0.52));

  const buildRecessedGroundArch = (
    parent: THREE.Object3D,
    localX: number,
    withLantern: boolean
  ) => {
    const g = new THREE.Group();
    g.position.set(localX, 0, 0);

    const sill = new THREE.Mesh(archSillGeo, darkStoneTrimMat);
    sill.position.set(0, 0.14, 0.18);
    freezeStatic(sill);
    g.add(sill);

    for (const sx of [-1.12, 1.12]) {
      const col = new THREE.Mesh(archFramePillarGeo, carvedStoneTrimMat);
      col.position.set(sx, 1.75, 0.16);
      freezeStatic(col);
      g.add(col);
    }

    const archRing = new THREE.Mesh(archTopRingGeo, carvedStoneTrimMat);
    archRing.position.set(0, 3.32, 0.18);
    freezeStatic(archRing);
    g.add(archRing);

    const backRect = new THREE.Mesh(archBackRectGeo, mashrabiyaLitMat);
    backRect.position.set(0, 1.82, 0.04);
    freezeStatic(backRect);
    g.add(backRect);

    const backSemi = new THREE.Mesh(archBackCircleGeo, warmArchGlowMat);
    backSemi.position.set(0, 3.34, 0.045);
    freezeStatic(backSemi);
    g.add(backSemi);

    if (withLantern) {
      addLantern(g, 0, 3.72, 0.45, 0.18, "#FFB347", false);
      addLightPool(g, 0, 0.028, 0.9, 2.8);
    }

    freezeStatic(g);
    parent.add(g);
  };

  // شرفة مشربية خشبية بارزة (روشن / Roshan) في الطابق الثاني
  const roshanBoxGeo = trackGeo(new THREE.BoxGeometry(2.85, 2.85, 0.95));
  const roshanFrontPanelGeo = trackGeo(new THREE.PlaneGeometry(2.45, 2.25));
  const roshanSidePanelGeo = trackGeo(new THREE.PlaneGeometry(0.68, 2.25));
  const roshanRoofGeo = trackGeo(new THREE.BoxGeometry(3.25, 0.24, 1.25));
  const roshanCorbelGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.72, 0.85));

  const buildRoshanBalcony = (
    parent: THREE.Object3D,
    localX: number,
    localY: number,
    drapeMat: THREE.Material
  ) => {
    const rg = new THREE.Group();
    rg.position.set(localX, localY, 0);

    const bodyBox = new THREE.Mesh(roshanBoxGeo, walnutWoodMat);
    bodyBox.position.set(0, 0, 0.46);
    bodyBox.castShadow = true;
    freezeStatic(bodyBox);
    rg.add(bodyBox);

    const frontLit = new THREE.Mesh(roshanFrontPanelGeo, mashrabiyaLitMat);
    frontLit.position.set(0, 0.05, 0.95);
    freezeStatic(frontLit);
    rg.add(frontLit);

    for (const sx of [-1, 1]) {
      const sideLit = new THREE.Mesh(roshanSidePanelGeo, mashrabiyaLitMat);
      sideLit.rotation.y = sx * (Math.PI / 2);
      sideLit.position.set(sx * 1.44, 0.05, 0.48);
      freezeStatic(sideLit);
      rg.add(sideLit);
    }

    const roof = new THREE.Mesh(roshanRoofGeo, walnutWoodMat);
    roof.position.set(0, 1.56, 0.56);
    roof.rotation.x = 0.14;
    freezeStatic(roof);
    rg.add(roof);

    const roofTrim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.28, 0.1, 0.12)),
      brassMat
    );
    roofTrim.position.set(0, 1.47, 1.17);
    freezeStatic(roofTrim);
    rg.add(roofTrim);

    // كوابيل خشبية حاملة أسفل الروشن
    for (const cx of [-1.05, 0, 1.05]) {
      const corbel = new THREE.Mesh(roshanCorbelGeo, walnutWoodMat);
      corbel.position.set(cx, -1.68, 0.4);
      corbel.rotation.x = -0.32;
      freezeStatic(corbel);
      rg.add(corbel);
    }

    // قماش/سجادة فاخرة متدلّية أسفل الروشن
    const drape = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.15, 0.92, 0.08)),
      drapeMat
    );
    drape.position.set(0, -1.82, 0.92);
    drape.rotation.x = 0.06;
    freezeStatic(drape);
    rg.add(drape);

    const drapeGoldBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.18, 0.09, 0.1)),
      brassMat
    );
    drapeGoldBar.position.set(0, -2.26, 0.95);
    freezeStatic(drapeGoldBar);
    rg.add(drapeGoldBar);

    freezeStatic(rg);
    parent.add(rg);
  };

  // نافذة مشربية مضيئة مقوسة في الطابق العلوي
  const winFrameGeo = trackGeo(new THREE.BoxGeometry(1.62, 2.25, 0.24));
  const winLitGeo = trackGeo(new THREE.PlaneGeometry(1.26, 1.88));
  const winArchCapGeo = trackGeo(new THREE.CylinderGeometry(0.64, 0.64, 0.24, 12, 1, false, 0, Math.PI));

  const buildUpperWindow = (parent: THREE.Object3D, localX: number, localY: number) => {
    const wg = new THREE.Group();
    wg.position.set(localX, localY, 0);

    const frame = new THREE.Mesh(winFrameGeo, carvedStoneTrimMat);
    frame.position.set(0, 0, 0.1);
    freezeStatic(frame);
    wg.add(frame);

    const archCap = new THREE.Mesh(winArchCapGeo, mosaicMat);
    archCap.rotation.z = Math.PI / 2;
    archCap.rotation.y = Math.PI / 2;
    archCap.position.set(0, 1.12, 0.11);
    freezeStatic(archCap);
    wg.add(archCap);

    const pane = new THREE.Mesh(winLitGeo, mashrabiyaLitMat);
    pane.position.set(0, 0, 0.23);
    freezeStatic(pane);
    wg.add(pane);

    freezeStatic(wg);
    parent.add(wg);
  };

  const drapePalette = [crimsonVelvetMat, tealVelvetMat, saffronVelvetMat, indigoVelvetMat];

  wallSides.forEach((side, sIdx) => {
    const wg = new THREE.Group();
    wg.position.set(side.cx, 0, side.cz);
    wg.rotation.y = side.rotY; // المحور المحلي +Z يتجه دائماً إلى داخل الساحة

    // كتلة الجدار السفلي والعلوي (تمتد للخارج على -Z)
    const lowerWall = new THREE.Mesh(lowerWallGeo, lowerWallMat);
    lowerWall.position.set(0, lowerStoryH * 0.5, -wallDepth * 0.5);
    lowerWall.receiveShadow = true;
    freezeStatic(lowerWall);
    wg.add(lowerWall);

    const upperWall = new THREE.Mesh(upperWallGeo, upperWallMat);
    upperWall.position.set(0, lowerStoryH + upperStoryH * 0.5, -wallDepth * 0.5);
    upperWall.receiveShadow = true;
    freezeStatic(upperWall);
    wg.add(upperWall);

    // حزام إفريز فاصل بين الطابقين + إفريز علوي
    const midStone = new THREE.Mesh(midBeltStoneGeo, carvedStoneTrimMat);
    midStone.position.set(0, lowerStoryH, -wallDepth * 0.5 + 0.08);
    freezeStatic(midStone);
    wg.add(midStone);

    const midWood = new THREE.Mesh(midBeltWoodGeo, walnutWoodMat);
    midWood.position.set(0, lowerStoryH + 0.28, -wallDepth * 0.5 + 0.12);
    freezeStatic(midWood);
    wg.add(midWood);

    const topCornice = new THREE.Mesh(topCorniceGeo, carvedStoneTrimMat);
    topCornice.position.set(0, totalWallH, -wallDepth * 0.5 + 0.12);
    freezeStatic(topCornice);
    wg.add(topCornice);

    // دعامات حجرية رأسية تقسّم الواجهة بأناقة
    for (const px of [-10.4, -2.55, 2.55, 10.4]) {
      const pilaster = new THREE.Mesh(pilasterGeo, carvedStoneTrimMat);
      pilaster.position.set(px, (totalWallH - 0.3) * 0.5, 0.14);
      freezeStatic(pilaster);
      wg.add(pilaster);
    }

    // الشرفات المسنّنة (Crenellations / Merlons) أعلى السور بالكامل
    for (let mx = -13.5; mx <= 13.5; mx += 1.8) {
      const merlon = new THREE.Mesh(merlonBodyGeo, carvedStoneTrimMat);
      merlon.position.set(mx, totalWallH + 0.56, 0.06);
      freezeStatic(merlon);
      wg.add(merlon);

      const mCap = new THREE.Mesh(merlonCapGeo, darkStoneTrimMat);
      mCap.position.set(mx, totalWallH + 1.12, 0.06);
      mCap.rotation.y = Math.PI / 4;
      freezeStatic(mCap);
      wg.add(mCap);
    }

    // توزيع الأقواس السفلية الغائرة والروشن العلوي حسب كل جهة لتفادي الأكشاك والخلوات
    if (sIdx === 0) {
      // الجدار الشمالي (خلف البائع والأكشاك الشمالية)
      buildRecessedGroundArch(wg, -8.5, true);
      buildRecessedGroundArch(wg, 8.5, true);

      // إيوان ملكي أوسط في الجدار الشمالي خلف منصة المزاد
      buildRecessedGroundArch(wg, 0, true);

      buildRoshanBalcony(wg, -5.6, 8.25, drapePalette[0]);
      buildRoshanBalcony(wg, 0, 8.55, carpetSquareMat);
      buildRoshanBalcony(wg, 5.6, 8.25, drapePalette[1]);
      buildUpperWindow(wg, -9.4, 8.2);
      buildUpperWindow(wg, 9.4, 8.2);
    } else if (sIdx === 1) {
      // الجدار الجنوبي: بوابة باب السوق الكبرى من طابقين + أقواس جانبية غائرة
      for (const ax of [-8.4, -4.7, 4.7, 8.4]) {
        buildRecessedGroundArch(wg, ax, Math.abs(ax) > 6);
      }

      // بوابة السوق الجنوبية الفخمة (Pishtaq Gate)
      const gateGroup = new THREE.Group();
      for (const gx of [-2.35, 2.35]) {
        const pier = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(1.18, 8.8, 1.05)),
          carvedStoneTrimMat
        );
        pier.position.set(gx, 4.4, 0.42);
        freezeStatic(pier);
        gateGroup.add(pier);
      }

      const gateHeader = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(5.9, 1.65, 1.1)),
        mosaicMat
      );
      gateHeader.position.set(0, 8.15, 0.44);
      freezeStatic(gateHeader);
      gateGroup.add(gateHeader);

      const gateCrown = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(6.3, 0.45, 1.25)),
        brassMat
      );
      gateCrown.position.set(0, 9.1, 0.48);
      freezeStatic(gateCrown);
      gateGroup.add(gateCrown);

      const gateDoor = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.6, 4.6, 0.34)),
        walnutWoodMat
      );
      gateDoor.position.set(0, 2.3, 0.28);
      freezeStatic(gateDoor);
      gateGroup.add(gateDoor);

      // حلقات طرق الباب النحاسية وشباك علوي فوق الباب
      for (const kx of [-0.55, 0.55]) {
        const knocker = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.18, 0.04, 6, 12)),
          brassMat
        );
        knocker.position.set(kx, 2.15, 0.48);
        freezeStatic(knocker);
        gateGroup.add(knocker);
      }

      const gateTransom = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(3.4, 1.9)),
        mashrabiyaLitMat
      );
      gateTransom.position.set(0, 6.05, 0.36);
      freezeStatic(gateTransom);
      gateGroup.add(gateTransom);

      addLantern(gateGroup, -1.95, 4.6, 1.05, 0.24, "#FFB347", true);
      addLantern(gateGroup, 1.95, 4.6, 1.05, 0.24, "#FFB347", true);
      freezeStatic(gateGroup);
      wg.add(gateGroup);

      buildRoshanBalcony(wg, -6.5, 8.25, drapePalette[2]);
      buildRoshanBalcony(wg, 6.5, 8.25, drapePalette[0]);
      buildUpperWindow(wg, -10.1, 8.2);
      buildUpperWindow(wg, 10.1, 8.2);
    } else {
      // الجداران الشرقي والغربي (الأكشاك عند ±4.2، فتوضع الأقواس في الفراغات ±8.4 و 0)
      for (const ax of [-8.4, 0, 8.4]) {
        buildRecessedGroundArch(wg, ax, ax === 0);
      }
      buildRoshanBalcony(wg, -5.2, 8.2, drapePalette[(sIdx + 1) % 4]);
      buildRoshanBalcony(wg, 0, 8.5, carpetSquareMat);
      buildRoshanBalcony(wg, 5.2, 8.2, drapePalette[(sIdx + 2) % 4]);
      buildUpperWindow(wg, -9.3, 8.15);
      buildUpperWindow(wg, 9.3, 8.15);
    }

    freezeStatic(wg);
    facadesGroup.add(wg);
  });

  // ==================== 5) الأبراج الركنية الأربعة ذات القباب المضلّعة المذهّبة ====================
  const towerShaftGeo = trackGeo(new THREE.CylinderGeometry(2.35, 2.55, 12.2, 8));
  const towerBandGeo = trackGeo(new THREE.CylinderGeometry(2.52, 2.52, 0.42, 8));
  const towerLanternDrumGeo = trackGeo(new THREE.CylinderGeometry(1.95, 2.1, 1.65, 8));
  const towerDomeGeo = trackGeo(
    new THREE.SphereGeometry(2.08, 8, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)
  );
  const towerFinialPoleGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.1, 1.35, 6));
  const towerFinialOrbGeo = trackGeo(new THREE.SphereGeometry(0.22, 8, 7));

  for (const cx of [-1, 1]) {
    for (const cz of [-1, 1]) {
      const tg = new THREE.Group();
      // متموضعة في ركن التقاء الأسوار بحيث تغلق الزوايا تماماً دون إعاقة الخلوات الداخلية
      tg.position.set(cx * (arena + 0.72), 0, cz * (arena + 0.72));

      const shaft = new THREE.Mesh(towerShaftGeo, upperWallMat);
      shaft.position.y = 6.1;
      freezeStatic(shaft);
      tg.add(shaft);

      const midTowerBand = new THREE.Mesh(towerBandGeo, carvedStoneTrimMat);
      midTowerBand.position.y = 5.65;
      freezeStatic(midTowerBand);
      tg.add(midTowerBand);

      const topTowerBand = new THREE.Mesh(towerBandGeo, mosaicMat);
      topTowerBand.position.y = 12.1;
      freezeStatic(topTowerBand);
      tg.add(topTowerBand);

      const drum = new THREE.Mesh(towerLanternDrumGeo, mashrabiyaLitMat);
      drum.position.y = 13.0;
      freezeStatic(drum);
      tg.add(drum);

      // قبة مضلّعة مذهّبة لامعة (8 أضلاع تلتقط انعكاسات الـ PMREM الدافئة)
      const dome = new THREE.Mesh(towerDomeGeo, gildedDomeMat);
      dome.position.y = 13.72;
      dome.scale.y = 1.18;
      freezeStatic(dome);
      tg.add(dome);

      const finialPole = new THREE.Mesh(towerFinialPoleGeo, gildedDomeMat);
      finialPole.position.y = 16.45;
      freezeStatic(finialPole);
      tg.add(finialPole);

      const finialOrb = new THREE.Mesh(towerFinialOrbGeo, gildedDomeMat);
      finialOrb.position.y = 16.15;
      freezeStatic(finialOrb);
      tg.add(finialOrb);

      freezeStatic(tg);
      facadesGroup.add(tg);
    }
  }

  // ==================== 6) طبقة ظلية خلف السور (قباب ومبانٍ بعيدة وسعف نخيل مرتفع) ====================
  const silhouetteDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#18183a",
      roughness: 0.92,
      metalness: 0.04,
    })
  );
  const silhouettePlumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#221e46",
      roughness: 0.9,
      metalness: 0.05,
    })
  );
  const palmTrunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#3b2820",
      roughness: 0.88,
    })
  );
  const palmFrondMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#1f4742",
      roughness: 0.68,
      side: THREE.DoubleSide,
    })
  );

  const silBuildingBlocks: Array<[number, number, number, number, number, number]> = [
    [-11, -23.5, 7.5, 14.8, 5.0, 0],
    [2, -24.5, 9.0, 15.6, 5.5, 1],
    [13, -23.0, 6.8, 14.2, 4.8, 0],
    [-12, 23.8, 8.2, 15.0, 5.2, 1],
    [11, 24.2, 8.6, 15.4, 5.2, 0],
    [0, 25.5, 10.5, 16.2, 5.5, 1],
    [-24.0, -9, 5.2, 15.2, 8.4, 0],
    [-24.5, 6, 5.4, 14.6, 7.8, 1],
    [24.0, -7, 5.4, 15.5, 8.2, 1],
    [24.2, 9, 5.0, 14.8, 7.6, 0],
  ];

  const silDomeGeo = trackGeo(
    new THREE.SphereGeometry(2.5, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)
  );
  const silMinaretGeo = trackGeo(new THREE.CylinderGeometry(0.65, 0.9, 5.2, 8));

  for (const [bx, bz, sx, sy, sz, mIdx] of silBuildingBlocks) {
    const bMat = mIdx === 0 ? silhouetteDarkMat : silhouettePlumMat;
    const bMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sx, sy, sz)), bMat);
    bMesh.position.set(bx, sy * 0.5, bz);
    freezeStatic(bMesh);
    facadesGroup.add(bMesh);

    const sDome = new THREE.Mesh(silDomeGeo, bMat);
    sDome.position.set(bx, sy - 0.1, bz);
    freezeStatic(sDome);
    facadesGroup.add(sDome);

    if (mIdx === 1) {
      const barjeel = new THREE.Mesh(silMinaretGeo, silhouetteDarkMat);
      barjeel.position.set(bx + sx * 0.28, sy + 2.1, bz);
      freezeStatic(barjeel);
      facadesGroup.add(barjeel);
    }
  }

  // نخيل مرتفع تطل أطراف سعفه من فوق السور بنعومة تحت ضوء القمر
  const palmTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.48, 14.4, 7));
  const palmFrondGeo = trackGeo(new THREE.ConeGeometry(0.55, 3.6, 4));
  const palmLocations: Array<[number, number, number]> = [
    [-7.2, -19.8, 0.2],
    [7.8, -19.6, -0.3],
    [-8.5, 19.8, 0.4],
    [8.2, 19.6, -0.2],
    [-19.8, -1.5, 0.5],
    [-19.6, 12.2, -0.4],
    [19.8, -11.5, 0.3],
    [19.6, 2.2, -0.5],
  ];

  for (const [px, pz, rotOffset] of palmLocations) {
    const pg = new THREE.Group();
    pg.position.set(px, 0, pz);
    pg.rotation.y = rotOffset;

    const trunk = new THREE.Mesh(palmTrunkGeo, palmTrunkMat);
    trunk.position.y = 7.2;
    trunk.rotation.z = 0.05;
    freezeStatic(trunk);
    pg.add(trunk);

    for (let f = 0; f < 7; f++) {
      const fAng = (f / 7) * Math.PI * 2;
      const frondPivot = new THREE.Group();
      frondPivot.position.set(0.35, 14.3, 0);
      frondPivot.rotation.y = fAng;

      const frond = new THREE.Mesh(palmFrondGeo, palmFrondMat);
      frond.scale.set(1, 1, 0.22);
      frond.position.set(0, -0.35, 1.55);
      frond.rotation.x = Math.PI * 0.62;
      freezeStatic(frond);
      frondPivot.add(frond);
      freezeStatic(frondPivot);
      pg.add(frondPivot);
    }

    freezeStatic(pg);
    facadesGroup.add(pg);
  }

  freezeStatic(facadesGroup);
  scene.add(facadesGroup);

  // ==================== 7) منصة المزاد الملكية في الوسط (تهيئة لمنظور V6-S2 القريب) ====================
  const stageCfg = SOUQ_LAYOUT.stage;
  const stageGroup = new THREE.Group();

  // قاعدة المنصة الحجرية المصقولة متعددة الطبقات مع حواف نحاسية لامعة
  const stagePlinth = new THREE.Mesh(
    trackGeo(
      new THREE.CylinderGeometry(stageCfg.radius + 0.28, stageCfg.radius + 0.38, 0.16, 32)
    ),
    darkStoneTrimMat
  );
  stagePlinth.position.y = 0.08;
  stagePlinth.receiveShadow = true;
  freezeStatic(stagePlinth);
  stageGroup.add(stagePlinth);

  const stageDeck = new THREE.Mesh(
    trackGeo(
      new THREE.CylinderGeometry(stageCfg.radius, stageCfg.radius + 0.16, stageCfg.height, 32)
    ),
    stageStoneMat
  );
  stageDeck.position.y = stageCfg.height * 0.5;
  stageDeck.receiveShadow = true;
  stageDeck.castShadow = true;
  freezeStatic(stageDeck);
  stageGroup.add(stageDeck);

  const stageBrassRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(stageCfg.radius + 0.01, 0.075, 8, 36)),
    brassMat
  );
  stageBrassRim.rotation.x = Math.PI / 2;
  stageBrassRim.position.y = stageCfg.height + 0.015;
  freezeStatic(stageBrassRim);
  stageGroup.add(stageBrassRim);

  const stageInnerInlay = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(2.95, 3.08, 32)),
    brassMat
  );
  stageInnerInlay.rotation.x = -Math.PI / 2;
  stageInnerInlay.position.y = stageCfg.height + 0.008;
  freezeStatic(stageInnerInlay);
  stageGroup.add(stageInnerInlay);

  // درج قصير مزخرف من الجهات الثلاث المفتوحة (الجنوب والشرق والغرب)
  const stepAngles = [0, Math.PI / 2, -Math.PI / 2];
  const stepLowerGeo = trackGeo(new THREE.BoxGeometry(2.1, 0.16, 0.48));
  const stepUpperGeo = trackGeo(new THREE.BoxGeometry(1.92, 0.3, 0.36));
  const stepBrassGeo = trackGeo(new THREE.BoxGeometry(2.12, 0.04, 0.06));

  for (const sAng of stepAngles) {
    const sg = new THREE.Group();
    sg.rotation.y = sAng;

    const sLow = new THREE.Mesh(stepLowerGeo, stageStoneMat);
    sLow.position.set(0, 0.08, stageCfg.radius + 0.28);
    freezeStatic(sLow);
    sg.add(sLow);

    const sHigh = new THREE.Mesh(stepUpperGeo, stageStoneMat);
    sHigh.position.set(0, 0.15, stageCfg.radius + 0.08);
    freezeStatic(sHigh);
    sg.add(sHigh);

    const sNose = new THREE.Mesh(stepBrassGeo, brassMat);
    sNose.position.set(0, 0.165, stageCfg.radius + 0.5);
    freezeStatic(sNose);
    sg.add(sNose);

    freezeStatic(sg);
    stageGroup.add(sg);
  }

  // هالات دفء أرضية مرسومة على المنصة وحول الطاولة
  addLightPool(stageGroup, 0, stageCfg.height + 0.018, 0.1, 10.6);
  addLightPool(stageGroup, 0, stageCfg.height + 0.024, 0.28, 5.4);
  addLightPool(scene, 0, 0.022, 0, 17.5);

  // قوس العرض الشرقي الفاخر (Backdrop Arch) خلف البائع والميزان النحاسي
  const backdropArchGroup = new THREE.Group();
  backdropArchGroup.position.set(0, stageCfg.height, -3.12);

  for (const side of [-1, 1]) {
    const colBase = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.36, 12)),
      darkBrassMat
    );
    colBase.position.set(side * 1.48, 0.18, 0);
    freezeStatic(colBase);
    backdropArchGroup.add(colBase);

    const colShaft = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.18, 0.21, 2.45, 12)),
      walnutWoodMat
    );
    colShaft.position.set(side * 1.48, 1.56, 0);
    colShaft.castShadow = true;
    freezeStatic(colShaft);
    backdropArchGroup.add(colShaft);

    const colCap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.3, 0.2, 0.28, 12)),
      brassMat
    );
    colCap.position.set(side * 1.48, 2.9, 0);
    freezeStatic(colCap);
    backdropArchGroup.add(colCap);

    // جناحان جانبيان من المشربية المنقوشة المضيئة لتأطير البائع
    const wingFrame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.88, 2.35, 0.14)),
      walnutWoodMat
    );
    wingFrame.position.set(side * 2.02, 1.38, 0.24);
    wingFrame.rotation.y = side * -0.38;
    freezeStatic(wingFrame);
    backdropArchGroup.add(wingFrame);

    const wingLit = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.68, 2.05)),
      mashrabiyaLitMat
    );
    wingLit.position.set(side * 1.99, 1.38, 0.32);
    wingLit.rotation.y = side * -0.38;
    freezeStatic(wingLit);
    backdropArchGroup.add(wingLit);

    // فوانيس معلّقة على جانبي قوس البائع
    addLantern(backdropArchGroup, side * 1.25, 2.58, 0.28, 0.19, "#FFB347", true);
  }

  // قمة القوس المذهّبة والفسيفسائية والستارة المخملية العلوية
  const archSpanRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.48, 0.19, 8, 22, Math.PI)),
    brassMat
  );
  archSpanRing.position.set(0, 2.92, 0);
  freezeStatic(archSpanRing);
  backdropArchGroup.add(archSpanRing);

  const archInnerMosaic = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.3, 0.11, 7, 20, Math.PI)),
    mosaicMat
  );
  archInnerMosaic.position.set(0, 2.92, 0.04);
  freezeStatic(archInnerMosaic);
  backdropArchGroup.add(archInnerMosaic);

  const archValance = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.26, 1.26, 0.14, 18, 1, false, 0, Math.PI)),
    crimsonVelvetMat
  );
  archValance.rotation.x = Math.PI / 2;
  archValance.rotation.z = -Math.PI / 2;
  archValance.position.set(0, 2.9, 0.0);
  freezeStatic(archValance);
  backdropArchGroup.add(archValance);

  const archCrestFinial = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.24, 0)),
    gildedDomeMat
  );
  archCrestFinial.scale.set(0.85, 1.45, 0.6);
  archCrestFinial.position.set(0, 4.72, 0);
  freezeStatic(archCrestFinial);
  backdropArchGroup.add(archCrestFinial);

  // هالة إضاءة خلفية دافئة تبرز البائع والميزان والبضاعة كبطل المشهد بدون PointLight إضافي
  const backdropAura = new THREE.Mesh(glowPlaneGeo, glowMat);
  backdropAura.position.set(0, 2.15, -0.08);
  backdropAura.scale.set(4.8, 4.4, 1);
  freezeStatic(backdropAura);
  backdropArchGroup.add(backdropAura);

  freezeStatic(backdropArchGroup);
  stageGroup.add(backdropArchGroup);

  // الميزان النحاسي العملاق أمام قوس الخلفية
  const scaleOffsetZ = -2.45;
  const pedestal = new THREE.Mesh(
    trackGeo(
      new THREE.CylinderGeometry(
        stageCfg.scalePedestal.radius * 0.64,
        stageCfg.scalePedestal.radius * 0.8,
        0.9,
        14
      )
    ),
    darkBrassMat
  );
  pedestal.position.set(0, stageCfg.height + 0.45, scaleOffsetZ);
  pedestal.castShadow = true;
  freezeStatic(pedestal);
  stageGroup.add(pedestal);

  const scalePole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.1, 0.15, 2.35, 10)),
    brassMat
  );
  scalePole.position.set(0, stageCfg.height + 1.98, scaleOffsetZ);
  scalePole.castShadow = true;
  freezeStatic(scalePole);
  stageGroup.add(scalePole);

  const scaleBeam = new THREE.Group();
  scaleBeam.position.set(0, stageCfg.height + 2.95, scaleOffsetZ);

  const beamBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.55, 0.11, 0.13)),
    brassMat
  );
  freezeStatic(beamBar);
  scaleBeam.add(beamBar);

  const rodGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.86, 6));
  const panGeo = trackGeo(new THREE.CylinderGeometry(0.44, 0.28, 0.11, 14));
  for (const side of [-1.16, 1.16]) {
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

  // طاولة المزاد الدائرية بخشب الجوز المعتّق والحواف النحاسية والمفرش المخملي العنّابي
  const tableCenterZ = 0.28;
  const tableRadius = 1.48;
  const tableHeight = 0.68;
  const tabletopY = stageCfg.height + tableHeight;

  const auctionTableGroup = new THREE.Group();
  auctionTableGroup.position.set(0, stageCfg.height, tableCenterZ);

  const tableBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.58, 0.88, 0.17, 18)),
    darkBrassMat
  );
  tableBase.position.y = 0.085;
  freezeStatic(tableBase);
  auctionTableGroup.add(tableBase);

  const tableBaseRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.72, 0.038, 6, 20)),
    brassMat
  );
  tableBaseRing.rotation.x = Math.PI / 2;
  tableBaseRing.position.y = 0.16;
  freezeStatic(tableBaseRing);
  auctionTableGroup.add(tableBaseRing);

  const tablePedestal = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.35, 0.48, tableHeight - 0.16, 16)),
    walnutWoodMat
  );
  tablePedestal.position.y = 0.08 + (tableHeight - 0.16) * 0.5;
  freezeStatic(tablePedestal);
  auctionTableGroup.add(tablePedestal);

  const tableTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(tableRadius, tableRadius * 0.95, 0.15, 28)),
    walnutWoodMat
  );
  tableTop.position.y = tableHeight - 0.04;
  tableTop.receiveShadow = true;
  tableTop.castShadow = true;
  freezeStatic(tableTop);
  auctionTableGroup.add(tableTop);

  const tableRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(tableRadius - 0.015, 0.058, 8, 32)),
    brassMat
  );
  tableRim.rotation.x = Math.PI / 2;
  tableRim.position.y = tableHeight + 0.012;
  freezeStatic(tableRim);
  auctionTableGroup.add(tableRim);

  // مفرش الطاولة المخملي العنّابي مع الحافة الذهبية والمسامير النحاسية
  const tableCloth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(tableRadius - 0.16, tableRadius - 0.14, 0.03, 28)),
    crimsonVelvetMat
  );
  tableCloth.position.y = tableHeight + 0.038;
  tableCloth.receiveShadow = true;
  freezeStatic(tableCloth);
  auctionTableGroup.add(tableCloth);

  const tableClothTrim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(tableRadius - 0.17, 0.026, 6, 28)),
    brassMat
  );
  tableClothTrim.rotation.x = Math.PI / 2;
  tableClothTrim.position.y = tableHeight + 0.052;
  freezeStatic(tableClothTrim);
  auctionTableGroup.add(tableClothTrim);

  const tableCenterMedallion = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.32, 0.38, 24)),
    brassMat
  );
  tableCenterMedallion.rotation.x = -Math.PI / 2;
  tableCenterMedallion.position.y = tableHeight + 0.056;
  freezeStatic(tableCenterMedallion);
  auctionTableGroup.add(tableCenterMedallion);

  freezeStatic(auctionTableGroup);
  stageGroup.add(auctionTableGroup);

  // 6 كراسي/مقاعد فخمة بمساند ظهر منحنية ووسائد مخملية (بنفس مواضع auctionSeatPositions)
  const chairFrameGeo = trackGeo(new THREE.CylinderGeometry(0.35, 0.39, 0.23, 14));
  const chairCushionGeo = trackGeo(new THREE.CylinderGeometry(0.33, 0.34, 0.11, 14));
  const chairBrassRingGeo = trackGeo(new THREE.TorusGeometry(0.345, 0.028, 6, 16));
  const chairBackPostGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.042, 0.5, 8));
  const chairBackArchGeo = trackGeo(
    new THREE.TorusGeometry(0.28, 0.042, 7, 14, Math.PI * 0.85)
  );
  const chairBackPadGeo = trackGeo(
    new THREE.CylinderGeometry(0.31, 0.31, 0.28, 12, 1, true, -Math.PI * 0.34, Math.PI * 0.68)
  );
  const chairFinialGeo = trackGeo(new THREE.SphereGeometry(0.05, 7, 6));

  const seatArcAngles = [
    Math.PI * 0.88,
    Math.PI * 0.62,
    Math.PI * 0.38,
    Math.PI * 0.12,
    -Math.PI * 0.16,
    Math.PI * 1.16,
  ];
  const seatRadius = 2.48;
  const auctionSeatPositions: Array<{ x: number; y: number; z: number; yaw: number }> = [];

  for (let i = 0; i < 6; i++) {
    const ang = seatArcAngles[i];
    const sx = Math.cos(ang) * seatRadius;
    const sz = tableCenterZ + Math.sin(ang) * seatRadius;
    const syaw = Math.atan2(-sx, tableCenterZ - sz);
    auctionSeatPositions.push({ x: sx, y: stageCfg.height, z: sz, yaw: syaw });

    const chair = new THREE.Group();
    chair.position.set(sx, stageCfg.height, sz);
    chair.rotation.y = syaw; // +Z المحلي يتجه نحو الطاولة، و -Z خلف ظهر التاجر الجالس

    const cBase = new THREE.Mesh(chairFrameGeo, walnutWoodMat);
    cBase.position.y = 0.115;
    cBase.castShadow = true;
    freezeStatic(cBase);
    chair.add(cBase);

    const vMat = i % 2 === 0 ? crimsonVelvetMat : tealVelvetMat;
    const cCushion = new THREE.Mesh(chairCushionGeo, vMat);
    cCushion.position.y = 0.28;
    freezeStatic(cCushion);
    chair.add(cCushion);

    const cRing = new THREE.Mesh(chairBrassRingGeo, brassMat);
    cRing.rotation.x = Math.PI / 2;
    cRing.position.y = 0.235;
    freezeStatic(cRing);
    chair.add(cRing);

    // مسند الظهر المنحني المخملي خلف المقعد (-Z)
    for (const px of [-0.25, 0.25]) {
      const post = new THREE.Mesh(chairBackPostGeo, walnutWoodMat);
      post.position.set(px, 0.48, -0.25);
      post.rotation.x = -0.14;
      freezeStatic(post);
      chair.add(post);

      const finial = new THREE.Mesh(chairFinialGeo, brassMat);
      finial.position.set(px, 0.74, -0.29);
      freezeStatic(finial);
      chair.add(finial);
    }

    const backPad = new THREE.Mesh(chairBackPadGeo, vMat);
    backPad.rotation.y = Math.PI;
    backPad.position.set(0, 0.54, -0.02);
    freezeStatic(backPad);
    chair.add(backPad);

    const topRail = new THREE.Mesh(chairBackArchGeo, walnutWoodMat);
    topRail.rotation.x = Math.PI * 0.42;
    topRail.rotation.z = Math.PI * 0.075;
    topRail.position.set(0, 0.7, -0.05);
    freezeStatic(topRail);
    chair.add(topRail);

    freezeStatic(chair);
    stageGroup.add(chair);
  }

  // موضع البائع في الجهة الشمالية مواجه للطاولة والكاميرا
  const auctionSellerSpot = {
    x: 0,
    y: stageCfg.height,
    z: tableCenterZ - tableRadius - 0.52,
    yaw: 0,
  };

  // ==================== 8) نماذج الأجيال الأربعة (PBR لامعة ومكبّرة ~1.3x) ====================
  const auctionItemGroup = new THREE.Group();
  auctionItemGroup.position.set(0, tabletopY + 0.055, tableCenterZ);
  auctionItemGroup.visible = false;

  const auctionHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: "#E9C46A",
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );

  const auctionHaloRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.56, 0.94, 26)),
    auctionHaloMat
  );
  auctionHaloRing.rotation.x = -Math.PI / 2;
  auctionHaloRing.position.y = 0.02;
  auctionItemGroup.add(auctionHaloRing);

  const auctionHaloDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.68, 22)),
    auctionHaloMat
  );
  auctionHaloDisc.rotation.x = -Math.PI / 2;
  auctionHaloDisc.position.y = 0.015;
  auctionItemGroup.add(auctionHaloDisc);

  const auctionItemMesh = new THREE.Group();
  auctionItemMesh.position.y = 0.36;
  auctionItemMesh.scale.setScalar(1.3); // تكبير حجم البضاعة المعروضة فوق الطاولة ~1.3x

  const gemGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#ffe184",
      emissive: new THREE.Color("#7a4f00"),
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.85,
    })
  );
  const rubyGemMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#ff5c4d",
      emissive: new THREE.Color("#9e1912"),
      emissiveIntensity: 0.55,
      roughness: 0.12,
      metalness: 0.18,
    })
  );
  const emeraldGemMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#3ff0c8",
      emissive: new THREE.Color("#0c6e58"),
      emissiveIntensity: 0.48,
      roughness: 0.14,
      metalness: 0.16,
    })
  );
  const sapphireGemMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#7cc4ff",
      emissive: new THREE.Color("#17568f"),
      emissiveIntensity: 0.52,
      roughness: 0.14,
      metalness: 0.22,
    })
  );
  const pearlMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#fff7e4",
      emissive: new THREE.Color("#4f422b"),
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.12,
    })
  );
  const turquoiseEnamelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#2ab0a1",
      roughness: 0.2,
      metalness: 0.25,
    })
  );

  // 1) الجيل الملكي: صندوق خزينة خشب جوز ومذهّب بتاج ملكي مرصع
  const royalRoot = new THREE.Group();
  const royalBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.68, 0.38, 0.56)),
    walnutWoodMat
  );
  royalBase.position.y = -0.05;
  royalRoot.add(royalBase);

  const royalBand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.72, 0.085, 0.6)),
    gildedDomeMat
  );
  royalBand.position.y = 0.06;
  royalRoot.add(royalBand);

  const royalClasp = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.16, 0.17, 0.075)),
    gemGoldMat
  );
  royalClasp.position.set(0, 0.1, 0.3);
  royalRoot.add(royalClasp);

  const royalLidPivot = new THREE.Group();
  royalLidPivot.position.set(0, 0.14, -0.26);
  const royalLid = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.7, 0.14, 0.58)),
    walnutWoodMat
  );
  royalLid.position.set(0, 0.065, 0.26);
  royalLidPivot.add(royalLid);

  const royalCrownRing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.21, 0.165, 0.125, 10)),
    gildedDomeMat
  );
  royalCrownRing.position.set(0, 0.19, 0.26);
  royalLidPivot.add(royalCrownRing);

  const royalSpikeGeo = trackGeo(new THREE.ConeGeometry(0.052, 0.135, 5));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const sp = new THREE.Mesh(royalSpikeGeo, gemGoldMat);
    sp.position.set(Math.cos(a) * 0.155, 0.295, 0.26 + Math.sin(a) * 0.155);
    royalLidPivot.add(sp);
  }
  const royalGem = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.105, 0)),
    gemGoldMat
  );
  royalGem.position.set(0, 0.345, 0.26);
  royalLidPivot.add(royalGem);
  royalRoot.add(royalLidPivot);
  auctionItemMesh.add(royalRoot);

  // 2) جيل العطّارين: قارورة مسك وعود فيروزية مطلية بالمينا والذهب
  const perfumerRoot = new THREE.Group();
  perfumerRoot.visible = false;
  const flaskFoot = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.31, 0.1, 14)),
    gildedDomeMat
  );
  flaskFoot.position.y = -0.2;
  perfumerRoot.add(flaskFoot);

  const flaskBelly = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.325, 16, 14)),
    turquoiseEnamelMat
  );
  flaskBelly.scale.set(1, 0.92, 1);
  flaskBelly.position.y = 0.02;
  perfumerRoot.add(flaskBelly);

  const flaskCollar = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.255, 0.04, 7, 18)),
    gildedDomeMat
  );
  flaskCollar.rotation.x = Math.PI / 2;
  flaskCollar.position.y = 0.14;
  perfumerRoot.add(flaskCollar);

  const flaskNeck = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.1, 0.15, 0.24, 12)),
    turquoiseEnamelMat
  );
  flaskNeck.position.y = 0.28;
  perfumerRoot.add(flaskNeck);

  const perfumerLidPivot = new THREE.Group();
  perfumerLidPivot.position.set(0, 0.4, 0);
  const flaskStopper = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.135, 0.24, 10)),
    emeraldGemMat
  );
  flaskStopper.position.y = 0.11;
  perfumerLidPivot.add(flaskStopper);
  const flaskFinial = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.062, 8, 7)),
    gemGoldMat
  );
  flaskFinial.position.y = 0.24;
  perfumerLidPivot.add(flaskFinial);
  perfumerRoot.add(perfumerLidPivot);
  auctionItemMesh.add(perfumerRoot);

  // 3) جيل الرحّالة: إسطرلاب نحاسي مصقول بنواة نجمية زرقاء
  const travelerRoot = new THREE.Group();
  travelerRoot.visible = false;
  const astroBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.26, 0.34, 0.12, 14)),
    darkBrassMat
  );
  astroBase.position.y = -0.19;
  travelerRoot.add(astroBase);

  const astroStem = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 10)),
    gildedDomeMat
  );
  astroStem.position.y = -0.07;
  travelerRoot.add(astroStem);

  const astroOuterRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.325, 0.044, 8, 22)),
    gildedDomeMat
  );
  astroOuterRing.position.y = 0.24;
  travelerRoot.add(astroOuterRing);

  const travelerLidPivot = new THREE.Group();
  travelerLidPivot.position.set(0, 0.24, 0);
  const astroInnerRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.225, 0.032, 7, 18)),
    sapphireGemMat
  );
  astroInnerRing.rotation.y = Math.PI / 3;
  travelerLidPivot.add(astroInnerRing);

  const astroCrossBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.42, 0.04, 0.04)),
    gildedDomeMat
  );
  astroCrossBar.rotation.z = Math.PI / 5;
  travelerLidPivot.add(astroCrossBar);

  const astroStarCore = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.115, 0)),
    sapphireGemMat
  );
  travelerLidPivot.add(astroStarCore);
  travelerRoot.add(travelerLidPivot);
  auctionItemMesh.add(travelerRoot);

  // 4) جيل الكنوز: علبة مخملية مذهّبة مفتوحة بياقوتة وزمرد ولؤلؤ
  const treasureRoot = new THREE.Group();
  treasureRoot.visible = false;
  const casketBase = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.365, 0)),
    crimsonVelvetMat
  );
  casketBase.scale.set(1.15, 0.52, 1.0);
  casketBase.position.y = -0.06;
  treasureRoot.add(casketBase);

  const casketRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.345, 0.042, 7, 16)),
    gildedDomeMat
  );
  casketRim.rotation.x = Math.PI / 2;
  casketRim.position.y = 0.05;
  treasureRoot.add(casketRim);

  const mainRuby = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.205, 0)),
    rubyGemMat
  );
  mainRuby.scale.set(0.95, 1.25, 0.95);
  mainRuby.position.y = 0.22;
  treasureRoot.add(mainRuby);

  const sideGemGeo = trackGeo(new THREE.OctahedronGeometry(0.088, 0));
  const sideEmerald = new THREE.Mesh(sideGemGeo, emeraldGemMat);
  sideEmerald.position.set(-0.18, 0.12, 0.12);
  treasureRoot.add(sideEmerald);

  const sidePearl = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.078, 10, 9)),
    pearlMat
  );
  sidePearl.position.set(0.18, 0.12, 0.11);
  treasureRoot.add(sidePearl);

  const treasureLidPivot = new THREE.Group();
  treasureLidPivot.position.set(0, 0.08, -0.26);
  const casketOpenBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.54, 0.09, 0.42)),
    crimsonVelvetMat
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

  // عملات وشرارات الاحتفال بالبيع
  const saleCoinGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.024, 10));
  const saleSparkGeo = trackGeo(new THREE.OctahedronGeometry(0.062, 0));
  const saleParticles: SaleParticleSlot[] = [];

  for (let i = 0; i < 18; i++) {
    const isCoin = i % 3 !== 0;
    const pMesh = new THREE.Mesh(
      isCoin ? saleCoinGeo : saleSparkGeo,
      i % 2 === 0 ? gemGoldMat : getBasic("#FFB347")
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
      baseScale: isCoin ? 1.1 : 1.0,
    });
  }

  auctionItemGroup.add(auctionItemMesh);
  stageGroup.add(auctionItemGroup);

  // مجثم الببغاء المصقول في نفس إحداثيات الاصطدام
  const px = stageCfg.parrotPerch.x;
  const pz = stageCfg.parrotPerch.z;
  const perchBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.18, 0.25, 0.14, 10)),
    darkBrassMat
  );
  perchBase.position.set(px, stageCfg.height + 0.07, pz);
  freezeStatic(perchBase);
  stageGroup.add(perchBase);

  const perchPole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.055, 0.09, 1.58, 10)),
    brassMat
  );
  perchPole.position.set(px, stageCfg.height + 0.85, pz);
  freezeStatic(perchPole);
  stageGroup.add(perchPole);

  const perchBar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.62, 8)),
    walnutWoodMat
  );
  perchBar.rotation.z = Math.PI / 2;
  perchBar.position.set(px, stageCfg.height + 1.66, pz);
  freezeStatic(perchBar);
  stageGroup.add(perchBar);

  // مجسم الببغاء الكرتوني الأنيق
  const parrotGroup = new THREE.Group();
  parrotGroup.position.set(px, stageCfg.height + 1.88, pz);
  parrotGroup.rotation.y = -0.55;

  const parrotBody = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.155, 10, 8)),
    getStdColor("#2a9d8f", 0.55)
  );
  parrotBody.scale.set(0.88, 1.32, 0.92);
  freezeStatic(parrotBody);
  parrotGroup.add(parrotBody);

  const parrotHead = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.11, 9, 8)),
    getStdColor("#f4a300", 0.5)
  );
  parrotHead.position.set(0, 0.2, 0.04);
  freezeStatic(parrotHead);
  parrotGroup.add(parrotHead);

  const parrotBeak = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.045, 0.11, 6)),
    getStdColor("#2b2438", 0.4)
  );
  parrotBeak.rotation.x = Math.PI * 0.58;
  parrotBeak.position.set(0, 0.18, 0.15);
  freezeStatic(parrotBeak);
  parrotGroup.add(parrotBeak);

  const parrotTail = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.065, 0.34, 5)),
    getStdColor("#e76f51", 0.55)
  );
  parrotTail.rotation.x = Math.PI * 0.88;
  parrotTail.position.set(0, -0.24, -0.09);
  freezeStatic(parrotTail);
  parrotGroup.add(parrotTail);

  freezeStatic(parrotGroup);
  stageGroup.add(parrotGroup);

  scene.add(stageGroup);

  // ثريا الفانوس المركزي فوق المنصة
  addLantern(scene, 0, 6.2, 0.1, 0.52, "#FFB347", true);

  // ==================== 9) ذرّات الغبار الذهبي الناعمة (~60 نقطة خفيفة) ====================
  const dustCount = 60;
  const dustPos = new Float32Array(dustCount * 3);
  const dustBase = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount);

  for (let i = 0; i < dustCount; i++) {
    const ang = nextRand() * Math.PI * 2;
    const rad = 0.5 + nextRand() * 4.9;
    const dx = Math.cos(ang) * rad;
    const dy = 0.9 + nextRand() * 5.2;
    const dz = Math.sin(ang) * rad;
    const i3 = i * 3;
    dustPos[i3] = dx;
    dustPos[i3 + 1] = dy;
    dustPos[i3 + 2] = dz;
    dustBase[i3] = dx;
    dustBase[i3 + 1] = dy;
    dustBase[i3 + 2] = dz;
    dustSeeds[i] = nextRand() * Math.PI * 2;
  }

  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dustMat = trackMat(
    new THREE.PointsMaterial({
      map: texSet.goldDustTex,
      color: "#ffd984",
      size: 0.24,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const goldenDust = new THREE.Points(dustGeo, dustMat);
  scene.add(goldenDust);

  // ==================== 10) نافورة الواحة المثمّنة المنحوتة وبلاط الفسيفساء الفيروزي ====================
  const fCfg = SOUQ_LAYOUT.fountain;
  const fountainGroup = new THREE.Group();
  fountainGroup.position.set(fCfg.x, 0, fCfg.z);

  const fStepBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(fCfg.radius + 0.14, fCfg.radius + 0.22, 0.16, 8)),
    darkStoneTrimMat
  );
  fStepBase.position.y = 0.08;
  fStepBase.receiveShadow = true;
  freezeStatic(fStepBase);
  fountainGroup.add(fStepBase);

  const basinOuter = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(fCfg.radius, fCfg.radius + 0.08, 0.68, 8)),
    stageStoneMat
  );
  basinOuter.position.y = 0.36;
  basinOuter.castShadow = true;
  basinOuter.receiveShadow = true;
  freezeStatic(basinOuter);
  fountainGroup.add(basinOuter);

  const basinMosaicWall = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(fCfg.radius - 0.12, fCfg.radius - 0.16, 0.22, 8)),
    mosaicMat
  );
  basinMosaicWall.position.y = 0.64;
  freezeStatic(basinMosaicWall);
  fountainGroup.add(basinMosaicWall);

  const basinBrassRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(fCfg.radius - 0.04, 0.055, 6, 8)),
    brassMat
  );
  basinBrassRim.rotation.x = Math.PI / 2;
  basinBrassRim.position.y = 0.72;
  freezeStatic(basinBrassRim);
  fountainGroup.add(basinBrassRim);

  const waterSurfaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#2ec4b6",
      emissive: new THREE.Color("#0e4a48"),
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.18,
      transparent: true,
      opacity: 0.88,
    })
  );
  const waterDisk = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(fCfg.radius - 0.2, 8)),
    waterSurfaceMat
  );
  waterDisk.rotation.x = -Math.PI / 2;
  waterDisk.position.y = 0.76;
  freezeStatic(waterDisk);
  fountainGroup.add(waterDisk);

  const waterRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: "#d4fff9",
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  const waterRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.42, 0.58, 16)),
    waterRingMat
  );
  waterRing.rotation.x = -Math.PI / 2;
  waterRing.position.y = 0.775;
  fountainGroup.add(waterRing);

  const fountainStem = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.36, 1.25, 8)),
    carvedStoneTrimMat
  );
  fountainStem.position.y = 0.98;
  freezeStatic(fountainStem);
  fountainGroup.add(fountainStem);

  const upperBowl = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.68, 0.28, 0.26, 8)),
    mosaicMat
  );
  upperBowl.position.y = 1.52;
  freezeStatic(upperBowl);
  fountainGroup.add(upperBowl);

  const spoutFinial = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.1, 0.16, 0.42, 8)),
    brassMat
  );
  spoutFinial.position.y = 1.78;
  freezeStatic(spoutFinial);
  fountainGroup.add(spoutFinial);

  const waterCrest = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.26, 10, 8)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: "#a8fff4",
        emissive: new THREE.Color("#298a82"),
        emissiveIntensity: 0.55,
        roughness: 0.1,
        transparent: true,
        opacity: 0.85,
      })
    )
  );
  waterCrest.scale.set(1, 1.25, 1);
  waterCrest.position.y = 2.06;
  freezeStatic(waterCrest);
  fountainGroup.add(waterCrest);

  addLightPool(fountainGroup, 0, 0.025, 0, 4.8);
  freezeStatic(fountainGroup);
  scene.add(fountainGroup);

  // ==================== 11) الأكشاك الستة بخامات الخشب والمظلات المقلمة والبضائع المكدّسة ====================
  const stallCounterGeo = trackGeo(new THREE.BoxGeometry(3.85, 1.05, 1.78));
  const stallTopGeo = trackGeo(new THREE.BoxGeometry(4.06, 0.14, 1.98));
  const stallPostGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.095, 2.95, 8));
  const stallCanopyGeo = trackGeo(new THREE.BoxGeometry(4.24, 0.16, 2.65));
  const stallValanceGeo = trackGeo(new THREE.BoxGeometry(4.26, 0.28, 0.12));
  const stallBackShelfGeo = trackGeo(new THREE.BoxGeometry(3.65, 0.1, 0.45));

  const sackGeo = trackGeo(new THREE.CylinderGeometry(0.26, 0.3, 0.38, 10));
  const spiceConeGeo = trackGeo(new THREE.ConeGeometry(0.24, 0.22, 10));
  const silkRollGeo = trackGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.68, 10));
  const ewerBodyGeo = trackGeo(new THREE.SphereGeometry(0.19, 10, 8));
  const ewerNeckGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.1, 0.28, 8));
  const woodenCrateGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.42, 0.5));
  const ceramicJarGeo = trackGeo(new THREE.CylinderGeometry(0.17, 0.24, 0.56, 10));

  const burlapMat = getStdColor("#b58f63", 0.9);

  SOUQ_LAYOUT.stalls.forEach((stall, sIdx) => {
    const g = new THREE.Group();
    g.position.set(stall.x, 0, stall.z);
    g.rotation.y = stall.rotY;

    const counter = new THREE.Mesh(stallCounterGeo, walnutWoodMat);
    counter.position.set(0, 0.525, 0);
    counter.castShadow = true;
    counter.receiveShadow = true;
    freezeStatic(counter);
    g.add(counter);

    // واجهة أمامية مزخرفة للكشك مع سجاد أمامي صغير
    const counterCarpetFront = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(2.6, 0.68)),
      carpetSquareMat
    );
    counterCarpetFront.position.set(0, 0.56, 0.9);
    freezeStatic(counterCarpetFront);
    g.add(counterCarpetFront);

    const counterTop = new THREE.Mesh(stallTopGeo, lightCedarMat);
    counterTop.position.set(0, 1.09, 0.05);
    counterTop.receiveShadow = true;
    freezeStatic(counterTop);
    g.add(counterTop);

    for (const px of [-1.8, 1.8]) {
      for (const pz of [-0.76, 0.76]) {
        const post = new THREE.Mesh(stallPostGeo, walnutWoodMat);
        post.position.set(px, 1.475, pz);
        freezeStatic(post);
        g.add(post);
      }
    }

    // رف خلفي لعرض البضائع المكدسة
    const shelf = new THREE.Mesh(stallBackShelfGeo, walnutWoodMat);
    shelf.position.set(0, 1.72, -0.58);
    freezeStatic(shelf);
    g.add(shelf);

    // مظلة مقلّمة منسدلة
    const canopyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: stall.canopyColor,
        map: texSet.canopyStripeColor,
        roughness: 0.76,
        metalness: 0.04,
      })
    );
    const canopyMain = new THREE.Mesh(stallCanopyGeo, canopyMat);
    canopyMain.position.set(0, 2.95, 0.16);
    canopyMain.rotation.x = 0.22;
    canopyMain.castShadow = true;
    freezeStatic(canopyMain);
    g.add(canopyMain);

    const valance = new THREE.Mesh(stallValanceGeo, getStdColor(stall.accentColor, 0.68));
    valance.position.set(0, 2.6, 1.44);
    freezeStatic(valance);
    g.add(valance);

    // بضائع مكدّسة غنية حسب تخصص كل كشك
    if (sIdx === 0) {
      // كشك التوابل: أكياس خيش وأكوام بهارات ملونة (زعفران، سماق، كركم، هيل)
      const spiceColors = ["#f4a300", "#b8293d", "#e87121", "#4d7c3e"];
      for (let k = 0; k < 4; k++) {
        const sx = -1.25 + k * 0.68;
        const sack = new THREE.Mesh(sackGeo, burlapMat);
        sack.position.set(sx, 1.32, 0.22 + (k % 2) * 0.15);
        freezeStatic(sack);
        g.add(sack);

        const mound = new THREE.Mesh(spiceConeGeo, getStdColor(spiceColors[k], 0.85));
        mound.position.set(sx, 1.59, 0.22 + (k % 2) * 0.15);
        freezeStatic(mound);
        g.add(mound);
      }
    } else if (sIdx === 1 || sIdx === 5) {
      // كشك العطور وكشك التحف: أباريق نحاسية وقوارير عطر وجرار وصناديق مطعّمة
      for (let k = 0; k < 3; k++) {
        const ex = -1.1 + k * 0.72;
        const eBody = new THREE.Mesh(ewerBodyGeo, k % 2 === 0 ? brassMat : turquoiseEnamelMat);
        eBody.scale.set(1, 1.25, 1);
        eBody.position.set(ex, 1.35, 0.2);
        freezeStatic(eBody);
        g.add(eBody);

        const eNeck = new THREE.Mesh(ewerNeckGeo, brassMat);
        eNeck.position.set(ex, 1.62, 0.2);
        freezeStatic(eNeck);
        g.add(eNeck);
      }
      const crate = new THREE.Mesh(woodenCrateGeo, walnutWoodMat);
      crate.position.set(1.2, 1.36, 0.1);
      freezeStatic(crate);
      g.add(crate);
    } else if (sIdx === 2) {
      // كشك الأقمشة: لفائف حرير ومخمل مكدّسة أفقياً وعمودياً
      const silkMats = [crimsonVelvetMat, tealVelvetMat, saffronVelvetMat, indigoVelvetMat];
      for (let k = 0; k < 5; k++) {
        const roll = new THREE.Mesh(silkRollGeo, silkMats[k % silkMats.length]);
        if (k < 3) {
          roll.rotation.z = Math.PI / 2;
          roll.rotation.y = 0.2;
          roll.position.set(-0.95 + k * 0.55, 1.29 + (k % 2) * 0.2, 0.25);
        } else {
          roll.position.set(0.55 + (k - 3) * 0.42, 1.48, -0.05);
        }
        freezeStatic(roll);
        g.add(roll);
      }
    } else {
      // كشك الجواهر وكشك الأدوات: صناديق خشبية، صواني مخملية ببلورات لامعة وأباريق
      const tray = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.15, 0.08, 0.65)),
        crimsonVelvetMat
      );
      tray.position.set(-0.65, 1.2, 0.25);
      freezeStatic(tray);
      g.add(tray);

      const gemMats = [rubyGemMat, emeraldGemMat, sapphireGemMat, gemGoldMat];
      for (let k = 0; k < 4; k++) {
        const gItem = new THREE.Mesh(sideGemGeo, gemMats[k]);
        gItem.position.set(-1.0 + k * 0.24, 1.3, 0.25 + (k % 2) * 0.12);
        freezeStatic(gItem);
        g.add(gItem);
      }

      const crate = new THREE.Mesh(woodenCrateGeo, walnutWoodMat);
      crate.position.set(0.75, 1.36, 0.18);
      freezeStatic(crate);
      g.add(crate);

      const jar = new THREE.Mesh(ceramicJarGeo, turquoiseEnamelMat);
      jar.position.set(1.38, 1.44, -0.05);
      freezeStatic(jar);
      g.add(jar);
    }

    // جرار وصناديق فوق الرف الخلفي لكل كشك
    for (const rx of [-1.15, 0, 1.15]) {
      const shelfJar = new THREE.Mesh(
        ceramicJarGeo,
        rx === 0 ? brassMat : carvedStoneTrimMat
      );
      shelfJar.scale.setScalar(0.76);
      shelfJar.position.set(rx, 1.98, -0.58);
      freezeStatic(shelfJar);
      g.add(shelfJar);
    }

    // فانوسان معلّقان وهالة دفء أرضية أمام الكشك
    addLantern(g, -1.35, 2.38, 1.36, 0.16, "#FFB347", false);
    addLantern(g, 1.35, 2.38, 1.36, 0.16, "#F4A300", false);
    addLightPool(g, 0, 0.024, 1.45, 3.8);

    freezeStatic(g);
    scene.add(g);
  });

  // ==================== 12) مجالس الضيافة الفاخرة في الزوايا الأربع (الخلوات) ====================
  const alcovePillarGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.17, 3.85, 10));
  const alcoveCurtainGeo = trackGeo(new THREE.PlaneGeometry(2.05, 3.35));
  const cushionBoxGeo = trackGeo(new THREE.BoxGeometry(1.35, 0.24, 0.62));
  const bolsterGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 1.15, 10));
  const brazierBaseGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.32, 0.52, 8));
  const brazierTopGeo = trackGeo(new THREE.ConeGeometry(0.22, 0.36, 8));

  const curtainMatCache = new Map<string, THREE.MeshStandardMaterial>();

  for (const alcove of SOUQ_LAYOUT.alcoves) {
    const ag = new THREE.Group();
    ag.position.set(alcove.x, 0, alcove.z);

    // سجادة شرقية فاخرة بإطار ذهبي
    const rug = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(alcove.halfX * 2 - 0.1, alcove.halfZ * 2 - 0.1)),
      carpetSquareMat
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.y = 0.022;
    rug.receiveShadow = true;
    freezeStatic(rug);
    ag.add(rug);

    addLightPool(ag, 0, 0.032, 0, 5.4);

    const innerX = alcove.openDirX * alcove.halfX;
    const innerZ = alcove.openDirZ * alcove.halfZ;
    const backX = -alcove.openDirX;
    const backZ = -alcove.openDirZ;

    // أعمدة خشبية منحوتة وسقف مشربية دافئ للمجلس
    for (const [px, pz] of [
      [innerX, innerZ],
      [-innerX, innerZ],
      [innerX, -innerZ],
    ]) {
      const post = new THREE.Mesh(alcovePillarGeo, walnutWoodMat);
      post.position.set(px, 1.92, pz);
      freezeStatic(post);
      ag.add(post);
    }

    const roof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(alcove.halfX * 2 + 0.4, 0.28, alcove.halfZ * 2 + 0.4)),
      walnutWoodMat
    );
    roof.position.set(0, 3.88, 0);
    freezeStatic(roof);
    ag.add(roof);

    const roofTrim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(alcove.halfX * 2 + 0.46, 0.1, alcove.halfZ * 2 + 0.46)),
      brassMat
    );
    roofTrim.position.set(0, 4.04, 0);
    freezeStatic(roofTrim);
    ag.add(roofTrim);

    // وسائد ومساند مخملية مرتّبة بمحاذاة الجدارين الخلفيين مع ترك وسط المجلس والمدخل حرّين للعبور
    const mainCushionMat =
      alcove.index % 2 === 1 ? crimsonVelvetMat : tealVelvetMat;
    const accentBolsterMat =
      alcove.index % 2 === 1 ? saffronVelvetMat : crimsonVelvetMat;

    const cushionA = new THREE.Mesh(cushionBoxGeo, mainCushionMat);
    cushionA.position.set(0, 0.13, backZ * (alcove.halfZ - 0.42));
    freezeStatic(cushionA);
    ag.add(cushionA);

    const bolsterA = new THREE.Mesh(bolsterGeo, accentBolsterMat);
    bolsterA.rotation.z = Math.PI / 2;
    bolsterA.position.set(0, 0.34, backZ * (alcove.halfZ - 0.24));
    freezeStatic(bolsterA);
    ag.add(bolsterA);

    const cushionB = new THREE.Mesh(cushionBoxGeo, mainCushionMat);
    cushionB.rotation.y = Math.PI / 2;
    cushionB.position.set(backX * (alcove.halfX - 0.42), 0.13, 0);
    freezeStatic(cushionB);
    ag.add(cushionB);

    const bolsterB = new THREE.Mesh(bolsterGeo, accentBolsterMat);
    bolsterB.rotation.x = Math.PI / 2;
    bolsterB.position.set(backX * (alcove.halfX - 0.24), 0.34, 0);
    freezeStatic(bolsterB);
    ag.add(bolsterB);

    // مبخرة / فانوس أرضي نحاسي وجرة فخارية في الزاوية الخلفية للمجلس
    const cornerX = backX * (alcove.halfX - 0.48);
    const cornerZ = backZ * (alcove.halfZ - 0.48);
    const brazierBase = new THREE.Mesh(brazierBaseGeo, brassMat);
    brazierBase.position.set(cornerX, 0.26, cornerZ);
    freezeStatic(brazierBase);
    ag.add(brazierBase);

    const brazierCap = new THREE.Mesh(brazierTopGeo, darkBrassMat);
    brazierCap.position.set(cornerX, 0.68, cornerZ);
    freezeStatic(brazierCap);
    ag.add(brazierCap);

    const majlisJar = new THREE.Mesh(ceramicJarGeo, turquoiseEnamelMat);
    majlisJar.position.set(cornerX - backX * 0.62, 0.28, cornerZ);
    freezeStatic(majlisJar);
    ag.add(majlisJar);

    // ستائر مخملية ناعمة متحركة
    let curtainMat = curtainMatCache.get(alcove.curtainColor);
    if (!curtainMat) {
      curtainMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: alcove.curtainColor,
          map: texSet.velvetColor,
          bumpMap: texSet.velvetBump,
          bumpScale: 0.025,
          roughness: 0.72,
          transparent: true,
          opacity: 0.86,
          side: THREE.DoubleSide,
        })
      );
      curtainMatCache.set(alcove.curtainColor, curtainMat);
    }

    const curtainSideA = new THREE.Mesh(alcoveCurtainGeo, curtainMat);
    curtainSideA.position.set(innerX * 0.52, 1.9, innerZ);
    ag.add(curtainSideA);
    curtains.push(curtainSideA);

    const curtainSideB = new THREE.Mesh(alcoveCurtainGeo, curtainMat);
    curtainSideB.rotation.y = Math.PI / 2;
    curtainSideB.position.set(innerX, 1.9, innerZ * 0.52);
    ag.add(curtainSideB);
    curtains.push(curtainSideB);

    addLantern(ag, 0, 3.18, 0, 0.27, "#FFB347", true);

    freezeStatic(ag);
    scene.add(ag);
  }

  // ==================== 13) حبال الفوانيس العنبرية المعلّقة عبر الساحة المفتوحة ====================
  const ropeMat = trackMat(new THREE.LineBasicMaterial({ color: 0x3f2b1d }));
  const ropeSpans: Array<[THREE.Vector3, THREE.Vector3, number]> = [
    [new THREE.Vector3(0, 6.65, 0.1), new THREE.Vector3(0, 8.6, -arena + 0.3), 1.0],
    [new THREE.Vector3(0, 6.65, 0.1), new THREE.Vector3(0, 8.6, arena - 0.3), 1.0],
    [new THREE.Vector3(0, 6.65, 0.1), new THREE.Vector3(-arena + 0.3, 8.6, 0), 1.0],
    [new THREE.Vector3(0, 6.65, 0.1), new THREE.Vector3(arena - 0.3, 8.6, 0), 1.0],
    [
      new THREE.Vector3(-arena + 0.4, 9.1, -9.2),
      new THREE.Vector3(arena - 0.4, 9.1, -9.2),
      1.35,
    ],
    [
      new THREE.Vector3(-arena + 0.4, 9.1, 9.2),
      new THREE.Vector3(arena - 0.4, 9.1, 9.2),
      1.35,
    ],
  ];

  for (const [start, end, sag] of ropeSpans) {
    const segs = 8;
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = new THREE.Vector3().lerpVectors(start, end, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      points.push(p);
    }
    const lineGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(points));
    const line = new THREE.Line(lineGeo, ropeMat);
    freezeStatic(line);
    scene.add(line);

    for (const idx of [2, 4, 6]) {
      const lp = points[idx];
      addLantern(
        scene,
        lp.x,
        lp.y - 0.2,
        lp.z,
        0.18,
        idx === 4 ? "#F4A300" : "#FFB347",
        idx === 4
      );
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
    goldenDust,
    goldenDustBase: dustBase,
    goldenDustSeeds: dustSeeds,
    dispose: () => {
      scene.environment = null;
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      texSet.dispose();
    },
  };
}
