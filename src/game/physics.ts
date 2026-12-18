import * as THREE from 'three';
import {
  ChallengeDef,
  DISTRICT_NAMES,
  HudSnapshot,
  TrickName,
} from './types';
import {
  GrindRail,
  WorldData,
  getDistrictAt,
  sampleSurfaceAt,
} from './worldBuilder';
import { SkaterAnimInput } from './skaterModel';
import { soundEngine } from './audio';

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  olliePressed: boolean;
  kickflipPressed: boolean;
  heelflipPressed: boolean;
  shoveitPressed: boolean;
  spin180Pressed: boolean;
  spin360Pressed: boolean;
  grindHeld: boolean;
  manualHeld: boolean;
  joyX: number;
  joyY: number;
}

const GRAVITY = 22.0;
const BASE_MAX_SPEED = 11.5;
const SPRINT_MAX_SPEED = 15.2;

function normalizeAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

export class SkatePhysics {
  public x = -36;
  public y = 0.25;
  public z = -42;
  public vx = 0;
  public vy = 0;
  public vz = 0;
  public yaw = 0; // Travel heading: 0 = +Z

  public grounded = true;
  public groundY = 0.2;
  public groundNx = 0;
  public groundNy = 1;
  public groundNz = 0;

  public grinding = false;
  private activeRail: GrindRail | null = null;
  private railT = 0;
  private railDirSign = 1;
  private grindCooldown = 0;

  public manual = false;
  public bailed = false;
  public bailTimer = 0;

  private lastSafePos = new THREE.Vector3(-36, 0.25, -42);
  private lastSafeYaw = 0;

  private pushPhase = 0;
  private wheelSpin = 0;
  private crouchTimer = 0;
  private crouchAmount = 0;

  // Trick state (strictly decoupled from travel yaw)
  private activeTrick: TrickName | null = null;
  private trickTimer = 0;
  private trickDuration = 0;
  private boardPitch = 0;
  private boardRoll = 0;
  private boardYaw = 0;
  private trickBodySpin = 0; // transient spin during 180 / 360
  private stanceSwitch = false; // toggled cleanly on 180 landing
  private flipRollRate = 0;
  private flipYawRate = 0;
  private bodySpinRate = 0;
  private trickCooldown = 0;

  // Scoring & Combos
  public score = 0;
  public highScore = 0;
  public bestCombo = 0;
  public totalTricks = 0;
  private comboTricks: string[] = [];
  private comboBasePoints = 0;
  private comboMultiplier = 1;
  private comboState: 'none' | 'active' | 'landed' | 'bailed' = 'none';
  private comboFeedbackTimer = 0;
  private lastBankedPoints = 0;
  private grindScoreAccum = 0;
  private manualScoreAccum = 0;

  // Challenge tracking
  public activeChallenge: ChallengeDef | null = null;
  public challengeTimeLeft = 0;
  public challengeCompleted = false;
  public challengeFailed = false;
  private challengeStartScore = 0;

  // Callbacks
  public onStatsUpdate?: (score: number, bestCombo: number, totalTricks: number) => void;
  public onChallengeComplete?: (challengeId: string, runScore: number) => void;

  public resetToSpawn(pos: [number, number, number], yaw = 0): void {
    this.x = pos[0];
    this.y = pos[1];
    this.z = pos[2];
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = normalizeAngle(yaw);
    this.grounded = true;
    this.grinding = false;
    this.activeRail = null;
    this.manual = false;
    this.bailed = false;
    this.bailTimer = 0;
    this.crouchTimer = 0;
    this.crouchAmount = 0;
    this.activeTrick = null;
    this.trickTimer = 0;
    this.trickDuration = 0;
    this.boardPitch = 0;
    this.boardRoll = 0;
    this.boardYaw = 0;
    this.trickBodySpin = 0;
    this.stanceSwitch = false;
    this.flipRollRate = 0;
    this.flipYawRate = 0;
    this.bodySpinRate = 0;
    this.comboTricks = [];
    this.comboBasePoints = 0;
    this.comboMultiplier = 1;
    this.comboState = 'none';
    this.lastSafePos.set(pos[0], pos[1], pos[2]);
    this.lastSafeYaw = this.yaw;
  }

  public startChallenge(challenge: ChallengeDef | null): void {
    this.activeChallenge = challenge;
    this.challengeCompleted = false;
    this.challengeFailed = false;
    if (challenge) {
      this.resetToSpawn(challenge.spawnPos, challenge.spawnYaw);
      this.challengeTimeLeft = challenge.timeLimit;
      this.challengeStartScore = this.score;
    }
  }

  public recoverToSafeSpot(): void {
    this.resetToSpawn(
      [this.lastSafePos.x, this.lastSafePos.y + 0.1, this.lastSafePos.z],
      this.lastSafeYaw,
    );
  }

  private addComboTrick(name: TrickName, pts: number): void {
    if (this.comboState === 'landed' || this.comboState === 'bailed') {
      this.comboTricks = [];
      this.comboBasePoints = 0;
      this.comboMultiplier = 1;
    }
    this.comboState = 'active';
    this.comboTricks.push(name);
    this.comboBasePoints += pts;
    this.comboMultiplier = Math.min(8, 1 + Math.floor((this.comboTricks.length - 1) * 0.8));
    this.totalTricks += 1;
  }

  private bankCombo(): void {
    if (this.comboState !== 'active' || this.comboBasePoints <= 0) {
      if (this.comboState === 'active') this.comboState = 'none';
      return;
    }
    const total = Math.round(this.comboBasePoints * this.comboMultiplier);
    this.score += total;
    this.lastBankedPoints = total;
    if (this.score > this.highScore) this.highScore = this.score;
    if (total > this.bestCombo) this.bestCombo = total;
    this.comboState = 'landed';
    this.comboFeedbackTimer = 1.6;
    soundEngine.playComboBank();
    this.onStatsUpdate?.(this.score, this.bestCombo, this.totalTricks);

    this.evaluateTrickChallenge(this.comboTricks, this.comboMultiplier);
  }

  private triggerBail(): void {
    if (this.bailed) return;
    this.bailed = true;
    this.bailTimer = 1.35;
    this.grinding = false;
    this.activeRail = null;
    this.manual = false;
    this.trickBodySpin = 0;
    this.vx *= 0.25;
    this.vz *= 0.25;
    if (this.comboState === 'active') {
      this.comboState = 'bailed';
      this.comboFeedbackTimer = 1.4;
      this.comboBasePoints = 0;
      this.comboMultiplier = 1;
    }
    soundEngine.playBail();
  }

  private evaluateTrickChallenge(tricks: string[], multiplier: number): void {
    const ch = this.activeChallenge;
    if (!ch || this.challengeCompleted || this.challengeFailed) return;

    const district = getDistrictAt(this.x, this.z);
    if (ch.district !== 'any' && district !== ch.district) return;

    if (ch.targetZone) {
      const dist = Math.hypot(this.x - ch.targetZone.x, this.z - ch.targetZone.z);
      if (dist > ch.targetZone.radius) return;
    }

    let ok = true;
    if (ch.requiredTricks && ch.requiredTricks.length > 0) {
      ok = ch.requiredTricks.some((req) => tricks.includes(req));
    }
    if (ok && ch.requiredCombo) {
      ok = multiplier >= ch.requiredCombo || tricks.length >= ch.requiredCombo;
    }
    if (ok && ch.requiresGrind) {
      ok = tricks.includes('Grind');
    }

    if (ok && !ch.targetScore) {
      this.completeChallenge();
    }
  }

  private completeChallenge(): void {
    if (!this.activeChallenge || this.challengeCompleted) return;
    this.challengeCompleted = true;
    const runScore = Math.max(0, this.score - this.challengeStartScore);
    soundEngine.playChallengeSuccess();
    this.onChallengeComplete?.(this.activeChallenge.id, runScore);
  }

  private startTrick(name: TrickName): void {
    if (this.trickCooldown > 0 || this.bailed) return;

    if (name === 'Ollie') {
      if (this.grounded || this.grinding) {
        this.popFromSurface(7.6);
        this.activeTrick = 'Ollie';
        this.trickDuration = 0.36;
        this.trickTimer = 0;
        this.boardRoll = 0;
        this.boardYaw = 0;
        this.trickBodySpin = 0;
        this.flipRollRate = 0;
        this.flipYawRate = 0;
        this.bodySpinRate = 0;
        this.addComboTrick('Ollie', 100);
        this.trickCooldown = 0.2;
      }
      return;
    }

    if (this.grounded || this.grinding) {
      this.popFromSurface(7.9);
    }

    this.activeTrick = name;
    this.trickTimer = 0;
    this.boardRoll = 0;
    this.boardYaw = 0;
    this.trickBodySpin = 0;
    this.flipRollRate = 0;
    this.flipYawRate = 0;
    this.bodySpinRate = 0;

    if (name === 'Kickflip') {
      this.trickDuration = 0.48;
      this.flipRollRate = (Math.PI * 2) / this.trickDuration;
      this.addComboTrick('Kickflip', 220);
    } else if (name === 'Heelflip') {
      this.trickDuration = 0.48;
      this.flipRollRate = -(Math.PI * 2) / this.trickDuration;
      this.addComboTrick('Heelflip', 230);
    } else if (name === 'Pop Shove-it') {
      this.trickDuration = 0.42;
      this.flipYawRate = Math.PI / this.trickDuration;
      this.addComboTrick('Pop Shove-it', 200);
    } else if (name === '180') {
      this.trickDuration = 0.46;
      this.flipYawRate = Math.PI / this.trickDuration;
      this.bodySpinRate = Math.PI / this.trickDuration;
      this.addComboTrick('180', 250);
    } else if (name === '360') {
      this.trickDuration = 0.62;
      this.flipYawRate = (Math.PI * 2) / this.trickDuration;
      this.bodySpinRate = (Math.PI * 2) / this.trickDuration;
      this.addComboTrick('360', 420);
    }
    this.trickCooldown = 0.25;
  }

  private popFromSurface(impulse: number): void {
    if (this.grinding) {
      this.grinding = false;
      this.activeRail = null;
      this.grindCooldown = 0.26;
    }
    this.grounded = false;
    this.manual = false;
    this.vy = Math.max(this.vy + impulse * 0.45, impulse);
    this.y += 0.08;
    soundEngine.playPop();
  }

  private trySnapToRail(rails: GrindRail[]): boolean {
    if (this.grindCooldown > 0 || this.grinding || this.bailed) return false;
    const speedXZ = Math.hypot(this.vx, this.vz);
    if (speedXZ < 1.6) return false;

    let bestRail: GrindRail | null = null;
    let bestDist = 1.45;
    let bestT = 0;

    for (let i = 0; i < rails.length; i++) {
      const r = rails[i];
      const dx = r.bx - r.ax;
      const dy = r.by - r.ay;
      const dz = r.bz - r.az;
      const lenSq = dx * dx + dy * dy + dz * dz;
      if (lenSq < 0.01) continue;

      const t = Math.max(
        0.02,
        Math.min(0.98, ((this.x - r.ax) * dx + (this.y - r.ay) * dy + (this.z - r.az) * dz) / lenSq),
      );
      const px = r.ax + dx * t;
      const py = r.ay + dy * t;
      const pz = r.az + dz * t;

      const distXZ = Math.hypot(this.x - px, this.z - pz);
      const distY = Math.abs(this.y - py);
      if (distXZ < 1.25 && distY < 1.05 && distXZ < bestDist) {
        bestDist = distXZ;
        bestRail = r;
        bestT = t;
      }
    }

    if (!bestRail) return false;

    const r = bestRail;
    const rdx = r.bx - r.ax;
    const rdy = r.by - r.ay;
    const rdz = r.bz - r.az;
    const rLen = Math.hypot(rdx, rdy, rdz);
    const tx = rdx / rLen;
    const tz = rdz / rLen;
    const dot = this.vx * tx + this.vz * tz;
    this.railDirSign = dot >= 0 ? 1 : -1;

    this.activeRail = r;
    this.railT = bestT;
    this.grinding = true;
    this.grounded = false;
    this.manual = false;
    this.vy = 0;
    this.boardRoll = 0;
    this.boardYaw = 0;
    this.trickBodySpin = 0;
    this.activeTrick = 'Grind';
    this.trickDuration = 0;
    this.flipRollRate = 0;
    this.flipYawRate = 0;
    this.bodySpinRate = 0;

    this.yaw = normalizeAngle(Math.atan2(tx * this.railDirSign, tz * this.railDirSign));
    const spd = Math.max(speedXZ, 7.6);
    this.vx = tx * this.railDirSign * spd;
    this.vz = tz * this.railDirSign * spd;

    this.addComboTrick('Grind', 180);
    soundEngine.playLand(0.6);
    return true;
  }

  public update(dt: number, input: InputState, world: WorldData): SkaterAnimInput {
    const clampedDt = Math.min(dt, 0.05);

    if (this.trickCooldown > 0) this.trickCooldown -= clampedDt;
    if (this.grindCooldown > 0) this.grindCooldown -= clampedDt;
    if (this.crouchTimer > 0) {
      this.crouchTimer -= clampedDt;
      if (this.crouchTimer <= 0) this.crouchAmount = 0;
    }

    if (this.comboFeedbackTimer > 0) {
      this.comboFeedbackTimer -= clampedDt;
      if (this.comboFeedbackTimer <= 0 && (this.comboState === 'landed' || this.comboState === 'bailed')) {
        this.comboState = 'none';
        this.comboTricks = [];
      }
    }

    if (this.activeChallenge && !this.challengeCompleted && !this.challengeFailed) {
      this.challengeTimeLeft -= clampedDt;
      if (this.activeChallenge.targetScore) {
        const runScore = this.score - this.challengeStartScore;
        if (runScore >= this.activeChallenge.targetScore) {
          this.completeChallenge();
        }
      }
      if (this.challengeTimeLeft <= 0 && !this.challengeCompleted) {
        this.challengeTimeLeft = 0;
        this.challengeFailed = true;
      }
    }

    if (this.bailed) {
      this.bailTimer -= clampedDt;
      this.vx *= Math.pow(0.08, clampedDt);
      this.vz *= Math.pow(0.08, clampedDt);
      this.x += this.vx * clampedDt;
      this.z += this.vz * clampedDt;
      const surf = sampleSurfaceAt(world.surfaces, this.x, this.z, this.y, 0.8);
      if (this.y > surf.y) {
        this.vy -= GRAVITY * clampedDt;
        this.y += this.vy * clampedDt;
        if (this.y <= surf.y) {
          this.y = surf.y;
          this.vy = 0;
        }
      }
      soundEngine.updateRolling(0, false, false);
      if (this.bailTimer <= 0) {
        this.recoverToSafeSpot();
      }
      return this.buildAnimInput(0, false);
    }

    // Trick Triggers
    if (input.olliePressed) this.startTrick('Ollie');
    else if (input.kickflipPressed) this.startTrick('Kickflip');
    else if (input.heelflipPressed) this.startTrick('Heelflip');
    else if (input.shoveitPressed) this.startTrick('Pop Shove-it');
    else if (input.spin180Pressed) this.startTrick('180');
    else if (input.spin360Pressed) this.startTrick('360');

    const throttle =
      (input.forward ? 1 : 0) - (input.backward ? 1 : 0) + (Math.abs(input.joyY) > 0.15 ? input.joyY : 0);
    // Left (A) = +1 (yaw increases counter-clockwise toward +X->-Z), Right (D) = -1
    const rawSteer =
      (input.left ? 1 : 0) - (input.right ? 1 : 0) - (Math.abs(input.joyX) > 0.12 ? input.joyX : 0);
    const clampedSteer = Math.max(-1, Math.min(1, rawSteer));

    // Grinding state
    if (this.grinding && this.activeRail) {
      const r = this.activeRail;
      const rdx = r.bx - r.ax;
      const rdy = r.by - r.ay;
      const rdz = r.bz - r.az;
      const rLen = Math.max(0.1, Math.hypot(rdx, rdy, rdz));
      const speed = Math.max(7.2, Math.hypot(this.vx, this.vz));

      this.railT += (this.railDirSign * speed * clampedDt) / rLen;
      this.grindScoreAccum += 120 * clampedDt;
      if (this.grindScoreAccum >= 20) {
        this.comboBasePoints += Math.floor(this.grindScoreAccum);
        this.grindScoreAccum -= Math.floor(this.grindScoreAccum);
      }

      if (this.railT < 0 || this.railT > 1) {
        this.grinding = false;
        this.activeRail = null;
        this.grindCooldown = 0.25;
        this.vy = 2.0;
      } else {
        this.x = r.ax + rdx * this.railT;
        this.y = r.ay + rdy * this.railT + 0.03;
        this.z = r.az + rdz * this.railT;
        this.vx = (rdx / rLen) * this.railDirSign * speed;
        this.vz = (rdz / rLen) * this.railDirSign * speed;
      }
      this.wheelSpin += speed * clampedDt * 25;
      soundEngine.updateRolling(speed, false, true);
      return this.buildAnimInput(clampedSteer, false);
    }

    if (!this.grounded && input.grindHeld && this.trySnapToRail(world.rails)) {
      return this.buildAnimInput(clampedSteer, false);
    }

    const maxSpd = input.sprint ? SPRINT_MAX_SPEED : BASE_MAX_SPEED;
    const speedHoriz = Math.hypot(this.vx, this.vz);
    let pushing = false;

    if (this.grounded) {
      // Steering only happens when A/D is actively pressed AND board is rolling (> 0.22 m/s)
      const fwdXPre = Math.sin(this.yaw);
      const fwdZPre = Math.cos(this.yaw);
      const signedPre = this.vx * fwdXPre + this.vz * fwdZPre;

      if (Math.abs(clampedSteer) > 0.01 && speedHoriz > 0.22) {
        const speedNorm = Math.min(1, speedHoriz / 6.5);
        const turnRate = (0.85 + speedNorm * 1.4) * clampedSteer * (signedPre >= -0.15 ? 1 : -1);
        this.yaw = normalizeAngle(this.yaw + turnRate * clampedDt);
      }

      // Align velocity cleanly along board heading (zero unwanted lateral drift)
      const nfX = Math.sin(this.yaw);
      const nfZ = Math.cos(this.yaw);
      let signedFwdSpeed = this.vx * nfX + this.vz * nfZ;
      const latX = this.vx - nfX * signedFwdSpeed;
      const latZ = this.vz - nfZ * signedFwdSpeed;
      const grip = Math.pow(0.002, clampedDt);
      this.vx = nfX * signedFwdSpeed + latX * grip;
      this.vz = nfZ * signedFwdSpeed + latZ * grip;

      // Forward push / Brake / Reverse
      if (throttle > 0.1) {
        const accel = input.sprint ? 12.8 : 8.8;
        if (signedFwdSpeed < maxSpd) {
          const add = accel * Math.min(1, throttle) * clampedDt;
          this.vx += nfX * add;
          this.vz += nfZ * add;
        }
        if (signedFwdSpeed < maxSpd * 0.85) {
          pushing = true;
          this.pushPhase += clampedDt * (7.2 + speedHoriz * 0.35);
        }
      } else if (throttle < -0.1) {
        if (signedFwdSpeed > 0.45) {
          const brake = Math.max(0, signedFwdSpeed - 14.5 * clampedDt);
          this.vx = nfX * brake;
          this.vz = nfZ * brake;
        } else {
          this.vx -= nfX * 4.5 * clampedDt;
          this.vz -= nfZ * 4.5 * clampedDt;
          const sp = Math.hypot(this.vx, this.vz);
          if (sp > 3.2) {
            this.vx *= 3.2 / sp;
            this.vz *= 3.2 / sp;
          }
        }
      }

      // Slope gravity & rolling friction
      this.vx += this.groundNx * GRAVITY * 0.92 * clampedDt;
      this.vz += this.groundNz * GRAVITY * 0.92 * clampedDt;

      const friction = this.manual ? 0.988 : 0.981;
      const dampFactor = Math.pow(friction, clampedDt * 60);
      this.vx *= dampFactor;
      this.vz *= dampFactor;

      // Prevent microscopic drift when stopped on flat ground
      if (Math.hypot(this.vx, this.vz) < 0.08 && Math.abs(throttle) < 0.05 && this.groundNy > 0.985) {
        this.vx = 0;
        this.vz = 0;
      }

      // Manual (F held on ground)
      if (input.manualHeld && Math.hypot(this.vx, this.vz) > 1.0) {
        if (!this.manual) {
          this.manual = true;
          this.addComboTrick('Manual', 100);
        }
        this.manualScoreAccum += 65 * clampedDt;
        if (this.manualScoreAccum >= 15) {
          this.comboBasePoints += Math.floor(this.manualScoreAccum);
          this.manualScoreAccum -= Math.floor(this.manualScoreAccum);
        }
      } else {
        if (this.manual) this.manual = false;
        if (this.comboState === 'active') this.bankCombo();
      }
    } else {
      // Airborne steering (gentle carving only when A/D held)
      if (Math.abs(clampedSteer) > 0.01) {
        this.yaw = normalizeAngle(this.yaw + clampedSteer * 0.95 * clampedDt);
      }
      this.vy -= GRAVITY * clampedDt;

      // Trick animation rotations (independent from travel yaw!)
      if (this.activeTrick && this.trickDuration > 0) {
        this.trickTimer += clampedDt;
        if (this.trickTimer < this.trickDuration) {
          this.boardRoll += this.flipRollRate * clampedDt;
          this.boardYaw += this.flipYawRate * clampedDt;
          this.trickBodySpin += this.bodySpinRate * clampedDt;
        } else {
          if (this.activeTrick === '180') {
            this.stanceSwitch = !this.stanceSwitch;
          }
          this.boardRoll = 0;
          this.boardYaw = 0;
          this.trickBodySpin = 0;
          this.flipRollRate = 0;
          this.flipYawRate = 0;
          this.bodySpinRate = 0;
          this.activeTrick = null;
          this.trickDuration = 0;
        }
      }
    }

    const prevGroundNy = this.groundNy;
    const prevSpeed = Math.hypot(this.vx, this.vz);
    this.x += this.vx * clampedDt;
    this.z += this.vz * clampedDt;
    this.y += this.vy * clampedDt;

    this.x = Math.max(-128, Math.min(172, this.x));
    this.z = Math.max(-128, Math.min(152, this.z));

    // Solid colliders
    const playerRadius = 0.44;
    for (let i = 0; i < world.colliders.length; i++) {
      const c = world.colliders[i];
      if (this.y + 1.55 < c.minY || this.y + 0.15 > c.maxY) continue;
      if (
        this.x + playerRadius > c.minX &&
        this.x - playerRadius < c.maxX &&
        this.z + playerRadius > c.minZ &&
        this.z - playerRadius < c.maxZ
      ) {
        const penLeft = this.x + playerRadius - c.minX;
        const penRight = c.maxX - (this.x - playerRadius);
        const penTop = this.z + playerRadius - c.minZ;
        const penBot = c.maxZ - (this.z - playerRadius);
        const minPen = Math.min(penLeft, penRight, penTop, penBot);

        let nx = 0;
        let nz = 0;
        if (minPen === penLeft) {
          this.x = c.minX - playerRadius;
          nx = -1;
        } else if (minPen === penRight) {
          this.x = c.maxX + playerRadius;
          nx = 1;
        } else if (minPen === penTop) {
          this.z = c.minZ - playerRadius;
          nz = -1;
        } else {
          this.z = c.maxZ + playerRadius;
          nz = 1;
        }

        const impactSpeed = -(this.vx * nx + this.vz * nz);
        if (impactSpeed > 9.4) {
          this.triggerBail();
          return this.buildAnimInput(clampedSteer, false);
        } else if (impactSpeed > 0) {
          this.vx += nx * impactSpeed * 1.15;
          this.vz += nz * impactSpeed * 1.15;
          this.vx *= 0.85;
          this.vz *= 0.85;
        }
      }
    }

    // Ceiling clamp (inside garage)
    for (let i = 0; i < world.ceilings.length; i++) {
      const ceil = world.ceilings[i];
      if (
        this.x >= ceil.minX &&
        this.x <= ceil.maxX &&
        this.z >= ceil.minZ &&
        this.z <= ceil.maxZ &&
        this.y < ceil.bottomY &&
        this.y + 1.65 > ceil.bottomY
      ) {
        this.y = ceil.bottomY - 1.65;
        if (this.vy > 0) this.vy = 0;
      }
    }

    // Ground sample
    const surf = sampleSurfaceAt(world.surfaces, this.x, this.z, this.y, 0.72);
    this.groundY = surf.y;
    this.groundNx = surf.nx;
    this.groundNy = surf.ny;
    this.groundNz = surf.nz;

    if (this.y < -1.1 && (this.x > 152 || this.z > 132)) {
      this.triggerBail();
      return this.buildAnimInput(clampedSteer, false);
    }

    if (this.grounded) {
      const slopeTan = Math.hypot(surf.nx, surf.nz) / Math.max(0.25, surf.ny);
      if (surf.y < this.y - 0.38 && prevGroundNy < 0.92 && prevSpeed > 4.2) {
        this.grounded = false;
        this.vy = Math.max(2.5, prevSpeed * Math.min(1.15, slopeTan + 0.35));
      } else if (surf.y < this.y - 0.25) {
        this.grounded = false;
      } else {
        this.y = surf.y;
        this.vy = 0;
        if (surf.ny > 0.98 && this.x < 150 && this.z < 130) {
          this.lastSafePos.set(this.x, this.y, this.z);
          this.lastSafeYaw = this.yaw;
        }
      }
    } else {
      if (this.y <= surf.y + 0.05 && this.vy <= 0) {
        this.y = surf.y;
        const impactVy = Math.abs(this.vy);
        this.vy = 0;

        const unfinishedTrick =
          this.activeTrick &&
          this.trickDuration > 0 &&
          this.trickTimer < this.trickDuration - 0.14;

        if (unfinishedTrick) {
          this.triggerBail();
          return this.buildAnimInput(clampedSteer, false);
        }

        if (this.activeTrick === '180' && this.trickTimer >= this.trickDuration - 0.14) {
          this.stanceSwitch = !this.stanceSwitch;
        }

        this.grounded = true;
        this.boardRoll = 0;
        this.boardYaw = 0;
        this.trickBodySpin = 0;
        this.flipRollRate = 0;
        this.flipYawRate = 0;
        this.bodySpinRate = 0;
        this.activeTrick = null;
        this.trickDuration = 0;
        this.crouchTimer = Math.min(0.26, 0.1 + impactVy * 0.016);
        this.crouchAmount = Math.min(1, 0.35 + impactVy / 11);

        soundEngine.playLand(Math.min(1.4, impactVy / 10));

        if (input.manualHeld && Math.hypot(this.vx, this.vz) > 1.2) {
          this.manual = true;
          this.addComboTrick('Manual', 100);
        } else {
          this.bankCombo();
        }
      }
    }

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    if (this.grounded) {
      const slopeFwd = -(fwdX * this.groundNx + fwdZ * this.groundNz);
      this.boardPitch = THREE.MathUtils.damp(this.boardPitch, -slopeFwd * 0.95, 16, clampedDt);
    } else {
      this.boardPitch = THREE.MathUtils.damp(this.boardPitch, -this.vy * 0.025, 8, clampedDt);
    }

    const finalSpeed = Math.hypot(this.vx, this.vz);
    if (this.grounded) {
      this.wheelSpin += finalSpeed * clampedDt * 28;
    }
    soundEngine.updateRolling(finalSpeed, this.grounded, this.grinding);

    return this.buildAnimInput(clampedSteer, pushing);
  }

  private buildAnimInput(steerInput: number, pushing: boolean): SkaterAnimInput {
    const speedMs = Math.hypot(this.vx, this.vz);
    const baseStanceYaw = this.stanceSwitch ? Math.PI : 0;
    return {
      speedMs,
      maxSpeedMs: SPRINT_MAX_SPEED,
      steerInput,
      pushing,
      pushPhase: this.pushPhase,
      crouching: this.crouchTimer > 0,
      crouchAmount: this.crouchAmount,
      grounded: this.grounded,
      grinding: this.grinding,
      manual: this.manual,
      bailed: this.bailed,
      bailTimer: this.bailTimer,
      trickTimer: this.trickTimer,
      activeTrick: this.activeTrick,
      boardPitch: this.boardPitch,
      boardRoll: this.boardRoll,
      boardYaw: this.boardYaw,
      bodyYawOffset: normalizeAngle(baseStanceYaw + this.trickBodySpin),
      wheelSpin: this.wheelSpin,
      heightAboveGround: Math.max(0, this.y - this.groundY),
    };
  }

  public getHudSnapshot(): HudSnapshot {
    const district = getDistrictAt(this.x, this.z);
    const speedKmh = Math.round(Math.hypot(this.vx, this.vz) * 2.4);

    let challengeProgressText = '';
    if (this.activeChallenge) {
      if (this.activeChallenge.targetScore) {
        const run = Math.max(0, this.score - this.challengeStartScore);
        challengeProgressText = `${run.toLocaleString()} / ${this.activeChallenge.targetScore.toLocaleString()} PTS`;
      } else {
        challengeProgressText = this.activeChallenge.objectiveLabel;
      }
    }

    return {
      score: this.score,
      highScore: this.highScore,
      speedKmh,
      district,
      districtName: DISTRICT_NAMES[district],
      comboPoints: Math.round(this.comboBasePoints * this.comboMultiplier),
      comboMultiplier: this.comboMultiplier,
      comboTricks: [...this.comboTricks],
      comboState: this.comboState,
      lastBankedPoints: this.lastBankedPoints,
      isGrounded: this.grounded,
      isGrinding: this.grinding,
      isManual: this.manual,
      isBailed: this.bailed,
      playerX: this.x,
      playerY: this.y,
      playerZ: this.z,
      playerYaw: this.yaw,
      challengeId: this.activeChallenge?.id ?? null,
      challengeTimeLeft: Math.max(0, Math.ceil(this.challengeTimeLeft)),
      challengeCompleted: this.challengeCompleted,
      challengeFailed: this.challengeFailed,
      challengeProgressText,
    };
  }
}
