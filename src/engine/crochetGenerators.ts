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
  dot3,
  faceNormal,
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
// 3D AMIGURUMI SHELL BUILDERS (Hinged for Unfold & Exploded 3D/2D Views)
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
 * Builds an amigurumi sculpted shell (sphere, cylinder, cone, limb, ponytail, tentacle)
 * as a clean hinged strip so it looks plush in 3D and unfolds into a neat flat stitch-gauge net.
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
}): PatternPiece {
  const sides = Math.max(6, opts.sides ?? 10);
  const rings = opts.rings;
  const ringPts: Vec3[][] = [];

  for (const r of rings) {
    const ox = r.ox ?? 0;
    const oz = r.oz ?? 0;
    const rx = Math.max(0.02, r.rx);
    const rz = Math.max(0.02, r.rz);
    const pts: Vec3[] = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      if (opts.axis === "z") {
        // Loft along +Z (great for horizontal ponytails, arms sticking forward, spectacles)
        pts.push(v3(ox + Math.sin(a) * rx, oz + Math.cos(a) * rz, r.y));
      } else if (opts.axis === "x") {
        // Loft along +X (horizontal visor, arms out to side)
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

  // Build horizontal spine around the widest/middle band so the strip unrolls cleanly
  const spineFaces: FoldFace[] = [];
  const spineCenter = bandCenter(spineBand);
  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    const b0 = ringPts[spineBand][s];
    const b1 = ringPts[spineBand][sn];
    const t1 = ringPts[spineBand + 1][sn];
    const t0 = ringPts[spineBand + 1][s];
    const verts = ensureOutward([b0, b1, t1, t0], spineCenter);
    const col = rings[spineBand].color;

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

  // Hinge upper bands upward from each column of the spine (petal/gore style!)
  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    let parent = spineFaces[s];
    for (let b = spineBand + 1; b < bandCount; b++) {
      const b0 = ringPts[b][s];
      const b1 = ringPts[b][sn];
      const t1 = ringPts[b + 1][sn];
      const t0 = ringPts[b + 1][s];
      const verts = ensureOutward([b0, b1, t1, t0], bandCenter(b));
      const child = makeChildFace(fid++, parent, verts, b0, b1, true, rings[b].color);
      faces.push(child);
      parent = child;
    }

    // Optional closed top magic-ring cap triangles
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

  // Hinge lower bands downward from each column of the spine
  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    let parent = spineFaces[s];
    for (let b = spineBand - 1; b >= 0; b--) {
      const b0 = ringPts[b][s];
      const b1 = ringPts[b][sn];
      const t1 = ringPts[b + 1][sn];
      const t0 = ringPts[b + 1][s];
      const verts = ensureOutward([b0, b1, t1, t0], bandCenter(b));
      const child = makeChildFace(fid++, parent, verts, t0, t1, true, rings[b].color);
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

/** Flat circular crochet appliqué patch facing +Z (for eyes, pupils, spectacles, clasps) */
function buildFrontDisc(opts: {
  id: string;
  name: string;
  subtitle: string;
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  color: string;
  innerColor?: string;
  innerScale?: number;
  explodeDir: Vec3;
  explodeDistance: number;
  sides?: number;
}): PatternPiece {
  const N = opts.sides ?? 12;
  const faces: FoldFace[] = [];
  const center = v3(opts.cx, opts.cy, opts.cz);
  const ring: Vec3[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    ring.push(v3(opts.cx + Math.cos(a) * opts.rx, opts.cy + Math.sin(a) * opts.ry, opts.cz));
  }
  let fid = 0;
  for (let i = 0; i < N; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % N];
    const verts = ensureOutward([center, a, b], v3(opts.cx, opts.cy, opts.cz - 2));
    faces.push({
      id: fid++,
      verts3D: verts,
      parentId: i === 0 ? null : 0,
      hingeA: center,
      hingeB: a,
      unfoldAngle: 0,
      foldKind: "roll",
      fillColor: opts.color,
    });
  }

  if (opts.innerColor) {
    const sc = opts.innerScale ?? 0.48;
    const zIn = opts.cz + Math.max(0.02, opts.rx * 0.14);
    const cIn = v3(opts.cx, opts.cy, zIn);
    const inRing: Vec3[] = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      inRing.push(
        v3(opts.cx + Math.cos(a) * opts.rx * sc, opts.cy + Math.sin(a) * opts.ry * sc, zIn)
      );
    }
    for (let i = 0; i < N; i++) {
      const a = inRing[i];
      const b = inRing[(i + 1) % N];
      const verts = ensureOutward([cIn, a, b], v3(opts.cx, opts.cy, zIn - 2));
      faces.push({
        id: fid++,
        verts3D: verts,
        parentId: 0,
        hingeA: center,
        hingeB: ring[0],
        unfoldAngle: 0,
        foldKind: "roll",
        fillColor: opts.innerColor,
      });
    }
  }

  return emptyPiece(opts.id, opts.name, opts.subtitle, faces, opts.explodeDir, opts.explodeDistance);
}

/** Rectangular crochet patch facing +Z (mouth grill, chest door, lapel, belt buckle, visor) */
function buildFrontRect(opts: {
  id: string;
  name: string;
  subtitle: string;
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
  color: string;
  gridCols?: number;
  gridRows?: number;
  explodeDir: Vec3;
  explodeDistance: number;
}): PatternPiece {
  const hw = opts.w * 0.5;
  const hh = opts.h * 0.5;
  const p0 = v3(opts.cx - hw, opts.cy - hh, opts.cz);
  const p1 = v3(opts.cx + hw, opts.cy - hh, opts.cz);
  const p2 = v3(opts.cx + hw, opts.cy + hh, opts.cz);
  const p3 = v3(opts.cx - hw, opts.cy + hh, opts.cz);
  const etch: Array<[Vec3, Vec3]> = [];
  if (opts.gridCols && opts.gridCols > 1) {
    for (let c = 1; c < opts.gridCols; c++) {
      const x = opts.cx - hw + (c / opts.gridCols) * opts.w;
      etch.push([v3(x, opts.cy - hh, opts.cz), v3(x, opts.cy + hh, opts.cz)]);
    }
  }
  if (opts.gridRows && opts.gridRows > 1) {
    for (let r = 1; r < opts.gridRows; r++) {
      const y = opts.cy - hh + (r / opts.gridRows) * opts.h;
      etch.push([v3(opts.cx - hw, y, opts.cz), v3(opts.cx + hw, y, opts.cz)]);
    }
  }
  const face: FoldFace = {
    id: 0,
    verts3D: [p0, p1, p2, p3],
    parentId: null,
    unfoldAngle: 0,
    foldKind: "roll",
    fillColor: opts.color,
    etchSegments3D: etch.length ? etch : undefined,
  };
  return emptyPiece(opts.id, opts.name, opts.subtitle, [face], opts.explodeDir, opts.explodeDistance);
}

/** Generates spherical dome/ball ring stack for amigurumi heads */
function makeSphereRings(
  yBottom: number,
  height: number,
  radiusX: number,
  radiusZ: number,
  bands: number,
  colorAtFrac: (frac: number) => string,
  ox = 0,
  oz = 0
): LoftRing[] {
  const rings: LoftRing[] = [];
  for (let i = 0; i <= bands; i++) {
    const f = i / bands; // 0 = bottom, 1 = top
    const phi = -Math.PI * 0.44 + f * Math.PI * 0.88;
    const scale = Math.max(0.22, Math.cos(phi));
    rings.push({
      y: yBottom + f * height,
      rx: radiusX * scale,
      rz: radiusZ * scale,
      ox,
      oz,
      color: colorAtFrac(f),
    });
  }
  return rings;
}

/** Generates a curved open cape or coat panel hanging along -Z */
function buildBackCape(opts: {
  id: string;
  name: string;
  subtitle: string;
  yTop: number;
  yBot: number;
  topRadius: number;
  botRadius: number;
  arcDeg: number;
  color: string;
  explodeDir: Vec3;
  explodeDistance: number;
}): PatternPiece {
  const segs = 6;
  const rows = 3;
  const halfArc = ((opts.arcDeg * Math.PI) / 180) * 0.5;
  const grid: Vec3[][] = [];

  for (let r = 0; r <= rows; r++) {
    const f = r / rows; // 0 = top, 1 = bottom
    const y = opts.yTop + (opts.yBot - opts.yTop) * f;
    const rad = opts.topRadius + (opts.botRadius - opts.topRadius) * f;
    const rowPts: Vec3[] = [];
    for (let s = 0; s <= segs; s++) {
      const a = Math.PI - halfArc + (s / segs) * (halfArc * 2); // centered around -Z (PI)
      rowPts.push(v3(Math.sin(a) * rad, y, Math.cos(a) * rad));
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
      const ch = makeChildFace(fid++, parent, verts, t0, t1, true, opts.color);
      faces.push(ch);
      parent = ch;
    }
  }

  return emptyPiece(opts.id, opts.name, opts.subtitle, faces, opts.explodeDir, opts.explodeDistance);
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

/**
 * Generates authentic spiral-round amigurumi instructions (magic ring -> 6-stitch increases ->
 * even rounds with optional color changes -> invisible decreases -> fasten off) calibrated
 * to the exact target diameter & height in inches and the selected yarn gauge!
 */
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

  // Round 1: Magic Ring
  pushRound(`R${rNum}`, `6 ${sc} in Magic Ring (MR)`, 6, 0);
  rNum++;

  if (opts.shape === "cone") {
    // Tapered cone (spikes, tentacles, antenna tip, ponytail)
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

  // Standard 6-increase disc build-up
  for (let k = 2; k <= incRounds; k++) {
    const sts = k * 6;
    if (k === 2) {
      pushRound(`R${rNum}`, `${inc} in each st around`, sts, rNum);
    } else if (k % 2 === 0) {
      // Staggered increases for smooth circular amigurumi (no hexagonal corners!)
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

  // Straight / even body rounds (split cleanly at color changes!)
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

  // Group contiguous even rounds that share the same yarn color
  let segStart = evenStart;
  while (segStart <= evenEnd) {
    const colStart = bandForRow(segStart).colorName;
    let segEnd = segStart;
    while (segEnd + 1 <= evenEnd && bandForRow(segEnd + 1).colorName === colStart) {
      segEnd++;
    }
    const span = segEnd - segStart + 1;
    const eyeNote =
      opts.safetyEyeNote && segStart <= Math.floor((evenStart + evenEnd) * 0.6) && segEnd >= Math.floor((evenStart + evenEnd) * 0.5)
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

  // Invisible decrease rounds
  if (decRounds > 0) {
    for (let d = 0; d < decRounds; d++) {
      const targetSt = maxStitches - (d + 1) * 6;
      if (targetSt < 6) break;
      const between = targetSt / 6 - 1;
      const stuffNote = d === Math.floor(decRounds / 2) ? "Stuff firmly with fiberfill before closing" : undefined;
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
// FUTURAMA MAIN CAST CHARACTER DEFINITIONS & 3D + PATTERN BUILDER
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
  const H = Math.max(isMm ? 100 : 4, params.height || (isMm ? charSpec.defaultHeightIn * 25.4 : charSpec.defaultHeightIn));
  const H_in = isMm ? H / 25.4 : H;
  // Unit scale multiplier: build geometry in params.unit so 2D blueprint dimensions & 3D scale stay 100% consistent!
  const u = (fracOfH: number) => fracOfH * H;
  const uIn = (fracOfH: number) => fracOfH * H_in;

  const pieces: PatternPiece[] = [];
  const parts: CrochetPartPattern[] = [];
  const yarn = createYarnTracker();
  const assemblySteps: string[] = [];

  const sc = stTerm(term, "sc");
  const ch = "ch";
  const slst = stTerm(term, "slst");

  const safetyEyeMm = Math.max(6, Math.min(18, Math.round((H_in / 8.5) * 10 / 2) * 2));
  let safetyEyesLabel = `${safetyEyeMm} mm black safety eyes (pair)`;

  // Helper to add standard humanoid paired arms & legs
  const addHumanoidLimbs = (cfg: {
    legH: number;
    legR: number;
    legX: number;
    shoeColorName: string;
    shoeHex: string;
    pantsColorName: string;
    pantsHex: string;
    pantsMidColorName?: string;
    pantsMidHex?: string;
    armLen: number;
    armR: number;
    shoulderY: number;
    shoulderX: number;
    handColorName: string;
    handHex: string;
    sleeveColorName: string;
    sleeveHex: string;
    leftWristAccentName?: string;
    leftWristAccentHex?: string;
  }) => {
    // Legs (×2)
    for (const side of [-1, 1] as const) {
      const label = side < 0 ? "Left Leg & Foot" : "Right Leg & Foot";
      const legRings: LoftRing[] = [
        { y: 0, rx: cfg.legR * 1.15, rz: cfg.legR * 1.45, ox: side * cfg.legX, oz: cfg.legR * 0.25, color: cfg.shoeHex },
        { y: cfg.legH * 0.22, rx: cfg.legR * 1.08, rz: cfg.legR * 1.28, ox: side * cfg.legX, oz: cfg.legR * 0.12, color: cfg.shoeHex },
        {
          y: cfg.legH * 0.35,
          rx: cfg.legR * 0.96,
          rz: cfg.legR * 0.98,
          ox: side * cfg.legX,
          oz: 0,
          color: cfg.pantsMidHex ?? cfg.pantsHex,
        },
        { y: cfg.legH * 0.68, rx: cfg.legR * 0.98, rz: cfg.legR * 0.98, ox: side * cfg.legX, oz: 0, color: cfg.pantsHex },
        { y: cfg.legH, rx: cfg.legR * 1.02, rz: cfg.legR * 1.0, ox: side * cfg.legX, oz: 0, color: cfg.pantsHex },
      ];
      pieces.push(
        buildAmigurumiLoft({
          id: side < 0 ? "leg_l" : "leg_r",
          name: label,
          subtitle: `Crochet spiral tube · ${cfg.shoeColorName} → ${cfg.pantsColorName}`,
          rings: legRings,
          sides: 8,
          explodeDir: v3(side * 0.45, -0.85, 0.1),
          explodeDistance: u(0.22),
          capBottomColor: cfg.shoeHex,
        })
      );
    }

    const legDiaIn = (cfg.legR / H) * H_in * 2;
    const legHIn = (cfg.legH / H) * H_in;
    yarn.add(cfg.shoeColorName, cfg.shoeHex, Math.PI * legDiaIn * legHIn * 0.35 * 2, "Shoes/Boots");
    yarn.add(cfg.pantsColorName, cfg.pantsHex, Math.PI * legDiaIn * legHIn * 0.65 * 2, "Legs/Pants");
    if (cfg.pantsMidColorName && cfg.pantsMidHex) {
      yarn.add(cfg.pantsMidColorName, cfg.pantsMidHex, Math.PI * legDiaIn * legHIn * 0.25 * 2, "Lower Legs");
    }

    const legBands: ColorBandSpec[] = [
      { fromFrac: 0, colorName: cfg.shoeColorName, colorHex: cfg.shoeHex },
      ...(cfg.pantsMidColorName && cfg.pantsMidHex
        ? [{ fromFrac: 0.36, colorName: cfg.pantsMidColorName, colorHex: cfg.pantsMidHex }]
        : []),
      { fromFrac: cfg.pantsMidHex ? 0.62 : 0.32, colorName: cfg.pantsColorName, colorHex: cfg.pantsHex },
    ];
    parts.push({
      id: "legs",
      name: "Legs & Footwear",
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
        colorBands: legBands,
        bloRoundAfterBase: true,
      }),
      finishingNote:
        "Fasten off Leg 1. On Leg 2, do not cut yarn — ch 2 and join to Leg 1 to crochet seamlessly into the Torso, or whipstitch both legs cleanly to the torso base.",
    });

    // Arms (×2)
    for (const side of [-1, 1] as const) {
      const label = side < 0 ? "Left Arm" : "Right Arm";
      const useWristAccent = side > 0 && cfg.leftWristAccentHex; // character's left arm is +X when facing +Z
      const armRings: LoftRing[] = [
        {
          y: cfg.shoulderY - cfg.armLen,
          rx: cfg.armR * 1.05,
          rz: cfg.armR * 1.05,
          ox: side * (cfg.shoulderX + cfg.armR * 1.3),
          oz: cfg.armR * 0.3,
          color: cfg.handHex,
        },
        {
          y: cfg.shoulderY - cfg.armLen * 0.76,
          rx: cfg.armR * 0.92,
          rz: cfg.armR * 0.92,
          ox: side * (cfg.shoulderX + cfg.armR * 1.15),
          oz: cfg.armR * 0.2,
          color: useWristAccent ? cfg.leftWristAccentHex! : cfg.handHex,
        },
        {
          y: cfg.shoulderY - cfg.armLen * 0.52,
          rx: cfg.armR * 0.94,
          rz: cfg.armR * 0.94,
          ox: side * (cfg.shoulderX + cfg.armR * 0.95),
          oz: cfg.armR * 0.08,
          color: cfg.sleeveHex,
        },
        {
          y: cfg.shoulderY,
          rx: cfg.armR * 1.0,
          rz: cfg.armR * 0.98,
          ox: side * (cfg.shoulderX + cfg.armR * 0.5),
          oz: 0,
          color: cfg.sleeveHex,
        },
      ];
      pieces.push(
        buildAmigurumiLoft({
          id: side < 0 ? "arm_l" : "arm_r",
          name: label,
          subtitle: `Crochet arm · ${cfg.handColorName} → ${cfg.sleeveColorName}`,
          rings: armRings,
          sides: 8,
          explodeDir: v3(side * 1.0, 0.12, 0.15),
          explodeDistance: u(0.28),
          capBottomColor: cfg.handHex,
          capTopColor: cfg.sleeveHex,
        })
      );
    }

    const armDiaIn = (cfg.armR / H) * H_in * 2;
    const armLenIn = (cfg.armLen / H) * H_in;
    yarn.add(cfg.handColorName, cfg.handHex, Math.PI * armDiaIn * armLenIn * 0.35 * 2, "Hands");
    yarn.add(cfg.sleeveColorName, cfg.sleeveHex, Math.PI * armDiaIn * armLenIn * 0.65 * 2, "Arms/Sleeves");
    if (cfg.leftWristAccentName && cfg.leftWristAccentHex) {
      yarn.add(cfg.leftWristAccentName, cfg.leftWristAccentHex, Math.PI * armDiaIn * 0.6, "Wrist Cuff");
    }

    parts.push({
      id: "arms",
      name: "Arms & Hands",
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
          { fromFrac: 0, colorName: cfg.handColorName, colorHex: cfg.handHex },
          ...(cfg.leftWristAccentName && cfg.leftWristAccentHex
            ? [
                {
                  fromFrac: 0.25,
                  colorName: cfg.leftWristAccentName,
                  colorHex: cfg.leftWristAccentHex,
                  note: "Left arm only (wristband)",
                },
              ]
            : []),
          { fromFrac: 0.4, colorName: cfg.sleeveColorName, colorHex: cfg.sleeveHex },
        ],
      }),
      finishingNote:
        "Stuff lower 2/3 lightly so arms drape naturally. Pinch top flat, crochet 4–5 sts across both layers to close, and leave a 10\" tail for sewing to shoulders.",
    });
  };

  // ==========================================================================
  // CHARACTER-BY-CHARACTER SCULPTING & PATTERN GENERATION
  // ==========================================================================

  if (charId === "bender") {
    const metal = "#8d9fb0";
    const metalDark = "#687a8c";
    const visorCream = "#f4eed2";
    const white = "#f8fafc";
    const charcoal = "#1e293b";
    safetyEyesLabel = "Embroidered / crocheted twin black square pupils inside cream visor";

    // Cylindrical Robot Torso (slightly wider at shoulders)
    const legH = u(0.26);
    const torsoBot = legH;
    const torsoTop = u(0.60);
    const torsoRings: LoftRing[] = [
      { y: torsoBot, rx: u(0.145), rz: u(0.145), color: metal },
      { y: torsoBot + u(0.11), rx: u(0.158), rz: u(0.158), color: metal },
      { y: torsoBot + u(0.24), rx: u(0.172), rz: u(0.172), color: metal },
      { y: torsoTop, rx: u(0.165), rz: u(0.165), color: metalDark },
    ];
    pieces.push(
      buildAmigurumiLoft({
        id: "torso",
        name: "Bender Cylindrical Torso",
        subtitle: "Flat BLO base · tapered steel blue-gray body",
        rings: torsoRings,
        sides: 12,
        explodeDir: v3(0, 0, 0),
        explodeDistance: 0,
        capBottomColor: metalDark,
        capTopColor: metalDark,
      })
    );
    yarn.add("Steel Blue-Gray", metal, Math.PI * uIn(0.32) * uIn(0.36), "Torso");
    parts.push({
      id: "torso",
      name: "Robot Cylindrical Torso",
      quantity: 1,
      yarnColorName: "Steel Blue-Gray",
      yarnColorHex: metal,
      stuffed: true,
      rounds: generateAmigurumiRounds({
        diameterIn: uIn(0.32),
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
        "Insert a cut plastic canvas circle at the BLO base so Bender stands firmly on his own, then stuff tightly.",
    });

    // Cylindrical Domed Robot Head
    const headBot = torsoTop;
    const headTop = u(0.87);
    const headR = u(0.132);
    const headRings: LoftRing[] = [
      { y: headBot, rx: headR * 1.02, rz: headR * 1.02, color: metal },
      { y: headBot + u(0.08), rx: headR, rz: headR, color: metal },
      { y: headBot + u(0.17), rx: headR, rz: headR, color: metal },
      { y: headBot + u(0.23), rx: headR * 0.88, rz: headR * 0.88, color: metal },
      { y: headTop, rx: headR * 0.42, rz: headR * 0.42, color: metal },
    ];
    pieces.push(
      buildAmigurumiLoft({
        id: "head",
        name: "Bender Domed Head",
        subtitle: "Cylindrical head dome · leave top open for antenna",
        rings: headRings,
        sides: 12,
        explodeDir: v3(0, 1, 0),
        explodeDistance: u(0.26),
        capTopColor: metal,
      })
    );
    yarn.add("Steel Blue-Gray", metal, Math.PI * uIn(0.26) * uIn(0.29), "Head");
    parts.push({
      id: "head",
      name: "Domed Robot Head",
      quantity: 1,
      yarnColorName: "Steel Blue-Gray",
      yarnColorHex: metal,
      stuffed: true,
      rounds: generateAmigurumiRounds({
        diameterIn: uIn(0.265),
        heightIn: uIn(0.27),
        yarn: yarnSpec,
        terminology: term,
        shape: "cylinder",
        baseColorName: "Steel Blue-Gray",
        baseColorHex: metal,
        closeBottom: true,
      }),
      finishingNote: "Stuff firmly to maintain crisp cylindrical profile before whipstitching to neck.",
    });

    // Legs & Arms
    addHumanoidLimbs({
      legH,
      legR: u(0.048),
      legX: u(0.072),
      shoeColorName: "Dark Gunmetal",
      shoeHex: metalDark,
      pantsColorName: "Steel Blue-Gray",
      pantsHex: metal,
      armLen: u(0.31),
      armR: u(0.04),
      shoulderY: torsoTop - u(0.03),
      shoulderX: u(0.165),
      handColorName: "Dark Gunmetal",
      handHex: metalDark,
      sleeveColorName: "Steel Blue-Gray",
      sleeveHex: metal,
    });

    if (includeAcc) {
      // Antenna Spire + Top Ball
      const antRings: LoftRing[] = [
        { y: headTop - u(0.005), rx: u(0.036), rz: u(0.036), color: metalDark },
        { y: headTop + u(0.045), rx: u(0.015), rz: u(0.015), color: metal },
        { y: headTop + u(0.095), rx: u(0.012), rz: u(0.012), color: metal },
        { y: headTop + u(0.112), rx: u(0.028), rz: u(0.028), color: metalDark },
        { y: headTop + u(0.132), rx: u(0.014), rz: u(0.014), color: metalDark },
      ];
      pieces.push(
        buildAmigurumiLoft({
          id: "antenna",
          name: "Antenna Spire & Tip Ball",
          subtitle: "Tapered cone + mini stuffed sphere",
          rings: antRings,
          sides: 8,
          explodeDir: v3(0, 1.35, 0),
          explodeDistance: u(0.38),
          capTopColor: metalDark,
        })
      );
      yarn.add("Dark Gunmetal", metalDark, 6, "Antenna & Chest Door");

      // Iconic Visor Frame + Two Cream Eyes with Square Black Pupils
      const visorY = headBot + u(0.165);
      pieces.push(
        buildFrontRect({
          id: "visor_frame",
          name: "Eye Visor Rim",
          subtitle: "Crocheted pill-shaped hood frame",
          cx: 0,
          cy: visorY,
          cz: headR + u(0.014),
          w: headR * 1.75,
          h: u(0.088),
          color: charcoal,
          explodeDir: v3(0, 0.25, 1),
          explodeDistance: u(0.32),
        })
      );
      for (const side of [-1, 1] as const) {
        pieces.push(
          buildFrontDisc({
            id: side < 0 ? "eye_l" : "eye_r",
            name: side < 0 ? "Left Visor Eye" : "Right Visor Eye",
            subtitle: "Cream-yellow eye disc with black square pupil",
            cx: side * headR * 0.4,
            cy: visorY,
            cz: headR + u(0.024),
            rx: u(0.036),
            ry: u(0.034),
            color: visorCream,
            innerColor: charcoal,
            innerScale: 0.36,
            explodeDir: v3(side * 0.15, 0.25, 1.25),
            explodeDistance: u(0.38),
            sides: 10,
          })
        );
      }

      // White Tooth Grill Mouth Plate
      pieces.push(
        buildFrontRect({
          id: "mouth_grill",
          name: "Robot Tooth Grill",
          subtitle: "White crocheted rectangle with black grid embroidery",
          cx: 0,
          cy: headBot + u(0.068),
          cz: headR + u(0.016),
          w: headR * 1.45,
          h: u(0.066),
          color: white,
          gridCols: 5,
          gridRows: 2,
          explodeDir: v3(0, 0, 1.1),
          explodeDistance: u(0.32),
        })
      );

      // Front Chest Storage Door
      pieces.push(
        buildFrontRect({
          id: "chest_door",
          name: "Chest Compartment Door",
          subtitle: "Surface-sewn square door + metal knob",
          cx: 0,
          cy: torsoBot + u(0.165),
          cz: u(0.172),
          w: u(0.17),
          h: u(0.19),
          color: metalDark,
          explodeDir: v3(0, 0, 1),
          explodeDistance: u(0.26),
        })
      );

      yarn.add("Cream Yellow", visorCream, 8, "Visor Eyes");
      yarn.add("Crisp White", white, 7, "Mouth Grill");
      yarn.add("Charcoal Black", charcoal, 6, "Visor Frame & Grill Embroidery");

      parts.push(
        {
          id: "antenna",
          name: "Head Antenna & Ball",
          quantity: 1,
          yarnColorName: "Steel Blue-Gray",
          yarnColorHex: metal,
          stuffed: false,
          rounds: [
            { roundLabel: "R1", instruction: `6 ${sc} in MR`, stitchCount: 6, colorName: "Steel Blue-Gray", colorHex: metal },
            { roundLabel: "R2", instruction: `(1 ${sc}, inc) ×3`, stitchCount: 9, colorName: "Steel Blue-Gray", colorHex: metal },
            { roundLabel: "R3", instruction: `(1 ${sc}, inv dec) ×3`, stitchCount: 6, colorName: "Steel Blue-Gray", colorHex: metal, note: "Forms antenna ball tip" },
            { roundLabel: "R4–R9", instruction: `${sc} around for 6 rounds (insert pipe cleaner for rigidity)`, stitchCount: 6, colorName: "Steel Blue-Gray", colorHex: metal },
            { roundLabel: "R10", instruction: `(1 ${sc}, inc) ×3 to flare antenna base`, stitchCount: 9, colorName: "Dark Gunmetal", colorHex: metalDark },
          ],
          finishingNote: "Thread a folded pipe cleaner inside the spire and sew centered to the crown of the head.",
        },
        {
          id: "visor_eyes",
          name: "Eye Visor, Eyes & Mouth Grill",
          quantity: 1,
          yarnColorName: "Cream Yellow + White + Black",
          yarnColorHex: visorCream,
          stuffed: false,
          rounds: [
            { roundLabel: "Visor Backing", instruction: `With Black, ${ch} 11, ${sc} 9, 3 ${sc} in last st, ${sc} 8 on opposite side, inc (22); work 1 more round ${sc} around`, stitchCount: 22, colorName: "Charcoal Black", colorHex: charcoal },
            { roundLabel: "Eyes (×2)", instruction: `With Cream Yellow, 6 ${sc} in MR, inc around (12), ${slst} & FO; embroider black square pupils`, stitchCount: 12, colorName: "Cream Yellow", colorHex: visorCream },
            { roundLabel: "Mouth Grill", instruction: `With White, ${ch} 9, turn; Rows 1–4: 8 ${sc} across; backstitch 4 vertical & 1 horizontal black grid lines`, stitchCount: 8, colorName: "Crisp White", colorHex: white },
            { roundLabel: "Chest Door", instruction: `With Dark Gunmetal, ${ch} 10, turn; Rows 1–9: 9 ${sc}; add small silver bead or French knot handle on right edge`, stitchCount: 9, colorName: "Dark Gunmetal", colorHex: metalDark },
          ],
          finishingNote: "Pin visor high on the front face, stitch mouth grill 2 rounds below visor, and sew chest door centered on torso front.",
        }
      );
    }

    assemblySteps.push(
      "Sew both steel-gray legs evenly to the flat BLO torso base so Bender balances upright.",
      "Whipstitch the domed head onto the torso neck opening, stuffing the neck firmly so it does not wobble.",
      "Sew the pipe-cleaner-stiffened antenna spire squarely to the top center of the head.",
      "Stitch the cream eyes with square black pupils inside the black visor rim, then sew the visor and embroidered tooth grill to the front face.",
      "Attach arms symmetrically at shoulder height and sew the chest door plate onto the front torso."
    );
  } else if (charId === "nibbler") {
    const jetBlack = "#1f242b";
    const royalRed = "#c62828";
    const white = "#f8fafc";
    const gold = "#eab308";
    const earPink = "#e8a5b2";
    safetyEyesLabel = `3 eyes: pair of ${safetyEyeMm} mm eyes on white crocheted sclera + 1 smaller eye on top stalk`;

    // Compact Chubby Body with White Diaper
    const legH = u(0.16);
    const torsoBot = legH;
    const torsoTop = u(0.46);
    const torsoRings: LoftRing[] = [
      { y: torsoBot, rx: u(0.155), rz: u(0.155), color: white },
      { y: torsoBot + u(0.10), rx: u(0.185), rz: u(0.18), color: white },
      { y: torsoBot + u(0.16), rx: u(0.175), rz: u(0.17), color: jetBlack },
      { y: torsoTop, rx: u(0.135), rz: u(0.135), color: jetBlack },
    ];
    pieces.push(
      buildAmigurumiLoft({
        id: "torso",
        name: "Nibbler Body & White Diaper",
        subtitle: "Chubby pear torso · White lower diaper → Jet Black chest",
        rings: torsoRings,
        sides: 12,
        explodeDir: v3(0, 0, 0),
        explodeDistance: 0,
        capBottomColor: white,
      })
    );
    yarn.add("Crisp White", white, Math.PI * uIn(0.35) * uIn(0.16), "Diaper & Eyes");
    yarn.add("Jet Black", jetBlack, Math.PI * uIn(0.34) * uIn(0.16), "Body");

    parts.push({
      id: "torso",
      name: "Chubby Body & Diaper",
      quantity: 1,
      yarnColorName: "Crisp White + Jet Black",
      yarnColorHex: jetBlack,
      stuffed: true,
      rounds: generateAmigurumiRounds({
        diameterIn: uIn(0.36),
        heightIn: uIn(0.30),
        yarn: yarnSpec,
        terminology: term,
        shape: "sphere",
        baseColorName: "Crisp White",
        baseColorHex: white,
        colorBands: [
          { fromFrac: 0, colorName: "Crisp White", colorHex: white },
          { fromFrac: 0.48, colorName: "Jet Black", colorHex: jetBlack, note: "Chest above diaper" },
        ],
      }),
      finishingNote: "Stuff chubby and round; leave open neck edge to join to oversized head.",
    });

    // Oversized Cute Round Nibblonian Head
    const headBot = torsoTop - u(0.02);
    const headH = u(0.38);
    const headR = u(0.215);
    pieces.push(
      buildAmigurumiLoft({
        id: "head",
        name: "Nibbler Oversized Head",
        subtitle: "Plush wide Nibblonian sphere · Jet Black",
        rings: makeSphereRings(headBot, headH, headR, headR * 0.94, 7, () => jetBlack),
        sides: 12,
        explodeDir: v3(0, 1, 0),
        explodeDistance: u(0.25),
        capTopColor: jetBlack,
        capBottomColor: jetBlack,
      })
    );
    yarn.add("Jet Black", jetBlack, 4 * Math.PI * Math.pow(uIn(0.21), 2), "Head");
    parts.push({
      id: "head",
      name: "Oversized Round Head",
      quantity: 1,
      yarnColorName: "Jet Black",
      yarnColorHex: jetBlack,
      stuffed: true,
      rounds: generateAmigurumiRounds({
        diameterIn: uIn(0.43),
        heightIn: uIn(0.38),
        yarn: yarnSpec,
        terminology: term,
        shape: "sphere",
        baseColorName: "Jet Black",
        baseColorHex: jetBlack,
        safetyEyeNote: "Place 2 large eyes wide apart on front face; embroider tiny pink smile & 2 fangs below",
      }),
      finishingNote: "Stuff firmly into a slightly wide oval sphere.",
    });

    // Stubby Black Legs & Arms
    addHumanoidLimbs({
      legH,
      legR: u(0.052),
      legX: u(0.088),
      shoeColorName: "Jet Black",
      shoeHex: jetBlack,
      pantsColorName: "Jet Black",
      pantsHex: jetBlack,
      armLen: u(0.20),
      armR: u(0.042),
      shoulderY: torsoTop - u(0.03),
      shoulderX: u(0.15),
      handColorName: "Jet Black",
      handHex: jetBlack,
      sleeveColorName: "Jet Black",
      sleeveHex: jetBlack,
    });

    // 2 Huge Front Eyes
    const eyeY = headBot + headH * 0.56;
    for (const side of [-1, 1] as const) {
      pieces.push(
        buildFrontDisc({
          id: side < 0 ? "eye_l" : "eye_r",
          name: side < 0 ? "Left Front Eye" : "Right Front Eye",
          subtitle: "Large white crochet eye + glossy black pupil",
          cx: side * headR * 0.44,
          cy: eyeY,
          cz: headR * 0.92,
          rx: u(0.058),
          ry: u(0.058),
          color: white,
          innerColor: "#0f172a",
          innerScale: 0.48,
          explodeDir: v3(side * 0.2, 0.2, 1.2),
          explodeDistance: u(0.34),
        })
      );
    }

    // Iconic Stalked Third Eye!
    const stalkTop = headBot + headH + u(0.14);
    pieces.push(
      buildAmigurumiLoft({
        id: "third_eye_stalk",
        name: "Third-Eye Stalk",
        subtitle: "Narrow black stalk with wire/pipe cleaner core",
        rings: [
          { y: headBot + headH - u(0.02), rx: u(0.025), rz: u(0.025), oz: u(0.02), color: jetBlack },
          { y: headBot + headH + u(0.05), rx: u(0.018), rz: u(0.018), oz: u(0.04), color: jetBlack },
          { y: stalkTop, rx: u(0.044), rz: u(0.044), oz: u(0.06), color: white },
          { y: stalkTop + u(0.036), rx: u(0.02), rz: u(0.02), oz: u(0.06), color: white },
        ],
        sides: 8,
        explodeDir: v3(0, 1.3, 0.3),
        explodeDistance: u(0.38),
        capTopColor: white,
      })
    );
    pieces.push(
      buildFrontDisc({
        id: "third_eye_pupil",
        name: "Third Eye Pupil",
        subtitle: "Top stalk eye facing forward",
        cx: 0,
        cy: stalkTop + u(0.006),
        cz: u(0.105),
        rx: u(0.036),
        ry: u(0.036),
        color: white,
        innerColor: "#0f172a",
        innerScale: 0.5,
        explodeDir: v3(0, 1.3, 0.8),
        explodeDistance: u(0.42),
      })
    );

    // Pointed Nibblonian Ears (×2)
    for (const side of [-1, 1] as const) {
      pieces.push(
        buildAmigurumiLoft({
          id: side < 0 ? "ear_l" : "ear_r",
          name: side < 0 ? "Left Pointed Ear" : "Right Pointed Ear",
          subtitle: "Flattened black cone ear",
          rings: [
            { y: headBot + headH * 0.56, rx: u(0.058), rz: u(0.032), ox: side * (headR * 0.88), color: jetBlack },
            { y: headBot + headH * 0.72, rx: u(0.038), rz: u(0.022), ox: side * (headR * 1.18), color: earPink },
            { y: headBot + headH * 0.88, rx: u(0.014), rz: u(0.012), ox: side * (headR * 1.42), color: jetBlack },
          ],
          sides: 6,
          explodeDir: v3(side * 1.2, 0.5, 0),
          explodeDistance: u(0.32),
          capTopColor: jetBlack,
        })
      );
    }

    if (includeAcc) {
      // Royal Red Cape + Gold Clasp
      pieces.push(
        buildBackCape({
          id: "royal_cape",
          name: "Royal Red Nibblonian Cape",
          subtitle: "Worked flat in rows with increases · drapes down back",
          yTop: torsoTop + u(0.01),
          yBot: u(0.12),
          topRadius: u(0.15),
          botRadius: u(0.24),
          arcDeg: 185,
          color: royalRed,
          explodeDir: v3(0, 0.15, -1.2),
          explodeDistance: u(0.36),
        })
      );
      pieces.push(
        buildFrontDisc({
          id: "cape_clasp",
          name: "Gold Cape Clasp",
          subtitle: "Mini gold medallion at collar",
          cx: 0,
          cy: torsoTop - u(0.025),
          cz: u(0.155),
          rx: u(0.032),
          ry: u(0.032),
          color: gold,
          explodeDir: v3(0, 0.1, 1),
          explodeDistance: u(0.28),
        })
      );
      yarn.add("Royal Red", royalRed, uIn(0.45) * uIn(0.36), "Royal Cape");
      yarn.add("Metallic Gold", gold, 5, "Cape Clasp & Trim");
    }

    parts.push(
      {
        id: "nibbler_eyes_ears",
        name: "3 Eyes (with Stalk) & Pointed Ears",
        quantity: 1,
        yarnColorName: "Crisp White + Jet Black",
        yarnColorHex: white,
        stuffed: false,
        rounds: [
          { roundLabel: "Front Eyes (×2)", instruction: `White: 6 ${sc} in MR, inc ×6 (12), (1 ${sc}, inc) ×6 (18); attach ${safetyEyeMm} mm safety eye in center`, stitchCount: 18, colorName: "Crisp White", colorHex: white },
          { roundLabel: "Third Eye & Stalk", instruction: `White: 6 ${sc} in MR, inc ×6 (12), ${sc} around 2 rnds, inv dec ×6 (6), stuff & switch to Black; work 6 ${sc} around for 7 rounds over folded wire`, stitchCount: 6, colorName: "Jet Black", colorHex: jetBlack },
          { roundLabel: "Pointed Ears (×2)", instruction: `Black: 4 ${sc} in MR, (1 ${sc}, inc) ×2 (6), (2 ${sc}, inc) ×2 (8), (3 ${sc}, inc) ×2 (10), (4 ${sc}, inc) ×2 (12); flatten without stuffing`, stitchCount: 12, colorName: "Jet Black", colorHex: jetBlack },
        ],
        finishingNote: "Sew third-eye stalk firmly to the top crown, angle slightly forward, and sew ears symmetrically at eye level.",
      },
      ...(includeAcc
        ? [
            {
              id: "royal_cape",
              name: "Royal Red Cape & Gold Clasp",
              quantity: 1,
              yarnColorName: "Royal Red + Gold",
              yarnColorHex: royalRed,
              stuffed: false,
              rounds: [
                { roundLabel: "Row 1", instruction: `With Royal Red, ${ch} 15, turn, 14 ${sc} across`, stitchCount: 14, colorName: "Royal Red", colorHex: royalRed },
                { roundLabel: "Row 2–4", instruction: `${ch} 1, turn, inc, ${sc} across to last st, inc (increases 2 sts per row to 20 sts)`, stitchCount: 20, colorName: "Royal Red", colorHex: royalRed },
                { roundLabel: "Row 5–10", instruction: `${ch} 1, turn, ${sc} across for 6 rows (add rows if scaling taller)`, stitchCount: 20, colorName: "Royal Red", colorHex: royalRed },
                { roundLabel: "Gold Trim", instruction: `Switch to Gold, ${sc} evenly along outer hem; for clasp: 6 ${sc} in MR, ${slst} & FO`, stitchCount: 24, colorName: "Metallic Gold", colorHex: gold },
              ],
              finishingNote: "Drape cape around Nibbler's neck, overlap front corners slightly, and tack closed with the gold medallion clasp.",
            },
          ]
        : [])
    );

    assemblySteps.push(
      "Sew the oversized black head onto the chubby diaper-clad torso and attach stubby black arms and legs.",
      "Sew the two large white front eyes onto the face, embroider a tiny smile with two little white fangs, and attach both pointed ears.",
      "Insert a short bent pipe cleaner into the third-eye stalk and stitch securely to the top crown of the head.",
      "Wrap the royal red cape around the shoulders and tack the gold medallion clasp centered beneath the chin."
    );
  } else {
    // ========================================================================
    // HUMANOID PLANET EXPRESS CREW (Fry, Leela, Zoidberg, Farnsworth, Amy, Hermes, Zapp)
    // ========================================================================
    const profiles: Record<
      Exclude<CrochetCharacterId, "bender" | "nibbler">,
      {
        skinName: string;
        skinHex: string;
        hairName: string;
        hairHex: string;
        shirtName: string;
        shirtHex: string;
        jacketName?: string;
        jacketHex?: string;
        pantsName: string;
        pantsHex: string;
        lowerLegName?: string;
        lowerLegHex?: string;
        shoeName: string;
        shoeHex: string;
        sleeveName: string;
        sleeveHex: string;
        handName: string;
        handHex: string;
        leftWristName?: string;
        leftWristHex?: string;
        beltName?: string;
        beltHex?: string;
      }
    > = {
      fry: {
        skinName: "Warm Peach",
        skinHex: "#f3c7a0",
        hairName: "Tangerine Orange",
        hairHex: "#d95b26",
        shirtName: "Crisp White Tee",
        shirtHex: "#f8fafc",
        jacketName: "Crimson Jacket",
        jacketHex: "#c62828",
        pantsName: "Denim Blue",
        pantsHex: "#2b5b84",
        shoeName: "Tan Sneaker",
        shoeHex: "#d6c3a5",
        sleeveName: "Crimson Jacket",
        sleeveHex: "#c62828",
        handName: "Warm Peach",
        handHex: "#f3c7a0",
      },
      leela: {
        skinName: "Warm Peach",
        skinHex: "#f3c7a0",
        hairName: "Royal Purple",
        hairHex: "#7e4ca5",
        shirtName: "Crisp White Tank",
        shirtHex: "#f8fafc",
        pantsName: "Charcoal Leggings",
        pantsHex: "#2d3748",
        shoeName: "Slate Gray Boots",
        shoeHex: "#64748b",
        sleeveName: "Warm Peach",
        sleeveHex: "#f3c7a0",
        handName: "Warm Peach",
        handHex: "#f3c7a0",
        leftWristName: "Lime Wristlojackimator",
        leftWristHex: "#65a30d",
      },
      zoidberg: {
        skinName: "Coral Red",
        skinHex: "#d9534f",
        hairName: "Coral Crest",
        hairHex: "#c94440",
        shirtName: "Teal Scrub Tunic",
        shirtHex: "#2d7d8a",
        jacketName: "White Lab Coat",
        jacketHex: "#f8fafc",
        pantsName: "Teal Scrubs",
        pantsHex: "#2d7d8a",
        shoeName: "Brown Sandals",
        shoeHex: "#5d4037",
        sleeveName: "White Lab Coat",
        sleeveHex: "#f8fafc",
        handName: "Coral Red Claws",
        handHex: "#d9534f",
      },
      farnsworth: {
        skinName: "Pale Peach",
        skinHex: "#f2c6a0",
        hairName: "Snow White",
        hairHex: "#f8fafc",
        shirtName: "Powder Blue Sweater",
        shirtHex: "#9ec5e6",
        jacketName: "White Lab Coat",
        jacketHex: "#f8fafc",
        pantsName: "Slate Trousers",
        pantsHex: "#475569",
        shoeName: "Gray Slippers",
        shoeHex: "#94a3b8",
        sleeveName: "White Lab Coat",
        sleeveHex: "#f8fafc",
        handName: "Pale Peach",
        handHex: "#f2c6a0",
      },
      amy: {
        skinName: "Warm Peach",
        skinHex: "#f3c7a0",
        hairName: "Jet Black",
        hairHex: "#1e293b",
        shirtName: "Bubblegum Pink",
        shirtHex: "#e972a6",
        pantsName: "Bubblegum Pink",
        pantsHex: "#e972a6",
        shoeName: "White Sneakers",
        shoeHex: "#f8fafc",
        sleeveName: "Bubblegum Pink",
        sleeveHex: "#e972a6",
        handName: "Warm Peach",
        handHex: "#f3c7a0",
      },
      hermes: {
        skinName: "Warm Chestnut",
        skinHex: "#8d5524",
        hairName: "Espresso Brown",
        hairHex: "#4e342e",
        shirtName: "Olive Bureaucrat",
        shirtHex: "#8c9c5e",
        pantsName: "Chocolate Slacks",
        pantsHex: "#5d4037",
        shoeName: "Dark Espresso Shoes",
        shoeHex: "#3e2723",
        sleeveName: "Olive Bureaucrat",
        sleeveHex: "#8c9c5e",
        handName: "Warm Chestnut",
        handHex: "#8d5524",
      },
      zapp: {
        skinName: "Warm Peach",
        skinHex: "#f3c7a0",
        hairName: "Golden Blonde",
        hairHex: "#e8c15a",
        shirtName: "Velour Crimson",
        shirtHex: "#c82333",
        pantsName: "Warm Peach (Bare Knees)",
        pantsHex: "#f3c7a0",
        shoeName: "Tall White Go-Go Boots",
        shoeHex: "#f8fafc",
        sleeveName: "Velour Crimson",
        sleeveHex: "#c82333",
        handName: "White Gloves",
        handHex: "#f8fafc",
        beltName: "Metallic Gold",
        beltHex: "#eab308",
      },
    };

    const p = profiles[charId];
    const legH = u(0.28);
    const torsoBot = legH;
    const torsoTop = u(0.61);
    const torsoR = charId === "zoidberg" || charId === "hermes" ? u(0.16) : u(0.14);

    // Sculpted Torso with Outfit Color Blocking
    const torsoPrimary = p.jacketHex && charId === "fry" ? p.jacketHex : p.shirtHex;
    const torsoPrimaryName = p.jacketName && charId === "fry" ? p.jacketName : p.shirtName;
    const torsoRings: LoftRing[] = [
      { y: torsoBot, rx: torsoR * 1.04, rz: torsoR * 0.94, color: p.pantsHex },
      { y: torsoBot + u(0.08), rx: torsoR * 1.06, rz: torsoR * 0.96, color: p.beltHex ?? torsoPrimary },
      { y: torsoBot + u(0.21), rx: torsoR * 0.98, rz: torsoR * 0.88, color: torsoPrimary },
      { y: torsoTop - u(0.025), rx: torsoR * 0.86, rz: torsoR * 0.78, color: torsoPrimary },
      { y: torsoTop + u(0.015), rx: u(0.068), rz: u(0.068), color: p.skinHex },
    ];
    pieces.push(
      buildAmigurumiLoft({
        id: "torso",
        name: `${charSpec.shortName} Torso`,
        subtitle: `Crochet spiral body · ${p.pantsName} → ${torsoPrimaryName}`,
        rings: torsoRings,
        sides: 12,
        explodeDir: v3(0, 0, 0),
        explodeDistance: 0,
        capBottomColor: p.pantsHex,
      })
    );
    yarn.add(torsoPrimaryName, torsoPrimary, Math.PI * uIn(0.28) * uIn(0.26), "Torso / Outfit");
    if (p.beltName && p.beltHex) {
      yarn.add(p.beltName, p.beltHex, 6, "Gold Belt & Trim");
    }

    const torsoBands: ColorBandSpec[] = [
      { fromFrac: 0, colorName: p.pantsName, colorHex: p.pantsHex },
      ...(p.beltName && p.beltHex
        ? [{ fromFrac: 0.22, colorName: p.beltName, colorHex: p.beltHex, note: "DOOP Gold Belt" }]
        : []),
      { fromFrac: p.beltHex ? 0.32 : 0.24, colorName: torsoPrimaryName, colorHex: torsoPrimary },
      { fromFrac: 0.88, colorName: p.skinName, colorHex: p.skinHex, note: "Neck rounds" },
    ];
    parts.push({
      id: "torso",
      name: "Torso & Outfit",
      quantity: 1,
      yarnColorName: torsoPrimaryName,
      yarnColorHex: torsoPrimary,
      stuffed: true,
      rounds: generateAmigurumiRounds({
        diameterIn: (torsoR / H) * H_in * 2,
        heightIn: uIn(0.34),
        yarn: yarnSpec,
        terminology: term,
        shape: "sphere",
        baseColorName: p.pantsName,
        baseColorHex: p.pantsHex,
        colorBands: torsoBands,
      }),
      finishingNote:
        "Stuff torso firmly, packing extra fiberfill into the neck cylinder (or insert a wooden dowel/pipe cleaner) to support the head.",
    });

    // Sculpted Round/Oval Head
    const headBot = torsoTop;
    const headH = u(0.32);
    const headRX = u(0.155);
    const headRZ = u(0.15);
    const hairStartFrac =
      charId === "zoidberg" || charId === "farnsworth" ? 0.99 : 0.68;
    pieces.push(
      buildAmigurumiLoft({
        id: "head",
        name: `${charSpec.shortName} Head`,
        subtitle: `Amigurumi sphere · ${p.skinName}`,
        rings: makeSphereRings(headBot, headH, headRX, headRZ, 7, (f) =>
          f >= hairStartFrac ? p.hairHex : p.skinHex
        ),
        sides: 12,
        explodeDir: v3(0, 1, 0),
        explodeDistance: u(0.24),
        capTopColor: hairStartFrac < 0.9 ? p.hairHex : p.skinHex,
        capBottomColor: p.skinHex,
      })
    );
    yarn.add(p.skinName, p.skinHex, 4 * Math.PI * Math.pow(uIn(0.15), 2), "Head & Face");
    if (hairStartFrac < 0.9) {
      yarn.add(p.hairName, p.hairHex, 2 * Math.PI * Math.pow(uIn(0.155), 2), "Hair Cap");
    }

    parts.push({
      id: "head",
      name: "Sculpted Head",
      quantity: 1,
      yarnColorName: p.skinName,
      yarnColorHex: p.skinHex,
      stuffed: true,
      rounds: generateAmigurumiRounds({
        diameterIn: uIn(0.31),
        heightIn: uIn(0.32),
        yarn: yarnSpec,
        terminology: term,
        shape: "sphere",
        baseColorName: p.skinName,
        baseColorHex: p.skinHex,
        safetyEyeNote:
          charId === "leela"
            ? "Do NOT insert standard eyes — sew the large crocheted Cyclops eye centered on front face"
            : `Insert ${safetyEyeMm} mm safety eyes 5–6 stitches apart between center rounds`,
      }),
      finishingNote: "Stuff head evenly into a plush sphere before whipstitching to the neck.",
    });

    // Legs & Arms
    addHumanoidLimbs({
      legH,
      legR: u(0.05),
      legX: u(0.068),
      shoeColorName: p.shoeName,
      shoeHex: p.shoeHex,
      pantsColorName: p.pantsName,
      pantsHex: p.pantsHex,
      armLen: u(0.29),
      armR: u(0.038),
      shoulderY: torsoTop - u(0.035),
      shoulderX: torsoR * 0.98,
      handColorName: p.handName,
      handHex: p.handHex,
      sleeveColorName: p.sleeveName,
      sleeveHex: p.sleeveHex,
      leftWristAccentName: p.leftWristName,
      leftWristAccentHex: p.leftWristHex,
    });

    // Standard Eyes (except Leela who gets her iconic Cyclops eye!)
    const eyeY = headBot + headH * 0.52;
    if (charId === "leela") {
      safetyEyesLabel = `1 oversized crocheted Cyclops eye (${safetyEyeMm + 4} mm pupil) centered on face`;
      pieces.push(
        buildFrontDisc({
          id: "cyclops_eye",
          name: "Leela Cyclops Eye",
          subtitle: "Oversized white sclera + purple iris + black pupil",
          cx: 0,
          cy: eyeY + u(0.01),
          cz: headRZ + u(0.01),
          rx: u(0.068),
          ry: u(0.058),
          color: "#f8fafc",
          innerColor: "#1e1b4b",
          innerScale: 0.45,
          explodeDir: v3(0, 0.2, 1.25),
          explodeDistance: u(0.32),
        })
      );
      yarn.add("Crisp White", "#f8fafc", 5, "Cyclops Eye");
    } else if (charId === "farnsworth" || charId === "hermes") {
      // Iconic Round Spectacles!
      const lensColor = charId === "farnsworth" ? "#e2e8f0" : "#f8fafc";
      const frameColor = charId === "farnsworth" ? "#475569" : "#1e293b";
      safetyEyesLabel =
        charId === "farnsworth"
          ? "Thick crocheted white/gray round spectacles (no safety eyes needed)"
          : `${safetyEyeMm} mm safety eyes framed by crocheted round glasses`;
      for (const side of [-1, 1] as const) {
        pieces.push(
          buildFrontDisc({
            id: side < 0 ? "glasses_l" : "glasses_r",
            name: side < 0 ? "Left Spectacle Lens" : "Right Spectacle Lens",
            subtitle: "Round crocheted lens disc with rim stitch",
            cx: side * headRX * 0.42,
            cy: eyeY,
            cz: headRZ + u(0.016),
            rx: u(0.052),
            ry: u(0.052),
            color: lensColor,
            innerColor: frameColor,
            innerScale: charId === "farnsworth" ? 0.22 : 0.38,
            explodeDir: v3(side * 0.15, 0.15, 1.25),
            explodeDistance: u(0.34),
          })
        );
      }
    } else {
      for (const side of [-1, 1] as const) {
        pieces.push(
          buildFrontDisc({
            id: side < 0 ? "eye_l" : "eye_r",
            name: side < 0 ? "Left Eye" : "Right Eye",
            subtitle: `${safetyEyeMm} mm eye`,
            cx: side * headRX * 0.38,
            cy: eyeY,
            cz: headRZ + u(0.008),
            rx: u(0.03),
            ry: u(0.032),
            color: "#f8fafc",
            innerColor: "#111827",
            innerScale: 0.55,
            explodeDir: v3(side * 0.15, 0.15, 1.1),
            explodeDistance: u(0.28),
            sides: 8,
          })
        );
      }
    }

    // Character-Specific Iconic Hair & Accessories!
    if (includeAcc) {
      if (charId === "fry") {
        // 3 Iconic Spiky Orange Hair Cones + White T-Shirt Center Front Stripe
        const spikeConfigs = [
          { id: "spike_front", name: "Front Hair Spike", ox: -u(0.02), oz: u(0.11), h: u(0.12), leanZ: u(0.19) },
          { id: "spike_top", name: "Top Hair Spike", ox: u(0.02), oz: u(0.04), h: u(0.14), leanZ: u(0.09) },
          { id: "spike_side", name: "Side Hair Spike", ox: u(0.09), oz: u(0.05), h: u(0.10), leanZ: u(0.10) },
        ];
        for (const sp of spikeConfigs) {
          pieces.push(
            buildAmigurumiLoft({
              id: sp.id,
              name: sp.name,
              subtitle: "Tapered orange hair cone",
              rings: [
                { y: headBot + headH * 0.82, rx: u(0.048), rz: u(0.048), ox: sp.ox, oz: sp.oz, color: p.hairHex },
                { y: headBot + headH * 0.94 + sp.h * 0.45, rx: u(0.028), rz: u(0.028), ox: sp.ox, oz: sp.leanZ * 0.75, color: p.hairHex },
                { y: headBot + headH * 0.95 + sp.h, rx: u(0.01), rz: u(0.01), ox: sp.ox, oz: sp.leanZ, color: p.hairHex },
              ],
              sides: 6,
              explodeDir: v3(sp.ox * 2, 1.2, 0.6),
              explodeDistance: u(0.35),
              capTopColor: p.hairHex,
            })
          );
        }
        pieces.push(
          buildFrontRect({
            id: "white_tee_stripe",
            name: "White Undershirt Panel",
            subtitle: "Vertical white tee strip peeking between red jacket lapels",
            cx: 0,
            cy: torsoBot + u(0.19),
            cz: torsoR * 0.95,
            w: u(0.075),
            h: u(0.22),
            color: "#f8fafc",
            explodeDir: v3(0, 0, 1),
            explodeDistance: u(0.26),
          })
        );
        yarn.add("Tangerine Orange", p.hairHex, 14, "Spiky Hair");
        yarn.add("Crisp White Tee", "#f8fafc", 5, "Front Tee Panel");

        parts.push({
          id: "fry_hair",
          name: "Orange Hair Cap & 3 Iconic Spikes",
          quantity: 1,
          yarnColorName: "Tangerine Orange",
          yarnColorHex: p.hairHex,
          stuffed: false,
          rounds: [
            { roundLabel: "Hair Cap", instruction: `Repeat Head crown increases up to widest round, then work 4 even ${sc} rounds; add 3 stepped sideburn rows on each side`, stitchCount: 36, colorName: "Tangerine Orange", colorHex: p.hairHex },
            { roundLabel: "Large Spikes (×2)", instruction: `4 ${sc} in MR; R2: (1 ${sc}, inc) ×2 (6); R3: (2 ${sc}, inc) ×2 (8); R4: (3 ${sc}, inc) ×2 (10); R5–6: ${sc} around, lightly stuff`, stitchCount: 10, colorName: "Tangerine Orange", colorHex: p.hairHex },
            { roundLabel: "Small Spike (×1)", instruction: `4 ${sc} in MR; R2: (1 ${sc}, inc) ×2 (6); R3: (2 ${sc}, inc) ×2 (8); R4: ${sc} around, FO`, stitchCount: 8, colorName: "Tangerine Orange", colorHex: p.hairHex },
            { roundLabel: "White Tee Strip", instruction: `With White, ${ch} 5, turn; work 10 rows of 4 ${sc} and stitch centered on jacket front`, stitchCount: 4, colorName: "Crisp White Tee", colorHex: "#f8fafc" },
          ],
          finishingNote: "Cluster the 3 spiky hair cones sweeping forward above Fry's forehead and tack securely.",
        });
        assemblySteps.push(
          "Join denim legs to torso, whipstitch head to neck, and attach red-sleeved arms.",
          "Sew the orange hair cap onto the head and angle all 3 spiky hair horns sweeping up and forward.",
          "Stitch the white undershirt panel vertically down the jacket front and add subtle collar stitches."
        );
      } else if (charId === "leela") {
        // High Swinging Purple Ponytail + Forehead Bangs
        pieces.push(
          buildAmigurumiLoft({
            id: "ponytail",
            name: "High Swinging Purple Ponytail",
            subtitle: "Curved stuffed purple cone attached to back crown",
            rings: [
              { y: headBot + headH * 0.72, rx: u(0.055), rz: u(0.055), oz: -headRZ * 0.92, color: p.hairHex },
              { y: headBot + headH * 0.80, rx: u(0.072), rz: u(0.072), oz: -headRZ * 1.45, color: p.hairHex },
              { y: headBot + headH * 0.56, rx: u(0.068), rz: u(0.068), oz: -headRZ * 1.82, color: p.hairHex },
              { y: headBot + headH * 0.25, rx: u(0.042), rz: u(0.042), oz: -headRZ * 1.92, color: p.hairHex },
              { y: headBot + headH * 0.05, rx: u(0.015), rz: u(0.015), oz: -headRZ * 1.80, color: p.hairHex },
            ],
            sides: 8,
            explodeDir: v3(0, 0.35, -1.3),
            explodeDistance: u(0.38),
            capTopColor: p.hairHex,
          })
        );
        pieces.push(
          buildFrontRect({
            id: "purple_bangs",
            name: "Swept Purple Bangs",
            subtitle: "Sculpted purple fringe framing Cyclops eye",
            cx: 0,
            cy: headBot + headH * 0.77,
            cz: headRZ * 0.92,
            w: headRX * 1.45,
            h: u(0.065),
            color: p.hairHex,
            explodeDir: v3(0, 0.45, 1),
            explodeDistance: u(0.30),
          })
        );
        yarn.add("Royal Purple", p.hairHex, 22, "Ponytail & Bangs");

        parts.push({
          id: "leela_details",
          name: "Purple Ponytail, Cyclops Eye & Wristlojackimator",
          quantity: 1,
          yarnColorName: "Royal Purple + White + Lime",
          yarnColorHex: p.hairHex,
          stuffed: true,
          rounds: [
            { roundLabel: "Cyclops Eye", instruction: `White: 6 ${sc} in MR, inc ×6 (12), (1 ${sc}, inc) ×6 (18), ${slst} & FO; sew a purple iris ring & black pupil center`, stitchCount: 18, colorName: "Crisp White", colorHex: "#f8fafc" },
            { roundLabel: "Ponytail", instruction: `Purple: 6 ${sc} in MR; increase gradually to 24 sts over 6 rnds; work 7 even rnds (bending slightly by placing 3 ${slst} on underside); decrease to 12 sts, stuff lightly`, stitchCount: 12, colorName: "Royal Purple", colorHex: p.hairHex },
            { roundLabel: "Ponytail Tie", instruction: `Black: ${ch} 14, join to ring, ${sc} around, wrap around ponytail base`, stitchCount: 14, colorName: "Charcoal", colorHex: "#1e293b" },
            { roundLabel: "Wristlojackimator", instruction: `Lime Green: work 3 rounds on Left Arm wrist before switching to Peach hand; embroider tiny black screen rectangle`, stitchCount: 12, colorName: "Lime Wristlojackimator", colorHex: "#65a30d" },
          ],
          finishingNote: "Sew the ponytail high on the back crown so it arcs dramatically outward, then sew the oversized Cyclops eye centered below the purple bangs.",
        });
        assemblySteps.push(
          "Assemble booted legs, white-tank torso, and arms (with lime-green Wristlojackimator on Leela's left wrist).",
          "Sew the large crocheted Cyclops eye dead-center on the front face and add delicate curved purple bangs above it.",
          "Attach the lightly stuffed purple ponytail high on the back of the head and wrap with a black hair tie."
        );
      } else if (charId === "zoidberg") {
        // 4 Iconic Curled Face Tentacles + Open White Lab Coat + Twin Pincer Claws!
        const tentacleXs = [-0.078, -0.026, 0.026, 0.078];
        tentacleXs.forEach((tx, idx) => {
          pieces.push(
            buildAmigurumiLoft({
              id: `tentacle_${idx + 1}`,
              name: `Face Tentacle #${idx + 1}`,
              subtitle: "Curled coral-red Decapodian tentacle",
              rings: [
                { y: headBot + headH * 0.34, rx: u(0.022), rz: u(0.022), ox: u(tx), oz: headRZ * 0.85, color: p.skinHex },
                { y: headBot + headH * 0.14, rx: u(0.020), rz: u(0.020), ox: u(tx * 1.15), oz: headRZ * 1.05, color: p.skinHex },
                { y: headBot - u(0.04), rx: u(0.015), rz: u(0.015), ox: u(tx * 1.25), oz: headRZ * 1.12, color: p.skinHex },
                { y: headBot - u(0.09), rx: u(0.008), rz: u(0.008), ox: u(tx * 1.1), oz: headRZ * 0.98, color: p.skinHex },
              ],
              sides: 6,
              explodeDir: v3(tx * 4, -0.3, 1.3),
              explodeDistance: u(0.36),
              capBottomColor: p.skinHex,
            })
          );
        });

        // White Doctor's Lab Coat draped over back & sides
        pieces.push(
          buildBackCape({
            id: "lab_coat",
            name: "White Doctor's Lab Coat",
            subtitle: "Open-front white coat worked flat in rows",
            yTop: torsoTop - u(0.01),
            yBot: legH * 0.55,
            topRadius: torsoR * 1.12,
            botRadius: torsoR * 1.28,
            arcDeg: 255,
            color: "#f8fafc",
            explodeDir: v3(0, 0, -1.2),
            explodeDistance: u(0.34),
          })
        );

        // Twin Forked Pincer Claw Tips
        for (const side of [-1, 1] as const) {
          pieces.push(
            buildAmigurumiLoft({
              id: side < 0 ? "claw_l" : "claw_r",
              name: side < 0 ? "Left Pincer Claw" : "Right Pincer Claw",
              subtitle: "Split coral crustacean pincer",
              rings: [
                { y: torsoTop - u(0.32), rx: u(0.048), rz: u(0.036), ox: side * (torsoR + u(0.075)), oz: u(0.03), color: p.skinHex },
                { y: torsoTop - u(0.39), rx: u(0.056), rz: u(0.032), ox: side * (torsoR + u(0.088)), oz: u(0.055), color: p.skinHex },
                { y: torsoTop - u(0.44), rx: u(0.022), rz: u(0.018), ox: side * (torsoR + u(0.075)), oz: u(0.07), color: p.skinHex },
              ],
              sides: 6,
              explodeDir: v3(side * 1.35, -0.35, 0.45),
              explodeDistance: u(0.38),
              capBottomColor: p.skinHex,
            })
          );
        }

        yarn.add("White Lab Coat", "#f8fafc", uIn(0.65) * uIn(0.45), "Lab Coat");
        yarn.add("Coral Red", p.skinHex, 16, "4 Face Tentacles & Pincers");

        parts.push({
          id: "zoidberg_details",
          name: "4 Face Tentacles, Pincer Claws & White Lab Coat",
          quantity: 1,
          yarnColorName: "Coral Red + White Lab Coat",
          yarnColorHex: p.skinHex,
          stuffed: false,
          rounds: [
            { roundLabel: "Face Tentacles (×4)", instruction: `Coral Red: ${ch} 10, turn; work 2 ${sc} in 2nd ch & each ch across so tentacle curls naturally (18 sts), FO with sewing tail`, stitchCount: 18, colorName: "Coral Red", colorHex: p.skinHex },
            { roundLabel: "Pincer Claws (×2)", instruction: `Make 2 small coral cones (6→10 sts), join 2 sts together at base, work 3 rounds (16 sts) to form split crab claw`, stitchCount: 16, colorName: "Coral Red", colorHex: p.skinHex },
            { roundLabel: "White Lab Coat", instruction: `White: ${ch} 28, turn; work 14 rows of 27 ${sc} (leave 2 armhole chain spaces of ${ch} 6 on Row 11); add lapel fold along front edges`, stitchCount: 27, colorName: "White Lab Coat", colorHex: "#f8fafc" },
          ],
          finishingNote: "Sew the 4 curled tentacles side-by-side along Zoidberg's lower face, slip the lab coat over the teal tunic, and sew the twin claws to the sleeve cuffs.",
        });
        assemblySteps.push(
          "Assemble the teal-scrubs torso, coral head, and sandaled feet.",
          "Sew all 4 curly coral tentacles in a neat row across the lower front face directly beneath the protruding eyes.",
          "Slip the open white lab coat around the torso, fold back the front lapels, and stitch the twin forked pincer claws onto the white sleeves."
        );
      } else if (charId === "farnsworth") {
        // Long White Lab Coat + Twin White Side Hair Tufts
        pieces.push(
          buildBackCape({
            id: "prof_coat",
            name: "Professor's Long Lab Coat",
            subtitle: "Full-length open white coat over pale blue turtleneck",
            yTop: torsoTop - u(0.01),
            yBot: legH * 0.42,
            topRadius: torsoR * 1.12,
            botRadius: torsoR * 1.26,
            arcDeg: 250,
            color: "#f8fafc",
            explodeDir: v3(0, 0, -1.2),
            explodeDistance: u(0.34),
          })
        );
        for (const side of [-1, 1] as const) {
          pieces.push(
            buildAmigurumiLoft({
              id: side < 0 ? "tuft_l" : "tuft_r",
              name: side < 0 ? "Left White Hair Tuft" : "Right White Hair Tuft",
              subtitle: "Fluffy white side hair puff",
              rings: [
                { y: headBot + headH * 0.56, rx: u(0.036), rz: u(0.052), ox: side * (headRX * 0.96), oz: -u(0.02), color: "#f8fafc" },
                { y: headBot + headH * 0.70, rx: u(0.044), rz: u(0.056), ox: side * (headRX * 1.05), oz: -u(0.02), color: "#f8fafc" },
                { y: headBot + headH * 0.80, rx: u(0.022), rz: u(0.032), ox: side * (headRX * 0.92), oz: -u(0.02), color: "#f8fafc" },
              ],
              sides: 8,
              explodeDir: v3(side * 1.2, 0.35, 0),
              explodeDistance: u(0.32),
              capTopColor: "#f8fafc",
            })
          );
        }
        yarn.add("White Lab Coat", "#f8fafc", uIn(0.68) * uIn(0.48), "Lab Coat, Tufts & Spectacles");

        parts.push({
          id: "farnsworth_details",
          name: "Thick Round Spectacles, Hair Tufts & Lab Coat",
          quantity: 1,
          yarnColorName: "Snow White + Slate Frame",
          yarnColorHex: "#f8fafc",
          stuffed: false,
          rounds: [
            { roundLabel: "Thick Spectacles (×2)", instruction: `White: 6 ${sc} in MR, inc ×6 (12), (1 ${sc}, inc) ×6 (18); switch to Slate Gray, ${slst} around rim; join two lenses with ${ch} 2 bridge`, stitchCount: 18, colorName: "Snow White", colorHex: "#f8fafc" },
            { roundLabel: "Hair Tufts (×2)", instruction: `White: ${ch} 8, work 3 ${sc} in each ch (21 sts) to form fluffy curled tufts for left & right sides`, stitchCount: 21, colorName: "Snow White", colorHex: "#f8fafc" },
            { roundLabel: "Long Lab Coat", instruction: `White: ${ch} 26, turn; work 16 rows of 25 ${sc} with armhole openings on Row 13; add collar & front pocket`, stitchCount: 25, colorName: "Snow White", colorHex: "#f8fafc" },
          ],
          finishingNote: "Good news, everyone! Sew the oversized round spectacles slightly tilted forward over the nose bridge.",
        });
        assemblySteps.push(
          "Assemble the powder-blue turtleneck torso, bald peach head, slate trousers, and cozy gray slippers.",
          "Sew the two fluffy white hair tufts symmetrically above the ears, leaving the top dome smoothly bald.",
          "Stitch the iconic thick round spectacles across the front face and slip the long white lab coat over the shoulders."
        );
      } else if (charId === "amy") {
        // Cropped Black Bob Hair Sides + White Tracksuit Stripe
        pieces.push(
          buildBackCape({
            id: "amy_bob",
            name: "Cropped Black Bob Hair",
            subtitle: "Chin-length sleek black hair shell framing face",
            yTop: headBot + headH * 0.78,
            yBot: headBot + headH * 0.14,
            topRadius: headRX * 1.06,
            botRadius: headRX * 1.12,
            arcDeg: 225,
            color: p.hairHex,
            explodeDir: v3(0, 0.3, -1.2),
            explodeDistance: u(0.32),
          })
        );
        pieces.push(
          buildFrontRect({
            id: "amy_bangs",
            name: "Black Swept Bangs",
            subtitle: "Short asymmetric bangs across forehead",
            cx: 0,
            cy: headBot + headH * 0.76,
            cz: headRZ * 0.94,
            w: headRX * 1.5,
            h: u(0.062),
            color: p.hairHex,
            explodeDir: v3(0, 0.4, 1),
            explodeDistance: u(0.28),
          })
        );
        yarn.add("Jet Black", p.hairHex, 15, "Bob Hair & Bangs");

        parts.push({
          id: "amy_hair",
          name: "Black Cropped Bob Hair & Tracksuit Collar",
          quantity: 1,
          yarnColorName: "Jet Black + Bubblegum Pink",
          yarnColorHex: p.hairHex,
          stuffed: false,
          rounds: [
            { roundLabel: "Hair Cap", instruction: `Black: repeat Head crown increases, work 5 even rounds; continue in back-and-forth rows across rear 22 sts for 4 rows to form cropped bob`, stitchCount: 22, colorName: "Jet Black", colorHex: p.hairHex },
            { roundLabel: "Tracksuit Collar", instruction: `Bubblegum Pink: surface-crochet 18 ${sc} around neck seam and fold outward as sporty collar`, stitchCount: 18, colorName: "Bubblegum Pink", colorHex: p.shirtHex },
          ],
          finishingNote: "Embroider small black eyelashes and rosy cheeks for Amy's bright cheerful expression.",
        });
        assemblySteps.push(
          "Assemble the pink tracksuit torso, matching pink legs with white sneakers, and peach head.",
          "Sew the black cropped bob cap cleanly onto the head, tucking the side panels smoothly along the cheeks.",
          "Surface-crochet the sporty pink tracksuit collar around the neck seam."
        );
      } else if (charId === "hermes") {
        // Cascading Brown Crochet Dreadlocks Ring!
        const dreadCount = 8;
        for (let i = 0; i < dreadCount; i++) {
          const ang = Math.PI * 0.42 + (i / (dreadCount - 1)) * Math.PI * 1.16; // wraps around back & sides
          const dx = Math.sin(ang) * headRX * 1.06;
          const dz = Math.cos(ang) * headRZ * 1.06;
          pieces.push(
            buildAmigurumiLoft({
              id: `dread_${i + 1}`,
              name: `Crochet Dreadlock #${i + 1}`,
              subtitle: "Twisted brown yarn dreadlock strand",
              rings: [
                { y: headBot + headH * 0.74, rx: u(0.024), rz: u(0.024), ox: dx, oz: dz, color: p.hairHex },
                { y: headBot + headH * 0.36, rx: u(0.026), rz: u(0.026), ox: dx * 1.12, oz: dz * 1.12, color: p.hairHex },
                { y: headBot - u(0.04), rx: u(0.022), rz: u(0.022), ox: dx * 1.14, oz: dz * 1.14, color: p.hairHex },
              ],
              sides: 6,
              explodeDir: v3(Math.sin(ang) * 1.2, 0.1, Math.cos(ang) * 1.2),
              explodeDistance: u(0.32),
              capBottomColor: p.hairHex,
            })
          );
        }
        yarn.add("Espresso Brown", p.hairHex, 24, "Dreadlocks");

        parts.push({
          id: "hermes_dreads",
          name: "Cascading Dreadlocks & Round Glasses",
          quantity: 1,
          yarnColorName: "Espresso Brown",
          yarnColorHex: p.hairHex,
          stuffed: false,
          rounds: [
            { roundLabel: "Dreadlocks (×10)", instruction: `Espresso Brown: ${ch} 14, turn; ${slst} or ${sc} back along chain (13 sts), twist gently to coil, attach around crown perimeter`, stitchCount: 13, colorName: "Espresso Brown", colorHex: p.hairHex },
            { roundLabel: "Round Glasses (×2)", instruction: `Black: 6 ${sc} in MR with White center, ${slst} around in Black, join with ${ch} 2 nose bridge`, stitchCount: 12, colorName: "Black & White", colorHex: "#1e293b" },
            { roundLabel: "Bureaucrat Collar", instruction: `Olive Green: embroider crisp V-collar & chest pocket with tiny pen detail`, stitchCount: 10, colorName: "Olive Bureaucrat", colorHex: p.shirtHex },
          ],
          finishingNote: "Space the 10–12 dreadlocks evenly around the back and sides of Hermes' head so they hang just past his shoulders.",
        });
        assemblySteps.push(
          "Assemble the olive bureaucrat shirt torso, chocolate-brown slacks, dress shoes, and chestnut head.",
          "Sew the Espresso Brown hair cap to the crown and stitch all 10–12 coiled crochet dreadlocks evenly around the back and sides.",
          "Attach the round spectacles across the nose bridge and embroider his chest pocket and pen."
        );
      } else {
        // Zapp Brannigan: Swooping Golden Pompadour + Gold Belt Buckle!
        pieces.push(
          buildAmigurumiLoft({
            id: "zapp_pompadour",
            name: "Golden Swooping Pompadour",
            subtitle: "Voluminous stuffed blonde wave perched above forehead",
            rings: [
              { y: headBot + headH * 0.78, rx: headRX * 0.95, rz: headRZ * 0.98, oz: u(0.02), color: p.hairHex },
              { y: headBot + headH * 0.96, rx: headRX * 0.92, rz: headRZ * 1.15, oz: u(0.065), color: p.hairHex },
              { y: headBot + headH * 1.14, rx: headRX * 0.68, rz: headRZ * 0.95, oz: u(0.095), color: p.hairHex },
              { y: headBot + headH * 1.24, rx: headRX * 0.28, rz: headRZ * 0.42, oz: u(0.075), color: p.hairHex },
            ],
            sides: 10,
            explodeDir: v3(0, 1.3, 0.55),
            explodeDistance: u(0.36),
            capTopColor: p.hairHex,
          })
        );
        pieces.push(
          buildFrontRect({
            id: "doop_buckle",
            name: "Gold DOOP Belt Buckle",
            subtitle: "Crocheted gold emblem on velour tunic waist",
            cx: 0,
            cy: torsoBot + u(0.085),
            cz: torsoR * 1.01,
            w: u(0.085),
            h: u(0.052),
            color: "#eab308",
            explodeDir: v3(0, 0, 1.1),
            explodeDistance: u(0.28),
          })
        );
        yarn.add("Golden Blonde", p.hairHex, 18, "Swooping Pompadour");

        parts.push({
          id: "zapp_details",
          name: "Golden Pompadour & DOOP Velour Tunic Trim",
          quantity: 1,
          yarnColorName: "Golden Blonde + Metallic Gold",
          yarnColorHex: p.hairHex,
          stuffed: true,
          rounds: [
            { roundLabel: "Pompadour Wave", instruction: `Golden Blonde: 6 ${sc} in MR; increase to 24 sts; work 5 even rounds; stuff firmly into a tall forward-swooping wave and shape before sewing`, stitchCount: 24, colorName: "Golden Blonde", colorHex: p.hairHex },
            { roundLabel: "DOOP Tunic Skirt", instruction: `Crimson Velour: join to FLO at waist round, work 3 rounds of (3 ${sc}, inc) to flare short velour tunic skirt, finish with 1 round Gold ${slst}`, stitchCount: 36, colorName: "Velour Crimson", colorHex: p.shirtHex },
            { roundLabel: "Gold Belt & Buckle", instruction: `Metallic Gold: ${ch} 28, ${sc} across to wrap waist; embroider gold emblem centered on front`, stitchCount: 27, colorName: "Metallic Gold", colorHex: "#eab308" },
          ],
          finishingNote: "The short velour tunic shows bare peach legs above the tall white go-go boots for unmistakable Zapp Brannigan style!",
        });
        assemblySteps.push(
          "Assemble the tall white go-go boots transitioning to peach bare legs, crimson velour torso, and white-gloved arms.",
          "Work the flared velour tunic hem in Front Loops Only at the hip and trim with metallic gold.",
          "Stuff the golden pompadour firmly and sew it swooping heroically high above the forehead."
        );
      }
    }
  }

  // Compute abbreviations table in chosen US / UK terminology
  const abbreviations: Array<{ code: string; meaning: string }> =
    term === "US"
      ? [
          { code: "MR", meaning: "Magic Ring (adjustable loop)" },
          { code: "sc", meaning: "Single crochet (US)" },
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
          { code: "inc", meaning: "Increase (2 dc in same stitch)" },
          { code: "inv dec", meaning: "Invisible decrease (front loops of next 2 sts)" },
          { code: "sl st", meaning: "Slip stitch" },
          { code: "ch", meaning: "Chain" },
          { code: "BLO / FLO", meaning: "Back Loop Only / Front Loop Only" },
          { code: "FO", meaning: "Fasten off" },
        ];

  const yarnList = yarn.toList(yarnSpec);
  const estStuffingOz = Math.max(0.8, Math.round(Math.pow(H_in / 8.5, 2.4) * 2.4 * 10) / 10);
  const estStuffingG = Math.round(estStuffingOz * 28.35);

  const crochetPattern: CrochetPatternDocument = {
    characterId: charId,
    characterName: charSpec.name,
    series: charSpec.series,
    tagline: `${charSpec.role} · ${charSpec.description}`,
    skillLevel: charSpec.skillLevel,
    finishedHeightDisplay: isMm ? `${Math.round(H)} mm (${H_in.toFixed(1)} in)` : `${H_in.toFixed(1)} in (${Math.round(H_in * 25.4)} mm)`,
    yarnWeightLabel: yarnSpec.label,
    hookSizeLabel: `${yarnSpec.hookMm.toFixed(1)} mm (US ${yarnSpec.hookUs})`,
    gaugeLabel: `${Math.round(yarnSpec.stitchesPerIn * 4)} ${sc} × ${Math.round(yarnSpec.rowsPerIn * 4)} rnds = 4" × 4" (10 cm)`,
    safetyEyesLabel,
    stuffingLabel: `~${estStuffingOz} oz (${estStuffingG} g) polyester fiberfill`,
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
      { a: v3(-u(0.24), u(0.55), 0), b: v3(u(0.24), u(0.55), 0), color: "#d97706", group: "construction", dashed: true },
      { a: v3(0, u(0.75), 0), b: v3(0, u(0.75), u(0.28)), color: "#dc2626", group: "true_length" },
    ],
    steps: [
      {
        title: `1. Start Spiral Magic Rings (${term} Terms)`,
        formula: `Hook: ${crochetPattern.hookSizeLabel} · ${yarnSpec.shortLabel}`,
        explanation: `Work all ${parts.length} components in continuous spiral rounds using a stitch marker at the start of every round (no joining slip stitches unless noted).`,
        highlightMode: "profile",
      },
      {
        title: "2. Sculpt Silhouettes with 6-Stitch Increments",
        formula: `Gauge: ${crochetPattern.gaugeLabel}`,
        explanation:
          "Stagger even-numbered increase rounds so spheres stay round instead of hexagonal, and switch yarn colors on the final yarn-over of the preceding stitch.",
        highlightMode: "construction",
      },
      {
        title: "3. Add Facial Features & Stuff Firmly",
        formula: safetyEyesLabel,
        explanation:
          "Anchor eyes, visors, tentacles, or spectacles before closing the head, and pack fiberfill firmly into the neck joint for crisp posture.",
        highlightMode: "true_length",
      },
      {
        title: "4. Explode & Whipstitch Assembly",
        formula: `${pieces.length} sculpted components · ${yarnList.length} yarn colors`,
        explanation:
          "Use the Exploded scrub mode to preview exact attachment angles, then whipstitch limbs, hair, and accessories cleanly using the long yarn tails.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Amigurumi Spiral Rounds",
    title: `${charSpec.name} — Amigurumi Crochet (${H_in.toFixed(1)}" ${yarnSpec.shortLabel})`,
    pieces,
    motionGuide,
    crochetPattern,
  };
}
