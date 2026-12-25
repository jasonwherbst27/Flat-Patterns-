import {
  FacadeStyle,
  FittingParams,
  FoldFace,
  MotionGuideOverlay,
  PatternPiece,
  UnitSystem,
  Vec3,
} from "../types/fitting";
import {
  add3,
  dist3,
  ensureOutward,
  findEdgeIndex,
  makeChildFace,
  scale3,
  sub3,
  v3,
} from "./geometryMath";
import { RawFittingBuild } from "./hvacExtraGenerators";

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

/**
 * Bilinearly maps (u, v) in [0, 1]^2 onto a planar quad [p00 (BL), p10 (BR), p11 (TR), p01 (TL)].
 */
function mapQuad(p00: Vec3, p10: Vec3, p11: Vec3, p01: Vec3, u: number, v: number): Vec3 {
  const bot = add3(scale3(p00, 1 - u), scale3(p10, u));
  const top = add3(scale3(p01, 1 - u), scale3(p11, u));
  return add3(scale3(bot, 1 - v), scale3(top, v));
}

function makeOpeningLoop(
  p00: Vec3,
  p10: Vec3,
  p11: Vec3,
  p01: Vec3,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  arched = false
): Vec3[] {
  if (!arched) {
    return [
      mapQuad(p00, p10, p11, p01, u0, v0),
      mapQuad(p00, p10, p11, p01, u1, v0),
      mapQuad(p00, p10, p11, p01, u1, v1),
      mapQuad(p00, p10, p11, p01, u0, v1),
    ];
  }
  const archBaseV = v0 + (v1 - v0) * 0.68;
  const uMid = 0.5 * (u0 + u1);
  const uRad = 0.5 * (u1 - u0);
  const vRad = v1 - archBaseV;
  const pts: Vec3[] = [
    mapQuad(p00, p10, p11, p01, u0, v0),
    mapQuad(p00, p10, p11, p01, u1, v0),
  ];
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    const u = uMid + uRad * Math.cos(a);
    const v = archBaseV + vRad * Math.sin(a);
    pts.push(mapQuad(p00, p10, p11, p01, u, v));
  }
  return pts;
}

/**
 * Generates exact 1-inch (or 25 mm) tactical tabletop gaming floor grid segments on any rectangular face.
 */
function makeTacticalGrid(
  p00: Vec3,
  p10: Vec3,
  p11: Vec3,
  p01: Vec3,
  unit: UnitSystem
): Array<[Vec3, Vec3]> {
  const segs: Array<[Vec3, Vec3]> = [];
  const step = unit === "mm" ? 25 : 1.0;
  const w = dist3(p00, p10);
  const h = dist3(p00, p01);
  const cols = Math.floor(w / step);
  const rows = Math.floor(h / step);
  const padU = Math.max(0, (w - cols * step) * 0.5);
  const padV = Math.max(0, (h - rows * step) * 0.5);

  for (let c = 0; c <= cols; c++) {
    const u = (padU + c * step) / Math.max(1e-4, w);
    if (u > 0.02 && u < 0.98) {
      segs.push([
        mapQuad(p00, p10, p11, p01, u, 0.02),
        mapQuad(p00, p10, p11, p01, u, 0.98),
      ]);
    }
  }
  for (let r = 0; r <= rows; r++) {
    const v = (padV + r * step) / Math.max(1e-4, h);
    if (v > 0.02 && v < 0.98) {
      segs.push([
        mapQuad(p00, p10, p11, p01, 0.02, v),
        mapQuad(p00, p10, p11, p01, 0.98, v),
      ]);
    }
  }
  return segs;
}

/**
 * Generates crisp vector surface engraving lines (half-timber, stone masonry, brick, or sci-fi armor)
 * directly in the wall's 3D coordinate plane so they unfold cleanly with the geometry.
 */
function makeFacadeEtch(
  p00: Vec3,
  p10: Vec3,
  p11: Vec3,
  p01: Vec3,
  style: FacadeStyle,
  unit: UnitSystem
): Array<[Vec3, Vec3]> {
  if (style === "none") return [];
  const segs: Array<[Vec3, Vec3]> = [];
  const w = dist3(p00, p10);
  const h = dist3(p00, p01);
  const scale = unit === "mm" ? 25.4 : 1.0;
  const M = (u: number, v: number) => mapQuad(p00, p10, p11, p01, u, v);

  if (style === "timber") {
    // Sill beam, mid timber rail, top plate, corner posts, bay mullions, and X/diagonal braces
    segs.push([M(0.05, 0.08), M(0.95, 0.08)]);
    segs.push([M(0.05, 0.92), M(0.95, 0.92)]);
    segs.push([M(0.05, 0.48), M(0.95, 0.48)]);
    const bays = Math.max(2, Math.min(5, Math.round(w / (1.5 * scale))));
    for (let i = 0; i <= bays; i++) {
      const u = 0.05 + (i / bays) * 0.9;
      segs.push([M(u, 0.08), M(u, 0.92)]);
    }
    // Corner diagonal knee braces in outer bays
    const uStep = 0.9 / bays;
    segs.push([M(0.05, 0.48), M(0.05 + uStep, 0.92)]);
    segs.push([M(0.95, 0.48), M(0.95 - uStep, 0.92)]);
    segs.push([M(0.05, 0.08), M(0.05 + uStep * 0.85, 0.48)]);
    segs.push([M(0.95, 0.08), M(0.95 - uStep * 0.85, 0.48)]);
    return segs;
  }

  if (style === "stone" || style === "brick") {
    const courseH = (style === "stone" ? 0.42 : 0.24) * scale;
    const blockW = (style === "stone" ? 0.78 : 0.48) * scale;
    const rows = Math.max(3, Math.min(style === "stone" ? 10 : 14, Math.round(h / courseH)));
    const cols = Math.max(2, Math.min(style === "stone" ? 9 : 14, Math.round(w / blockW)));
    for (let r = 1; r < rows; r++) {
      const v = r / rows;
      segs.push([M(0.03, v), M(0.97, v)]);
    }
    for (let r = 0; r < rows; r++) {
      const v0 = r / rows;
      const v1 = (r + 1) / rows;
      const stagger = r % 2 === 0 ? 0 : 0.5;
      for (let c = 1; c < cols; c++) {
        const u = (c + stagger - (stagger > 0 && c === cols - 1 ? 0.5 : 0)) / cols;
        if (u > 0.06 && u < 0.94) {
          segs.push([M(u, v0), M(u, v1)]);
        }
      }
    }
    return segs;
  }

  if (style === "scifi") {
    // Heavy outer armor plate chamfer frame + vertical bulkhead ribs + side vents
    const c = 0.09;
    segs.push(
      [M(c, 0.07), M(1 - c, 0.07)],
      [M(1 - c, 0.07), M(0.95, 0.16)],
      [M(0.95, 0.16), M(0.95, 0.84)],
      [M(0.95, 0.84), M(1 - c, 0.93)],
      [M(1 - c, 0.93), M(c, 0.93)],
      [M(c, 0.93), M(0.05, 0.84)],
      [M(0.05, 0.84), M(0.05, 0.16)],
      [M(0.05, 0.16), M(c, 0.07)]
    );
    // Vertical panel seam ribs
    segs.push([M(0.24, 0.07), M(0.24, 0.93)]);
    segs.push([M(0.76, 0.07), M(0.76, 0.93)]);
    // Horizontal louver vents in left/right bays
    for (const v of [0.26, 0.34, 0.42]) {
      segs.push([M(0.09, v), M(0.2, v)]);
      segs.push([M(0.8, v), M(0.91, v)]);
    }
    return segs;
  }

  return segs;
}

function makeRoofEtch(
  p00: Vec3,
  p10: Vec3,
  p11: Vec3,
  p01: Vec3,
  style: FacadeStyle,
  unit: UnitSystem
): Array<[Vec3, Vec3]> {
  if (style === "none") return [];
  const segs: Array<[Vec3, Vec3]> = [];
  const slopeLen = dist3(p00, p01);
  const w = dist3(p00, p10);
  const scale = unit === "mm" ? 25.4 : 1.0;
  const M = (u: number, v: number) => mapQuad(p00, p10, p11, p01, u, v);

  if (style === "scifi") {
    const ribs = Math.max(3, Math.round(w / (1.0 * scale)));
    for (let i = 1; i < ribs; i++) {
      const u = i / ribs;
      segs.push([M(u, 0.05), M(u, 0.95)]);
    }
    segs.push([M(0.05, 0.5), M(0.95, 0.5)]);
    return segs;
  }

  // Roof slate / wood shingle courses
  const rows = Math.max(3, Math.min(10, Math.round(slopeLen / (0.38 * scale))));
  const cols = Math.max(4, Math.min(14, Math.round(w / (0.55 * scale))));
  for (let r = 1; r < rows; r++) {
    const v = r / rows;
    segs.push([M(0.02, v), M(0.98, v)]);
    const vPrev = (r - 1) / rows;
    const stag = r % 2 === 0 ? 0 : 0.5;
    for (let c = 1; c < cols; c++) {
      const u = (c + stag) / cols;
      if (u > 0.05 && u < 0.95) {
        segs.push([M(u, vPrev), M(u, v)]);
      }
    }
  }
  return segs;
}

// ============================================================================
// 1. MEDIEVAL GABLE-ROOF COTTAGE (28mm / 32mm / 15mm TABLETOP)
// ============================================================================
export function buildTabletopCottage(params: FittingParams): RawFittingBuild {
  const unit = params.unit;
  const W = Math.max(unit === "mm" ? 50 : 2, params.inletWidth);
  const D = Math.max(unit === "mm" ? 40 : 2, params.inletDepth);
  const H = Math.max(unit === "mm" ? 35 : 1.5, params.height);
  const pitch = Math.max(3, Math.min(18, params.roofPitch || 9));
  const ridgeRise = (D * 0.5) * (pitch / 12);
  const overhang = Math.max(0, Math.min(D * 0.25, params.eaveOverhang || (unit === "mm" ? 10 : 0.4)));
  const tabW = Math.max(0, params.seamAllowance);
  const style = params.facadeStyle;

  const xL = -W * 0.5;
  const xR = +W * 0.5;
  const zF = +D * 0.5;
  const zB = -D * 0.5;

  const bFL = v3(xL, 0, zF);
  const bFR = v3(xR, 0, zF);
  const bBR = v3(xR, 0, zB);
  const bBL = v3(xL, 0, zB);

  const tFL = v3(xL, H, zF);
  const tFR = v3(xR, H, zF);
  const tBR = v3(xR, H, zB);
  const tBL = v3(xL, H, zB);

  const peakL = v3(xL, H + ridgeRise, 0);
  const peakR = v3(xR, H + ridgeRise, 0);

  const insideRef = v3(0, H * 0.45, 0);
  const shellFaces: FoldFace[] = [];
  let fid = 0;

  // Root: Playable Interior Floor Slab (with optional 1" / 25mm tactical grid!)
  const floorVerts = ensureOutward([bFL, bFR, bBR, bBL], v3(0, -5, 0));
  const floorEtch = params.tabletopGrid ? makeTacticalGrid(bFL, bFR, bBR, bBL, unit) : [];
  const floorFace: FoldFace = {
    id: fid++,
    verts3D: floorVerts,
    parentId: null,
    unfoldAngle: 0,
    foldKind: "mountain",
    etchSegments3D: floorEtch.length ? floorEtch : undefined,
  };
  shellFaces.push(floorFace);

  // Front Wall (z = +D/2): arched doorway + window cutouts + facade etching
  const frontV = ensureOutward([bFL, bFR, tFR, tFL], insideRef);
  const frontCutouts: Vec3[][] = [];
  if (params.includeOpenings) {
    // Arched front door (left-of-center)
    frontCutouts.push(makeOpeningLoop(bFL, bFR, tFR, tFL, 0.2, 0.02, 0.4, 0.66, true));
    // Timber-framed casement window (right-of-center)
    frontCutouts.push(makeOpeningLoop(bFL, bFR, tFR, tFL, 0.6, 0.34, 0.82, 0.72, false));
  }
  const frontEtch = makeFacadeEtch(bFL, bFR, tFR, tFL, style, unit);
  const frontTabs: NonNullable<FoldFace["tabs"]> = [];
  if (tabW > 0) {
    const eR = findEdgeIndex(frontV, bFR, tFR);
    if (eR >= 0) frontTabs.push({ edgeIndex: eR, width: tabW, label: "Corner Tab" });
    const eL = findEdgeIndex(frontV, bFL, tFL);
    if (eL >= 0) frontTabs.push({ edgeIndex: eL, width: tabW, label: "Corner Tab" });
  }
  shellFaces.push(
    makeChildFace(
      fid++,
      floorFace,
      frontV,
      bFL,
      bFR,
      false,
      frontTabs.length ? frontTabs : undefined,
      frontCutouts.length ? frontCutouts : undefined,
      frontEtch.length ? frontEtch : undefined
    )
  );

  // Back Wall (z = -D/2): twin windows + facade etching
  const backV = ensureOutward([bBR, bBL, tBL, tBR], insideRef);
  const backCutouts: Vec3[][] = [];
  if (params.includeOpenings) {
    backCutouts.push(makeOpeningLoop(bBR, bBL, tBL, tBR, 0.2, 0.36, 0.4, 0.72, false));
    backCutouts.push(makeOpeningLoop(bBR, bBL, tBL, tBR, 0.6, 0.36, 0.8, 0.72, false));
  }
  const backEtch = makeFacadeEtch(bBR, bBL, tBL, tBR, style, unit);
  const backTabs: NonNullable<FoldFace["tabs"]> = [];
  if (tabW > 0) {
    const eL = findEdgeIndex(backV, bBL, tBL);
    if (eL >= 0) backTabs.push({ edgeIndex: eL, width: tabW, label: "Corner Tab" });
    const eR = findEdgeIndex(backV, bBR, tBR);
    if (eR >= 0) backTabs.push({ edgeIndex: eR, width: tabW, label: "Corner Tab" });
  }
  const backWallFace = makeChildFace(
    fid++,
    floorFace,
    backV,
    bBR,
    bBL,
    false,
    backTabs.length ? backTabs : undefined,
    backCutouts.length ? backCutouts : undefined,
    backEtch.length ? backEtch : undefined
  );
  shellFaces.push(backWallFace);

  // Right Gable Wall (x = +W/2): 5-sided convex pentagon [bFR, bBR, tBR, peakR, tFR]
  const rightV = ensureOutward([bFR, bBR, tBR, peakR, tFR], insideRef);
  const rightEtch = makeFacadeEtch(bFR, bBR, tBR, tFR, style, unit);
  if (style === "timber") {
    // Gable peak king-post & collar tie
    rightEtch.push([v3(xR, H, 0), peakR]);
    rightEtch.push([v3(xR, H + ridgeRise * 0.45, zF * 0.55), v3(xR, H + ridgeRise * 0.45, zB * 0.55)]);
  }
  const rightCutouts: Vec3[][] = [];
  if (params.includeOpenings) {
    rightCutouts.push(makeOpeningLoop(bFR, bBR, tBR, tFR, 0.36, 0.36, 0.64, 0.72, false));
  }
  const rightTabs: NonNullable<FoldFace["tabs"]> = [];
  if (tabW > 0 && !params.removableRoof) {
    const e1 = findEdgeIndex(rightV, tFR, peakR);
    if (e1 >= 0) rightTabs.push({ edgeIndex: e1, width: tabW * 0.85 });
    const e2 = findEdgeIndex(rightV, tBR, peakR);
    if (e2 >= 0) rightTabs.push({ edgeIndex: e2, width: tabW * 0.85 });
  }
  shellFaces.push(
    makeChildFace(
      fid++,
      floorFace,
      rightV,
      bFR,
      bBR,
      false,
      rightTabs.length ? rightTabs : undefined,
      rightCutouts.length ? rightCutouts : undefined,
      rightEtch.length ? rightEtch : undefined
    )
  );

  // Left Gable Wall (x = -W/2): 5-sided convex pentagon [bBL, bFL, tFL, peakL, tBL]
  const leftV = ensureOutward([bBL, bFL, tFL, peakL, tBL], insideRef);
  const leftEtch = makeFacadeEtch(bBL, bFL, tFL, tBL, style, unit);
  if (style === "timber") {
    leftEtch.push([v3(xL, H, 0), peakL]);
    leftEtch.push([v3(xL, H + ridgeRise * 0.45, zB * 0.55), v3(xL, H + ridgeRise * 0.45, zF * 0.55)]);
  }
  const leftCutouts: Vec3[][] = [];
  if (params.includeOpenings) {
    leftCutouts.push(makeOpeningLoop(bBL, bFL, tFL, tBL, 0.36, 0.36, 0.64, 0.72, false));
  }
  shellFaces.push(
    makeChildFace(
      fid++,
      floorFace,
      leftV,
      bBL,
      bFL,
      false,
      undefined,
      leftCutouts.length ? leftCutouts : undefined,
      leftEtch.length ? leftEtch : undefined
    )
  );

  // Pitched Gable Roof with Eave Overhang
  const slopeAngle = Math.atan2(ridgeRise, D * 0.5);
  const eaveDrop = overhang * Math.sin(slopeAngle);
  const eaveOut = overhang * Math.cos(slopeAngle);
  const rXL = xL - overhang * 0.7;
  const rXR = xR + overhang * 0.7;

  const rPeakL = v3(rXL, H + ridgeRise, 0);
  const rPeakR = v3(rXR, H + ridgeRise, 0);
  const rEaveFL = v3(rXL, H - eaveDrop, zF + eaveOut);
  const rEaveFR = v3(rXR, H - eaveDrop, zF + eaveOut);
  const rEaveBL = v3(rXL, H - eaveDrop, zB - eaveOut);
  const rEaveBR = v3(rXR, H - eaveDrop, zB - eaveOut);

  const roofRef = v3(0, H * 0.5, 0);
  const frontRoofV = ensureOutward([rEaveFL, rEaveFR, rPeakR, rPeakL], roofRef);
  const backRoofV = ensureOutward([rEaveBR, rEaveBL, rPeakL, rPeakR], roofRef);
  const frontRoofEtch = makeRoofEtch(rEaveFL, rEaveFR, rPeakR, rPeakL, style, unit);
  const backRoofEtch = makeRoofEtch(rEaveBR, rEaveBL, rPeakL, rPeakR, style, unit);

  const pieces: PatternPiece[] = [];
  if (params.removableRoof) {
    pieces.push(
      emptyPiece(
        "cottage_shell",
        "Cottage Walls & Playable Floor",
        `${W}×${D}×${H} ${unit}${params.tabletopGrid ? " · 1\" Grid" : ""}`,
        shellFaces,
        v3(0, -0.35, 0),
        H * 0.45
      )
    );
    const roofFaces: FoldFace[] = [];
    const rf0: FoldFace = {
      id: 0,
      verts3D: frontRoofV,
      parentId: null,
      unfoldAngle: 0,
      foldKind: "mountain",
      etchSegments3D: frontRoofEtch.length ? frontRoofEtch : undefined,
    };
    const rf1 = makeChildFace(
      1,
      rf0,
      backRoofV,
      rPeakL,
      rPeakR,
      false,
      undefined,
      undefined,
      backRoofEtch.length ? backRoofEtch : undefined
    );
    roofFaces.push(rf0, rf1);
    pieces.push(
      emptyPiece(
        "cottage_roof",
        "Lift-Off Gable Roof",
        `${pitch}:12 Pitch · Playable Interior Access`,
        roofFaces,
        v3(0, 1, 0),
        H * 1.15
      )
    );
  } else {
    // Hinge back roof directly onto top of Back Wall (zero overhang edge alignment)
    const noOverBackRoof = ensureOutward([tBR, tBL, peakL, peakR], roofRef);
    const noOverFrontRoof = ensureOutward([tFL, tFR, peakR, peakL], roofRef);
    const rfBack = makeChildFace(
      fid++,
      backWallFace,
      noOverBackRoof,
      tBL,
      tBR,
      false,
      undefined,
      undefined,
      makeRoofEtch(tBR, tBL, peakL, peakR, style, unit)
    );
    const rfFront = makeChildFace(
      fid++,
      rfBack,
      noOverFrontRoof,
      peakL,
      peakR,
      false,
      undefined,
      undefined,
      makeRoofEtch(tFL, tFR, peakR, peakL, style, unit)
    );
    shellFaces.push(rfBack, rfFront);
    pieces.push(
      emptyPiece(
        "cottage_onepiece",
        "One-Piece Gable Cottage Net",
        `${W}×${D}×${H} ${unit} · ${pitch}:12 Pitch`,
        shellFaces,
        v3(0, 0.2, 0),
        H * 0.5
      )
    );
  }

  // Piece 3: Fold-Up Stone Chimney Stack
  const chW = Math.max(unit === "mm" ? 16 : 0.65, Math.min(W, D) * 0.16);
  const chX = xR - chW * 1.3;
  const chZ = zB * 0.42;
  const chY0 = H + ridgeRise * 0.35;
  const chY1 = H + ridgeRise + chW * 1.05;
  const cb = [
    v3(chX - chW * 0.5, chY0, chZ + chW * 0.5),
    v3(chX + chW * 0.5, chY0, chZ + chW * 0.5),
    v3(chX + chW * 0.5, chY0, chZ - chW * 0.5),
    v3(chX - chW * 0.5, chY0, chZ - chW * 0.5),
  ];
  const ct = [
    v3(chX - chW * 0.5, chY1, chZ + chW * 0.5),
    v3(chX + chW * 0.5, chY1, chZ + chW * 0.5),
    v3(chX + chW * 0.5, chY1, chZ - chW * 0.5),
    v3(chX - chW * 0.5, chY1, chZ - chW * 0.5),
  ];
  const chRef = v3(chX, 0.5 * (chY0 + chY1), chZ);
  const chFaces: FoldFace[] = [];
  let prevCh: FoldFace | null = null;
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    const q = ensureOutward([cb[i], cb[n], ct[n], ct[i]], chRef);
    let tabs: FoldFace["tabs"];
    if (i === 3 && tabW > 0) {
      const ei = findEdgeIndex(q, cb[0], ct[0]);
      if (ei >= 0) tabs = [{ edgeIndex: ei, width: tabW * 0.75 }];
    }
    const etch = style !== "none" ? makeFacadeEtch(cb[i], cb[n], ct[n], ct[i], "stone", unit) : [];
    const cf: FoldFace = prevCh
      ? makeChildFace(i, prevCh, q, cb[i], ct[i], false, tabs, undefined, etch.length ? etch : undefined)
      : {
          id: i,
          verts3D: q,
          parentId: null,
          unfoldAngle: 0,
          foldKind: "mountain",
          etchSegments3D: etch.length ? etch : undefined,
        };
    chFaces.push(cf);
    prevCh = cf;
  }
  pieces.push(
    emptyPiece(
      "cottage_chimney",
      "Stone Chimney Stack",
      `${chW.toFixed(2)}×${chW.toFixed(2)} ${unit} Wrap`,
      chFaces,
      v3(0.4, 1.25, -0.35),
      H * 1.1
    )
  );

  const constructionLines: MotionGuideOverlay["constructionLines"] = [
    { a: bFL, b: bFR, color: "#1d4ed8", group: "profile" },
    { a: bFR, b: bBR, color: "#1d4ed8", group: "profile" },
    { a: bBR, b: bBL, color: "#1d4ed8", group: "profile" },
    { a: bBL, b: bFL, color: "#1d4ed8", group: "profile" },
    { a: peakL, b: peakR, color: "#dc2626", group: "true_length" },
    { a: tFL, b: peakL, color: "#d97706", group: "construction", dashed: true },
    { a: tFR, b: peakR, color: "#d97706", group: "construction", dashed: true },
    { a: bFL, b: tFL, color: "#7c3aed", group: "unroll", dashed: true },
  ];

  const motionGuide: MotionGuideOverlay = {
    method: "Architectural Facade Unfolding",
    constructionLines,
    steps: [
      {
        title: "1. Lay Out Playable Floor Footprint",
        formula: `${W} × ${D} ${unit} (${Math.floor(W / (unit === "mm" ? 25 : 1))}×${Math.floor(D / (unit === "mm" ? 25 : 1))} grid squares)`,
        explanation:
          "Anchor all four cottage walls directly to the interior floor slab so the base doubles as a rigid, gridded tactical battlemat.",
        highlightMode: "profile",
      },
      {
        title: "2. Project Gable Peaks & Roof Slope",
        formula: `Pitch ${pitch}:12 → Ridge Rise = ${ridgeRise.toFixed(2)} ${unit}`,
        explanation:
          "Compute true roof rafter length and eave overhang directly from the pitch ratio so both roof slopes fold crisp at the ridge.",
        highlightMode: "construction",
      },
      {
        title: "3. Map Door/Window Cutouts & Facade Engraving",
        formula: `Style: ${style.toUpperCase()} · Cutout & Etch CAD Layers`,
        explanation:
          "Generate window/door cutout paths on the CUTOUT layer and timber/stone detailing on the ETCH layer for laser cutters or cardstock printing.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unfold Shell + Lift-Off Roof",
        formula: params.removableRoof ? "3 Pieces (Playable Interior)" : "2 Pieces (One-Piece Shell + Chimney)",
        explanation:
          "Fold all four walls up 90° around the floor, glue the corner tabs, and seat the lift-off pitched roof on top.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Architectural Facade Unfolding",
    title: `Medieval Gable Cottage (${W}×${D} ${unit})`,
    pieces,
    motionGuide,
  };
}

// ============================================================================
// 2. CASTLE WATCHTOWER & CONICAL SPIRE (TABLETOP GAMING)
// ============================================================================
export function buildTabletopTower(params: FittingParams): RawFittingBuild {
  const unit = params.unit;
  const Dia = Math.max(unit === "mm" ? 50 : 2, params.inletDiameter);
  const R = Dia * 0.5;
  const H = Math.max(unit === "mm" ? 60 : 2.5, params.height);
  const sides = Math.max(6, Math.min(12, Math.round(params.papercraftSides || 8)));
  const pitch = Math.max(6, Math.min(20, params.roofPitch || 12));
  const overhang = Math.max(0.1, params.eaveOverhang || (unit === "mm" ? 8 : 0.35));
  const tabW = Math.max(0, params.seamAllowance);
  const style = params.facadeStyle;

  const botPts: Vec3[] = [];
  const topPts: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    botPts.push(v3(R * Math.cos(a), 0, R * Math.sin(a)));
    topPts.push(v3(R * Math.cos(a), H, R * Math.sin(a)));
  }

  const centerRef = v3(0, H * 0.5, 0);

  // Piece 1: Faceted Stone Tower Wall Drum
  const drumFaces: FoldFace[] = [];
  let prevDrum: FoldFace | null = null;
  for (let i = 0; i < sides; i++) {
    const n = (i + 1) % sides;
    const p00 = botPts[i];
    const p10 = botPts[n];
    const p11 = topPts[n];
    const p01 = topPts[i];
    const q = ensureOutward([p00, p10, p11, p01], centerRef);
    const tabs: NonNullable<FoldFace["tabs"]> = [];
    if (i === sides - 1 && tabW > 0) {
      const ei = findEdgeIndex(q, p10, p11);
      if (ei >= 0) tabs.push({ edgeIndex: ei, width: tabW, label: "Tower Seam" });
    }
    const cutouts: Vec3[][] = [];
    if (params.includeOpenings) {
      if (i === 0) {
        // Arched keep entrance at base of facet 0
        cutouts.push(makeOpeningLoop(p00, p10, p11, p01, 0.22, 0.02, 0.78, 0.34, true));
      } else if (i % 2 === 1) {
        // Tall defensive arrow-slit embrasure on upper floor
        cutouts.push(makeOpeningLoop(p00, p10, p11, p01, 0.41, 0.56, 0.59, 0.84, false));
      }
    }
    const etch = makeFacadeEtch(p00, p10, p11, p01, style, unit);
    const df: FoldFace = prevDrum
      ? makeChildFace(
          i,
          prevDrum,
          q,
          p00,
          p01,
          sides >= 10,
          tabs.length ? tabs : undefined,
          cutouts.length ? cutouts : undefined,
          etch.length ? etch : undefined
        )
      : {
          id: i,
          verts3D: q,
          parentId: null,
          unfoldAngle: 0,
          foldKind: sides >= 10 ? "roll" : "mountain",
          cutoutLoops3D: cutouts.length ? cutouts : undefined,
          etchSegments3D: etch.length ? etch : undefined,
        };
    drumFaces.push(df);
    prevDrum = df;
  }

  const drumPiece = emptyPiece(
    "tower_drum",
    `Tower Wall Drum (${sides}-Sided)`,
    `Ø${Dia} × H${H} ${unit}`,
    drumFaces,
    v3(0, -0.35, 0),
    H * 0.35
  );

  // Piece 2: Playable Gridded Battlement Deck + Fold-Up Crenellated Merlons!
  const deckR = R + overhang * 0.45;
  const merlonH = Math.max(unit === "mm" ? 16 : 0.65, H * 0.14);
  const deckPts: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    deckPts.push(v3(deckR * Math.cos(a), H, deckR * Math.sin(a)));
  }
  const deckVerts = ensureOutward([...deckPts], v3(0, H - 5, 0));

  // Etch 1" / 25mm tactical grid clipped to deck octagon!
  const deckEtch: Array<[Vec3, Vec3]> = [];
  if (params.tabletopGrid) {
    const step = unit === "mm" ? 25 : 1.0;
    const nLines = Math.floor(deckR / step);
    for (let k = -nLines; k <= nLines; k++) {
      const c = k * step;
      const span = Math.sqrt(Math.max(0, (deckR * 0.88) ** 2 - c * c));
      if (span > step * 0.25) {
        deckEtch.push([v3(c, H, -span), v3(c, H, span)]);
        deckEtch.push([v3(-span, H, c), v3(span, H, c)]);
      }
    }
  }

  const battleFaces: FoldFace[] = [];
  let bfid = 0;
  const deckFace: FoldFace = {
    id: bfid++,
    verts3D: deckVerts,
    parentId: null,
    unfoldAngle: 0,
    foldKind: "mountain",
    etchSegments3D: deckEtch.length ? deckEtch : undefined,
  };
  battleFaces.push(deckFace);

  // Attach a fold-up crenellated merlon parapet wall to every edge of the battlement deck!
  for (let i = 0; i < sides; i++) {
    const n = (i + 1) % sides;
    const pA = deckPts[i];
    const pB = deckPts[n];
    // Inset slightly on ends to create crisp crenellation gaps between merlons!
    const mA = add3(scale3(pA, 0.88), scale3(pB, 0.12));
    const mB = add3(scale3(pA, 0.12), scale3(pB, 0.88));
    const mATop = v3(mA.x, H + merlonH, mA.z);
    const mBTop = v3(mB.x, H + merlonH, mB.z);
    const parapetQ = ensureOutward([mA, mB, mBTop, mATop], v3(0, H + merlonH * 0.5, 0));
    battleFaces.push(makeChildFace(bfid++, deckFace, parapetQ, mA, mB, false));
  }

  const battlementPiece = emptyPiece(
    "tower_battlements",
    "Crenellated Battlement Deck",
    `${sides} Fold-Up Merlons${params.tabletopGrid ? " · Gridded Top" : ""}`,
    battleFaces,
    v3(0, 0.75, 0),
    H * 0.35
  );

  // Piece 3: Conical / Faceted Spire Roof (Removable for rooftop combat!)
  const spireR = deckR + overhang * 0.85;
  const spireH = spireR * (pitch / 12) * 1.45;
  const spireBaseY = H + (params.removableRoof ? merlonH * 0.92 : 0);
  const spireApex = v3(0, spireBaseY + spireH, 0);
  const spirePts: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    spirePts.push(v3(spireR * Math.cos(a), spireBaseY, spireR * Math.sin(a)));
  }

  const spireFaces: FoldFace[] = [];
  let prevSpire: FoldFace | null = null;
  const spireRef = v3(0, spireBaseY + spireH * 0.25, 0);
  for (let i = 0; i < sides; i++) {
    const n = (i + 1) % sides;
    const pA = spirePts[i];
    const pB = spirePts[n];
    const tri = ensureOutward([pA, pB, spireApex], spireRef);
    let tabs: FoldFace["tabs"];
    if (i === sides - 1 && tabW > 0) {
      const ei = findEdgeIndex(tri, pB, spireApex);
      if (ei >= 0) tabs = [{ edgeIndex: ei, width: tabW * 0.85, label: "Spire Seam" }];
    }
    // Horizontal shingle bands across roof triangle
    const etch: Array<[Vec3, Vec3]> = [];
    if (style !== "none") {
      for (const r of [0.22, 0.44, 0.66, 0.84]) {
        const sA = add3(scale3(pA, 1 - r), scale3(spireApex, r));
        const sB = add3(scale3(pB, 1 - r), scale3(spireApex, r));
        etch.push([sA, sB]);
      }
    }
    const sf: FoldFace = prevSpire
      ? makeChildFace(i, prevSpire, tri, pA, spireApex, sides >= 10, tabs, undefined, etch.length ? etch : undefined)
      : {
          id: i,
          verts3D: tri,
          parentId: null,
          unfoldAngle: 0,
          foldKind: sides >= 10 ? "roll" : "mountain",
          etchSegments3D: etch.length ? etch : undefined,
        };
    spireFaces.push(sf);
    prevSpire = sf;
  }

  const spirePiece = emptyPiece(
    "tower_spire",
    params.removableRoof ? "Lift-Off Conical Spire" : "Conical Turret Spire",
    `${sides} Radial Roof Facets · H=${spireH.toFixed(1)} ${unit}`,
    spireFaces,
    v3(0, 1.3, 0),
    H * 0.72
  );

  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  for (let i = 0; i < sides; i++) {
    const n = (i + 1) % sides;
    constructionLines.push({ a: botPts[i], b: botPts[n], color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: topPts[i], b: topPts[n], color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: spirePts[i], b: spireApex, color: "#d97706", group: "construction", dashed: true });
  }
  constructionLines.push(
    { a: botPts[0], b: topPts[0], color: "#dc2626", group: "true_length" },
    { a: spirePts[0], b: spireApex, color: "#7c3aed", group: "unroll", dashed: true }
  );

  const motionGuide: MotionGuideOverlay = {
    method: "Architectural Facade Unfolding",
    apexPoint: spireApex,
    constructionLines,
    steps: [
      {
        title: "1. Divide Tower Drum into Faceted Masonry Walls",
        formula: `${sides}-sided prism · Ø${Dia} × H${H} ${unit}`,
        explanation:
          "Unroll the polygonal stone drum along one vertical closing seam, etching ashlar courses and punching doorway + arrow-slit cutouts.",
        highlightMode: "profile",
      },
      {
        title: "2. Hinge Fold-Up Battlement Merlons Around Deck",
        formula: `${sides} parapet merlons around gridded combat deck`,
        explanation:
          "Keep every crenellated merlon hinged directly to the octagonal parapet floor so archers and miniatures stand securely on the ramparts.",
        highlightMode: "construction",
      },
      {
        title: "3. Develop Radial Spire Roof Fan",
        formula: `Slant Length = ${Math.hypot(spireR, spireH).toFixed(2)} ${unit}`,
        explanation:
          "Swing all triangular spire panels around the roof apex into a single radial fan with horizontal slate shingle etch courses.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unfold 3 Modular Tabletop Assemblies",
        formula: `Drum + Crenellated Deck + Lift-Off Spire`,
        explanation:
          "Leave the spire unglued so players can remove the turret roof mid-game to fight atop the gridded battlements.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Architectural Facade Unfolding",
    title: `Castle Watchtower & Spire (Ø${Dia} · ${sides}-Sided)`,
    pieces: [drumPiece, battlementPiece, spirePiece],
    motionGuide,
  };
}

// ============================================================================
// 3. SCI-FI ARMORED BUNKER / HAB POD (TABLETOP GAMING)
// ============================================================================
export function buildTabletopBunker(params: FittingParams): RawFittingBuild {
  const unit = params.unit;
  const W = Math.max(unit === "mm" ? 60 : 2.5, params.inletWidth);
  const D = Math.max(unit === "mm" ? 60 : 2.5, params.inletDepth);
  const H = Math.max(unit === "mm" ? 35 : 1.5, params.height);
  const batter = Math.max(
    unit === "mm" ? 6 : 0.25,
    Math.min(Math.min(W, D) * 0.28, Math.abs(params.offsetX || (unit === "mm" ? 16 : 0.65)))
  );
  const tabW = Math.max(0, params.seamAllowance);
  const style = params.facadeStyle;

  const bPts = [
    v3(-W * 0.5, 0, +D * 0.5), // FL
    v3(+W * 0.5, 0, +D * 0.5), // FR
    v3(+W * 0.5, 0, -D * 0.5), // BR
    v3(-W * 0.5, 0, -D * 0.5), // BL
  ];
  const tW = W - batter * 2;
  const tD = D - batter * 2;
  const tPts = [
    v3(-tW * 0.5, H, +tD * 0.5), // FL
    v3(+tW * 0.5, H, +tD * 0.5), // FR
    v3(+tW * 0.5, H, -tD * 0.5), // BR
    v3(-tW * 0.5, H, -tD * 0.5), // BL
  ];

  const insideRef = v3(0, H * 0.45, 0);

  // Piece 1: Armored Battered Hull + Playable Gridded Floor
  const hullFaces: FoldFace[] = [];
  let fid = 0;
  const floorV = ensureOutward([bPts[0], bPts[1], bPts[2], bPts[3]], v3(0, -5, 0));
  const floorEtch = params.tabletopGrid ? makeTacticalGrid(bPts[0], bPts[1], bPts[2], bPts[3], unit) : [];
  const floorFace: FoldFace = {
    id: fid++,
    verts3D: floorV,
    parentId: null,
    unfoldAngle: 0,
    foldKind: "mountain",
    etchSegments3D: floorEtch.length ? floorEtch : undefined,
  };
  hullFaces.push(floorFace);

  let backWallFace: FoldFace | null = null;

  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    const p00 = bPts[i];
    const p10 = bPts[n];
    const p11 = tPts[n];
    const p01 = tPts[i];
    const wV = ensureOutward([p00, p10, p11, p01], insideRef);
    const tabs: NonNullable<FoldFace["tabs"]> = [];
    if (tabW > 0 && i % 2 === 0) {
      const eL = findEdgeIndex(wV, p00, p01);
      if (eL >= 0) tabs.push({ edgeIndex: eL, width: tabW, label: "Armor Tab" });
      const eR = findEdgeIndex(wV, p10, p11);
      if (eR >= 0) tabs.push({ edgeIndex: eR, width: tabW, label: "Armor Tab" });
    }
    const cutouts: Vec3[][] = [];
    if (params.includeOpenings) {
      if (i === 0) {
        // Chamfered sci-fi bulkhead blast door on Front Wall
        cutouts.push([
          mapQuad(p00, p10, p11, p01, 0.34, 0.02),
          mapQuad(p00, p10, p11, p01, 0.66, 0.02),
          mapQuad(p00, p10, p11, p01, 0.66, 0.64),
          mapQuad(p00, p10, p11, p01, 0.58, 0.78),
          mapQuad(p00, p10, p11, p01, 0.42, 0.78),
          mapQuad(p00, p10, p11, p01, 0.34, 0.64),
        ]);
      } else {
        // Wide armored firing slit viewport on Side & Rear Walls
        cutouts.push(makeOpeningLoop(p00, p10, p11, p01, 0.28, 0.54, 0.72, 0.74, false));
      }
    }
    const etch = makeFacadeEtch(p00, p10, p11, p01, style, unit);
    const wf = makeChildFace(
      fid++,
      floorFace,
      wV,
      p00,
      p10,
      false,
      tabs.length ? tabs : undefined,
      cutouts.length ? cutouts : undefined,
      etch.length ? etch : undefined
    );
    hullFaces.push(wf);
    if (i === 2) backWallFace = wf;
  }

  // Armored Roof Deck with Octagonal Access Hatch + Tactical Grid
  const roofV = ensureOutward([tPts[0], tPts[1], tPts[2], tPts[3]], v3(0, H - 5, 0));
  const roofEtch: Array<[Vec3, Vec3]> = [];
  if (params.tabletopGrid) {
    roofEtch.push(...makeTacticalGrid(tPts[0], tPts[1], tPts[2], tPts[3], unit));
  }
  const roofCutouts: Vec3[][] = [];
  if (params.includeOpenings) {
    // Octagonal roof access hatch cutout
    const hr = Math.min(tW, tD) * 0.22;
    const hatch: Vec3[] = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      hatch.push(v3(hr * Math.cos(a), H, hr * Math.sin(a)));
    }
    roofCutouts.push(hatch);
  }

  const pieces: PatternPiece[] = [];
  if (params.removableRoof) {
    pieces.push(
      emptyPiece(
        "bunker_hull",
        "Sloped Armor Hull & Floor",
        `${W}×${D} Base · ${batter.toFixed(2)} Batter`,
        hullFaces,
        v3(0, -0.35, 0),
        H * 0.5
      )
    );
    // Roof deck with 4 fold-down interior locator lips
    const lipH = Math.min(H * 0.2, unit === "mm" ? 10 : 0.4);
    const roofFaces: FoldFace[] = [];
    const rRoot: FoldFace = {
      id: 0,
      verts3D: roofV,
      parentId: null,
      unfoldAngle: 0,
      foldKind: "mountain",
      cutoutLoops3D: roofCutouts.length ? roofCutouts : undefined,
      etchSegments3D: roofEtch.length ? roofEtch : undefined,
    };
    roofFaces.push(rRoot);
    for (let i = 0; i < 4; i++) {
      const n = (i + 1) % 4;
      const pA = add3(scale3(tPts[i], 0.84), scale3(tPts[n], 0.16));
      const pB = add3(scale3(tPts[i], 0.16), scale3(tPts[n], 0.84));
      const pAL = v3(pA.x, H - lipH, pA.z);
      const pBL = v3(pB.x, H - lipH, pB.z);
      const lipQ = ensureOutward([pA, pB, pBL, pAL], v3(0, H - lipH * 0.5, 0));
      roofFaces.push(makeChildFace(i + 1, rRoot, lipQ, pA, pB, false));
    }
    pieces.push(
      emptyPiece(
        "bunker_roof",
        "Lift-Off Armored Roof Deck",
        `${tW.toFixed(1)}×${tD.toFixed(1)} ${unit} · Hatch & Locator Lips`,
        roofFaces,
        v3(0, 1.15, 0),
        H * 1.1
      )
    );
  } else {
    hullFaces.push(
      makeChildFace(
        fid++,
        backWallFace!,
        roofV,
        tPts[2],
        tPts[3],
        false,
        undefined,
        roofCutouts.length ? roofCutouts : undefined,
        roofEtch.length ? roofEtch : undefined
      )
    );
    pieces.push(
      emptyPiece(
        "bunker_onepiece",
        "One-Piece Armored Bunker Net",
        `${W}×${D}×${H} ${unit}`,
        hullFaces,
        v3(0, 0.2, 0),
        H * 0.45
      )
    );
  }

  // Piece 3 & 4: Twin Side Armored Buttress Fins (Left & Right)
  const buildButtress = (side: -1 | 1): PatternPiece => {
    const finW = Math.max(unit === "mm" ? 12 : 0.48, D * 0.14);
    const finOut = batter * 0.95;
    const xBase = side * (W * 0.5);
    const xTop = side * (tW * 0.5);
    const xTip = xBase + side * finOut;
    const z0 = -finW * 0.5;
    const z1 = +finW * 0.5;

    const pB0 = v3(xBase, 0, z0);
    const pB1 = v3(xBase, 0, z1);
    const pOut0 = v3(xTip, 0, z0);
    const pOut1 = v3(xTip, 0, z1);
    const pTop0 = v3(xTop, H * 0.88, z0);
    const pTop1 = v3(xTop, H * 0.88, z1);
    const finCenter = v3(0.5 * (xBase + xTip), H * 0.28, 0);

    // Outer sloped spine quad hinged to both triangular cheek faces!
    const spineQ = ensureOutward([pOut0, pOut1, pTop1, pTop0], finCenter);
    const cheek0 = ensureOutward([pB0, pOut0, pTop0], finCenter);
    const cheek1 = ensureOutward([pB1, pOut1, pTop1], finCenter);
    const c0Tabs: FoldFace["tabs"] =
      tabW > 0 ? [{ edgeIndex: findEdgeIndex(cheek0, pB0, pTop0), width: tabW * 0.7 }] : undefined;
    const c1Tabs: FoldFace["tabs"] =
      tabW > 0 ? [{ edgeIndex: findEdgeIndex(cheek1, pB1, pTop1), width: tabW * 0.7 }] : undefined;

    const fRoot: FoldFace = { id: 0, verts3D: spineQ, parentId: null, unfoldAngle: 0, foldKind: "mountain" };
    const f1 = makeChildFace(1, fRoot, cheek0, pOut0, pTop0, false, c0Tabs?.filter((t) => t.edgeIndex >= 0));
    const f2 = makeChildFace(2, fRoot, cheek1, pOut1, pTop1, false, c1Tabs?.filter((t) => t.edgeIndex >= 0));

    return emptyPiece(
      side < 0 ? "bunker_fin_left" : "bunker_fin_right",
      side < 0 ? "Left Armor Buttress" : "Right Armor Buttress",
      `Sloped Structural Rib`,
      [fRoot, f1, f2],
      v3(side, 0.15, 0),
      W * 0.35
    );
  };

  pieces.push(buildButtress(-1), buildButtress(1));

  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    constructionLines.push({ a: bPts[i], b: bPts[n], color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: tPts[i], b: tPts[n], color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: bPts[i], b: tPts[i], color: "#dc2626", group: "true_length" });
    constructionLines.push({ a: bPts[i], b: tPts[n], color: "#d97706", group: "construction", dashed: true });
  }
  constructionLines.push({ a: bPts[0], b: tPts[0], color: "#7c3aed", group: "unroll", dashed: true });

  const motionGuide: MotionGuideOverlay = {
    method: "Architectural Facade Unfolding",
    constructionLines,
    steps: [
      {
        title: "1. Establish Sloped Armor Batter Profile",
        formula: `Base ${W}×${D} → Roof ${tW.toFixed(1)}×${tD.toFixed(1)} ${unit}`,
        explanation:
          "Taper all four armored walls inward to create the unmistakable sloped silhouette of a sci-fi pillbox or hab module.",
        highlightMode: "profile",
      },
      {
        title: "2. Cut Bulkhead Door, Firing Slits & Roof Hatch",
        formula: `Vector CUTOUT loops + Sci-Fi Armor ETCH panels`,
        explanation:
          "Place chamfered blast doors, firing embrasures, and the octagonal roof hatch on the CUTOUT layer for clean laser or craft-knife cutting.",
        highlightMode: "construction",
      },
      {
        title: "3. Solve True Trapezoid Wall Heights",
        formula: `Slant Wall = ${Math.hypot(H, batter).toFixed(2)} ${unit}`,
        explanation:
          "Because each armor plate tilts inward, its flat pattern height equals √(H² + Batter²) rather than vertical height alone.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unfold Hull, Lift-Off Roof & Buttress Fins",
        formula: `${pieces.length} Modular Cardstock/Chipboard Parts`,
        explanation:
          "Fold all four sloped walls up around the gridded floor, attach side buttress fins, and seat the removable gridded roof on top.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Architectural Facade Unfolding",
    title: `Sci-Fi Armored Bunker (${W}×${D} ${unit})`,
    pieces,
    motionGuide,
  };
}

// ============================================================================
// 4. MODULAR DUNGEON STAIRS & RUINED BRIDGE — ACCORDION SINGLE-NET UNFOLD
// ============================================================================
export function buildTabletopStairs(params: FittingParams): RawFittingBuild {
  const unit = params.unit;
  const W = Math.max(unit === "mm" ? 40 : 1.5, params.inletWidth);
  const D = Math.max(unit === "mm" ? 60 : 2.5, params.inletDepth);
  const H = Math.max(unit === "mm" ? 30 : 1.2, params.height);
  const steps = Math.max(3, Math.min(8, Math.round(params.stepCount || 5)));
  const tabW = Math.max(0, params.seamAllowance);
  const style = params.facadeStyle;

  const stepRun = D / steps;
  const stepRise = H / steps;
  const xL = -W * 0.5;
  const xR = +W * 0.5;
  const z0 = +D * 0.5; // Front bottom of stairs
  const zBack = -D * 0.5; // Rear tall face of stairs

  const insideRef = v3(0, H * 0.3, -D * 0.15);
  const faces: FoldFace[] = [];
  let fid = 0;

  // Root: Flat Bottom Base Plate
  const baseFL = v3(xL, 0, z0);
  const baseFR = v3(xR, 0, z0);
  const baseBR = v3(xR, 0, zBack);
  const baseBL = v3(xL, 0, zBack);
  const baseV = ensureOutward([baseFL, baseFR, baseBR, baseBL], v3(0, 5, 0));
  const baseFace: FoldFace = {
    id: fid++,
    verts3D: baseV,
    parentId: null,
    unfoldAngle: 0,
    foldKind: "mountain",
  };
  faces.push(baseFace);

  // Accordion Riser/Tread Stair Strip hinged off the front edge (baseFL -> baseFR)
  let prevStrip: FoldFace = baseFace;
  let curZ = z0;
  let curY = 0;

  for (let s = 0; s < steps; s++) {
    const nextY = (s + 1) * stepRise;
    const nextZ = z0 - (s + 1) * stepRun;

    // Riser face: vertical from (curY, curZ) up to (nextY, curZ)
    const rBL = v3(xL, curY, curZ);
    const rBR = v3(xR, curY, curZ);
    const rTR = v3(xR, nextY, curZ);
    const rTL = v3(xL, nextY, curZ);
    const riserV = ensureOutward([rBL, rBR, rTR, rTL], v3(0, (curY + nextY) * 0.5, curZ - 1));
    const riserEtch = style !== "none" ? makeFacadeEtch(rBL, rBR, rTR, rTL, style, unit) : [];
    const riserFace = makeChildFace(
      fid++,
      prevStrip,
      riserV,
      rBL,
      rBR,
      false,
      undefined,
      undefined,
      riserEtch.length ? riserEtch : undefined
    );
    faces.push(riserFace);

    // Tread face: horizontal from (nextY, curZ) back to (nextY, nextZ)
    const tFL = rTL;
    const tFR = rTR;
    const tBR = v3(xR, nextY, nextZ);
    const tBL = v3(xL, nextY, nextZ);
    const treadV = ensureOutward([tFL, tFR, tBR, tBL], v3(0, nextY - 2, (curZ + nextZ) * 0.5));
    const treadEtch = params.tabletopGrid ? makeTacticalGrid(tFL, tFR, tBR, tBL, unit) : [];
    const treadTabs: NonNullable<FoldFace["tabs"]> = [];
    if (tabW > 0 && s === steps - 1) {
      const eBack = findEdgeIndex(treadV, tBL, tBR);
      if (eBack >= 0) treadTabs.push({ edgeIndex: eBack, width: tabW * 0.85, label: "Back Tab" });
    }
    const treadFace = makeChildFace(
      fid++,
      riserFace,
      treadV,
      tFL,
      tFR,
      false,
      treadTabs.length ? treadTabs : undefined,
      undefined,
      treadEtch.length ? treadEtch : undefined
    );
    faces.push(treadFace);

    prevStrip = treadFace;
    curY = nextY;
    curZ = nextZ;
  }

  // Tall Rear Support Wall hinged off baseBR -> baseBL
  const topBL = v3(xL, H, zBack);
  const topBR = v3(xR, H, zBack);
  const backV = ensureOutward([baseBR, baseBL, topBL, topBR], insideRef);
  const backEtch = makeFacadeEtch(baseBR, baseBL, topBL, topBR, style, unit);
  const backCutouts: Vec3[][] = [];
  if (params.includeOpenings) {
    // Vaulted dungeon archway cutout under the stair landing
    backCutouts.push(makeOpeningLoop(baseBR, baseBL, topBL, topBR, 0.24, 0.02, 0.76, 0.72, true));
  }
  const backTabs: NonNullable<FoldFace["tabs"]> = [];
  if (tabW > 0) {
    const eL = findEdgeIndex(backV, baseBL, topBL);
    if (eL >= 0) backTabs.push({ edgeIndex: eL, width: tabW * 0.8 });
    const eR = findEdgeIndex(backV, baseBR, topBR);
    if (eR >= 0) backTabs.push({ edgeIndex: eR, width: tabW * 0.8 });
  }
  faces.push(
    makeChildFace(
      fid++,
      baseFace,
      backV,
      baseBR,
      baseBL,
      false,
      backTabs.length ? backTabs : undefined,
      backCutouts.length ? backCutouts : undefined,
      backEtch.length ? backEtch : undefined
    )
  );

  // Left & Right Triangular Stringer Flanks hinged off the sides of the Base Plate
  // (Sloped stringer silhouette runs cleanly from base front corner up to top back corner!)
  const leftTri = ensureOutward([baseBL, baseFL, topBL], insideRef);
  const rightTri = ensureOutward([baseFR, baseBR, topBR], insideRef);
  const leftCutouts: Vec3[][] = [];
  const rightCutouts: Vec3[][] = [];
  if (params.includeOpenings) {
    // Vaulted side alcove cutout under the stair stringer
    const alcL = [
      v3(xL, 0.04 * H, zBack + D * 0.1),
      v3(xL, 0.04 * H, zBack + D * 0.42),
      v3(xL, H * 0.46, zBack + D * 0.42),
      v3(xL, H * 0.56, zBack + D * 0.26),
      v3(xL, H * 0.46, zBack + D * 0.1),
    ];
    leftCutouts.push(alcL);
    rightCutouts.push(alcL.map((p) => v3(xR, p.y, p.z)));
  }

  // Stone course etch lines clipped inside the triangular side stringer
  const makeSideStringerEtch = (xSide: number): Array<[Vec3, Vec3]> => {
    if (style === "none") return [];
    const segs: Array<[Vec3, Vec3]> = [];
    for (let s = 1; s < steps; s++) {
      const y = s * stepRise;
      const zSlope = zBack + D * (1 - s / steps);
      segs.push([v3(xSide, y, zBack + D * 0.03), v3(xSide, y, zSlope - D * 0.03)]);
    }
    return segs;
  };

  faces.push(
    makeChildFace(
      fid++,
      baseFace,
      leftTri,
      baseBL,
      baseFL,
      false,
      undefined,
      leftCutouts.length ? leftCutouts : undefined,
      makeSideStringerEtch(xL)
    ),
    makeChildFace(
      fid++,
      baseFace,
      rightTri,
      baseFR,
      baseBR,
      false,
      undefined,
      rightCutouts.length ? rightCutouts : undefined,
      makeSideStringerEtch(xR)
    )
  );

  const stairsPiece = emptyPiece(
    "dungeon_stairs",
    `Single-Net Dungeon Stairs (${steps} Steps)`,
    `${W}W × ${D}L × ${H}H ${unit}`,
    faces,
    v3(0, 0.25, 0),
    H * 0.5
  );

  const constructionLines: MotionGuideOverlay["constructionLines"] = [
    { a: baseFL, b: baseFR, color: "#1d4ed8", group: "profile" },
    { a: baseBL, b: baseBR, color: "#1d4ed8", group: "profile" },
    { a: baseFL, b: topBL, color: "#dc2626", group: "true_length" },
    { a: baseFR, b: topBR, color: "#dc2626", group: "true_length" },
    { a: baseBL, b: topBL, color: "#d97706", group: "construction", dashed: true },
    { a: baseFR, b: baseBR, color: "#7c3aed", group: "unroll", dashed: true },
  ];

  const motionGuide: MotionGuideOverlay = {
    method: "Architectural Facade Unfolding",
    constructionLines,
    steps: [
      {
        title: "1. Calculate Step Rise & Run Ratios",
        formula: `${steps} steps × (${stepRise.toFixed(2)} rise / ${stepRun.toFixed(2)} run ${unit})`,
        explanation:
          "Divide the total vertical elevation and horizontal run into equal miniature-friendly treads and risers.",
        highlightMode: "profile",
      },
      {
        title: "2. Alternate Mountain & Valley Accordion Folds",
        formula: `90° Mountain (nosing) / 90° Valley (inside riser)`,
        explanation:
          "Unroll all treads and risers into one continuous accordion strip—every alternating crease folds 90° up or down.",
        highlightMode: "construction",
      },
      {
        title: "3. Hinge Triangular Stringer Walls & Arch Cutout",
        formula: `Hypotenuse = ${Math.hypot(D, H).toFixed(2)} ${unit}`,
        explanation:
          "Keep both masonry side flanks and the vaulted rear archway hinged right onto the base plate for a single-piece cardstock cutout.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unfold Flat & Etch Grid Treads",
        formula: `Single Sheet Net · Zero Loose Parts`,
        explanation:
          "Cut the outer boundary and vaulted arches, score the alternating mountain/valley stair creases, and fold up in under 60 seconds.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Architectural Facade Unfolding",
    title: `Modular Dungeon Stairs (${steps} Steps · ${W}×${D} ${unit})`,
    pieces: [stairsPiece],
    motionGuide,
  };
}
