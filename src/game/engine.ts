import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChallengeDef,
  CustomizeConfig,
  GameScreen,
  GraphicsQuality,
  HudSnapshot,
  SettingsConfig,
  TimeOfDay,
} from './types';
import { SkaterRig } from './skaterModel';
import { WorldData, buildOpenWorld } from './worldBuilder';
import { InputState, SkatePhysics } from './physics';
import { soundEngine } from './audio';

// Reusable module-scope math objects (zero GC in render loop)
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export class KickflipEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  private world: WorldData;
  private skater: SkaterRig;
  private physics: SkatePhysics;

  // Lighting rig
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private pmremEnvTex: THREE.Texture;

  // Challenge target zone ring
  private zoneMarker: THREE.Mesh;

  // Camera state (strictly decoupled from character yaw)
  private camYaw = 0;
  private camPitch = 0.22;
  private camDist = 4.9;
  private camManualCooldown = 0;
  private camPosCurrent = new THREE.Vector3(-36, 3, -47);
  private camLookCurrent = new THREE.Vector3(-36, 1, -42);
  private isDraggingCam = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Mode & pause
  private screen: GameScreen = 'menu';
  private paused = false;
  private menuOrbitAngle = 0;
  private customizeOrbitAngle = 0.45;
  private settings: SettingsConfig;

  // Input tracking
  private keys = new Set<string>();
  private oneShot = {
    ollie: false,
    kickflip: false,
    heelflip: false,
    shoveit: false,
    spin180: false,
    spin360: false,
  };
  private mobileInput = {
    joyX: 0,
    joyY: 0,
    sprint: false,
    grind: false,
    manual: false,
  };

  // Loop management
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private hudThrottle = 0;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onEscPressed?: () => void;

  constructor(
    container: HTMLElement,
    initialCustomize: CustomizeConfig,
    initialSettings: SettingsConfig,
    initialHighScore: number,
    initialBestCombo: number,
    initialTotalTricks: number,
    onHudUpdate: (hud: HudSnapshot) => void,
    onStatsUpdate: (score: number, bestCombo: number, totalTricks: number) => void,
    onChallengeComplete: (challengeId: string, runScore: number) => void,
    onEscPressed?: () => void,
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.onHudUpdate = onHudUpdate;
    this.onEscPressed = onEscPressed;

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && initialSettings.graphicsQuality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.applyPixelRatio(initialSettings.graphicsQuality);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && initialSettings.graphicsQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.15,
      450,
    );

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnvTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.pmremEnvTex;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight('#a6d4ff', '#6b5b4a', 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2da', 2.05);
    this.sunLight.position.set(70, 110, 45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    const d = 55;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight('#9cc6ff', 0.48);
    this.rimLight.position.set(-60, 45, -70);
    this.scene.add(this.rimLight);

    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildOpenWorld(aniso, this.isSoftwareGl);
    this.scene.add(this.world.root);

    this.skater = new SkaterRig(initialCustomize, aniso);
    this.scene.add(this.skater.root);

    const ringGeo = new THREE.RingGeometry(2.6, 3.1, 32);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#D92332',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    });
    this.zoneMarker = new THREE.Mesh(ringGeo, ringMat);
    this.zoneMarker.visible = false;
    this.scene.add(this.zoneMarker);

    this.physics = new SkatePhysics();
    this.physics.highScore = initialHighScore;
    this.physics.bestCombo = initialBestCombo;
    this.physics.totalTricks = initialTotalTricks;
    this.physics.onStatsUpdate = onStatsUpdate;
    this.physics.onChallengeComplete = onChallengeComplete;
    this.physics.resetToSpawn([-36, 0.25, -42], 0);

    this.applyTimeOfDay(initialSettings.timeOfDay);
    this.applyGraphicsQuality(initialSettings.graphicsQuality);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.tick();
  }

  private snapCameraBehindSkater(): void {
    this.camYaw = this.physics.yaw;
    this.camPitch = 0.22;
    this.camManualCooldown = 0;
    const horizDist = Math.cos(this.camPitch) * this.camDist;
    const vertOff = Math.sin(this.camPitch) * this.camDist + 0.6;
    this.camPosCurrent.set(
      this.physics.x - Math.sin(this.camYaw) * horizDist,
      this.physics.y + vertOff,
      this.physics.z - Math.cos(this.camYaw) * horizDist,
    );
    this.camLookCurrent.set(this.physics.x, this.physics.y + 1.05, this.physics.z);
  }

  private applyPixelRatio(q: GraphicsQuality): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const maxDpr = q === 'high' ? 2 : q === 'medium' ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  }

  public applyGraphicsQuality(q: GraphicsQuality): void {
    this.settings.graphicsQuality = q;
    this.applyPixelRatio(q);
    const useShadows = !this.isSoftwareGl && q !== 'low';
    this.renderer.shadowMap.enabled = useShadows;
    this.sunLight.castShadow = useShadows;
    const farDist = q === 'high' ? 450 : q === 'medium' ? 320 : 220;
    this.camera.far = farDist;
    this.camera.updateProjectionMatrix();
  }

  public applyTimeOfDay(tod: TimeOfDay): void {
    this.settings.timeOfDay = tod;
    if (tod === 'day') {
      const sky = '#c7d9e6';
      this.scene.background = new THREE.Color(sky);
      this.scene.fog = new THREE.FogExp2(sky, 0.0036);
      this.sunLight.color.set('#fff3db');
      this.sunLight.intensity = 2.05;
      this.sunLight.position.set(70, 110, 45);
      this.hemiLight.color.set('#a8d6ff');
      this.hemiLight.groundColor.set('#6d5c4c');
      this.hemiLight.intensity = 0.72;
      this.rimLight.intensity = 0.45;
      this.world.nightLampMats.forEach((m) => (m.emissiveIntensity = 0.1));
      this.world.buildingEmissiveMats.forEach((m) => (m.emissiveIntensity = 0.0));
      this.world.nightLights.forEach((l) => (l.intensity = 0));
    } else if (tod === 'sunset') {
      const sky = '#d98a63';
      this.scene.background = new THREE.Color(sky);
      this.scene.fog = new THREE.FogExp2(sky, 0.0044);
      this.sunLight.color.set('#ff8d4a');
      this.sunLight.intensity = 2.2;
      this.sunLight.position.set(120, 32, 80);
      this.hemiLight.color.set('#ffba8a');
      this.hemiLight.groundColor.set('#3b2d38');
      this.hemiLight.intensity = 0.62;
      this.rimLight.color.set('#7a87c9');
      this.rimLight.intensity = 0.55;
      this.world.nightLampMats.forEach((m) => (m.emissiveIntensity = 1.2));
      this.world.buildingEmissiveMats.forEach((m) => (m.emissiveIntensity = 0.55));
      this.world.nightLights.forEach((l) => (l.intensity = 16));
    } else {
      const sky = '#131924';
      this.scene.background = new THREE.Color(sky);
      this.scene.fog = new THREE.FogExp2(sky, 0.0052);
      this.sunLight.color.set('#6f8fc2');
      this.sunLight.intensity = 0.62;
      this.sunLight.position.set(-50, 95, -40);
      this.hemiLight.color.set('#2b3b5c');
      this.hemiLight.groundColor.set('#141418');
      this.hemiLight.intensity = 0.52;
      this.rimLight.color.set('#4c6b9c');
      this.rimLight.intensity = 0.42;
      this.world.nightLampMats.forEach((m) => (m.emissiveIntensity = 2.8));
      this.world.buildingEmissiveMats.forEach((m) => (m.emissiveIntensity = 1.15));
      this.world.nightLights.forEach((l) => (l.intensity = 34));
    }
  }

  public updateSettings(s: SettingsConfig): void {
    this.settings = { ...s };
    soundEngine.setVolume(s.sfxVolume);
    this.applyGraphicsQuality(s.graphicsQuality);
    this.applyTimeOfDay(s.timeOfDay);
  }

  public updateCustomize(c: CustomizeConfig): void {
    this.skater.applyCustomization(c);
  }

  public setScreen(screen: GameScreen): void {
    this.screen = screen;
    this.keys.clear();
    this.isDraggingCam = false;
    if (screen === 'playing') {
      this.paused = false;
      this.snapCameraBehindSkater();
    } else {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      soundEngine.updateRolling(0, false, false);
    }
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    this.keys.clear();
    this.isDraggingCam = false;
    if (p) {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      soundEngine.updateRolling(0, false, false);
    }
  }

  public startFreeSkate(spawnPos?: [number, number, number], yaw = 0): void {
    this.physics.startChallenge(null);
    if (spawnPos) this.physics.resetToSpawn(spawnPos, yaw);
    this.zoneMarker.visible = false;
    this.setScreen('playing');
  }

  public startChallenge(challenge: ChallengeDef): void {
    this.physics.startChallenge(challenge);
    if (challenge.targetZone) {
      this.zoneMarker.position.set(challenge.targetZone.x, 0.28, challenge.targetZone.z);
      this.zoneMarker.visible = true;
    } else {
      this.zoneMarker.visible = false;
    }
    this.setScreen('playing');
  }

  public resetSkaterPosition(): void {
    this.physics.recoverToSafeSpot();
    this.snapCameraBehindSkater();
  }

  public setMobileJoystick(x: number, y: number): void {
    this.mobileInput.joyX = x;
    this.mobileInput.joyY = y;
  }
  public setMobileHold(action: 'sprint' | 'grind' | 'manual', active: boolean): void {
    this.mobileInput[action] = active;
  }
  public triggerMobileTrick(trick: keyof typeof this.oneShot): void {
    soundEngine.unlock();
    this.oneShot[trick] = true;
  }

  // Purely rotates the camera orbit — never affects skater direction or physics
  public rotateCameraBy(dx: number, dy: number): void {
    const sens = 0.0045 * this.settings.cameraSensitivity;
    this.camYaw -= dx * sens;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens, -0.05, 0.92);
    this.camManualCooldown = 1.8;
  }

  private clearAllInputs = (): void => {
    this.keys.clear();
    this.isDraggingCam = false;
    this.mobileInput.joyX = 0;
    this.mobileInput.joyY = 0;
    this.mobileInput.sprint = false;
    this.mobileInput.grind = false;
    this.mobileInput.manual = false;
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) this.clearAllInputs();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.clearAllInputs);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    soundEngine.unlock();
    const code = e.code;

    if (code === 'Escape') {
      if (this.screen === 'playing') {
        this.onEscPressed?.();
      }
      return;
    }

    if (this.screen !== 'playing' || this.paused) return;

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }

    if (!this.keys.has(code)) {
      if (code === 'Space') this.oneShot.ollie = true;
      if (code === 'KeyQ') this.oneShot.kickflip = true;
      if (code === 'KeyE') this.oneShot.heelflip = true;
      if (code === 'KeyZ') this.oneShot.shoveit = true;
      if (code === 'KeyX') this.oneShot.spin180 = true;
      if (code === 'KeyC') this.oneShot.spin360 = true;
    }
    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    soundEngine.unlock();
    if ((this.screen === 'playing' && !this.paused) || this.screen === 'customize') {
      this.isDraggingCam = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (document.pointerLockElement === this.renderer.domElement && this.screen === 'playing' && !this.paused) {
      this.rotateCameraBy(e.movementX, e.movementY);
      return;
    }
    if (!this.isDraggingCam) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.screen === 'customize') {
      this.customizeOrbitAngle += dx * 0.01;
    } else if (this.screen === 'playing' && !this.paused) {
      this.rotateCameraBy(dx, dy);
    }
  };

  private handlePointerUp = (): void => {
    this.isDraggingCam = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.screen === 'playing') {
      this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.003, 3.4, 7.8);
    }
  };

  private consumeInputState(): InputState {
    const state: InputState = {
      forward: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      backward: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
      left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.mobileInput.sprint,
      olliePressed: this.oneShot.ollie,
      kickflipPressed: this.oneShot.kickflip,
      heelflipPressed: this.oneShot.heelflip,
      shoveitPressed: this.oneShot.shoveit,
      spin180Pressed: this.oneShot.spin180,
      spin360Pressed: this.oneShot.spin360,
      grindHeld: this.keys.has('KeyR') || this.mobileInput.grind,
      manualHeld: this.keys.has('KeyF') || this.mobileInput.manual,
      joyX: this.mobileInput.joyX,
      joyY: this.mobileInput.joyY,
    };
    this.oneShot.ollie = false;
    this.oneShot.kickflip = false;
    this.oneShot.heelflip = false;
    this.oneShot.shoveit = false;
    this.oneShot.spin180 = false;
    this.oneShot.spin360 = false;
    return state;
  }

  private resolveCameraCollision(target: THREE.Vector3, desired: THREE.Vector3): void {
    const steps = 6;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const cx = THREE.MathUtils.lerp(target.x, desired.x, t);
      const cy = THREE.MathUtils.lerp(target.y, desired.y, t);
      const cz = THREE.MathUtils.lerp(target.z, desired.z, t);

      for (let i = 0; i < this.world.colliders.length; i++) {
        const c = this.world.colliders[i];
        if (!c.blocksCamera) continue;
        if (
          cx > c.minX - 0.3 &&
          cx < c.maxX + 0.3 &&
          cy > c.minY &&
          cy < c.maxY &&
          cz > c.minZ - 0.3 &&
          cz < c.maxZ + 0.3
        ) {
          const safeT = Math.max(0.28, (s - 1) / steps);
          desired.lerpVectors(target, desired, safeT);
          return;
        }
      }
    }

    const groundY = this.physics.groundY;
    if (desired.y < groundY + 0.45) {
      desired.y = groundY + 0.45;
    }

    if (this.physics.y < 1.6) {
      for (let i = 0; i < this.world.ceilings.length; i++) {
        const ceil = this.world.ceilings[i];
        if (
          desired.x >= ceil.minX &&
          desired.x <= ceil.maxX &&
          desired.z >= ceil.minZ &&
          desired.z <= ceil.maxZ &&
          desired.y > ceil.bottomY - 0.35
        ) {
          desired.y = ceil.bottomY - 0.35;
        }
      }
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.world.oceanUniforms.uTime.value += dt;

    if (this.screen === 'playing') {
      if (!this.paused) {
        const inp = this.consumeInputState();
        const anim = this.physics.update(dt, inp, this.world);
        this.skater.root.position.set(this.physics.x, this.physics.y, this.physics.z);
        // Shortest-angle visual alignment matching physics travel yaw
        this.skater.root.rotation.y = this.physics.yaw;
        this.skater.updatePose(anim, dt);

        if (this.camManualCooldown > 0) {
          this.camManualCooldown -= dt;
        }

        // Smoothly trail behind skater ONLY when actively skating forward and not recently orbited manually
        const speedHoriz = Math.hypot(this.physics.vx, this.physics.vz);
        if (
          !this.isDraggingCam &&
          document.pointerLockElement !== this.renderer.domElement &&
          this.camManualCooldown <= 0 &&
          speedHoriz > 1.8
        ) {
          this.camYaw = dampAngle(this.camYaw, this.physics.yaw, 2.6, dt);
        }

        _camTarget.set(this.physics.x, this.physics.y + 1.05, this.physics.z);
        const horizDist = Math.cos(this.camPitch) * this.camDist;
        const vertOff = Math.sin(this.camPitch) * this.camDist + 0.6;
        _camDesired.set(
          this.physics.x - Math.sin(this.camYaw) * horizDist,
          this.physics.y + vertOff,
          this.physics.z - Math.cos(this.camYaw) * horizDist,
        );
        this.resolveCameraCollision(_camTarget, _camDesired);

        this.camPosCurrent.x = THREE.MathUtils.damp(this.camPosCurrent.x, _camDesired.x, 10, dt);
        this.camPosCurrent.y = THREE.MathUtils.damp(this.camPosCurrent.y, _camDesired.y, 10, dt);
        this.camPosCurrent.z = THREE.MathUtils.damp(this.camPosCurrent.z, _camDesired.z, 10, dt);
        this.camLookCurrent.x = THREE.MathUtils.damp(this.camLookCurrent.x, _camTarget.x, 14, dt);
        this.camLookCurrent.y = THREE.MathUtils.damp(this.camLookCurrent.y, _camTarget.y, 14, dt);
        this.camLookCurrent.z = THREE.MathUtils.damp(this.camLookCurrent.z, _camTarget.z, 14, dt);

        this.camera.position.copy(this.camPosCurrent);
        this.camera.lookAt(this.camLookCurrent);

        const targetFov = 58 + Math.min(8, speedHoriz * 0.45);
        if (Math.abs(this.camera.fov - targetFov) > 0.05) {
          this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
          this.camera.updateProjectionMatrix();
        }

        this.sunLight.target.position.set(this.physics.x, this.physics.y, this.physics.z);
        const offset = this.settings.timeOfDay === 'sunset' ? [110, 32, 80] : [55, 95, 40];
        this.sunLight.position.set(
          this.physics.x + offset[0],
          this.physics.y + offset[1],
          this.physics.z + offset[2],
        );

        this.hudThrottle += dt;
        if (this.hudThrottle >= 0.05) {
          this.hudThrottle = 0;
          this.onHudUpdate(this.physics.getHudSnapshot());
        }
      }
    } else if (this.screen === 'customize') {
      if (!this.isDraggingCam) {
        this.customizeOrbitAngle += dt * 0.32;
      }
      this.skater.root.position.set(-36, 0.85, -42);
      this.skater.root.rotation.y = 0;
      this.skater.updatePose(
        {
          speedMs: 0,
          maxSpeedMs: 12,
          steerInput: 0,
          pushing: false,
          pushPhase: 0,
          crouching: false,
          crouchAmount: 0,
          grounded: true,
          grinding: false,
          manual: false,
          bailed: false,
          bailTimer: 0,
          trickTimer: 0,
          activeTrick: null,
          boardPitch: 0,
          boardRoll: 0,
          boardYaw: 0,
          bodyYawOffset: 0,
          wheelSpin: 0,
          heightAboveGround: 0,
        },
        dt,
      );
      const r = 2.65;
      this.camera.position.set(
        -36 + Math.sin(this.customizeOrbitAngle) * r + 0.45,
        0.85 + 1.12,
        -42 + Math.cos(this.customizeOrbitAngle) * r,
      );
      this.camera.lookAt(-35.45, 1.6, -42);
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
    } else {
      this.menuOrbitAngle += dt * 0.085;
      this.skater.root.position.set(-36, 0.85, -42);
      this.skater.root.rotation.y = 0.2;
      this.skater.updatePose(
        {
          speedMs: 0,
          maxSpeedMs: 12,
          steerInput: 0,
          pushing: false,
          pushPhase: 0,
          crouching: false,
          crouchAmount: 0,
          grounded: true,
          grinding: false,
          manual: false,
          bailed: false,
          bailTimer: 0,
          trickTimer: 0,
          activeTrick: null,
          boardPitch: 0,
          boardRoll: 0,
          boardYaw: 0,
          bodyYawOffset: 0,
          wheelSpin: 0,
          heightAboveGround: 0,
        },
        dt,
      );
      const radius = 58;
      const cx = 20 + Math.cos(this.menuOrbitAngle) * radius;
      const cz = -20 + Math.sin(this.menuOrbitAngle) * radius;
      this.camera.position.set(cx, 22 + Math.sin(this.menuOrbitAngle * 2) * 4, cz);
      this.camera.lookAt(10, 2, -20);
      this.camera.fov = 55;
      this.camera.updateProjectionMatrix();
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.clearAllInputs);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    this.world.dispose();
    this.pmremEnvTex.dispose();
    this.zoneMarker.geometry.dispose();
    (this.zoneMarker.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
