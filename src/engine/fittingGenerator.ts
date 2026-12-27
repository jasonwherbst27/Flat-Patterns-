import {
  BendScheduleEntry,
  BuiltFitting,
  DevelopmentMethod,
  FittingParams,
  FoldFace,
  MotionGuideOverlay,
  PatternPiece,
  Vec2,
  Vec3,
} from "../types/fitting";
import {
  add3,
  computeUnfoldAngle,
  dist3,
  dot3,
  faceNormal,
  finalizePiece2D,
  scale3,
  sub3,
  v3,
} from "./geometryMath";
import { SHEET_GAUGES } from "./presets";
import { createSamplePolyhedronMesh, unfoldImportedMesh } from "./meshImporter";
import {
  buildExhaustHood,
  buildOgeeOffset,
  buildPantsWye,
  buildRegisterBoot,
  buildRoofFlashing,
} from "./hvacExtraGenerators";
import {
  buildTabletopBunker,
  buildTabletopCottage,
  buildTabletopStairs,
  buildTabletopTower,
} from "./tabletopGenerators";
import {
  buildBabyHat,
  buildBabyShoe,
  buildQuiltPattern,
} from "./sewingGenerators";
import { buildCrochetCharacter } from "./crochetGenerators";
import { buildCrochetDice, buildPapercraftDice, buildSewingDicePillow } from "./diceGenerators";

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

function classifyFoldKind(angleRad: number, isSmoothCurve: boolean): "mountain" | "valley" | "roll" {
  if (isSmoothCurve) return "roll";
  return angleRad >= 0 ? "mountain" : "valley";
}

function makeChildFace(
  id: number,
  parentFace: FoldFace,
  verts3D: Vec3[],
  hingeA: Vec3,
  hingeB: Vec3,
  isSmoothCurve: boolean,
  tabs?: FoldFace["tabs"]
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
    foldKind: classifyFoldKind(unfoldAngle, isSmoothCurve),
    tabs,
  };
}

/**
 * Automatically packs finalized PatternPieces side-by-side in 2D flat layout space
 * so they never overlap when unfolded to 100% or exported to SVG/DXF.
 */
function packPiecesLayout(rawPieces: PatternPiece[], gap: number): PatternPiece[] {
  const measured = rawPieces.map((p) => finalizePiece2D({ ...p, flatOffset: { x: 0, y: 0 } }));

  if (measured.length === 1) {
    return measured;
  }

  const cols = measured.length <= 2 ? measured.length : Math.min(3, Math.ceil(Math.sqrt(measured.length)));
  const rows: PatternPiece[][] = [];
  for (let i = 0; i < measured.length; i += cols) {
    rows.push(measured.slice(i, i + cols));
  }

  const rowWidths = rows.map(
    (row) => row.reduce((sum, p) => sum + p.bbox2D.width, 0) + gap * (row.length - 1)
  );
  const rowHeights = rows.map((row) => Math.max(...row.map((p) => p.bbox2D.height)));
  const totalHeight = rowHeights.reduce((s, h) => s + h, 0) + gap * (rows.length - 1);

  const packed: PatternPiece[] = [];
  let cursorY = -totalHeight * 0.5;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const rHeight = rowHeights[r];
    let cursorX = -rowWidths[r] * 0.5;
    for (const p of row) {
      const targetCenterX = cursorX + p.bbox2D.width * 0.5;
      const targetCenterY = cursorY + rHeight * 0.5;
      const shiftX = targetCenterX - p.labelPos2D.x;
      const shiftY = targetCenterY - p.labelPos2D.y;
      packed.push(
        finalizePiece2D({
          ...p,
          flatOffset: { x: shiftX, y: shiftY },
        })
      );
      cursorX += p.bbox2D.width + gap;
    }
    cursorY += rHeight + gap;
  }

  return packed;
}

function computeBendSchedule(
  pieces: PatternPiece[],
  params: FittingParams
): { schedule: BendScheduleEntry[]; totalBD: number; thickness: number } {
  const gauge = SHEET_GAUGES.find((g) => g.id === params.gaugeId) ?? SHEET_GAUGES[1];
  const unitFactor = params.unit === "mm" ? 25.4 : 1.0;
  const t = gauge.thicknessIn * unitFactor;
  const R = Math.max(0.005 * unitFactor, params.bendRadius);
  const K = Math.max(0.2, Math.min(0.6, params.kFactor));

  const grouped = new Map<string, BendScheduleEntry>();
  let totalBD = 0;

  for (const piece of pieces) {
    for (const line of piece.lines2D) {
      if (line.kind !== "mountain" && line.kind !== "valley") continue;
      const angleDeg = line.angleDeg ?? 90;
      if (angleDeg < 2) continue;
      // Clamp to realistic brake angle <= 170 deg
      const clampedDeg = Math.min(170, Math.max(2, angleDeg));
      const rad = (clampedDeg * Math.PI) / 180;
      const ba = rad * (R + K * t);
      const ossb = (R + t) * Math.tan(rad * 0.5);
      const bd = Math.max(0, 2 * ossb - ba);
      totalBD += bd;

      const dir = line.kind === "mountain" ? "Up (Mountain)" : "Down (Valley)";
      const roundedAngle = Math.round(clampedDeg);
      const key = `${piece.id}|${roundedAngle}|${dir}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.bendCount += 1;
      } else {
        grouped.set(key, {
          pieceName: piece.name,
          bendCount: 1,
          angleDeg: roundedAngle,
          direction: dir,
          bendAllowance: ba,
          bendDeduction: bd,
        });
      }
    }
  }

  return {
    schedule: Array.from(grouped.values()).sort((a, b) => b.angleDeg - a.angleDeg),
    totalBD,
    thickness: t,
  };
}

function finalizeFitting(
  params: FittingParams,
  method: DevelopmentMethod,
  title: string,
  rawPieces: PatternPiece[],
  motionGuide: MotionGuideOverlay
): BuiltFitting {
  // Stamp active seamLockType onto all piece tabs so Pittsburgh/Standing/Grooved/Glue profiles render consistently
  const stampedPieces = rawPieces.map((piece) => ({
    ...piece,
    faces: piece.faces.map((face) => ({
      ...face,
      tabs: face.tabs?.map((tab) => ({
        ...tab,
        lockType: tab.lockType ?? params.seamLockType,
      })),
    })),
  }));

  const unitScale = params.unit === "mm" ? 25 : 1.0;
  const gap = Math.max(0.8 * unitScale, params.seamAllowance * 2.5);
  const pieces = packPiecesLayout(stampedPieces, gap);

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  let totalArea = 0;

  let min3X = Infinity,
    min3Y = Infinity,
    min3Z = Infinity,
    max3X = -Infinity,
    max3Y = -Infinity,
    max3Z = -Infinity;

  for (const p of pieces) {
    totalArea += p.area;
    if (p.bbox2D.minX < minX) minX = p.bbox2D.minX;
    if (p.bbox2D.maxX > maxX) maxX = p.bbox2D.maxX;
    if (p.bbox2D.minY < minY) minY = p.bbox2D.minY;
    if (p.bbox2D.maxY > maxY) maxY = p.bbox2D.maxY;

    for (const f of p.faces) {
      for (const pt of f.verts3D) {
        if (pt.x < min3X) min3X = pt.x;
        if (pt.x > max3X) max3X = pt.x;
        if (pt.y < min3Y) min3Y = pt.y;
        if (pt.y > max3Y) max3Y = pt.y;
        if (pt.z < min3Z) min3Z = pt.z;
        if (pt.z > max3Z) max3Z = pt.z;
      }
    }
  }

  if (!isFinite(minX)) minX = minY = maxX = maxY = 0;
  if (!isFinite(min3X)) {
    min3X = min3Y = min3Z = 0;
    max3X = max3Y = max3Z = 10;
  }

  const center3D: Vec3 = {
    x: 0.5 * (min3X + max3X),
    y: 0.5 * (min3Y + max3Y),
    z: 0.5 * (min3Z + max3Z),
  };
  const dx = max3X - min3X;
  const dy = max3Y - min3Y;
  const dz = max3Z - min3Z;
  const boundingRadius3D = Math.max(1, 0.5 * Math.sqrt(dx * dx + dy * dy + dz * dz));

  const { schedule, totalBD, thickness } = computeBendSchedule(pieces, params);

  return {
    params,
    method,
    title,
    pieces,
    totalArea,
    totalBBox2D: {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    },
    boundingRadius3D,
    modelCenter3D: center3D,
    motionGuide,
    partCount: pieces.length,
    bendSchedule: schedule,
    totalBendDeduction: totalBD,
    materialThickness: thickness,
  };
}

// ============================================================================
// 1. SQUARE-TO-ROUND (OR ROUND-TO-SQUARE) TRANSITION — TRIANGULATION METHOD
// ============================================================================
function buildSquareToRound(params: FittingParams): BuiltFitting {
  const invert = params.inletShape === "round" && params.outletShape === "square";
  const W = Math.max(0.5, invert ? params.outletWidth : params.inletWidth);
  const D = Math.max(0.5, invert ? params.outletDepth : params.inletDepth);
  const Dia = Math.max(0.5, invert ? params.inletDiameter : params.outletDiameter);
  const R = Dia * 0.5;
  const H = Math.max(0.5, params.height);
  const ox = invert ? -params.offsetX : params.offsetX;
  const oz = invert ? -params.offsetY : params.offsetY;
  const seam = Math.max(0, params.seamAllowance);
  const q = Math.max(3, Math.min(8, Math.round(params.segments / 4)));
  const N = q * 4;

  const mapY = (y: number) => (invert ? H - y : y);
  const pt = (x: number, y: number, z: number): Vec3 => v3(x, mapY(y), z);

  // Rectangle corners at y=0
  const C_FR = pt(+W / 2, 0, +D / 2); // Front-Right
  const C_FL = pt(-W / 2, 0, +D / 2); // Front-Left
  const C_BL = pt(-W / 2, 0, -D / 2); // Back-Left
  const C_BR = pt(+W / 2, 0, -D / 2); // Back-Right
  const M_R = pt(+W / 2, 0, 0);
  const M_L = pt(-W / 2, 0, 0);

  // Circle points at y=H: k=0 is Front (+Z), k=q is Right (+X), k=2q is Back (-Z), k=3q is Left (-X)
  const circ: Vec3[] = [];
  for (let k = 0; k < N; k++) {
    const theta = (k / N) * Math.PI * 2;
    circ.push(pt(ox + R * Math.sin(theta), H, oz + R * Math.cos(theta)));
  }

  const refInside = pt(ox * 0.5, H * 0.5, oz * 0.5);

  const buildHalf = (
    pieceId: string,
    pieceName: string,
    rootLeft: Vec3,
    rootRight: Vec3,
    rootApex: Vec3,
    rightIndices: number[], // indices into circ from rootApex toward right seam
    leftIndices: number[], // indices into circ from rootApex toward left seam
    rightSeamMid: Vec3,
    leftSeamMid: Vec3,
    explodeDir: Vec3
  ): PatternPiece => {
    const faces: FoldFace[] = [];
    let nextId = 0;

    // Root flat triangle
    const rootVerts = ensureOutward([rootLeft, rootRight, rootApex], refInside);
    const rootFace: FoldFace = {
      id: nextId++,
      verts3D: rootVerts,
      parentId: null,
      unfoldAngle: 0,
      foldKind: "mountain",
    };
    faces.push(rootFace);

    // Right corner triangulation fan around rootRight
    let prevFace = rootFace;
    let prevCircPt = rootApex;
    for (let i = 0; i < rightIndices.length; i++) {
      const nextCircPt = circ[rightIndices[i]];
      const tri = ensureOutward([rootRight, nextCircPt, prevCircPt], refInside);
      const f = makeChildFace(nextId++, prevFace, tri, rootRight, prevCircPt, i > 0);
      faces.push(f);
      prevFace = f;
      prevCircPt = nextCircPt;
    }
    // Right half-side triangle to seam midpoint
    const rightEndTri = ensureOutward([rootRight, rightSeamMid, prevCircPt], refInside);
    // Find seam edge index (between rightSeamMid and prevCircPt)
    const rSeamIdx = rightEndTri.findIndex(
      (v, idx) =>
        (dist3(v, rightSeamMid) < 1e-5 &&
          dist3(rightEndTri[(idx + 1) % 3], prevCircPt) < 1e-5) ||
        (dist3(v, prevCircPt) < 1e-5 &&
          dist3(rightEndTri[(idx + 1) % 3], rightSeamMid) < 1e-5)
    );
    const rEndFace = makeChildFace(
      nextId++,
      prevFace,
      rightEndTri,
      rootRight,
      prevCircPt,
      false,
      seam > 0 && rSeamIdx >= 0 ? [{ edgeIndex: rSeamIdx, width: seam, label: "Seam" }] : undefined
    );
    faces.push(rEndFace);

    // Left corner triangulation fan around rootLeft
    prevFace = rootFace;
    prevCircPt = rootApex;
    for (let i = 0; i < leftIndices.length; i++) {
      const nextCircPt = circ[leftIndices[i]];
      const tri = ensureOutward([rootLeft, prevCircPt, nextCircPt], refInside);
      const f = makeChildFace(nextId++, prevFace, tri, rootLeft, prevCircPt, i > 0);
      faces.push(f);
      prevFace = f;
      prevCircPt = nextCircPt;
    }
    // Left half-side triangle to seam midpoint
    const leftEndTri = ensureOutward([leftSeamMid, rootLeft, prevCircPt], refInside);
    const lSeamIdx = leftEndTri.findIndex(
      (v, idx) =>
        (dist3(v, leftSeamMid) < 1e-5 &&
          dist3(leftEndTri[(idx + 1) % 3], prevCircPt) < 1e-5) ||
        (dist3(v, prevCircPt) < 1e-5 &&
          dist3(leftEndTri[(idx + 1) % 3], leftSeamMid) < 1e-5)
    );
    const lEndFace = makeChildFace(
      nextId++,
      prevFace,
      leftEndTri,
      rootLeft,
      prevCircPt,
      false,
      seam > 0 && lSeamIdx >= 0 ? [{ edgeIndex: lSeamIdx, width: seam, label: "Seam" }] : undefined
    );
    faces.push(lEndFace);

    return {
      id: pieceId,
      name: pieceName,
      subtitle: `${W}×${D} to Ø${Dia} ${params.unit}`,
      faces,
      explodeDir,
      explodeDistance: Math.max(W, D, Dia) * 0.45,
      flatOffset: { x: 0, y: 0 },
      lines2D: [],
      outlinePolygons2D: [],
      bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      area: 0,
      labelPos2D: { x: 0, y: 0 },
    };
  };

  // Front half: root [C_FL, C_FR, circ[0]]
  const frontRightIdx = Array.from({ length: q }, (_, i) => i + 1); // 1 .. q
  const frontLeftIdx = Array.from({ length: q }, (_, i) => N - 1 - i); // N-1 .. 3q
  const halfA = buildHalf(
    "half_front",
    "Front Half (Part A)",
    C_FL,
    C_FR,
    circ[0],
    frontRightIdx,
    frontLeftIdx,
    M_R,
    M_L,
    v3(0, 0, 1)
  );

  // Back half: root [C_BR, C_BL, circ[2q]]
  const backRightIdx = Array.from({ length: q }, (_, i) => 2 * q + 1 + i); // 2q+1 .. 3q
  const backLeftIdx = Array.from({ length: q }, (_, i) => 2 * q - 1 - i); // 2q-1 .. q
  const halfB = buildHalf(
    "half_back",
    "Back Half (Part B)",
    C_BR,
    C_BL,
    circ[2 * q],
    backRightIdx,
    backLeftIdx,
    M_L,
    M_R,
    v3(0, 0, -1)
  );

  // Motion Guide Overlay: True-Length Right-Triangle Diagrams!
  const sampleCirc = circ[Math.floor(q * 0.5)];
  const samplePlanFoot = v3(sampleCirc.x, mapY(0), sampleCirc.z);
  const constructionLines: MotionGuideOverlay["constructionLines"] = [
    // Profile outlines
    { a: C_FL, b: C_FR, color: "#1d4ed8", group: "profile" },
    { a: C_FR, b: C_BR, color: "#1d4ed8", group: "profile" },
    { a: C_BR, b: C_BL, color: "#1d4ed8", group: "profile" },
    { a: C_BL, b: C_FL, color: "#1d4ed8", group: "profile" },
    // All corner-to-circle triangulation elements on Front-Right corner
    ...frontRightIdx.map((idx) => ({
      a: C_FR,
      b: circ[idx],
      color: "#d97706",
      group: "construction" as const,
      dashed: true,
    })),
    // Highlighted True-Length Right Triangle: Plan Length (horizontal) + Elevation (vertical) = True Length (hypotenuse)
    { a: C_FR, b: samplePlanFoot, color: "#059669", group: "true_length" },
    { a: samplePlanFoot, b: sampleCirc, color: "#059669", group: "true_length" },
    { a: C_FR, b: sampleCirc, color: "#dc2626", group: "true_length" },
    // Unroll reference chord
    { a: M_R, b: circ[q], color: "#7c3aed", group: "unroll", dashed: true },
    { a: M_L, b: circ[3 * q], color: "#7c3aed", group: "unroll", dashed: true },
  ];

  for (let k = 0; k < N; k++) {
    constructionLines.push({
      a: circ[k],
      b: circ[(k + 1) % N],
      color: "#1d4ed8",
      group: "profile",
    });
  }

  const trueLenSample = dist3(C_FR, sampleCirc).toFixed(2);
  const planLenSample = dist3(C_FR, samplePlanFoot).toFixed(2);

  const motionGuide: MotionGuideOverlay = {
    method: "Triangulation",
    constructionLines,
    steps: [
      {
        title: "1. Divide Circular Profile & Map Corners",
        formula: `N = ${N} equal arc divisions (${(360 / N).toFixed(1)}° each)`,
        explanation:
          "Because the square base and circular outlet are non-parallel surfaces with no single apex, divide the round collar into equal chord stations and connect each quadrant to its nearest base corner.",
        highlightMode: "profile",
      },
      {
        title: "2. Form Corner Triangulation Elements",
        formula: `${q} corner triangles × 4 quadrants + 4 flat faces`,
        explanation:
          "Each curved transition corner is approximated by a fan of planar triangles radiating from the base corner to successive stations along the round collar.",
        highlightMode: "construction",
      },
      {
        title: "3. Solve True Lengths via Right-Triangle Diagram",
        formula: `TL = √(Plan² + H²) = √(${planLenSample}² + ${H.toFixed(1)}²) = ${trueLenSample} ${params.unit}`,
        explanation:
          "Lines seen in top or front orthographic views are foreshortened. Combining horizontal Plan Length (green) with Vertical Height yields the exact True Length (red hypotenuse) for compass layout.",
        highlightMode: "true_length",
      },
      {
        title: "4. Split at Midpoint Seams & Unfold Flat",
        formula: `2 symmetrical halves + ${seam} ${params.unit} seam tabs`,
        explanation:
          "Split the transition along the side midpoints into two balanced shop halves, hinge every triangle flat around its shared edge preserving true lengths, and add seam allowances.",
        highlightMode: "unroll",
      },
    ],
  };

  return finalizeFitting(
    params,
    "Triangulation",
    invert ? "Round-to-Square Transition" : "Square-to-Round Transition",
    [halfA, halfB],
    motionGuide
  );
}

// ============================================================================
// 2. RECTANGULAR-TO-RECTANGULAR TAPER / OFFSET — TRIANGULATION
// ============================================================================
function buildRectTaper(params: FittingParams): BuiltFitting {
  const W1 = Math.max(0.5, params.inletWidth);
  const D1 = Math.max(0.5, params.inletDepth);
  const W2 = Math.max(0.5, params.outletWidth);
  const D2 = Math.max(0.5, params.outletDepth);
  const H = Math.max(0.5, params.height);
  const ox = params.offsetX;
  const oz = params.offsetY;
  const seam = Math.max(0, params.seamAllowance);

  const B0 = v3(-W1 / 2, 0, +D1 / 2); // Front-Left
  const B1 = v3(+W1 / 2, 0, +D1 / 2); // Front-Right
  const B2 = v3(+W1 / 2, 0, -D1 / 2); // Back-Right
  const B3 = v3(-W1 / 2, 0, -D1 / 2); // Back-Left

  const T0 = v3(ox - W2 / 2, H, oz + D2 / 2);
  const T1 = v3(ox + W2 / 2, H, oz + D2 / 2);
  const T2 = v3(ox + W2 / 2, H, oz - D2 / 2);
  const T3 = v3(ox - W2 / 2, H, oz - D2 / 2);

  const refInside = v3(ox * 0.5, H * 0.5, oz * 0.5);

  const faces: FoldFace[] = [];
  // Root: Front face [B0, B1, T1, T0]
  const fFront: FoldFace = {
    id: 0,
    verts3D: ensureOutward([B0, B1, T1, T0], refInside),
    parentId: null,
    unfoldAngle: 0,
    foldKind: "mountain",
  };
  faces.push(fFront);

  // Right face [B1, B2, T2, T1] hinged on B1 -> T1
  const fRight = makeChildFace(1, fFront, ensureOutward([B1, B2, T2, T1], refInside), B1, T1, false);
  faces.push(fRight);

  // Back face [B2, B3, T3, T2] hinged on B2 -> T2
  const fBack = makeChildFace(2, fRight, ensureOutward([B2, B3, T3, T2], refInside), B2, T2, false);
  faces.push(fBack);

  // Left face [B3, B0, T0, T3] hinged on B0 -> T0 (attached to Front left edge!)
  const leftVerts = ensureOutward([B3, B0, T0, T3], refInside);
  const seamEdgeIdx = leftVerts.findIndex(
    (v, idx) =>
      (dist3(v, B3) < 1e-5 && dist3(leftVerts[(idx + 1) % 4], T3) < 1e-5) ||
      (dist3(v, T3) < 1e-5 && dist3(leftVerts[(idx + 1) % 4], B3) < 1e-5)
  );
  const fLeft = makeChildFace(
    3,
    fFront,
    leftVerts,
    B0,
    T0,
    false,
    seam > 0 && seamEdgeIdx >= 0 ? [{ edgeIndex: seamEdgeIdx, width: seam, label: "Lock Seam" }] : undefined
  );
  faces.push(fLeft);

  const piece: PatternPiece = {
    id: "rect_wrapper",
    name: "4-Sided Duct Wrapper",
    subtitle: `${W1}×${D1} to ${W2}×${D2} ${params.unit}`,
    faces,
    explodeDir: v3(0, 1, 0),
    explodeDistance: H * 0.35,
    flatOffset: { x: 0, y: 0 },
    lines2D: [],
    outlinePolygons2D: [],
    bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    area: 0,
    labelPos2D: { x: 0, y: 0 },
  };

  const constructionLines: MotionGuideOverlay["constructionLines"] = [
    { a: B0, b: B1, color: "#1d4ed8", group: "profile" },
    { a: B1, b: B2, color: "#1d4ed8", group: "profile" },
    { a: B2, b: B3, color: "#1d4ed8", group: "profile" },
    { a: B3, b: B0, color: "#1d4ed8", group: "profile" },
    { a: T0, b: T1, color: "#1d4ed8", group: "profile" },
    { a: T1, b: T2, color: "#1d4ed8", group: "profile" },
    { a: T2, b: T3, color: "#1d4ed8", group: "profile" },
    { a: T3, b: T0, color: "#1d4ed8", group: "profile" },
    { a: B0, b: T1, color: "#d97706", group: "construction", dashed: true },
    { a: B1, b: T2, color: "#d97706", group: "construction", dashed: true },
    { a: B1, b: v3(T1.x, 0, T1.z), color: "#059669", group: "true_length" },
    { a: v3(T1.x, 0, T1.z), b: T1, color: "#059669", group: "true_length" },
    { a: B1, b: T1, color: "#dc2626", group: "true_length" },
    { a: B3, b: T3, color: "#7c3aed", group: "unroll", dashed: true },
  ];

  const cornerTL = dist3(B1, T1).toFixed(2);
  const motionGuide: MotionGuideOverlay = {
    method: "Triangulation",
    constructionLines,
    steps: [
      {
        title: "1. Define Inlet & Outlet Rectangles",
        formula: `Inlet ${W1}×${D1} → Outlet ${W2}×${D2} (${params.unit})`,
        explanation:
          "Establish both rectangular duct openings in parallel planes separated by vertical elevation H and centerline offsets.",
        highlightMode: "profile",
      },
      {
        title: "2. Establish Corner & Diagonal Slant Lines",
        formula: `Offset ΔX = ${ox}, ΔY = ${oz}`,
        explanation:
          "Connect corresponding corners to define the 4 trapezoidal cheek and wrapper panels; diagonals verify true squareness during brake folding.",
        highlightMode: "construction",
      },
      {
        title: "3. Compute True Corner Bend Length",
        formula: `Corner Edge TL = ${cornerTL} ${params.unit}`,
        explanation:
          "Project each angled corner edge down to the base plane to find its true bend-line length for the press brake.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unfold 4 Panels Around Corner Bends",
        formula: `3 internal brake bends + ${seam} ${params.unit} lock seam`,
        explanation:
          "Open the closing corner seam and hinge all four panels coplanar into a single continuous sheet-metal blank.",
        highlightMode: "unroll",
      },
    ],
  };

  return finalizeFitting(params, "Triangulation", "Rectangular Transition Taper", [piece], motionGuide);
}

// ============================================================================
// 3. CONCENTRIC & ECCENTRIC ROUND REDUCER — RADIAL-LINE / TRIANGULATION
// ============================================================================
function buildRoundReducer(params: FittingParams): BuiltFitting {
  const D1 = Math.max(0.5, params.inletDiameter);
  const D2 = Math.max(0.5, params.outletDiameter);
  const R1 = D1 * 0.5;
  const R2 = D2 * 0.5;
  const H = Math.max(0.5, params.height);
  const ox = params.offsetX;
  const oz = params.offsetY;
  const seam = Math.max(0, params.seamAllowance);
  const N = Math.max(12, Math.min(36, params.segments));
  const isConcentric = Math.abs(ox) < 1e-4 && Math.abs(oz) < 1e-4;
  const method: DevelopmentMethod = isConcentric ? "Radial-Line Development" : "Triangulation";

  const bot: Vec3[] = [];
  const top: Vec3[] = [];
  for (let i = 0; i <= N; i++) {
    const theta = (i / N) * Math.PI * 2;
    bot.push(v3(R1 * Math.sin(theta), 0, R1 * Math.cos(theta)));
    top.push(v3(ox + R2 * Math.sin(theta), H, oz + R2 * Math.cos(theta)));
  }

  const refInside = v3(ox * 0.5, H * 0.5, oz * 0.5);
  const faces: FoldFace[] = [];
  let nextId = 0;

  // Build strip centered at midIdx = floor(N/2) so it unfolds symmetrically left and right!
  const midIdx = Math.floor(N / 2);

  const makeStripQuads = (idx: number): Vec3[] =>
    ensureOutward([bot[idx], bot[idx + 1], top[idx + 1], top[idx]], refInside);

  const rootVerts = makeStripQuads(midIdx);
  const rootFace: FoldFace = {
    id: nextId++,
    verts3D: rootVerts,
    parentId: null,
    unfoldAngle: 0,
    foldKind: "roll",
  };
  faces.push(rootFace);

  // Branch forward: midIdx+1 .. N-1
  let prev = rootFace;
  for (let i = midIdx + 1; i < N; i++) {
    const verts = makeStripQuads(i);
    const isLast = i === N - 1;
    let tabs: FoldFace["tabs"];
    if (isLast && seam > 0) {
      const seamIdx = verts.findIndex(
        (v, k) =>
          (dist3(v, bot[i + 1]) < 1e-5 && dist3(verts[(k + 1) % 4], top[i + 1]) < 1e-5) ||
          (dist3(v, top[i + 1]) < 1e-5 && dist3(verts[(k + 1) % 4], bot[i + 1]) < 1e-5)
      );
      if (seamIdx >= 0) tabs = [{ edgeIndex: seamIdx, width: seam, label: "Lap Seam" }];
    }
    const f = makeChildFace(nextId++, prev, verts, bot[i], top[i], true, tabs);
    faces.push(f);
    prev = f;
  }

  // Branch backward: midIdx-1 .. 0
  prev = rootFace;
  for (let i = midIdx - 1; i >= 0; i--) {
    const verts = makeStripQuads(i);
    const f = makeChildFace(nextId++, prev, verts, bot[i + 1], top[i + 1], true);
    faces.push(f);
    prev = f;
  }

  const piece: PatternPiece = {
    id: "cone_frustum",
    name: isConcentric ? "Concentric Cone Wrapper" : "Eccentric Reducer Wrapper",
    subtitle: `Ø${D1} to Ø${D2} × H${H} ${params.unit}`,
    faces,
    explodeDir: v3(0, 1, 0),
    explodeDistance: H * 0.3,
    flatOffset: { x: 0, y: 0 },
    lines2D: [],
    outlinePolygons2D: [],
    bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    area: 0,
    labelPos2D: { x: 0, y: 0 },
  };

  // Apex calculation for Radial-Line motion guide
  let apexPoint: Vec3 | undefined;
  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  for (let i = 0; i < N; i++) {
    constructionLines.push({ a: bot[i], b: bot[i + 1], color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: top[i], b: top[i + 1], color: "#1d4ed8", group: "profile" });
  }

  const slantLen = Math.sqrt((R1 - R2) * (R1 - R2) + H * H);
  let sectorFormula = `Stretchout = π × ${D1} = ${(Math.PI * D1).toFixed(2)} ${params.unit}`;

  if (isConcentric && Math.abs(R1 - R2) > 0.05) {
    const yApex = (H * R1) / (R1 - R2);
    // Clamp visual apex height so camera stays well-framed
    const visY = Math.max(-H * 2.5, Math.min(H * 3.2, yApex));
    apexPoint = v3(0, visY, 0);
    for (let i = 0; i < N; i += Math.max(1, Math.floor(N / 6))) {
      constructionLines.push({
        a: bot[i],
        b: apexPoint,
        color: "#d97706",
        group: "construction",
        dashed: true,
      });
    }
    const rOuter = Math.abs((slantLen * R1) / (R1 - R2));
    const rInner = Math.abs((slantLen * R2) / (R1 - R2));
    const sectorDeg = ((360 * R1) / rOuter).toFixed(1);
    sectorFormula = `R_out = ${rOuter.toFixed(2)}, R_in = ${rInner.toFixed(2)}, θ = ${sectorDeg}°`;
    constructionLines.push({ a: bot[0], b: apexPoint, color: "#dc2626", group: "true_length" });
    constructionLines.push({ a: top[0], b: apexPoint, color: "#059669", group: "true_length" });
  } else {
    for (let i = 0; i < N; i += Math.max(1, Math.floor(N / 8))) {
      constructionLines.push({
        a: bot[i],
        b: top[i],
        color: "#d97706",
        group: "construction",
        dashed: true,
      });
    }
    constructionLines.push({ a: bot[0], b: top[0], color: "#dc2626", group: "true_length" });
  }
  constructionLines.push({ a: bot[0], b: top[0], color: "#7c3aed", group: "unroll", dashed: true });

  const motionGuide: MotionGuideOverlay = {
    method,
    apexPoint,
    constructionLines,
    steps: [
      {
        title: "1. Establish Circular End Profiles",
        formula: `Inlet Ø${D1} → Outlet Ø${D2}, Height ${H} ${params.unit}`,
        explanation:
          "Define the base and outlet circumferences in parallel planes, divided into equal chord stations for rolling.",
        highlightMode: "profile",
      },
      {
        title: isConcentric
          ? "2. Extend Slant Generators to Cone Apex"
          : "2. Map Eccentric Element Generators",
        formula: isConcentric
          ? "All radial elements converge at the true cone apex"
          : `Eccentric offset ΔX = ${ox}, ΔY = ${oz}`,
        explanation: isConcentric
          ? "In Radial-Line Development, extending opposite slant edges upward locates the imaginary cone apex—the center point for swinging both pattern arcs."
          : "When the outlet is offset, slant lengths vary around the circumference and are solved via sequential triangulation.",
        highlightMode: "construction",
      },
      {
        title: "3. Measure True Slant Radii & Sweep Angle",
        formula: sectorFormula,
        explanation:
          "The outer and inner pattern radii equal the true slant distances from the apex to each base; the included sweep angle equals 360° × (r / R_slant).",
        highlightMode: "true_length",
      },
      {
        title: "4. Unroll Along Seam Generator",
        formula: `Slant Length = ${slantLen.toFixed(2)} ${params.unit}`,
        explanation:
          "Split along the longitudinal seam, unroll every generator strip flat onto the sheet, and add a lap/groove seam flange.",
        highlightMode: "unroll",
      },
    ],
  };

  return finalizeFitting(
    params,
    method,
    isConcentric ? "Concentric Round Reducer" : "Eccentric Round Reducer",
    [piece],
    motionGuide
  );
}

// ============================================================================
// 4. MULTI-GORE ROUND ELBOW — PARALLEL-LINE DEVELOPMENT
// ============================================================================
function buildRoundElbow(params: FittingParams): BuiltFitting {
  const Dia = Math.max(0.5, params.inletDiameter);
  const R = Dia * 0.5;
  const Rt = Math.max(0.25, params.throatRadius);
  const Rc = Rt + R; // Centerline radius
  const totalAngleDeg = Math.max(15, Math.min(180, params.elbowAngle));
  const totalAngleRad = (totalAngleDeg * Math.PI) / 180;
  const gores = Math.max(2, Math.min(7, Math.round(params.goreCount)));
  const N = Math.max(12, Math.min(32, params.segments));
  const seam = Math.max(0, params.seamAllowance);

  // Standard HVAC elbow miter distribution:
  // End gores = 1 half-angle, middle gores = 2 half-angles => total half-angles = 2 * (gores - 1)
  const halfAngle = totalAngleRad / (2 * (gores - 1));
  const miterAngles: number[] = [0];
  miterAngles.push(halfAngle);
  for (let g = 1; g < gores - 1; g++) {
    miterAngles.push(halfAngle + g * 2 * halfAngle);
  }
  miterAngles.push(totalAngleRad);

  // Point on miter plane at angle alpha, radial angle phi (phi=0 outer heel, phi=PI inner throat)
  const miterPt = (alpha: number, phi: number): Vec3 => {
    const rPlane = Rc + R * Math.cos(phi);
    return v3(Rc - rPlane * Math.cos(alpha), rPlane * Math.sin(alpha), R * Math.sin(phi));
  };

  const pieces: PatternPiece[] = [];
  const constructionLines: MotionGuideOverlay["constructionLines"] = [];

  for (let g = 0; g < gores; g++) {
    const a0 = miterAngles[g];
    const a1 = miterAngles[g + 1];
    const aMid = 0.5 * (a0 + a1);
    const ring0: Vec3[] = [];
    const ring1: Vec3[] = [];
    for (let i = 0; i <= N; i++) {
      // Start seam at inner throat (phi = PI) for standard shop layout
      const phi = Math.PI + (i / N) * Math.PI * 2;
      ring0.push(miterPt(a0, phi));
      ring1.push(miterPt(a1, phi));
    }

    const goreCenter = v3(Rc - Rc * Math.cos(aMid), Rc * Math.sin(aMid), 0);
    const faces: FoldFace[] = [];
    let nextId = 0;
    const midIdx = Math.floor(N / 2);

    const makeGoreQuad = (idx: number): Vec3[] =>
      ensureOutward([ring0[idx], ring0[idx + 1], ring1[idx + 1], ring1[idx]], goreCenter);

    const rootFace: FoldFace = {
      id: nextId++,
      verts3D: makeGoreQuad(midIdx),
      parentId: null,
      unfoldAngle: 0,
      foldKind: "roll",
    };
    faces.push(rootFace);

    let prev = rootFace;
    for (let i = midIdx + 1; i < N; i++) {
      const verts = makeGoreQuad(i);
      let tabs: FoldFace["tabs"];
      if (i === N - 1 && seam > 0) {
        const seamIdx = verts.findIndex(
          (v, k) =>
            (dist3(v, ring0[i + 1]) < 1e-5 && dist3(verts[(k + 1) % 4], ring1[i + 1]) < 1e-5) ||
            (dist3(v, ring1[i + 1]) < 1e-5 && dist3(verts[(k + 1) % 4], ring0[i + 1]) < 1e-5)
        );
        if (seamIdx >= 0) tabs = [{ edgeIndex: seamIdx, width: seam, label: "Seam" }];
      }
      const f = makeChildFace(nextId++, prev, verts, ring0[i], ring1[i], true, tabs);
      faces.push(f);
      prev = f;
    }

    prev = rootFace;
    for (let i = midIdx - 1; i >= 0; i--) {
      const verts = makeGoreQuad(i);
      const f = makeChildFace(nextId++, prev, verts, ring0[i + 1], ring1[i + 1], true);
      faces.push(f);
      prev = f;
    }

    // Explode radially outward along the elbow arc from center
    const explodeOffsetIdx = g - (gores - 1) * 0.5;
    const tangent = v3(Math.sin(aMid), Math.cos(aMid), 0);
    const radialOut = v3(-Math.cos(aMid), Math.sin(aMid), 0);
    const explodeDir = add3(scale3(tangent, explodeOffsetIdx * 0.65), scale3(radialOut, 0.35));

    const isEnd = g === 0 || g === gores - 1;
    pieces.push({
      id: `gore_${g + 1}`,
      name: `Gore ${g + 1} ${isEnd ? "(End)" : "(Middle)"}`,
      subtitle: `${((a1 - a0) * 180 / Math.PI).toFixed(1)}° miter`,
      faces,
      explodeDir,
      explodeDistance: Dia * 0.65,
      flatOffset: { x: 0, y: 0 },
      lines2D: [],
      outlinePolygons2D: [],
      bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      area: 0,
      labelPos2D: { x: 0, y: 0 },
    });

    // Motion guide lines for first gore & miter planes
    if (g === 0) {
      for (let i = 0; i < N; i++) {
        constructionLines.push({ a: ring0[i], b: ring0[i + 1], color: "#1d4ed8", group: "profile" });
        constructionLines.push({ a: ring1[i], b: ring1[i + 1], color: "#dc2626", group: "true_length" });
        if (i % 2 === 0) {
          constructionLines.push({
            a: ring0[i],
            b: ring1[i],
            color: "#d97706",
            group: "construction",
            dashed: true,
          });
        }
      }
      constructionLines.push({ a: ring0[0], b: ring1[0], color: "#7c3aed", group: "unroll", dashed: true });
    }
  }

  const miterDeg = ((halfAngle * 180) / Math.PI).toFixed(1);
  const stretchout = (Math.PI * Dia).toFixed(2);
  const motionGuide: MotionGuideOverlay = {
    method: "Parallel-Line Development",
    constructionLines,
    steps: [
      {
        title: "1. Calculate Miter Plane Angle",
        formula: `β = ${totalAngleDeg}° / (2 × (${gores} − 1)) = ${miterDeg}°`,
        explanation:
          "Divide the total elbow sweep so end gores take 1 half-angle and interior gores take 2 half-angles, guaranteeing identical circular cross-sections at every joint.",
        highlightMode: "profile",
      },
      {
        title: "2. Project Parallel Element Generators",
        formula: `${N} parallel lines spaced ${(Math.PI * Dia / N).toFixed(2)} ${params.unit} apart`,
        explanation:
          "Divide the circular profile into equal stations and project parallel generator lines upward from the base until they intersect the angled miter plane.",
        highlightMode: "construction",
      },
      {
        title: "3. Transfer Element Heights to Stretchout",
        formula: `L(φ) = (Rc + R·cos φ)·tan(${miterDeg}°), Stretchout = ${stretchout} ${params.unit}`,
        explanation:
          "Because every generator line is parallel to the cylinder axis, its orthographic front-view height is already true length—forming the classic sinusoidal miter curve.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unroll Gores & Nest on Sheet",
        formula: `${gores} gores × Ø${Dia} ${params.unit}`,
        explanation:
          "Unroll each gore along the inner throat seam. In shop production, alternating gores rotate 180° to nest together with minimal scrap.",
        highlightMode: "unroll",
      },
    ],
  };

  return finalizeFitting(
    params,
    "Parallel-Line Development",
    `${gores}-Piece ${totalAngleDeg}° Round Elbow`,
    pieces,
    motionGuide
  );
}

// ============================================================================
// 5. CYLINDRICAL PIPE TEE / BRANCH — PARALLEL-LINE DEVELOPMENT
// ============================================================================
function buildPipeTee(params: FittingParams): BuiltFitting {
  const Dm = Math.max(1, params.inletDiameter);
  const Db = Math.max(0.5, Math.min(Dm * 0.96, params.outletDiameter));
  const Rm = Dm * 0.5;
  const Rb = Db * 0.5;
  const angleDeg = Math.max(45, Math.min(90, params.branchAngle));
  const gamma = (angleDeg * Math.PI) / 180;
  const branchLen = Math.max(1, params.branchLength);
  const mainLen = Math.max(Dm * 1.6, Db / Math.sin(gamma) + Dm * 0.9);
  const N = Math.max(16, Math.min(32, params.segments));
  const seam = Math.max(0, params.seamAllowance);

  // Branch cylinder coordinates (axis in XY plane tilted by gamma from +X)
  const branchBot: Vec3[] = [];
  const branchTop: Vec3[] = [];
  const saddleCutout2D: Vec2[] = [];

  const sTop = Rm / Math.sin(gamma) + branchLen;

  for (let i = 0; i <= N; i++) {
    const phi = (i / N) * Math.PI * 2;
    const zVal = Rb * Math.sin(phi);
    const yRelMain = Math.sqrt(Math.max(0, Rm * Rm - zVal * zVal));
    const sBot = (yRelMain - Rb * Math.cos(phi) * Math.cos(gamma)) / Math.sin(gamma);

    const ptAtS = (s: number): Vec3 =>
      v3(
        s * Math.cos(gamma) - Rb * Math.cos(phi) * Math.sin(gamma),
        Rm + s * Math.sin(gamma) + Rb * Math.cos(phi) * Math.cos(gamma),
        zVal
      );

    const bPt = ptAtS(sBot);
    const tPt = ptAtS(sTop);
    branchBot.push(bPt);
    branchTop.push(tPt);

    if (i < N) {
      // Project saddle intersection point onto Main Pipe 2D flat coordinates
      // Main pipe unrolls with X along axis and Y along circumference theta = atan2(z, y - Rm)
      const mainTheta = Math.atan2(bPt.z, bPt.y - Rm);
      saddleCutout2D.push({ x: bPt.x, y: mainTheta * Rm });
    }
  }

  // Piece 1: Branch Pipe (unrolls from saddle curve to flat top)
  const branchCenter = v3(
    (sTop * 0.65) * Math.cos(gamma),
    Rm + (sTop * 0.65) * Math.sin(gamma),
    0
  );
  const bFaces: FoldFace[] = [];
  let bId = 0;
  const bMid = Math.floor(N / 2);
  const makeBQuad = (idx: number): Vec3[] =>
    ensureOutward([branchBot[idx], branchBot[idx + 1], branchTop[idx + 1], branchTop[idx]], branchCenter);

  const bRoot: FoldFace = {
    id: bId++,
    verts3D: makeBQuad(bMid),
    parentId: null,
    unfoldAngle: 0,
    foldKind: "roll",
  };
  bFaces.push(bRoot);

  let prev = bRoot;
  for (let i = bMid + 1; i < N; i++) {
    const verts = makeBQuad(i);
    let tabs: FoldFace["tabs"];
    if (i === N - 1 && seam > 0) {
      const seamIdx = verts.findIndex(
        (v, k) =>
          (dist3(v, branchBot[i + 1]) < 1e-5 && dist3(verts[(k + 1) % 4], branchTop[i + 1]) < 1e-5) ||
          (dist3(v, branchTop[i + 1]) < 1e-5 && dist3(verts[(k + 1) % 4], branchBot[i + 1]) < 1e-5)
      );
      if (seamIdx >= 0) tabs = [{ edgeIndex: seamIdx, width: seam, label: "Seam" }];
    }
    const f = makeChildFace(bId++, prev, verts, branchBot[i], branchTop[i], true, tabs);
    bFaces.push(f);
    prev = f;
  }
  prev = bRoot;
  for (let i = bMid - 1; i >= 0; i--) {
    const verts = makeBQuad(i);
    const f = makeChildFace(bId++, prev, verts, branchBot[i + 1], branchTop[i + 1], true);
    bFaces.push(f);
    prev = f;
  }

  const branchPiece: PatternPiece = {
    id: "branch_pipe",
    name: `Branch Pipe (${angleDeg}° Saddle)`,
    subtitle: `Ø${Db} into Ø${Dm} ${params.unit}`,
    faces: bFaces,
    explodeDir: v3(Math.cos(gamma), Math.sin(gamma), 0),
    explodeDistance: Rm * 1.1,
    flatOffset: { x: 0, y: 0 },
    lines2D: [],
    outlinePolygons2D: [],
    bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    area: 0,
    labelPos2D: { x: 0, y: 0 },
  };

  // Piece 2: Main Pipe Cylinder Wrapper (with saddle cutout loop!)
  const mainLeft: Vec3[] = [];
  const mainRight: Vec3[] = [];
  // Center seam at bottom (theta = PI -> -PI) so top (theta=0) is the root face matching cutout coordinates!
  for (let i = 0; i <= N; i++) {
    const theta = -Math.PI + (i / N) * Math.PI * 2;
    const py = Rm + Rm * Math.cos(theta);
    const pz = Rm * Math.sin(theta);
    mainLeft.push(v3(-mainLen * 0.5, py, pz));
    mainRight.push(v3(+mainLen * 0.5, py, pz));
  }

  const mainCenter = v3(0, Rm, 0);
  const mFaces: FoldFace[] = [];
  let mId = 0;
  const mMid = Math.floor(N / 2); // theta ≈ 0 (top of main pipe, aligned with X & Z!)
  const makeMQuad = (idx: number): Vec3[] =>
    ensureOutward([mainLeft[idx], mainRight[idx], mainRight[idx + 1], mainLeft[idx + 1]], mainCenter);

  const mRoot: FoldFace = {
    id: mId++,
    verts3D: makeMQuad(mMid),
    parentId: null,
    unfoldAngle: 0,
    foldKind: "roll",
  };
  mFaces.push(mRoot);

  prev = mRoot;
  for (let i = mMid + 1; i < N; i++) {
    const verts = makeMQuad(i);
    let tabs: FoldFace["tabs"];
    if (i === N - 1 && seam > 0) {
      const seamIdx = verts.findIndex(
        (v, k) =>
          (dist3(v, mainLeft[i + 1]) < 1e-5 && dist3(verts[(k + 1) % 4], mainRight[i + 1]) < 1e-5) ||
          (dist3(v, mainRight[i + 1]) < 1e-5 && dist3(verts[(k + 1) % 4], mainLeft[i + 1]) < 1e-5)
      );
      if (seamIdx >= 0) tabs = [{ edgeIndex: seamIdx, width: seam, label: "Seam" }];
    }
    const f = makeChildFace(mId++, prev, verts, mainLeft[i], mainRight[i], true, tabs);
    mFaces.push(f);
    prev = f;
  }
  prev = mRoot;
  for (let i = mMid - 1; i >= 0; i--) {
    const verts = makeMQuad(i);
    const f = makeChildFace(mId++, prev, verts, mainLeft[i + 1], mainRight[i + 1], true);
    mFaces.push(f);
    prev = f;
  }

  const mainPiece: PatternPiece = {
    id: "main_pipe",
    name: "Main Trunk Wrapper (with Cutout)",
    subtitle: `Ø${Dm} × L${mainLen.toFixed(1)} ${params.unit}`,
    faces: mFaces,
    explodeDir: v3(0, -1, 0),
    explodeDistance: Rm * 0.45,
    flatOffset: { x: 0, y: 0 },
    cutoutPolygons2D: [saddleCutout2D],
    lines2D: [],
    outlinePolygons2D: [],
    bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    area: 0,
    labelPos2D: { x: 0, y: 0 },
  };

  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  for (let i = 0; i < N; i++) {
    constructionLines.push({ a: branchTop[i], b: branchTop[i + 1], color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: branchBot[i], b: branchBot[i + 1], color: "#dc2626", group: "true_length" });
    if (i % 2 === 0) {
      constructionLines.push({
        a: branchTop[i],
        b: branchBot[i],
        color: "#d97706",
        group: "construction",
        dashed: true,
      });
    }
  }
  constructionLines.push({ a: branchBot[0], b: branchTop[0], color: "#7c3aed", group: "unroll", dashed: true });

  const motionGuide: MotionGuideOverlay = {
    method: "Parallel-Line Development",
    constructionLines,
    steps: [
      {
        title: "1. Position Main & Branch Cylinders",
        formula: `Main Ø${Dm}, Branch Ø${Db} at ${angleDeg}°`,
        explanation:
          "Locate the branch cylinder axis relative to the main trunk pipe to establish the intersection envelope.",
        highlightMode: "profile",
      },
      {
        title: "2. Project Branch Generators to Main Wall",
        formula: `y = √(R_m² − (R_b·sin φ)²)`,
        explanation:
          "Drop parallel generator lines down the branch cylinder until each element strikes the circular outer wall of the main trunk pipe.",
        highlightMode: "construction",
      },
      {
        title: "3. Plot Saddle Curve & Trunk Cutout",
        formula: `Branch Stretchout = ${(Math.PI * Db).toFixed(2)} ${params.unit}`,
        explanation:
          "The 3D intersection forms a fish-mouth saddle curve (red). Unrolling both pipes yields the exact branch cope and main trunk opening cutout.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unroll Branch & Main Wrappers",
        formula: `2 patterns: Branch Cope + Trunk Hole Cutout`,
        explanation:
          "Unroll the branch wrapper flat and map the angular intersection coordinates directly onto the main pipe blank for plasma or tin-snip cutting.",
        highlightMode: "unroll",
      },
    ],
  };

  return finalizeFitting(
    params,
    "Parallel-Line Development",
    `${angleDeg}° Pipe Tee Intersection`,
    [branchPiece, mainPiece],
    motionGuide
  );
}

// ============================================================================
// 6. RECTANGULAR RADIUS DUCT ELBOW — PARALLEL-LINE DEVELOPMENT
// ============================================================================
function buildRectElbow(params: FittingParams): BuiltFitting {
  const W = Math.max(0.5, params.inletWidth);
  const D = Math.max(0.5, params.inletDepth);
  const Rt = Math.max(0.5, params.throatRadius);
  const Rh = Rt + W;
  const angleDeg = Math.max(15, Math.min(180, params.elbowAngle));
  const angleRad = (angleDeg * Math.PI) / 180;
  const N = Math.max(10, Math.min(28, params.segments));
  const seam = Math.max(0, params.seamAllowance);

  // Elbow starts at y=0 (x in [-W/2, +W/2]) curving around center (Rt + W/2, 0, 0)
  const cx = Rt + W * 0.5;
  const arcPt = (rad: number, alpha: number, z: number): Vec3 =>
    v3(cx - rad * Math.cos(alpha), rad * Math.sin(alpha), z);

  // Piece 1 & 2: Front Cheek (z=+D/2) and Back Cheek (z=-D/2)
  const makeCheek = (zPos: number, id: string, name: string, dirZ: number): PatternPiece => {
    const faces: FoldFace[] = [];
    let fid = 0;
    const refInside = v3(cx - (Rt + W * 0.5), 0, 0);
    let prev: FoldFace | null = null;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * angleRad;
      const a1 = ((i + 1) / N) * angleRad;
      const p0 = arcPt(Rt, a0, zPos);
      const p1 = arcPt(Rh, a0, zPos);
      const p2 = arcPt(Rh, a1, zPos);
      const p3 = arcPt(Rt, a1, zPos);
      const verts = ensureOutward([p0, p1, p2, p3], refInside);
      if (prev === null) {
        const root: FoldFace = {
          id: fid++,
          verts3D: verts,
          parentId: null,
          unfoldAngle: 0,
          foldKind: "roll",
        };
        faces.push(root);
        prev = root;
      } else {
        const f = makeChildFace(fid++, prev, verts, p0, p1, true);
        faces.push(f);
        prev = f;
      }
    }
    return {
      id,
      name,
      subtitle: `R_throat ${Rt} / R_heel ${Rh} ${params.unit}`,
      faces,
      explodeDir: v3(0, 0, dirZ),
      explodeDistance: D * 0.7,
      flatOffset: { x: 0, y: 0 },
      lines2D: [],
      outlinePolygons2D: [],
      bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      area: 0,
      labelPos2D: { x: 0, y: 0 },
    };
  };

  // Piece 3 & 4: Heel Wrapper (outer radius Rh) & Throat Wrapper (inner radius Rt)
  const makeWrapper = (
    rad: number,
    id: string,
    name: string,
    isOuter: boolean
  ): PatternPiece => {
    const faces: FoldFace[] = [];
    let fid = 0;
    const midAlpha = angleRad * 0.5;
    const midIdx = Math.floor(N / 2);

    const makeQuad = (i: number): Vec3[] => {
      const a0 = (i / N) * angleRad;
      const a1 = ((i + 1) / N) * angleRad;
      const p0 = arcPt(rad, a0, -D * 0.5);
      const p1 = arcPt(rad, a0, +D * 0.5);
      const p2 = arcPt(rad, a1, +D * 0.5);
      const p3 = arcPt(rad, a1, -D * 0.5);
      const ref = arcPt(isOuter ? Rt : Rh + 2, 0.5 * (a0 + a1), 0);
      return ensureOutward([p0, p1, p2, p3], ref);
    };

    const addEdgeTabs = (verts: Vec3[], i: number): FoldFace["tabs"] | undefined => {
      if (seam <= 0) return undefined;
      const a0 = (i / N) * angleRad;
      const a1 = ((i + 1) / N) * angleRad;
      const f0 = arcPt(rad, a0, +D * 0.5);
      const f1 = arcPt(rad, a1, +D * 0.5);
      const b0 = arcPt(rad, a0, -D * 0.5);
      const b1 = arcPt(rad, a1, -D * 0.5);
      const tabs: NonNullable<FoldFace["tabs"]> = [];
      for (let k = 0; k < 4; k++) {
        const va = verts[k];
        const vb = verts[(k + 1) % 4];
        const isFront =
          (dist3(va, f0) < 1e-5 && dist3(vb, f1) < 1e-5) ||
          (dist3(va, f1) < 1e-5 && dist3(vb, f0) < 1e-5);
        const isBack =
          (dist3(va, b0) < 1e-5 && dist3(vb, b1) < 1e-5) ||
          (dist3(va, b1) < 1e-5 && dist3(vb, b0) < 1e-5);
        if (isFront || isBack) {
          tabs.push({ edgeIndex: k, width: seam });
        }
      }
      return tabs.length > 0 ? tabs : undefined;
    };

    const rootVerts = makeQuad(midIdx);
    const rootFace: FoldFace = {
      id: fid++,
      verts3D: rootVerts,
      parentId: null,
      unfoldAngle: 0,
      foldKind: "roll",
      tabs: addEdgeTabs(rootVerts, midIdx),
    };
    faces.push(rootFace);

    let prev = rootFace;
    for (let i = midIdx + 1; i < N; i++) {
      const a0 = (i / N) * angleRad;
      const verts = makeQuad(i);
      const f = makeChildFace(
        fid++,
        prev,
        verts,
        arcPt(rad, a0, -D * 0.5),
        arcPt(rad, a0, +D * 0.5),
        true,
        addEdgeTabs(verts, i)
      );
      faces.push(f);
      prev = f;
    }
    prev = rootFace;
    for (let i = midIdx - 1; i >= 0; i--) {
      const a1 = ((i + 1) / N) * angleRad;
      const verts = makeQuad(i);
      const f = makeChildFace(
        fid++,
        prev,
        verts,
        arcPt(rad, a1, -D * 0.5),
        arcPt(rad, a1, +D * 0.5),
        true,
        addEdgeTabs(verts, i)
      );
      faces.push(f);
      prev = f;
    }

    const radialDir = v3(-Math.cos(midAlpha), Math.sin(midAlpha), 0);
    return {
      id,
      name,
      subtitle: `Arc ${(rad * angleRad).toFixed(2)} × ${D} ${params.unit}`,
      faces,
      explodeDir: isOuter ? radialDir : scale3(radialDir, -1),
      explodeDistance: W * 0.55,
      flatOffset: { x: 0, y: 0 },
      lines2D: [],
      outlinePolygons2D: [],
      bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      area: 0,
      labelPos2D: { x: 0, y: 0 },
    };
  };

  const frontCheek = makeCheek(+D * 0.5, "cheek_front", "Front Cheek", 1);
  const backCheek = makeCheek(-D * 0.5, "cheek_back", "Back Cheek", -1);
  const heelWrapper = makeWrapper(Rh, "heel_wrapper", "Outer Heel Wrapper", true);
  const throatWrapper = makeWrapper(Rt, "throat_wrapper", "Inner Throat Wrapper", false);

  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  const centerPt = v3(cx, 0, D * 0.5);
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * angleRad;
    const a1 = ((i + 1) / N) * angleRad;
    constructionLines.push({ a: arcPt(Rt, a0, D * 0.5), b: arcPt(Rt, a1, D * 0.5), color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: arcPt(Rh, a0, D * 0.5), b: arcPt(Rh, a1, D * 0.5), color: "#1d4ed8", group: "profile" });
    if (i % 3 === 0) {
      constructionLines.push({ a: centerPt, b: arcPt(Rh, a0, D * 0.5), color: "#d97706", group: "construction", dashed: true });
    }
  }
  constructionLines.push({ a: centerPt, b: arcPt(Rt, angleRad * 0.5, D * 0.5), color: "#059669", group: "true_length" });
  constructionLines.push({ a: centerPt, b: arcPt(Rh, angleRad * 0.5, D * 0.5), color: "#dc2626", group: "true_length" });
  constructionLines.push({ a: arcPt(Rh, 0, -D * 0.5), b: arcPt(Rh, 0, +D * 0.5), color: "#7c3aed", group: "unroll" });

  const heelLen = (Rh * angleRad).toFixed(2);
  const throatLen = (Rt * angleRad).toFixed(2);

  const motionGuide: MotionGuideOverlay = {
    method: "Parallel-Line Development",
    constructionLines,
    apexPoint: centerPt,
    steps: [
      {
        title: "1. Strike Concentric Cheek Arcs",
        formula: `R_throat = ${Rt}, R_heel = ${Rh} ${params.unit}`,
        explanation:
          "Use the shared pivot point to swing both the inner throat and outer heel radii across the sweep angle for the two cheek plates.",
        highlightMode: "profile",
      },
      {
        title: "2. Project Radial Depth Generators",
        formula: `Depth D = ${D} ${params.unit}, Sweep ${angleDeg}°`,
        explanation:
          "Heel and throat wrappers are swept surfaces of constant depth perpendicular to the cheek plane.",
        highlightMode: "construction",
      },
      {
        title: "3. Compute Exact Wrapper Arc Lengths",
        formula: `Heel = ${heelLen}, Throat = ${throatLen} ${params.unit}`,
        explanation:
          "Each wrapper unrolls into a flat rectangle whose length equals radius × angle in radians, plus Pittsburgh lock seam allowances along both edges.",
        highlightMode: "true_length",
      },
      {
        title: "4. Lay Out 4-Piece Pittsburgh Assembly",
        formula: `2 Cheeks + 1 Heel + 1 Throat`,
        explanation:
          "Unfold both wrappers flat beside the two cheek plates for quick nested cutting.",
        highlightMode: "unroll",
      },
    ],
  };

  return finalizeFitting(
    params,
    "Parallel-Line Development",
    `${angleDeg}° Rectangular Radius Elbow`,
    [frontCheek, backCheek, heelWrapper, throatWrapper],
    motionGuide
  );
}

// ============================================================================
// 7. FACETED PAPERCRAFT LOFT / POLYHEDRON — DIHEDRAL HINGE UNFOLDING
// ============================================================================
function buildPapercraftLoft(params: FittingParams): BuiltFitting {
  const sides = Math.max(4, Math.min(12, Math.round(params.papercraftSides || 6)));
  const tabW = Math.max(0, params.seamAllowance);
  const rawRings =
    params.papercraftRings && params.papercraftRings.length >= 2
      ? [...params.papercraftRings].sort((a, b) => a.y - b.y)
      : [
          { y: 0, radiusX: 3.2, radiusZ: 3.2, twistDeg: 0 },
          { y: 3.5, radiusX: 4.8, radiusZ: 4.8, twistDeg: 30 },
          { y: 7.5, radiusX: 3.6, radiusZ: 3.6, twistDeg: 0 },
          { y: 10.5, radiusX: 2.1, radiusZ: 2.1, twistDeg: 30 },
        ];

  // Scale rings vertically to match params.height cleanly
  const maxRawY = Math.max(0.01, rawRings[rawRings.length - 1].y - rawRings[0].y);
  const yScale = params.height / maxRawY;
  const minRawY = rawRings[0].y;

  const ringPts: Vec3[][] = rawRings.map((ring) => {
    const twistRad = ((ring.twistDeg ?? 0) * Math.PI) / 180;
    const ox = ring.offsetX ?? 0;
    const oz = ring.offsetZ ?? 0;
    const y = (ring.y - minRawY) * yScale;
    const rx = Math.max(0.15, ring.radiusX);
    const rz = Math.max(0.15, ring.radiusZ);
    const pts: Vec3[] = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2 + twistRad;
      pts.push(v3(ox + rx * Math.sin(a), y, oz + rz * Math.cos(a)));
    }
    return pts;
  });

  const pieces: PatternPiece[] = [];
  const constructionLines: MotionGuideOverlay["constructionLines"] = [];

  for (let r = 0; r < ringPts.length - 1; r++) {
    const botRing = ringPts[r];
    const topRing = ringPts[r + 1];
    const isTopBand = r === ringPts.length - 2;

    const bandCenter = v3(
      0.5 * ((rawRings[r].offsetX ?? 0) + (rawRings[r + 1].offsetX ?? 0)),
      0.5 * (botRing[0].y + topRing[0].y),
      0.5 * ((rawRings[r].offsetZ ?? 0) + (rawRings[r + 1].offsetZ ?? 0))
    );

    const faces: FoldFace[] = [];
    let fid = 0;

    // For each side s = 0..sides-1, split the band facet into 2 triangles (A and B) so even twisted rings are 100% planar!
    let prevFace: FoldFace | null = null;
    for (let s = 0; s < sides; s++) {
      const sn = (s + 1) % sides;
      const b0 = botRing[s];
      const b1 = botRing[sn];
      const t0 = topRing[s];
      const t1 = topRing[sn];

      // Tri 1: [b0, b1, t1]
      const tri1 = ensureOutward([b0, b1, t1], bandCenter);
      // Tri 2: [b0, t1, t0]
      const tri2 = ensureOutward([b0, t1, t0], bandCenter);

      // Attach glue tab along top edge (t0 -> t1) on non-top bands so bands glue together!
      const findEdge = (poly: Vec3[], pA: Vec3, pB: Vec3) =>
        poly.findIndex(
          (v, idx) =>
            (dist3(v, pA) < 1e-5 && dist3(poly[(idx + 1) % poly.length], pB) < 1e-5) ||
            (dist3(v, pB) < 1e-5 && dist3(poly[(idx + 1) % poly.length], pA) < 1e-5)
        );

      const tri2Tabs: NonNullable<FoldFace["tabs"]> = [];
      if (!isTopBand && tabW > 0) {
        const topEdgeIdx = findEdge(tri2, t0, t1);
        if (topEdgeIdx >= 0) {
          tri2Tabs.push({ edgeIndex: topEdgeIdx, width: tabW, label: `B${r + 1}-${s + 1}` });
        }
      }

      const tri1Tabs: NonNullable<FoldFace["tabs"]> = [];
      if (s === sides - 1 && tabW > 0) {
        const closeEdgeIdx = findEdge(tri1, b1, t1);
        if (closeEdgeIdx >= 0) {
          tri1Tabs.push({ edgeIndex: closeEdgeIdx, width: tabW, label: `C${r + 1}` });
        }
      }

      if (prevFace === null) {
        // Root at tri2, attach tri1 on diagonal b0 -> t1
        const fRoot: FoldFace = {
          id: fid++,
          verts3D: tri2,
          parentId: null,
          unfoldAngle: 0,
          foldKind: "mountain",
          tabs: tri2Tabs.length > 0 ? tri2Tabs : undefined,
        };
        faces.push(fRoot);
        const f1 = makeChildFace(
          fid++,
          fRoot,
          tri1,
          b0,
          t1,
          false,
          tri1Tabs.length > 0 ? tri1Tabs : undefined
        );
        faces.push(f1);
        prevFace = f1;
      } else {
        // Attach tri2 to previous band's tri1 along shared vertical edge b0 -> t0
        const f2 = makeChildFace(
          fid++,
          prevFace,
          tri2,
          b0,
          t0,
          false,
          tri2Tabs.length > 0 ? tri2Tabs : undefined
        );
        faces.push(f2);
        const f1 = makeChildFace(
          fid++,
          f2,
          tri1,
          b0,
          t1,
          false,
          tri1Tabs.length > 0 ? tri1Tabs : undefined
        );
        faces.push(f1);
        prevFace = f1;
      }

      // Motion guide construction lines
      constructionLines.push({ a: b0, b: b1, color: "#1d4ed8", group: "profile" });
      if (isTopBand) {
        constructionLines.push({ a: t0, b: t1, color: "#1d4ed8", group: "profile" });
      }
      constructionLines.push({ a: b0, b: t1, color: "#d97706", group: "construction", dashed: true });
      if (s === 0) {
        constructionLines.push({ a: b0, b: t0, color: "#dc2626", group: "true_length" });
        constructionLines.push({ a: b1, b: t1, color: "#7c3aed", group: "unroll", dashed: true });
      }
    }

    const explodeY = (r - (ringPts.length - 2) * 0.5) * 1.1;
    pieces.push({
      id: `band_${r + 1}`,
      name: `Tier Band ${r + 1}`,
      subtitle: `${sides * 2} triangulated facets`,
      faces,
      explodeDir: v3(0, explodeY, 0),
      explodeDistance: Math.max(1.5, params.height * 0.25),
      flatOffset: { x: 0, y: 0 },
      lines2D: [],
      outlinePolygons2D: [],
      bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      area: 0,
      labelPos2D: { x: 0, y: 0 },
    });
  }

  const totalFacets = (ringPts.length - 1) * sides * 2;
  const motionGuide: MotionGuideOverlay = {
    method: "Dihedral Hinge Unfolding",
    constructionLines,
    steps: [
      {
        title: "1. Slice Form into Cross-Sectional Rings",
        formula: `${ringPts.length} rings × ${sides} radial facets = ${totalFacets} triangles`,
        explanation:
          "Represent any sculptural 3D form or reference photo as stacked polygonal cross-sections, capturing taper, waist, and twist.",
        highlightMode: "profile",
      },
      {
        title: "2. Triangulate Non-Planar Quads",
        formula: `Diagonal valley/mountain creases guarantee planar faces`,
        explanation:
          "Splitting twisted quadrilateral facets along their diagonal ensures every facet lays 100% flat in cardstock without paper warping.",
        highlightMode: "construction",
      },
      {
        title: "3. Measure Dihedral Fold Angles",
        formula: `θ = arccos(n₁ · n₂) around shared edge`,
        explanation:
          "Compute the exact signed angle between neighboring facet normals to classify each crease as a Mountain (dashed) or Valley (dash-dot) fold.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unfold Strip Nets & Generate Glue Tabs",
        formula: `${pieces.length} foldable bands + ${tabW} ${params.unit} chamfered glue tabs`,
        explanation:
          "Open each ring along its closing seam, hinge every triangle flat around its spanning tree, and attach angled glue tabs for crisp assembly.",
        highlightMode: "unroll",
      },
    ],
  };

  return finalizeFitting(
    params,
    "Dihedral Hinge Unfolding",
    params.papercraftTitle || "Faceted Papercraft Model",
    pieces,
    motionGuide
  );
}

// ============================================================================
// 8. IMPORTED .OBJ / .STL 3D MESH — SPANNING-TREE UNFOLDING
// ============================================================================
function buildImportedMesh(params: FittingParams): BuiltFitting {
  const mesh = params.importedMesh ?? createSamplePolyhedronMesh("geodesic_dome");
  const { pieces, motionGuide } = unfoldImportedMesh(
    mesh,
    Math.max(1, params.height),
    Math.max(0, params.seamAllowance),
    params.seamLockType,
    params.unit
  );

  return finalizeFitting(
    params,
    "Spanning-Tree Mesh Unfolding",
    mesh.name,
    pieces,
    motionGuide
  );
}

// ============================================================================
// MASTER ENTRY POINT
// ============================================================================
export function generateFitting(params: FittingParams): BuiltFitting {
  switch (params.fittingType) {
    case "square_to_round":
      return buildSquareToRound(params);
    case "rect_taper":
      return buildRectTaper(params);
    case "round_reducer":
      return buildRoundReducer(params);
    case "round_elbow":
      return buildRoundElbow(params);
    case "pipe_tee":
      return buildPipeTee(params);
    case "rect_elbow":
      return buildRectElbow(params);
    case "pants_wye": {
      const r = buildPantsWye(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "ogee_offset": {
      const r = buildOgeeOffset(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "register_boot": {
      const r = buildRegisterBoot(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "roof_flashing": {
      const r = buildRoofFlashing(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "exhaust_hood": {
      const r = buildExhaustHood(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "tabletop_cottage": {
      const r = buildTabletopCottage(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "tabletop_tower": {
      const r = buildTabletopTower(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "tabletop_bunker": {
      const r = buildTabletopBunker(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "tabletop_stairs": {
      const r = buildTabletopStairs(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "sewing_baby_shoe": {
      const r = buildBabyShoe(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "sewing_baby_hat": {
      const r = buildBabyHat(params);
      return finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
    }
    case "sewing_quilt": {
      const r = buildQuiltPattern(params);
      const built = finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
      return {
        ...built,
        quiltColorSummary: r.quiltColorSummary,
      };
    }
    case "sewing_dice_pillow": {
      const r = buildSewingDicePillow(params);
      return finalizeFitting(
        params,
        "Apparel Sloper & Seam Drafting",
        r.title,
        r.pieces,
        r.motionGuide
      );
    }
    case "crochet_character": {
      const r = buildCrochetCharacter(params);
      const built = finalizeFitting(params, r.method, r.title, r.pieces, r.motionGuide);
      return {
        ...built,
        crochetPattern: r.crochetPattern,
      };
    }
    case "crochet_dice": {
      const r = buildCrochetDice(params);
      const built = finalizeFitting(
        params,
        "Amigurumi Spiral Rounds",
        r.title,
        r.pieces,
        r.motionGuide
      );
      return {
        ...built,
        crochetPattern: r.crochetPattern,
      };
    }
    case "papercraft_dice": {
      const r = buildPapercraftDice(params);
      return finalizeFitting(
        params,
        "Dihedral Hinge Unfolding",
        r.title,
        r.pieces,
        r.motionGuide
      );
    }
    case "papercraft_loft":
      return buildPapercraftLoft(params);
    case "imported_mesh":
      return buildImportedMesh(params);
    default:
      return buildSquareToRound(params);
  }
}
