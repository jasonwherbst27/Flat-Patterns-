import {
  CrochetCharacterId,
  CrochetPartPattern,
  CrochetPatternDocument,
  CrochetRoundStep,
  CrochetTerminology,
  CrochetYarnRequirement,
  DevelopmentMethod,
  FittingParams,
  FoldFace,
  MotionGuideOverlay,
  PatternPiece,
  Vec3,
} from "../types/fitting";
import {
  add3,
  computeUnfoldAngle,
  cross3,
  dot3,
  faceNormal,
  len3,
  norm3,
  scale3,
  sub3,
  v3,
} from "./geometryMath";
import {
  CROCHET_CHARACTERS,
  CROCHET_YARN_WEIGHTS,
  CrochetYarnWeightSpec,
} from "./presets";

export interface CrochetGeneratorOutput {
  method: DevelopmentMethod;
  title: string;
  pieces: PatternPiece[];
  motionGuide: MotionGuideOverlay;
  crochetPattern: CrochetPatternDocument;
}

// ============================================================================
// HIGH-DETAIL 3D AMIGURUMI SCULPTING ENGINE (Plush Shells + Curved Tubes)
// ============================================================================

function ensureOutward(verts: Vec3[], refInside: Vec3): Vec3[] {
  const n = faceNormal(verts);
  const c = scale3(
    verts.reduce((acc, p) => add3(acc, p), v3(0, 0, 0)),
    1 / verts.length
  );
  if (dot3(n, sub3(c, refInside)) < 0) {
    return [...verts].reverse();
  }
  return verts;
}

function makeChildFace(
  id: number,
  parentFace: FoldFace,
  verts3D: Vec3[],
  hingeA: Vec3,
  hingeB: Vec3,
  isSmooth: boolean,
  fillColor?: string,
  etchSegments3D?: Array<[Vec3, Vec3]>
): FoldFace {
  const pNorm = faceNormal(parentFace.verts3D);
  const cNorm = faceNormal(verts3D);
  const unfoldAngle = computeUnfoldAngle(pNorm, cNorm, hingeA, hingeB);
  return {
    id,
    verts3D,
    parentId: parentFace.id,
    hingeA,
    hingeB,
    unfoldAngle,
    foldKind: isSmooth ? "roll" : unfoldAngle >= 0 ? "mountain" : "valley",
    fillColor,
    etchSegments3D,
  };
}

function emptyPiece(
  id: string,
  name: string,
  subtitle: string,
  faces: FoldFace[],
  explodeDir: Vec3,
  explodeDistance: number
): PatternPiece {
  return {
    id,
    name,
    subtitle,
    faces,
    explodeDir,
    explodeDistance,
    flatOffset: { x: 0, y: 0 },
    lines2D: [],
    outlinePolygons2D: [],
    bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    area: 0,
    labelPos2D: { x: 0, y: 0 },
  };
}

interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  ox?: number;
  oz?: number;
  color: string;
}

/**
 * Builds a smooth hinged amigurumi loft shell (heads, torsos, boots, domes, hats).
 * Optional `colorAt(bandIdx, sideIdx, sides, angleRad)` allows crisp color-blocked
 * hairlines, shirt fronts, vertical stripes, or eyelids directly on high-res shells.
 */
function buildAmigurumiLoft(opts: {
  id: string;
  name: string;
  subtitle: string;
  rings: LoftRing[];
  sides?: number;
  explodeDir: Vec3;
  explodeDistance: number;
  capTopColor?: string;
  capBottomColor?: string;
  axis?: "y" | "z" | "x";
  colorAt?: (bandIdx: number, sideIdx: number, sides: number, angleRad: number) => string;
}): PatternPiece {
  const sides = Math.max(6, opts.sides ?? 12);
  const rings = opts.rings;
  const ringPts: Vec3[][] = [];

  for (const r of rings) {
    const ox = r.ox ?? 0;
    const oz = r.oz ?? 0;
    const rx = Math.max(0.015, r.rx);
    const rz = Math.max(0.015, r.rz);
    const pts: Vec3[] = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      if (opts.axis === "z") {
        pts.push(v3(ox + Math.sin(a) * rx, oz + Math.cos(a) * rz, r.y));
      } else if (opts.axis === "x") {
        pts.push(v3(r.y, oz + Math.cos(a) * rz, ox + Math.sin(a) * rx));
      } else {
        pts.push(v3(ox + Math.sin(a) * rx, r.y, oz + Math.cos(a) * rz));
      }
    }
    ringPts.push(pts);
  }

  const bandCount = rings.length - 1;
  const spineBand = Math.floor(bandCount / 2);
  const faces: FoldFace[] = [];
  let fid = 0;

  const bandCenter = (b: number): Vec3 => {
    const r0 = rings[b];
    const r1 = rings[b + 1];
    const mx = 0.5 * ((r0.ox ?? 0) + (r1.ox ?? 0));
    const my = 0.5 * (r0.y + r1.y);
    const mz = 0.5 * ((r0.oz ?? 0) + (r1.oz ?? 0));
    if (opts.axis === "z") return v3(mx, mz, my);
    if (opts.axis === "x") return v3(my, mz, mx);
    return v3(mx, my, mz);
  };

  const resolveColor = (b: number, s: number): string => {
    if (opts.colorAt) {
      const aMid = ((s + 0.5) / sides) * Math.PI * 2;
      return opts.colorAt(b, s, sides, aMid);
    }
    return rings[b].color;
  };

  const spineFaces: FoldFace[] = [];
  const spineCenter = bandCenter(spineBand);
  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    const b0 = ringPts[spineBand][s];
    const b1 = ringPts[spineBand][sn];
    const t1 = ringPts[spineBand + 1][sn];
    const t0 = ringPts[spineBand + 1][s];
    const verts = ensureOutward([b0, b1, t1, t0], spineCenter);
    const col = resolveColor(spineBand, s);

    if (s === 0) {
      const root: FoldFace = {
        id: fid++,
        verts3D: verts,
        parentId: null,
        unfoldAngle: 0,
        foldKind: "roll",
        fillColor: col,
      };
      faces.push(root);
      spineFaces.push(root);
    } else {
      const child = makeChildFace(fid++, spineFaces[s - 1], verts, b0, t0, true, col);
      faces.push(child);
      spineFaces.push(child);
    }
  }

  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    let parent = spineFaces[s];
    for (let b = spineBand + 1; b < bandCount; b++) {
      const b0 = ringPts[b][s];
      const b1 = ringPts[b][sn];
      const t1 = ringPts[b + 1][sn];
      const t0 = ringPts[b + 1][s];
      const verts = ensureOutward([b0, b1, t1, t0], bandCenter(b));
      const child = makeChildFace(fid++, parent, verts, b0, b1, true, resolveColor(b, s));
      faces.push(child);
      parent = child;
    }

    if (opts.capTopColor && rings.length >= 2) {
      const topR = rings[rings.length - 1];
      const apex =
        opts.axis === "z"
          ? v3(topR.ox ?? 0, topR.oz ?? 0, topR.y)
          : opts.axis === "x"
            ? v3(topR.y, topR.oz ?? 0, topR.ox ?? 0)
            : v3(topR.ox ?? 0, topR.y, topR.oz ?? 0);
      const t0 = ringPts[rings.length - 1][s];
      const t1 = ringPts[rings.length - 1][sn];
      const verts = ensureOutward([t0, t1, apex], bandCenter(bandCount - 1));
      const cap = makeChildFace(fid++, parent, verts, t0, t1, true, opts.capTopColor);
      faces.push(cap);
    }
  }

  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    let parent = spineFaces[s];
    for (let b = spineBand - 1; b >= 0; b--) {
      const b0 = ringPts[b][s];
      const b1 = ringPts[b][sn];
      const t1 = ringPts[b + 1][sn];
      const t0 = ringPts[b + 1][s];
      const verts = ensureOutward([b0, b1, t1, t0], bandCenter(b));
      const child = makeChildFace(fid++, parent, verts, t0, t1, true, resolveColor(b, s));
      faces.push(child);
      parent = child;
    }

    if (opts.capBottomColor && rings.length >= 2) {
      const botR = rings[0];
      const apex =
        opts.axis === "z"
          ? v3(botR.ox ?? 0, botR.oz ?? 0, botR.y)
          : opts.axis === "x"
            ? v3(botR.y, botR.oz ?? 0, botR.ox ?? 0)
            : v3(botR.ox ?? 0, botR.y, botR.oz ?? 0);
      const b0 = ringPts[0][s];
      const b1 = ringPts[0][sn];
      const verts = ensureOutward([b1, b0, apex], bandCenter(0));
      const cap = makeChildFace(fid++, parent, verts, b0, b1, true, opts.capBottomColor);
      faces.push(cap);
    }
  }

  return emptyPiece(opts.id, opts.name, opts.subtitle, faces, opts.explodeDir, opts.explodeDistance);
}

interface TubeNode {
  pos: Vec3;
  rx: number;
  ry?: number;
  color: string;
}

/**
 * Sweeps a smooth elliptical cross-section along an arbitrary 3D curved spine using
 * a twist-free parallel-transport frame. Enables posed bent arms, curling tentacles,
 * arched ponytails, dreadlocks, hair horns, eyebrows, smiles, claws, and spectacles!
 */
function buildCurvedTube(opts: {
  id: string;
  name: string;
  subtitle: string;
  nodes: TubeNode[];
  sides?: number;
  explodeDir: Vec3;
  explodeDistance: number;
  capStartColor?: string;
  capEndColor?: string;
}): PatternPiece {
  const nodes = opts.nodes;
  const sides = Math.max(6, opts.sides ?? 8);
  const ringPts: Vec3[][] = [];

  // Compute tangents & twist-free orthonormal frames (T, N, B)
  const tangents: Vec3[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const prev = nodes[Math.max(0, i - 1)].pos;
    const next = nodes[Math.min(nodes.length - 1, i + 1)].pos;
    const d = sub3(next, prev);
    tangents.push(len3(d) > 1e-6 ? norm3(d) : v3(0, 1, 0));
  }

  // Initial normal perpendicular to tangents[0]
  const t0 = tangents[0];
  const refUp = Math.abs(t0.y) < 0.85 ? v3(0, 1, 0) : v3(0, 0, 1);
  let curB = norm3(cross3(t0, refUp));
  let curN = norm3(cross3(curB, t0));

  for (let i = 0; i < nodes.length; i++) {
    const ti = tangents[i];
    if (i > 0) {
      // Parallel transport curN perpendicular to new tangent ti
      const proj = sub3(curN, scale3(ti, dot3(curN, ti)));
      if (len3(proj) > 1e-5) {
        curN = norm3(proj);
      }
      curB = norm3(cross3(ti, curN));
      curN = norm3(cross3(curB, ti));
    }
    const rx = Math.max(0.01, nodes[i].rx);
    const ry = Math.max(0.01, nodes[i].ry ?? rx);
    const pts: Vec3[] = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const offset = add3(scale3(curN, Math.cos(a) * rx), scale3(curB, Math.sin(a) * ry));
      pts.push(add3(nodes[i].pos, offset));
    }
    ringPts.push(pts);
  }

  const bandCount = nodes.length - 1;
  const spineBand = Math.floor(bandCount / 2);
  const faces: FoldFace[] = [];
  let fid = 0;

  const midPos = (b: number): Vec3 =>
    scale3(add3(nodes[b].pos, nodes[b + 1].pos), 0.5);

  const spineFaces: FoldFace[] = [];
  const spineCenter = midPos(spineBand);
  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    const b0 = ringPts[spineBand][s];
    const b1 = ringPts[spineBand][sn];
    const p1 = ringPts[spineBand + 1][sn];
    const p0 = ringPts[spineBand + 1][s];
    const verts = ensureOutward([b0, b1, p1, p0], spineCenter);
    const col = nodes[spineBand].color;
    if (s === 0) {
      const root: FoldFace = {
        id: fid++,
        verts3D: verts,
        parentId: null,
        unfoldAngle: 0,
        foldKind: "roll",
        fillColor: col,
      };
      faces.push(root);
      spineFaces.push(root);
    } else {
      const ch = makeChildFace(fid++, spineFaces[s - 1], verts, b0, p0, true, col);
      faces.push(ch);
      spineFaces.push(ch);
    }
  }

  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    let parent = spineFaces[s];
    for (let b = spineBand + 1; b < bandCount; b++) {
      const b0 = ringPts[b][s];
      const b1 = ringPts[b][sn];
      const p1 = ringPts[b + 1][sn];
      const p0 = ringPts[b + 1][s];
      const verts = ensureOutward([b0, b1, p1, p0], midPos(b));
      const ch = makeChildFace(fid++, parent, verts, b0, b1, true, nodes[b].color);
      faces.push(ch);
      parent = ch;
    }
    if (opts.capEndColor) {
      const endPos = nodes[nodes.length - 1].pos;
      const e0 = ringPts[nodes.length - 1][s];
      const e1 = ringPts[nodes.length - 1][sn];
      const verts = ensureOutward([e0, e1, endPos], midPos(bandCount - 1));
      faces.push(makeChildFace(fid++, parent, verts, e0, e1, true, opts.capEndColor));
    }
  }

  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    let parent = spineFaces[s];
    for (let b = spineBand - 1; b >= 0; b--) {
      const b0 = ringPts[b][s];
      const b1 = ringPts[b][sn];
      const p1 = ringPts[b + 1][sn];
      const p0 = ringPts[b + 1][s];
      const verts = ensureOutward([b0, b1, p1, p0], midPos(b));
      const ch = makeChildFace(fid++, parent, verts, p0, p1, true, nodes[b].color);
      faces.push(ch);
      parent = ch;
    }
    if (opts.capStartColor) {
      const startPos = nodes[0].pos;
      const s0 = ringPts[0][s];
      const s1 = ringPts[0][sn];
      const verts = ensureOutward([s1, s0, startPos], midPos(0));
      faces.push(makeChildFace(fid++, parent, verts, s0, s1, true, opts.capStartColor));
    }
  }

  return emptyPiece(opts.id, opts.name, opts.subtitle, faces, opts.explodeDir, opts.explodeDistance);
}

/** Builds a smooth 3D sculpted ellipsoid (eyeballs, eyelids, noses, ears, knobs, cheeks, shoes) */
function buildEllipsoid(opts: {
  id: string;
  name: string;
  subtitle: string;
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rz: number;
  color: string;
  topColor?: string;
  topThreshold?: number;
  sides?: number;
  bands?: number;
  explodeDir: Vec3;
  explodeDistance: number;
  axis?: "y" | "z" | "x";
}): PatternPiece {
  const bands = opts.bands ?? 5;
  const rings: LoftRing[] = [];
  const axis = opts.axis ?? "y";
  for (let i = 0; i <= bands; i++) {
    const f = i / bands;
    const phi = -Math.PI * 0.44 + f * Math.PI * 0.88;
    const rScale = Math.max(0.2, Math.cos(phi));
    const hOff = Math.sin(phi);
    const col =
      opts.topColor && f >= (opts.topThreshold ?? 0.55) ? opts.topColor : opts.color;
    if (axis === "z") {
      rings.push({
        y: opts.cz + hOff * opts.rz,
        rx: opts.rx * rScale,
        rz: opts.ry * rScale,
        ox: opts.cx,
        oz: opts.cy,
        color: col,
      });
    } else if (axis === "x") {
      rings.push({
        y: opts.cx + hOff * opts.rx,
        rx: opts.rz * rScale,
        rz: opts.ry * rScale,
        ox: opts.cz,
        oz: opts.cy,
        color: col,
      });
    } else {
      rings.push({
        y: opts.cy + hOff * opts.ry,
        rx: opts.rx * rScale,
        rz: opts.rz * rScale,
        ox: opts.cx,
        oz: opts.cz,
        color: col,
      });
    }
  }
  return buildAmigurumiLoft({
    id: opts.id,
    name: opts.name,
    subtitle: opts.subtitle,
    rings,
    sides: opts.sides ?? 8,
    explodeDir: opts.explodeDir,
    explodeDistance: opts.explodeDistance,
    capTopColor: opts.topColor ?? opts.color,
    capBottomColor: opts.color,
    axis,
  });
}

/** Generates spherical dome/ball ring stack for high-resolution sculpted heads */
function makeSphereRings(
  yBottom: number,
  height: number,
  radiusX: number,
  radiusZ: number,
  bands: number,
  colorAtFrac: (frac: number) => string,
  ox = 0,
  oz = 0,
  jawTaper = 1.0
): LoftRing[] {
  const rings: LoftRing[] = [];
  for (let i = 0; i <= bands; i++) {
    const f = i / bands;
    const phi = -Math.PI * 0.44 + f * Math.PI * 0.88;
    const baseScale = Math.max(0.22, Math.cos(phi));
    const taper = f < 0.45 ? 1 - (1 - jawTaper) * (1 - f / 0.45) : 1;
    rings.push({
      y: yBottom + f * height,
      rx: radiusX * baseScale * taper,
      rz: radiusZ * baseScale * (0.96 + 0.04 * taper),
      ox,
      oz,
      color: colorAtFrac(f),
    });
  }
  return rings;
}

/** Curved open-front coat, cape, bob hair, or jacket shell wrapping around -Z and sides */
function buildCurvedShell(opts: {
  id: string;
  name: string;
  subtitle: string;
  yTop: number;
  yBot: number;
  topRadiusX: number;
  topRadiusZ?: number;
  botRadiusX: number;
  botRadiusZ?: number;
  arcDeg: number;
  centerAngleRad?: number; // default Math.PI (-Z back)
  color: string;
  trimColor?: string;
  rows?: number;
  segs?: number;
  explodeDir: Vec3;
  explodeDistance: number;
}): PatternPiece {
  const segs = opts.segs ?? 10;
  const rows = opts.rows ?? 4;
  const halfArc = ((opts.arcDeg * Math.PI) / 180) * 0.5;
  const centerAng = opts.centerAngleRad ?? Math.PI;
  const topRZ = opts.topRadiusZ ?? opts.topRadiusX;
  const botRZ = opts.botRadiusZ ?? opts.botRadiusX;
  const grid: Vec3[][] = [];

  for (let r = 0; r <= rows; r++) {
    const f = r / rows;
    const y = opts.yTop + (opts.yBot - opts.yTop) * f;
    const rx = opts.topRadiusX + (opts.botRadiusX - opts.topRadiusX) * f;
    const rz = topRZ + (botRZ - topRZ) * f;
    const rowPts: Vec3[] = [];
    for (let s = 0; s <= segs; s++) {
      const a = centerAng - halfArc + (s / segs) * (halfArc * 2);
      rowPts.push(v3(Math.sin(a) * rx, y, Math.cos(a) * rz));
    }
    grid.push(rowPts);
  }

  const faces: FoldFace[] = [];
  const topRowFaces: FoldFace[] = [];
  let fid = 0;
  const refIn = v3(0, (opts.yTop + opts.yBot) * 0.5, 0);

  for (let s = 0; s < segs; s++) {
    const t0 = grid[0][s];
    const t1 = grid[0][s + 1];
    const b1 = grid[1][s + 1];
    const b0 = grid[1][s];
    const verts = ensureOutward([b0, b1, t1, t0], refIn);
    if (s === 0) {
      const root: FoldFace = {
        id: fid++,
        verts3D: verts,
        parentId: null,
        unfoldAngle: 0,
        foldKind: "roll",
        fillColor: opts.color,
      };
      faces.push(root);
      topRowFaces.push(root);
    } else {
      const ch = makeChildFace(fid++, topRowFaces[s - 1], verts, b0, t0, true, opts.color);
      faces.push(ch);
      topRowFaces.push(ch);
    }
  }

  for (let s = 0; s < segs; s++) {
    let parent = topRowFaces[s];
    for (let r = 1; r < rows; r++) {
      const t0 = grid[r][s];
      const t1 = grid[r][s + 1];
      const b1 = grid[r + 1][s + 1];
      const b0 = grid[r + 1][s];
      const verts = ensureOutward([b0, b1, t1, t0], refIn);
      const col = opts.trimColor && r === rows - 1 ? opts.trimColor : opts.color;
      const ch = makeChildFace(fid++, parent, verts, t0, t1, true, col);
      faces.push(ch);
      parent = ch;
    }
  }

  return emptyPiece(opts.id, opts.name, opts.subtitle, faces, opts.explodeDir, opts.explodeDistance);
}

/** Curved cylindrical patch facing +Z (curved robot mouth grill, chest door, lapel pocket) */
function buildCurvedFrontPlate(opts: {
  id: string;
  name: string;
  subtitle: string;
  cy: number;
  radius: number;
  h: number;
  arcDeg: number;
  color: string;
  gridCols?: number;
  gridRows?: number;
  segs?: number;
  explodeDir: Vec3;
  explodeDistance: number;
}): PatternPiece {
  const segs = opts.segs ?? 6;
  const halfArc = ((opts.arcDeg * Math.PI) / 180) * 0.5;
  const hh = opts.h * 0.5;
  const faces: FoldFace[] = [];
  let fid = 0;
  const refIn = v3(0, opts.cy, 0);

  for (let s = 0; s < segs; s++) {
    const a0 = -halfArc + (s / segs) * halfArc * 2;
    const a1 = -halfArc + ((s + 1) / segs) * halfArc * 2;
    const b0 = v3(Math.sin(a0) * opts.radius, opts.cy - hh, Math.cos(a0) * opts.radius);
    const b1 = v3(Math.sin(a1) * opts.radius, opts.cy - hh, Math.cos(a1) * opts.radius);
    const t1 = v3(Math.sin(a1) * opts.radius, opts.cy + hh, Math.cos(a1) * opts.radius);
    const t0 = v3(Math.sin(a0) * opts.radius, opts.cy + hh, Math.cos(a0) * opts.radius);
    const verts = ensureOutward([b0, b1, t1, t0], refIn);

    const etch: Array<[Vec3, Vec3]> = [];
    if (opts.gridCols && s > 0 && s < segs) {
      etch.push([b0, t0]);
    }
    if (opts.gridRows && opts.gridRows > 1) {
      for (let r = 1; r < opts.gridRows; r++) {
        const y = opts.cy - hh + (r / opts.gridRows) * opts.h;
        etch.push([
          v3(Math.sin(a0) * opts.radius, y, Math.cos(a0) * opts.radius),
          v3(Math.sin(a1) * opts.radius, y, Math.cos(a1) * opts.radius),
        ]);
      }
    }

    if (s === 0) {
      faces.push({
        id: fid++,
        verts3D: verts,
        parentId: null,
        unfoldAngle: 0,
        foldKind: "roll",
        fillColor: opts.color,
        etchSegments3D: etch.length ? etch : undefined,
      });
    } else {
      faces.push(
        makeChildFace(fid++, faces[s - 1], verts, b0, t0, true, opts.color, etch.length ? etch : undefined)
      );
    }
  }
  return emptyPiece(opts.id, opts.name, opts.subtitle, faces, opts.explodeDir, opts.explodeDistance);
}

/**
 * Adds a genuine 3D sculpted eyeball (plush sclera sphere + optional colored iris +
 * glossy black pupil + optional upper eyelid + curved eyebrow cord) into `pieces`.
 */
function addSculptedEye(
  pieces: PatternPiece[],
  opts: {
    idPrefix: string;
    label: string;
    cx: number;
    cy: number;
    cz: number;
    rx: number;
    ry: number;
    rz: number;
    scleraHex: string;
    irisHex?: string;
    pupilHex: string;
    pupilScale?: number;
    eyelidHex?: string;
    eyelidDrop?: number; // 0.35 = half-lidded, 0.65 = subtle upper lid
    browHex?: string;
    browTilt?: number;
    lashHex?: string;
    explodeDir: Vec3;
    explodeDist: number;
  }
) {
  // 1. 3D Sclera Eyeball (with optional colored upper eyelid band!)
  pieces.push(
    buildEllipsoid({
      id: `${opts.idPrefix}_ball`,
      name: opts.label,
      subtitle: "3D stuffed eyeball dome",
      cx: opts.cx,
      cy: opts.cy,
      cz: opts.cz,
      rx: opts.rx,
      ry: opts.ry,
      rz: opts.rz,
      color: opts.scleraHex,
      topColor: opts.eyelidHex,
      topThreshold: opts.eyelidDrop ?? 0.68,
      sides: 10,
      bands: 5,
      explodeDir: opts.explodeDir,
      explodeDistance: opts.explodeDist,
    })
  );

  // 2. Optional Iris Dome
  const pScale = opts.pupilScale ?? 0.45;
  if (opts.irisHex) {
    pieces.push(
      buildEllipsoid({
        id: `${opts.idPrefix}_iris`,
        name: `${opts.label} Iris`,
        subtitle: "Crocheted iris ring",
        cx: opts.cx,
        cy: opts.cy - opts.ry * 0.04,
        cz: opts.cz + opts.rz * 0.72,
        rx: opts.rx * 0.56,
        ry: opts.ry * 0.56,
        rz: opts.rz * 0.38,
        color: opts.irisHex,
        sides: 8,
        bands: 4,
        explodeDir: opts.explodeDir,
        explodeDistance: opts.explodeDist * 1.12,
      })
    );
  }

  // 3. Glossy Black Pupil Dome (protruding cleanly forward like a real safety eye!)
  pieces.push(
    buildEllipsoid({
      id: `${opts.idPrefix}_pupil`,
      name: `${opts.label} Pupil`,
      subtitle: "Safety eye / embroidered pupil",
      cx: opts.cx,
      cy: opts.cy - opts.ry * 0.04,
      cz: opts.cz + opts.rz * (opts.irisHex ? 0.96 : 0.78),
      rx: opts.rx * pScale,
      ry: opts.ry * pScale,
      rz: opts.rz * 0.36,
      color: opts.pupilHex,
      sides: 8,
      bands: 4,
      explodeDir: opts.explodeDir,
      explodeDistance: opts.explodeDist * 1.2,
    })
  );

  // 4. Optional Curved Eyelash Rim
  if (opts.lashHex) {
    const lashR = opts.rx * 0.16;
    const zL = opts.cz + opts.rz * 0.75;
    pieces.push(
      buildCurvedTube({
        id: `${opts.idPrefix}_lash`,
        name: `${opts.label} Eyelashes`,
        subtitle: "Embroidered curved lash line",
        nodes: [
          { pos: v3(opts.cx - opts.rx * 1.05, opts.cy + opts.ry * 0.35, zL - opts.rz * 0.2), rx: lashR, color: opts.lashHex },
          { pos: v3(opts.cx - opts.rx * 0.5, opts.cy + opts.ry * 0.85, zL), rx: lashR * 1.1, color: opts.lashHex },
          { pos: v3(opts.cx, opts.cy + opts.ry * 0.98, zL + opts.rz * 0.08), rx: lashR * 1.15, color: opts.lashHex },
          { pos: v3(opts.cx + opts.rx * 0.5, opts.cy + opts.ry * 0.85, zL), rx: lashR * 1.1, color: opts.lashHex },
          { pos: v3(opts.cx + opts.rx * 1.05, opts.cy + opts.ry * 0.35, zL - opts.rz * 0.2), rx: lashR, color: opts.lashHex },
        ],
        sides: 6,
        explodeDir: opts.explodeDir,
        explodeDistance: opts.explodeDist * 1.18,
        capStartColor: opts.lashHex,
        capEndColor: opts.lashHex,
      })
    );
  }

  // 5. Optional Sculpted Eyebrow Cord
  if (opts.browHex) {
    const tilt = opts.browTilt ?? 0;
    const bR = opts.rx * 0.2;
    const by = opts.cy + opts.ry * 1.28;
    const bz = opts.cz + opts.rz * 0.35;
    pieces.push(
      buildCurvedTube({
        id: `${opts.idPrefix}_brow`,
        name: `${opts.label} Eyebrow`,
        subtitle: "Sculpted yarn eyebrow",
        nodes: [
          { pos: v3(opts.cx - opts.rx * 0.95, by - tilt * opts.ry * 0.3, bz - opts.rz * 0.22), rx: bR * 0.85, color: opts.browHex },
          { pos: v3(opts.cx, by + opts.ry * 0.24, bz + opts.rz * 0.14), rx: bR * 1.1, color: opts.browHex },
          { pos: v3(opts.cx + opts.rx * 0.95, by + tilt * opts.ry * 0.3, bz - opts.rz * 0.22), rx: bR * 0.85, color: opts.browHex },
        ],
        sides: 6,
        explodeDir: opts.explodeDir,
        explodeDistance: opts.explodeDist * 1.15,
        capStartColor: opts.browHex,
        capEndColor: opts.browHex,
      })
    );
  }
}

/** Adds sculpted 3D ears, protruding nose, and embroidered yarn smile/smirk */
function addHumanoidFaceDetails(
  pieces: PatternPiece[],
  cfg: {
    headBot: number;
    headH: number;
    headRX: number;
    headRZ: number;
    skinHex: string;
    mouthHex: string;
    cheekHex?: string;
    earringsHex?: string;
    noseScale?: number;
    noseDroop?: number;
    smileCurve?: number; // +1 happy, -0.7 grumpy, 0.2 smirk
    includeEars?: boolean;
    u: (f: number) => number;
  }
) {
  const { headBot, headH, headRX, headRZ, skinHex, u } = cfg;
  const ns = cfg.noseScale ?? 1.0;

  // Protruding 3D Sculpted Nose
  if (cfg.noseDroop && cfg.noseDroop > 0.2) {
    // Long hooked nose (Professor Farnsworth!)
    pieces.push(
      buildCurvedTube({
        id: "nose",
        name: "Sculpted Long Hooked Nose",
        subtitle: "Stuffed curved crochet nose",
        nodes: [
          { pos: v3(0, headBot + headH * 0.5, headRZ * 0.88), rx: u(0.017) * ns, color: skinHex },
          { pos: v3(0, headBot + headH * 0.44, headRZ * 1.18), rx: u(0.022) * ns, color: skinHex },
          { pos: v3(0, headBot + headH * 0.32, headRZ * 1.24), rx: u(0.021) * ns, color: skinHex },
          { pos: v3(0, headBot + headH * 0.26, headRZ * 1.12), rx: u(0.015) * ns, color: skinHex },
        ],
        sides: 8,
        explodeDir: v3(0, 0, 1.3),
        explodeDistance: u(0.32),
        capEndColor: skinHex,
      })
    );
  } else {
    pieces.push(
      buildEllipsoid({
        id: "nose",
        name: "Sculpted 3D Nose",
        subtitle: "Small stuffed crochet nose bump",
        cx: 0,
        cy: headBot + headH * 0.41,
        cz: headRZ * 0.99,
        rx: u(0.022) * ns,
        ry: u(0.021) * ns,
        rz: u(0.028) * ns,
        color: skinHex,
        sides: 8,
        bands: 4,
        explodeDir: v3(0, 0, 1.25),
        explodeDistance: u(0.3),
      })
    );
  }

  // Twin Sculpted 3D Ears (plus optional gold stud earrings)
  if (cfg.includeEars !== false) {
    for (const side of [-1, 1] as const) {
      pieces.push(
        buildEllipsoid({
          id: side < 0 ? "ear_l" : "ear_r",
          name: side < 0 ? "Left Ear" : "Right Ear",
          subtitle: "Crocheted 6-st semicircle ear",
          cx: side * headRX * 0.98,
          cy: headBot + headH * 0.46,
          cz: -headRZ * 0.04,
          rx: u(0.022),
          ry: u(0.036),
          rz: u(0.026),
          color: skinHex,
          sides: 8,
          bands: 4,
          explodeDir: v3(side * 1.2, 0.1, 0),
          explodeDistance: u(0.28),
        })
      );
      if (cfg.earringsHex) {
        pieces.push(
          buildEllipsoid({
            id: side < 0 ? "earring_l" : "earring_r",
            name: side < 0 ? "Left Gold Earring" : "Right Gold Earring",
            subtitle: "Tiny gold French-knot stud",
            cx: side * headRX * 1.03,
            cy: headBot + headH * 0.36,
            cz: headRZ * 0.03,
            rx: u(0.012),
            ry: u(0.012),
            rz: u(0.012),
            color: cfg.earringsHex,
            sides: 6,
            bands: 3,
            explodeDir: v3(side * 1.35, 0, 0.1),
            explodeDistance: u(0.34),
          })
        );
      }
    }
  }

  // Rosy Blush Cheeks (optional)
  if (cfg.cheekHex) {
    for (const side of [-1, 1] as const) {
      pieces.push(
        buildEllipsoid({
          id: side < 0 ? "cheek_l" : "cheek_r",
          name: side < 0 ? "Left Rosy Cheek" : "Right Rosy Cheek",
          subtitle: "Embroidered blush highlight",
          cx: side * headRX * 0.56,
          cy: headBot + headH * 0.36,
          cz: headRZ * 0.84,
          rx: u(0.025),
          ry: u(0.016),
          rz: u(0.012),
          color: cfg.cheekHex,
          sides: 8,
          bands: 3,
          explodeDir: v3(side * 0.4, 0, 1.15),
          explodeDistance: u(0.28),
        })
      );
    }
  }

  // Sculpted 3D Yarn Mouth / Smile / Smirk
  const curve = cfg.smileCurve ?? 0.6;
  const mouthY = headBot + headH * 0.25;
  const mz = headRZ * 0.94;
  const mw = headRX * 0.34;
  const mr = u(0.0085);
  pieces.push(
    buildCurvedTube({
      id: "mouth",
      name: "Embroidered Mouth",
      subtitle: "Surface-stitched expressive mouth line",
      nodes: [
        { pos: v3(-mw, mouthY + curve * u(0.012), mz - u(0.014)), rx: mr * 0.8, color: cfg.mouthHex },
        { pos: v3(-mw * 0.45, mouthY - curve * u(0.006), mz + u(0.004)), rx: mr, color: cfg.mouthHex },
        { pos: v3(0, mouthY - curve * u(0.012), mz + u(0.01)), rx: mr * 1.08, color: cfg.mouthHex },
        { pos: v3(mw * 0.45, mouthY - curve * u(0.005), mz + u(0.004)), rx: mr, color: cfg.mouthHex },
        { pos: v3(mw, mouthY + (curve >= 0 ? curve * u(0.015) : curve * u(0.01)), mz - u(0.014)), rx: mr * 0.8, color: cfg.mouthHex },
      ],
      sides: 6,
      explodeDir: v3(0, -0.1, 1.25),
      explodeDistance: u(0.3),
      capStartColor: cfg.mouthHex,
      capEndColor: cfg.mouthHex,
    })
  );
}

/**
 * Adds open-front 3D layered coat or jacket with standing collar, turned-back V-lapels,
 * and optional front hip pockets!
 */
function addLayeredCoat(
  pieces: PatternPiece[],
  cfg: {
    idPrefix: string;
    label: string;
    yTop: number;
    yBot: number;
    torsoR: number;
    coatHex: string;
    lapelHex?: string;
    collarHex?: string;
    pocketHex?: string;
    arcDeg?: number;
    u: (f: number) => number;
  }
) {
  const { yTop, yBot, torsoR, coatHex, u } = cfg;
  // Open-front wrap coat shell (wraps back & sides, leaving front center open)
  pieces.push(
    buildCurvedShell({
      id: `${cfg.idPrefix}_shell`,
      name: cfg.label,
      subtitle: "Layered open-front crocheted coat shell",
      yTop,
      yBot,
      topRadiusX: torsoR * 1.14,
      topRadiusZ: torsoR * 1.08,
      botRadiusX: torsoR * 1.28,
      botRadiusZ: torsoR * 1.18,
      arcDeg: cfg.arcDeg ?? 285,
      color: coatHex,
      rows: 5,
      segs: 12,
      explodeDir: v3(0, 0, -1.2),
      explodeDistance: u(0.34),
    })
  );

  // Standing Rolled Collar around neck opening
  const colHex = cfg.collarHex ?? coatHex;
  pieces.push(
    buildCurvedShell({
      id: `${cfg.idPrefix}_collar`,
      name: `${cfg.label} Collar`,
      subtitle: "Folded standing collar worked along neck edge",
      yTop: yTop + u(0.032),
      yBot: yTop - u(0.012),
      topRadiusX: torsoR * 0.96,
      topRadiusZ: torsoR * 0.92,
      botRadiusX: torsoR * 0.82,
      botRadiusZ: torsoR * 0.78,
      arcDeg: 255,
      color: colHex,
      rows: 2,
      segs: 10,
      explodeDir: v3(0, 0.4, -0.9),
      explodeDistance: u(0.34),
    })
  );

  // Turned-back Left & Right 3D V-Lapels
  const lapHex = cfg.lapelHex ?? coatHex;
  for (const side of [-1, 1] as const) {
    pieces.push(
      buildCurvedTube({
        id: `${cfg.idPrefix}_lapel_${side < 0 ? "l" : "r"}`,
        name: `${cfg.label} ${side < 0 ? "Left" : "Right"} Lapel`,
        subtitle: "Folded front lapel edge",
        nodes: [
          { pos: v3(side * torsoR * 0.62, yTop + u(0.015), torsoR * 0.68), rx: u(0.022), ry: u(0.012), color: lapHex },
          { pos: v3(side * torsoR * 0.66, yTop - u(0.06), torsoR * 0.96), rx: u(0.026), ry: u(0.013), color: lapHex },
          { pos: v3(side * torsoR * 0.56, yTop - u(0.14), torsoR * 1.04), rx: u(0.02), ry: u(0.011), color: lapHex },
        ],
        sides: 6,
        explodeDir: v3(side * 0.4, 0.1, 1.1),
        explodeDistance: u(0.32),
        capStartColor: lapHex,
        capEndColor: lapHex,
      })
    );

    if (cfg.pocketHex) {
      pieces.push(
        buildEllipsoid({
          id: `${cfg.idPrefix}_pocket_${side < 0 ? "l" : "r"}`,
          name: `${cfg.label} ${side < 0 ? "Left" : "Right"} Pocket`,
          subtitle: "Sewn front coat pocket",
          cx: side * torsoR * 0.84,
          cy: yBot + (yTop - yBot) * 0.28,
          cz: torsoR * 0.88,
          rx: u(0.036),
          ry: u(0.038),
          rz: u(0.014),
          color: cfg.pocketHex,
          sides: 8,
          bands: 3,
          explodeDir: v3(side * 0.5, -0.1, 1.0),
          explodeDistance: u(0.3),
        })
      );
    }
  }
}

// ============================================================================
// REAL AMIGURUMI STITCH ROUND ENGINE (US / UK TERMINOLOGY)
// ============================================================================

function stTerm(terminology: CrochetTerminology, kind: "sc" | "hdc" | "dc" | "inc" | "dec" | "slst"): string {
  if (terminology === "UK") {
    switch (kind) {
      case "sc":
        return "dc";
      case "hdc":
        return "htr";
      case "dc":
        return "tr";
      case "inc":
        return "inc";
      case "dec":
        return "inv dec";
      case "slst":
        return "sl st";
    }
  }
  switch (kind) {
    case "sc":
      return "sc";
    case "hdc":
      return "hdc";
    case "dc":
      return "dc";
    case "inc":
      return "inc";
    case "dec":
      return "inv dec";
    case "slst":
      return "sl st";
  }
}

interface ColorBandSpec {
  fromFrac: number;
  colorName: string;
  colorHex: string;
  note?: string;
}

function generateAmigurumiRounds(opts: {
  diameterIn: number;
  heightIn: number;
  yarn: CrochetYarnWeightSpec;
  terminology: CrochetTerminology;
  shape: "sphere" | "cylinder" | "cone" | "oval_tube" | "flat_disc";
  baseColorName: string;
  baseColorHex: string;
  colorBands?: ColorBandSpec[];
  closeBottom?: boolean;
  bloRoundAfterBase?: boolean;
  safetyEyeNote?: string;
}): CrochetRoundStep[] {
  const sc = stTerm(opts.terminology, "sc");
  const inc = stTerm(opts.terminology, "inc");
  const dec = stTerm(opts.terminology, "dec");
  const slst = stTerm(opts.terminology, "slst");

  const targetCircStitches = opts.diameterIn * Math.PI * opts.yarn.stitchesPerIn;
  const maxStitches = Math.max(12, Math.min(60, Math.round(targetCircStitches / 6) * 6));
  const incRounds = Math.max(2, maxStitches / 6);
  const totalRows = Math.max(incRounds + 3, Math.round(opts.heightIn * opts.yarn.rowsPerIn));

  const steps: CrochetRoundStep[] = [];
  let rNum = 1;

  const bandForRow = (rowIdx: number): ColorBandSpec => {
    if (!opts.colorBands || opts.colorBands.length === 0) {
      return { fromFrac: 0, colorName: opts.baseColorName, colorHex: opts.baseColorHex };
    }
    const frac = rowIdx / Math.max(1, totalRows);
    let active = opts.colorBands[0];
    for (const b of opts.colorBands) {
      if (frac >= b.fromFrac) active = b;
    }
    return active;
  };

  let lastColor = opts.baseColorName;
  const pushRound = (
    label: string,
    instr: string,
    sts: number,
    rowIdxForColor: number,
    extraNote?: string
  ) => {
    const band = bandForRow(rowIdxForColor);
    const changed = band.colorName !== lastColor && rNum > 1;
    lastColor = band.colorName;
    const noteParts: string[] = [];
    if (changed) noteParts.push(`Switch to ${band.colorName}`);
    if (band.note && changed) noteParts.push(band.note);
    if (extraNote) noteParts.push(extraNote);
    steps.push({
      roundLabel: label,
      instruction: instr,
      stitchCount: sts,
      colorName: band.colorName,
      colorHex: band.colorHex,
      note: noteParts.length ? noteParts.join(" · ") : undefined,
    });
  };

  pushRound(`R${rNum}`, `6 ${sc} in Magic Ring (MR)`, 6, 0);
  rNum++;

  if (opts.shape === "cone") {
    const coneSteps = Math.max(2, Math.min(4, Math.floor(incRounds)));
    let curSt = 6;
    const evenBetween = Math.max(1, Math.floor((totalRows - coneSteps - 1) / coneSteps));
    for (let k = 1; k <= coneSteps; k++) {
      const nextSt = Math.min(maxStitches, curSt + 6);
      if (k === 1) {
        pushRound(`R${rNum}`, `${inc} around (×6)`, 12, rNum);
      } else {
        const spacer = k - 1;
        pushRound(`R${rNum}`, `(${spacer} ${sc}, ${inc}) ×6`, nextSt, rNum);
      }
      curSt = nextSt;
      rNum++;
      if (evenBetween > 0 && rNum < totalRows) {
        const endR = Math.min(totalRows, rNum + evenBetween - 1);
        const span = endR - rNum + 1;
        pushRound(
          span > 1 ? `R${rNum}–R${endR}` : `R${rNum}`,
          span > 1 ? `${sc} around for ${span} rounds` : `${sc} around`,
          curSt,
          rNum
        );
        rNum = endR + 1;
      }
    }
    return steps;
  }

  for (let k = 2; k <= incRounds; k++) {
    const sts = k * 6;
    if (k === 2) {
      pushRound(`R${rNum}`, `${inc} in each st around`, sts, rNum);
    } else if (k % 2 === 0) {
      const half = (k - 2) / 2;
      pushRound(
        `R${rNum}`,
        `${half} ${sc}, ${inc}, (${k - 2} ${sc}, ${inc}) ×5, ${half} ${sc}`,
        sts,
        rNum
      );
    } else {
      pushRound(`R${rNum}`, `(${k - 2} ${sc}, ${inc}) ×6`, sts, rNum);
    }
    rNum++;
  }

  if (opts.shape === "flat_disc") {
    pushRound(`R${rNum}`, `${slst} into next st, fasten off with long sewing tail`, maxStitches, rNum);
    return steps;
  }

  if (opts.bloRoundAfterBase) {
    pushRound(
      `R${rNum}`,
      `${sc} around in Back Loops Only (BLO) to form crisp flat base edge`,
      maxStitches,
      rNum
    );
    rNum++;
  }

  const decRounds =
    opts.shape === "sphere"
      ? Math.max(2, incRounds - 1)
      : opts.shape === "cylinder" && opts.closeBottom
        ? Math.max(2, incRounds - 2)
        : opts.shape === "oval_tube"
          ? 1
          : 0;

  const evenCount = Math.max(2, totalRows - incRounds - decRounds);
  const evenStart = rNum;
  const evenEnd = evenStart + evenCount - 1;

  let segStart = evenStart;
  while (segStart <= evenEnd) {
    const colStart = bandForRow(segStart).colorName;
    let segEnd = segStart;
    while (segEnd + 1 <= evenEnd && bandForRow(segEnd + 1).colorName === colStart) {
      segEnd++;
    }
    const span = segEnd - segStart + 1;
    const eyeNote =
      opts.safetyEyeNote &&
      segStart <= Math.floor((evenStart + evenEnd) * 0.6) &&
      segEnd >= Math.floor((evenStart + evenEnd) * 0.5)
        ? opts.safetyEyeNote
        : undefined;
    pushRound(
      span > 1 ? `R${segStart}–R${segEnd}` : `R${segStart}`,
      span > 1 ? `${sc} around for ${span} rounds` : `${sc} around`,
      maxStitches,
      segStart,
      eyeNote
    );
    segStart = segEnd + 1;
  }
  rNum = evenEnd + 1;

  if (decRounds > 0) {
    for (let d = 0; d < decRounds; d++) {
      const targetSt = maxStitches - (d + 1) * 6;
      if (targetSt < 6) break;
      const between = targetSt / 6 - 1;
      const stuffNote =
        d === Math.floor(decRounds / 2) ? "Stuff firmly with fiberfill before closing" : undefined;
      if (between <= 0) {
        pushRound(`R${rNum}`, `${dec} around (×6)`, 6, rNum, stuffNote);
      } else {
        pushRound(`R${rNum}`, `(${between} ${sc}, ${dec}) ×6`, targetSt, rNum, stuffNote);
      }
      rNum++;
    }
  }

  return steps;
}

// ============================================================================
// COLLECTOR-GRADE FUTURAMA MAIN CAST BUILDER (ALL 9 CHARACTERS)
// ============================================================================

interface YarnTracker {
  map: Map<string, { hex: string; sqIn: number; usage: Set<string> }>;
  add: (name: string, hex: string, sqIn: number, partLabel: string) => void;
  toList: (yarn: CrochetYarnWeightSpec) => CrochetYarnRequirement[];
}

function createYarnTracker(): YarnTracker {
  const map = new Map<string, { hex: string; sqIn: number; usage: Set<string> }>();
  return {
    map,
    add(name, hex, sqIn, partLabel) {
      const existing = map.get(name);
      if (existing) {
        existing.sqIn += sqIn;
        existing.usage.add(partLabel);
      } else {
        map.set(name, { hex, sqIn, usage: new Set([partLabel]) });
      }
    },
    toList(yarn) {
      return Array.from(map.entries())
        .map(([colorName, info]) => {
          const yards = Math.max(4, Math.ceil(info.sqIn * yarn.yardsPerSqIn * 1.18));
          const grams = Math.max(3, Math.ceil(yards * yarn.gramsPerYard));
          return {
            colorName,
            hex: info.hex,
            yards,
            grams,
            usage: Array.from(info.usage).join(", "),
          };
        })
        .sort((a, b) => b.yards - a.yards);
    },
  };
}

export function buildCrochetCharacter(params: FittingParams): CrochetGeneratorOutput {
  const charId: CrochetCharacterId = params.crochetCharacter ?? "bender";
  const charSpec = CROCHET_CHARACTERS.find((c) => c.id === charId) ?? CROCHET_CHARACTERS[0];
  const yarnSpec =
    CROCHET_YARN_WEIGHTS.find((y) => y.id === params.crochetYarnWeight) ?? CROCHET_YARN_WEIGHTS[2];
  const term: CrochetTerminology = params.crochetTerminology ?? "US";
  const includeAcc = params.crochetIncludeAccessories ?? true;

  const isMm = params.unit === "mm";
  const H = Math.max(
    isMm ? 100 : 4,
    params.height || (isMm ? charSpec.defaultHeightIn * 25.4 : charSpec.defaultHeightIn)
  );
  const H_in = isMm ? H / 25.4 : H;
  const u = (fracOfH: number) => fracOfH * H;
  const uIn = (fracOfH: number) => fracOfH * H_in;

  const pieces: PatternPiece[] = [];
  const parts: CrochetPartPattern[] = [];
  const yarn = createYarnTracker();
  const assemblySteps: string[] = [];

  const sc = stTerm(term, "sc");
  const ch = "ch";
  const slst = stTerm(term, "slst");

  const safetyEyeMm = Math.max(6, Math.min(18, Math.round(((H_in / 8.5) * 10) / 2) * 2));
  let safetyEyesLabel = `${safetyEyeMm} mm black safety eyes (pair)`;

  // Articulated collector-grade humanoid legs, sculpted shoes/boots, and naturally posed curved arms!
  const addDetailedHumanoidLimbs = (cfg: {
    legH: number;
    legR: number;
    legX: number;
    soleHex: string;
    shoeColorName: string;
    shoeHex: string;
    shoeStyle: "sneaker" | "tall_boot" | "sandal" | "slipper" | "dress" | "paw";
    shoeAccentHex?: string;
    pantsColorName: string;
    pantsHex: string;
    cuffHex?: string;
    armLen: number;
    armR: number;
    shoulderY: number;
    shoulderX: number;
    handColorName: string;
    handHex: string;
    sleeveColorName: string;
    sleeveHex: string;
    sleeveStripeHex?: string;
    cuffBandHex?: string;
    leftWristAccentName?: string;
    leftWristAccentHex?: string;
    poseStyle?: "relaxed" | "heroic" | "hunched" | "cheerful";
    skipHands?: boolean;
  }) => {
    const bootTopFrac = cfg.shoeStyle === "tall_boot" ? 0.56 : cfg.shoeStyle === "sneaker" ? 0.24 : 0.2;

    // Sculpted Legs & Detailed Footwear (×2)
    for (const side of [-1, 1] as const) {
      const label = side < 0 ? "Left Leg & Footwear" : "Right Leg & Footwear";
      const legRings: LoftRing[] = [
        // Distinct sole rim
        { y: 0, rx: cfg.legR * 1.18, rz: cfg.legR * 1.62, ox: side * cfg.legX, oz: cfg.legR * 0.36, color: cfg.soleHex },
        { y: cfg.legH * 0.06, rx: cfg.legR * 1.2, rz: cfg.legR * 1.66, ox: side * cfg.legX, oz: cfg.legR * 0.38, color: cfg.shoeHex },
        { y: cfg.legH * 0.19, rx: cfg.legR * 1.12, rz: cfg.legR * 1.38, ox: side * cfg.legX, oz: cfg.legR * 0.18, color: cfg.shoeHex },
        // Ankle / Boot shaft
        {
          y: cfg.legH * bootTopFrac,
          rx: cfg.legR * (cfg.shoeStyle === "tall_boot" ? 1.1 : 0.96),
          rz: cfg.legR * (cfg.shoeStyle === "tall_boot" ? 1.1 : 0.98),
          ox: side * cfg.legX,
          oz: 0,
          color: cfg.cuffHex ?? (cfg.shoeStyle === "tall_boot" ? cfg.shoeHex : cfg.pantsHex),
        },
        // Knee / Mid leg
        { y: cfg.legH * 0.76, rx: cfg.legR * 1.0, rz: cfg.legR * 1.0, ox: side * cfg.legX, oz: 0, color: cfg.pantsHex },
        // Upper thigh join
        { y: cfg.legH * 1.02, rx: cfg.legR * 1.06, rz: cfg.legR * 1.04, ox: side * cfg.legX, oz: 0, color: cfg.pantsHex },
      ];
      pieces.push(
        buildAmigurumiLoft({
          id: side < 0 ? "leg_l" : "leg_r",
          name: label,
          subtitle: `Sculpted spiral leg · ${cfg.shoeColorName} → ${cfg.pantsColorName}`,
          rings: legRings,
          sides: 10,
          explodeDir: v3(side * 0.45, -0.85, 0.1),
          explodeDistance: u(0.22),
          capBottomColor: cfg.soleHex,
        })
      );

      // Rounded Shoe Toe-Cap / Boot Cuff / Sandal Strap accents
      if (cfg.shoeStyle === "sneaker" || cfg.shoeStyle === "slipper") {
        pieces.push(
          buildEllipsoid({
            id: side < 0 ? "toecap_l" : "toecap_r",
            name: side < 0 ? "Left Shoe Toe-Cap" : "Right Shoe Toe-Cap",
            subtitle: "Rounded sneaker toe & sole bumper",
            cx: side * cfg.legX,
            cy: cfg.legH * 0.11,
            cz: cfg.legR * 1.38,
            rx: cfg.legR * 0.96,
            ry: cfg.legH * 0.095,
            rz: cfg.legR * 0.72,
            color: cfg.shoeAccentHex ?? cfg.soleHex,
            sides: 8,
            bands: 4,
            explodeDir: v3(side * 0.4, -0.85, 0.6),
            explodeDistance: u(0.28),
          })
        );
      } else if (cfg.shoeStyle === "tall_boot") {
        // Raised flared top boot cuff ring
        pieces.push(
          buildAmigurumiLoft({
            id: side < 0 ? "boot_cuff_l" : "boot_cuff_r",
            name: side < 0 ? "Left Boot Cuff" : "Right Boot Cuff",
            subtitle: "Folded FLO boot cuff collar",
            rings: [
              { y: cfg.legH * (bootTopFrac - 0.08), rx: cfg.legR * 1.15, rz: cfg.legR * 1.15, ox: side * cfg.legX, color: cfg.shoeAccentHex ?? cfg.shoeHex },
              { y: cfg.legH * (bootTopFrac + 0.04), rx: cfg.legR * 1.24, rz: cfg.legR * 1.24, ox: side * cfg.legX, color: cfg.shoeAccentHex ?? cfg.shoeHex },
            ],
            sides: 10,
            explodeDir: v3(side * 0.55, -0.6, 0.25),
            explodeDistance: u(0.26),
          })
        );
      } else if (cfg.shoeStyle === "sandal") {
        // Strapped Doctor's Sandals
        pieces.push(
          buildCurvedTube({
            id: side < 0 ? "sandal_strap_l" : "sandal_strap_r",
            name: side < 0 ? "Left Sandal Strap" : "Right Sandal Strap",
            subtitle: "Crossed brown leather yarn strap",
            nodes: [
              { pos: v3(side * cfg.legX - cfg.legR * 1.05, cfg.legH * 0.1, cfg.legR * 0.65), rx: u(0.011), color: cfg.shoeAccentHex ?? "#78350f" },
              { pos: v3(side * cfg.legX, cfg.legH * 0.21, cfg.legR * 1.08), rx: u(0.013), color: cfg.shoeAccentHex ?? "#78350f" },
              { pos: v3(side * cfg.legX + cfg.legR * 1.05, cfg.legH * 0.1, cfg.legR * 0.65), rx: u(0.011), color: cfg.shoeAccentHex ?? "#78350f" },
            ],
            sides: 6,
            explodeDir: v3(side * 0.45, -0.85, 0.5),
            explodeDistance: u(0.28),
          })
        );
      }
    }

    const legDiaIn = (cfg.legR / H) * H_in * 2;
    const legHIn = (cfg.legH / H) * H_in;
    yarn.add(cfg.shoeColorName, cfg.shoeHex, Math.PI * legDiaIn * legHIn * 0.38 * 2, "Footwear");
    yarn.add(cfg.pantsColorName, cfg.pantsHex, Math.PI * legDiaIn * legHIn * 0.62 * 2, "Legs/Pants");

    parts.push({
      id: "legs",
      name: "Sculpted Legs & Footwear",
      quantity: 2,
      yarnColorName: `${cfg.shoeColorName} + ${cfg.pantsColorName}`,
      yarnColorHex: cfg.pantsHex,
      stuffed: true,
      rounds: generateAmigurumiRounds({
        diameterIn: legDiaIn,
        heightIn: legHIn,
        yarn: yarnSpec,
        terminology: term,
        shape: "cylinder",
        baseColorName: cfg.shoeColorName,
        baseColorHex: cfg.shoeHex,
        colorBands: [
          { fromFrac: 0, colorName: cfg.shoeColorName, colorHex: cfg.shoeHex, note: "Oval sole + sculpted toe" },
          { fromFrac: bootTopFrac, colorName: cfg.pantsColorName, colorHex: cfg.pantsHex, note: cfg.shoeStyle === "tall_boot" ? "Work 1 FLO boot-cuff round in shoe color, then continue leg in BLO" : "Cuff transition" },
        ],
        bloRoundAfterBase: true,
      }),
      finishingNote:
        "Insert thin cardboard or plastic canvas oval insoles at the BLO sole round so your figure stands steadily on display, then stuff ankles and calves firmly.",
    });

    // Naturally Articulated Curved Arms with Elbow Bend, Sleeve Cuffs & Sculpted Hands + Thumbs!
    const pose = cfg.poseStyle ?? "relaxed";
    for (const side of [-1, 1] as const) {
      const label = side < 0 ? "Left Arm & Hand" : "Right Arm & Hand";
      const useWristAccent = side > 0 && cfg.leftWristAccentHex;
      const sx = side * cfg.shoulderX;
      const sy = cfg.shoulderY;

      const elbowOut = pose === "heroic" ? cfg.armLen * 0.34 : pose === "cheerful" ? cfg.armLen * 0.28 : cfg.armLen * 0.22;
      const elbowFwd = pose === "hunched" ? cfg.armLen * 0.22 : pose === "heroic" ? cfg.armLen * 0.08 : cfg.armLen * 0.12;
      const handOut = pose === "heroic" ? cfg.armLen * 0.24 : pose === "cheerful" ? cfg.armLen * 0.42 : cfg.armLen * 0.24;
      const handFwd = pose === "hunched" ? cfg.armLen * 0.44 : pose === "heroic" ? cfg.armLen * 0.26 : cfg.armLen * 0.28;
      const handY =
        pose === "cheerful" && side > 0
          ? sy - cfg.armLen * 0.42
          : sy - cfg.armLen * (pose === "hunched" ? 0.82 : 0.92);

      const pShoulder = v3(sx, sy, 0);
      const pUpper = v3(sx + side * elbowOut * 0.55, sy - cfg.armLen * 0.24, elbowFwd * 0.35);
      const pElbow = v3(sx + side * elbowOut, sy - cfg.armLen * 0.48, elbowFwd);
      const pForearm = v3(sx + side * (elbowOut + handOut) * 0.5, (sy - cfg.armLen * 0.48 + handY) * 0.5, (elbowFwd + handFwd) * 0.52);
      const pWrist = v3(sx + side * handOut, handY + cfg.armR * 1.1, handFwd * 0.88);
      const pHand = v3(sx + side * handOut * 0.96, handY, handFwd);

      const nodes: TubeNode[] = [
        { pos: pShoulder, rx: cfg.armR * 1.12, ry: cfg.armR * 1.08, color: cfg.sleeveHex },
        { pos: pUpper, rx: cfg.armR * 1.02, color: cfg.sleeveStripeHex ?? cfg.sleeveHex },
        { pos: pElbow, rx: cfg.armR * 0.96, color: cfg.sleeveHex },
        { pos: pForearm, rx: cfg.armR * 0.94, color: cfg.cuffBandHex ?? cfg.sleeveHex },
        { pos: pWrist, rx: cfg.armR * (useWristAccent ? 1.18 : 0.92), color: useWristAccent ? cfg.leftWristAccentHex! : cfg.handHex },
      ];
      if (!cfg.skipHands) {
        nodes.push({ pos: pHand, rx: cfg.armR * 1.08, ry: cfg.armR * 0.92, color: cfg.handHex });
      }

      pieces.push(
        buildCurvedTube({
          id: side < 0 ? "arm_l" : "arm_r",
          name: label,
          subtitle: `Posed curved arm · ${cfg.sleeveColorName} → ${cfg.handColorName}`,
          nodes,
          sides: 8,
          explodeDir: v3(side * 1.05, 0.1, 0.25),
          explodeDistance: u(0.28),
          capStartColor: cfg.sleeveHex,
          capEndColor: cfg.skipHands ? (cfg.cuffBandHex ?? cfg.sleeveHex) : cfg.handHex,
        })
      );

      // Sculpted Thumb Puff on each hand (gives authentic plush amigurumi hand silhouette!)
      if (!cfg.skipHands) {
        pieces.push(
          buildEllipsoid({
            id: side < 0 ? "thumb_l" : "thumb_r",
            name: side < 0 ? "Left Thumb" : "Right Thumb",
            subtitle: "Bobble-stitch crochet thumb",
            cx: pHand.x - side * cfg.armR * 0.65,
            cy: pHand.y + cfg.armR * 0.35,
            cz: pHand.z + cfg.armR * 0.55,
            rx: cfg.armR * 0.45,
            ry: cfg.armR * 0.52,
            rz: cfg.armR * 0.48,
            color: cfg.handHex,
            sides: 6,
            bands: 3,
            explodeDir: v3(side * 1.1, 0.1, 0.4),
            explodeDistance: u(0.32),
          })
        );
      }

      // Wristlojackimator display screen detail on Leela's left wrist!
      if (useWristAccent) {
        pieces.push(
          buildEllipsoid({
            id: "wrist_screen",
            name: "Wristlojackimator Screen",
            subtitle: "Dark crocheted wrist-computer display",
            cx: pWrist.x + side * cfg.armR * 0.55,
            cy: pWrist.y + cfg.armR * 0.15,
            cz: pWrist.z + cfg.armR * 0.72,
            rx: cfg.armR * 0.58,
            ry: cfg.armR * 0.68,
            rz: cfg.armR * 0.32,
            color: "#0f172a",
            sides: 8,
            bands: 3,
            explodeDir: v3(side * 1.25, 0.15, 0.55),
            explodeDistance: u(0.36),
          })
        );
      }
    }

    const armDiaIn = (cfg.armR / H) * H_in * 2;
    const armLenIn = (cfg.armLen / H) * H_in;
    yarn.add(cfg.handColorName, cfg.handHex, Math.PI * armDiaIn * armLenIn * 0.34 * 2, "Hands");
    yarn.add(cfg.sleeveColorName, cfg.sleeveHex, Math.PI * armDiaIn * armLenIn * 0.66 * 2, "Sleeves/Arms");
    if (cfg.leftWristAccentName && cfg.leftWristAccentHex) {
      yarn.add(cfg.leftWristAccentName, cfg.leftWristAccentHex, Math.PI * armDiaIn * 0.8, "Wrist Cuff");
    }

    parts.push({
      id: "arms",
      name: "Articulated Arms, Cuffs & Bobble-Thumb Hands",
      quantity: 2,
      yarnColorName: `${cfg.handColorName} + ${cfg.sleeveColorName}`,
      yarnColorHex: cfg.sleeveHex,
      stuffed: true,
      rounds: generateAmigurumiRounds({
        diameterIn: armDiaIn,
        heightIn: armLenIn,
        yarn: yarnSpec,
        terminology: term,
        shape: "oval_tube",
        baseColorName: cfg.handColorName,
        baseColorHex: cfg.handHex,
        colorBands: [
          { fromFrac: 0, colorName: cfg.handColorName, colorHex: cfg.handHex, note: "Work a 4-dc bobble stitch on R4 to form thumb" },
          ...(cfg.leftWristAccentName && cfg.leftWristAccentHex
            ? [
                {
                  fromFrac: 0.24,
                  colorName: cfg.leftWristAccentName,
                  colorHex: cfg.leftWristAccentHex,
                  note: "Left arm only (3 rnds FLO cuff)",
                },
              ]
            : []),
          { fromFrac: 0.38, colorName: cfg.sleeveColorName, colorHex: cfg.sleeveHex },
        ],
      }),
      finishingNote:
        "Thread a folded craft pipe cleaner inside each arm before stuffing lightly so you can bend natural elbows and expressive poses.",
    });
  };

  // ==========================================================================
  // 1. BENDER BENDING RODRIGUEZ — COLLECTOR-GRADE DETAIL
  // ==========================================================================
  if (charId === "bender") {
    const metal = "#8fa3b5";
    const metalLight = "#aebfce";
    const metalDark = "#5f7182";
    const visorCream = "#f5efc7";
    const white = "#f8fafc";
    const charcoal = "#1a202c";
    const cigarBrown = "#7c4a26";
    const emberOrange = "#f97316";
    safetyEyesLabel = "Two stuffed 3D cream eyeballs with half-lidded steel eyelids & black square pupils inside a recessed visor hood";

    const legH = u(0.28);
    const torsoBot = legH;
    const torsoTop = u(0.61);

    // Tapered Cylindrical Robot Torso with Bottom Rim & Shoulder Bevel
    pieces.push(
      buildAmigurumiLoft({
        id: "torso",
        name: "Bender Tapered Steel Torso",
        subtitle: "Flat BLO base · crisp beveled shoulder rim",
        rings: [
          { y: torsoBot, rx: u(0.14), rz: u(0.14), color: metalDark },
          { y: torsoBot + u(0.025), rx: u(0.148), rz: u(0.148), color: metal },
          { y: torsoBot + u(0.13), rx: u(0.16), rz: u(0.16), color: metal },
          { y: torsoBot + u(0.25), rx: u(0.175), rz: u(0.175), color: metalLight },
          { y: torsoTop - u(0.015), rx: u(0.178), rz: u(0.178), color: metal },
          { y: torsoTop + u(0.015), rx: u(0.138), rz: u(0.138), color: metalDark },
        ],
        sides: 16,
        explodeDir: v3(0, 0, 0),
        explodeDistance: 0,
        capBottomColor: metalDark,
        capTopColor: metalDark,
      })
    );
    yarn.add("Steel Blue-Gray", metal, Math.PI * uIn(0.34) * uIn(0.36), "Torso & Head");

    // Domed Cylindrical Robot Head (16-sided smooth plush silhouette)
    const headBot = torsoTop;
    const headTop = u(0.875);
    const headR = u(0.132);
    pieces.push(
      buildAmigurumiLoft({
        id: "head",
        name: "Bender Domed Robot Head",
        subtitle: "Smooth 16-segment cylindrical dome",
        rings: [
          { y: headBot, rx: headR * 1.03, rz: headR * 1.03, color: metalDark },
          { y: headBot + u(0.045), rx: headR, rz: headR, color: metal },
          { y: headBot + u(0.13), rx: headR, rz: headR, color: metal },
          { y: headBot + u(0.195), rx: headR * 0.99, rz: headR * 0.99, color: metalLight },
          { y: headBot + u(0.24), rx: headR * 0.84, rz: headR * 0.84, color: metal },
          { y: headTop - u(0.01), rx: headR * 0.48, rz: headR * 0.48, color: metal },
          { y: headTop, rx: headR * 0.22, rz: headR * 0.22, color: metalDark },
        ],
        sides: 16,
        explodeDir: v3(0, 1, 0),
        explodeDistance: u(0.26),
        capTopColor: metalDark,
      })
    );
    yarn.add("Steel Blue-Gray", metal, Math.PI * uIn(0.27) * uIn(0.29), "Head");

    // Iconic Ribbed Accordion Robot Legs with Flared Suction-Cup Feet (×2)
    for (const side of [-1, 1] as const) {
      const lx = side * u(0.075);
      const legNodes: TubeNode[] = [
        { pos: v3(lx, 0, u(0.01)), rx: u(0.074), ry: u(0.074), color: metalDark },
        { pos: v3(lx, u(0.03), u(0.008)), rx: u(0.068), ry: u(0.068), color: metal },
        { pos: v3(lx, u(0.065), u(0.004)), rx: u(0.044), color: metalDark },
        { pos: v3(lx, u(0.095), 0), rx: u(0.048), color: metal },
        { pos: v3(lx, u(0.125), 0), rx: u(0.039), color: metalDark },
        { pos: v3(lx, u(0.155), 0), rx: u(0.048), color: metal },
        { pos: v3(lx, u(0.185), 0), rx: u(0.039), color: metalDark },
        { pos: v3(lx, u(0.215), 0), rx: u(0.048), color: metal },
        { pos: v3(lx, u(0.245), 0), rx: u(0.039), color: metalDark },
        { pos: v3(lx, torsoBot + u(0.01), 0), rx: u(0.05), color: metal },
      ];
      pieces.push(
        buildCurvedTube({
          id: side < 0 ? "leg_l" : "leg_r",
          name: side < 0 ? "Left Ribbed Robot Leg & Foot" : "Right Ribbed Robot Leg & Foot",
          subtitle: "Accordion BLO/FLO ridges + flared suction foot",
          nodes: legNodes,
          sides: 10,
          explodeDir: v3(side * 0.45, -0.85, 0.1),
          explodeDistance: u(0.22),
          capStartColor: metalDark,
        })
      );
    }

    // Iconic Ribbed Accordion Bent Arms + 3 Cylindrical Robot Fingers per Hand!
    for (const side of [-1, 1] as const) {
      const sx = side * u(0.174);
      const sy = torsoTop - u(0.045);
      // Right arm (+X) bent upward holding his classic attitude pose, left arm relaxed slightly bent
      const armNodes: TubeNode[] =
        side > 0
          ? [
              { pos: v3(sx, sy, 0), rx: u(0.048), color: metalDark },
              { pos: v3(sx + u(0.05), sy - u(0.035), u(0.015)), rx: u(0.038), color: metal },
              { pos: v3(sx + u(0.095), sy - u(0.085), u(0.035)), rx: u(0.031), color: metalDark },
              { pos: v3(sx + u(0.125), sy - u(0.135), u(0.06)), rx: u(0.038), color: metal },
              { pos: v3(sx + u(0.135), sy - u(0.175), u(0.105)), rx: u(0.031), color: metalDark },
              { pos: v3(sx + u(0.115), sy - u(0.14), u(0.155)), rx: u(0.038), color: metal },
              { pos: v3(sx + u(0.095), sy - u(0.095), u(0.185)), rx: u(0.046), color: metalDark },
            ]
          : [
              { pos: v3(sx, sy, 0), rx: u(0.048), color: metalDark },
              { pos: v3(sx - u(0.045), sy - u(0.05), u(0.01)), rx: u(0.038), color: metal },
              { pos: v3(sx - u(0.075), sy - u(0.11), u(0.025)), rx: u(0.031), color: metalDark },
              { pos: v3(sx - u(0.09), sy - u(0.17), u(0.045)), rx: u(0.038), color: metal },
              { pos: v3(sx - u(0.092), sy - u(0.22), u(0.065)), rx: u(0.031), color: metalDark },
              { pos: v3(sx - u(0.085), sy - u(0.265), u(0.082)), rx: u(0.046), color: metalDark },
            ];
      const handTip = armNodes[armNodes.length - 1].pos;
      pieces.push(
        buildCurvedTube({
          id: side < 0 ? "arm_l" : "arm_r",
          name: side < 0 ? "Left Accordion Robot Arm" : "Right Accordion Robot Arm",
          subtitle: "Wire-cored ribbed steel tube arm",
          nodes: armNodes,
          sides: 8,
          explodeDir: v3(side * 1.05, 0.1, 0.2),
          explodeDistance: u(0.28),
          capStartColor: metalDark,
          capEndColor: metalDark,
        })
      );

      // 3 Splayed Cylindrical Robot Fingers per Hand
      const fingerOffsets = [
        v3(-u(0.022), -u(0.01), u(0.02)),
        v3(0, u(0.018), u(0.024)),
        v3(u(0.022), -u(0.01), u(0.02)),
      ];
      fingerOffsets.forEach((fo, fIdx) => {
        const dir = side > 0 ? v3(fo.x * 0.9, u(0.036) + fo.y, u(0.026) + fo.z) : v3(fo.x, -u(0.042) + fo.y * 0.4, u(0.018) + fo.z * 0.6);
        pieces.push(
          buildCurvedTube({
            id: `finger_${side < 0 ? "l" : "r"}_${fIdx + 1}`,
            name: `${side < 0 ? "Left" : "Right"} Robot Finger #${fIdx + 1}`,
            subtitle: "6-st mini cylinder finger",
            nodes: [
              { pos: add3(handTip, scale3(fo, 0.65)), rx: u(0.013), color: metal },
              { pos: add3(handTip, dir), rx: u(0.011), color: metalLight },
            ],
            sides: 6,
            explodeDir: v3(side * 1.2, 0.1, 0.35),
            explodeDistance: u(0.34),
            capEndColor: metalLight,
          })
        );
      });
    }

    if (includeAcc) {
      // Antenna Spire + Tapered Base + Top Ball
      pieces.push(
        buildAmigurumiLoft({
          id: "antenna",
          name: "Antenna Spire & Ball Tip",
          subtitle: "Flared base cone + slim spire + stuffed tip sphere",
          rings: [
            { y: headTop - u(0.008), rx: u(0.042), rz: u(0.042), color: metalDark },
            { y: headTop + u(0.018), rx: u(0.022), rz: u(0.022), color: metal },
            { y: headTop + u(0.088), rx: u(0.012), rz: u(0.012), color: metal },
            { y: headTop + u(0.106), rx: u(0.03), rz: u(0.03), color: metalLight },
            { y: headTop + u(0.125), rx: u(0.024), rz: u(0.024), color: metal },
            { y: headTop + u(0.136), rx: u(0.01), rz: u(0.01), color: metalDark },
          ],
          sides: 10,
          explodeDir: v3(0, 1.35, 0),
          explodeDistance: u(0.36),
          capTopColor: metalDark,
        })
      );

      // 3D Sculpted Pill-Shaped Eye Visor Hood + Black Recessed Interior
      const visorY = headBot + u(0.17);
      pieces.push(
        buildAmigurumiLoft({
          id: "visor_hood",
          name: "3D Eye Visor Hood",
          subtitle: "Protruding steel pill-shaped eye casing",
          rings: [
            { y: headR * 0.72, rx: headR * 0.94, rz: u(0.056), oz: visorY, color: metal },
            { y: headR * 1.18, rx: headR * 0.9, rz: u(0.052), oz: visorY, color: metalLight },
            { y: headR * 1.24, rx: headR * 0.8, rz: u(0.044), oz: visorY, color: charcoal },
          ],
          sides: 14,
          axis: "z",
          explodeDir: v3(0, 0.25, 1.15),
          explodeDistance: u(0.32),
          capTopColor: charcoal,
        })
      );

      // Twin 3D Cream-Yellow Eyeballs with Sarcastic Half-Lidded Eyelids & Square Black Pupils!
      for (const side of [-1, 1] as const) {
        addSculptedEye(pieces, {
          idPrefix: side < 0 ? "bender_eye_l" : "bender_eye_r",
          label: side < 0 ? "Left Visor Eyeball" : "Right Visor Eyeball",
          cx: side * headR * 0.36,
          cy: visorY - u(0.004),
          cz: headR * 1.14,
          rx: u(0.042),
          ry: u(0.04),
          rz: u(0.038),
          scleraHex: visorCream,
          pupilHex: charcoal,
          pupilScale: 0.34,
          eyelidHex: metalDark,
          eyelidDrop: 0.56,
          explodeDir: v3(side * 0.15, 0.25, 1.3),
          explodeDist: u(0.38),
        });
      }

      // Curved 3D White Robot Tooth-Grill Mouth Plate Wrapping Around Cylinder Face
      pieces.push(
        buildCurvedFrontPlate({
          id: "mouth_grill",
          name: "Curved Tooth-Grill Mouth Plate",
          subtitle: "White curved crochet grill with black embroidered teeth lines",
          cy: headBot + u(0.072),
          radius: headR + u(0.011),
          h: u(0.072),
          arcDeg: 82,
          color: white,
          gridCols: 6,
          gridRows: 2,
          segs: 6,
          explodeDir: v3(0, 0, 1.2),
          explodeDistance: u(0.32),
        })
      );

      // Iconic Crocheted Cuban Cigar with Glowing Ember Tip!
      pieces.push(
        buildCurvedTube({
          id: "bender_cigar",
          name: "Crocheted Cuban Cigar",
          subtitle: "Brown cigar tube with glowing orange-ash ember tip",
          nodes: [
            { pos: v3(u(0.045), headBot + u(0.068), headR + u(0.005)), rx: u(0.014), color: cigarBrown },
            { pos: v3(u(0.088), headBot + u(0.074), headR + u(0.065)), rx: u(0.016), color: cigarBrown },
            { pos: v3(u(0.112), headBot + u(0.078), headR + u(0.105)), rx: u(0.016), color: "#9ca3af" },
            { pos: v3(u(0.122), headBot + u(0.08), headR + u(0.122)), rx: u(0.015), color: emberOrange },
          ],
          sides: 8,
          explodeDir: v3(0.55, 0.1, 1.35),
          explodeDistance: u(0.4),
          capEndColor: emberOrange,
        })
      );

      // Curved Front Chest Compartment Door + 3D Silver Door Knob!
      pieces.push(
        buildCurvedFrontPlate({
          id: "chest_door",
          name: "Chest Storage Door",
          subtitle: "Curved compartment door with dark outline frame",
          cy: torsoBot + u(0.165),
          radius: u(0.166),
          h: u(0.205),
          arcDeg: 64,
          color: metalDark,
          segs: 6,
          explodeDir: v3(0, 0, 1.05),
          explodeDistance: u(0.26),
        })
      );
      pieces.push(
        buildEllipsoid({
          id: "chest_knob",
          name: "Chest Door Handle Knob",
          subtitle: "Stuffed silver bobble handle on right door edge",
          cx: u(0.058),
          cy: torsoBot + u(0.165),
          cz: u(0.172),
          rx: u(0.017),
          ry: u(0.017),
          rz: u(0.018),
          color: metalLight,
          sides: 8,
          bands: 4,
          explodeDir: v3(0.2, 0, 1.25),
          explodeDistance: u(0.34),
        })
      );

      yarn.add("Dark Gunmetal", metalDark, 14, "Accordion Grooves, Visor Rim & Chest Door");
      yarn.add("Cream Yellow", visorCream, 9, "3D Stuffed Visor Eyeballs");
      yarn.add("Crisp White", white, 8, "Curved Tooth Grill");
      yarn.add("Charcoal Black", charcoal, 7, "Visor Interior, Pupils & Grill Embroidery");
      yarn.add("Cigar Brown & Ember", cigarBrown, 4, "Signature Cigar");
    }

    // Complete Written Collector-Grade Pattern for Bender
    parts.push(
      {
        id: "torso",
        name: "Tapered Cylindrical Robot Torso",
        quantity: 1,
        yarnColorName: "Steel Blue-Gray",
        yarnColorHex: metal,
        stuffed: true,
        rounds: generateAmigurumiRounds({
          diameterIn: uIn(0.34),
          heightIn: uIn(0.34),
          yarn: yarnSpec,
          terminology: term,
          shape: "cylinder",
          baseColorName: "Steel Blue-Gray",
          baseColorHex: metal,
          bloRoundAfterBase: true,
          closeBottom: true,
        }),
        finishingNote:
          "Insert a rigid plastic-canvas disc at the BLO base so Bender stands firmly, and gradually add 6 increases across the upper chest for his authentic tapered silhouette.",
      },
      {
        id: "head",
        name: "Domed Cylindrical Robot Head",
        quantity: 1,
        yarnColorName: "Steel Blue-Gray",
        yarnColorHex: metal,
        stuffed: true,
        rounds: generateAmigurumiRounds({
          diameterIn: uIn(0.265),
          heightIn: uIn(0.275),
          yarn: yarnSpec,
          terminology: term,
          shape: "cylinder",
          baseColorName: "Steel Blue-Gray",
          baseColorHex: metal,
          closeBottom: true,
        }),
        finishingNote: "Stuff densely around a central foam tube or wooden dowel so the head cylinder stays crisp and upright.",
      },
      {
        id: "bender_limbs",
        name: "Ribbed Accordion Legs, Suction Feet, Arms & 3-Finger Hands",
        quantity: 2,
        yarnColorName: "Steel Blue-Gray + Dark Gunmetal",
        yarnColorHex: metal,
        stuffed: true,
        rounds: [
          { roundLabel: "Suction Feet (×2)", instruction: `Dark Gunmetal: 6 ${sc} in MR, inc to 24 sts, work 1 BLO rnd, then decrease to 12 sts to form flared suction-cup dome`, stitchCount: 12, colorName: "Dark Gunmetal", colorHex: metalDark },
          { roundLabel: "Accordion Legs (×2)", instruction: `Alternate 2 rnds Steel Blue-Gray ${sc} (12) and 1 rnd Dark Gunmetal BLO ${slst} (12) ×4 repeats for realistic metal ribbing`, stitchCount: 12, colorName: "Steel Blue-Gray", colorHex: metal },
          { roundLabel: "Accordion Arms (×2)", instruction: `Work 10-st ribbed tube over a doubled craft wire / pipe cleaner core (alternate 2 rnds Steel + 1 rnd Gunmetal BLO ×4)`, stitchCount: 10, colorName: "Steel Blue-Gray", colorHex: metal },
          { roundLabel: "3-Finger Hands (×6)", instruction: `Make 3 mini tubes per hand: 6 ${sc} in MR, 4 even rnds of 6 ${sc}; sew in a tripod cluster to each wrist cuff`, stitchCount: 6, colorName: "Steel Blue-Gray", colorHex: metalLight },
        ],
        finishingNote: "Bend Bender's wired right arm upward at the elbow so he can strike his classic confident pose.",
      },
      {
        id: "bender_face_acc",
        name: "3D Visor Hood, Half-Lidded Eyeballs, Tooth Grill, Chest Door & Cigar",
        quantity: 1,
        yarnColorName: "Cream Yellow + White + Black + Cigar Brown",
        yarnColorHex: visorCream,
        stuffed: true,
        rounds: [
          { roundLabel: "3D Visor Hood", instruction: `Steel Gray: ${ch} 12, work oval around both sides (24 sts), then 3 even rnds in BLO to create protruding visor tunnel; line back with Black oval`, stitchCount: 24, colorName: "Steel Blue-Gray", colorHex: metal },
          { roundLabel: "3D Eyeballs (×2)", instruction: `Cream Yellow: 6 ${sc} in MR, inc (12), 2 even rnds, dec (6), stuff tightly; stitch a half-lid in Gunmetal across top & embroider black square pupils`, stitchCount: 12, colorName: "Cream Yellow", colorHex: visorCream },
          { roundLabel: "Curved Tooth Grill", instruction: `White: ${ch} 11, turn; Rows 1–5: 10 ${sc}; surface-stitch 5 vertical & 1 horizontal black grid lines`, stitchCount: 10, colorName: "Crisp White", colorHex: white },
          { roundLabel: "Antenna Spire", instruction: `Steel Gray: 6 ${sc} in MR, (1 ${sc}, inc)×3 (9), (1 ${sc}, inv dec)×3 (6) for ball tip, 6 even rnds over pipe cleaner, flare base to 12 sts`, stitchCount: 12, colorName: "Steel Blue-Gray", colorHex: metal },
          { roundLabel: "Chest Door + Knob", instruction: `Dark Gunmetal: ${ch} 11, work 10 rows of 10 ${sc}; border with Black ${slst}; sew a 6-st silver bobble knob on the right side`, stitchCount: 10, colorName: "Dark Gunmetal", colorHex: metalDark },
          { roundLabel: "Cuban Cigar", instruction: `Orange: 6 ${sc} in MR; R2 Gray ${sc} around; R3–R8 Brown ${sc} around, stuff lightly and tack to corner of tooth grill`, stitchCount: 6, colorName: "Cigar Brown", colorHex: cigarBrown },
        ],
        finishingNote: "Recess the two stuffed eyeballs snugly inside the visor hood and tilt the half-lids slightly inward for Bender's trademark expression.",
      }
    );

    assemblySteps.push(
      "Sew both ribbed accordion legs & flared suction feet cleanly to the reinforced BLO torso base.",
      "Whipstitch the domed robot head onto the torso neck bevel and sew the pipe-cleaner-stiffened antenna spire dead-center on the crown.",
      "Sew the 3D visor hood high on the front face, tuck both stuffed half-lidded cream eyeballs inside, and stitch the curved embroidered tooth grill below.",
      "Attach the curved chest compartment door with its 3D silver handle knob, sew both wired 3-fingered accordion arms at shoulder height, and tack the Cuban cigar at the mouth corner."
    );
  }
  // ==========================================================================
  // 2. LORD NIBBLER — COLLECTOR-GRADE DETAIL
  // ==========================================================================
  else if (charId === "nibbler") {
    const jetBlack = "#1d2229";
    const charcoal = "#2d3540";
    const royalRed = "#c42424";
    const white = "#f8fafc";
    const gold = "#eab308";
    const earPink = "#ef9fb1";
    const mouthPink = "#e16f85";
    safetyEyesLabel = `3 huge 3D stuffed white eyeballs with ${safetyEyeMm} mm glossy black pupils (2 front + 1 on arched head stalk)`;

    const legH = u(0.16);
    const torsoBot = legH;
    const torsoTop = u(0.45);

    // Chubby Pear Body with Folded Crisp White Diaper & Gold Safety Pin
    pieces.push(
      buildAmigurumiLoft({
        id: "torso",
        name: "Nibbler Body & Folded Diaper",
        subtitle: "Chubby pear torso · White diaper → Jet Black chest",
        rings: [
          { y: torsoBot, rx: u(0.155), rz: u(0.152), color: white },
          { y: torsoBot + u(0.06), rx: u(0.188), rz: u(0.182), color: white },
          { y: torsoBot + u(0.125), rx: u(0.192), rz: u(0.184), color: white },
          { y: torsoBot + u(0.15), rx: u(0.18), rz: u(0.175), color: jetBlack },
          { y: torsoBot + u(0.22), rx: u(0.158), rz: u(0.152), color: jetBlack },
          { y: torsoTop, rx: u(0.12), rz: u(0.118), color: jetBlack },
        ],
        sides: 16,
        explodeDir: v3(0, 0, 0),
        explodeDistance: 0,
        capBottomColor: white,
      })
    );
    // Gold Diaper Safety Pin Accent
    pieces.push(
      buildCurvedTube({
        id: "diaper_pin",
        name: "Gold Diaper Safety Pin",
        subtitle: "Embroidered gold diaper pin",
        nodes: [
          { pos: v3(u(0.085), torsoBot + u(0.095), u(0.172)), rx: u(0.009), color: gold },
          { pos: v3(u(0.115), torsoBot + u(0.1), u(0.155)), rx: u(0.012), color: gold },
          { pos: v3(u(0.132), torsoBot + u(0.095), u(0.135)), rx: u(0.009), color: gold },
        ],
        sides: 6,
        explodeDir: v3(0.5, 0, 1.1),
        explodeDistance: u(0.3),
      })
    );

    // Oversized Wide Plush Nibblonian Head (16-sided smooth!)
    const headBot = torsoTop - u(0.02);
    const headH = u(0.38);
    const headRX = u(0.228);
    const headRZ = u(0.205);
    pieces.push(
      buildAmigurumiLoft({
        id: "head",
        name: "Nibbler Oversized Plush Head",
        subtitle: "Wide adorable Nibblonian head · Jet Black",
        rings: makeSphereRings(headBot, headH, headRX, headRZ, 8, () => jetBlack),
        sides: 16,
        explodeDir: v3(0, 1, 0),
        explodeDistance: u(0.24),
        capTopColor: jetBlack,
        capBottomColor: jetBlack,
      })
    );

    // Stubby Black Legs & Cute Paws + Expressive Raised Arms
    addDetailedHumanoidLimbs({
      legH,
      legR: u(0.052),
      legX: u(0.088),
      soleHex: charcoal,
      shoeColorName: "Jet Black Paws",
      shoeHex: jetBlack,
      shoeStyle: "paw",
      pantsColorName: "Jet Black",
      pantsHex: jetBlack,
      armLen: u(0.21),
      armR: u(0.04),
      shoulderY: torsoTop - u(0.03),
      shoulderX: u(0.15),
      handColorName: "Jet Black",
      handHex: jetBlack,
      sleeveColorName: "Jet Black",
      sleeveHex: jetBlack,
      poseStyle: "cheerful",
    });

    // 2 Huge Bulbous 3D Front Eyeballs + Cheerful Pink Mouth + Twin White Fangs!
    const eyeY = headBot + headH * 0.57;
    for (const side of [-1, 1] as const) {
      addSculptedEye(pieces, {
        idPrefix: side < 0 ? "nibbler_eye_l" : "nibbler_eye_r",
        label: side < 0 ? "Left Front Eye" : "Right Front Eye",
        cx: side * headRX * 0.44,
        cy: eyeY,
        cz: headRZ * 0.85,
        rx: u(0.064),
        ry: u(0.064),
        rz: u(0.052),
        scleraHex: white,
        pupilHex: "#0f172a",
        pupilScale: 0.48,
        explodeDir: v3(side * 0.2, 0.2, 1.25),
        explodeDist: u(0.34),
      });
    }

    // Wide Happy Pink Mouth + Twin Sharp Cute White Fangs!
    pieces.push(
      buildCurvedFrontPlate({
        id: "nibbler_mouth",
        name: "Nibbler Cheerful Mouth",
        subtitle: "Wide pink crocheted mouth patch",
        cy: headBot + headH * 0.27,
        radius: headRZ * 0.96,
        h: u(0.056),
        arcDeg: 52,
        color: mouthPink,
        segs: 6,
        explodeDir: v3(0, -0.1, 1.2),
        explodeDistance: u(0.3),
      })
    );
    for (const side of [-1, 1] as const) {
      pieces.push(
        buildAmigurumiLoft({
          id: side < 0 ? "fang_l" : "fang_r",
          name: side < 0 ? "Left Fang" : "Right Fang",
          subtitle: "Tiny pointed white crochet fang",
          rings: [
            { y: headBot + headH * 0.34, rx: u(0.015), rz: u(0.012), ox: side * u(0.044), oz: headRZ * 0.96, color: white },
            { y: headBot + headH * 0.25, rx: u(0.004), rz: u(0.004), ox: side * u(0.044), oz: headRZ * 0.99, color: white },
          ],
          sides: 6,
          explodeDir: v3(side * 0.2, -0.1, 1.3),
          explodeDistance: u(0.34),
          capBottomColor: white,
        })
      );
    }

    // Gracefully Arched Third-Eye Stalk + Huge 3D Stalk Eyeball!
    const stalkTip = v3(0, headBot + headH + u(0.145), u(0.055));
    pieces.push(
      buildCurvedTube({
        id: "third_eye_stalk",
        name: "Arched Third-Eye Stalk",
        subtitle: "Wire-cored curved black antenna stalk",
        nodes: [
          { pos: v3(0, headBot + headH - u(0.025), 0), rx: u(0.03), color: jetBlack },
          { pos: v3(0, headBot + headH + u(0.045), u(0.015)), rx: u(0.02), color: jetBlack },
          { pos: v3(0, headBot + headH + u(0.1), u(0.038)), rx: u(0.018), color: jetBlack },
          { pos: stalkTip, rx: u(0.024), color: jetBlack },
        ],
        sides: 8,
        explodeDir: v3(0, 1.35, 0.2),
        explodeDistance: u(0.34),
      })
    );
    addSculptedEye(pieces, {
      idPrefix: "third_eye",
      label: "Stalked Third Eyeball",
      cx: stalkTip.x,
      cy: stalkTip.y + u(0.022),
      cz: stalkTip.z + u(0.018),
      rx: u(0.052),
      ry: u(0.052),
      rz: u(0.048),
      scleraHex: white,
      pupilHex: "#0f172a",
      pupilScale: 0.45,
      explodeDir: v3(0, 1.4, 0.4),
      explodeDist: u(0.42),
    });

    // Twin Pointed Bat Ears with Recessed Soft-Pink Inner Ears!
    for (const side of [-1, 1] as const) {
      pieces.push(
        buildCurvedTube({
          id: side < 0 ? "ear_l" : "ear_r",
          name: side < 0 ? "Left Pointed Bat Ear" : "Right Pointed Bat Ear",
          subtitle: "Sculpted black outer ear cone",
          nodes: [
            { pos: v3(side * headRX * 0.78, headBot + headH * 0.68, -u(0.01)), rx: u(0.056), ry: u(0.032), color: jetBlack },
            { pos: v3(side * headRX * 1.12, headBot + headH * 0.88, -u(0.018)), rx: u(0.038), ry: u(0.024), color: jetBlack },
            { pos: v3(side * headRX * 1.38, headBot + headH * 1.08, -u(0.022)), rx: u(0.014), ry: u(0.012), color: jetBlack },
          ],
          sides: 8,
          explodeDir: v3(side * 1.25, 0.65, 0),
          explodeDistance: u(0.34),
          capEndColor: jetBlack,
        })
      );
      pieces.push(
        buildCurvedTube({
          id: side < 0 ? "ear_inner_l" : "ear_inner_r",
          name: side < 0 ? "Left Pink Inner Ear" : "Right Pink Inner Ear",
          subtitle: "Soft pink inner ear insert",
          nodes: [
            { pos: v3(side * headRX * 0.86, headBot + headH * 0.72, u(0.018)), rx: u(0.032), ry: u(0.014), color: earPink },
            { pos: v3(side * headRX * 1.1, headBot + headH * 0.88, u(0.008)), rx: u(0.022), ry: u(0.011), color: earPink },
            { pos: v3(side * headRX * 1.28, headBot + headH * 1.0, u(0.001)), rx: u(0.009), ry: u(0.007), color: earPink },
          ],
          sides: 6,
          explodeDir: v3(side * 1.3, 0.68, 0.25),
          explodeDistance: u(0.38),
          capEndColor: earPink,
        })
      );
    }

    if (includeAcc) {
      // Flowing Layered Royal-Red Cape with High Standing Collar, Gold Hem Trim & 3D Gold Medallion Clasp!
      pieces.push(
        buildCurvedShell({
          id: "royal_cape",
          name: "Royal Red Cape with Gold Trim",
          subtitle: "Flared red cape with metallic gold hem",
          yTop: torsoTop,
          yBot: legH * 0.28,
          topRadiusX: u(0.15),
          topRadiusZ: u(0.145),
          botRadiusX: u(0.285),
          botRadiusZ: u(0.27),
          arcDeg: 255,
          color: royalRed,
          trimColor: gold,
          rows: 5,
          segs: 12,
          explodeDir: v3(0, 0.1, -1.35),
          explodeDistance: u(0.38),
        })
      );
      pieces.push(
        buildCurvedShell({
          id: "cape_collar",
          name: "High Upturned Royal Cape Collar",
          subtitle: "Stiffened flared red collar framing head",
          yTop: torsoTop + u(0.075),
          yBot: torsoTop - u(0.01),
          topRadiusX: u(0.215),
          topRadiusZ: u(0.2),
          botRadiusX: u(0.148),
          botRadiusZ: u(0.142),
          arcDeg: 235,
          color: royalRed,
          rows: 3,
          segs: 10,
          explodeDir: v3(0, 0.45, -1.2),
          explodeDistance: u(0.38),
        })
      );
      pieces.push(
        buildEllipsoid({
          id: "cape_clasp",
          name: "3D Gold Medallion Cape Clasp",
          subtitle: "Raised metallic gold clasp at throat",
          cx: 0,
          cy: torsoTop - u(0.02),
          cz: u(0.142),
          rx: u(0.032),
          ry: u(0.032),
          rz: u(0.018),
          color: gold,
          sides: 8,
          bands: 4,
          explodeDir: v3(0, 0.1, 1.25),
          explodeDistance: u(0.34),
        })
      );
    }

    yarn.add("Jet Black", jetBlack, 4 * Math.PI * Math.pow(uIn(0.22), 2) + 20, "Head, Body, Ears & Limbs");
    yarn.add("Crisp White", white, 22, "Diaper, 3 Eyeballs & Fangs");
    yarn.add("Royal Crimson Red", royalRed, uIn(0.7) * uIn(0.45), "Cape & High Collar");
    yarn.add("Metallic Gold", gold, 7, "Cape Hem, Clasp & Diaper Pin");
    yarn.add("Blush Pink", earPink, 6, "Inner Ears & Mouth");

    parts.push(
      {
        id: "torso",
        name: "Chubby Body & Folded Diaper",
        quantity: 1,
        yarnColorName: "Crisp White + Jet Black",
        yarnColorHex: jetBlack,
        stuffed: true,
        rounds: generateAmigurumiRounds({
          diameterIn: uIn(0.38),
          heightIn: uIn(0.29),
          yarn: yarnSpec,
          terminology: term,
          shape: "sphere",
          baseColorName: "Crisp White",
          baseColorHex: white,
          colorBands: [
            { fromFrac: 0, colorName: "Crisp White", colorHex: white, note: "Work FLO diaper waist fold on last white rnd" },
            { fromFrac: 0.48, colorName: "Jet Black", colorHex: jetBlack },
          ],
        }),
        finishingNote: "Embroider a tiny metallic gold safety pin on the right side of the crisp white diaper.",
      },
      {
        id: "head",
        name: "Oversized Nibblonian Head & Fanged Smile",
        quantity: 1,
        yarnColorName: "Jet Black",
        yarnColorHex: jetBlack,
        stuffed: true,
        rounds: generateAmigurumiRounds({
          diameterIn: uIn(0.45),
          heightIn: uIn(0.38),
          yarn: yarnSpec,
          terminology: term,
          shape: "sphere",
          baseColorName: "Jet Black",
          baseColorHex: jetBlack,
        }),
        finishingNote: "Sew a curved pink mouth oval low on the face and stitch two tiny white picot fangs along the upper lip.",
      },
      {
        id: "nibbler_eyes_ears",
        name: "3 Bulbous Eyeballs, Arched Third-Eye Stalk & Pink-Lined Bat Ears",
        quantity: 1,
        yarnColorName: "Crisp White + Jet Black + Blush Pink",
        yarnColorHex: white,
        stuffed: true,
        rounds: [
          { roundLabel: "3D Eyeballs (×3)", instruction: `White: 6 ${sc} in MR, inc (12), (1 ${sc}, inc)×6 (18), 2 even rnds, (1 ${sc}, inv dec)×6 (12), insert ${safetyEyeMm} mm pupil, stuff firmly & close`, stitchCount: 18, colorName: "Crisp White", colorHex: white },
          { roundLabel: "Arched Eye Stalk", instruction: `Jet Black: 6 ${sc} in MR, 9 even rnds (6 sts) around a bent pipe cleaner so stalk arches gracefully forward`, stitchCount: 6, colorName: "Jet Black", colorHex: jetBlack },
          { roundLabel: "Pointed Ears (×2)", instruction: `Jet Black: 4 ${sc} in MR, increase gradually to 16 sts over 6 rnds, flatten without stuffing; sew small pink triangle inner ears inside`, stitchCount: 16, colorName: "Jet Black", colorHex: jetBlack },
        ],
        finishingNote: "Anchor the two front eyeballs wide apart on the face and mount the third eyeball proudly on top of the arched black stalk.",
      },
      {
        id: "nibbler_cape",
        name: "Royal Red Cape, High Collar & Gold Medallion Clasp",
        quantity: 1,
        yarnColorName: "Royal Crimson Red + Metallic Gold",
        yarnColorHex: royalRed,
        stuffed: false,
        rounds: [
          { roundLabel: "Cape Body", instruction: `Red: ${ch} 24, turn; work 12 rows increasing 2 sts on every even row to flare smoothly; finish bottom hem with 1 row Metallic Gold ${sc}`, stitchCount: 36, colorName: "Royal Crimson Red", colorHex: royalRed },
          { roundLabel: "High Collar", instruction: `Join Red along neck edge of cape, work 4 rows of ${sc} with (3 ${sc}, inc) on Row 3 so collar flares dramatically upward`, stitchCount: 28, colorName: "Royal Crimson Red", colorHex: royalRed },
          { roundLabel: "Gold Clasp", instruction: `Metallic Gold: 8 ${sc} in MR, ${slst} to close, sew at center throat joining cape ties`, stitchCount: 8, colorName: "Metallic Gold", colorHex: gold },
        ],
        finishingNote: "Drape the cape over Nibbler's shoulders so the high red collar frames his ears and the gold medallion gleams at his throat.",
      }
    );

    assemblySteps.push(
      "Sew the chubby diapered torso to the stubby paws, attach the cheerful raised arms, and whipstitch the oversized black head firmly onto the neck.",
      "Sew both pink-lined bat ears at 45° angles on the upper head sides and mount the wire-cored third-eye stalk on the crown.",
      "Sew all three stuffed 3D eyeballs cleanly in place, then stitch the pink mouth oval and twin white fangs below the front eyes.",
      "Fasten the gold-trimmed royal red cape and high upturned collar around the neck with the 3D gold medallion clasp."
    );
  }
  // ==========================================================================
  // 3–9. ALL 7 HUMANOID / ALIEN MAIN CAST MEMBERS (FRY, LEELA, ZOIDBERG,
  //      FARNSWORTH, AMY, HERMES, ZAPP) — COLLECTOR-GRADE DETAIL
  // ==========================================================================
  else {
    interface CastProfile {
      skinName: string;
      skinHex: string;
      hairName: string;
      hairHex: string;
      shirtName: string;
      shirtHex: string;
      pantsName: string;
      pantsHex: string;
      shoeName: string;
      shoeHex: string;
      soleHex: string;
      shoeStyle: "sneaker" | "tall_boot" | "sandal" | "slipper" | "dress";
      shoeAccentHex?: string;
      sleeveName: string;
      sleeveHex: string;
      sleeveStripeHex?: string;
      cuffBandHex?: string;
      handName: string;
      handHex: string;
      beltName?: string;
      beltHex?: string;
      buckleHex?: string;
      leftWristName?: string;
      leftWristHex?: string;
      pose: "relaxed" | "heroic" | "hunched" | "cheerful";
      torsoR: number;
      headRX: number;
      headRZ: number;
      headH: number;
      jawTaper: number;
      mouthHex: string;
      smileCurve: number;
      noseScale: number;
      noseDroop?: number;
      cheekHex?: string;
      earringsHex?: string;
      hairCapStart: number;
    }

    const profiles: Record<Exclude<CrochetCharacterId, "bender" | "nibbler">, CastProfile> = {
      fry: {
        skinName: "Warm Peach",
        skinHex: "#f3c7a0",
        hairName: "Tangerine Orange",
        hairHex: "#e65c19",
        shirtName: "Crisp White Tee",
        shirtHex: "#f8fafc",
        pantsName: "Denim Blue Jeans",
        pantsHex: "#2f5d8c",
        shoeName: "Slate & White Sneakers",
        shoeHex: "#334155",
        soleHex: "#f1f5f9",
        shoeStyle: "sneaker",
        shoeAccentHex: "#f8fafc",
        sleeveName: "Crimson Jacket Red",
        sleeveHex: "#c92a2a",
        handName: "Warm Peach",
        handHex: "#f3c7a0",
        beltName: "Dark Leather Belt",
        beltHex: "#1e293b",
        buckleHex: "#d4af37",
        pose: "relaxed",
        torsoR: u(0.145),
        headRX: u(0.158),
        headRZ: u(0.152),
        headH: u(0.325),
        jawTaper: 0.9,
        mouthHex: "#8c4a3c",
        smileCurve: 0.75,
        noseScale: 1.0,
        hairCapStart: 0.62,
      },
      leela: {
        skinName: "Warm Peach",
        skinHex: "#f3c7a0",
        hairName: "Royal Purple",
        hairHex: "#7c3aed",
        shirtName: "Ribbed White Tank",
        shirtHex: "#f8fafc",
        pantsName: "Charcoal Leggings",
        pantsHex: "#272e3a",
        shoeName: "Cuffed Slate Boots",
        shoeHex: "#1e293b",
        soleHex: "#0f172a",
        shoeStyle: "tall_boot",
        shoeAccentHex: "#334155",
        sleeveName: "Warm Peach",
        sleeveHex: "#f3c7a0",
        handName: "Warm Peach",
        handHex: "#f3c7a0",
        beltName: "Charcoal Belt",
        beltHex: "#111827",
        buckleHex: "#94a3b8",
        leftWristName: "Lime Wristlojackimator",
        leftWristHex: "#65a30d",
        pose: "heroic",
        torsoR: u(0.132),
        headRX: u(0.154),
        headRZ: u(0.148),
        headH: u(0.32),
        jawTaper: 0.85,
        mouthHex: "#d66b85",
        smileCurve: 0.45,
        noseScale: 0.88,
        hairCapStart: 0.62,
      },
      zoidberg: {
        skinName: "Coral Lobster Red",
        skinHex: "#dd524c",
        hairName: "Coral Lobster Red",
        hairHex: "#dd524c",
        shirtName: "Teal Doctor Scrubs",
        shirtHex: "#468989",
        pantsName: "Teal Doctor Scrubs",
        pantsHex: "#468989",
        shoeName: "Coral Feet & Brown Sandals",
        shoeHex: "#dd524c",
        soleHex: "#78350f",
        shoeStyle: "sandal",
        shoeAccentHex: "#78350f",
        sleeveName: "White Lab Coat",
        sleeveHex: "#f8fafc",
        cuffBandHex: "#e2e8f0",
        handName: "Coral Pincer Claws",
        handHex: "#dd524c",
        pose: "cheerful",
        torsoR: u(0.168),
        headRX: u(0.164),
        headRZ: u(0.156),
        headH: u(0.31),
        jawTaper: 1.04,
        mouthHex: "#991b1b",
        smileCurve: 0,
        noseScale: 0,
        hairCapStart: 1.05,
      },
      farnsworth: {
        skinName: "Pale Peach",
        skinHex: "#f2c6a0",
        hairName: "Snow White",
        hairHex: "#f8fafc",
        shirtName: "Powder Blue Turtleneck",
        shirtHex: "#95bfe3",
        pantsName: "Slate Trousers",
        pantsHex: "#475569",
        shoeName: "Cozy Gray Slippers",
        shoeHex: "#94a3b8",
        soleHex: "#64748b",
        shoeStyle: "slipper",
        shoeAccentHex: "#cbd5e1",
        sleeveName: "White Lab Coat",
        sleeveHex: "#f8fafc",
        handName: "Pale Peach",
        handHex: "#f2c6a0",
        pose: "hunched",
        torsoR: u(0.138),
        headRX: u(0.146),
        headRZ: u(0.148),
        headH: u(0.34),
        jawTaper: 0.88,
        mouthHex: "#8c4a3c",
        smileCurve: -0.55,
        noseScale: 1.15,
        noseDroop: 1.0,
        hairCapStart: 1.05,
      },
      amy: {
        skinName: "Warm Peach",
        skinHex: "#f3c7a0",
        hairName: "Jet Black",
        hairHex: "#1b2230",
        shirtName: "Bubblegum Pink Tracksuit",
        shirtHex: "#ec6fa5",
        pantsName: "Bubblegum Pink Tracksuit",
        pantsHex: "#ec6fa5",
        shoeName: "White & Pink Sneakers",
        shoeHex: "#f8fafc",
        soleHex: "#e2e8f0",
        shoeStyle: "sneaker",
        shoeAccentHex: "#ec6fa5",
        sleeveName: "Bubblegum Pink",
        sleeveHex: "#ec6fa5",
        sleeveStripeHex: "#f8fafc",
        handName: "Warm Peach",
        handHex: "#f3c7a0",
        pose: "cheerful",
        torsoR: u(0.13),
        headRX: u(0.154),
        headRZ: u(0.148),
        headH: u(0.315),
        jawTaper: 0.86,
        mouthHex: "#db5a7e",
        smileCurve: 0.95,
        noseScale: 0.78,
        cheekHex: "#f9a8c9",
        earringsHex: "#eab308",
        hairCapStart: 0.6,
      },
      hermes: {
        skinName: "Warm Chestnut",
        skinHex: "#8d5524",
        hairName: "Espresso Brown",
        hairHex: "#472c23",
        shirtName: "Olive Bureaucrat Shirt",
        shirtHex: "#8b9d5b",
        pantsName: "Chocolate Slacks",
        pantsHex: "#5a3c32",
        shoeName: "Dark Espresso Dress Shoes",
        shoeHex: "#36201a",
        soleHex: "#1f120e",
        shoeStyle: "dress",
        sleeveName: "Olive Bureaucrat",
        sleeveHex: "#8b9d5b",
        handName: "Warm Chestnut",
        handHex: "#8d5524",
        beltName: "Dark Leather Belt",
        beltHex: "#2d1a14",
        buckleHex: "#eab308",
        pose: "relaxed",
        torsoR: u(0.168),
        headRX: u(0.162),
        headRZ: u(0.155),
        headH: u(0.32),
        jawTaper: 1.0,
        mouthHex: "#592b18",
        smileCurve: 0.7,
        noseScale: 1.25,
        hairCapStart: 0.62,
      },
      zapp: {
        skinName: "Warm Peach",
        skinHex: "#f3c7a0",
        hairName: "Golden Blonde",
        hairHex: "#ecc654",
        shirtName: "Velour Crimson",
        shirtHex: "#c92030",
        pantsName: "Warm Peach (Bare Thighs)",
        pantsHex: "#f3c7a0",
        shoeName: "Tall White Go-Go Boots",
        shoeHex: "#f8fafc",
        soleHex: "#cbd5e1",
        shoeStyle: "tall_boot",
        shoeAccentHex: "#ffffff",
        sleeveName: "Velour Crimson",
        sleeveHex: "#c92030",
        cuffBandHex: "#f8fafc",
        handName: "White Gauntlet Gloves",
        handHex: "#f8fafc",
        beltName: "Metallic Gold DOOP Belt",
        beltHex: "#eab308",
        buckleHex: "#fde047",
        pose: "heroic",
        torsoR: u(0.158),
        headRX: u(0.156),
        headRZ: u(0.15),
        headH: u(0.325),
        jawTaper: 1.04,
        mouthHex: "#9b4d3e",
        smileCurve: 0.35,
        noseScale: 1.05,
        hairCapStart: 0.64,
      },
    };

    const p = profiles[charId];
    const legH = u(0.28);
    const torsoBot = legH;
    const torsoTop = u(0.615);
    const neckY = torsoTop + u(0.02);

    // 1. High-Resolution 16-Sided Sculpted Torso with Anatomical Waist, Chest & Neck Cylinder
    const chestScale = charId === "zapp" ? 1.12 : charId === "leela" || charId === "amy" ? 0.96 : 1.02;
    const bellyScale = charId === "zoidberg" || charId === "hermes" ? 1.1 : 0.98;
    const torsoRings: LoftRing[] = [
      { y: torsoBot, rx: p.torsoR * 1.02, rz: p.torsoR * 0.94, color: p.pantsHex },
      { y: torsoBot + u(0.055), rx: p.torsoR * bellyScale, rz: p.torsoR * 0.98 * bellyScale, color: p.beltHex ?? p.shirtHex },
      { y: torsoBot + u(0.115), rx: p.torsoR * (bellyScale * 0.98), rz: p.torsoR * 0.94 * bellyScale, color: p.shirtHex },
      { y: torsoBot + u(0.22), rx: p.torsoR * chestScale, rz: p.torsoR * 0.9 * chestScale, color: p.shirtHex },
      { y: torsoTop - u(0.025), rx: p.torsoR * 0.88 * chestScale, rz: p.torsoR * 0.76, color: p.shirtHex },
      { y: neckY, rx: u(0.064), rz: u(0.064), color: charId === "farnsworth" ? p.shirtHex : p.skinHex },
    ];
    pieces.push(
      buildAmigurumiLoft({
        id: "torso",
        name: `${charSpec.shortName} Sculpted Torso`,
        subtitle: `16-segment spiral body · ${p.pantsName} → ${p.shirtName}`,
        rings: torsoRings,
        sides: 16,
        explodeDir: v3(0, 0, 0),
        explodeDistance: 0,
        capBottomColor: p.pantsHex,
        capTopColor: charId === "farnsworth" ? p.shirtHex : p.skinHex,
      })
    );

    // Raised 3D Belt & Buckle (Fry, Leela, Hermes, Zapp)
    if (p.beltHex && p.buckleHex) {
      pieces.push(
        buildEllipsoid({
          id: "belt_buckle",
          name: `${charSpec.shortName} Belt Buckle`,
          subtitle: "3D raised crocheted belt buckle",
          cx: 0,
          cy: torsoBot + u(0.072),
          cz: p.torsoR * 0.99 * bellyScale,
          rx: charId === "zapp" ? u(0.044) : u(0.028),
          ry: charId === "zapp" ? u(0.03) : u(0.02),
          rz: u(0.014),
          color: p.buckleHex,
          sides: 8,
          bands: 3,
          explodeDir: v3(0, 0, 1.2),
          explodeDistance: u(0.3),
        })
      );
      yarn.add(p.beltName ?? "Belt", p.beltHex, 6, "Belt & Buckle");
    }

    // 2. High-Resolution 16-Sided Sculpted Head with Natural Jaw Taper & Hairline Cap!
    const headBot = neckY - u(0.015);
    const headOz = charId === "farnsworth" ? u(0.032) : 0; // Professor's subtle forward hunched head!
    pieces.push(
      buildAmigurumiLoft({
        id: "head",
        name: `${charSpec.shortName} Sculpted Head`,
        subtitle: `16-segment plush head · ${p.skinName}`,
        rings: makeSphereRings(
          headBot,
          p.headH,
          p.headRX,
          p.headRZ,
          8,
          () => p.skinHex,
          0,
          headOz,
          p.jawTaper
        ),
        sides: 16,
        explodeDir: v3(0, 1, 0),
        explodeDistance: u(0.24),
        capTopColor: p.hairCapStart < 0.95 ? p.hairHex : p.skinHex,
        capBottomColor: p.skinHex,
        colorAt: (b, _s, _sides, angle) => {
          const frac = (b + 0.5) / 8;
          // Angle 0 is +Z (face front), PI is -Z (back of head)
          const isBack = Math.cos(angle) < -0.15;
          const isSideBack = Math.cos(angle) < 0.25;
          if (p.hairCapStart < 0.95) {
            if (frac >= p.hairCapStart + 0.1) return p.hairHex;
            if (isBack && frac >= 0.28) return p.hairHex;
            if (isSideBack && frac >= 0.48) return p.hairHex;
          }
          return p.skinHex;
        },
      })
    );

    // 3. Sculpted Legs, Shoes/Boots & Articulated Curved Arms
    addDetailedHumanoidLimbs({
      legH,
      legR: u(0.05),
      legX: u(0.072),
      soleHex: p.soleHex,
      shoeColorName: p.shoeName,
      shoeHex: p.shoeHex,
      shoeStyle: p.shoeStyle,
      shoeAccentHex: p.shoeAccentHex,
      pantsColorName: p.pantsName,
      pantsHex: p.pantsHex,
      armLen: u(0.3),
      armR: u(0.038),
      shoulderY: torsoTop - u(0.035),
      shoulderX: p.torsoR * chestScale * 0.96,
      handColorName: p.handName,
      handHex: p.handHex,
      sleeveColorName: p.sleeveName,
      sleeveHex: p.sleeveHex,
      sleeveStripeHex: p.sleeveStripeHex,
      cuffBandHex: p.cuffBandHex,
      leftWristAccentName: p.leftWristName,
      leftWristAccentHex: p.leftWristHex,
      poseStyle: p.pose,
      skipHands: charId === "zoidberg", // Zoidberg gets custom 2-prong crab claws!
    });

    // 4. Sculpted 3D Facial Anatomy (Nose, Ears, Cheeks, Mouth, 3D Eyeballs, Eyelids, Brows!)
    const eyeY = headBot + p.headH * 0.54;
    if (charId !== "zoidberg") {
      addHumanoidFaceDetails(pieces, {
        headBot,
        headH: p.headH,
        headRX: p.headRX,
        headRZ: p.headRZ + headOz * 0.5,
        skinHex: p.skinHex,
        mouthHex: p.mouthHex,
        cheekHex: p.cheekHex,
        earringsHex: p.earringsHex,
        noseScale: p.noseScale,
        noseDroop: p.noseDroop,
        smileCurve: p.smileCurve,
        u,
      });
    }

    if (charId === "leela") {
      // Iconic Oversized 3D Cyclops Eyeball with Purple Iris, Glossy Pupil, Sculpted Eyelid, Lashes & Arched Purple Brow!
      safetyEyesLabel = `1 large stuffed 3D Cyclops eyeball (${safetyEyeMm + 4} mm pupil + purple iris + curved lashes)`;
      addSculptedEye(pieces, {
        idPrefix: "cyclops_eye",
        label: "Leela 3D Cyclops Eye",
        cx: 0,
        cy: eyeY + u(0.008),
        cz: p.headRZ * 0.9,
        rx: u(0.072),
        ry: u(0.062),
        rz: u(0.048),
        scleraHex: "#f8fafc",
        irisHex: "#6d28d9",
        pupilHex: "#0f172a",
        pupilScale: 0.36,
        eyelidHex: p.skinHex,
        eyelidDrop: 0.72,
        lashHex: "#0f172a",
        browHex: p.hairHex,
        explodeDir: v3(0, 0.2, 1.3),
        explodeDist: u(0.34),
      });
      yarn.add("Crisp White", "#f8fafc", 8, "Cyclops Eye & Tank Top");
    } else if (charId === "farnsworth") {
      // Thick 3D Cylindrical Bottle-Bottom Spectacles + Dark Rims + Nose Bridge + Temple Arms!
      safetyEyesLabel = "Thick 3D crocheted cylindrical bottle-bottom spectacles with dark slate rims (no safety eyes needed)";
      const gz = p.headRZ + headOz + u(0.024);
      for (const side of [-1, 1] as const) {
        pieces.push(
          buildAmigurumiLoft({
            id: side < 0 ? "spec_l" : "spec_r",
            name: side < 0 ? "Left Thick Bottle-Bottom Lens" : "Right Thick Bottle-Bottom Lens",
            subtitle: "3D extruded thick spectacle barrel",
            rings: [
              { y: gz - u(0.022), rx: u(0.056), rz: u(0.056), ox: side * p.headRX * 0.44, oz: eyeY, color: "#475569" },
              { y: gz + u(0.022), rx: u(0.056), rz: u(0.056), ox: side * p.headRX * 0.44, oz: eyeY, color: "#64748b" },
              { y: gz + u(0.026), rx: u(0.046), rz: u(0.046), ox: side * p.headRX * 0.44, oz: eyeY, color: "#e2e8f0" },
            ],
            sides: 12,
            axis: "z",
            explodeDir: v3(side * 0.2, 0.15, 1.3),
            explodeDistance: u(0.36),
            capTopColor: "#f1f5f9",
          })
        );
        // Temple arm wrapping to ear
        pieces.push(
          buildCurvedTube({
            id: side < 0 ? "spec_arm_l" : "spec_arm_r",
            name: side < 0 ? "Left Spectacle Temple Arm" : "Right Spectacle Temple Arm",
            subtitle: "Wire-wrapped gray glasses arm",
            nodes: [
              { pos: v3(side * (p.headRX * 0.44 + u(0.052)), eyeY, gz), rx: u(0.008), color: "#334155" },
              { pos: v3(side * p.headRX * 1.01, eyeY - u(0.008), headOz), rx: u(0.008), color: "#334155" },
            ],
            sides: 6,
            explodeDir: v3(side * 0.9, 0.15, 0.8),
            explodeDistance: u(0.34),
          })
        );
      }
      // Nose bridge connecting spectacles
      pieces.push(
        buildCurvedTube({
          id: "spec_bridge",
          name: "Spectacles Nose Bridge",
          subtitle: "Ch-3 bridge connecting thick lenses",
          nodes: [
            { pos: v3(-p.headRX * 0.16, eyeY + u(0.008), gz + u(0.01)), rx: u(0.01), color: "#334155" },
            { pos: v3(0, eyeY + u(0.016), gz + u(0.018)), rx: u(0.01), color: "#334155" },
            { pos: v3(p.headRX * 0.16, eyeY + u(0.008), gz + u(0.01)), rx: u(0.01), color: "#334155" },
          ],
          sides: 6,
          explodeDir: v3(0, 0.2, 1.35),
          explodeDistance: u(0.36),
        })
      );
    } else if (charId === "hermes") {
      // Twin 3D Eyeballs Framed Inside Crisp Round Black-Rimmed Spectacles + Bridge!
      safetyEyesLabel = `${safetyEyeMm} mm black eyes behind crocheted round black-rimmed spectacles`;
      const gz = p.headRZ + u(0.016);
      for (const side of [-1, 1] as const) {
        addSculptedEye(pieces, {
          idPrefix: side < 0 ? "hermes_eye_l" : "hermes_eye_r",
          label: side < 0 ? "Left Eye" : "Right Eye",
          cx: side * p.headRX * 0.41,
          cy: eyeY,
          cz: p.headRZ * 0.9,
          rx: u(0.036),
          ry: u(0.038),
          rz: u(0.028),
          scleraHex: "#f8fafc",
          pupilHex: "#0f172a",
          pupilScale: 0.48,
          browHex: p.hairHex,
          explodeDir: v3(side * 0.15, 0.15, 1.2),
          explodeDist: u(0.3),
        });
        // Crisp round black glasses rim ring
        pieces.push(
          buildAmigurumiLoft({
            id: side < 0 ? "hermes_rim_l" : "hermes_rim_r",
            name: side < 0 ? "Left Glasses Rim" : "Right Glasses Rim",
            subtitle: "Round black crochet glasses frame",
            rings: [
              { y: gz - u(0.008), rx: u(0.048), rz: u(0.048), ox: side * p.headRX * 0.41, oz: eyeY, color: "#1e293b" },
              { y: gz + u(0.008), rx: u(0.048), rz: u(0.048), ox: side * p.headRX * 0.41, oz: eyeY, color: "#1e293b" },
            ],
            sides: 12,
            axis: "z",
            explodeDir: v3(side * 0.2, 0.15, 1.35),
            explodeDistance: u(0.36),
          })
        );
      }
      pieces.push(
        buildCurvedTube({
          id: "hermes_bridge",
          name: "Glasses Nose Bridge",
          subtitle: "Black bridge across nose",
          nodes: [
            { pos: v3(-p.headRX * 0.14, eyeY + u(0.005), gz + u(0.006)), rx: u(0.008), color: "#1e293b" },
            { pos: v3(0, eyeY + u(0.012), gz + u(0.014)), rx: u(0.008), color: "#1e293b" },
            { pos: v3(p.headRX * 0.14, eyeY + u(0.005), gz + u(0.006)), rx: u(0.008), color: "#1e293b" },
          ],
          sides: 6,
          explodeDir: v3(0, 0.18, 1.35),
          explodeDistance: u(0.36),
        })
      );
    } else if (charId === "zoidberg") {
      // Twin High-Set Protruding Bulbous Cartoon Crustacean Eyes + Furrowed Coral Brows!
      safetyEyesLabel = `Pair of large stuffed 3D bulbous white eyeballs with ${safetyEyeMm} mm glossy pupils`;
      for (const side of [-1, 1] as const) {
        addSculptedEye(pieces, {
          idPrefix: side < 0 ? "zoid_eye_l" : "zoid_eye_r",
          label: side < 0 ? "Left Bulbous Eye" : "Right Bulbous Eye",
          cx: side * p.headRX * 0.36,
          cy: headBot + p.headH * 0.62,
          cz: p.headRZ * 0.94,
          rx: u(0.045),
          ry: u(0.048),
          rz: u(0.044),
          scleraHex: "#f8fafc",
          pupilHex: "#0f172a",
          pupilScale: 0.42,
          browHex: "#b93832",
          browTilt: side * 0.35,
          explodeDir: v3(side * 0.2, 0.25, 1.3),
          explodeDist: u(0.34),
        });
      }
    } else {
      // Standard High-Detail Sculpted 3D Cartoon Eyes (Fry, Amy, Zapp)
      for (const side of [-1, 1] as const) {
        addSculptedEye(pieces, {
          idPrefix: side < 0 ? "eye_l" : "eye_r",
          label: side < 0 ? "Left 3D Eye" : "Right 3D Eye",
          cx: side * p.headRX * 0.36,
          cy: eyeY,
          cz: p.headRZ * 0.89,
          rx: u(0.038),
          ry: u(0.042),
          rz: u(0.032),
          scleraHex: "#f8fafc",
          pupilHex: "#0f172a",
          pupilScale: 0.45,
          eyelidHex: charId === "zapp" ? p.skinHex : undefined,
          eyelidDrop: 0.64,
          lashHex: charId === "amy" ? "#0f172a" : undefined,
          browHex: p.hairHex,
          browTilt: charId === "zapp" ? side * 0.45 : 0,
          explodeDir: v3(side * 0.15, 0.15, 1.25),
          explodeDist: u(0.3),
        });
      }
    }

    // 5. CHARACTER-SPECIFIC LAYERED CLOTHING, SCULPTED HAIR & ICONIC PROPS!
    yarn.add(p.skinName, p.skinHex, 4 * Math.PI * Math.pow(uIn(0.155), 2), "Head, Face, Nose & Ears");
    yarn.add(p.shirtName, p.shirtHex, Math.PI * uIn(0.28) * uIn(0.25), "Shirt / Inner Tunic");

    if (includeAcc) {
      if (charId === "fry") {
        // Layered Open Crimson Delivery Jacket with Standing Collar & Lapels over Crisp White Tee!
        addLayeredCoat(pieces, {
          idPrefix: "fry_jacket",
          label: "Fry's Red Delivery Jacket",
          yTop: torsoTop - u(0.005),
          yBot: torsoBot + u(0.075),
          torsoR: p.torsoR,
          coatHex: "#c92a2a",
          lapelHex: "#b91c1c",
          collarHex: "#b91c1c",
          pocketHex: "#a81c1c",
          arcDeg: 278,
          u,
        });

        // 5 Sculpted Curving 3D Orange Hair Horns Sweeping Forward + Sideburns!
        const hornConfigs = [
          { id: "hair_horn_1", name: "Main Forehead Hair Horn", bx: -u(0.03), bz: u(0.085), mx: -u(0.04), mz: u(0.16), tx: -u(0.025), tz: u(0.225), h: u(0.125), r: u(0.044) },
          { id: "hair_horn_2", name: "Center Crown Hair Horn", bx: u(0.025), bz: u(0.055), mx: u(0.03), mz: u(0.125), tx: u(0.035), tz: u(0.18), h: u(0.15), r: u(0.046) },
          { id: "hair_horn_3", name: "Right Swept Hair Horn", bx: u(0.082), bz: u(0.04), mx: u(0.105), mz: u(0.095), tx: u(0.115), tz: u(0.135), h: u(0.11), r: u(0.036) },
          { id: "hair_horn_4", name: "Left Swept Hair Horn", bx: -u(0.085), bz: u(0.045), mx: -u(0.105), mz: u(0.09), tx: -u(0.11), tz: u(0.12), h: u(0.095), r: u(0.034) },
          { id: "hair_horn_5", name: "Back Crown Tuft", bx: 0, bz: -u(0.045), mx: 0, mz: -u(0.085), tx: 0, tz: -u(0.105), h: u(0.095), r: u(0.042) },
        ];
        for (const hc of hornConfigs) {
          pieces.push(
            buildCurvedTube({
              id: hc.id,
              name: hc.name,
              subtitle: "Curved stuffed tangerine hair spike",
              nodes: [
                { pos: v3(hc.bx, headBot + p.headH * 0.78, hc.bz), rx: hc.r, color: p.hairHex },
                { pos: v3(hc.mx, headBot + p.headH * 0.94 + hc.h * 0.45, hc.mz), rx: hc.r * 0.68, color: p.hairHex },
                { pos: v3(hc.tx, headBot + p.headH * 0.96 + hc.h, hc.tz), rx: u(0.008), color: p.hairHex },
              ],
              sides: 8,
              explodeDir: v3(hc.bx * 3, 1.25, 0.75),
              explodeDistance: u(0.36),
              capEndColor: p.hairHex,
            })
          );
        }
        // Sculpted Sideburns framing both ears
        for (const side of [-1, 1] as const) {
          pieces.push(
            buildCurvedTube({
              id: side < 0 ? "sideburn_l" : "sideburn_r",
              name: side < 0 ? "Left Sideburn" : "Right Sideburn",
              subtitle: "Tapered orange sideburn lock",
              nodes: [
                { pos: v3(side * p.headRX * 0.92, headBot + p.headH * 0.68, u(0.042)), rx: u(0.022), color: p.hairHex },
                { pos: v3(side * p.headRX * 0.94, headBot + p.headH * 0.46, u(0.052)), rx: u(0.016), color: p.hairHex },
              ],
              sides: 6,
              explodeDir: v3(side * 1.1, 0.2, 0.4),
              explodeDistance: u(0.3),
              capEndColor: p.hairHex,
            })
          );
        }

        yarn.add("Crimson Jacket Red", "#c92a2a", 24, "Open Red Jacket, Collar & Lapels");
        yarn.add("Tangerine Orange", p.hairHex, 20, "Hair Cap, 5 Curved Spikes & Sideburns");

        parts.push(
          {
            id: "fry_jacket",
            name: "Layered Open Red Delivery Jacket, Collar & Belt",
            quantity: 1,
            yarnColorName: "Crimson Jacket Red + Dark Leather",
            yarnColorHex: "#c92a2a",
            stuffed: false,
            rounds: [
              { roundLabel: "Open Jacket Body", instruction: `Red: ${ch} 28, turn; work 12 rows of 27 ${sc} leaving 2 armhole chain spaces (${ch} 6) on Row 9 so the white tee shows cleanly down the front`, stitchCount: 27, colorName: "Crimson Jacket Red", colorHex: "#c92a2a" },
              { roundLabel: "Standing Collar & Lapels", instruction: `Join Red along neck edge, work 3 rows of ${sc} flaring slightly; fold top corners outward as crisp jacket lapels`, stitchCount: 20, colorName: "Crimson Jacket Red", colorHex: "#b91c1c" },
              { roundLabel: "Belt & Gold Buckle", instruction: `Black: ${ch} 26, ${sc} across around waist; embroider metallic gold square buckle centered on front`, stitchCount: 25, colorName: "Dark Leather Belt", colorHex: "#1e293b" },
            ],
            finishingNote: "Slip the open red jacket over Fry's white-tee torso and tack the turned-up collar cleanly behind his neck.",
          },
          {
            id: "fry_hair",
            name: "Tangerine Hair Cap, 5 Curved Spikes & Sideburns",
            quantity: 1,
            yarnColorName: "Tangerine Orange",
            yarnColorHex: p.hairHex,
            stuffed: true,
            rounds: [
              { roundLabel: "Hair Cap + Sideburns", instruction: `Orange: repeat Head crown increases, work 5 even rounds; add 2 tapered sideburn tabs (4 sts × 3 rows) just ahead of the ears`, stitchCount: 36, colorName: "Tangerine Orange", colorHex: p.hairHex },
              { roundLabel: "Front Hair Horns (×2)", instruction: `4 ${sc} in MR; inc gradually to 12 sts with 2 ${slst} on underside of R4–R5 to curve horns forward; stuff lightly`, stitchCount: 12, colorName: "Tangerine Orange", colorHex: p.hairHex },
              { roundLabel: "Side & Back Spikes (×3)", instruction: `4 ${sc} in MR; inc to 10 sts over 4 rnds, work 2 even rnds, lightly stuff & shape`, stitchCount: 10, colorName: "Tangerine Orange", colorHex: p.hairHex },
            ],
            finishingNote: "Cluster the 5 curved orange spikes swooping boldly forward above Fry's eyes and eyebrows.",
          }
        );
        assemblySteps.push(
          "Assemble the sneakered denim legs, white-tee torso, and red-sleeved arms with sculpted thumbs.",
          "Slip the layered open red jacket with standing collar and lapels over the white tee and secure the belt and gold buckle.",
          "Sew the sculpted nose, ears, 3D eyeballs, orange eyebrows, and cheerful smile onto the head, then attach the hair cap, sideburns, and 5 curved orange hair horns."
        );
      } else if (charId === "leela") {
        // Sweeping Layered 3D Purple Bangs + Black Scrunchie + Dramatic Arching High Ponytail!
        pieces.push(
          buildCurvedTube({
            id: "leela_scrunchie",
            name: "Black Ponytail Scrunchie",
            subtitle: "Plush black hairband ring",
            nodes: [
              { pos: v3(-u(0.045), headBot + p.headH * 0.72, -p.headRZ * 0.94), rx: u(0.022), color: "#111827" },
              { pos: v3(0, headBot + p.headH * 0.84, -p.headRZ * 0.92), rx: u(0.022), color: "#111827" },
              { pos: v3(u(0.045), headBot + p.headH * 0.72, -p.headRZ * 0.94), rx: u(0.022), color: "#111827" },
              { pos: v3(0, headBot + p.headH * 0.62, -p.headRZ * 0.96), rx: u(0.022), color: "#111827" },
            ],
            sides: 8,
            explodeDir: v3(0, 0.35, -1.15),
            explodeDistance: u(0.32),
          })
        );
        // Main sweeping arched ponytail + 2 layered side strands for rich plush volume!
        pieces.push(
          buildCurvedTube({
            id: "ponytail_main",
            name: "High Arching Purple Ponytail",
            subtitle: "Voluminous stuffed curved ponytail",
            nodes: [
              { pos: v3(0, headBot + p.headH * 0.72, -p.headRZ * 0.95), rx: u(0.046), color: p.hairHex },
              { pos: v3(0, headBot + p.headH * 0.85, -p.headRZ * 1.48), rx: u(0.072), ry: u(0.068), color: p.hairHex },
              { pos: v3(0, headBot + p.headH * 0.68, -p.headRZ * 1.98), rx: u(0.078), ry: u(0.074), color: p.hairHex },
              { pos: v3(0, headBot + p.headH * 0.36, -p.headRZ * 2.15), rx: u(0.056), color: p.hairHex },
              { pos: v3(0, headBot + p.headH * 0.06, -p.headRZ * 1.96), rx: u(0.016), color: p.hairHex },
            ],
            sides: 10,
            explodeDir: v3(0, 0.35, -1.4),
            explodeDistance: u(0.4),
            capEndColor: p.hairHex,
          })
        );
        // Sculpted Forehead Sweeping Bangs (3 overlapping curved purple locks!)
        for (const bIdx of [-1, 0, 1] as const) {
          pieces.push(
            buildCurvedTube({
              id: `leela_bang_${bIdx + 2}`,
              name: `Swept Purple Bang Lock #${bIdx + 2}`,
              subtitle: "Sculpted purple fringe lock",
              nodes: [
                { pos: v3(bIdx * u(0.042), headBot + p.headH * 0.9, p.headRZ * 0.65), rx: u(0.026), color: p.hairHex },
                { pos: v3(bIdx * u(0.068) + u(0.015), headBot + p.headH * 0.81, p.headRZ * 0.96), rx: u(0.028), color: p.hairHex },
                { pos: v3(bIdx * u(0.088) + u(0.025), headBot + p.headH * 0.68, p.headRZ * 0.92), rx: u(0.014), color: p.hairHex },
              ],
              sides: 8,
              explodeDir: v3(bIdx * 0.3, 0.5, 1.15),
              explodeDistance: u(0.32),
              capEndColor: p.hairHex,
            })
          );
        }

        yarn.add("Royal Purple", p.hairHex, 28, "Hair Cap, High Ponytail & Swept Bangs");

        parts.push({
          id: "leela_details",
          name: "3D Cyclops Eye, Arching Purple Ponytail, Bangs & Wristlojackimator",
          quantity: 1,
          yarnColorName: "Royal Purple + White + Lime Green",
          yarnColorHex: p.hairHex,
          stuffed: true,
          rounds: [
            { roundLabel: "3D Cyclops Eyeball", instruction: `White: 6 ${sc} in MR, inc to 24 sts, 2 even rnds, dec to 12, stuff into plump oval; sew Purple iris ring, Black pupil & curved black lashes`, stitchCount: 24, colorName: "Crisp White", colorHex: "#f8fafc" },
            { roundLabel: "High Arching Ponytail", instruction: `Purple: 6 ${sc} in MR, inc to 24 sts over 6 rnds; work 8 rnds using 4 ${slst} on underside per round to create dramatic upward-then-downward arch; dec to 12 & stuff`, stitchCount: 24, colorName: "Royal Purple", colorHex: p.hairHex },
            { roundLabel: "Swept Bang Locks (×3)", instruction: `Purple: ${ch} 10, turn; ${sc} 2, hdc 4, dc 3 for plump tapered locks; sew sweeping across forehead above the Cyclops eye`, stitchCount: 9, colorName: "Royal Purple", colorHex: p.hairHex },
            { roundLabel: "Wristlojackimator", instruction: `Lime Green: work 4 FLO cuff rounds on Left Wrist; sew tiny Black crocheted screen rectangle & stitch red/yellow indicator dots`, stitchCount: 14, colorName: "Lime Wristlojackimator", colorHex: "#65a30d" },
          ],
          finishingNote: "Anchor the black hair scrunchie cleanly around the ponytail base so it sits high on the back crown.",
        });
        assemblySteps.push(
          "Assemble the cuffed slate boots, charcoal leggings, ribbed white tank torso, belt, and posed arms (with the detailed Wristlojackimator screen on Leela's left wrist).",
          "Sew the oversized stuffed 3D Cyclops eyeball dead-center on the front face, add the sculpted nose and pink smile, and arrange the 3 swept purple bang locks above.",
          "Attach the arching purple ponytail high on the back crown and wrap securely with the black scrunchie."
        );
      } else if (charId === "zoidberg") {
        // Dorsal Decapodian Head Crest Fin + 4 Thick Curled 3D Face Tentacles + Open Layered Lab Coat + Twin Forked 2-Prong Pincer Claws!
        pieces.push(
          buildCurvedTube({
            id: "zoidberg_crest",
            name: "Decapodian Head Fin Crest",
            subtitle: "Ridged coral crest sweeping down back of head",
            nodes: [
              { pos: v3(0, headBot + p.headH * 0.96, p.headRZ * 0.25), rx: u(0.014), ry: u(0.026), color: "#c9423c" },
              { pos: v3(0, headBot + p.headH * 1.03, -p.headRZ * 0.12), rx: u(0.016), ry: u(0.032), color: "#c9423c" },
              { pos: v3(0, headBot + p.headH * 0.92, -p.headRZ * 0.65), rx: u(0.014), ry: u(0.024), color: "#c9423c" },
            ],
            sides: 6,
            explodeDir: v3(0, 1.2, -0.4),
            explodeDistance: u(0.32),
            capStartColor: "#c9423c",
            capEndColor: "#c9423c",
          })
        );

        // 4 Thick Curving 3D Coral Face Tentacles Cascading Over His Chest!
        const tentacleXs = [-0.078, -0.026, 0.026, 0.078];
        tentacleXs.forEach((tx, idx) => {
          const sgn = tx < 0 ? -1 : 1;
          const outer = Math.abs(tx) > 0.05;
          pieces.push(
            buildCurvedTube({
              id: `tentacle_${idx + 1}`,
              name: `Face Tentacle #${idx + 1}`,
              subtitle: "Curled coral-red Decapodian tentacle",
              nodes: [
                { pos: v3(u(tx), headBot + p.headH * 0.44, p.headRZ * 0.88), rx: u(0.025), color: p.skinHex },
                { pos: v3(u(tx * 1.12), headBot + p.headH * 0.22, p.headRZ * 1.12), rx: u(0.023), color: p.skinHex },
                { pos: v3(u(tx * 1.24) + sgn * u(outer ? 0.018 : 0.004), headBot - u(0.02), p.headRZ * 1.18), rx: u(0.019), color: p.skinHex },
                { pos: v3(u(tx * 1.18) + sgn * u(outer ? 0.028 : -0.005), headBot - u(0.095), p.headRZ * 1.06), rx: u(0.013), color: p.skinHex },
                { pos: v3(u(tx * 1.08) + sgn * u(outer ? 0.018 : -0.01), headBot - u(0.115), p.headRZ * 0.94), rx: u(0.008), color: p.skinHex },
              ],
              sides: 8,
              explodeDir: v3(tx * 4.5, -0.25, 1.35),
              explodeDistance: u(0.38),
              capEndColor: p.skinHex,
            })
          );
        });

        // Layered Open White Doctor's Lab Coat with Notched Lapels & Twin Hip Pockets
        addLayeredCoat(pieces, {
          idPrefix: "zoid_coat",
          label: "Doctor's White Lab Coat",
          yTop: torsoTop,
          yBot: legH * 0.48,
          torsoR: p.torsoR,
          coatHex: "#f8fafc",
          lapelHex: "#f1f5f9",
          collarHex: "#f1f5f9",
          pocketHex: "#e2e8f0",
          arcDeg: 274,
          u,
        });

        // Twin Forked 2-Prong Coral Lobster Pincer Claws at End of Each White Coat Sleeve!
        for (const side of [-1, 1] as const) {
          const sx = side * p.torsoR * 1.02 * 0.96;
          const sy = torsoTop - u(0.035);
          const wristPos =
            side > 0
              ? v3(sx + side * u(0.3) * 0.42, sy - u(0.3) * 0.42 + u(0.038), u(0.3) * 0.25)
              : v3(sx + side * u(0.3) * 0.42, sy - u(0.3) * 0.92 + u(0.038), u(0.3) * 0.25);

          // Main large outer pincer prong
          pieces.push(
            buildCurvedTube({
              id: side < 0 ? "claw_main_l" : "claw_main_r",
              name: side < 0 ? "Left Large Pincer Prong" : "Right Large Pincer Prong",
              subtitle: "Curved stuffed lobster claw blade",
              nodes: [
                { pos: wristPos, rx: u(0.044), ry: u(0.034), color: p.skinHex },
                { pos: add3(wristPos, v3(side * u(0.042), side > 0 ? u(0.045) : -u(0.045), u(0.045))), rx: u(0.042), ry: u(0.028), color: p.skinHex },
                { pos: add3(wristPos, v3(side * u(0.022), side > 0 ? u(0.088) : -u(0.082), u(0.085))), rx: u(0.015), color: p.skinHex },
              ],
              sides: 8,
              explodeDir: v3(side * 1.35, 0, 0.55),
              explodeDistance: u(0.38),
              capStartColor: p.skinHex,
              capEndColor: p.skinHex,
            })
          );
          // Smaller inner thumb pincer prong (creates authentic open V-shaped crab claw!)
          pieces.push(
            buildCurvedTube({
              id: side < 0 ? "claw_thumb_l" : "claw_thumb_r",
              name: side < 0 ? "Left Inner Pincer Thumb" : "Right Inner Pincer Thumb",
              subtitle: "Opposing forked lobster claw prong",
              nodes: [
                { pos: add3(wristPos, v3(-side * u(0.01), 0, u(0.01))), rx: u(0.03), ry: u(0.024), color: p.skinHex },
                { pos: add3(wristPos, v3(-side * u(0.025), side > 0 ? u(0.042) : -u(0.038), u(0.052))), rx: u(0.024), ry: u(0.018), color: p.skinHex },
                { pos: add3(wristPos, v3(0, side > 0 ? u(0.068) : -u(0.064), u(0.075))), rx: u(0.011), color: p.skinHex },
              ],
              sides: 6,
              explodeDir: v3(side * 1.35, 0, 0.65),
              explodeDistance: u(0.42),
              capEndColor: p.skinHex,
            })
          );
        }

        yarn.add("White Lab Coat", "#f8fafc", uIn(0.75) * uIn(0.48), "Open Lab Coat, Collar, Lapels & Pockets");
        yarn.add("Coral Lobster Red", p.skinHex, 24, "4 Face Tentacles, Head Crest & Forked Claws");

        parts.push({
          id: "zoidberg_details",
          name: "4 Curled Face Tentacles, Forked Crab Claws, Head Crest & Layered Lab Coat",
          quantity: 1,
          yarnColorName: "Coral Lobster Red + White Lab Coat",
          yarnColorHex: p.skinHex,
          stuffed: true,
          rounds: [
            { roundLabel: "4 Curled Face Tentacles", instruction: `Coral: 6 ${sc} in MR, inc to 10 sts, work 8 rnds with 2 ${slst} on inner side so each tentacle curls downward and forward; stuff lightly`, stitchCount: 10, colorName: "Coral Lobster Red", colorHex: p.skinHex },
            { roundLabel: "Forked Pincer Claws (×2)", instruction: `Make 1 large cone (6→14 sts) + 1 small inner prong (6→8 sts); join across 3 shared sts and work 3 rounds (16 sts) to form open lobster claw`, stitchCount: 16, colorName: "Coral Lobster Red", colorHex: p.skinHex },
            { roundLabel: "Dorsal Head Crest", instruction: `Coral: ${ch} 12, work (${sc}, hdc, dc, hdc, ${sc}) scallops along crown ridge`, stitchCount: 12, colorName: "Coral Lobster Red", colorHex: p.skinHex },
            { roundLabel: "Open White Lab Coat", instruction: `White: ${ch} 30, work 15 rows leaving armholes on Row 12; add folded notched lapels, collar & 2 rectangular hip pockets`, stitchCount: 29, colorName: "White Lab Coat", colorHex: "#f8fafc" },
          ],
          finishingNote: "Woop woop woop! Sew the 4 curled tentacles cascading cleanly beneath the two high-set bulbous eyes, and sew both open forked claws to the white lab-coat cuffs.",
        });
        assemblySteps.push(
          "Assemble the teal scrubs torso, sandaled coral feet, and bulbous-eyed Decapodian head with dorsal crest.",
          "Sew all 4 curly coral tentacles side-by-side along the lower face so they cascade neatly over the chest.",
          "Slip the layered white lab coat with notched lapels and pockets around the scrubs and attach the forked 2-prong pincer claws to each sleeve cuff."
        );
      } else if (charId === "farnsworth") {
        // Long Layered Open White Lab Coat + Fluffy Multi-Lobe White Side Hair Puffs + Rolled Turtleneck Collar!
        addLayeredCoat(pieces, {
          idPrefix: "prof_coat",
          label: "Professor's Long Lab Coat",
          yTop: torsoTop,
          yBot: legH * 0.36,
          torsoR: p.torsoR,
          coatHex: "#f8fafc",
          lapelHex: "#f1f5f9",
          collarHex: "#f1f5f9",
          pocketHex: "#e2e8f0",
          arcDeg: 276,
          u,
        });
        // Rolled Powder-Blue Turtleneck Collar
        pieces.push(
          buildAmigurumiLoft({
            id: "prof_turtleneck",
            name: "Rolled Blue Turtleneck Collar",
            subtitle: "Chunky ribbed powder-blue neck roll",
            rings: [
              { y: torsoTop - u(0.015), rx: u(0.088), rz: u(0.085), color: p.shirtHex },
              { y: torsoTop + u(0.025), rx: u(0.095), rz: u(0.092), oz: u(0.015), color: p.shirtHex },
              { y: torsoTop + u(0.05), rx: u(0.082), rz: u(0.08), oz: u(0.022), color: p.shirtHex },
            ],
            sides: 12,
            explodeDir: v3(0, 0.45, 0.25),
            explodeDistance: u(0.28),
          })
        );
        // Fluffy Multi-Lobe Snow-White Side & Back Hair Fringe (leaving crown smoothly bald!)
        const puffAngles = [-Math.PI * 0.52, -Math.PI * 0.68, -Math.PI * 0.86, Math.PI * 0.86, Math.PI * 0.68, Math.PI * 0.52];
        puffAngles.forEach((ang, idx) => {
          const px = Math.sin(ang) * p.headRX * 0.98;
          const pz = Math.cos(ang) * p.headRZ * 0.98 + headOz;
          const isSide = Math.abs(ang) < Math.PI * 0.62;
          pieces.push(
            buildEllipsoid({
              id: `prof_puff_${idx + 1}`,
              name: `White Hair Puff #${idx + 1}`,
              subtitle: "Fluffy bobble-stitch white hair tuft",
              cx: px,
              cy: headBot + p.headH * (isSide ? 0.6 : 0.55),
              cz: pz,
              rx: u(isSide ? 0.044 : 0.048),
              ry: u(isSide ? 0.052 : 0.044),
              rz: u(0.044),
              color: "#f8fafc",
              sides: 8,
              bands: 4,
              explodeDir: v3(Math.sin(ang) * 1.2, 0.3, Math.cos(ang) * 1.2),
              explodeDistance: u(0.32),
            })
          );
        });

        yarn.add("White Lab Coat & Hair", "#f8fafc", uIn(0.8) * uIn(0.5), "Long Lab Coat, Lapels, Hair Puffs & Spectacles");
        yarn.add("Slate Frame", "#475569", 6, "Bottle-Bottom Spectacles & Trousers");

        parts.push({
          id: "farnsworth_details",
          name: "Bottle-Bottom Spectacles, Hooked Nose, Fluffy Hair Puffs & Long Lab Coat",
          quantity: 1,
          yarnColorName: "Snow White + Slate Gray + Pale Peach",
          yarnColorHex: "#f8fafc",
          stuffed: true,
          rounds: [
            { roundLabel: "3D Bottle-Bottom Lenses (×2)", instruction: `White: 6 ${sc} in MR, inc to 18 sts; switch to Slate Gray, work 2 BLO cylindrical rim rounds (18 sts) so lenses protrude like thick glass; join with ${ch} 3 bridge & side arms`, stitchCount: 18, colorName: "Snow White", colorHex: "#f8fafc" },
            { roundLabel: "Long Hooked Nose", instruction: `Pale Peach: 5 ${sc} in MR, work 5 rnds of 5 ${sc} with 1 ${slst} on underside to droop gently, stuff lightly & sew beneath spectacle bridge`, stitchCount: 5, colorName: "Pale Peach", colorHex: p.skinHex },
            { roundLabel: "White Side Hair Fringe", instruction: `White: ${ch} 20, work 3-dc popcorn puffs into every 2nd stitch to form a fluffy wrap-around horseshoe fringe behind the ears`, stitchCount: 20, colorName: "Snow White", colorHex: "#f8fafc" },
            { roundLabel: "Long White Lab Coat", instruction: `White: ${ch} 28, work 18 rows with armhole spaces on Row 14, folded notched lapels, standing collar & 2 hip pockets`, stitchCount: 27, colorName: "Snow White", colorHex: "#f8fafc" },
          ],
          finishingNote: "Good news, everyone! Tilt the Professor's head slightly forward when sewing to the rolled blue turtleneck for his unmistakable hunched posture.",
        });
        assemblySteps.push(
          "Assemble the powder-blue turtleneck torso, slate trousers, cozy slippers, and slightly hunched forward-reaching white-sleeved arms.",
          "Sew the bald peach head tilted gently forward onto the rolled turtleneck collar, then stitch the fluffy white horseshoe hair puffs around the sides and back.",
          "Attach the long hooked nose, ears, downturned mouth, and thick 3D cylindrical bottle-bottom spectacles, then drape the long layered white lab coat over the shoulders."
        );
      } else if (charId === "amy") {
        // Sleek Sculpted Jet-Black Chin-Length Bob + Cheek-Framing Side Locks + Asymmetric Bangs + Tracksuit Collar!
        pieces.push(
          buildCurvedShell({
            id: "amy_bob_back",
            name: "Cropped Black Bob Hair Shell",
            subtitle: "Curved chin-length sleek black bob",
            yTop: headBot + p.headH * 0.82,
            yBot: headBot + p.headH * 0.1,
            topRadiusX: p.headRX * 1.07,
            topRadiusZ: p.headRZ * 1.07,
            botRadiusX: p.headRX * 1.14,
            botRadiusZ: p.headRZ * 1.12,
            arcDeg: 240,
            color: p.hairHex,
            rows: 5,
            segs: 12,
            explodeDir: v3(0, 0.25, -1.2),
            explodeDistance: u(0.32),
          })
        );
        // Twin Sculpted Cheek-Framing Bob Side Locks curving gently inward at chin
        for (const side of [-1, 1] as const) {
          pieces.push(
            buildCurvedTube({
              id: side < 0 ? "amy_lock_l" : "amy_lock_r",
              name: side < 0 ? "Left Cheek-Framing Hair Lock" : "Right Cheek-Framing Hair Lock",
              subtitle: "Curved black bob front lock",
              nodes: [
                { pos: v3(side * p.headRX * 0.88, headBot + p.headH * 0.78, p.headRZ * 0.56), rx: u(0.032), color: p.hairHex },
                { pos: v3(side * p.headRX * 1.04, headBot + p.headH * 0.45, p.headRZ * 0.46), rx: u(0.034), color: p.hairHex },
                { pos: v3(side * p.headRX * 0.88, headBot + p.headH * 0.12, p.headRZ * 0.52), rx: u(0.022), color: p.hairHex },
              ],
              sides: 8,
              explodeDir: v3(side * 1.15, 0.1, 0.45),
              explodeDistance: u(0.32),
              capEndColor: p.hairHex,
            })
          );
        }
        // Asymmetric Swept Black Bangs across forehead
        pieces.push(
          buildCurvedTube({
            id: "amy_bangs",
            name: "Swept Asymmetric Black Bangs",
            subtitle: "Plump black fringe across brow",
            nodes: [
              { pos: v3(-p.headRX * 0.84, headBot + p.headH * 0.72, p.headRZ * 0.65), rx: u(0.026), color: p.hairHex },
              { pos: v3(-p.headRX * 0.28, headBot + p.headH * 0.8, p.headRZ * 0.96), rx: u(0.032), color: p.hairHex },
              { pos: v3(p.headRX * 0.32, headBot + p.headH * 0.76, p.headRZ * 0.94), rx: u(0.03), color: p.hairHex },
              { pos: v3(p.headRX * 0.84, headBot + p.headH * 0.68, p.headRZ * 0.66), rx: u(0.024), color: p.hairHex },
            ],
            sides: 8,
            explodeDir: v3(0, 0.45, 1.15),
            explodeDistance: u(0.3),
            capStartColor: p.hairHex,
            capEndColor: p.hairHex,
          })
        );
        // Sporty Standing Bubblegum-Pink Tracksuit Collar + White Center Zip Line!
        pieces.push(
          buildCurvedShell({
            id: "amy_collar",
            name: "Sporty Pink Tracksuit Collar",
            subtitle: "Folded standing collar at neck",
            yTop: torsoTop + u(0.038),
            yBot: torsoTop - u(0.015),
            topRadiusX: u(0.098),
            topRadiusZ: u(0.094),
            botRadiusX: u(0.082),
            botRadiusZ: u(0.078),
            arcDeg: 280,
            color: p.shirtHex,
            trimColor: "#f8fafc",
            rows: 2,
            segs: 10,
            explodeDir: v3(0, 0.45, -0.4),
            explodeDistance: u(0.3),
          })
        );
        pieces.push(
          buildCurvedTube({
            id: "amy_zip",
            name: "White Tracksuit Zip Trim",
            subtitle: "Surface-stitched center zipper stripe",
            nodes: [
              { pos: v3(0, torsoTop - u(0.01), p.torsoR * 0.84), rx: u(0.008), color: "#f8fafc" },
              { pos: v3(0, torsoBot + u(0.14), p.torsoR * 0.96), rx: u(0.008), color: "#f8fafc" },
              { pos: v3(0, torsoBot + u(0.05), p.torsoR * 0.98), rx: u(0.008), color: "#f8fafc" },
            ],
            sides: 6,
            explodeDir: v3(0, 0, 1.15),
            explodeDistance: u(0.28),
          })
        );

        yarn.add("Jet Black", p.hairHex, 20, "Cropped Bob, Cheek Locks & Bangs");
        yarn.add("Crisp White", "#f8fafc", 10, "Sneakers, Sleeve Stripes & Zip Trim");

        parts.push({
          id: "amy_details",
          name: "Cropped Black Bob, Cheek Locks, Tracksuit Collar & Gold Studs",
          quantity: 1,
          yarnColorName: "Jet Black + Bubblegum Pink + White",
          yarnColorHex: p.hairHex,
          stuffed: false,
          rounds: [
            { roundLabel: "Cropped Bob Cap", instruction: `Black: repeat Head crown increases, work 5 even rnds; continue in rows across rear 26 sts for 6 rows curving cleanly to chin length`, stitchCount: 26, colorName: "Jet Black", colorHex: p.hairHex },
            { roundLabel: "Cheek Locks & Bangs", instruction: `Black: make 2 front locks (${ch} 12, ${sc} back) + 1 swept bang strip (${ch} 14, hdc across) to frame cheeks and forehead`, stitchCount: 14, colorName: "Jet Black", colorHex: p.hairHex },
            { roundLabel: "Tracksuit Collar & Stripes", instruction: `Pink: surface-crochet 20 ${sc} around neck for standing collar; embroider crisp white zip line & sleeve racing stripes`, stitchCount: 20, colorName: "Bubblegum Pink", colorHex: p.shirtHex },
            { roundLabel: "Face & Earrings", instruction: `Embroider black eyelashes, rosy blush cheeks, cheerful smile & tiny gold French-knot stud earrings on each ear`, stitchCount: 6, colorName: "Metallic Gold", colorHex: "#eab308" },
          ],
          finishingNote: "Shape the chin-length bob locks curving softly inward toward Amy's rosy cheeks.",
        });
        assemblySteps.push(
          "Assemble the white-and-pink sneakered tracksuit legs, bubblegum-pink torso with white zip line, and cheerful striped-sleeve arms.",
          "Sew the 3D eyeballs with black eyelashes, tiny nose, ears with gold stud earrings, rosy cheeks, and wide smile.",
          "Attach the sleek black bob shell, cheek-framing front locks, and swept bangs, then finish the sporty standing collar around the neck."
        );
      } else if (charId === "hermes") {
        // 2-Tier Full Crown of 12 Thick Curved Espresso Brown Crochet Dreadlocks + Bureaucrat Collar + Chest Pocket with Pens!
        const outerDreads = 8;
        for (let i = 0; i < outerDreads; i++) {
          const ang = Math.PI * 0.4 + (i / (outerDreads - 1)) * Math.PI * 1.2;
          const dx = Math.sin(ang) * p.headRX;
          const dz = Math.cos(ang) * p.headRZ;
          pieces.push(
            buildCurvedTube({
              id: `dread_outer_${i + 1}`,
              name: `Lower Dreadlock #${i + 1}`,
              subtitle: "Coiled espresso brown yarn dreadlock",
              nodes: [
                { pos: v3(dx * 0.88, headBot + p.headH * 0.82, dz * 0.88), rx: u(0.025), color: p.hairHex },
                { pos: v3(dx * 1.15, headBot + p.headH * 0.48, dz * 1.15), rx: u(0.027), color: p.hairHex },
                { pos: v3(dx * 1.24, headBot + p.headH * 0.1, dz * 1.22), rx: u(0.025), color: p.hairHex },
                { pos: v3(dx * 1.18, headBot - u(0.06), dz * 1.16), rx: u(0.021), color: p.hairHex },
              ],
              sides: 6,
              explodeDir: v3(Math.sin(ang) * 1.25, 0.15, Math.cos(ang) * 1.25),
              explodeDistance: u(0.34),
              capEndColor: p.hairHex,
            })
          );
        }
        // Upper crown tier of 4 dreads draping over top layer for lush realistic thickness
        for (let i = 0; i < 4; i++) {
          const ang = Math.PI * 0.58 + (i / 3) * Math.PI * 0.84;
          const dx = Math.sin(ang) * p.headRX;
          const dz = Math.cos(ang) * p.headRZ;
          pieces.push(
            buildCurvedTube({
              id: `dread_top_${i + 1}`,
              name: `Upper Crown Dreadlock #${i + 1}`,
              subtitle: "Layered upper dreadlock strand",
              nodes: [
                { pos: v3(dx * 0.42, headBot + p.headH * 0.99, dz * 0.42), rx: u(0.024), color: p.hairHex },
                { pos: v3(dx * 1.05, headBot + p.headH * 0.78, dz * 1.05), rx: u(0.026), color: p.hairHex },
                { pos: v3(dx * 1.28, headBot + p.headH * 0.35, dz * 1.28), rx: u(0.025), color: p.hairHex },
                { pos: v3(dx * 1.26, headBot - u(0.02), dz * 1.26), rx: u(0.02), color: p.hairHex },
              ],
              sides: 6,
              explodeDir: v3(Math.sin(ang) * 1.35, 0.35, Math.cos(ang) * 1.35),
              explodeDistance: u(0.38),
              capEndColor: p.hairHex,
            })
          );
        }

        // Bureaucrat Olive Shirt V-Collar + Chest Pocket + Red & Blue Pens!
        pieces.push(
          buildCurvedShell({
            id: "hermes_collar",
            name: "Bureaucrat Shirt Collar",
            subtitle: "Crisp folded olive shirt collar",
            yTop: torsoTop + u(0.028),
            yBot: torsoTop - u(0.022),
            topRadiusX: u(0.1),
            topRadiusZ: u(0.095),
            botRadiusX: u(0.115),
            botRadiusZ: u(0.105),
            arcDeg: 270,
            color: "#77894a",
            rows: 2,
            segs: 10,
            explodeDir: v3(0, 0.4, -0.3),
            explodeDistance: u(0.28),
          })
        );
        pieces.push(
          buildEllipsoid({
            id: "hermes_pocket",
            name: "Chest Pocket Protector",
            subtitle: "Olive chest pocket with pens",
            cx: u(0.068),
            cy: torsoBot + u(0.215),
            cz: p.torsoR * 0.94,
            rx: u(0.032),
            ry: u(0.032),
            rz: u(0.012),
            color: "#77894a",
            sides: 8,
            bands: 3,
            explodeDir: v3(0.4, 0.1, 1.15),
            explodeDistance: u(0.3),
          })
        );
        // Red & Blue Bureaucrat Pens sticking out of pocket!
        for (const [pIdx, pCol] of [
          [0, "#dc2626"],
          [1, "#2563eb"],
        ] as const) {
          pieces.push(
            buildCurvedTube({
              id: `hermes_pen_${pIdx + 1}`,
              name: pIdx === 0 ? "Red Bureaucrat Pen" : "Blue Bureaucrat Pen",
              subtitle: "Embroidered pocket pen tip",
              nodes: [
                { pos: v3(u(0.056 + pIdx * 0.022), torsoBot + u(0.238), p.torsoR * 0.94), rx: u(0.0065), color: pCol },
                { pos: v3(u(0.056 + pIdx * 0.022), torsoBot + u(0.272), p.torsoR * 0.92), rx: u(0.0065), color: pCol },
              ],
              sides: 6,
              explodeDir: v3(0.45, 0.25, 1.2),
              explodeDistance: u(0.34),
              capEndColor: pCol,
            })
          );
        }

        yarn.add("Espresso Brown", p.hairHex, 30, "Hair Cap & 12 Layered Dreadlocks");

        parts.push({
          id: "hermes_details",
          name: "12 Layered Dreadlocks, Round Glasses, Bureaucrat Collar & Pocket Pens",
          quantity: 1,
          yarnColorName: "Espresso Brown + Olive + Black",
          yarnColorHex: p.hairHex,
          stuffed: false,
          rounds: [
            { roundLabel: "12 Layered Dreadlocks", instruction: `Espresso Brown: ${ch} 15, turn; work 14 ${sc} back along chain, twist into neat spiral cord; sew 8 around lower perimeter & 4 layered over upper crown`, stitchCount: 14, colorName: "Espresso Brown", colorHex: p.hairHex },
            { roundLabel: "Round Spectacles", instruction: `Black: make 2 small 12-st rings framing the eyes, join across nose with ${ch} 2 bridge`, stitchCount: 12, colorName: "Charcoal Black", colorHex: "#1e293b" },
            { roundLabel: "Shirt Collar & Pocket", instruction: `Olive: surface-crochet folded V-collar; make 5×5 ${sc} chest pocket & stitch tiny red + blue bureaucrat pens peeking above pocket top`, stitchCount: 18, colorName: "Olive Bureaucrat", colorHex: p.shirtHex },
          ],
          finishingNote: "Sweet three-toed sloth of Ice Planet Hoth! Layer the 4 upper dreadlocks slightly overlapping the 8 lower ones for rich, natural drape.",
        });
        assemblySteps.push(
          "Assemble the chocolate slacks, dark dress shoes, olive bureaucrat torso with belt & gold buckle, and posed olive-sleeved arms.",
          "Sew the folded shirt collar, chest pocket, and tiny red & blue bureaucrat pens onto the chest.",
          "Attach the sculpted nose, ears, 3D eyes behind crisp round black-rimmed glasses, and sew all 12 layered Espresso Brown dreadlocks evenly around the crown."
        );
      } else {
        // ZAPP BRANNIGAN: Towering Multi-Wave Golden Pompadour + Flared Crimson Velour Tunic Skirt with Gold Hem + Gold Standing Collar + Flared White Gauntlet Cuffs!
        pieces.push(
          buildCurvedTube({
            id: "zapp_pompadour_main",
            name: "Heroic Golden Pompadour Wave",
            subtitle: "Voluminous stuffed blonde wave sweeping high above brow",
            nodes: [
              { pos: v3(0, headBot + p.headH * 0.85, -p.headRZ * 0.65), rx: p.headRX * 0.72, ry: u(0.055), color: p.hairHex },
              { pos: v3(0, headBot + p.headH * 1.02, 0), rx: p.headRX * 0.88, ry: u(0.078), color: p.hairHex },
              { pos: v3(0, headBot + p.headH * 1.12, p.headRZ * 0.62), rx: p.headRX * 0.82, ry: u(0.072), color: p.hairHex },
              { pos: v3(u(0.015), headBot + p.headH * 1.06, p.headRZ * 1.12), rx: p.headRX * 0.45, ry: u(0.048), color: p.hairHex },
            ],
            sides: 10,
            explodeDir: v3(0, 1.35, 0.5),
            explodeDistance: u(0.38),
            capStartColor: p.hairHex,
            capEndColor: p.hairHex,
          })
        );
        // Sculpted Blonde Side Hair Sweeps
        for (const side of [-1, 1] as const) {
          pieces.push(
            buildCurvedTube({
              id: side < 0 ? "zapp_sweep_l" : "zapp_sweep_r",
              name: side < 0 ? "Left Blonde Side Sweep" : "Right Blonde Side Sweep",
              subtitle: "Swept golden side hair wave",
              nodes: [
                { pos: v3(side * p.headRX * 0.88, headBot + p.headH * 0.74, p.headRZ * 0.45), rx: u(0.034), color: p.hairHex },
                { pos: v3(side * p.headRX * 1.02, headBot + p.headH * 0.78, -p.headRZ * 0.12), rx: u(0.038), color: p.hairHex },
                { pos: v3(side * p.headRX * 0.84, headBot + p.headH * 0.64, -p.headRZ * 0.72), rx: u(0.03), color: p.hairHex },
              ],
              sides: 8,
              explodeDir: v3(side * 1.2, 0.45, 0),
              explodeDistance: u(0.32),
              capEndColor: p.hairHex,
            })
          );
        }

        // Flared Ultra-Short Crimson Velour DOOP Tunic Skirt with Metallic Gold Bottom Hem!
        pieces.push(
          buildAmigurumiLoft({
            id: "doop_tunic_skirt",
            name: "Flared Velour DOOP Tunic Skirt",
            subtitle: "Short flared velour skirt with gold trim showing bare thighs",
            rings: [
              { y: torsoBot - u(0.048), rx: p.torsoR * 1.28, rz: p.torsoR * 1.18, color: "#eab308" },
              { y: torsoBot - u(0.022), rx: p.torsoR * 1.24, rz: p.torsoR * 1.15, color: p.shirtHex },
              { y: torsoBot + u(0.045), rx: p.torsoR * 1.08, rz: p.torsoR * 1.0, color: p.shirtHex },
            ],
            sides: 16,
            explodeDir: v3(0, -0.35, 0.35),
            explodeDistance: u(0.28),
          })
        );

        // Gold-Trimmed High Standing DOOP Tunic Collar
        pieces.push(
          buildCurvedShell({
            id: "doop_collar",
            name: "Gold-Trimmed DOOP Collar",
            subtitle: "Crisp standing velour collar with gold rim",
            yTop: torsoTop + u(0.045),
            yBot: torsoTop - u(0.012),
            topRadiusX: u(0.105),
            topRadiusZ: u(0.1),
            botRadiusX: u(0.092),
            botRadiusZ: u(0.088),
            arcDeg: 295,
            color: p.shirtHex,
            trimColor: "#eab308",
            rows: 3,
            segs: 12,
            explodeDir: v3(0, 0.5, -0.2),
            explodeDistance: u(0.3),
          })
        );

        yarn.add("Golden Blonde", p.hairHex, 24, "Towering Pompadour & Side Sweeps");
        yarn.add("Metallic Gold", "#eab308", 12, "DOOP Belt, Buckle, Collar & Skirt Hem");

        parts.push({
          id: "zapp_details",
          name: "Towering Golden Pompadour, Flared Velour Tunic Skirt & Gold DOOP Trim",
          quantity: 1,
          yarnColorName: "Golden Blonde + Velour Crimson + Metallic Gold",
          yarnColorHex: p.hairHex,
          stuffed: true,
          rounds: [
            { roundLabel: "Golden Pompadour", instruction: `Golden Blonde: 6 ${sc} in MR, inc to 24 sts, work 7 even rnds shaping an arched forward wave; stuff firmly and add 2 swept side rolls`, stitchCount: 24, colorName: "Golden Blonde", colorHex: p.hairHex },
            { roundLabel: "Flared Velour Skirt", instruction: `Crimson Velour: join to FLO at waist below gold belt, work 4 rnds of (3 ${sc}, inc) to flare short tunic skirt; finish hem with 1 rnd Metallic Gold ${sc}`, stitchCount: 40, colorName: "Velour Crimson", colorHex: p.shirtHex },
            { roundLabel: "DOOP Collar & Belt", instruction: `Crimson: surface-crochet 3 standing collar rnds around neck and trim top with Gold ${slst}; sew oversized 3D Gold buckle at waist`, stitchCount: 24, colorName: "Metallic Gold", colorHex: "#eab308" },
          ],
          finishingNote: "The ultra-short gold-trimmed velour skirt leaves bare peach thighs visible above Zapp's tall cuffed white go-go boots!",
        });
        assemblySteps.push(
          "Assemble the tall cuffed white go-go boots transitioning to bare peach thighs, heroic crimson velour torso, and white-gauntlet gloved arms.",
          "Crochet the flared short velour skirt in FLO at the waist, trim the skirt hem and standing collar in metallic gold, and sew the raised gold belt buckle.",
          "Sew the sculpted nose, ears, half-lidded eyes with smug raised blonde eyebrows, confident smirk, and towering stuffed golden pompadour wave."
        );
      }
    }

    // Core Torso & Head Written Patterns for the 7 Humanoid/Alien Characters
    parts.unshift(
      {
        id: "torso",
        name: "Sculpted Torso & Inner Outfit",
        quantity: 1,
        yarnColorName: p.shirtName,
        yarnColorHex: p.shirtHex,
        stuffed: true,
        rounds: generateAmigurumiRounds({
          diameterIn: (p.torsoR / H) * H_in * 2,
          heightIn: uIn(0.34),
          yarn: yarnSpec,
          terminology: term,
          shape: "sphere",
          baseColorName: p.pantsName,
          baseColorHex: p.pantsHex,
          colorBands: [
            { fromFrac: 0, colorName: p.pantsName, colorHex: p.pantsHex },
            ...(p.beltName && p.beltHex
              ? [{ fromFrac: 0.2, colorName: p.beltName, colorHex: p.beltHex }]
              : []),
            { fromFrac: p.beltHex ? 0.3 : 0.22, colorName: p.shirtName, colorHex: p.shirtHex },
            { fromFrac: 0.88, colorName: charId === "farnsworth" ? p.shirtName : p.skinName, colorHex: charId === "farnsworth" ? p.shirtHex : p.skinHex, note: "Neck cylinder" },
          ],
        }),
        finishingNote:
          "Pack extra fiberfill tightly into the neck cylinder (or insert a central dowel/pipe cleaner) to keep the detailed head well-supported.",
      },
      {
        id: "head",
        name: "Sculpted Head, Nose, Ears & 3D Eyes",
        quantity: 1,
        yarnColorName: p.skinName,
        yarnColorHex: p.skinHex,
        stuffed: true,
        rounds: generateAmigurumiRounds({
          diameterIn: (p.headRX / H) * H_in * 2,
          heightIn: (p.headH / H) * H_in,
          yarn: yarnSpec,
          terminology: term,
          shape: "sphere",
          baseColorName: p.skinName,
          baseColorHex: p.skinHex,
          safetyEyeNote:
            charId === "leela"
              ? "Sew oversized stuffed 3D Cyclops eyeball centered on front face"
              : charId === "farnsworth"
                ? "Sew thick 3D cylindrical spectacles & drooping hooked nose to front face"
                : `Sew sculpted 3D eyeballs (or ${safetyEyeMm} mm safety eyes) 5–6 stitches apart, plus small 6-st nose & semicircular ears`,
        }),
        finishingNote:
          "Sculpt subtle cheek dimples with a hidden yarn tug before closing, then embroider eyebrows and smile with matching yarn strands.",
      }
    );
  }

  // Abbreviations table in selected US / UK terminology
  const abbreviations: Array<{ code: string; meaning: string }> =
    term === "US"
      ? [
          { code: "MR", meaning: "Magic Ring (adjustable loop)" },
          { code: "sc", meaning: "Single crochet (US)" },
          { code: "hdc / dc", meaning: "Half double / double crochet (US)" },
          { code: "inc", meaning: "Increase (2 sc in same stitch)" },
          { code: "inv dec", meaning: "Invisible decrease (front loops of next 2 sts)" },
          { code: "sl st", meaning: "Slip stitch" },
          { code: "ch", meaning: "Chain" },
          { code: "BLO / FLO", meaning: "Back Loop Only / Front Loop Only" },
          { code: "FO", meaning: "Fasten off" },
        ]
      : [
          { code: "MR", meaning: "Magic Ring (adjustable loop)" },
          { code: "dc", meaning: "Double crochet (UK = US single crochet)" },
          { code: "htr / tr", meaning: "Half treble / treble crochet (UK)" },
          { code: "inc", meaning: "Increase (2 dc in same stitch)" },
          { code: "inv dec", meaning: "Invisible decrease (front loops of next 2 sts)" },
          { code: "sl st", meaning: "Slip stitch" },
          { code: "ch", meaning: "Chain" },
          { code: "BLO / FLO", meaning: "Back Loop Only / Front Loop Only" },
          { code: "FO", meaning: "Fasten off" },
        ];

  const yarnList = yarn.toList(yarnSpec);
  const estStuffingOz = Math.max(0.8, Math.round(Math.pow(H_in / 8.5, 2.4) * 2.6 * 10) / 10);
  const estStuffingG = Math.round(estStuffingOz * 28.35);

  const crochetPattern: CrochetPatternDocument = {
    characterId: charId,
    characterName: charSpec.name,
    series: charSpec.series,
    tagline: `${charSpec.role} · ${charSpec.description}`,
    skillLevel: charSpec.skillLevel,
    finishedHeightDisplay: isMm
      ? `${Math.round(H)} mm (${H_in.toFixed(1)} in)`
      : `${H_in.toFixed(1)} in (${Math.round(H_in * 25.4)} mm)`,
    yarnWeightLabel: yarnSpec.label,
    hookSizeLabel: `${yarnSpec.hookMm.toFixed(1)} mm (US ${yarnSpec.hookUs})`,
    gaugeLabel: `${Math.round(yarnSpec.stitchesPerIn * 4)} ${sc} × ${Math.round(yarnSpec.rowsPerIn * 4)} rnds = 4" × 4" (10 cm)`,
    safetyEyesLabel,
    stuffingLabel: `~${estStuffingOz} oz (${estStuffingG} g) polyester fiberfill + craft pipe cleaners`,
    terminology: term,
    abbreviations,
    yarnList,
    parts,
    assemblySteps,
  };

  const motionGuide: MotionGuideOverlay = {
    method: "Amigurumi Spiral Rounds",
    constructionLines: [
      { a: v3(0, 0, 0), b: v3(0, H, 0), color: "#1d4ed8", group: "profile" },
      { a: v3(-u(0.26), u(0.55), 0), b: v3(u(0.26), u(0.55), 0), color: "#d97706", group: "construction", dashed: true },
      { a: v3(0, u(0.75), 0), b: v3(0, u(0.75), u(0.32)), color: "#dc2626", group: "true_length" },
    ],
    steps: [
      {
        title: `1. Start Spiral Magic Rings (${term} Terms)`,
        formula: `Hook: ${crochetPattern.hookSizeLabel} · ${yarnSpec.shortLabel}`,
        explanation: `Work all ${parts.length} sculpted sections in continuous spiral rounds using a stitch marker at the start of every round.`,
        highlightMode: "profile",
      },
      {
        title: "2. Sculpt High-Detail Anatomy & Layered Garments",
        formula: `Gauge: ${crochetPattern.gaugeLabel}`,
        explanation:
          "Stagger even increase rounds for smooth plush spheres, add craft wire inside bent arms/stalks, and work open jackets/coats separately over the inner shirt.",
        highlightMode: "construction",
      },
      {
        title: "3. Assemble 3D Eyes, Noses, Ears & Signature Props",
        formula: safetyEyesLabel,
        explanation:
          "Anchor sculpted eyeballs, eyelids, brows, noses, ears, spectacles, tentacles, or visors cleanly before closing and stuffing.",
        highlightMode: "true_length",
      },
      {
        title: "4. Explode & Whipstitch Assembly",
        formula: `${pieces.length} 3D sculpted pieces · ${yarnList.length} yarn colors`,
        explanation:
          "Scrub Exploded mode to inspect exact attachment positions for layered coats, hair locks, claws, and props, then whipstitch with long yarn tails.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Amigurumi Spiral Rounds",
    title: `${charSpec.name} — Collector Amigurumi (${H_in.toFixed(1)}" ${yarnSpec.shortLabel})`,
    pieces,
    motionGuide,
    crochetPattern,
  };
}
