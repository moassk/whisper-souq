import * as THREE from "three";
import {
  GENERATION_META,
  GoodGeneration,
  SOUQ_LAYOUT,
  ZoneId,
  getGroundHeightAt,
} from "../../../shared/src";
import {
  MerchantAvatarRefs,
  QualityMode,
  SouqAnimatedRefs,
  buildSouqWorld,
  createMerchantAvatar,
} from "./SouqWorld";
import { MovementController } from "./MovementController";
import { SyncedPlayer } from "../network/NetworkClient";

export interface AuctionSceneState {
  active: boolean;
  sellerId: string;
  generation: GoodGeneration | "";
  mySessionId: string;
  players: Array<{ sessionId: string; seatIndex: number }>;
}

export interface SouqTelemetry {
  fps: number;
  x: number;
  z: number;
  zone: ZoneId;
}

export interface SouqEngineOptions {
  container: HTMLElement;
  seatIndex: number;
  playerColor: string;
  initialQuality: QualityMode;
  onTelemetry: (data: SouqTelemetry) => void;
  onLocalMove?: (x: number, z: number, facingYaw: number, speed: number) => void;
}

interface RemoteAvatarEntry {
  avatar: MerchantAvatarRefs;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  tx: number;
  ty: number;
  tz: number;
  tyaw: number;
  speed: number;
  walkCycle: number;
}

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.066;

const WALK_PITCH_MIN = 0.24;
const WALK_PITCH_MAX = 0.92;
const WALK_DIST_MIN = 5.0;
const WALK_DIST_MAX = 12.2;

const AUCTION_PITCH_MIN = 0.2;
const AUCTION_PITCH_MAX = 0.86;
const AUCTION_DIST_MIN = 4.2;
const AUCTION_DIST_MAX = 10.5;

const CAM_WALL_MARGIN = 1.1;
const CAM_MAX_Y = 8.6;

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class SouqEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private animated: SouqAnimatedRefs;
  private avatar: MerchantAvatarRefs;
  private remoteAvatars = new Map<string, RemoteAvatarEntry>();
  private movement: MovementController;
  private onTelemetry: (data: SouqTelemetry) => void;
  private onLocalMove?: (x: number, z: number, facingYaw: number, speed: number) => void;
  private quality: QualityMode;
  private readonly fog = new THREE.FogExp2("#151636", 0.0082);
  private mySessionId = "";
  private leaderIds = new Set<string>();
  private activeItemGeneration: GoodGeneration = "royal";
  private saleAnimTimer = 0;
  private readonly saleAnimDuration = 1.3;

  private cameraYaw: number;
  private cameraPitch = 0.54;
  private cameraDistance = 9.6;
  private targetCameraDistance = 9.6;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;

  // متغيرات معاد استخدامها لمنع تقطيع جامِع القمامة (GC)
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private readonly currentCamLook = new THREE.Vector3();
  private auctionState: AuctionSceneState | null = null;
  private auctionSeatMap = new Map<string, number>();
  private auctionCamBlend = 0;
  private localVisualX = 0;
  private localVisualY = 0;
  private localVisualZ = 0;
  private localVisualYaw = 0;
  private localVisualInited = false;
  private auctionCamYaw = 0;
  private auctionCamPitch = 0.54;
  private auctionCamDistance = 8.6;
  private targetAuctionCamDistance = 8.6;
  private readonly auctionCamPos = new THREE.Vector3(0, 5.4, 8.2);
  private readonly auctionCamLook = new THREE.Vector3(0, 0.28, 0.45);

  private rafId: number | null = null;
  private lastFrameTime = 0;
  private accumulator = 0;
  private elapsed = 0;
  private walkCycle = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private disposed = false;

  private readonly handleResizeBound: () => void;
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: (e: PointerEvent) => void;
  private readonly handleWheelBound: (e: WheelEvent) => void;
  private readonly handleContextMenuBound: (e: MouseEvent) => void;
  private readonly handleVisibilityBound: () => void;

  constructor(options: SouqEngineOptions) {
    this.container = options.container;
    this.onTelemetry = options.onTelemetry;
    this.onLocalMove = options.onLocalMove;
    this.quality = options.initialQuality;

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: "high-performance",
      stencil: false,
    });
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    // الظلال ثابتة لأن عمارة السوق ثابتة، فنحسبها مرة واحدة فقط بدون إعادة رسم كل إطار
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.className = "souq-canvas";
    this.renderer.domElement.style.touchAction = "none";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.3, 125);

    this.animated = buildSouqWorld(this.scene, this.renderer);

    const spawn = SOUQ_LAYOUT.spawnPoints[options.seatIndex % SOUQ_LAYOUT.spawnPoints.length];
    this.cameraYaw = spawn.yaw;

    this.avatar = createMerchantAvatar(options.playerColor);
    this.avatar.root.position.set(spawn.x, 0, spawn.z);
    this.avatar.root.rotation.y = spawn.yaw + Math.PI;
    this.scene.add(this.avatar.root);

    this.movement = new MovementController(spawn.x, spawn.z, spawn.yaw);
    this.applyQuality(this.quality);
    this.snapCameraToPlayer();

    this.handleResizeBound = () => this.onResize();
    this.handlePointerDownBound = (e: PointerEvent) => this.onPointerDown(e);
    this.handlePointerMoveBound = (e: PointerEvent) => this.onPointerMove(e);
    this.handlePointerUpBound = (e: PointerEvent) => this.onPointerUp(e);
    this.handleWheelBound = (e: WheelEvent) => this.onWheel(e);
    this.handleContextMenuBound = (e: MouseEvent) => e.preventDefault();
    this.handleVisibilityBound = () => {
      this.lastFrameTime = performance.now();
      this.accumulator = 0;
    };

    window.addEventListener("resize", this.handleResizeBound);
    document.addEventListener("visibilitychange", this.handleVisibilityBound);
    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDownBound);
    window.addEventListener("pointermove", this.handlePointerMoveBound);
    window.addEventListener("pointerup", this.handlePointerUpBound);
    window.addEventListener("pointercancel", this.handlePointerUpBound);
    this.renderer.domElement.addEventListener("wheel", this.handleWheelBound, { passive: false });
    this.renderer.domElement.addEventListener("contextmenu", this.handleContextMenuBound);

    this.lastFrameTime = performance.now();
    this.loop(this.lastFrameTime);
  }

  public setQuality(mode: QualityMode): void {
    if (this.quality === mode) return;
    this.quality = mode;
    this.applyQuality(mode);
  }

  public setAuctionMode(state: AuctionSceneState | null): void {
    if (this.disposed) return;
    this.auctionState = state && state.active ? state : null;
    this.auctionSeatMap.clear();
    if (this.auctionState) {
      this.mySessionId = this.auctionState.mySessionId || this.mySessionId;
      const sorted = [...this.auctionState.players].sort((a, b) => a.seatIndex - b.seatIndex);
      let seatSlot = 0;
      for (const p of sorted) {
        if (p.sessionId === this.auctionState.sellerId) continue;
        this.auctionSeatMap.set(p.sessionId, seatSlot % this.animated.auctionSeatPositions.length);
        seatSlot++;
      }
      const gen: GoodGeneration = this.auctionState.generation || "royal";
      this.applyGenerationModel(gen);
      this.animated.auctionItemGroup.visible = true;
    } else if (this.saleAnimTimer <= 0) {
      this.animated.auctionItemGroup.visible = false;
    }
    this.refreshRoleBadges();
  }

  private applyGenerationModel(gen: GoodGeneration): void {
    this.activeItemGeneration = gen;
    const models = this.animated.generationModels;
    (Object.keys(models) as GoodGeneration[]).forEach((k) => {
      const m = models[k];
      m.root.visible = k === gen;
      m.lidPivot.rotation.set(0, 0, 0);
    });
    models.perfumer.lidPivot.position.set(0, 0.4, 0);
    const genColor = GENERATION_META[gen]?.color || "#E9C46A";
    this.animated.auctionHaloMat.color.set(genColor);
  }

  public triggerSaleCelebration(generation?: GoodGeneration): void {
    if (this.disposed) return;
    if (!this.auctionState && generation) {
      this.applyGenerationModel(generation);
    }
    this.saleAnimTimer = this.saleAnimDuration;
    this.animated.auctionItemGroup.visible = true;

    const particles = this.animated.saleParticles;
    const count = particles.length;
    for (let i = 0; i < count; i++) {
      const slot = particles[i];
      const ang = (i / count) * Math.PI * 2 + (i % 2) * 0.18;
      const radialSpeed = 0.88 + (i % 4) * 0.26;
      slot.mesh.position.set(Math.cos(ang) * 0.14, 0.48, Math.sin(ang) * 0.14);
      slot.mesh.rotation.set(i * 0.5, i * 0.8, 0);
      slot.vx = Math.cos(ang) * radialSpeed;
      slot.vz = Math.sin(ang) * radialSpeed;
      slot.vy = 2.1 + (i % 3) * 0.44;
      slot.spinX = 5.2 + (i % 4) * 1.6;
      slot.spinY = 6.4 + (i % 3) * 1.9;
      slot.mesh.scale.setScalar(slot.baseScale);
      slot.mesh.visible = true;
    }
  }

  public setExplicitLeaders(ids: string[]): void {
    if (this.disposed) return;
    this.leaderIds.clear();
    for (let i = 0; i < ids.length; i++) {
      if (ids[i]) this.leaderIds.add(ids[i]);
    }
    this.refreshRoleBadges();
  }

  private refreshRoleBadges(): void {
    const sellerId = this.auctionState?.active ? this.auctionState.sellerId : "";
    this.avatar.setRoleBadges(
      Boolean(this.mySessionId && sellerId === this.mySessionId),
      Boolean(this.mySessionId && this.leaderIds.has(this.mySessionId))
    );
    this.remoteAvatars.forEach((entry, id) => {
      entry.avatar.setRoleBadges(Boolean(sellerId && id === sellerId), this.leaderIds.has(id));
    });
  }

  public syncRemotePlayers(players: SyncedPlayer[], mySessionId: string): void {
    if (this.disposed) return;
    this.mySessionId = mySessionId;
    this.leaderIds.clear();
    if (players.length > 0) {
      let maxCoins = -Infinity;
      let minCoins = Infinity;
      for (let i = 0; i < players.length; i++) {
        const c = players[i].coins;
        if (c > maxCoins) maxCoins = c;
        if (c < minCoins) minCoins = c;
      }
      if (players.length === 1 || maxCoins > minCoins) {
        for (let i = 0; i < players.length; i++) {
          if (players[i].coins === maxCoins) {
            this.leaderIds.add(players[i].sessionId);
          }
        }
      }
    }
    const activeIds = new Set<string>();

    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p.sessionId === mySessionId) continue;
      activeIds.add(p.sessionId);

      const existing = this.remoteAvatars.get(p.sessionId);
      if (!existing || existing.color !== p.color) {
        if (existing) {
          existing.avatar.dispose();
          this.scene.remove(existing.avatar.root);
        }
        const avatar = createMerchantAvatar(p.color, p.name);
        avatar.root.position.set(p.x, p.y, p.z);
        avatar.root.rotation.y = p.facingYaw;
        this.scene.add(avatar.root);

        this.remoteAvatars.set(p.sessionId, {
          avatar,
          name: p.name,
          color: p.color,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.facingYaw,
          tx: p.x,
          ty: p.y,
          tz: p.z,
          tyaw: p.facingYaw,
          speed: p.speed,
          walkCycle: 0,
        });
      } else {
        if (existing.name !== p.name) {
          existing.name = p.name;
          existing.avatar.setNameLabel(p.name);
        }
        existing.tx = p.x;
        existing.ty = p.y;
        existing.tz = p.z;
        existing.tyaw = p.facingYaw;
        existing.speed = p.speed;
      }
    }

    this.remoteAvatars.forEach((entry, id) => {
      if (!activeIds.has(id)) {
        entry.avatar.dispose();
        this.scene.remove(entry.avatar.root);
        this.remoteAvatars.delete(id);
      }
    });
    this.refreshRoleBadges();
  }

  private applyQuality(mode: QualityMode): void {
    const dpr = window.devicePixelRatio || 1;
    const resetShadowMap = (size: number) => {
      const shadow = this.animated.moonLight.shadow;
      if (shadow.mapSize.x !== size || shadow.mapSize.y !== size) {
        shadow.map?.dispose();
        shadow.map = null;
        shadow.mapSize.set(size, size);
      }
    };

    if (mode === "low") {
      this.renderer.setPixelRatio(0.75);
      this.renderer.shadowMap.enabled = false;
      this.animated.moonLight.castShadow = false;
      this.animated.centerLight.visible = false;
      this.animated.goldenDust.visible = false;
      for (let i = 0; i < this.animated.halos.length; i++) {
        this.animated.halos[i].visible = false;
      }
      this.scene.fog = null;
    } else if (mode === "balanced") {
      this.renderer.setPixelRatio(Math.min(dpr, 1.0));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.BasicShadowMap;
      this.animated.moonLight.castShadow = true;
      resetShadowMap(512);
      this.animated.centerLight.visible = true;
      this.animated.goldenDust.visible = true;
      for (let i = 0; i < this.animated.halos.length; i++) {
        this.animated.halos[i].visible = true;
      }
      this.scene.fog = this.fog;
      this.renderer.shadowMap.needsUpdate = true;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.animated.moonLight.castShadow = true;
      resetShadowMap(1024);
      this.animated.centerLight.visible = true;
      this.animated.goldenDust.visible = true;
      for (let i = 0; i < this.animated.halos.length; i++) {
        this.animated.halos[i].visible = true;
      }
      this.scene.fog = this.fog;
      this.renderer.shadowMap.needsUpdate = true;
    }

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
  }

  /**
   * تقييد موقع الكاميرا وهدفها داخل حدود الواجهات الداخلية لمنع اختراق الجدران أو كشف خارج الماب
   * مع تقريب سلس نحو الهدف على نفس خط الرؤية عند الاقتراب من السور.
   */
  private constrainCameraInsideWalls(): void {
    const wallBound = SOUQ_LAYOUT.arenaHalfSize - CAM_WALL_MARGIN; // 14.4
    const anchorBound = wallBound - 0.85; // 13.55

    const safeTx = clamp(this.lookTarget.x, -anchorBound, anchorBound);
    const safeTz = clamp(this.lookTarget.z, -anchorBound, anchorBound);

    const dx = this.desiredCamPos.x - safeTx;
    const dy = this.desiredCamPos.y - this.lookTarget.y;
    const dz = this.desiredCamPos.z - safeTz;

    let t = 1.0;
    if (dx > 0.0001 && safeTx + dx > wallBound) {
      t = Math.min(t, (wallBound - safeTx) / dx);
    } else if (dx < -0.0001 && safeTx + dx < -wallBound) {
      t = Math.min(t, (-wallBound - safeTx) / dx);
    }

    if (dz > 0.0001 && safeTz + dz > wallBound) {
      t = Math.min(t, (wallBound - safeTz) / dz);
    } else if (dz < -0.0001 && safeTz + dz < -wallBound) {
      t = Math.min(t, (-wallBound - safeTz) / dz);
    }

    if (t < 1.0) {
      this.desiredCamPos.x = safeTx + dx * t;
      this.desiredCamPos.z = safeTz + dz * t;
      // الحفاظ على ارتفاع مريح فوق الكتف عند التقريب قرب السور
      this.desiredCamPos.y = this.lookTarget.y + dy * (0.46 + 0.54 * t);

      const pull = 1.0 - t;
      this.lookTarget.x += (safeTx - this.lookTarget.x) * pull;
      this.lookTarget.z += (safeTz - this.lookTarget.z) * pull;
    }

    this.desiredCamPos.x = clamp(this.desiredCamPos.x, -wallBound, wallBound);
    this.desiredCamPos.z = clamp(this.desiredCamPos.z, -wallBound, wallBound);

    const minCamY = getGroundHeightAt(this.desiredCamPos.x, this.desiredCamPos.z) + 0.85;
    this.desiredCamPos.y = clamp(this.desiredCamPos.y, minCamY, CAM_MAX_Y);
  }

  private snapCameraToPlayer(): void {
    const p = this.movement.state;
    const lookY = p.y + 1.3;
    const horizDist = Math.cos(this.cameraPitch) * this.cameraDistance;
    this.desiredCamPos.set(
      p.x + Math.sin(this.cameraYaw) * horizDist,
      lookY + Math.sin(this.cameraPitch) * this.cameraDistance,
      p.z + Math.cos(this.cameraYaw) * horizDist
    );
    this.lookTarget.set(p.x, lookY, p.z);
    this.constrainCameraInsideWalls();

    this.camera.position.copy(this.desiredCamPos);
    this.currentCamLook.copy(this.lookTarget);
    this.camera.lookAt(this.currentCamLook);

    this.localVisualX = p.x;
    this.localVisualY = p.y;
    this.localVisualZ = p.z;
    this.localVisualYaw = p.facingYaw;
    this.localVisualInited = true;
  }

  private loop(now: number): void {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((t) => this.loop(t));

    const frameDt = Math.min(Math.max(0, (now - this.lastFrameTime) / 1000), MAX_FRAME_DT);
    this.lastFrameTime = now;
    this.elapsed += frameDt;
    this.accumulator += frameDt;

    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 4) {
      if (this.movement.isRotateLeftPressed()) {
        this.cameraYaw += SOUQ_LAYOUT.movement.cameraRotateKeySpeed * FIXED_DT;
      }
      if (this.movement.isRotateRightPressed()) {
        this.cameraYaw -= SOUQ_LAYOUT.movement.cameraRotateKeySpeed * FIXED_DT;
      }
      this.movement.update(FIXED_DT, this.cameraYaw);
      this.accumulator -= FIXED_DT;
      steps++;
    }

    const inAuction = Boolean(this.auctionState?.active);
    const localBlend = 1 - Math.exp(-8 * frameDt);
    const alpha = Math.min(1, this.accumulator / FIXED_DT);

    const p = this.movement.state;
    const renderX = p.prevX + (p.x - p.prevX) * alpha;
    const renderY = p.prevY + (p.y - p.prevY) * alpha;
    const renderZ = p.prevZ + (p.z - p.prevZ) * alpha;
    const renderYaw = lerpAngle(p.prevFacingYaw, p.facingYaw, alpha);

    let localTargetX = renderX;
    let localTargetY = renderY;
    let localTargetZ = renderZ;
    let localTargetYaw = renderYaw;
    let localSeated = false;

    if (inAuction && this.auctionState) {
      if (this.auctionState.mySessionId === this.auctionState.sellerId) {
        const spot = this.animated.auctionSellerSpot;
        localTargetX = spot.x;
        localTargetY = spot.y;
        localTargetZ = spot.z;
        localTargetYaw = spot.yaw;
      } else {
        const seatIdx = this.auctionSeatMap.get(this.auctionState.mySessionId) ?? 0;
        const seat =
          this.animated.auctionSeatPositions[seatIdx % this.animated.auctionSeatPositions.length];
        localTargetX = seat.x;
        localTargetY = seat.y + 0.08;
        localTargetZ = seat.z;
        localTargetYaw = seat.yaw;
        localSeated = true;
      }
    }

    if (!this.localVisualInited) {
      this.localVisualX = localTargetX;
      this.localVisualY = localTargetY;
      this.localVisualZ = localTargetZ;
      this.localVisualYaw = localTargetYaw;
      this.localVisualInited = true;
    } else if (inAuction) {
      this.localVisualX += (localTargetX - this.localVisualX) * localBlend;
      this.localVisualY += (localTargetY - this.localVisualY) * localBlend;
      this.localVisualZ += (localTargetZ - this.localVisualZ) * localBlend;
      this.localVisualYaw = lerpAngle(this.localVisualYaw, localTargetYaw, localBlend);
    } else {
      this.localVisualX += (localTargetX - this.localVisualX) * (1 - Math.exp(-16 * frameDt));
      this.localVisualY += (localTargetY - this.localVisualY) * (1 - Math.exp(-16 * frameDt));
      this.localVisualZ += (localTargetZ - this.localVisualZ) * (1 - Math.exp(-16 * frameDt));
      this.localVisualYaw = lerpAngle(
        this.localVisualYaw,
        localTargetYaw,
        1 - Math.exp(-18 * frameDt)
      );
    }

    this.avatar.root.position.set(this.localVisualX, this.localVisualY, this.localVisualZ);
    this.avatar.root.rotation.y = this.localVisualYaw;

    if (this.onLocalMove && !inAuction) {
      this.onLocalMove(p.x, p.z, p.facingYaw, p.speed);
    }

    if (!inAuction && p.speed > 0.25) {
      this.walkCycle += frameDt * (p.speed * 1.9);
      const bob = Math.abs(Math.sin(this.walkCycle)) * 0.12;
      const tilt = Math.sin(this.walkCycle) * 0.065;
      const stride = Math.sin(this.walkCycle);
      this.avatar.body.position.y = bob;
      this.avatar.body.rotation.z = tilt;
      this.avatar.body.rotation.x = 0.03;
      this.avatar.leftFoot.position.z = 0.05 + stride * 0.18;
      this.avatar.rightFoot.position.z = 0.05 - stride * 0.18;
      this.avatar.leftArm.rotation.x = -stride * 0.52;
      this.avatar.rightArm.rotation.x = stride * 0.52;
    } else {
      const idleBreath = Math.sin(this.elapsed * 2.5) * 0.024;
      const idleSwayZ = Math.sin(this.elapsed * 1.35) * 0.022;
      const idleSwayX = Math.cos(this.elapsed * 1.1) * 0.014;
      const seatedDrop = localSeated ? -0.14 : 0;
      const idleBlend = 1 - Math.exp(-10 * frameDt);
      const armBreath = Math.sin(this.elapsed * 2.5) * 0.035;
      const targetArmX = (localSeated ? -0.35 : inAuction ? -0.25 : 0) + armBreath;
      const targetFootZ = localSeated ? 0.22 : 0.05;
      this.avatar.body.position.y +=
        (idleBreath + seatedDrop - this.avatar.body.position.y) * idleBlend;
      this.avatar.body.rotation.z += (idleSwayZ - this.avatar.body.rotation.z) * idleBlend;
      this.avatar.body.rotation.x += (idleSwayX - this.avatar.body.rotation.x) * idleBlend;
      this.avatar.leftFoot.position.z +=
        (targetFootZ - this.avatar.leftFoot.position.z) * idleBlend;
      this.avatar.rightFoot.position.z +=
        (targetFootZ - this.avatar.rightFoot.position.z) * idleBlend;
      this.avatar.leftArm.rotation.x += (targetArmX - this.avatar.leftArm.rotation.x) * idleBlend;
      this.avatar.rightArm.rotation.x +=
        (targetArmX - this.avatar.rightArm.rotation.x) * idleBlend;
    }
    if (this.avatar.leaderCrown.visible) {
      this.avatar.leaderCrown.rotation.y = this.elapsed * 1.1;
    }

    const remotePosBlend = 1 - Math.exp(-10 * frameDt);
    const remoteYawBlend = 1 - Math.exp(-12 * frameDt);
    const remoteIdleBlend = 1 - Math.exp(-10 * frameDt);
    this.remoteAvatars.forEach((entry, sessionId) => {
      let rTargetX = entry.tx;
      let rTargetY = entry.ty;
      let rTargetZ = entry.tz;
      let rTargetYaw = entry.tyaw;
      let rSeated = false;

      if (inAuction && this.auctionState) {
        if (sessionId === this.auctionState.sellerId) {
          const spot = this.animated.auctionSellerSpot;
          rTargetX = spot.x;
          rTargetY = spot.y;
          rTargetZ = spot.z;
          rTargetYaw = spot.yaw;
        } else {
          const seatIdx = this.auctionSeatMap.get(sessionId) ?? 0;
          const seat =
            this.animated.auctionSeatPositions[
              seatIdx % this.animated.auctionSeatPositions.length
            ];
          rTargetX = seat.x;
          rTargetY = seat.y + 0.08;
          rTargetZ = seat.z;
          rTargetYaw = seat.yaw;
          rSeated = true;
        }
      }

      const jumpSq =
        (rTargetX - entry.x) * (rTargetX - entry.x) + (rTargetZ - entry.z) * (rTargetZ - entry.z);
      if (jumpSq > 16 && !inAuction) {
        entry.x = rTargetX;
        entry.y = rTargetY;
        entry.z = rTargetZ;
        entry.yaw = rTargetYaw;
      } else {
        entry.x += (rTargetX - entry.x) * remotePosBlend;
        entry.y += (rTargetY - entry.y) * remotePosBlend;
        entry.z += (rTargetZ - entry.z) * remotePosBlend;
        entry.yaw = lerpAngle(entry.yaw, rTargetYaw, remoteYawBlend);
      }

      entry.avatar.root.position.set(entry.x, entry.y, entry.z);
      entry.avatar.root.rotation.y = entry.yaw;

      if (!inAuction && entry.speed > 0.25) {
        entry.walkCycle += frameDt * (entry.speed * 1.9);
        const stride = Math.sin(entry.walkCycle);
        entry.avatar.body.position.y = Math.abs(stride) * 0.12;
        entry.avatar.body.rotation.z = stride * 0.065;
        entry.avatar.body.rotation.x = 0.03;
        entry.avatar.leftFoot.position.z = 0.05 + stride * 0.18;
        entry.avatar.rightFoot.position.z = 0.05 - stride * 0.18;
        entry.avatar.leftArm.rotation.x = -stride * 0.52;
        entry.avatar.rightArm.rotation.x = stride * 0.52;
      } else {
        const phaseSeed = entry.x * 0.7 + entry.z * 0.5;
        const idleBreath = Math.sin(this.elapsed * 2.5 + phaseSeed) * 0.024;
        const idleSwayZ = Math.sin(this.elapsed * 1.35 + phaseSeed) * 0.022;
        const idleSwayX = Math.cos(this.elapsed * 1.1 + phaseSeed) * 0.014;
        const seatedDrop = rSeated ? -0.14 : 0;
        const armBreath = Math.sin(this.elapsed * 2.5 + phaseSeed) * 0.035;
        const targetArmX = (rSeated ? -0.35 : inAuction ? -0.25 : 0) + armBreath;
        const targetFootZ = rSeated ? 0.22 : 0.05;
        entry.avatar.body.position.y +=
          (idleBreath + seatedDrop - entry.avatar.body.position.y) * remoteIdleBlend;
        entry.avatar.body.rotation.z +=
          (idleSwayZ - entry.avatar.body.rotation.z) * remoteIdleBlend;
        entry.avatar.body.rotation.x +=
          (idleSwayX - entry.avatar.body.rotation.x) * remoteIdleBlend;
        entry.avatar.leftFoot.position.z +=
          (targetFootZ - entry.avatar.leftFoot.position.z) * remoteIdleBlend;
        entry.avatar.rightFoot.position.z +=
          (targetFootZ - entry.avatar.rightFoot.position.z) * remoteIdleBlend;
        entry.avatar.leftArm.rotation.x +=
          (targetArmX - entry.avatar.leftArm.rotation.x) * remoteIdleBlend;
        entry.avatar.rightArm.rotation.x +=
          (targetArmX - entry.avatar.rightArm.rotation.x) * remoteIdleBlend;
      }
      if (entry.avatar.leaderCrown.visible) {
        entry.avatar.leaderCrown.rotation.y = this.elapsed * 1.1;
      }
    });

    // أنيميشن مجسم بضاعة المزاد وهالته ولحظة الاحتفال بالبيع
    let saleLift = 0;
    let saleSpinBoost = 0;
    if (this.saleAnimTimer > 0) {
      this.saleAnimTimer = Math.max(0, this.saleAnimTimer - frameDt);
      const prog = 1 - this.saleAnimTimer / this.saleAnimDuration;
      const arc = Math.sin(Math.min(1, prog * 1.2) * Math.PI);
      saleLift = arc * 0.28;
      saleSpinBoost = arc * 2.2;

      const activeModel = this.animated.generationModels[this.activeItemGeneration];
      if (this.activeItemGeneration === "royal" || this.activeItemGeneration === "treasure") {
        activeModel.lidPivot.rotation.x = -arc * 0.72;
      } else if (this.activeItemGeneration === "perfumer") {
        activeModel.lidPivot.position.y = 0.4 + arc * 0.18;
        activeModel.lidPivot.rotation.y = prog * 6.0;
      } else {
        activeModel.lidPivot.rotation.x = arc * 1.25;
        activeModel.lidPivot.rotation.y = prog * 7.2;
      }

      const particles = this.animated.saleParticles;
      for (let i = 0; i < particles.length; i++) {
        const slot = particles[i];
        slot.vy -= 4.9 * frameDt;
        slot.mesh.position.x += slot.vx * frameDt;
        slot.mesh.position.y = Math.max(0.03, slot.mesh.position.y + slot.vy * frameDt);
        slot.mesh.position.z += slot.vz * frameDt;
        slot.mesh.rotation.x += slot.spinX * frameDt;
        slot.mesh.rotation.y += slot.spinY * frameDt;
        const fade = Math.max(0.001, (1 - prog) * slot.baseScale);
        slot.mesh.scale.setScalar(fade);
      }

      if (this.saleAnimTimer === 0) {
        for (let i = 0; i < particles.length; i++) {
          particles[i].mesh.visible = false;
        }
        activeModel.lidPivot.rotation.set(0, 0, 0);
        this.animated.generationModels.perfumer.lidPivot.position.set(0, 0.4, 0);
        if (!this.auctionState?.active) {
          this.animated.auctionItemGroup.visible = false;
        }
      }
    } else if (this.animated.auctionItemGroup.visible && this.activeItemGeneration === "traveler") {
      this.animated.generationModels.traveler.lidPivot.rotation.z = this.elapsed * 1.35;
    }

    if (this.animated.auctionItemGroup.visible) {
      this.animated.auctionItemMesh.rotation.y = this.elapsed * 0.9 + saleSpinBoost;
      this.animated.auctionItemMesh.position.y =
        0.38 + Math.sin(this.elapsed * 2.6) * 0.048 + saleLift;
      const haloPulse = 1.0 + Math.sin(this.elapsed * 3.0) * 0.08 + saleLift * 0.85;
      this.animated.auctionHaloRing.scale.set(haloPulse, haloPulse, 1);
      this.animated.auctionHaloMat.opacity = Math.min(
        0.78,
        0.38 + Math.sin(this.elapsed * 3.0) * 0.1 + saleLift
      );
    }

    // حركة الميزان وتموّج نافورة الواحة والستائر وذرّات الغبار الذهبي
    this.animated.scaleBeam.rotation.z = Math.sin(this.elapsed * 0.9) * 0.045;
    const waterCycle = (this.elapsed * 0.55) % 1;
    this.animated.waterRing.scale.setScalar(0.8 + waterCycle * 1.45);
    const ringMat = this.animated.waterRing.material as THREE.MeshBasicMaterial;
    ringMat.opacity = 0.55 * (1 - waterCycle);

    if (this.quality !== "low") {
      this.animated.haloMaterial.opacity =
        0.21 + Math.sin(this.elapsed * 2.3) * 0.035 + Math.sin(this.elapsed * 5.7) * 0.02;
      for (let i = 0; i < this.animated.curtains.length; i++) {
        this.animated.curtains[i].rotation.z = Math.sin(this.elapsed * 1.3 + i * 0.9) * 0.04;
      }

      // حركة هادئة لذرّات الغبار الذهبي حول إضاءة الوسط بدون أي تخصيص في الذاكرة
      const dustAttr = this.animated.goldenDust.geometry.getAttribute(
        "position"
      ) as THREE.BufferAttribute;
      const arr = dustAttr.array as Float32Array;
      const base = this.animated.goldenDustBase;
      const seeds = this.animated.goldenDustSeeds;
      for (let i = 0; i < seeds.length; i++) {
        const i3 = i * 3;
        const s = seeds[i];
        arr[i3] = base[i3] + Math.sin(this.elapsed * 0.52 + s) * 0.26;
        arr[i3 + 1] = base[i3 + 1] + Math.sin(this.elapsed * 0.76 + s * 1.35) * 0.3;
        arr[i3 + 2] = base[i3 + 2] + Math.cos(this.elapsed * 0.48 + s * 0.85) * 0.26;
      }
      dustAttr.needsUpdate = true;
    }

    // حساب موقع الكاميرا المطلوب (المشي أو المزاد) ثم تقييده داخل حدود الأسوار الداخلية
    this.targetCameraDistance = clamp(this.targetCameraDistance, WALK_DIST_MIN, WALK_DIST_MAX);
    this.cameraPitch = clamp(this.cameraPitch, WALK_PITCH_MIN, WALK_PITCH_MAX);
    this.cameraDistance +=
      (this.targetCameraDistance - this.cameraDistance) * (1 - Math.exp(-12 * frameDt));

    const lookY = renderY + 1.3;
    const horizDist = Math.cos(this.cameraPitch) * this.cameraDistance;
    this.desiredCamPos.set(
      renderX + Math.sin(this.cameraYaw) * horizDist,
      lookY + Math.sin(this.cameraPitch) * this.cameraDistance,
      renderZ + Math.cos(this.cameraYaw) * horizDist
    );
    this.lookTarget.set(renderX, lookY, renderZ);

    const targetBlend = inAuction ? 1 : 0;
    this.auctionCamBlend += (targetBlend - this.auctionCamBlend) * (1 - Math.exp(-5.5 * frameDt));
    if (this.auctionCamBlend > 0.001) {
      this.targetAuctionCamDistance = clamp(
        this.targetAuctionCamDistance,
        AUCTION_DIST_MIN,
        AUCTION_DIST_MAX
      );
      this.auctionCamPitch = clamp(this.auctionCamPitch, AUCTION_PITCH_MIN, AUCTION_PITCH_MAX);
      this.auctionCamDistance +=
        (this.targetAuctionCamDistance - this.auctionCamDistance) * (1 - Math.exp(-12 * frameDt));
      const aHoriz = Math.cos(this.auctionCamPitch) * this.auctionCamDistance;
      this.auctionCamPos.set(
        this.auctionCamLook.x + Math.sin(this.auctionCamYaw) * aHoriz,
        this.auctionCamLook.y + Math.sin(this.auctionCamPitch) * this.auctionCamDistance,
        this.auctionCamLook.z + Math.cos(this.auctionCamYaw) * aHoriz
      );
      this.desiredCamPos.lerp(this.auctionCamPos, this.auctionCamBlend);
      this.lookTarget.lerp(this.auctionCamLook, this.auctionCamBlend);
    }

    this.constrainCameraInsideWalls();

    const camFollowBlend = 1 - Math.exp(-18 * frameDt);
    this.camera.position.lerp(this.desiredCamPos, camFollowBlend);
    const wallBound = SOUQ_LAYOUT.arenaHalfSize - CAM_WALL_MARGIN;
    this.camera.position.x = clamp(this.camera.position.x, -wallBound, wallBound);
    this.camera.position.z = clamp(this.camera.position.z, -wallBound, wallBound);
    const minFinalY = getGroundHeightAt(this.camera.position.x, this.camera.position.z) + 0.85;
    this.camera.position.y = clamp(this.camera.position.y, minFinalY, CAM_MAX_Y);

    this.currentCamLook.lerp(this.lookTarget, 1 - Math.exp(-14 * frameDt));
    this.camera.lookAt(this.currentCamLook);

    this.renderer.render(this.scene, this.camera);

    this.fpsFrames++;
    this.fpsTimer += frameDt;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
      this.onTelemetry({
        fps: this.currentFps,
        x: renderX,
        z: renderZ,
        zone: p.zone,
      });
    }
  }

  private onResize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 2) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 1) {
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (this.lastPinchDist > 0) {
        const delta = (this.lastPinchDist - dist) * 0.025;
        if (this.auctionState?.active) {
          this.targetAuctionCamDistance = clamp(
            this.targetAuctionCamDistance + delta,
            AUCTION_DIST_MIN,
            AUCTION_DIST_MAX
          );
        } else {
          this.targetCameraDistance = clamp(
            this.targetCameraDistance + delta,
            WALK_DIST_MIN,
            WALK_DIST_MAX
          );
        }
      }
      this.lastPinchDist = dist;
      return;
    }

    if (!this.isDragging || this.activePointers.size !== 1) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.auctionState?.active) {
      this.auctionCamYaw -= dx * 0.0065;
      this.auctionCamPitch = clamp(
        this.auctionCamPitch + dy * 0.0055,
        AUCTION_PITCH_MIN,
        AUCTION_PITCH_MAX
      );
    } else {
      this.cameraYaw -= dx * 0.0065;
      this.cameraPitch = clamp(
        this.cameraPitch + dy * 0.0055,
        WALK_PITCH_MIN,
        WALK_PITCH_MAX
      );
    }
  }

  private onPointerUp(e: PointerEvent): void {
    this.activePointers.delete(e.pointerId);
    this.lastPinchDist = 0;
    if (this.activePointers.size === 1) {
      const remaining = Array.from(this.activePointers.values())[0];
      this.isDragging = true;
      this.lastPointerX = remaining.x;
      this.lastPointerY = remaining.y;
    } else if (this.activePointers.size === 0) {
      this.isDragging = false;
    }
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    if (this.auctionState?.active) {
      this.targetAuctionCamDistance = clamp(
        this.targetAuctionCamDistance + e.deltaY * 0.008,
        AUCTION_DIST_MIN,
        AUCTION_DIST_MAX
      );
    } else {
      this.targetCameraDistance = clamp(
        this.targetCameraDistance + e.deltaY * 0.008,
        WALK_DIST_MIN,
        WALK_DIST_MAX
      );
    }
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.movement.dispose();
    this.avatar.dispose();
    this.remoteAvatars.forEach((entry) => {
      entry.avatar.dispose();
      this.scene.remove(entry.avatar.root);
    });
    this.remoteAvatars.clear();
    this.animated.dispose();

    window.removeEventListener("resize", this.handleResizeBound);
    document.removeEventListener("visibilitychange", this.handleVisibilityBound);
    this.renderer.domElement.removeEventListener("pointerdown", this.handlePointerDownBound);
    window.removeEventListener("pointermove", this.handlePointerMoveBound);
    window.removeEventListener("pointerup", this.handlePointerUpBound);
    window.removeEventListener("pointercancel", this.handlePointerUpBound);
    this.renderer.domElement.removeEventListener("wheel", this.handleWheelBound);
    this.renderer.domElement.removeEventListener("contextmenu", this.handleContextMenuBound);

    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
