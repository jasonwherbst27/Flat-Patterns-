import * as THREE from "three";
import { BuiltFitting, CrochetCharacterId, MaterialPreset } from "../types/fitting";
import { createProceduralBumpTexture } from "./materials";
import type { FinishedProductResult } from "./finishedProductBuilder";

class PlushBag {
  geometries: THREE.BufferGeometry[] = [];
  materials: THREE.Material[] = [];
  textures: THREE.Texture[] = [];

  geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  mat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  tex<T extends THREE.Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }

  dispose() {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}

/**
 * Generates a neutral tactile single-crochet V-stitch albedo canvas that multiplies cleanly
 * with any yarn color so every doll piece shows unmistakable hand-crocheted stitch loops.
 */
function createNeutralYarnAlbedo(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#f2f0ec";
  ctx.fillRect(0, 0, size, size);

  const cellW = 14;
  const cellH = 12;
  for (let row = 0; row <= Math.ceil(size / cellH); row++) {
    const y = row * cellH;
    const xShift = (row % 2) * (cellW * 0.5);
    ctx.strokeStyle = "rgba(25, 30, 38, 0.13)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    for (let col = -1; col <= Math.ceil(size / cellW) + 1; col++) {
      const cx = col * cellW + xShift;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.62)";
      ctx.lineWidth = 3.0;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx - cellW * 0.31, y + 2);
      ctx.lineTo(cx, y + cellH - 2);
      ctx.lineTo(cx + cellW * 0.31, y + 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(40, 46, 56, 0.16)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - cellW * 0.35, y + 2.8);
      ctx.lineTo(cx, y + cellH - 1.2);
      ctx.lineTo(cx + cellW * 0.35, y + 2.8);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

interface SharedMaterials {
  yarn: (hex: string, opts?: Partial<THREE.MeshPhysicalMaterialParameters>) => THREE.MeshPhysicalMaterial;
  glossyEye: THREE.MeshPhysicalMaterial;
  whiteSclera: THREE.MeshPhysicalMaterial;
  catchlight: THREE.MeshBasicMaterial;
  flossBlack: THREE.MeshStandardMaterial;
  flossBrown: THREE.MeshStandardMaterial;
  goldMetal: THREE.MeshStandardMaterial;
  silverMetal: THREE.MeshStandardMaterial;
  lensGlass: THREE.MeshPhysicalMaterial;
  blushPink: THREE.MeshPhysicalMaterial;
}

function createSharedMaterials(
  bag: PlushBag,
  preset: MaterialPreset,
  maxAniso: number
): SharedMaterials {
  const isMetalPreset = preset === "galvanized" || preset === "copper" || preset === "stainless";
  const bumpTex = bag.tex(
    createProceduralBumpTexture(isMetalPreset ? preset : "yarn", maxAniso)
  );
  const yarnMap = bag.tex(createNeutralYarnAlbedo(maxAniso));
  const yarnCache = new Map<string, THREE.MeshPhysicalMaterial>();

  const yarn = (hex: string, opts?: Partial<THREE.MeshPhysicalMaterialParameters>) => {
    const key = hex + JSON.stringify(opts ?? {});
    const cached = yarnCache.get(key);
    if (cached) return cached;
    const mat = bag.mat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(hex),
        map: isMetalPreset ? undefined : yarnMap,
        bumpMap: bumpTex,
        bumpScale: isMetalPreset ? 0.015 : 0.068,
        roughness: isMetalPreset ? 0.32 : 0.92,
        metalness: isMetalPreset ? 0.72 : 0.0,
        sheen: isMetalPreset ? 0.0 : 0.82,
        sheenRoughness: 0.78,
        sheenColor: new THREE.Color(0xfffcf7),
        ...opts,
      })
    );
    yarnCache.set(key, mat);
    return mat;
  };

  return {
    yarn,
    glossyEye: bag.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0x0b0e14,
        roughness: 0.06,
        metalness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
      })
    ),
    whiteSclera: bag.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0xfbfaf7,
        roughness: 0.32,
        metalness: 0.0,
        clearcoat: 0.35,
        clearcoatRoughness: 0.25,
      })
    ),
    catchlight: bag.mat(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    flossBlack: bag.mat(new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.85 })),
    flossBrown: bag.mat(new THREE.MeshStandardMaterial({ color: 0x4a3122, roughness: 0.85 })),
    goldMetal: bag.mat(
      new THREE.MeshStandardMaterial({ color: 0xdca73c, roughness: 0.28, metalness: 0.84 })
    ),
    silverMetal: bag.mat(
      new THREE.MeshStandardMaterial({ color: 0xbcc7d4, roughness: 0.26, metalness: 0.82 })
    ),
    lensGlass: bag.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0xd9eef7,
        roughness: 0.08,
        metalness: 0.0,
        transparent: true,
        opacity: 0.42,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      })
    ),
    blushPink: bag.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0xe89ca2,
        roughness: 0.94,
        sheen: 0.7,
        transparent: true,
        opacity: 0.58,
      })
    ),
  };
}

/**
 * Helper: smooth plush lathe profile from array of [radius, y] pairs (normalized units).
 */
function addLathe(
  parent: THREE.Object3D,
  bag: PlushBag,
  profile: Array<[number, number]>,
  mat: THREE.Material,
  castShadow: boolean,
  segs = 32
): THREE.Mesh {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  const geo = bag.geo(new THREE.LatheGeometry(pts, segs));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = castShadow;
  parent.add(mesh);
  return mesh;
}

/**
 * Helper: smooth sculpted curved tube along control points with optional rounded end caps.
 */
function addCurvedTube(
  parent: THREE.Object3D,
  bag: PlushBag,
  points: Array<[number, number, number]>,
  radius: number,
  mat: THREE.Material,
  castShadow: boolean,
  capEnds = true,
  tubularSegs = 20
): THREE.Group {
  const g = new THREE.Group();
  const vecs = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const tubeGeo = bag.geo(new THREE.TubeGeometry(curve, tubularSegs, radius, 12, false));
  const tube = new THREE.Mesh(tubeGeo, mat);
  tube.castShadow = castShadow;
  tube.receiveShadow = castShadow;
  g.add(tube);

  if (capEnds) {
    const capGeo = bag.geo(new THREE.SphereGeometry(radius, 12, 10));
    const c0 = new THREE.Mesh(capGeo, mat);
    c0.position.copy(vecs[0]);
    c0.castShadow = castShadow;
    g.add(c0);
    const c1 = new THREE.Mesh(capGeo, mat);
    c1.position.copy(vecs[vecs.length - 1]);
    c1.castShadow = castShadow;
    g.add(c1);
  }

  parent.add(g);
  return g;
}

/**
 * Helper: tapered organic horn / hair spike / tentacle along a 3D curve.
 */
function addTaperedCurve(
  parent: THREE.Object3D,
  bag: PlushBag,
  points: Array<[number, number, number]>,
  rStart: number,
  rEnd: number,
  mat: THREE.Material,
  castShadow: boolean,
  steps = 18,
  radial = 12
): THREE.Mesh {
  const vecs = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const frames = curve.computeFrenetFrames(steps, false);
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = Math.max(0.008, THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85)));
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(
        p.x + (N.x * ca + B.x * sa) * r,
        p.y + (N.y * ca + B.y * sa) * r,
        p.z + (N.z * ca + B.z * sa) * r
      );
      uvs.push(j / radial, t * 2);
    }
  }

  const cols = radial + 1;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = bag.geo(new THREE.BufferGeometry());
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = castShadow;
  parent.add(mesh);
  return mesh;
}

/**
 * Helper: expressive plush safety eye with white sclera backing, glossy obsidian pupil dome & catchlights!
 */
function addSafetyEye(
  parent: THREE.Object3D,
  bag: PlushBag,
  sm: SharedMaterials,
  pos: [number, number, number],
  radius: number,
  options?: {
    withSclera?: boolean;
    irisColor?: string;
    eyelidColor?: string;
    eyelashes?: boolean;
    squarePupil?: boolean;
    scleraColor?: string;
  }
) {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);

  if (options?.withSclera !== false) {
    const scleraMat = options?.scleraColor
      ? bag.mat(
          new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(options.scleraColor),
            roughness: 0.34,
            clearcoat: 0.3,
          })
        )
      : sm.whiteSclera;
    const sclera = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(radius, 20, 16)), scleraMat);
    sclera.scale.set(1, 1.04, 0.56);
    g.add(sclera);
  }

  if (options?.irisColor) {
    const irisMat = bag.mat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(options.irisColor),
        roughness: 0.16,
        clearcoat: 0.85,
      })
    );
    const iris = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(radius * 0.68, 18, 14)), irisMat);
    iris.scale.set(1, 1, 0.45);
    iris.position.z = radius * 0.34;
    g.add(iris);
  }

  if (options?.squarePupil) {
    const pGeo = bag.geo(new THREE.BoxGeometry(radius * 0.54, radius * 0.54, radius * 0.25));
    const pupil = new THREE.Mesh(pGeo, sm.glossyEye);
    pupil.position.z = radius * 0.52;
    g.add(pupil);
  } else {
    const pupilR = options?.withSclera === false ? radius : radius * 0.52;
    const pupil = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(pupilR, 18, 14)), sm.glossyEye);
    pupil.scale.set(1, 1, 0.65);
    pupil.position.z = options?.withSclera === false ? 0 : radius * 0.42;
    g.add(pupil);

    // Primary & secondary bright specular catchlight beads
    const hl1 = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(pupilR * 0.24, 8, 8)), sm.catchlight);
    hl1.position.set(pupilR * 0.26, pupilR * 0.28, pupil.position.z + pupilR * 0.55);
    g.add(hl1);

    const hl2 = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(pupilR * 0.12, 8, 8)), sm.catchlight);
    hl2.position.set(-pupilR * 0.22, -pupilR * 0.18, pupil.position.z + pupilR * 0.58);
    g.add(hl2);
  }

  if (options?.eyelashes) {
    for (const s of [-1, 0, 1]) {
      const ang = s * 0.42;
      const lash = new THREE.Mesh(
        bag.geo(new THREE.CapsuleGeometry(radius * 0.055, radius * 0.28, 4, 6)),
        sm.flossBlack
      );
      lash.position.set(Math.sin(ang) * radius * 0.92, Math.cos(ang) * radius * 0.96, radius * 0.24);
      lash.rotation.z = -ang;
      g.add(lash);
    }
  }

  parent.add(g);
}

/**
 * Shared friendly amigurumi humanoid base helper (used & customized for Fry, Leela, Farnsworth, Amy, Hermes, Zapp, Zoidberg).
 */
function buildHumanoidBase(
  root: THREE.Group,
  bag: PlushBag,
  sm: SharedMaterials,
  castShadow: boolean,
  cfg: {
    skinHex: string;
    shirtHex: string;
    pantsHex: string;
    shoeHex: string;
    shoeSoleHex?: string;
    coatHex?: string;
    beltHex?: string;
    headY: number;
    headR: number;
    headOvalY?: number;
    torsoBotY: number;
    torsoTopY: number;
    torsoW: number;
    bootHeight?: number;
    sleeveHex?: string;
    gloveHex?: string;
    hunchZ?: number;
    smileWidth?: number;
    blush?: boolean;
    eyeSpacing?: number;
    eyeR?: number;
    skipDefaultEyes?: boolean;
    skipArms?: boolean;
  }
) {
  const skinMat = sm.yarn(cfg.skinHex);
  const shirtMat = sm.yarn(cfg.shirtHex);
  const pantsMat = sm.yarn(cfg.pantsHex);
  const shoeMat = sm.yarn(cfg.shoeHex);
  const soleMat = sm.yarn(cfg.shoeSoleHex ?? "#f4f1ea");
  const sleeveMat = sm.yarn(cfg.sleeveHex ?? cfg.shirtHex);
  const handMat = sm.yarn(cfg.gloveHex ?? cfg.skinHex);

  const legX = cfg.torsoW * 0.48;
  const legTopY = cfg.torsoBotY + 0.35;
  const bootH = cfg.bootHeight ?? 0.95;

  // 1. Boots / Sneakers + Plush Legs
  for (const s of [-1, 1]) {
    const legGroup = new THREE.Group();
    legGroup.position.set(s * legX, 0, 0);

    // Shoe sole & plump rounded toe box
    const sole = new THREE.Mesh(bag.geo(new THREE.CapsuleGeometry(0.46, 0.56, 10, 16)), soleMat);
    sole.rotation.x = Math.PI * 0.5;
    sole.scale.set(1.0, 1.0, 0.46);
    sole.position.set(0, 0.22, 0.24);
    sole.castShadow = castShadow;
    legGroup.add(sole);

    const shoeUpper = new THREE.Mesh(bag.geo(new THREE.CapsuleGeometry(0.44, 0.52, 12, 18)), shoeMat);
    shoeUpper.rotation.x = Math.PI * 0.5;
    shoeUpper.scale.set(0.98, 1.0, 0.72);
    shoeUpper.position.set(0, 0.44, 0.22);
    shoeUpper.castShadow = castShadow;
    legGroup.add(shoeUpper);

    // Ankle cuff / tall boot shaft
    addLathe(
      legGroup,
      bag,
      [
        [0.41, 0.35],
        [0.42, bootH * 0.65],
        [0.44, bootH],
      ],
      shoeMat,
      castShadow,
      24
    );

    // Pants leg rising into torso
    if (legTopY > bootH) {
      addLathe(
        legGroup,
        bag,
        [
          [0.40, bootH - 0.05],
          [0.43, (bootH + legTopY) * 0.5],
          [0.47, legTopY + 0.1],
        ],
        pantsMat,
        castShadow,
        24
      );
    }
    root.add(legGroup);
  }

  // 2. Plump Amigurumi Pelvis & Torso
  const torsoH = cfg.torsoTopY - cfg.torsoBotY;
  addLathe(
    root,
    bag,
    [
      [0.01, cfg.torsoBotY - 0.05],
      [cfg.torsoW * 0.88, cfg.torsoBotY + 0.15],
      [cfg.torsoW * 1.04, cfg.torsoBotY + torsoH * 0.28],
      [cfg.torsoW * 0.96, cfg.torsoBotY + torsoH * 0.68],
      [cfg.torsoW * 0.78, cfg.torsoTopY - 0.15],
      [cfg.torsoW * 0.45, cfg.torsoTopY + 0.05],
    ],
    shirtMat,
    castShadow,
    36
  );

  // Pelvis shorts/pants seat band
  addLathe(
    root,
    bag,
    [
      [0.01, cfg.torsoBotY - 0.06],
      [cfg.torsoW * 0.90, cfg.torsoBotY + 0.16],
      [cfg.torsoW * 1.05, cfg.torsoBotY + torsoH * 0.26],
      [cfg.torsoW * 0.98, cfg.torsoBotY + torsoH * 0.32],
    ],
    pantsMat,
    castShadow,
    32
  );

  // Optional Belt + Gold Buckle
  if (cfg.beltHex) {
    const beltY = cfg.torsoBotY + torsoH * 0.32;
    const beltMat = sm.yarn(cfg.beltHex);
    const belt = new THREE.Mesh(
      bag.geo(new THREE.TorusGeometry(cfg.torsoW * 1.02, 0.13, 12, 32)),
      beltMat
    );
    belt.rotation.x = Math.PI * 0.5;
    belt.position.y = beltY;
    belt.castShadow = castShadow;
    root.add(belt);

    const buckle = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.42, 0.32, 0.14)), sm.goldMetal);
    buckle.position.set(0, beltY, cfg.torsoW * 1.06);
    root.add(buckle);
  }

  // Optional Open Coat / Jacket Shell wrapping sides & back
  if (cfg.coatHex) {
    const coatMat = sm.yarn(cfg.coatHex);
    const coatBot = cfg.torsoBotY - 0.28;
    const coatTop = cfg.torsoTopY - 0.06;
    const coatGeo = bag.geo(
      new THREE.CylinderGeometry(
        cfg.torsoW * 0.86,
        cfg.torsoW * 1.15,
        coatTop - coatBot,
        34,
        4,
        true,
        Math.PI * 0.22,
        Math.PI * 1.56
      )
    );
    const coatMesh = new THREE.Mesh(coatGeo, coatMat);
    coatMesh.position.y = (coatBot + coatTop) * 0.5;
    coatMesh.castShadow = castShadow;
    coatMesh.receiveShadow = castShadow;
    root.add(coatMesh);

    // Coat lapels framing front opening
    for (const s of [-1, 1]) {
      addCurvedTube(
        root,
        bag,
        [
          [s * cfg.torsoW * 0.44, coatTop - 0.06, cfg.torsoW * 0.55],
          [s * cfg.torsoW * 0.62, coatTop - (coatTop - coatBot) * 0.32, cfg.torsoW * 0.86],
          [s * cfg.torsoW * 0.68, coatBot + 0.12, cfg.torsoW * 0.94],
        ],
        0.13,
        coatMat,
        castShadow,
        true,
        14
      );
    }
  }

  // 3. Soft Neck
  const hunchZ = cfg.hunchZ ?? 0;
  const neck = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.42, 0.5, 0.55, 20)), skinMat);
  neck.position.set(0, cfg.torsoTopY + 0.12, hunchZ * 0.45);
  root.add(neck);

  // 4. Sculpted Plush Arms + Rounded Hands with Thumb Nub
  if (!cfg.skipArms) {
    const shY = cfg.torsoTopY - 0.25;
    for (const s of [-1, 1]) {
      const shoulder: [number, number, number] = [s * (cfg.torsoW * 0.88), shY, 0.04];
      const elbow: [number, number, number] = [s * (cfg.torsoW * 1.24), shY - 0.85, 0.16];
      const wrist: [number, number, number] = [s * (cfg.torsoW * 1.18), shY - 1.65, 0.36];
      addCurvedTube(root, bag, [shoulder, elbow, wrist], 0.31, sleeveMat, castShadow, true, 16);

      const hand = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.35, 16, 14)), handMat);
      hand.position.set(wrist[0], wrist[1] - 0.15, wrist[2] + 0.08);
      hand.scale.set(0.95, 1.05, 1.05);
      hand.castShadow = castShadow;
      root.add(hand);

      const thumb = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.15, 10, 8)), handMat);
      thumb.position.set(wrist[0] - s * 0.22, wrist[1] - 0.06, wrist[2] + 0.28);
      root.add(thumb);
    }
  }

  // 5. Large Expressive Amigurumi Head + Cute Ears + Nose + Smile + Optional Eyes
  const headGroup = new THREE.Group();
  headGroup.position.set(0, cfg.headY, hunchZ);
  root.add(headGroup);

  const headOvalY = cfg.headOvalY ?? 1.04;
  const headMesh = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(cfg.headR, 36, 28)), skinMat);
  headMesh.scale.set(1.0, headOvalY, 0.96);
  headMesh.castShadow = castShadow;
  headMesh.receiveShadow = castShadow;
  headGroup.add(headMesh);

  // Cute plush side ears
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(cfg.headR * 0.21, 14, 12)), skinMat);
    ear.position.set(s * cfg.headR * 0.96, -cfg.headR * 0.05, -cfg.headR * 0.06);
    ear.scale.set(0.55, 1.0, 0.85);
    ear.castShadow = castShadow;
    headGroup.add(ear);
  }

  // Sculpted cute plush nose
  const nose = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(cfg.headR * 0.16, 14, 12)), skinMat);
  nose.position.set(0, -cfg.headR * 0.06, cfg.headR * 0.97);
  nose.scale.set(0.9, 0.78, 1.15);
  headGroup.add(nose);

  // Embroidered curved smile
  const sw = cfg.smileWidth ?? cfg.headR * 0.38;
  addCurvedTube(
    headGroup,
    bag,
    [
      [-sw, -cfg.headR * 0.34, cfg.headR * 0.85],
      [0, -cfg.headR * 0.44, cfg.headR * 0.93],
      [sw, -cfg.headR * 0.34, cfg.headR * 0.85],
    ],
    0.045,
    sm.flossBlack,
    false,
    true,
    12
  );

  // Optional soft pink blush cheeks
  if (cfg.blush !== false) {
    for (const s of [-1, 1]) {
      const cheek = new THREE.Mesh(
        bag.geo(new THREE.SphereGeometry(cfg.headR * 0.16, 12, 10)),
        sm.blushPink
      );
      cheek.position.set(s * cfg.headR * 0.56, -cfg.headR * 0.2, cfg.headR * 0.80);
      cheek.scale.set(1.15, 0.65, 0.35);
      headGroup.add(cheek);
    }
  }

  if (!cfg.skipDefaultEyes) {
    const ex = cfg.eyeSpacing ?? cfg.headR * 0.36;
    const er = cfg.eyeR ?? cfg.headR * 0.24;
    for (const s of [-1, 1]) {
      addSafetyEye(headGroup, bag, sm, [s * ex, cfg.headR * 0.14, cfg.headR * 0.84], er, {
        withSclera: true,
      });
    }
  }

  return { headGroup };
}

// ============================================================================
// INDIVIDUAL FUTURAMA HERO SCULPTS (ALL 9 MAIN CAST MEMBERS)
// ============================================================================

function buildBender(
  root: THREE.Group,
  bag: PlushBag,
  sm: SharedMaterials,
  castShadow: boolean,
  includeAcc: boolean
) {
  const metalBlue = sm.yarn("#8b9eb0");
  const darkSlate = sm.yarn("#586878");
  const ivory = sm.yarn("#f4eed6");

  // 1. Flared Suction-Cup Feet + Accordion-Ribbed Legs
  for (const s of [-1, 1]) {
    const fx = s * 0.68;
    addLathe(
      root,
      bag,
      [
        [0.01, 0],
        [0.64, 0.04],
        [0.62, 0.24],
        [0.38, 0.62],
        [0.34, 0.78],
      ],
      metalBlue,
      castShadow,
      28
    ).position.set(fx, 0, 0.06);

    // Stacked accordion leg rings
    for (let i = 0; i < 6; i++) {
      const y = 0.86 + i * 0.28;
      const ring = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.28, 0.14, 10, 22)), metalBlue);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(fx, y, 0);
      ring.castShadow = castShadow;
      root.add(ring);
    }
  }

  // 2. Iconic Cylindrical Bending-Unit Torso tapering smoothly up into Dome Head
  addLathe(
    root,
    bag,
    [
      [0.01, 2.35],
      [1.12, 2.48],
      [1.32, 3.0],
      [1.46, 4.3],
      [1.50, 5.25],
      [1.24, 5.55],
      [1.18, 6.2],
      [1.14, 7.65],
      [0.98, 8.22],
      [0.62, 8.62],
      [0.01, 8.76],
    ],
    metalBlue,
    castShadow,
    40
  );

  // Shoulder collar ridge ring
  const collar = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(1.36, 0.14, 12, 36)), darkSlate);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.y = 5.42;
  root.add(collar);

  // 3. Inset Chest Compartment Door + Brass Knob
  const doorFrame = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(1.58, 1.72, 0.28)), darkSlate);
  doorFrame.position.set(0, 3.92, 1.32);
  doorFrame.castShadow = castShadow;
  root.add(doorFrame);

  const doorPanel = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(1.38, 1.52, 0.28)), metalBlue);
  doorPanel.position.set(0, 3.92, 1.38);
  root.add(doorPanel);

  const knob = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.14, 14, 12)), sm.silverMetal);
  knob.position.set(0.45, 3.92, 1.58);
  root.add(knob);

  // 4. Recessed Visor Cavity + Iconic Square-Pupil Yellow/Ivory Eyes!
  const visorOuter = new THREE.Mesh(
    bag.geo(new THREE.CapsuleGeometry(0.46, 1.18, 10, 18)),
    darkSlate
  );
  visorOuter.rotation.z = Math.PI * 0.5;
  visorOuter.scale.set(1.0, 1.0, 0.65);
  visorOuter.position.set(0, 7.26, 0.98);
  visorOuter.castShadow = castShadow;
  root.add(visorOuter);

  const visorCavity = new THREE.Mesh(
    bag.geo(new THREE.CapsuleGeometry(0.36, 1.04, 10, 16)),
    sm.flossBlack
  );
  visorCavity.rotation.z = Math.PI * 0.5;
  visorCavity.scale.set(1.0, 1.0, 0.48);
  visorCavity.position.set(0, 7.26, 1.16);
  root.add(visorCavity);

  for (const s of [-1, 1]) {
    addSafetyEye(root, bag, sm, [s * 0.42, 7.26, 1.24], 0.34, {
      withSclera: true,
      scleraColor: "#f7f0cf",
      squarePupil: true,
    });
  }

  // 5. Iconic Curved Ivory Teeth-Grid Mouth Plate with Black Grill Lines
  const mouthPlate = new THREE.Mesh(bag.geo(new THREE.CapsuleGeometry(0.36, 0.88, 10, 16)), ivory);
  mouthPlate.rotation.z = Math.PI * 0.5;
  mouthPlate.scale.set(1.0, 1.0, 0.48);
  mouthPlate.position.set(0, 6.26, 1.06);
  mouthPlate.castShadow = castShadow;
  root.add(mouthPlate);

  // Horizontal & vertical teeth grill lines
  const hGrill = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(1.42, 0.055, 0.14)), sm.flossBlack);
  hGrill.position.set(0, 6.26, 1.22);
  root.add(hGrill);
  for (let gx = -0.45; gx <= 0.46; gx += 0.225) {
    const vGrill = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.055, 0.64, 0.14)), sm.flossBlack);
    vGrill.position.set(gx, 6.26, 1.22);
    root.add(vGrill);
  }

  // 6. Antenna Spire + Silver Ball Tip
  addLathe(
    root,
    bag,
    [
      [0.36, 8.68],
      [0.24, 8.85],
      [0.11, 9.65],
      [0.09, 9.95],
    ],
    darkSlate,
    castShadow,
    20
  );
  const antBall = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.24, 18, 14)), sm.silverMetal);
  antBall.position.set(0, 10.08, 0);
  antBall.castShadow = castShadow;
  root.add(antBall);

  // 7. Accordion Arms + 3-Fingered Bending Hands (+ Optional Cigar!)
  for (const s of [-1, 1]) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 1.44, 5.0, 0.02),
      new THREE.Vector3(s * 1.98, 4.3, 0.22),
      new THREE.Vector3(s * 1.92, 3.45, 0.56),
    ]);
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const p = armCurve.getPointAt(t);
      const tan = armCurve.getTangentAt(t);
      const ring = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.22, 0.11, 8, 18)), metalBlue);
      ring.position.copy(p);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
      ring.castShadow = castShadow;
      root.add(ring);
    }
    const wristPos = armCurve.getPointAt(1);
    const palm = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.32, 0.28, 0.34, 16)), darkSlate);
    palm.position.copy(wristPos).add(new THREE.Vector3(0, -0.18, 0.08));
    palm.castShadow = castShadow;
    root.add(palm);

    // 3 chunky metallic fingers
    for (let f = 0; f < 3; f++) {
      const ang = (f / 3) * Math.PI * 2;
      const finger = new THREE.Mesh(bag.geo(new THREE.CapsuleGeometry(0.09, 0.26, 6, 8)), metalBlue);
      finger.position.set(
        palm.position.x + Math.cos(ang) * 0.22,
        palm.position.y - 0.26,
        palm.position.z + Math.sin(ang) * 0.22
      );
      root.add(finger);
    }
  }

  // Optional iconic plush cigar tucked cleanly in Bender's grin
  if (includeAcc) {
    const cigar = new THREE.Mesh(
      bag.geo(new THREE.CylinderGeometry(0.11, 0.12, 0.95, 14)),
      sm.yarn("#6e4427")
    );
    cigar.rotation.x = Math.PI * 0.44;
    cigar.rotation.z = -0.28;
    cigar.position.set(0.56, 6.18, 1.56);
    cigar.castShadow = castShadow;
    root.add(cigar);

    const ember = new THREE.Mesh(
      bag.geo(new THREE.SphereGeometry(0.115, 10, 10)),
      sm.yarn("#e85d2a")
    );
    ember.position.set(0.68, 6.10, 2.02);
    root.add(ember);
  }
}

function buildFry(root: THREE.Group, bag: PlushBag, sm: SharedMaterials, castShadow: boolean) {
  const { headGroup } = buildHumanoidBase(root, bag, sm, castShadow, {
    skinHex: "#f3c7a0",
    shirtHex: "#f8fafc",
    coatHex: "#c62828",
    sleeveHex: "#c62828",
    pantsHex: "#2c5a84",
    shoeHex: "#1f2937",
    shoeSoleHex: "#f8fafc",
    headY: 6.45,
    headR: 1.52,
    torsoBotY: 2.35,
    torsoTopY: 4.82,
    torsoW: 1.18,
    bootHeight: 0.78,
  });

  const hairMat = sm.yarn("#dc5b24");
  const jacketMat = sm.yarn("#c62828");

  // Popped red jacket collar
  const collar = new THREE.Mesh(
    bag.geo(new THREE.TorusGeometry(0.74, 0.18, 10, 26, Math.PI * 1.55)),
    jacketMat
  );
  collar.rotation.x = Math.PI * 0.5;
  collar.rotation.z = Math.PI * 0.72;
  collar.position.set(0, 4.78, -0.04);
  root.add(collar);

  // Bright orange hair cap covering back & crown
  const hairCap = new THREE.Mesh(
    bag.geo(new THREE.SphereGeometry(1.59, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    hairMat
  );
  hairCap.rotation.x = -0.34;
  hairCap.position.set(0, 0.08, -0.06);
  hairCap.castShadow = castShadow;
  headGroup.add(hairCap);

  // Signature twin front spiky orange hair horns + layered crown spikes!
  addTaperedCurve(
    headGroup,
    bag,
    [
      [-0.36, 1.18, 0.78],
      [-0.32, 1.72, 1.48],
      [-0.26, 2.04, 1.84],
    ],
    0.56,
    0.05,
    hairMat,
    castShadow
  );
  addTaperedCurve(
    headGroup,
    bag,
    [
      [0.34, 1.12, 0.74],
      [0.44, 1.56, 1.38],
      [0.48, 1.82, 1.66],
    ],
    0.50,
    0.05,
    hairMat,
    castShadow
  );
  // Secondary side & top tufts
  for (const s of [-1, 1]) {
    addTaperedCurve(
      headGroup,
      bag,
      [
        [s * 0.92, 0.92, 0.25],
        [s * 1.36, 1.36, 0.32],
        [s * 1.62, 1.52, 0.24],
      ],
      0.42,
      0.06,
      hairMat,
      castShadow
    );
  }
  addTaperedCurve(
    headGroup,
    bag,
    [
      [0, 1.35, -0.2],
      [0, 1.92, -0.45],
      [0, 2.18, -0.78],
    ],
    0.48,
    0.06,
    hairMat,
    castShadow
  );

  // Expressive arched orange eyebrows
  for (const s of [-1, 1]) {
    addCurvedTube(
      headGroup,
      bag,
      [
        [s * 0.24, 0.64, 1.36],
        [s * 0.56, 0.74, 1.32],
        [s * 0.84, 0.62, 1.18],
      ],
      0.065,
      hairMat,
      false,
      true,
      10
    );
  }
}

function buildLeela(
  root: THREE.Group,
  bag: PlushBag,
  sm: SharedMaterials,
  castShadow: boolean,
  includeAcc: boolean
) {
  const { headGroup } = buildHumanoidBase(root, bag, sm, castShadow, {
    skinHex: "#f4cbb0",
    shirtHex: "#f8fafc",
    sleeveHex: "#f4cbb0",
    pantsHex: "#2f3947",
    shoeHex: "#1e242c",
    shoeSoleHex: "#334155",
    beltHex: "#1e242c",
    headY: 6.55,
    headR: 1.5,
    torsoBotY: 2.42,
    torsoTopY: 4.88,
    torsoW: 1.06,
    bootHeight: 1.48,
    skipDefaultEyes: true,
  });

  const purpleHair = sm.yarn("#7d4ba6");
  const purpleDark = sm.yarn("#5c3380");

  // Iconic Centered Oversized Cyclops Eye with Purple Iris Ring & Curved Black Eyelashes!
  addSafetyEye(headGroup, bag, sm, [0, 0.22, 1.32], 0.68, {
    withSclera: true,
    irisColor: "#5b2f82",
    eyelashes: true,
  });

  // Expressive single arched purple brow above cyclops eye
  addCurvedTube(
    headGroup,
    bag,
    [
      [-0.58, 0.92, 1.24],
      [0, 1.06, 1.36],
      [0.58, 0.92, 1.24],
    ],
    0.075,
    purpleDark,
    false,
    true,
    12
  );

  // Sleek Purple Hair Cap + Swept Front Bangs + Signature Cascading High Ponytail!
  const hairCap = new THREE.Mesh(
    bag.geo(new THREE.SphereGeometry(1.57, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.62)),
    purpleHair
  );
  hairCap.rotation.x = -0.3;
  hairCap.position.set(0, 0.08, -0.08);
  hairCap.castShadow = castShadow;
  headGroup.add(hairCap);

  // Sweeping bangs framing forehead
  addTaperedCurve(
    headGroup,
    bag,
    [
      [-0.65, 1.32, 0.56],
      [-0.12, 1.24, 1.24],
      [0.64, 1.06, 1.18],
      [1.18, 0.72, 0.85],
    ],
    0.46,
    0.16,
    purpleHair,
    castShadow
  );

  // Hair band tie + lush cascading ponytail sweeping gracefully down back!
  const hairTie = new THREE.Mesh(
    bag.geo(new THREE.TorusGeometry(0.42, 0.12, 10, 20)),
    purpleDark
  );
  hairTie.position.set(0, 1.08, -1.42);
  hairTie.rotation.x = Math.PI * 0.35;
  headGroup.add(hairTie);

  addTaperedCurve(
    headGroup,
    bag,
    [
      [0, 1.12, -1.42],
      [0, 1.32, -2.28],
      [0.08, 0.25, -2.55],
      [0.12, -1.25, -2.28],
      [0.16, -2.45, -1.95],
    ],
    0.66,
    0.18,
    purpleHair,
    castShadow,
    24,
    16
  );

  // Iconic Lime-Green Wristlojackimator on left forearm!
  if (includeAcc) {
    const wristBand = new THREE.Mesh(
      bag.geo(new THREE.CylinderGeometry(0.42, 0.40, 0.62, 18)),
      sm.yarn("#6ca828")
    );
    wristBand.position.set(-1.26, 3.22, 0.32);
    wristBand.rotation.z = -0.14;
    wristBand.castShadow = castShadow;
    root.add(wristBand);

    const screen = new THREE.Mesh(
      bag.geo(new THREE.BoxGeometry(0.24, 0.36, 0.28)),
      sm.yarn("#d9f99d")
    );
    screen.position.set(-1.58, 3.22, 0.36);
    root.add(screen);
  }
}

function buildZoidberg(
  root: THREE.Group,
  bag: PlushBag,
  sm: SharedMaterials,
  castShadow: boolean
) {
  const coral = sm.yarn("#d9534f");
  const coralDark = sm.yarn("#b33b37");

  const { headGroup } = buildHumanoidBase(root, bag, sm, castShadow, {
    skinHex: "#d9534f",
    shirtHex: "#2d7d8a",
    coatHex: "#f8fafc",
    sleeveHex: "#f8fafc",
    pantsHex: "#2d7d8a",
    shoeHex: "#64748b",
    shoeSoleHex: "#d9534f",
    headY: 6.45,
    headR: 1.48,
    headOvalY: 1.16,
    torsoBotY: 2.32,
    torsoTopY: 4.82,
    torsoW: 1.32,
    bootHeight: 0.65,
    blush: false,
    skipDefaultEyes: true,
    skipArms: true,
  });

  // Bulbous yellow-tinted expressive crab eyes with glossy black pupils!
  for (const s of [-1, 1]) {
    addSafetyEye(headGroup, bag, sm, [s * 0.56, 0.42, 1.18], 0.42, {
      withSclera: true,
      scleraColor: "#f7efc9",
    });
    // Heavy furrowed Decapodian brow ridge
    addCurvedTube(
      headGroup,
      bag,
      [
        [s * 0.2, 0.92, 1.18],
        [s * 0.62, 0.98, 1.14],
        [s * 0.98, 0.82, 0.92],
      ],
      0.13,
      coralDark,
      castShadow,
      true,
      10
    );
  }

  // 4 Plump Individually Curled Facial Tentacles!
  const tentacleOffsets = [-0.54, -0.19, 0.19, 0.54];
  for (let i = 0; i < 4; i++) {
    const ox = tentacleOffsets[i];
    const flare = ox * 1.55;
    addTaperedCurve(
      headGroup,
      bag,
      [
        [ox, -0.22, 1.24],
        [ox * 1.12, -0.82, 1.52],
        [flare, -1.46, 1.42],
        [flare * 1.18, -1.78, 1.78],
      ],
      0.23,
      0.075,
      coral,
      castShadow,
      18,
      12
    );
  }

  // Lab Coat Arms ending in Sculpted Open Twin Lobster Pincer Claws!
  const coatMat = sm.yarn("#f8fafc");
  for (const s of [-1, 1]) {
    addCurvedTube(
      root,
      bag,
      [
        [s * 1.22, 4.55, 0.04],
        [s * 1.66, 3.82, 0.22],
        [s * 1.62, 3.22, 0.52],
      ],
      0.34,
      coatMat,
      castShadow,
      true,
      14
    );

    // Upper & lower curved claw jaws!
    const clawRoot: [number, number, number] = [s * 1.64, 3.12, 0.66];
    addTaperedCurve(
      root,
      bag,
      [
        clawRoot,
        [clawRoot[0] + s * 0.28, clawRoot[1] - 0.12, clawRoot[2] + 0.52],
        [clawRoot[0] + s * 0.06, clawRoot[1] - 0.16, clawRoot[2] + 0.96],
      ],
      0.32,
      0.08,
      coral,
      castShadow
    );
    addTaperedCurve(
      root,
      bag,
      [
        clawRoot,
        [clawRoot[0] - s * 0.18, clawRoot[1] - 0.28, clawRoot[2] + 0.44],
        [clawRoot[0] + s * 0.02, clawRoot[1] - 0.28, clawRoot[2] + 0.84],
      ],
      0.24,
      0.07,
      coralDark,
      castShadow
    );
  }
}

function buildFarnsworth(
  root: THREE.Group,
  bag: PlushBag,
  sm: SharedMaterials,
  castShadow: boolean
) {
  const { headGroup } = buildHumanoidBase(root, bag, sm, castShadow, {
    skinHex: "#f2c8a2",
    shirtHex: "#9ec5e6",
    coatHex: "#f8fafc",
    sleeveHex: "#f8fafc",
    pantsHex: "#64748b",
    shoeHex: "#7c5439",
    shoeSoleHex: "#e6dccb",
    headY: 6.38,
    headR: 1.48,
    headOvalY: 1.12,
    torsoBotY: 2.28,
    torsoTopY: 4.82,
    torsoW: 1.16,
    bootHeight: 0.62,
    hunchZ: 0.42,
    skipDefaultEyes: true,
  });

  // High pale-blue turtleneck collar
  const turtle = new THREE.Mesh(
    bag.geo(new THREE.CylinderGeometry(0.62, 0.72, 0.58, 22)),
    sm.yarn("#9ec5e6")
  );
  turtle.position.set(0, 4.95, 0.2);
  root.add(turtle);

  // Iconic Thick Coke-Bottle Round Spectacles (Dark frames + thick clear glass lenses + tiny pupils behind)
  const frameMat = sm.yarn("#334155");
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.56, 0.09, 12, 28)), frameMat);
    rim.position.set(s * 0.58, 0.16, 1.38);
    rim.castShadow = castShadow;
    headGroup.add(rim);

    const lens = new THREE.Mesh(
      bag.geo(new THREE.CylinderGeometry(0.52, 0.52, 0.18, 24)),
      sm.lensGlass
    );
    lens.rotation.x = Math.PI * 0.5;
    lens.position.set(s * 0.58, 0.16, 1.38);
    headGroup.add(lens);

    // Subtle concentric swirl ring inside thick glasses
    const swirl = new THREE.Mesh(
      bag.geo(new THREE.TorusGeometry(0.28, 0.025, 8, 20)),
      sm.whiteSclera
    );
    swirl.position.set(s * 0.58, 0.16, 1.44);
    headGroup.add(swirl);

    // Tiny glossy eyes behind the thick lenses
    addSafetyEye(headGroup, bag, sm, [s * 0.58, 0.16, 1.24], 0.16, { withSclera: false });
  }
  const bridge = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 10)), frameMat);
  bridge.rotation.z = Math.PI * 0.5;
  bridge.position.set(0, 0.18, 1.4);
  headGroup.add(bridge);

  // Fluffy White Side Hair Tufts above ears
  const whiteHair = sm.yarn("#f3f4f6");
  for (const s of [-1, 1]) {
    for (let t = 0; t < 3; t++) {
      const puff = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.32, 14, 12)), whiteHair);
      puff.position.set(s * 1.48, 0.25 + t * 0.24, -0.15 - t * 0.22);
      puff.castShadow = castShadow;
      headGroup.add(puff);
    }
  }
}

function buildAmy(root: THREE.Group, bag: PlushBag, sm: SharedMaterials, castShadow: boolean) {
  const { headGroup } = buildHumanoidBase(root, bag, sm, castShadow, {
    skinHex: "#f4cca8",
    shirtHex: "#e972a6",
    sleeveHex: "#e972a6",
    pantsHex: "#e972a6",
    shoeHex: "#f8fafc",
    shoeSoleHex: "#e972a6",
    headY: 6.32,
    headR: 1.46,
    torsoBotY: 2.32,
    torsoTopY: 4.76,
    torsoW: 1.06,
    bootHeight: 0.72,
    skipDefaultEyes: true,
  });

  // Big bright glossy eyes with delicate lashes
  for (const s of [-1, 1]) {
    addSafetyEye(headGroup, bag, sm, [s * 0.52, 0.14, 1.24], 0.34, {
      withSclera: true,
      eyelashes: true,
    });
  }

  // White athletic stripe trim on pink tracksuit
  const whiteTrim = sm.yarn("#f8fafc");
  const collar = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.62, 0.14, 10, 24)), whiteTrim);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.y = 4.74;
  root.add(collar);

  const hem = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(1.06, 0.11, 10, 28)), whiteTrim);
  hem.rotation.x = Math.PI * 0.5;
  hem.position.y = 3.12;
  root.add(hem);

  // Sleek Jet-Black Flared Bob Haircut!
  const blackHair = sm.yarn("#1e232c");
  const bobCap = new THREE.Mesh(
    bag.geo(new THREE.SphereGeometry(1.56, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.68)),
    blackHair
  );
  bobCap.rotation.x = -0.22;
  bobCap.position.set(0, 0.08, -0.06);
  bobCap.castShadow = castShadow;
  headGroup.add(bobCap);

  // Flared bob side curtains & cute bangs
  for (const s of [-1, 1]) {
    addTaperedCurve(
      headGroup,
      bag,
      [
        [s * 1.15, 0.65, 0.12],
        [s * 1.44, -0.25, 0.05],
        [s * 1.62, -0.95, 0.18],
      ],
      0.46,
      0.24,
      blackHair,
      castShadow
    );
  }
  addTaperedCurve(
    headGroup,
    bag,
    [
      [-0.95, 0.88, 0.88],
      [0, 1.05, 1.26],
      [0.95, 0.88, 0.88],
    ],
    0.34,
    0.34,
    blackHair,
    castShadow
  );
}

function buildHermes(root: THREE.Group, bag: PlushBag, sm: SharedMaterials, castShadow: boolean) {
  const { headGroup } = buildHumanoidBase(root, bag, sm, castShadow, {
    skinHex: "#8d5524",
    shirtHex: "#8c9c5e",
    sleeveHex: "#8c9c5e",
    pantsHex: "#5d4037",
    shoeHex: "#3e2723",
    shoeSoleHex: "#d7ccc8",
    beltHex: "#3e2723",
    headY: 6.32,
    headR: 1.46,
    torsoBotY: 2.32,
    torsoTopY: 4.78,
    torsoW: 1.32,
    bootHeight: 0.7,
    blush: false,
  });

  // Bureaucrat shirt collar & chest pocket
  const shirtMat = sm.yarn("#7b8c4e");
  const pocket = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.46, 0.48, 0.14)), shirtMat);
  pocket.position.set(0.52, 4.12, 1.24);
  root.add(pocket);

  // Round dark-rimmed bureaucrat glasses with clear lenses
  const frameMat = sm.yarn("#27272a");
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.42, 0.06, 10, 24)), frameMat);
    rim.position.set(s * 0.52, 0.16, 1.38);
    headGroup.add(rim);

    const lens = new THREE.Mesh(
      bag.geo(new THREE.CylinderGeometry(0.39, 0.39, 0.08, 22)),
      sm.lensGlass
    );
    lens.rotation.x = Math.PI * 0.5;
    lens.position.set(s * 0.52, 0.16, 1.38);
    headGroup.add(lens);
  }
  const bridge = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 8)), frameMat);
  bridge.rotation.z = Math.PI * 0.5;
  bridge.position.set(0, 0.18, 1.39);
  headGroup.add(bridge);

  // 14 Individually Sculpted Cascading Crochet Dreadlocks!
  const dreadMat = sm.yarn("#3e2723");
  const dreadCount = 14;
  for (let i = 0; i < dreadCount; i++) {
    const a = (i / dreadCount) * Math.PI * 1.45 + Math.PI * 0.275; // Sweeps around sides & back
    const sx = Math.cos(a) * 1.32;
    const sz = -Math.sin(a) * 1.32;
    const dropLen = 2.05 + (i % 3) * 0.28;
    addCurvedTube(
      headGroup,
      bag,
      [
        [sx * 0.65, 1.22, sz * 0.65],
        [sx * 1.12, 0.45, sz * 1.12],
        [sx * 1.22, -dropLen * 0.45, sz * 1.22],
        [sx * 1.18, -dropLen, sz * 1.14],
      ],
      0.21,
      dreadMat,
      castShadow,
      true,
      14
    );
  }
}

function buildNibbler(
  root: THREE.Group,
  bag: PlushBag,
  sm: SharedMaterials,
  castShadow: boolean,
  includeAcc: boolean
) {
  const furBlack = sm.yarn("#20252d");
  const diaperWhite = sm.yarn("#f8fafc");
  const capeRed = sm.yarn("#c62828");
  const earPink = sm.yarn("#e79aa2");

  // 1. Plump Chubby Nibblonian Feet + Rounded Body + White Cloth Diaper
  for (const s of [-1, 1]) {
    const foot = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.55, 18, 14)), furBlack);
    foot.scale.set(0.95, 0.56, 1.35);
    foot.position.set(s * 0.72, 0.30, 0.25);
    foot.castShadow = castShadow;
    root.add(foot);
  }

  // Plump rounded belly + white diaper bottom
  addLathe(
    root,
    bag,
    [
      [0.01, 0.35],
      [1.18, 0.52],
      [1.46, 1.12],
      [1.42, 1.85],
    ],
    diaperWhite,
    castShadow,
    34
  );
  addLathe(
    root,
    bag,
    [
      [1.42, 1.72],
      [1.36, 2.38],
      [1.08, 3.02],
      [0.62, 3.35],
    ],
    furBlack,
    castShadow,
    34
  );

  // Cute stubby Nibblonian arms
  for (const s of [-1, 1]) {
    addCurvedTube(
      root,
      bag,
      [
        [s * 1.12, 2.75, 0.1],
        [s * 1.56, 2.38, 0.35],
        [s * 1.48, 2.02, 0.62],
      ],
      0.34,
      furBlack,
      castShadow,
      true,
      12
    );
  }

  // 2. Oversized Adorable Round Head + 3 Eyes (incl. Stalked 3rd Eye!) + Pointed Cat Ears!
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 4.78, 0.08);
  root.add(headGroup);

  const head = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(1.78, 36, 28)), furBlack);
  head.scale.set(1.06, 0.96, 0.98);
  head.castShadow = castShadow;
  head.receiveShadow = castShadow;
  headGroup.add(head);

  // Two huge glossy adorable front eyes
  for (const s of [-1, 1]) {
    addSafetyEye(headGroup, bag, sm, [s * 0.68, 0.16, 1.56], 0.48, { withSclera: true });
  }

  // Iconic Flexible Forehead Stalk + Glossy Third Eye!
  addCurvedTube(
    headGroup,
    bag,
    [
      [0, 1.58, 0.35],
      [0, 2.28, 0.62],
      [0, 2.68, 0.92],
    ],
    0.16,
    furBlack,
    castShadow,
    true,
    14
  );
  addSafetyEye(headGroup, bag, sm, [0, 2.72, 1.02], 0.42, { withSclera: true });

  // Twin Large Pointed Ears with Soft Pink Inner Ear Patches
  for (const s of [-1, 1]) {
    const earOuter = new THREE.Mesh(bag.geo(new THREE.ConeGeometry(0.68, 1.68, 18)), furBlack);
    earOuter.position.set(s * 1.38, 1.42, -0.06);
    earOuter.rotation.z = -s * 0.54;
    earOuter.castShadow = castShadow;
    headGroup.add(earOuter);

    const earInner = new THREE.Mesh(bag.geo(new THREE.ConeGeometry(0.42, 1.15, 14)), earPink);
    earInner.position.set(s * 1.35, 1.38, 0.18);
    earInner.rotation.z = -s * 0.54;
    headGroup.add(earInner);
  }

  // Cute grin with 2 tiny white fangs & pink tongue!
  addCurvedTube(
    headGroup,
    bag,
    [
      [-0.62, -0.52, 1.52],
      [0, -0.68, 1.66],
      [0.62, -0.52, 1.52],
    ],
    0.055,
    earPink,
    false,
    true,
    12
  );
  for (const s of [-1, 1]) {
    const fang = new THREE.Mesh(bag.geo(new THREE.ConeGeometry(0.11, 0.28, 10)), diaperWhite);
    fang.rotation.x = Math.PI;
    fang.position.set(s * 0.34, -0.66, 1.64);
    headGroup.add(fang);
  }

  // 3. Flowing Royal Crimson Cape + Gold Medallion Clasp!
  if (includeAcc) {
    const capeGeo = bag.geo(
      new THREE.CylinderGeometry(1.06, 2.05, 2.65, 30, 4, true, Math.PI * 0.24, Math.PI * 1.52)
    );
    const cape = new THREE.Mesh(capeGeo, capeRed);
    cape.position.set(0, 1.98, -0.18);
    cape.castShadow = castShadow;
    root.add(cape);

    const clasp = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 18)), sm.goldMetal);
    clasp.rotation.x = Math.PI * 0.5;
    clasp.position.set(0, 3.16, 1.05);
    root.add(clasp);
  }
}

function buildZapp(root: THREE.Group, bag: PlushBag, sm: SharedMaterials, castShadow: boolean) {
  const { headGroup } = buildHumanoidBase(root, bag, sm, castShadow, {
    skinHex: "#f3c59c",
    shirtHex: "#c82333",
    sleeveHex: "#c82333",
    gloveHex: "#f8fafc",
    pantsHex: "#f3c59c", // Iconic short DOOP tunic!
    shoeHex: "#f8fafc",
    shoeSoleHex: "#e2e8f0",
    beltHex: "#eab308",
    headY: 6.52,
    headR: 1.5,
    torsoBotY: 2.48,
    torsoTopY: 4.92,
    torsoW: 1.36,
    bootHeight: 1.58,
  });

  // Short red velour DOOP tunic skirt & gold shoulder epaulets
  addLathe(
    root,
    bag,
    [
      [1.46, 2.18],
      [1.42, 2.75],
      [1.34, 3.25],
    ],
    sm.yarn("#c82333"),
    castShadow,
    32
  );
  for (const s of [-1, 1]) {
    const ep = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.56, 0.18, 0.42)), sm.goldMetal);
    ep.position.set(s * 1.18, 4.86, 0.04);
    ep.rotation.z = -s * 0.18;
    root.add(ep);
  }

  // Dramatic Swooping Golden-Blonde Pompadour Wave!
  const blonde = sm.yarn("#e8c15a");
  const hairCap = new THREE.Mesh(
    bag.geo(new THREE.SphereGeometry(1.56, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.56)),
    blonde
  );
  hairCap.rotation.x = -0.28;
  hairCap.position.set(0, 0.08, -0.08);
  hairCap.castShadow = castShadow;
  headGroup.add(hairCap);

  addTaperedCurve(
    headGroup,
    bag,
    [
      [-0.88, 1.18, 0.45],
      [-0.22, 1.72, 1.38],
      [0.62, 1.62, 1.44],
      [1.24, 1.08, 0.72],
    ],
    0.58,
    0.34,
    blonde,
    castShadow,
    20,
    14
  );

  // Smug arched blonde eyebrows
  for (const s of [-1, 1]) {
    addCurvedTube(
      headGroup,
      bag,
      [
        [s * 0.22, 0.62, 1.38],
        [s * 0.58, 0.78, 1.32],
        [s * 0.88, 0.64, 1.18],
      ],
      0.075,
      blonde,
      false,
      true,
      10
    );
  }
}

/**
 * Builds an ultra-detailed, plush sculpted 3D Amigurumi Showcase figure for all 9 Futurama cast members,
 * scaled faithfully to `fitting.params.height` and grounded cleanly at y = 0.
 */
export function buildFinishedFuturamaFigure(
  fitting: BuiltFitting,
  materialPreset: MaterialPreset,
  maxAniso: number,
  isSoftwareGl: boolean
): FinishedProductResult {
  const bag = new PlushBag();
  const root = new THREE.Group();
  const charId: CrochetCharacterId = fitting.params.crochetCharacter ?? "bender";
  root.name = `Finished_Futurama_${charId}`;

  const sm = createSharedMaterials(bag, materialPreset, maxAniso);
  const castShadow = !isSoftwareGl;
  const includeAcc = fitting.params.crochetIncludeAccessories !== false;

  const figure = new THREE.Group();
  switch (charId) {
    case "bender":
      buildBender(figure, bag, sm, castShadow, includeAcc);
      break;
    case "fry":
      buildFry(figure, bag, sm, castShadow);
      break;
    case "leela":
      buildLeela(figure, bag, sm, castShadow, includeAcc);
      break;
    case "zoidberg":
      buildZoidberg(figure, bag, sm, castShadow);
      break;
    case "farnsworth":
      buildFarnsworth(figure, bag, sm, castShadow);
      break;
    case "amy":
      buildAmy(figure, bag, sm, castShadow);
      break;
    case "hermes":
      buildHermes(figure, bag, sm, castShadow);
      break;
    case "nibbler":
      buildNibbler(figure, bag, sm, castShadow, includeAcc);
      break;
    case "zapp":
      buildZapp(figure, bag, sm, castShadow);
      break;
  }

  // Normalize scale exactly to user's chosen finished height (in inches, matching Viewport3D worldScale)
  const rawBox = new THREE.Box3().setFromObject(figure);
  const rawH = Math.max(1, rawBox.max.y - rawBox.min.y);
  const worldScale = fitting.params.unit === "mm" ? 1 / 25.4 : 1.0;
  const targetH = Math.max(4.0, fitting.params.height * worldScale);
  const s = targetH / rawH;
  figure.scale.setScalar(s);
  figure.position.y = -rawBox.min.y * s;
  root.add(figure);

  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());

  return {
    group: root,
    boundingRadius: Math.max(3.5, sphere.radius),
    center,
    dispose: () => bag.dispose(),
  };
}
