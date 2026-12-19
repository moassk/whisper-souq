import {
  SOUQ_LAYOUT,
  BoxCollider,
  CircleCollider,
  ZoneId,
  detectZoneAt,
  getBoxColliders,
  getCircleColliders,
  getGroundHeightAt,
} from "../../../shared/src";

export interface PlayerMotionState {
  x: number;
  y: number;
  z: number;
  facingYaw: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  prevFacingYaw: number;
  speed: number;
  zone: ZoneId;
}

export class MovementController {
  public state: PlayerMotionState;
  private vx = 0;
  private vz = 0;
  private keys = new Set<string>();
  private circles: CircleCollider[];
  private boxes: BoxCollider[];

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;

  constructor(startX: number, startZ: number, startYaw: number) {
    this.circles = getCircleColliders();
    this.boxes = getBoxColliders();
    const startY = getGroundHeightAt(startX, startZ);
    const startFacing = startYaw + Math.PI;
    this.state = {
      x: startX,
      y: startY,
      z: startZ,
      facingYaw: startFacing,
      prevX: startX,
      prevY: startY,
      prevZ: startZ,
      prevFacingYaw: startFacing,
      speed: 0,
      zone: detectZoneAt(startX, startZ),
    };

    this.onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
    this.onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);
    this.onBlurBound = () => this.keys.clear();

    window.addEventListener("keydown", this.onKeyDownBound);
    window.addEventListener("keyup", this.onKeyUpBound);
    window.addEventListener("blur", this.onBlurBound);
  }

  public isRotateLeftPressed(): boolean {
    return this.keys.has("KeyQ");
  }

  public isRotateRightPressed(): boolean {
    return this.keys.has("KeyE");
  }

  public update(dt: number, cameraYaw: number): void {
    // حفظ الحالة السابقة لعمل استيفاء (interpolation) ناعم بين الإطارات بدون تقطيع
    this.state.prevX = this.state.x;
    this.state.prevY = this.state.y;
    this.state.prevZ = this.state.z;
    this.state.prevFacingYaw = this.state.facingYaw;

    let moveForward = 0;
    let moveRight = 0;

    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) moveForward += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) moveForward -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) moveRight += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) moveRight -= 1;

    const isSprinting = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    const maxSpeed = isSprinting
      ? SOUQ_LAYOUT.movement.sprintSpeed
      : SOUQ_LAYOUT.movement.walkSpeed;

    let targetVx = 0;
    let targetVz = 0;

    if (moveForward !== 0 || moveRight !== 0) {
      const forwardX = -Math.sin(cameraYaw);
      const forwardZ = -Math.cos(cameraYaw);
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);

      const dirX = forwardX * moveForward + rightX * moveRight;
      const dirZ = forwardZ * moveForward + rightZ * moveRight;
      const len = Math.hypot(dirX, dirZ) || 1;

      targetVx = (dirX / len) * maxSpeed;
      targetVz = (dirZ / len) * maxSpeed;
    }

    const accel =
      moveForward !== 0 || moveRight !== 0
        ? SOUQ_LAYOUT.movement.acceleration
        : SOUQ_LAYOUT.movement.deceleration;
    const blend = 1 - Math.exp(-accel * dt);

    this.vx += (targetVx - this.vx) * blend;
    this.vz += (targetVz - this.vz) * blend;

    if (Math.hypot(this.vx, this.vz) < 0.03) {
      this.vx = 0;
      this.vz = 0;
    }

    let nextX = this.state.x + this.vx * dt;
    let nextZ = this.state.z + this.vz * dt;

    // التصادم مع جدران السوق الخارجية
    const limit = SOUQ_LAYOUT.arenaHalfSize - SOUQ_LAYOUT.playerRadius - 0.15;
    nextX = Math.max(-limit, Math.min(limit, nextX));
    nextZ = Math.max(-limit, Math.min(limit, nextZ));

    // التصادم مع المجسمات الدائرية (الميزان، المجثم، النافورة)
    const pRadius = SOUQ_LAYOUT.playerRadius;
    for (let i = 0; i < this.circles.length; i++) {
      const circle = this.circles[i];
      const dx = nextX - circle.x;
      const dz = nextZ - circle.z;
      const minDist = circle.radius + pRadius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq) || 0.001;
        nextX = circle.x + (dx / dist) * minDist;
        nextZ = circle.z + (dz / dist) * minDist;
      }
    }

    // التصادم مع الأكشاك (AABB انزلاقي ناعم)
    for (let i = 0; i < this.boxes.length; i++) {
      const box = this.boxes[i];
      const closestX = Math.max(box.x - box.halfX, Math.min(nextX, box.x + box.halfX));
      const closestZ = Math.max(box.z - box.halfZ, Math.min(nextZ, box.z + box.halfZ));
      const dx = nextX - closestX;
      const dz = nextZ - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < pRadius * pRadius) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          nextX = closestX + (dx / dist) * pRadius;
          nextZ = closestZ + (dz / dist) * pRadius;
        } else {
          const penX = box.halfX + pRadius - Math.abs(nextX - box.x);
          const penZ = box.halfZ + pRadius - Math.abs(nextZ - box.z);
          if (penX < penZ) {
            nextX += nextX >= box.x ? penX : -penX;
          } else {
            nextZ += nextZ >= box.z ? penZ : -penZ;
          }
        }
      }
    }

    this.state.x = Math.max(-limit, Math.min(limit, nextX));
    this.state.z = Math.max(-limit, Math.min(limit, nextZ));

    // الصعود والنزول السلس لمنصة المزاد المركزية
    const targetY = getGroundHeightAt(this.state.x, this.state.z);
    const yBlend = 1 - Math.exp(-16 * dt);
    this.state.y += (targetY - this.state.y) * yBlend;

    this.state.speed = Math.hypot(this.vx, this.vz);
    if (this.state.speed > 0.18) {
      const desiredYaw = Math.atan2(this.vx, this.vz);
      let diff = desiredYaw - this.state.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turnBlend = 1 - Math.exp(-SOUQ_LAYOUT.movement.turnSpeed * dt);
      this.state.facingYaw += diff * turnBlend;
    }

    this.state.zone = detectZoneAt(this.state.x, this.state.z);
  }

  public dispose(): void {
    window.removeEventListener("keydown", this.onKeyDownBound);
    window.removeEventListener("keyup", this.onKeyUpBound);
    window.removeEventListener("blur", this.onBlurBound);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }
}
