import * as THREE from 'three';
import { CustomizeConfig, DeckGraphicId } from './types';
import {
  createContactShadowTexture,
  createDeckGraphicTexture,
  createGripTapeTexture,
} from './textures';

export interface SkaterAnimInput {
  speedMs: number;
  maxSpeedMs: number;
  steerInput: number; // -1..1 (positive = steer left, negative = steer right)
  pushing: boolean;
  pushPhase: number;
  crouching: boolean;
  crouchAmount: number; // 0..1 landing/ollie compression
  grounded: boolean;
  grinding: boolean;
  manual: boolean;
  bailed: boolean;
  bailTimer: number;
  trickTimer: number;
  activeTrick: string | null;
  boardPitch: number;
  boardRoll: number;
  boardYaw: number;
  bodyYawOffset: number; // 0 = regular, Math.PI = switch/180
  wheelSpin: number;
  heightAboveGround: number;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

const THIGH_LEN = 0.41;
const SHIN_LEN = 0.39;
const ANKLE_HEIGHT = 0.068; // sole bottom to ankle pivot

export class SkaterRig {
  public readonly root = new THREE.Group();
  public readonly boardPivot = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();
  public readonly shadowMesh: THREE.Mesh;

  private readonly wheels: THREE.Mesh[] = [];
  private readonly frontTruck = new THREE.Group();
  private readonly backTruck = new THREE.Group();
  private readonly deckMesh: THREE.Mesh;

  // Articulated joints
  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly neckGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();

  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly leftWrist = new THREE.Group();

  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();
  private readonly rightWrist = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly leftAnkle = new THREE.Group();

  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();
  private readonly rightAnkle = new THREE.Group();

  // Materials
  private readonly shirtMat: THREE.MeshStandardMaterial;
  private readonly shirtTrimMat: THREE.MeshStandardMaterial;
  private readonly pantsMat: THREE.MeshStandardMaterial;
  private readonly shoeUpperMat: THREE.MeshStandardMaterial;
  private readonly wheelMat: THREE.MeshStandardMaterial;
  private readonly deckBottomMat: THREE.MeshStandardMaterial;
  private currentDeckId: DeckGraphicId = 'cherry_bomb';
  private deckTextureCache = new Map<DeckGraphicId, THREE.CanvasTexture>();
  private readonly anisotropy: number;

  // Reusable math vectors for zero-GC IK
  private readonly _footBoard = new THREE.Vector3();
  private readonly _footBody = new THREE.Vector3();
  private readonly _boardQuat = new THREE.Quaternion();
  private readonly _boardEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(config: CustomizeConfig, anisotropy = 4) {
    this.anisotropy = anisotropy;

    this.shirtMat = new THREE.MeshStandardMaterial({
      color: config.shirtColor,
      roughness: 0.88,
      metalness: 0.02,
    });
    this.shirtTrimMat = new THREE.MeshStandardMaterial({
      color: '#D92332',
      roughness: 0.72,
      metalness: 0.04,
    });
    this.pantsMat = new THREE.MeshStandardMaterial({
      color: config.pantsColor,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.shoeUpperMat = new THREE.MeshStandardMaterial({
      color: config.shoeColor,
      roughness: 0.82,
      metalness: 0.02,
    });
    this.wheelMat = new THREE.MeshStandardMaterial({
      color: config.wheelColor,
      roughness: 0.4,
      metalness: 0.05,
    });

    const gripMat = new THREE.MeshStandardMaterial({
      map: createGripTapeTexture(anisotropy),
      roughness: 0.96,
      metalness: 0.02,
    });

    this.currentDeckId = config.deckGraphic;
    this.deckBottomMat = new THREE.MeshStandardMaterial({
      map: this.getDeckTexture(config.deckGraphic),
      roughness: 0.34,
      metalness: 0.08,
    });
    const plyMat = new THREE.MeshStandardMaterial({
      color: '#cca46f',
      roughness: 0.65,
      metalness: 0.02,
    });

    // =======================================================================
    // 1. SKATEBOARD (wheels sit flush on y = 0, deck top = y 0.0985)
    // =======================================================================
    const deckGeo = this.buildDeckGeometry();
    this.deckMesh = new THREE.Mesh(deckGeo, [gripMat, this.deckBottomMat, plyMat]);
    this.deckMesh.castShadow = true;
    this.deckMesh.receiveShadow = true;
    this.boardPivot.add(this.deckMesh);

    const metalMat = new THREE.MeshStandardMaterial({
      color: '#c4cad2',
      roughness: 0.22,
      metalness: 0.9,
    });
    const bushingMat = new THREE.MeshStandardMaterial({
      color: '#D92332',
      roughness: 0.48,
      metalness: 0.05,
    });
    const wheelGeo = this.buildWheelGeometry();
    const hubMat = new THREE.MeshStandardMaterial({
      color: '#1e1f22',
      roughness: 0.35,
      metalness: 0.72,
    });

    [0.215, -0.215].forEach((tz, tIdx) => {
      const truck = tIdx === 0 ? this.frontTruck : this.backTruck;
      truck.position.set(0, 0.072, tz);

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.01, 0.082), metalMat);
      base.position.y = 0.014;
      truck.add(base);

      const kingpin = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.042, 8), bushingMat);
      kingpin.position.y = -0.008;
      truck.add(kingpin);

      const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.21, 10), metalMat);
      hanger.rotation.z = Math.PI * 0.5;
      hanger.position.y = -0.04;
      truck.add(hanger);

      [-0.105, 0.105].forEach((wx) => {
        const wheel = new THREE.Mesh(wheelGeo, this.wheelMat);
        wheel.position.set(wx, -0.04, 0);
        wheel.rotation.z = wx > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
        wheel.castShadow = true;

        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.034, 10), hubMat);
        wheel.add(cap);
        truck.add(wheel);
        this.wheels.push(wheel);
      });

      this.boardPivot.add(truck);
    });
    this.root.add(this.boardPivot);

    // =======================================================================
    // 2. STYLIZED REALISTIC HUMAN SKATER (~1.76m athletic proportions)
    // =======================================================================
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#cfa07d',
      roughness: 0.68,
      metalness: 0.02,
    });
    const soleMat = new THREE.MeshStandardMaterial({
      color: '#dcd6c8',
      roughness: 0.72,
      metalness: 0.02,
    });
    const gumMat = new THREE.MeshStandardMaterial({
      color: '#8f6948',
      roughness: 0.8,
      metalness: 0.02,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: '#191716',
      roughness: 0.86,
      metalness: 0.04,
    });
    const browMat = new THREE.MeshStandardMaterial({
      color: '#221c19',
      roughness: 0.85,
    });
    const beltMat = new THREE.MeshStandardMaterial({
      color: '#111113',
      roughness: 0.5,
      metalness: 0.25,
    });

    // Pelvis / Hips root
    this.hips.position.set(0, 0.86, 0);
    this.bodyPivot.add(this.hips);

    // Sculpted waist/pelvis in wide denim
    const pelvisGeo = this.createOrganicProfile([
      [0.0, 0.145, 0.11],
      [0.05, 0.158, 0.118],
      [0.12, 0.152, 0.112],
      [0.16, 0.142, 0.105],
    ], 16);
    const pelvisMesh = new THREE.Mesh(pelvisGeo, this.pantsMat);
    pelvisMesh.position.y = -0.07;
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    this.hips.add(pelvisMesh);

    const beltMesh = new THREE.Mesh(
      this.createOrganicProfile([
        [0.0, 0.147, 0.108],
        [0.035, 0.147, 0.108],
      ], 16),
      beltMat,
    );
    beltMesh.position.y = 0.065;
    this.hips.add(beltMesh);

    // Torso & Oversized Charcoal Street Tee (natural ribcage & draped tee hem)
    this.torso.position.set(0, 0.08, 0);
    this.hips.add(this.torso);

    const teeTorsoGeo = this.createOrganicProfile([
      [0.0, 0.175, 0.126],   // relaxed oversized hem
      [0.08, 0.172, 0.122],  // lower waist drape
      [0.24, 0.182, 0.128],  // mid torso
      [0.38, 0.205, 0.132],  // chest / upper ribcage
      [0.46, 0.195, 0.115],  // shoulder slope
      [0.50, 0.082, 0.076],  // neck opening
    ], 18);
    const teeMesh = new THREE.Mesh(teeTorsoGeo, this.shirtMat);
    teeMesh.castShadow = true;
    teeMesh.receiveShadow = true;
    this.torso.add(teeMesh);

    // Subtle chest street-brand woven label / stripe
    const chestLabel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.026, 0.012), this.shirtTrimMat);
    chestLabel.position.set(0.06, 0.34, 0.126);
    this.torso.add(chestLabel);

    // Ribbed crew collar
    const collarMesh = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.016, 8, 18), this.shirtMat);
    collarMesh.rotation.x = Math.PI * 0.5;
    collarMesh.position.set(0, 0.5, 0);
    this.torso.add(collarMesh);

    // Neck & Realistic Proportioned Head (head height ~0.22m -> ~1:7.6 body ratio)
    this.neckGroup.position.set(0, 0.505, 0.005);
    this.torso.add(this.neckGroup);

    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.095, 12), skinMat);
    neckMesh.position.y = 0.042;
    neckMesh.castShadow = true;
    this.neckGroup.add(neckMesh);

    this.headGroup.position.set(0, 0.085, 0);
    this.neckGroup.add(this.headGroup);

    // Sculpted human head (cranium + tapered jaw)
    const headGeo = new THREE.SphereGeometry(0.096, 18, 14);
    const hPos = headGeo.attributes.position;
    for (let i = 0; i < hPos.count; i++) {
      let x = hPos.getX(i);
      let y = hPos.getY(i);
      let z = hPos.getZ(i);
      // Elongate vertically into natural skull proportion
      y *= 1.18;
      // Taper lower jaw & chin slightly forward
      if (y < 0) {
        const jawT = Math.min(1, -y / 0.113);
        x *= 1 - jawT * 0.34;
        z *= 1 - jawT * 0.18;
        if (z > 0) z += jawT * 0.014;
      }
      // Slight occiput back fullness
      if (z < 0 && y > -0.02) z *= 1.08;
      hPos.setXYZ(i, x * 0.84, y, z * 0.96);
    }
    headGeo.computeVertexNormals();
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.position.y = 0.105;
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    // Subtle facial features (nose bridge, brow, ears)
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.036, 6), skinMat);
    nose.position.set(0, 0.098, 0.094);
    nose.rotation.x = 0.35;
    this.headGroup.add(nose);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), skinMat);
      ear.scale.set(0.45, 1.15, 0.75);
      ear.position.set(side * 0.078, 0.102, -0.005);
      this.headGroup.add(ear);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), browMat);
      eye.position.set(side * 0.028, 0.114, 0.083);
      this.headGroup.add(eye);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.006, 0.01), browMat);
      brow.position.set(side * 0.028, 0.128, 0.084);
      brow.rotation.z = side * -0.06;
      this.headGroup.add(brow);
    });

    // Layered 2000s skater hair + sleek dark cuffed beanie
    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.098, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat,
    );
    hairBack.scale.set(0.89, 1.12, 1.02);
    hairBack.position.set(0, 0.112, -0.008);
    hairBack.rotation.x = -0.22;
    hairBack.castShadow = true;
    this.headGroup.add(hairBack);

    // Swept front hair bangs peeking out under beanie
    const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.045), hairMat);
    fringe.position.set(-0.008, 0.155, 0.068);
    fringe.rotation.set(0.28, 0.15, -0.1);
    this.headGroup.add(fringe);

    const beanieMat = new THREE.MeshStandardMaterial({
      color: '#1b1c20',
      roughness: 0.92,
      metalness: 0.02,
    });
    const beanieCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.099, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      beanieMat,
    );
    beanieCrown.scale.set(0.89, 1.12, 1.02);
    beanieCrown.position.set(0, 0.128, -0.008);
    beanieCrown.rotation.x = -0.24;
    beanieCrown.castShadow = true;
    this.headGroup.add(beanieCrown);

    const beanieCuff = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.017, 8, 18), beanieMat);
    beanieCuff.rotation.x = Math.PI * 0.5 - 0.24;
    beanieCuff.scale.set(0.92, 1.04, 1.0);
    beanieCuff.position.set(0, 0.154, -0.004);
    this.headGroup.add(beanieCuff);

    // =======================================================================
    // ARMS (Jointed Shoulder -> Upper Arm + Drop Sleeve -> Elbow -> Forearm -> Wrist -> Hand)
    // =======================================================================
    const buildArm = (
      side: -1 | 1,
      shoulderGrp: THREE.Group,
      elbowGrp: THREE.Group,
      wristGrp: THREE.Group,
    ) => {
      shoulderGrp.position.set(side * 0.205, 0.435, 0);
      this.torso.add(shoulderGrp);

      // Oversized drop-shoulder tee sleeve
      const sleeveGeo = this.createOrganicProfile([
        [0.0, 0.072, 0.072],  // wide cuff opening
        [0.10, 0.068, 0.068],
        [0.19, 0.062, 0.064],
        [0.23, 0.052, 0.055], // rounded shoulder cap
      ], 14);
      const sleeve = new THREE.Mesh(sleeveGeo, this.shirtMat);
      sleeve.position.y = -0.19;
      sleeve.castShadow = true;
      shoulderGrp.add(sleeve);

      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.039, 0.25, 12), skinMat);
      upperArm.position.y = -0.145;
      upperArm.castShadow = true;
      shoulderGrp.add(upperArm);

      // Elbow joint sphere + pivot
      elbowGrp.position.set(0, -0.27, 0);
      shoulderGrp.add(elbowGrp);

      const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.039, 10, 10), skinMat);
      elbowGrp.add(elbowJoint);

      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.028, 0.245, 12), skinMat);
      forearm.position.y = -0.122;
      forearm.castShadow = true;
      elbowGrp.add(forearm);

      // Wrist & natural hand
      wristGrp.position.set(0, -0.245, 0);
      elbowGrp.add(wristGrp);

      const wristJoint = new THREE.Mesh(new THREE.SphereGeometry(0.027, 8, 8), skinMat);
      wristGrp.add(wristJoint);

      const palm = new THREE.Mesh(this.createTaperedBox(0.054, 0.075, 0.028, 0.88, 1.0), skinMat);
      palm.position.y = -0.042;
      palm.castShadow = true;
      wristGrp.add(palm);

      const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.022), skinMat);
      fingers.position.set(0, -0.09, 0.006);
      fingers.rotation.x = 0.25;
      wristGrp.add(fingers);

      const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.04, 0.02), skinMat);
      thumb.position.set(-side * 0.032, -0.04, 0.014);
      thumb.rotation.z = side * 0.35;
      wristGrp.add(thumb);
    };

    buildArm(1, this.leftShoulder, this.leftElbow, this.leftWrist);
    buildArm(-1, this.rightShoulder, this.rightElbow, this.rightWrist);

    // =======================================================================
    // LEGS (Jointed Hip -> Wide Denim Thigh -> Knee -> Wide Denim Shin -> Ankle -> Ivory Skate Shoe)
    // =======================================================================
    const buildLeg = (
      side: -1 | 1,
      hipGrp: THREE.Group,
      kneeGrp: THREE.Group,
      ankleGrp: THREE.Group,
    ) => {
      hipGrp.position.set(side * 0.095, -0.03, 0);
      this.hips.add(hipGrp);

      // Wide baggy denim thigh
      const thighGeo = this.createOrganicProfile([
        [0.0, 0.105, 0.112],
        [0.14, 0.108, 0.115],
        [0.32, 0.112, 0.118],
        [0.41, 0.102, 0.108],
      ], 14);
      const thigh = new THREE.Mesh(thighGeo, this.pantsMat);
      thigh.position.y = -THIGH_LEN;
      thigh.castShadow = true;
      thigh.receiveShadow = true;
      hipGrp.add(thigh);

      // Knee joint
      kneeGrp.position.set(0, -THIGH_LEN, 0);
      hipGrp.add(kneeGrp);

      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.098, 12, 10), this.pantsMat);
      kneeCap.scale.set(0.95, 0.85, 1.02);
      kneeGrp.add(kneeCap);

      // Wide baggy denim shin + hem cuff resting over shoe collar
      const shinGeo = this.createOrganicProfile([
        [0.0, 0.104, 0.11],   // wide cuff opening
        [0.12, 0.108, 0.114],
        [0.28, 0.105, 0.112],
        [0.39, 0.098, 0.102],
      ], 14);
      const shin = new THREE.Mesh(shinGeo, this.pantsMat);
      shin.position.y = -SHIN_LEN;
      shin.castShadow = true;
      shin.receiveShadow = true;
      kneeGrp.add(shin);

      // Ankle + Ivory Skate Shoe (sole bottom exact at y = -ANKLE_HEIGHT = -0.068)
      ankleGrp.position.set(0, -SHIN_LEN, 0);
      kneeGrp.add(ankleGrp);

      const shoeGroup = new THREE.Group();

      // Gum rubber outsole bottom
      const gumSole = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.008, 0.242), gumMat);
      gumSole.position.set(0, -ANKLE_HEIGHT + 0.004, 0.048);
      shoeGroup.add(gumSole);

      // Vulcanized ivory/off-white foxing midsole
      const midSole = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.022, 0.246), soleMat);
      midSole.position.set(0, -ANKLE_HEIGHT + 0.019, 0.048);
      midSole.castShadow = true;
      shoeGroup.add(midSole);

      // Sculpted skate shoe upper (ivory suede)
      const upper = new THREE.Mesh(
        this.createTaperedBox(0.092, 0.056, 0.228, 1.0, 0.86),
        this.shoeUpperMat,
      );
      upper.position.set(0, -ANKLE_HEIGHT + 0.052, 0.042);
      upper.castShadow = true;
      shoeGroup.add(upper);

      // Rounded toe cap
      const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), this.shoeUpperMat);
      toeCap.scale.set(0.98, 0.56, 1.25);
      toeCap.position.set(0, -ANKLE_HEIGHT + 0.044, 0.132);
      shoeGroup.add(toeCap);

      // Padded tongue & heel accent
      const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.042, 0.048), this.shoeUpperMat);
      tongue.position.set(0, -ANKLE_HEIGHT + 0.075, 0.055);
      tongue.rotation.x = -0.45;
      shoeGroup.add(tongue);

      ankleGrp.add(shoeGroup);
    };

    buildLeg(1, this.leftHip, this.leftKnee, this.leftAnkle);
    buildLeg(-1, this.rightHip, this.rightKnee, this.rightAnkle);

    // Regular stance: body faces -X (bodyPivot.rotation.y = -PI * 0.44), so left leg (+X local) sits on nose (+Z) and right leg (-X local) sits on tail (-Z)!
    this.bodyPivot.rotation.y = -Math.PI * 0.44;
    this.root.add(this.bodyPivot);

    // Contact shadow plane directly underneath
    const shadowGeo = new THREE.PlaneGeometry(1.1, 1.3);
    shadowGeo.rotateX(-Math.PI * 0.5);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.46,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.position.y = 0.015;
    this.root.add(this.shadowMesh);
  }

  private getDeckTexture(id: DeckGraphicId): THREE.CanvasTexture {
    let tex = this.deckTextureCache.get(id);
    if (!tex) {
      tex = createDeckGraphicTexture(id, this.anisotropy);
      this.deckTextureCache.set(id, tex);
    }
    return tex;
  }

  public applyCustomization(config: CustomizeConfig): void {
    this.shirtMat.color.set(config.shirtColor);
    this.pantsMat.color.set(config.pantsColor);
    this.wheelMat.color.set(config.wheelColor);
    this.shoeUpperMat.color.set(config.shoeColor);
    if (this.currentDeckId !== config.deckGraphic) {
      this.currentDeckId = config.deckGraphic;
      this.deckBottomMat.map = this.getDeckTexture(config.deckGraphic);
      this.deckBottomMat.needsUpdate = true;
    }
  }

  // Smooth multi-ring organic profile mesh (radiusX, radiusZ at each Y)
  private createOrganicProfile(
    rings: [number, number, number][],
    radialSegs = 16,
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const cols = radialSegs + 1;

    for (let r = 0; r < rings.length; r++) {
      const [y, rx, rz] = rings[r];
      const v = r / (rings.length - 1);
      for (let c = 0; c < cols; c++) {
        const u = c / radialSegs;
        const theta = u * Math.PI * 2;
        positions.push(Math.sin(theta) * rx, y, Math.cos(theta) * rz);
        uvs.push(u, v);
      }
    }

    for (let r = 0; r < rings.length - 1; r++) {
      for (let c = 0; c < radialSegs; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }

    // Cap bottom & top
    const botCenter = positions.length / 3;
    positions.push(0, rings[0][0], 0);
    uvs.push(0.5, 0);
    for (let c = 0; c < radialSegs; c++) {
      indices.push(botCenter, c + 1, c);
    }

    const topRingStart = (rings.length - 1) * cols;
    const topCenter = positions.length / 3;
    positions.push(0, rings[rings.length - 1][0], 0);
    uvs.push(0.5, 1);
    for (let c = 0; c < radialSegs; c++) {
      indices.push(topCenter, topRingStart + c, topRingStart + c + 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private createTaperedBox(
    w: number,
    h: number,
    d: number,
    bottomScale: number,
    topScale: number,
  ): THREE.BufferGeometry {
    const geo = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = (y + h * 0.5) / h;
      const s = THREE.MathUtils.lerp(bottomScale, topScale, t);
      pos.setX(i, pos.getX(i) * s);
      pos.setZ(i, pos.getZ(i) * s);
    }
    geo.computeVertexNormals();
    return geo;
  }

  private buildWheelGeometry(): THREE.BufferGeometry {
    const pts = [
      new THREE.Vector2(0.012, -0.016),
      new THREE.Vector2(0.029, -0.016),
      new THREE.Vector2(0.032, -0.012),
      new THREE.Vector2(0.032, 0.012),
      new THREE.Vector2(0.029, 0.016),
      new THREE.Vector2(0.012, 0.016),
    ];
    return new THREE.LatheGeometry(pts, 14);
  }

  private buildDeckGeometry(): THREE.BufferGeometry {
    const lenSegs = 20;
    const widSegs = 8;
    const halfL = 0.415;
    const halfW = 0.112;
    const thickness = 0.013;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const deckY = (nx: number, nz: number): number => {
      const zAbs = Math.abs(nz * halfL);
      let y = 0.092;
      y += 0.009 * (nx * nx);
      if (zAbs > 0.24) {
        const k = (zAbs - 0.24) / (halfL - 0.24);
        y += 0.044 * Math.pow(k, 1.55);
      }
      return y;
    };

    const halfWidthAt = (nz: number): number => {
      const zAbs = Math.abs(nz);
      if (zAbs <= 0.6) return halfW;
      const t = (zAbs - 0.6) / 0.4;
      return halfW * Math.sqrt(Math.max(0.04, 1 - t * t * 0.92));
    };

    const cols = widSegs + 1;
    const rows = lenSegs + 1;

    for (let r = 0; r < rows; r++) {
      const v = r / lenSegs;
      const nz = v * 2 - 1;
      const z = nz * halfL;
      const hw = halfWidthAt(nz);
      for (let c = 0; c < cols; c++) {
        const u = c / widSegs;
        const nx = u * 2 - 1;
        positions.push(nx * hw, deckY(nx, nz) + thickness * 0.5, z);
        uvs.push(u, v);
      }
    }

    const bottomOffset = rows * cols;
    for (let r = 0; r < rows; r++) {
      const v = r / lenSegs;
      const nz = v * 2 - 1;
      const z = nz * halfL;
      const hw = halfWidthAt(nz);
      for (let c = 0; c < cols; c++) {
        const u = c / widSegs;
        const nx = u * 2 - 1;
        positions.push(nx * hw, deckY(nx, nz) - thickness * 0.5, z);
        uvs.push(u, v);
      }
    }

    let topCount = 0;
    for (let r = 0; r < lenSegs; r++) {
      for (let c = 0; c < widSegs; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
        topCount += 6;
      }
    }

    let botCount = 0;
    for (let r = 0; r < lenSegs; r++) {
      for (let c = 0; c < widSegs; c++) {
        const a = bottomOffset + r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
        botCount += 6;
      }
    }

    const rimStart = indices.length;
    const addQuad = (t0: number, t1: number, b0: number, b1: number) => {
      indices.push(t0, b0, t1, t1, b0, b1);
    };
    for (let r = 0; r < lenSegs; r++) {
      addQuad(r * cols, (r + 1) * cols, bottomOffset + r * cols, bottomOffset + (r + 1) * cols);
      addQuad(
        (r + 1) * cols + widSegs,
        r * cols + widSegs,
        bottomOffset + (r + 1) * cols + widSegs,
        bottomOffset + r * cols + widSegs,
      );
    }
    for (let c = 0; c < widSegs; c++) {
      addQuad(c + 1, c, bottomOffset + c + 1, bottomOffset + c);
      const base = lenSegs * cols;
      addQuad(base + c, base + c + 1, bottomOffset + base + c, bottomOffset + base + c + 1);
    }
    const rimCount = indices.length - rimStart;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.addGroup(0, topCount, 0);
    geo.addGroup(topCount, botCount, 1);
    geo.addGroup(rimStart, rimCount, 2);
    geo.computeVertexNormals();
    return geo;
  }

  // Exact 2-bone analytical leg IK in bodyPivot space so shoes sit flush on deck/ground
  private solveLegIK(
    hipGrp: THREE.Group,
    kneeGrp: THREE.Group,
    ankleGrp: THREE.Group,
    hipX: number,
    hipY: number,
    hipZ: number,
    footX: number,
    footY: number,
    footZ: number,
    footPitch: number,
    footRoll: number,
  ): void {
    const ankleX = footX;
    const ankleY = footY + ANKLE_HEIGHT;
    const ankleZ = footZ;

    const dx = ankleX - hipX;
    const dy = ankleY - hipY;
    const dz = ankleZ - hipZ;

    const dist = THREE.MathUtils.clamp(
      Math.hypot(dx, dy, dz),
      0.16,
      THIGH_LEN + SHIN_LEN - 0.008,
    );

    const cosHipOff = THREE.MathUtils.clamp(
      (THIGH_LEN * THIGH_LEN + dist * dist - SHIN_LEN * SHIN_LEN) / (2 * THIGH_LEN * dist),
      -1,
      1,
    );
    const cosKneeInt = THREE.MathUtils.clamp(
      (THIGH_LEN * THIGH_LEN + SHIN_LEN * SHIN_LEN - dist * dist) / (2 * THIGH_LEN * SHIN_LEN),
      -1,
      1,
    );

    const hipOff = Math.acos(cosHipOff);
    const kneeBend = Math.PI - Math.acos(cosKneeInt); // >= 0: knee bends forward, shin bends back

    const basePitch = -Math.atan2(dz, Math.max(0.05, Math.hypot(dx, dy)));
    const thighPitch = basePitch - hipOff; // negative rx swings thigh forward (+Z)
    const hipRollZ = Math.atan2(dx, Math.max(0.05, -dy));

    hipGrp.rotation.set(thighPitch, 0, hipRollZ, 'ZXY');
    kneeGrp.rotation.set(kneeBend, 0, 0);
    ankleGrp.rotation.set(-(thighPitch + kneeBend) + footPitch, 0, -hipRollZ + footRoll);
  }

  public updatePose(input: SkaterAnimInput, dt: number): void {
    const damp = (cur: number, target: number, lambda = 14) =>
      THREE.MathUtils.damp(cur, target, lambda, dt);

    // Wheel spin
    for (let i = 0; i < this.wheels.length; i++) {
      this.wheels[i].rotation.x = input.wheelSpin;
    }

    // Contact shadow grounding
    this.shadowMesh.position.y = Math.max(0.015 - input.heightAboveGround, -6) + 0.015;
    const shadowFade = THREE.MathUtils.clamp(1 - input.heightAboveGround * 0.28, 0.12, 0.5);
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = input.bailed ? 0.2 : shadowFade;
    const shadowScale = THREE.MathUtils.clamp(1 + input.heightAboveGround * 0.12, 1, 1.5);
    this.shadowMesh.scale.setScalar(shadowScale);

    // Bail ragdoll pose
    if (input.bailed) {
      const t = Math.min(1, input.bailTimer * 3.5);
      this.boardPivot.position.set(
        damp(this.boardPivot.position.x, 0.68, 8),
        damp(this.boardPivot.position.y, 0.08, 8),
        damp(this.boardPivot.position.z, 0.42, 8),
      );
      this.boardPivot.rotation.set(0.1, 0.85, Math.PI * 0.94);
      this.bodyPivot.position.set(0, damp(this.bodyPivot.position.y, -0.66, 12), 0);
      this.bodyPivot.rotation.x = damp(this.bodyPivot.rotation.x, -Math.PI * 0.46 * t, 12);
      this.bodyPivot.rotation.z = damp(this.bodyPivot.rotation.z, 0.3, 12);
      this.leftShoulder.rotation.set(-0.9, 0, 0.7);
      this.rightShoulder.rotation.set(-0.5, 0, -0.9);
      this.leftHip.rotation.set(-0.3, 0, 0.2);
      this.rightHip.rotation.set(0.3, 0, -0.2);
      this.leftKnee.rotation.set(0.4, 0, 0);
      this.rightKnee.rotation.set(0.5, 0, 0);
      return;
    }

    // Smoothly return board & body pivots after bail
    this.boardPivot.position.set(
      damp(this.boardPivot.position.x, 0, 18),
      damp(this.boardPivot.position.y, 0, 18),
      damp(this.boardPivot.position.z, 0, 18),
    );
    this.bodyPivot.position.set(0, damp(this.bodyPivot.position.y, 0, 18), 0);
    this.bodyPivot.rotation.x = damp(this.bodyPivot.rotation.x, 0, 18);

    // Board lean/carve/manual/tricks (around board center)
    const carveRoll = input.grounded && !input.grinding ? -input.steerInput * 0.16 : 0;
    const manualTilt = input.manual ? -0.26 : 0;
    const effectivePitch = input.boardPitch + manualTilt;
    const effectiveRoll = input.boardRoll + carveRoll;
    this.boardPivot.rotation.set(effectivePitch, input.boardYaw, effectiveRoll, 'YXZ');
    this.frontTruck.rotation.z = carveRoll * 0.6;
    this.backTruck.rotation.z = carveRoll * 0.6;

    // Skater stance yaw (shortest-angle damped! Sideways Regular stance = -PI*0.44)
    const targetBodyYaw = -Math.PI * 0.44 + input.bodyYawOffset;
    this.bodyPivot.rotation.y = dampAngle(this.bodyPivot.rotation.y, targetBodyYaw, 15, dt);
    this.bodyPivot.rotation.z = damp(this.bodyPivot.rotation.z, 0, 18);

    // Determine hip height, torso posture, arm pose, and exact foot targets in board-space
    const spdNorm = Math.min(1, input.speedMs / Math.max(1, input.maxSpeedMs));
    let hipY = 0.84 - 0.04 * spdNorm;
    const carveLeanBoardX = input.grounded && !input.grinding ? input.steerInput * 0.065 : 0;
    let torsoPitch = 0.14 + 0.1 * spdNorm;
    let torsoRoll = 0;

    // Assign left/right feet cleanly whether in Regular or Switch stance
    const isSwitch = Math.cos(input.bodyYawOffset) < 0;
    const frontZ = isSwitch ? -0.22 : 0.195;
    const backZ = isSwitch ? 0.195 : -0.22;

    let lfBoardX = 0.01;
    let lfBoardY = 0.0985;
    let lfBoardZ = frontZ;

    let rfBoardX = -0.01;
    let rfBoardY = 0.0985;
    let rfBoardZ = backZ;

    let lShoulX = -0.1;
    let lShoulZ = 0.34;
    let lElbowX = -0.35;
    let rShoulX = -0.1;
    let rShoulZ = -0.34;
    let rElbowX = -0.35;

    let footRideOnTiltedDeck = input.grounded && !input.grinding;

    if (input.pushing && input.grounded) {
      // One-foot push animation: front foot planted on board, back foot pushes ground beside board
      const cycle = input.pushPhase;
      const pushSweep = Math.sin(cycle);
      const lift = Math.max(0, -Math.cos(cycle));
      hipY = 0.78;
      torsoPitch = 0.28;
      const sideX = isSwitch ? 0.25 : -0.25;
      if (!isSwitch) {
        lfBoardX = 0.0;
        lfBoardY = 0.0985;
        lfBoardZ = 0.19;
        rfBoardX = sideX;
        rfBoardY = 0.005 + lift * 0.13;
        rfBoardZ = -0.12 + pushSweep * 0.34;
      } else {
        rfBoardX = 0.0;
        rfBoardY = 0.0985;
        rfBoardZ = 0.19;
        lfBoardX = sideX;
        lfBoardY = 0.005 + lift * 0.13;
        lfBoardZ = -0.12 + pushSweep * 0.34;
      }

      lShoulX = -pushSweep * 0.45;
      rShoulX = pushSweep * 0.45;
      lShoulZ = 0.25;
      rShoulZ = -0.25;
      lElbowX = -0.45;
      rElbowX = -0.45;
    } else if (input.crouching) {
      const c = Math.max(0.4, input.crouchAmount);
      hipY = 0.84 - 0.17 * c;
      torsoPitch = 0.22 + 0.18 * c;
      lShoulZ = 0.55;
      rShoulZ = -0.55;
      lElbowX = -0.55;
      rElbowX = -0.55;
    } else if (input.grinding) {
      hipY = 0.76;
      torsoPitch = 0.22;
      lShoulZ = 0.92;
      rShoulZ = -0.92;
      lElbowX = -0.22;
      rElbowX = -0.22;
    } else if (input.manual) {
      hipY = 0.79;
      torsoPitch = 0.08;
      lfBoardZ = isSwitch ? -0.25 : 0.17;
      rfBoardZ = isSwitch ? 0.17 : -0.25;
      lShoulZ = 0.82;
      rShoulZ = -0.82;
    } else if (!input.grounded) {
      footRideOnTiltedDeck = false;
      const tuck = Math.sin(Math.min(1, input.trickTimer * 3.8) * Math.PI * 0.5);
      hipY = 0.87 + 0.04 * tuck;
      torsoPitch = 0.24;
      lfBoardY = 0.22 + 0.08 * tuck;
      rfBoardY = 0.21 + 0.08 * tuck;
      lShoulZ = 0.88;
      rShoulZ = -0.88;
      lElbowX = -0.52;
      rElbowX = -0.52;

      if (input.activeTrick === 'Kickflip' || input.activeTrick === 'Heelflip') {
        const flick = Math.sin(Math.min(1, input.trickTimer * 2.8) * Math.PI);
        lfBoardZ += flick * 0.14;
        lfBoardX += flick * 0.12;
        lfBoardY += flick * 0.08;
      } else if (input.activeTrick === 'Pop Shove-it') {
        const scoop = Math.sin(Math.min(1, input.trickTimer * 2.8) * Math.PI);
        rfBoardZ -= scoop * 0.12;
        rfBoardY += scoop * 0.08;
      }
    } else {
      lShoulZ = 0.28 + Math.abs(input.steerInput) * 0.36;
      rShoulZ = -0.28 - Math.abs(input.steerInput) * 0.36;
      lElbowX = -0.34;
      rElbowX = -0.34;
      torsoPitch += (isSwitch ? 1 : -1) * input.steerInput * 0.14;
      torsoRoll = -input.steerInput * 0.06;
    }

    const invBodyYaw = -this.bodyPivot.rotation.y;
    const cosInv = Math.cos(invBodyYaw);
    const sinInv = Math.sin(invBodyYaw);
    const targetHipX = carveLeanBoardX * cosInv;
    const targetHipZ = -carveLeanBoardX * sinInv;

    // Smoothly damp hips & upper body (feet stay locked by IK!)
    this.hips.position.x = damp(this.hips.position.x, targetHipX, 12);
    this.hips.position.y = damp(this.hips.position.y, hipY, 16);
    this.hips.position.z = damp(this.hips.position.z, targetHipZ, 12);
    this.torso.rotation.x = damp(this.torso.rotation.x, torsoPitch, 14);
    this.torso.rotation.z = damp(this.torso.rotation.z, torsoRoll, 12);

    // Head looks cleanly forward along board +Z regardless of regular/switch torso rotation
    const headDirTarget = Math.atan2(Math.sin(0 - this.bodyPivot.rotation.y), Math.cos(0 - this.bodyPivot.rotation.y));
    this.headGroup.rotation.y = dampAngle(this.headGroup.rotation.y, headDirTarget * 0.9, 15, dt);
    this.headGroup.rotation.x = damp(this.headGroup.rotation.x, -torsoPitch * 0.55, 14);

    // Arms
    this.leftShoulder.rotation.x = damp(this.leftShoulder.rotation.x, lShoulX, 14);
    this.leftShoulder.rotation.z = damp(this.leftShoulder.rotation.z, lShoulZ, 14);
    this.leftElbow.rotation.x = damp(this.leftElbow.rotation.x, lElbowX, 14);

    this.rightShoulder.rotation.x = damp(this.rightShoulder.rotation.x, rShoulX, 14);
    this.rightShoulder.rotation.z = damp(this.rightShoulder.rotation.z, rShoulZ, 14);
    this.rightElbow.rotation.x = damp(this.rightElbow.rotation.x, rElbowX, 14);

    // Transform board-space foot targets into bodyPivot space and solve 2-bone IK!
    if (footRideOnTiltedDeck) {
      this._boardEuler.set(effectivePitch, 0, effectiveRoll, 'YXZ');
      this._boardQuat.setFromEuler(this._boardEuler);
    } else {
      this._boardQuat.identity();
    }

    const currentHipX = this.hips.position.x;
    const currentHipY = this.hips.position.y - 0.03;
    const currentHipZ = this.hips.position.z;

    const nxBody = -effectiveRoll * cosInv + effectivePitch * sinInv;
    const nzBody = effectiveRoll * sinInv + effectivePitch * cosInv;
    const deckFootPitch = nzBody * 0.85;
    const deckFootRoll = -nxBody * 0.85;

    // Left Foot IK
    this._footBoard.set(lfBoardX, lfBoardY, lfBoardZ);
    const leftOnDeck = footRideOnTiltedDeck && !(input.pushing && isSwitch);
    if (leftOnDeck) this._footBoard.applyQuaternion(this._boardQuat);
    this._footBody.copy(this._footBoard).applyAxisAngle(THREE.Object3D.DEFAULT_UP, invBodyYaw);
    this.solveLegIK(
      this.leftHip,
      this.leftKnee,
      this.leftAnkle,
      currentHipX + 0.095,
      currentHipY,
      currentHipZ,
      this._footBody.x,
      this._footBody.y,
      this._footBody.z,
      leftOnDeck ? deckFootPitch : 0,
      leftOnDeck ? deckFootRoll : 0,
    );

    // Right Foot IK
    this._footBoard.set(rfBoardX, rfBoardY, rfBoardZ);
    const rightOnDeck = footRideOnTiltedDeck && !(input.pushing && !isSwitch);
    if (rightOnDeck) this._footBoard.applyQuaternion(this._boardQuat);
    this._footBody.copy(this._footBoard).applyAxisAngle(THREE.Object3D.DEFAULT_UP, invBodyYaw);
    this.solveLegIK(
      this.rightHip,
      this.rightKnee,
      this.rightAnkle,
      currentHipX - 0.095,
      currentHipY,
      currentHipZ,
      this._footBody.x,
      this._footBody.y,
      this._footBody.z,
      rightOnDeck ? deckFootPitch : 0,
      rightOnDeck ? deckFootRoll : 0,
    );
  }
}
