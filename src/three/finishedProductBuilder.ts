import * as THREE from "three";
import { BuiltFitting, MaterialPreset } from "../types/fitting";
import { QUILT_PALETTES } from "../engine/presets";
import {
  createCrepeSoleTextures,
  createGinghamLiningTexture,
  createKnitRibTextures,
  createProceduralBumpTexture,
  createSherpaFleeceTextures,
  createWoodStandTexture,
} from "./materials";
import { buildFinishedFuturamaFigure } from "./futuramaShowcaseBuilder";
import { buildFinishedDiceModel } from "./diceShowcaseBuilder";

export interface FinishedProductResult {
  group: THREE.Group;
  boundingRadius: number;
  center: THREE.Vector3;
  dispose: () => void;
}

class ResourceBag {
  geometries: THREE.BufferGeometry[] = [];
  materials: THREE.Material[] = [];
  textures: THREE.Texture[] = [];
  cleanups: Array<() => void> = [];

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

  onDispose(fn: () => void) {
    this.cleanups.push(fn);
  }

  dispose() {
    for (const fn of this.cleanups) fn();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}

/**
 * Helper to create a tactile cloth/leather/yarn MeshPhysicalMaterial using a shared bump texture.
 */
function makeTactileMat(
  bag: ResourceBag,
  colorHex: string | number,
  preset: MaterialPreset,
  bumpMap: THREE.Texture,
  overrides: Partial<THREE.MeshPhysicalMaterialParameters> = {}
): THREE.MeshPhysicalMaterial {
  const isLeather = preset === "leather";
  const isLinen = preset === "linen";
  const isYarn = preset === "yarn";
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    bumpMap,
    bumpScale: isYarn ? 0.065 : isLinen ? 0.045 : isLeather ? 0.036 : 0.028,
    roughness: isLeather ? 0.62 : isLinen ? 0.92 : isYarn ? 0.93 : 0.87,
    metalness: isLeather ? 0.02 : 0.0,
    sheen: isYarn ? 0.72 : isLeather ? 0.28 : 0.48,
    sheenRoughness: isLeather ? 0.68 : 0.78,
    sheenColor: new THREE.Color(0xfffaf2),
    side: THREE.DoubleSide,
    ...overrides,
  });
  return bag.mat(mat);
}

/**
 * Adds realistic saddle-stitch / topstitch thread dashes along a 3D polyline using a single InstancedMesh.
 */
function addStitchLine(
  parent: THREE.Object3D,
  bag: ResourceBag,
  points: THREE.Vector3[],
  stitchMat: THREE.Material,
  dashLength: number,
  dashRadius: number,
  spacing: number,
  closed = false
) {
  if (points.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(points, closed, "catmullrom", 0.35);
  const totalLen = curve.getLength();
  const count = Math.max(4, Math.min(220, Math.floor(totalLen / Math.max(spacing, 0.01))));
  const geo = bag.geo(new THREE.CapsuleGeometry(dashRadius, Math.max(0.004, dashLength), 4, 6));
  const inst = new THREE.InstancedMesh(geo, stitchMat, count);
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion();

  for (let i = 0; i < count; i++) {
    const t = closed ? i / count : (i + 0.5) / count;
    const pos = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    quat.setFromUnitVectors(up, tan);
    dummy.position.copy(pos);
    dummy.quaternion.copy(quat);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  parent.add(inst);
}

/**
 * Builds a smooth thick lofted surface from a parametric grid (u in [0..uSegs], v in [0..vSegs])
 * with an outer skin, inset inner lining skin (shifted along inward normal), and rolled top edge!
 */
function buildThickParametricShell(
  bag: ResourceBag,
  evalPoint: (uFrac: number, vFrac: number) => THREE.Vector3,
  uSegs: number,
  vSegs: number,
  closedU: boolean,
  thickness: number
): { outerGeo: THREE.BufferGeometry; innerGeo: THREE.BufferGeometry; rimGeo: THREE.BufferGeometry } {
  const cols = uSegs + 1;
  const rows = vSegs + 1;
  const pts: THREE.Vector3[] = new Array(cols * rows);
  for (let iv = 0; iv <= vSegs; iv++) {
    const vf = iv / vSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const uf = closedU && iu === uSegs ? 0 : iu / uSegs;
      pts[iv * cols + iu] = evalPoint(uf, vf);
    }
  }

  // Build outer BufferGeometry first to obtain smooth outward normals
  const buildSurface = (positionsArr: Float32Array, flipWinding: boolean) => {
    const uvs = new Float32Array(cols * rows * 2);
    for (let iv = 0; iv <= vSegs; iv++) {
      for (let iu = 0; iu <= uSegs; iu++) {
        const idx = iv * cols + iu;
        uvs[idx * 2] = iu / uSegs;
        uvs[idx * 2 + 1] = iv / vSegs;
      }
    }
    const indices: number[] = [];
    for (let iv = 0; iv < vSegs; iv++) {
      for (let iu = 0; iu < uSegs; iu++) {
        const a = iv * cols + iu;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (!flipWinding) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positionsArr, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    // Weld seam normals when closed in U so there's zero visible lighting seam
    if (closedU) {
      const nAttr = geo.getAttribute("normal") as THREE.BufferAttribute;
      for (let iv = 0; iv <= vSegs; iv++) {
        const i0 = iv * cols;
        const i1 = iv * cols + uSegs;
        const nx = nAttr.getX(i0) + nAttr.getX(i1);
        const ny = nAttr.getY(i0) + nAttr.getY(i1);
        const nz = nAttr.getZ(i0) + nAttr.getZ(i1);
        const l = Math.hypot(nx, ny, nz) || 1;
        nAttr.setXYZ(i0, nx / l, ny / l, nz / l);
        nAttr.setXYZ(i1, nx / l, ny / l, nz / l);
      }
      nAttr.needsUpdate = true;
    }
    return bag.geo(geo);
  };

  const outerPos = new Float32Array(cols * rows * 3);
  for (let i = 0; i < pts.length; i++) {
    outerPos[i * 3] = pts[i].x;
    outerPos[i * 3 + 1] = pts[i].y;
    outerPos[i * 3 + 2] = pts[i].z;
  }
  const outerGeo = buildSurface(outerPos, false);

  // Check if outward normal actually points away from centroid; flip offset sign if needed
  const outerNormals = outerGeo.getAttribute("normal") as THREE.BufferAttribute;
  const centroid = new THREE.Vector3();
  for (const p of pts) centroid.add(p);
  centroid.divideScalar(pts.length);
  let dotSum = 0;
  for (let i = 0; i < pts.length; i += Math.max(1, Math.floor(pts.length / 40))) {
    const dx = pts[i].x - centroid.x;
    const dy = pts[i].y - centroid.y;
    const dz = pts[i].z - centroid.z;
    dotSum +=
      dx * outerNormals.getX(i) + dy * outerNormals.getY(i) + dz * outerNormals.getZ(i);
  }
  const inwardSign = dotSum >= 0 ? -1 : 1;

  const innerPos = new Float32Array(cols * rows * 3);
  for (let i = 0; i < pts.length; i++) {
    innerPos[i * 3] = pts[i].x + outerNormals.getX(i) * thickness * inwardSign;
    innerPos[i * 3 + 1] = pts[i].y + outerNormals.getY(i) * thickness * inwardSign;
    innerPos[i * 3 + 2] = pts[i].z + outerNormals.getZ(i) * thickness * inwardSign;
  }
  const innerGeo = buildSurface(innerPos, true);

  // Build smooth rounded rim bridging v = vSegs between outer and inner shells
  const rimPos: number[] = [];
  const rimIdx: number[] = [];
  const rimSteps = 4;
  for (let iu = 0; iu <= uSegs; iu++) {
    const idx = vSegs * cols + iu;
    const po = pts[idx];
    const pi = new THREE.Vector3(innerPos[idx * 3], innerPos[idx * 3 + 1], innerPos[idx * 3 + 2]);
    const mid = po.clone().add(pi).multiplyScalar(0.5);
    const halfVec = po.clone().sub(mid);
    // Tangent up along v
    const prevIdx = (vSegs - 1) * cols + iu;
    const upDir = po.clone().sub(pts[prevIdx]).normalize();
    for (let r = 0; r <= rimSteps; r++) {
      const ang = (r / rimSteps) * Math.PI;
      const p = mid
        .clone()
        .addScaledVector(halfVec, Math.cos(ang))
        .addScaledVector(upDir, Math.sin(ang) * thickness * 0.55);
      rimPos.push(p.x, p.y, p.z);
    }
  }
  const rCols = rimSteps + 1;
  for (let iu = 0; iu < uSegs; iu++) {
    for (let r = 0; r < rimSteps; r++) {
      const a = iu * rCols + r;
      const b = a + 1;
      const c = (iu + 1) * rCols + r;
      const d = c + 1;
      rimIdx.push(a, b, c, b, d, c);
    }
  }
  const rimGeo = bag.geo(new THREE.BufferGeometry());
  rimGeo.setAttribute("position", new THREE.Float32BufferAttribute(rimPos, 3));
  rimGeo.setIndex(rimIdx);
  rimGeo.computeVertexNormals();

  return { outerGeo, innerGeo, rimGeo };
}

// ============================================================================
// 1. REALISTIC FINISHED BABY & TODDLER SHOE PAIR
// ============================================================================
function buildFinishedBabyShoes(
  fitting: BuiltFitting,
  materialPreset: MaterialPreset,
  maxAniso: number,
  isSoftwareGl: boolean
): FinishedProductResult {
  const bag = new ResourceBag();
  const root = new THREE.Group();
  root.name = "Finished_Baby_Shoe_Pair";

  const params = fitting.params;
  const worldScale = params.unit === "mm" ? 1 / 25.4 : 1.0;
  const L = Math.max(2.6, params.inletDepth * worldScale);
  const W = Math.max(1.4, params.inletWidth * worldScale);
  const H = Math.max(1.2, params.height * worldScale);
  const style = params.babyShoeStyle ?? "moccasin";

  // Boutique curated palettes per shoe style
  const palette =
    style === "moccasin"
      ? {
          upper: "#c68953",
          upperDark: "#a86d3c",
          accent: "#deb180",
          lining: "#f6efe4",
          gingham: "#c68953",
          stitch: "#f5e9d4",
          sole: "#e4d5be",
          welt: "#9c6234",
        }
      : style === "mary_jane"
        ? {
            upper: "#c87882",
            upperDark: "#a95c66",
            accent: "#e8b9bf",
            lining: "#fbf6f2",
            gingham: "#c87882",
            stitch: "#fceef0",
            sole: "#efe5d8",
            welt: "#b0656f",
          }
        : style === "bootie"
          ? {
              upper: "#637f69",
              upperDark: "#4e6754",
              accent: "#f7f1e5",
              lining: "#f5efe3",
              gingham: "#637f69",
              stitch: "#ebe4d6",
              sole: "#dfd4c3",
              welt: "#4c6351",
            }
          : {
              upper: "#445f7b",
              upperDark: "#334a62",
              accent: "#d6c3a5",
              lining: "#f5f1ea",
              gingham: "#445f7b",
              stitch: "#efe6d8",
              sole: "#e9e2d6",
              welt: "#6d5640",
            };

  const upperBump = bag.tex(createProceduralBumpTexture(materialPreset, maxAniso));
  const crepe = createCrepeSoleTextures(maxAniso);
  bag.onDispose(() => crepe.dispose());
  const ginghamTex = bag.tex(createGinghamLiningTexture(palette.gingham, palette.lining, maxAniso));
  const sherpa = createSherpaFleeceTextures(maxAniso);
  bag.onDispose(() => sherpa.dispose());

  const upperMat = makeTactileMat(bag, palette.upper, materialPreset, upperBump);
  const upperDarkMat = makeTactileMat(bag, palette.upperDark, materialPreset, upperBump);
  const accentMat = makeTactileMat(bag, palette.accent, materialPreset, upperBump);
  const weltMat = makeTactileMat(bag, palette.welt, "leather", upperBump, { roughness: 0.56 });

  const soleMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(palette.sole),
      map: crepe.map,
      bumpMap: crepe.bumpMap,
      bumpScale: 0.045,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const liningMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      map: ginghamTex,
      bumpMap: upperBump,
      bumpScale: 0.015,
      roughness: 0.92,
      sheen: 0.38,
      sheenColor: new THREE.Color(0xffffff),
      side: THREE.DoubleSide,
    })
  );

  const sherpaMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#f8f2e7"),
      map: sherpa.map,
      bumpMap: sherpa.bumpMap,
      bumpScale: 0.085,
      roughness: 0.96,
      sheen: 0.85,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0xfffdf8),
    })
  );

  const stitchMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.stitch),
      roughness: 0.78,
      metalness: 0.0,
    })
  );

  const brassMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#c89d54"),
      roughness: 0.28,
      metalness: 0.86,
    })
  );

  const buttonMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#f2e6d0"),
      roughness: 0.28,
      metalness: 0.04,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
    })
  );

  const laceMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#f6f1e6"),
      bumpMap: upperBump,
      bumpScale: 0.02,
      roughness: 0.9,
      sheen: 0.45,
    })
  );

  const castShadow = !isSoftwareGl;

  // Build one anatomical shoe (mirrorSign = +1 right, -1 left)
  const buildOneShoe = (mirrorSign: 1 | -1): THREE.Group => {
    const shoe = new THREE.Group();
    const soleThick = Math.max(0.14, L * 0.042);

    // Anatomical baby sole contour: theta = 0 at TOE (+Z), theta = PI at HEEL (-Z)
    const soleXY = (theta: number, scale = 1.0): { x: number; z: number } => {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const widthProfile =
        0.45 +
        0.085 * Math.max(0, cosT) -
        0.055 * Math.max(0, -cosT) -
        0.025 * Math.exp(-Math.pow((cosT + 0.14) * 3.6, 2));
      const toeSway = cosT > 0.15 ? 0.036 * W * Math.pow(cosT, 2) * mirrorSign : 0;
      return {
        x: (sinT * W * widthProfile + toeSway) * scale,
        z: cosT * (L * 0.5) * scale,
      };
    };

    // 1. Thick Beveled Crepe Outsole
    const soleShape = new THREE.Shape();
    const solePtsCount = 56;
    for (let i = 0; i <= solePtsCount; i++) {
      const t = (i / solePtsCount) * Math.PI * 2;
      const p = soleXY(t, 1.0);
      // Shape XY maps to (x, -z) when rotated -PI/2 around X
      if (i === 0) soleShape.moveTo(p.x, -p.z);
      else soleShape.lineTo(p.x, -p.z);
    }
    const bevel = soleThick * 0.24;
    const soleGeo = bag.geo(
      new THREE.ExtrudeGeometry(soleShape, {
        depth: soleThick - bevel * 2,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel * 0.85,
        bevelSegments: 4,
        curveSegments: 12,
      })
    );
    soleGeo.rotateX(-Math.PI / 2);
    soleGeo.translate(0, bevel, 0);
    const soleMesh = new THREE.Mesh(soleGeo, soleMat);
    soleMesh.castShadow = castShadow;
    soleMesh.receiveShadow = castShadow;
    shoe.add(soleMesh);

    // 2. Contrast Stitched Leather Welt Rim + Raised Welt Saddle Stitches
    const weltPts: THREE.Vector3[] = [];
    const weltStitchPts: THREE.Vector3[] = [];
    for (let i = 0; i < 48; i++) {
      const t = (i / 48) * Math.PI * 2;
      const p = soleXY(t, 0.99);
      const ps = soleXY(t, 1.005);
      weltPts.push(new THREE.Vector3(p.x, soleThick * 0.96, p.z));
      weltStitchPts.push(new THREE.Vector3(ps.x, soleThick * 1.07, ps.z));
    }
    const weltCurve = new THREE.CatmullRomCurve3(weltPts, true);
    const weltGeo = bag.geo(new THREE.TubeGeometry(weltCurve, 64, soleThick * 0.28, 10, true));
    const weltMesh = new THREE.Mesh(weltGeo, weltMat);
    weltMesh.castShadow = castShadow;
    shoe.add(weltMesh);
    addStitchLine(
      shoe,
      bag,
      weltStitchPts,
      stitchMat,
      L * 0.022,
      L * 0.0055,
      L * 0.042,
      true
    );

    // 3. Soft Padded Footbed / Sock Insole inside the shoe
    const insoleShape = new THREE.Shape();
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * Math.PI * 2;
      const p = soleXY(t, 0.86);
      if (i === 0) insoleShape.moveTo(p.x, -p.z);
      else insoleShape.lineTo(p.x, -p.z);
    }
    const insoleGeo = bag.geo(
      new THREE.ExtrudeGeometry(insoleShape, {
        depth: soleThick * 0.22,
        bevelEnabled: true,
        bevelThickness: soleThick * 0.14,
        bevelSize: soleThick * 0.12,
        bevelSegments: 3,
      })
    );
    insoleGeo.rotateX(-Math.PI / 2);
    insoleGeo.translate(0, soleThick * 0.92, 0);
    const insoleMesh = new THREE.Mesh(insoleGeo, liningMat);
    insoleMesh.receiveShadow = castShadow;
    shoe.add(insoleMesh);

    // 4. Sculpted Smooth Upper Shell (Outer Leather/Fabric + Soft Lining + Rolled Topline)
    const shaftH =
      style === "bootie"
        ? H * 1.15
        : style === "oxford"
          ? H * 0.94
          : style === "mary_jane"
            ? H * 0.78
            : H * 0.92;

    // Collar opening contour (u=0 is front toe center, u=0.5 is back heel center)
    const evalUpper = (uf: number, vf: number): THREE.Vector3 => {
      const theta = uf * Math.PI * 2;
      const cosT = Math.cos(theta); // +1 toe, -1 heel
      const sinT = Math.sin(theta);
      const base = soleXY(theta, 0.94);

      // Toe roof arches high and plump over toes, opening shifts back toward ankle
      const toeFactor = Math.max(0, cosT);
      const heelFactor = Math.max(0, -cosT);

      // Opening ring at v = 1 (centered slightly toward heel)
      const openCenterZ = style === "mary_jane" ? -L * 0.08 : -L * 0.15;
      const openRadZ =
        style === "mary_jane"
          ? L * 0.34
          : style === "oxford"
            ? L * 0.25
            : style === "bootie"
              ? L * 0.24
              : L * 0.26;
      const openRadX = W * (style === "bootie" ? 0.36 : 0.34);

      const openX = sinT * openRadX + mirrorSign * 0.01 * W;
      const openZ = openCenterZ + cosT * openRadZ;

      // Height profile around the collar rim
      let rimY = soleThick + shaftH;
      if (style === "mary_jane") {
        // Deep elegant scooped ballet vamp in front, curved heel counter in back
        rimY = soleThick + shaftH * (0.48 + 0.52 * Math.pow(Math.max(0, -cosT * 0.5 + 0.5), 1.35));
      } else if (style === "oxford") {
        // Slight ankle dip on sides, higher heel tab, open lacing throat in front
        const sideDip = Math.pow(Math.abs(sinT), 2) * 0.16;
        rimY = soleThick + shaftH * (0.82 - sideDip + 0.18 * heelFactor - 0.12 * toeFactor);
      } else if (style === "bootie") {
        rimY = soleThick + shaftH * (0.94 + 0.08 * heelFactor);
      } else {
        // Moccasin: gently rising ankle collar
        rimY = soleThick + shaftH * (0.76 + 0.24 * heelFactor - 0.06 * Math.abs(sinT));
      }

      // Smooth S-curve profile along v from sole (0) to collar (1) so toe box is plump & rounded
      const bulgeProfile = Math.sin(vf * Math.PI);
      const tPos = Math.pow(vf, 1.35);

      // Toe dome puff lifts early over the toe before sweeping smoothly into the vamp
      const toeDomeLift =
        toeFactor *
        (style === "mary_jane" ? H * 0.34 : H * 0.44) *
        Math.pow(Math.sin(Math.min(1, vf * 1.15) * Math.PI * 0.5), 0.72);

      const xLerp = THREE.MathUtils.lerp(base.x, openX, tPos);
      const zLerp = THREE.MathUtils.lerp(base.z, openZ, tPos);

      // Gentle outward leather fullness around the lower toe & heel cup
      const fullness = 1 + bulgeProfile * (0.065 + 0.075 * toeFactor);
      const yBase = THREE.MathUtils.lerp(soleThick * 0.94, rimY, Math.pow(vf, 0.88));
      const y = yBase + toeDomeLift * (1 - vf * 0.85);

      return new THREE.Vector3(xLerp * fullness, y, zLerp * (1 + bulgeProfile * 0.04 * toeFactor));
    };

    const wallThick = Math.max(0.045, L * 0.015);
    const { outerGeo, innerGeo, rimGeo } = buildThickParametricShell(
      bag,
      evalUpper,
      56,
      18,
      true,
      wallThick
    );

    const outerMesh = new THREE.Mesh(outerGeo, upperMat);
    outerMesh.castShadow = castShadow;
    outerMesh.receiveShadow = castShadow;
    shoe.add(outerMesh);

    const innerMesh = new THREE.Mesh(innerGeo, liningMat);
    innerMesh.receiveShadow = castShadow;
    shoe.add(innerMesh);

    const rimMesh = new THREE.Mesh(rimGeo, style === "mary_jane" ? accentMat : upperDarkMat);
    rimMesh.castShadow = castShadow;
    shoe.add(rimMesh);

    // 5. Heel Back-Stay Reinforcement & Cute Woven Pull Loop at Back Heel
    const backPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const p = evalUpper(0.5, i / 8);
      backPts.push(new THREE.Vector3(p.x, p.y, p.z - wallThick * 0.55));
    }
    const backCurve = new THREE.CatmullRomCurve3(backPts);
    const backStayGeo = bag.geo(new THREE.TubeGeometry(backCurve, 12, W * 0.085, 8, false));
    backStayGeo.scale(1.3, 1, 0.45);
    const backStayMesh = new THREE.Mesh(backStayGeo, upperDarkMat);
    backStayMesh.castShadow = castShadow;
    shoe.add(backStayMesh);

    // Small pull-tab loop at back collar (skipped on Mary Jane for delicate silhouette)
    if (style !== "mary_jane") {
      const heelTop = evalUpper(0.5, 0.96);
      const loopCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-W * 0.055, heelTop.y - H * 0.06, heelTop.z - 0.02),
        new THREE.Vector3(-W * 0.045, heelTop.y + H * 0.16, heelTop.z - L * 0.045),
        new THREE.Vector3(0, heelTop.y + H * 0.21, heelTop.z - L * 0.06),
        new THREE.Vector3(W * 0.045, heelTop.y + H * 0.16, heelTop.z - L * 0.045),
        new THREE.Vector3(W * 0.055, heelTop.y - H * 0.06, heelTop.z - 0.02),
      ]);
      const loopGeo = bag.geo(new THREE.TubeGeometry(loopCurve, 16, W * 0.026, 8, false));
      const loopMesh = new THREE.Mesh(loopGeo, accentMat);
      loopMesh.castShadow = castShadow;
      shoe.add(loopMesh);
    }

    // 6. Style-Specific Hero Craftsmanship Details
    if (style === "moccasin") {
      // Raised U-shaped moccasin toe apron ridge + hand-whipstitching
      const apronPts: THREE.Vector3[] = [];
      const whipPts: THREE.Vector3[] = [];
      for (let i = -14; i <= 14; i++) {
        const uf = ((i / 56) + 1) % 1;
        const p = evalUpper(uf, 0.52);
        apronPts.push(new THREE.Vector3(p.x * 0.99, p.y + 0.04, p.z * 0.99));
        whipPts.push(new THREE.Vector3(p.x * 1.005, p.y + 0.065, p.z * 1.005));
      }
      const apronCurve = new THREE.CatmullRomCurve3(apronPts);
      const apronRidgeGeo = bag.geo(new THREE.TubeGeometry(apronCurve, 36, L * 0.015, 8, false));
      const apronMesh = new THREE.Mesh(apronRidgeGeo, upperDarkMat);
      apronMesh.castShadow = castShadow;
      shoe.add(apronMesh);
      addStitchLine(shoe, bag, whipPts, stitchMat, L * 0.028, L * 0.007, L * 0.044, false);

      // Draped Suede Fringe Collar (24 individual rounded-tip fringe tassels!)
      const fringeCount = 24;
      const tasselW = (W * Math.PI * 0.72) / fringeCount;
      const tasselH = H * 0.36;
      const tasselShape = new THREE.Shape();
      tasselShape.moveTo(-tasselW * 0.38, 0);
      tasselShape.lineTo(tasselW * 0.38, 0);
      tasselShape.lineTo(tasselW * 0.32, -tasselH * 0.85);
      tasselShape.quadraticCurveTo(0, -tasselH * 1.08, -tasselW * 0.32, -tasselH * 0.85);
      tasselShape.closePath();

      const tasselGeo = bag.geo(
        new THREE.ExtrudeGeometry(tasselShape, {
          depth: wallThick * 0.75,
          bevelEnabled: true,
          bevelThickness: wallThick * 0.2,
          bevelSize: wallThick * 0.16,
          bevelSegments: 2,
        })
      );

      const fringeBandPts: THREE.Vector3[] = [];
      for (let i = 0; i < fringeCount; i++) {
        const uf = i / fringeCount;
        const p = evalUpper(uf, 0.93);
        const pNext = evalUpper((i + 0.5) / fringeCount, 0.93);
        const outDir = new THREE.Vector3(p.x, 0, p.z + L * 0.14).normalize();
        const pos = p.clone().addScaledVector(outDir, wallThick * 0.6);
        fringeBandPts.push(pos.clone().add(new THREE.Vector3(0, 0.02, 0)));

        const tassel = new THREE.Mesh(tasselGeo, accentMat);
        tassel.position.copy(pos);
        const yaw = Math.atan2(outDir.x, outDir.z);
        tassel.rotation.y = yaw;
        // Subtle natural outward flare & organic flutter per tassel
        tassel.rotation.x = -0.18 - ((i % 3) * 0.045);
        tassel.rotation.z = ((i % 2 === 0 ? 1 : -1) * 0.04);
        tassel.castShadow = castShadow;
        shoe.add(tassel);
        void pNext;
      }

      // Collar band securing top of fringe
      const bandCurve = new THREE.CatmullRomCurve3(fringeBandPts, true);
      const bandGeo = bag.geo(new THREE.TubeGeometry(bandCurve, 44, wallThick * 0.9, 8, true));
      const bandMesh = new THREE.Mesh(bandGeo, upperDarkMat);
      bandMesh.castShadow = castShadow;
      shoe.add(bandMesh);
    } else if (style === "mary_jane") {
      // Delicate arched instep strap
      const pLeft = evalUpper(0.24, 0.92);
      const pRight = evalUpper(0.76, 0.92);
      const strapTopY = Math.max(pLeft.y, pRight.y) + H * 0.24;
      const strapZ = (pLeft.z + pRight.z) * 0.5 + L * 0.06;
      const strapCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(pLeft.x * 1.02, pLeft.y - H * 0.08, pLeft.z),
        new THREE.Vector3(pLeft.x * 0.92, strapTopY * 0.96, strapZ),
        new THREE.Vector3(0, strapTopY, strapZ + L * 0.02),
        new THREE.Vector3(pRight.x * 0.92, strapTopY * 0.96, strapZ),
        new THREE.Vector3(pRight.x * 1.02, pRight.y - H * 0.08, pRight.z),
      ]);
      const strapGeo = bag.geo(new THREE.TubeGeometry(strapCurve, 28, L * 0.042, 10, false));
      strapGeo.scale(1, 0.48, 1.35);
      // Re-anchor Y scale drift cleanly
      strapGeo.translate(0, strapTopY * 0.52, 0);
      const strapMesh = new THREE.Mesh(strapGeo, upperDarkMat);
      strapMesh.castShadow = castShadow;
      shoe.add(strapMesh);

      // Decorative contrast piping along topline collar
      const pipePts: THREE.Vector3[] = [];
      for (let i = 0; i < 40; i++) {
        pipePts.push(evalUpper(i / 40, 0.995));
      }
      const pipeCurve = new THREE.CatmullRomCurve3(pipePts, true);
      const pipeGeo = bag.geo(new THREE.TubeGeometry(pipeCurve, 52, L * 0.011, 8, true));
      shoe.add(new THREE.Mesh(pipeGeo, accentMat));

      // Carved Mother-of-Pearl Button on the outer ankle side of the strap
      const outerSideX = mirrorSign > 0 ? pLeft.x : pRight.x;
      const btnPos = new THREE.Vector3(
        outerSideX * 1.04,
        (pLeft.y + strapTopY) * 0.51,
        strapZ
      );
      const btnR = L * 0.065;
      const btnGeo = bag.geo(new THREE.CylinderGeometry(btnR, btnR * 1.05, btnR * 0.38, 22));
      btnGeo.rotateZ(Math.PI / 2);
      const btnMesh = new THREE.Mesh(btnGeo, buttonMat);
      btnMesh.position.copy(btnPos);
      btnMesh.castShadow = castShadow;
      shoe.add(btnMesh);

      // Tiny cross-stitch thread X on the button face
      const xOff = mirrorSign > 0 ? btnR * 0.24 : -btnR * 0.24;
      const threadGeo = bag.geo(new THREE.CapsuleGeometry(btnR * 0.075, btnR * 0.55, 4, 6));
      const t1 = new THREE.Mesh(threadGeo, upperDarkMat);
      t1.position.set(btnPos.x + xOff, btnPos.y, btnPos.z);
      t1.rotation.x = Math.PI * 0.25;
      shoe.add(t1);
      const t2 = new THREE.Mesh(threadGeo, upperDarkMat);
      t2.position.set(btnPos.x + xOff, btnPos.y, btnPos.z);
      t2.rotation.x = -Math.PI * 0.25;
      shoe.add(t2);
    } else if (style === "bootie") {
      // Plush Rolled Sherpa Fleece Fold-Over Cuff around the bootie ankle
      const cuffU = 44;
      const cuffV = 16;
      const cuffPos: number[] = [];
      const cuffUVs: number[] = [];
      const cuffIdx: number[] = [];
      const cuffRadius = H * 0.23;

      for (let iv = 0; iv <= cuffV; iv++) {
        const phi = (iv / cuffV) * Math.PI * 2;
        for (let iu = 0; iu <= cuffU; iu++) {
          const uf = iu === cuffU ? 0 : iu / cuffU;
          const rimPt = evalUpper(uf, 0.94);
          const outDir = new THREE.Vector3(rimPt.x, 0, rimPt.z + L * 0.14).normalize();
          const puff = 1 + 0.08 * Math.sin(uf * Math.PI * 12) * Math.cos(phi * 2);
          const rOut = Math.cos(phi) * cuffRadius * 0.85 * puff;
          const rUp = Math.sin(phi) * cuffRadius * 1.12 * puff;
          const px = rimPt.x + outDir.x * (rOut + cuffRadius * 0.22);
          const py = rimPt.y + rUp - cuffRadius * 0.18;
          const pz = rimPt.z + outDir.z * (rOut + cuffRadius * 0.22);
          cuffPos.push(px, py, pz);
          cuffUVs.push((iu / cuffU) * 3, (iv / cuffV) * 1.5);
        }
      }
      const cCols = cuffU + 1;
      for (let iv = 0; iv < cuffV; iv++) {
        for (let iu = 0; iu < cuffU; iu++) {
          const a = iv * cCols + iu;
          const b = a + 1;
          const c = a + cCols;
          const d = c + 1;
          cuffIdx.push(a, b, c, b, d, c);
        }
      }
      const cuffGeo = bag.geo(new THREE.BufferGeometry());
      cuffGeo.setAttribute("position", new THREE.Float32BufferAttribute(cuffPos, 3));
      cuffGeo.setAttribute("uv", new THREE.Float32BufferAttribute(cuffUVs, 2));
      cuffGeo.setIndex(cuffIdx);
      cuffGeo.computeVertexNormals();
      const cuffMesh = new THREE.Mesh(cuffGeo, sherpaMat);
      cuffMesh.castShadow = castShadow;
      cuffMesh.receiveShadow = castShadow;
      shoe.add(cuffMesh);

      // Cute Knotted Cotton Tie Cord & Bow at the front ankle beneath the sherpa cuff
      const frontAnkle = evalUpper(0, 0.72);
      const bowY = frontAnkle.y + H * 0.04;
      const bowZ = frontAnkle.z + L * 0.04;
      const knotGeo = bag.geo(new THREE.SphereGeometry(L * 0.032, 12, 10));
      const knot = new THREE.Mesh(knotGeo, laceMat);
      knot.position.set(0, bowY, bowZ);
      shoe.add(knot);

      for (const s of [-1, 1]) {
        const bowLoop = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, bowY, bowZ),
          new THREE.Vector3(s * W * 0.18, bowY + H * 0.11, bowZ + L * 0.05),
          new THREE.Vector3(s * W * 0.22, bowY - H * 0.02, bowZ + L * 0.07),
          new THREE.Vector3(0, bowY, bowZ),
        ]);
        shoe.add(
          new THREE.Mesh(bag.geo(new THREE.TubeGeometry(bowLoop, 18, L * 0.015, 8, false)), laceMat)
        );
        const tail = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, bowY, bowZ),
          new THREE.Vector3(s * W * 0.12, bowY - H * 0.14, bowZ + L * 0.08),
          new THREE.Vector3(s * W * 0.16, bowY - H * 0.28, bowZ + L * 0.11),
        ]);
        shoe.add(
          new THREE.Mesh(bag.geo(new THREE.TubeGeometry(tail, 12, L * 0.013, 8, false)), laceMat)
        );
      }
    } else {
      // OXFORD: Padded Tongue + Twin Stitched Eyestays + Brass Grommets + Criss-Crossed Laces & Bow!
      const tonguePts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const p = evalUpper(0, 0.42 + t * 0.52);
        tonguePts.push(new THREE.Vector3(0, p.y + t * H * 0.18 + 0.03, p.z - t * L * 0.04));
      }
      const tongueCurve = new THREE.CatmullRomCurve3(tonguePts);
      const tongueGeo = bag.geo(new THREE.TubeGeometry(tongueCurve, 16, W * 0.18, 10, false));
      tongueGeo.scale(1.15, 0.34, 1);
      // Align tongue onto instep cleanly
      const tMid = tonguePts[4];
      tongueGeo.translate(0, tMid.y * 0.66, 0);
      const tongueMesh = new THREE.Mesh(tongueGeo, accentMat);
      tongueMesh.castShadow = castShadow;
      shoe.add(tongueMesh);

      // 4 pairs of Brass Eyelets + Criss-Crossed Woven Shoelaces
      const eyeletLeft: THREE.Vector3[] = [];
      const eyeletRight: THREE.Vector3[] = [];
      const eyeletGeo = bag.geo(new THREE.TorusGeometry(L * 0.022, L * 0.007, 8, 16));

      for (let e = 0; e < 4; e++) {
        const vf = 0.44 + (e / 3) * 0.44;
        const pL = evalUpper(0.085, vf);
        const pR = evalUpper(0.915, vf);
        pL.y += 0.04;
        pR.y += 0.04;
        eyeletLeft.push(pL);
        eyeletRight.push(pR);

        for (const [pt, sign] of [
          [pL, 1],
          [pR, -1],
        ] as Array<[THREE.Vector3, number]>) {
          const grommet = new THREE.Mesh(eyeletGeo, brassMat);
          grommet.position.copy(pt);
          grommet.rotation.x = Math.PI * 0.38;
          grommet.rotation.y = sign * 0.32;
          shoe.add(grommet);
        }
      }

      // Criss-crossed lace bars + diagonals
      const addLaceSegment = (a: THREE.Vector3, b: THREE.Vector3, lift: number) => {
        const mid = a.clone().add(b).multiplyScalar(0.5);
        mid.y += lift;
        const c = new THREE.CatmullRomCurve3([a, mid, b]);
        const g = bag.geo(new THREE.TubeGeometry(c, 12, L * 0.015, 7, false));
        const m = new THREE.Mesh(g, laceMat);
        m.castShadow = castShadow;
        shoe.add(m);
      };

      addLaceSegment(eyeletLeft[0], eyeletRight[0], L * 0.025);
      for (let e = 0; e < 3; e++) {
        addLaceSegment(eyeletLeft[e], eyeletRight[e + 1], L * 0.032);
        addLaceSegment(eyeletRight[e], eyeletLeft[e + 1], L * 0.036);
      }

      // Tied Oxford Bow at top eyelet pair
      const bowBase = eyeletLeft[3].clone().add(eyeletRight[3]).multiplyScalar(0.5);
      bowBase.y += L * 0.045;
      const knot = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(L * 0.032, 10, 10)), laceMat);
      knot.position.copy(bowBase);
      shoe.add(knot);
      for (const s of [-1, 1]) {
        const loop = new THREE.CatmullRomCurve3([
          bowBase.clone(),
          bowBase.clone().add(new THREE.Vector3(s * W * 0.2, H * 0.14, L * 0.05)),
          bowBase.clone().add(new THREE.Vector3(s * W * 0.24, H * 0.01, L * 0.08)),
          bowBase.clone(),
        ]);
        shoe.add(
          new THREE.Mesh(bag.geo(new THREE.TubeGeometry(loop, 16, L * 0.014, 7, false)), laceMat)
        );
        const end = new THREE.CatmullRomCurve3([
          bowBase.clone(),
          bowBase.clone().add(new THREE.Vector3(s * W * 0.14, -H * 0.1, L * 0.1)),
          bowBase.clone().add(new THREE.Vector3(s * W * 0.2, -H * 0.22, L * 0.12)),
        ]);
        shoe.add(
          new THREE.Mesh(bag.geo(new THREE.TubeGeometry(end, 12, L * 0.013, 7, false)), laceMat)
        );
      }

      // Fine curved toe-cap topstitch across vamp
      const capStitch: THREE.Vector3[] = [];
      for (let i = -10; i <= 10; i++) {
        const uf = ((i / 56) + 1) % 1;
        const p = evalUpper(uf, 0.38);
        capStitch.push(new THREE.Vector3(p.x * 1.01, p.y + 0.025, p.z * 1.01));
      }
      addStitchLine(shoe, bag, capStitch, stitchMat, L * 0.02, L * 0.005, L * 0.038, false);
    }

    return shoe;
  };

  // Pose matched Left & Right baby shoes side-by-side in natural boutique studio composition
  const leftShoe = buildOneShoe(-1);
  leftShoe.position.set(-W * 0.68, 0, -L * 0.06);
  leftShoe.rotation.y = 0.14;
  root.add(leftShoe);

  const rightShoe = buildOneShoe(1);
  rightShoe.position.set(W * 0.68, 0, L * 0.06);
  rightShoe.rotation.y = -0.18;
  root.add(rightShoe);

  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());

  return {
    group: root,
    boundingRadius: Math.max(2.6, sphere.radius),
    center,
    dispose: () => bag.dispose(),
  };
}

// ============================================================================
// 2. REALISTIC FINISHED BABY & TODDLER HATS (ON MINIMALIST WOOD MILLINERY STAND)
// ============================================================================
function buildFinishedBabyHat(
  fitting: BuiltFitting,
  materialPreset: MaterialPreset,
  maxAniso: number,
  isSoftwareGl: boolean
): FinishedProductResult {
  const bag = new ResourceBag();
  const root = new THREE.Group();
  root.name = "Finished_Baby_Hat";

  const params = fitting.params;
  const worldScale = params.unit === "mm" ? 1 / 25.4 : 1.0;
  const circ = Math.max(11, params.inletDiameter * worldScale);
  const R = circ / (2 * Math.PI);
  const H = Math.max(3.4, params.height * worldScale);
  const brimW = Math.max(0.8, (params.eaveOverhang || 2.0) * worldScale);
  const style = params.babyHatStyle ?? "sun_hat";
  const panels = Math.max(4, Math.min(8, Math.round(params.papercraftSides || 6)));
  const includeTies = params.includeChinTies !== false;

  const palette =
    style === "sun_hat"
      ? {
          main: "#6a8a78",
          dark: "#4f6d5c",
          accent: "#e8cfa6",
          liningBase: "#faf6ee",
          liningStripe: "#6a8a78",
          stitch: "#f5efe3",
        }
      : style === "beanie_6panel"
        ? {
            main: "#c57463",
            dark: "#9f5546",
            accent: "#f2e7d6",
            liningBase: "#f7f1e6",
            liningStripe: "#c57463",
            stitch: "#f7ede2",
          }
        : style === "pixie_bonnet"
          ? {
              main: "#d8a98a",
              dark: "#b88463",
              accent: "#f7f1e7",
              liningBase: "#fbf7f0",
              liningStripe: "#d8a98a",
              stitch: "#f7efe4",
            }
          : {
              main: "#4c6278",
              dark: "#364a5d",
              accent: "#d2a876",
              liningBase: "#f7f2e7",
              liningStripe: "#4c6278",
              stitch: "#f2e9db",
            };

  const mainBump = bag.tex(createProceduralBumpTexture(materialPreset, maxAniso));
  const knit = createKnitRibTextures(maxAniso);
  bag.onDispose(() => knit.dispose());
  const sherpa = createSherpaFleeceTextures(maxAniso);
  bag.onDispose(() => sherpa.dispose());
  const gingham = bag.tex(
    createGinghamLiningTexture(palette.liningStripe, palette.liningBase, maxAniso)
  );
  const woodTex = bag.tex(createWoodStandTexture(maxAniso));

  const mainMat = makeTactileMat(bag, palette.main, materialPreset, mainBump);
  const darkMat = makeTactileMat(bag, palette.dark, materialPreset, mainBump);
  const accentMat = makeTactileMat(bag, palette.accent, materialPreset, mainBump);

  const liningMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      map: gingham,
      bumpMap: mainBump,
      bumpScale: 0.016,
      roughness: 0.91,
      sheen: 0.36,
      side: THREE.DoubleSide,
    })
  );

  const ribKnitMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(palette.accent),
      map: knit.map,
      bumpMap: knit.bumpMap,
      bumpScale: 0.085,
      roughness: 0.93,
      sheen: 0.65,
      sheenColor: new THREE.Color(0xfffaf2),
    })
  );

  const beanieCrownMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(palette.main),
      map: knit.map,
      bumpMap: knit.bumpMap,
      bumpScale: 0.055,
      roughness: 0.92,
      sheen: 0.68,
      sheenColor: new THREE.Color(0xfffaf2),
    })
  );

  const sherpaMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#f8f3e8"),
      map: sherpa.map,
      bumpMap: sherpa.bumpMap,
      bumpScale: 0.085,
      roughness: 0.96,
      sheen: 0.86,
      sheenColor: new THREE.Color(0xfffdf8),
    })
  );

  const stitchMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.stitch),
      roughness: 0.8,
    })
  );

  const woodMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      map: woodTex,
      roughness: 0.58,
      metalness: 0.0,
      clearcoat: 0.14,
      clearcoatRoughness: 0.45,
    })
  );

  const castShadow = !isSoftwareGl;

  // Minimalist Pale Beechwood Tabletop Millinery Stand (elevates hat so ties & earflaps drape cleanly!)
  const standLift = style === "beanie_6panel" ? R * 0.48 : R * 0.88;
  const standGroup = new THREE.Group();
  const baseGeo = bag.geo(new THREE.CylinderGeometry(R * 0.68, R * 0.74, 0.24, 36));
  const baseMesh = new THREE.Mesh(baseGeo, woodMat);
  baseMesh.position.y = 0.12;
  baseMesh.castShadow = castShadow;
  baseMesh.receiveShadow = castShadow;
  standGroup.add(baseMesh);

  const baseRingGeo = bag.geo(new THREE.TorusGeometry(R * 0.68, 0.07, 10, 36));
  baseRingGeo.rotateX(Math.PI / 2);
  const baseRing = new THREE.Mesh(baseRingGeo, woodMat);
  baseRing.position.y = 0.22;
  standGroup.add(baseRing);

  const postH = standLift + H * 0.48;
  const postGeo = bag.geo(new THREE.CylinderGeometry(R * 0.11, R * 0.15, postH, 24));
  const postMesh = new THREE.Mesh(postGeo, woodMat);
  postMesh.position.y = 0.24 + postH * 0.5;
  postMesh.castShadow = castShadow;
  standGroup.add(postMesh);

  const finialGeo = bag.geo(new THREE.SphereGeometry(R * 0.34, 24, 16));
  finialGeo.scale(1, 0.62, 1);
  const finial = new THREE.Mesh(finialGeo, woodMat);
  finial.position.y = 0.24 + postH;
  standGroup.add(finial);
  root.add(standGroup);

  const hatGroup = new THREE.Group();
  hatGroup.position.y = standLift;
  root.add(hatGroup);

  const clothThick = Math.max(0.055, R * 0.025);

  if (style === "sun_hat") {
    const crownBandH = H * 0.62;
    const topR = R * 0.83;

    // 1. Softly Domed Flat Crown + Tapered Side Band (Double-layered thickness!)
    const { outerGeo, innerGeo } = buildThickParametricShell(
      bag,
      (uf, vf) => {
        const theta = uf * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        // vf = 0..0.68 side band, 0.68..1.0 domed top
        if (vf <= 0.72) {
          const t = vf / 0.72;
          const r = THREE.MathUtils.lerp(R, topR, t) + Math.sin(theta * 3) * R * 0.008;
          const y = t * crownBandH;
          return new THREE.Vector3(cosT * r, y, sinT * r);
        } else {
          const t = (vf - 0.72) / 0.28;
          const r = topR * Math.cos(t * Math.PI * 0.5);
          const domeLift = H * 0.14 * Math.sin(t * Math.PI * 0.5);
          return new THREE.Vector3(cosT * r, crownBandH + domeLift, sinT * r);
        }
      },
      56,
      20,
      true,
      clothThick
    );
    const crownMesh = new THREE.Mesh(outerGeo, mainMat);
    crownMesh.castShadow = castShadow;
    crownMesh.receiveShadow = castShadow;
    hatGroup.add(crownMesh);

    const crownLinMesh = new THREE.Mesh(innerGeo, liningMat);
    hatGroup.add(crownLinMesh);

    // Topstitch ring around top crown edge
    const crownStitchPts: THREE.Vector3[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      crownStitchPts.push(new THREE.Vector3(Math.cos(a) * topR * 1.005, crownBandH + 0.02, Math.sin(a) * topR * 1.005));
    }
    addStitchLine(hatGroup, bag, crownStitchPts, stitchMat, R * 0.06, R * 0.011, R * 0.12, true);

    // 2. Thick Double-Layered Flared Brim with Organic Natural Wave & Concentric Topstitching
    const evalBrim = (uf: number, vf: number): THREE.Vector3 => {
      const theta = uf * Math.PI * 2;
      const r = R + vf * brimW;
      // Graceful downward slope + soft organic fabric flop wave
      const wave =
        Math.pow(vf, 1.55) *
        brimW *
        (0.11 * Math.sin(theta * 3 + 0.6) + 0.07 * Math.cos(theta * 2 - 0.4));
      const drop = -Math.pow(vf, 1.12) * brimW * 0.42 + wave;
      return new THREE.Vector3(Math.cos(theta) * r, drop, Math.sin(theta) * r);
    };

    const { outerGeo: brimTop, innerGeo: brimUnder, rimGeo: brimEdge } = buildThickParametricShell(
      bag,
      evalBrim,
      64,
      14,
      true,
      clothThick * 1.15
    );
    const brimTopMesh = new THREE.Mesh(brimTop, mainMat);
    brimTopMesh.castShadow = castShadow;
    brimTopMesh.receiveShadow = castShadow;
    hatGroup.add(brimTopMesh);

    const brimUnderMesh = new THREE.Mesh(brimUnder, liningMat);
    brimUnderMesh.castShadow = castShadow;
    hatGroup.add(brimUnderMesh);

    const brimEdgeMesh = new THREE.Mesh(brimEdge, darkMat);
    hatGroup.add(brimEdgeMesh);

    // 3 concentric topstitch rings along the sun-hat brim!
    for (const ringFrac of [0.28, 0.56, 0.84]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 56; i++) {
        const p = evalBrim(i / 56, ringFrac);
        pts.push(new THREE.Vector3(p.x, p.y + 0.022, p.z));
      }
      addStitchLine(hatGroup, bag, pts, stitchMat, R * 0.055, R * 0.009, R * 0.115, true);
    }

    // 3. Contrast Hatband Ribbon + Neat Stitched Side Bow
    const bandGeo = bag.geo(new THREE.CylinderGeometry(R * 0.975, R * 1.018, crownBandH * 0.24, 52, 1, true));
    const bandMesh = new THREE.Mesh(bandGeo, accentMat);
    bandMesh.position.y = crownBandH * 0.13;
    bandMesh.castShadow = castShadow;
    hatGroup.add(bandMesh);

    // Side bow on hatband
    const bowCenter = new THREE.Vector3(R * 1.02, crownBandH * 0.14, 0);
    const bowKnot = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.18, 0.28, 0.26)), darkMat);
    bowKnot.position.copy(bowCenter);
    hatGroup.add(bowKnot);
    for (const s of [-1, 1]) {
      const loopCurve = new THREE.CatmullRomCurve3([
        bowCenter.clone(),
        bowCenter.clone().add(new THREE.Vector3(0.12, 0.14, s * 0.55)),
        bowCenter.clone().add(new THREE.Vector3(0.06, -0.14, s * 0.55)),
        bowCenter.clone(),
      ]);
      hatGroup.add(
        new THREE.Mesh(bag.geo(new THREE.TubeGeometry(loopCurve, 16, 0.09, 8, false)), accentMat)
      );
    }

    // 4. Soft Draped Cotton Chin Ties hanging cleanly from inside left/right crown-brim seam
    if (includeTies) {
      for (const side of [-1, 1]) {
        const tieCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * R * 0.94, 0.02, 0.08),
          new THREE.Vector3(side * R * 0.88, -standLift * 0.32, 0.22),
          new THREE.Vector3(side * R * 0.65, -standLift * 0.68, 0.35),
          new THREE.Vector3(side * R * 0.32, -standLift * 0.92, 0.42),
        ]);
        const tieGeo = bag.geo(new THREE.TubeGeometry(tieCurve, 22, R * 0.055, 8, false));
        tieGeo.scale(1, 1, 0.42);
        const tieMesh = new THREE.Mesh(tieGeo, accentMat);
        tieMesh.castShadow = castShadow;
        hatGroup.add(tieMesh);
      }
    }
  } else if (style === "beanie_6panel") {
    const domeH = H * 0.84;
    const cuffH = H * 0.34;

    // 1. Plush Multi-Gore Knit Dome with Subtle Recessed Panel Seam Valleys
    const { outerGeo, innerGeo } = buildThickParametricShell(
      bag,
      (uf, vf) => {
        const theta = uf * Math.PI * 2;
        // Subtle recessed gore groove along each panel seam
        const panelPhase = Math.abs(Math.sin(theta * (panels * 0.5)));
        const seamIndent = (1 - Math.pow(panelPhase, 0.35)) * R * 0.026 * Math.sin(vf * Math.PI);
        const rBase = R * Math.cos(vf * Math.PI * 0.5);
        const r = Math.max(0.01, rBase - seamIndent);
        const y = cuffH * 0.45 + domeH * Math.pow(Math.sin(vf * Math.PI * 0.5), 0.92);
        return new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
      },
      64,
      20,
      true,
      clothThick * 1.4
    );
    const domeMesh = new THREE.Mesh(outerGeo, beanieCrownMat);
    domeMesh.castShadow = castShadow;
    domeMesh.receiveShadow = castShadow;
    hatGroup.add(domeMesh);
    hatGroup.add(new THREE.Mesh(innerGeo, liningMat));

    // Topstitch tracks along each gore seam
    for (let p = 0; p < panels; p++) {
      const a = (p / panels) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let i = 1; i <= 10; i++) {
        const vf = i / 11;
        const r = R * Math.cos(vf * Math.PI * 0.5) + 0.015;
        const y = cuffH * 0.45 + domeH * Math.pow(Math.sin(vf * Math.PI * 0.5), 0.92);
        pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
      }
      addStitchLine(hatGroup, bag, pts, stitchMat, R * 0.05, R * 0.009, R * 0.11, false);
    }

    // 2. Thick Fold-Over 2x2 Ribbed Knit Cuff
    const cuffPts: THREE.Vector2[] = [
      new THREE.Vector2(R * 0.94, 0),
      new THREE.Vector2(R * 1.07, 0.02),
      new THREE.Vector2(R * 1.11, cuffH * 0.18),
      new THREE.Vector2(R * 1.10, cuffH * 0.82),
      new THREE.Vector2(R * 1.04, cuffH * 0.98),
      new THREE.Vector2(R * 0.96, cuffH * 0.92),
    ];
    const cuffGeo = bag.geo(new THREE.LatheGeometry(cuffPts, 60));
    const cuffMesh = new THREE.Mesh(cuffGeo, ribKnitMat);
    cuffMesh.castShadow = castShadow;
    cuffMesh.receiveShadow = castShadow;
    hatGroup.add(cuffMesh);

    // Cute tiny folded suede maker's tag stitched on front-right cuff
    const tagGeo = bag.geo(new THREE.BoxGeometry(R * 0.24, cuffH * 0.42, R * 0.06));
    const tagMat = makeTactileMat(bag, "#b58052", "leather", mainBump);
    const tagMesh = new THREE.Mesh(tagGeo, tagMat);
    tagMesh.position.set(R * 0.72, cuffH * 0.28, R * 0.85);
    tagMesh.rotation.y = Math.atan2(0.72, 0.85);
    tagMesh.castShadow = castShadow;
    hatGroup.add(tagMesh);

    // 3. Lush Multi-Tuft Fluffy Yarn Pom-Pom perched on top!
    const pomY = cuffH * 0.45 + domeH + R * 0.24;
    const pomR = R * 0.34;
    const pomCore = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(pomR * 0.82, 18, 14)), ribKnitMat);
    pomCore.position.y = pomY;
    pomCore.castShadow = castShadow;
    hatGroup.add(pomCore);

    const tuftGeo = bag.geo(new THREE.SphereGeometry(pomR * 0.38, 10, 8));
    const tuftCount = 42;
    const tuftInst = new THREE.InstancedMesh(tuftGeo, ribKnitMat, tuftCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < tuftCount; i++) {
      // Fibonacci sphere distribution for lush even yarn puff tufts
      const phi = Math.acos(1 - (2 * (i + 0.5)) / tuftCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const dist = pomR * 0.68;
      dummy.position.set(
        Math.sin(phi) * Math.cos(theta) * dist,
        pomY + Math.cos(phi) * dist,
        Math.sin(phi) * Math.sin(theta) * dist
      );
      const s = 0.8 + ((i * 37) % 10) * 0.04;
      dummy.scale.set(s, s * 0.85, s);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(i, dummy.matrix);
    }
    tuftInst.instanceMatrix.needsUpdate = true;
    tuftInst.castShadow = castShadow;
    hatGroup.add(tuftInst);
  } else if (style === "pixie_bonnet") {
    // Sculpted Vintage Pixie Bonnet: curved hood opening toward +Z, pointed pixie peak at back-top (-Z, +Y)!
    const { outerGeo, innerGeo, rimGeo } = buildThickParametricShell(
      bag,
      (uf, vf) => {
        // uf in [0..1] sweeps around the face arch from left chin (-PI*0.62) over top (0) to right chin (+PI*0.62)
        const archAng = (uf - 0.5) * Math.PI * 1.24;
        const sinA = Math.sin(archAng);
        const cosA = Math.cos(archAng);

        // vf = 0 is face opening (+Z), vf = 1 is back center seam (-Z)
        const faceR = R * 1.04;
        const x = sinA * faceR * Math.cos(vf * Math.PI * 0.48);

        // Iconic vintage pixie peak rises gracefully at back-top when cosA > 0 and vf approaches 1!
        const peakLift = Math.pow(Math.max(0, cosA), 2.2) * Math.pow(vf, 1.35) * H * 0.24;
        const y =
          H * 0.48 +
          cosA * H * 0.52 * (1 - vf * 0.14) +
          peakLift;

        // Depth sweeps smoothly backward to the pointed pixie crest
        const backPush = Math.pow(Math.max(0, cosA), 1.6) * R * 0.34 * vf;
        const z = R * 0.82 - vf * (R * 1.62 + backPush);
        return new THREE.Vector3(x, y, z);
      },
      48,
      20,
      false,
      clothThick * 1.25
    );
    const hoodMesh = new THREE.Mesh(outerGeo, mainMat);
    hoodMesh.castShadow = castShadow;
    hoodMesh.receiveShadow = castShadow;
    hatGroup.add(hoodMesh);
    hatGroup.add(new THREE.Mesh(innerGeo, liningMat));
    hatGroup.add(new THREE.Mesh(rimGeo, darkMat));

    // Thick Folded Contrast Face-Framing Ribbed Cuff around the front arch (vf = 0)
    const cuffPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 32; i++) {
      const archAng = (i / 32 - 0.5) * Math.PI * 1.24;
      const x = Math.sin(archAng) * R * 1.06;
      const y = H * 0.48 + Math.cos(archAng) * H * 0.53;
      const z = R * 0.83;
      cuffPts.push(new THREE.Vector3(x, y, z));
    }
    const faceCuffCurve = new THREE.CatmullRomCurve3(cuffPts);
    const faceCuffGeo = bag.geo(new THREE.TubeGeometry(faceCuffCurve, 44, R * 0.14, 12, false));
    faceCuffGeo.scale(1, 1, 1.22);
    const faceCuffMesh = new THREE.Mesh(faceCuffGeo, ribKnitMat);
    faceCuffMesh.castShadow = castShadow;
    hatGroup.add(faceCuffMesh);

    // Back center seam topstitching running up to the pixie peak
    const backSeamPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const archAng = -Math.PI * 0.48 + t * Math.PI * 0.48;
      const cosA = Math.cos(archAng);
      const y = H * 0.48 + cosA * H * 0.45 + Math.pow(Math.max(0, cosA), 2.2) * H * 0.24;
      const z = R * 0.82 - (R * 1.62 + Math.pow(Math.max(0, cosA), 1.6) * R * 0.34) - 0.03;
      backSeamPts.push(new THREE.Vector3(0, y, z));
    }
    addStitchLine(hatGroup, bag, backSeamPts, stitchMat, R * 0.055, R * 0.01, R * 0.11, false);

    // Soft Draped Cotton Chin Ribbons + Bow beneath the chin
    if (includeTies) {
      const chinCornerL = cuffPts[0];
      const chinCornerR = cuffPts[cuffPts.length - 1];
      const knotPos = new THREE.Vector3(0, chinCornerL.y - standLift * 0.48, chinCornerL.z + 0.15);

      for (const startPt of [chinCornerL, chinCornerR]) {
        const strap = new THREE.CatmullRomCurve3([
          startPt.clone(),
          new THREE.Vector3(startPt.x * 0.65, (startPt.y + knotPos.y) * 0.5, startPt.z + 0.12),
          knotPos.clone(),
        ]);
        const sg = bag.geo(new THREE.TubeGeometry(strap, 18, R * 0.055, 8, false));
        sg.scale(1, 1, 0.48);
        const sm = new THREE.Mesh(sg, accentMat);
        sm.castShadow = castShadow;
        hatGroup.add(sm);
      }

      const bowKnot = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(R * 0.09, 12, 10)), accentMat);
      bowKnot.position.copy(knotPos);
      hatGroup.add(bowKnot);
      for (const s of [-1, 1]) {
        const bLoop = new THREE.CatmullRomCurve3([
          knotPos.clone(),
          knotPos.clone().add(new THREE.Vector3(s * R * 0.38, R * 0.16, 0.1)),
          knotPos.clone().add(new THREE.Vector3(s * R * 0.42, -R * 0.12, 0.12)),
          knotPos.clone(),
        ]);
        hatGroup.add(
          new THREE.Mesh(bag.geo(new THREE.TubeGeometry(bLoop, 16, R * 0.042, 8, false)), accentMat)
        );
        const bTail = new THREE.CatmullRomCurve3([
          knotPos.clone(),
          knotPos.clone().add(new THREE.Vector3(s * R * 0.18, -standLift * 0.28, 0.16)),
          knotPos.clone().add(new THREE.Vector3(s * R * 0.26, -standLift * 0.48, 0.18)),
        ]);
        hatGroup.add(
          new THREE.Mesh(bag.geo(new THREE.TubeGeometry(bTail, 14, R * 0.04, 8, false)), accentMat)
        );
      }
    }
  } else {
    // PILOT / AVIATOR EARFLAP CAP
    const domeH = H * 0.88;

    // 1. Structured Paneled Aviator Dome Crown
    const { outerGeo, innerGeo } = buildThickParametricShell(
      bag,
      (uf, vf) => {
        const theta = uf * Math.PI * 2;
        const panelSeam = (1 - Math.pow(Math.abs(Math.sin(theta * (panels * 0.5))), 0.35)) * R * 0.018 * Math.sin(vf * Math.PI);
        const r = Math.max(0.01, R * Math.cos(vf * Math.PI * 0.5) - panelSeam);
        const y = domeH * Math.pow(Math.sin(vf * Math.PI * 0.5), 0.9);
        return new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
      },
      56,
      18,
      true,
      clothThick * 1.3
    );
    const domeMesh = new THREE.Mesh(outerGeo, mainMat);
    domeMesh.castShadow = castShadow;
    domeMesh.receiveShadow = castShadow;
    hatGroup.add(domeMesh);
    hatGroup.add(new THREE.Mesh(innerGeo, sherpaMat));

    // Crown panel topstitching + leather crown button
    for (let p = 0; p < panels; p++) {
      const a = (p / panels) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let i = 1; i <= 9; i++) {
        const vf = i / 10;
        const r = R * Math.cos(vf * Math.PI * 0.5) + 0.018;
        pts.push(new THREE.Vector3(Math.cos(a) * r, domeH * Math.pow(Math.sin(vf * Math.PI * 0.5), 0.9), Math.sin(a) * r));
      }
      addStitchLine(hatGroup, bag, pts, stitchMat, R * 0.05, R * 0.009, R * 0.11, false);
    }
    const topBtn = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(R * 0.12, R * 0.13, 0.14, 18)), darkMat);
    topBtn.position.y = domeH + 0.04;
    hatGroup.add(topBtn);

    // 2. Curved Stiffened Front Visor Bill (+Z front)
    const evalVisor = (uf: number, vf: number): THREE.Vector3 => {
      const ang = (uf - 0.5) * Math.PI * 0.78;
      const billLen = brimW * 0.95 * Math.pow(Math.cos(ang * 0.95), 0.7);
      const r = R * 0.96 + vf * billLen;
      const archY = Math.cos(ang * 1.1) * R * 0.12 * vf - vf * billLen * 0.18;
      return new THREE.Vector3(Math.sin(ang) * r, 0.04 + archY, Math.cos(ang) * r);
    };
    const { outerGeo: visTop, innerGeo: visBot, rimGeo: visRim } = buildThickParametricShell(
      bag,
      evalVisor,
      30,
      10,
      false,
      clothThick * 1.45
    );
    const visMesh = new THREE.Mesh(visTop, darkMat);
    visMesh.castShadow = castShadow;
    hatGroup.add(visMesh);
    hatGroup.add(new THREE.Mesh(visBot, accentMat));
    hatGroup.add(new THREE.Mesh(visRim, darkMat));

    // Plush Fold-Up Sherpa Forehead Trim above the visor
    const forePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) {
      const ang = (i / 20 - 0.5) * Math.PI * 0.76;
      forePts.push(new THREE.Vector3(Math.sin(ang) * R * 1.04, H * 0.16, Math.cos(ang) * R * 1.04));
    }
    const foreGeo = bag.geo(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(forePts), 28, H * 0.13, 10, false)
    );
    const foreMesh = new THREE.Mesh(foreGeo, sherpaMat);
    foreMesh.castShadow = castShadow;
    hatGroup.add(foreMesh);

    // 3. Twin Contoured Sherpa-Lined Earflaps (+X and -X) + Braided Cords & Yarn Tassels
    const flapH = H * 0.56;
    const flapW = R * 0.74;
    const flapShape = new THREE.Shape();
    flapShape.moveTo(-flapW * 0.5, 0);
    flapShape.lineTo(flapW * 0.5, 0);
    flapShape.quadraticCurveTo(flapW * 0.44, -flapH * 0.85, 0, -flapH);
    flapShape.quadraticCurveTo(-flapW * 0.44, -flapH * 0.85, -flapW * 0.5, 0);

    const flapOuterGeo = bag.geo(
      new THREE.ExtrudeGeometry(flapShape, {
        depth: clothThick * 1.1,
        bevelEnabled: true,
        bevelThickness: clothThick * 0.4,
        bevelSize: clothThick * 0.35,
        bevelSegments: 3,
      })
    );
    const flapInnerGeo = bag.geo(
      new THREE.ExtrudeGeometry(flapShape, {
        depth: clothThick * 1.5,
        bevelEnabled: true,
        bevelThickness: clothThick * 0.55,
        bevelSize: clothThick * 0.5,
        bevelSegments: 3,
      })
    );

    for (const side of [-1, 1]) {
      const flapGroup = new THREE.Group();
      flapGroup.position.set(side * R * 0.99, 0.06, -R * 0.06);
      flapGroup.rotation.y = side * Math.PI * 0.5;
      // Gentle natural drape slightly inward beneath the ear
      flapGroup.rotation.x = 0.09;

      const outerFlap = new THREE.Mesh(flapOuterGeo, mainMat);
      outerFlap.castShadow = castShadow;
      flapGroup.add(outerFlap);

      const sherpaLining = new THREE.Mesh(flapInnerGeo, sherpaMat);
      sherpaLining.position.z = -clothThick * 1.25;
      sherpaLining.scale.set(0.95, 0.96, 1);
      flapGroup.add(sherpaLining);

      // Braided tie cord + little tassel hanging from earflap tip
      if (includeTies) {
        const cordCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, -flapH, 0),
          new THREE.Vector3(0.05 * side, -flapH - standLift * 0.22, -0.06),
          new THREE.Vector3(0.12 * side, -flapH - standLift * 0.42, -0.14),
        ]);
        flapGroup.add(
          new THREE.Mesh(bag.geo(new THREE.TubeGeometry(cordCurve, 14, R * 0.036, 7, false)), accentMat)
        );
        const tassel = new THREE.Mesh(
          bag.geo(new THREE.ConeGeometry(R * 0.09, R * 0.24, 12)),
          sherpaMat
        );
        tassel.position.set(0.12 * side, -flapH - standLift * 0.48, -0.14);
        flapGroup.add(tassel);
      }

      hatGroup.add(flapGroup);
    }
  }

  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());

  return {
    group: root,
    boundingRadius: Math.max(3.2, sphere.radius),
    center,
    dispose: () => bag.dispose(),
  };
}

// ============================================================================
// 3. REALISTIC PLUMP HEIRLOOM PADDED QUILT (100% PARITY WITH ACTIVE QUILT DESIGN)
// ============================================================================
function buildFinishedQuilt(
  fitting: BuiltFitting,
  materialPreset: MaterialPreset,
  maxAniso: number,
  isSoftwareGl: boolean
): FinishedProductResult {
  const bag = new ResourceBag();
  const root = new THREE.Group();
  root.name = "Finished_Heirloom_Quilt";

  const params = fitting.params;
  const worldScale = params.unit === "mm" ? 1 / 25.4 : 1.0;
  const palette = QUILT_PALETTES.find((p) => p.id === params.quiltPalette) ?? QUILT_PALETTES[0];

  // Extract actual 3D XZ bounds & exact patchwork polygons from fitting.pieces!
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const patchworkFaces: Array<{ pts: Array<{ x: number; z: number }>; color: string }> = [];

  for (const piece of fitting.pieces) {
    for (const face of piece.faces) {
      if (face.verts3D.length < 3) continue;
      const pts: Array<{ x: number; z: number }> = [];
      for (const v of face.verts3D) {
        const wx = v.x * worldScale;
        const wz = v.z * worldScale;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wz < minZ) minZ = wz;
        if (wz > maxZ) maxZ = wz;
        pts.push({ x: wx, z: wz });
      }
      patchworkFaces.push({ pts, color: face.fillColor ?? palette.background });
    }
  }

  if (!isFinite(minX)) {
    minX = -18;
    maxX = 18;
    minZ = -24;
    maxZ = 24;
  }

  const quiltW = Math.max(8, maxX - minX);
  const quiltH = Math.max(8, maxZ - minZ);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  // 1. Bake crisp 1024x1024 Patchwork Albedo Canvas + Matching Diamond-Quilt Puff Bump Canvas
  const texSize = 1024;
  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = texSize;
  albedoCanvas.height = texSize;
  const actx = albedoCanvas.getContext("2d")!;

  actx.fillStyle = palette.outerBorder;
  actx.fillRect(0, 0, texSize, texSize);

  const toCanvasX = (wx: number) => ((wx - minX) / quiltW) * texSize;
  const toCanvasY = (wz: number) => ((wz - minZ) / quiltH) * texSize;

  // Draw every exact patchwork polygon from the active quilt design & borders!
  for (const pf of patchworkFaces) {
    actx.beginPath();
    for (let i = 0; i < pf.pts.length; i++) {
      const px = toCanvasX(pf.pts[i].x);
      const py = toCanvasY(pf.pts[i].z);
      if (i === 0) actx.moveTo(px, py);
      else actx.lineTo(px, py);
    }
    actx.closePath();
    actx.fillStyle = pf.color;
    actx.fill();
    // Whisper-subtle piecing seam shadow between adjacent fabric patches
    actx.strokeStyle = "rgba(30, 26, 22, 0.11)";
    actx.lineWidth = 1.25;
    actx.stroke();
  }

  // Subtle woven cotton micro-texture overlay on albedo
  actx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  actx.lineWidth = 1;
  for (let i = 0; i < texSize; i += 6) {
    actx.beginPath();
    actx.moveTo(i, 0);
    actx.lineTo(i, texSize);
    actx.stroke();
    actx.beginPath();
    actx.moveTo(0, i);
    actx.lineTo(texSize, i);
    actx.stroke();
  }

  // Fine dashed cream diamond quilting topstitches across the entire quilt top!
  const diamondStep = 56;
  actx.save();
  actx.strokeStyle = "rgba(255, 250, 242, 0.34)";
  actx.lineWidth = 1.3;
  actx.setLineDash([5, 5]);
  for (let offset = -texSize; offset <= texSize * 2; offset += diamondStep) {
    actx.beginPath();
    actx.moveTo(offset, 0);
    actx.lineTo(offset + texSize, texSize);
    actx.stroke();

    actx.beginPath();
    actx.moveTo(offset, 0);
    actx.lineTo(offset - texSize, texSize);
    actx.stroke();
  }
  actx.restore();

  // Matching Linear Bump Map: raised pillowy quilted diamonds + recessed quilted stitch valleys + cotton grain
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bctx = bumpCanvas.getContext("2d")!;
  const bImg = bctx.createImageData(512, 512);
  const freq = (Math.PI * 2 * 512) / (diamondStep * 0.5);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const u = (x + y) / 512;
      const v = (x - y) / 512;
      // Soft pillowy diamond tuft height: high in diamond center, sunken along stitch lines
      const puffA = Math.abs(Math.sin(u * freq * 0.5));
      const puffB = Math.abs(Math.sin(v * freq * 0.5));
      const puff = Math.pow(puffA * puffB, 0.55);
      // Fine cotton weave tooth
      const weave = ((x >> 1) + (y >> 1)) % 2 === 0 ? 10 : -10;
      const val = Math.max(0, Math.min(255, Math.floor(42 + puff * 200 + weave)));
      const idx = (y * 512 + x) * 4;
      bImg.data[idx] = val;
      bImg.data[idx + 1] = val;
      bImg.data[idx + 2] = val;
      bImg.data[idx + 3] = 255;
    }
  }
  bctx.putImageData(bImg, 0, 0);

  const quiltMap = bag.tex(new THREE.CanvasTexture(albedoCanvas));
  quiltMap.colorSpace = THREE.SRGBColorSpace;
  quiltMap.anisotropy = maxAniso;
  quiltMap.needsUpdate = true;

  const quiltBump = bag.tex(new THREE.CanvasTexture(bumpCanvas));
  quiltBump.anisotropy = maxAniso;
  quiltBump.needsUpdate = true;

  const quiltTopMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      map: quiltMap,
      bumpMap: quiltBump,
      bumpScale: materialPreset === "linen" ? 0.14 : 0.11,
      roughness: materialPreset === "linen" ? 0.93 : 0.89,
      metalness: 0.0,
      sheen: 0.52,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0xfffaf2),
    })
  );

  const fabricBump = bag.tex(createProceduralBumpTexture(materialPreset, maxAniso));
  const backingMat = makeTactileMat(bag, palette.background, materialPreset, fabricBump, {
    roughness: 0.92,
  });
  const bindingMat = makeTactileMat(bag, palette.outerBorder, materialPreset, fabricBump, {
    roughness: 0.86,
  });

  // 2. High-Resolution 3D Pillowy Lofted Quilt Blanket Slab
  const segX = 64;
  const segZ = Math.max(48, Math.min(84, Math.round((quiltH / quiltW) * 64)));
  const battingLoft = Math.max(0.32, Math.min(0.85, Math.min(quiltW, quiltH) * 0.016));
  const diamondCountX = Math.max(6, Math.round(quiltW / 3.2));
  const diamondCountZ = Math.max(6, Math.round(quiltH / 3.2));

  // Soft natural blanket undulation + plump quilted puff displacement
  const evalQuiltY = (u: number, v: number, isTop: boolean): number => {
    const edgeDist = Math.min(u, 1 - u, v, 1 - v);
    const edgePinch = Math.min(1, edgeDist * 18); // smoothly tapers batting toward bound edges
    const du = u * diamondCountX;
    const dv = v * diamondCountZ;
    const puff =
      Math.abs(Math.sin((du + dv) * Math.PI)) * Math.abs(Math.sin((du - dv) * Math.PI));
    // Gentle organic blanket drape wave so it doesn't look like a rigid plank
    const drape =
      Math.sin(u * Math.PI * 1.8 + 0.4) * Math.sin(v * Math.PI * 1.4 + 0.2) * battingLoft * 0.26;
    const baseY = battingLoft * 0.42 + drape * edgePinch;
    if (isTop) {
      return baseY + battingLoft * (0.48 + 0.44 * Math.pow(puff, 0.7)) * edgePinch + battingLoft * 0.14;
    }
    return Math.max(0.02, baseY - battingLoft * 0.34 * edgePinch);
  };

  const buildQuiltSurface = (isTop: boolean): THREE.BufferGeometry => {
    const cols = segX + 1;
    const rows = segZ + 1;
    const pos = new Float32Array(cols * rows * 3);
    const uvs = new Float32Array(cols * rows * 2);
    const idx: number[] = [];

    for (let iz = 0; iz <= segZ; iz++) {
      const v = iz / segZ;
      const wz = minZ + v * quiltH - cz;
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const wx = minX + u * quiltW - cx;
        const wy = evalQuiltY(u, v, isTop);
        const p = iz * cols + ix;
        pos[p * 3] = wx;
        pos[p * 3 + 1] = wy;
        pos[p * 3 + 2] = wz;
        uvs[p * 2] = u;
        // Canvas Y=0 is minZ, Three.js CanvasTexture flipY=true maps UV v=1 to canvas Y=0
        uvs[p * 2 + 1] = 1 - v;
      }
    }

    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * cols + ix;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (isTop) idx.push(a, c, b, b, c, d);
        else idx.push(a, b, c, b, d, c);
      }
    }

    const geo = bag.geo(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  const castShadow = !isSoftwareGl;
  const topMesh = new THREE.Mesh(buildQuiltSurface(true), quiltTopMat);
  topMesh.castShadow = castShadow;
  topMesh.receiveShadow = castShadow;
  root.add(topMesh);

  const botMesh = new THREE.Mesh(buildQuiltSurface(false), backingMat);
  botMesh.receiveShadow = castShadow;
  root.add(botMesh);

  // 3. Smooth Rolled Mitered Fabric Binding wrapping all 4 edges cleanly!
  const hw = quiltW * 0.5;
  const hh = quiltH * 0.5;
  const bindY = battingLoft * 0.48;
  const bindR = battingLoft * 0.44;
  const corners = [
    new THREE.Vector3(-hw, bindY, -hh),
    new THREE.Vector3(hw, bindY, -hh),
    new THREE.Vector3(hw, bindY, hh),
    new THREE.Vector3(-hw, bindY, hh),
  ];

  // Build 4 mitered edge binding tubes + rounded corner caps so corners stay sharp & tailored
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const edgeCurve = new THREE.LineCurve3(a, b);
    const edgeGeo = bag.geo(new THREE.TubeGeometry(edgeCurve, 12, bindR, 12, false));
    const edgeMesh = new THREE.Mesh(edgeGeo, bindingMat);
    edgeMesh.castShadow = castShadow;
    edgeMesh.receiveShadow = castShadow;
    root.add(edgeMesh);

    const cornerCap = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(bindR, 12, 10)), bindingMat);
    cornerCap.position.copy(a);
    root.add(cornerCap);
  }

  // Re-center quilt at fitting.modelCenter3D X/Z so framing matches identically
  root.position.set(cx, 0, cz);

  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());

  return {
    group: root,
    boundingRadius: Math.max(8, sphere.radius),
    center,
    dispose: () => bag.dispose(),
  };
}

/**
 * Builds a realistic, multi-part Finished Product Showcase 3D model for sewing & clothing items
 * (matched pair of Baby Shoes with outsole/welt/lining/laces/fringe/sherpa, Baby Hats on a
 * minimalist beechwood stand with double-layered brims/ribbed knit/pom-pom/chin-ties, and
 * plump diamond-quilted Heirloom Quilts with rolled mitered binding).
 *
 * Returns `null` for non-sewing categories (HVAC, Tabletop, Crochet, Papercraft) so Viewport3D
 * renders their enhanced smooth-shaded Finished mode without duplicating geometry.
 */
export function buildFinishedProductGroup(
  fitting: BuiltFitting,
  materialPreset: MaterialPreset,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): FinishedProductResult | null {
  const type = fitting.params.fittingType;
  if (type === "sewing_baby_shoe") {
    return buildFinishedBabyShoes(fitting, materialPreset, maxAnisotropy, isSoftwareGl);
  }
  if (type === "sewing_baby_hat") {
    return buildFinishedBabyHat(fitting, materialPreset, maxAnisotropy, isSoftwareGl);
  }
  if (type === "sewing_quilt") {
    return buildFinishedQuilt(fitting, materialPreset, maxAnisotropy, isSoftwareGl);
  }
  if (
    type === "sewing_dice_pillow" ||
    type === "papercraft_dice" ||
    type === "crochet_dice"
  ) {
    return buildFinishedDiceModel(fitting, materialPreset, maxAnisotropy, isSoftwareGl);
  }
  if (type === "crochet_character") {
    return buildFinishedFuturamaFigure(fitting, materialPreset, maxAnisotropy, isSoftwareGl);
  }
  return null;
}
