import {
  DevelopmentMethod,
  FittingParams,
  FoldFace,
  MotionGuideOverlay,
  PatternPiece,
  Vec3,
} from "../types/fitting";
import {
  add3,
  dist3,
  ensureOutward,
  findEdgeIndex,
  makeChildFace,
  scale3,
  v3,
} from "./geometryMath";

export interface RawFittingBuild {
  method: DevelopmentMethod;
  title: string;
  pieces: PatternPiece[];
  motionGuide: MotionGuideOverlay;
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

// ============================================================================
// 1. PANTS / Y-BRANCH (BREECHING) — TRIANGULATION + PARALLEL-LINE
// ============================================================================
export function buildPantsWye(params: FittingParams): RawFittingBuild {
  const D1 = Math.max(2, params.inletDiameter);
  const R1 = D1 * 0.5;
  const D2 = Math.max(1.5, Math.min(D1 * 0.95, params.outletDiameter));
  const R2 = D2 * 0.5;
  const H = Math.max(3, params.height);
  const spreadDeg = Math.max(30, Math.min(110, params.branchAngle));
  const halfRad = ((spreadDeg * 0.5) * Math.PI) / 180;
  const N = Math.max(12, Math.min(28, Math.round(params.segments / 2) * 2));
  const seam = Math.max(0, params.seamAllowance);
  const collarH = Math.max(params.unit === "mm" ? 30 : 1.5, Math.min(H * 0.25, params.collarLength || 2));

  const legLen = Math.max(2, H - collarH);
  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  const pieces: PatternPiece[] = [];

  // Piece 1: Main Round Trunk Collar (y = 0 to collarH)
  const cBot: Vec3[] = [];
  const cTop: Vec3[] = [];
  for (let i = 0; i <= N; i++) {
    const phi = -Math.PI + (i / N) * Math.PI * 2;
    cBot.push(v3(R1 * Math.cos(phi), 0, R1 * Math.sin(phi)));
    cTop.push(v3(R1 * Math.cos(phi), collarH, R1 * Math.sin(phi)));
  }
  const cFaces: FoldFace[] = [];
  let cid = 0;
  const cMid = Math.floor(N / 2);
  const cCenter = v3(0, collarH * 0.5, 0);
  const makeCQuad = (idx: number) =>
    ensureOutward([cBot[idx], cBot[idx + 1], cTop[idx + 1], cTop[idx]], cCenter);
  const cRoot: FoldFace = {
    id: cid++,
    verts3D: makeCQuad(cMid),
    parentId: null,
    unfoldAngle: 0,
    foldKind: "roll",
  };
  cFaces.push(cRoot);
  let prev = cRoot;
  for (let i = cMid + 1; i < N; i++) {
    const q = makeCQuad(i);
    let tabs: FoldFace["tabs"];
    if (i === N - 1 && seam > 0) {
      const idx = findEdgeIndex(q, cBot[i + 1], cTop[i + 1]);
      if (idx >= 0) tabs = [{ edgeIndex: idx, width: seam, label: "Seam" }];
    }
    const f = makeChildFace(cid++, prev, q, cBot[i], cTop[i], true, tabs);
    cFaces.push(f);
    prev = f;
  }
  prev = cRoot;
  for (let i = cMid - 1; i >= 0; i--) {
    const q = makeCQuad(i);
    const f = makeChildFace(cid++, prev, q, cBot[i + 1], cTop[i + 1], true);
    cFaces.push(f);
    prev = f;
  }
  pieces.push(
    emptyPiece(
      "pants_trunk",
      "Main Trunk Collar",
      `Ø${D1} × ${collarH.toFixed(1)} ${params.unit}`,
      cFaces,
      v3(0, -1, 0),
      D1 * 0.45
    )
  );

  // Piece 2 & 3: Left (-1) and Right (+1) Branch Legs
  const buildLeg = (side: -1 | 1): PatternPiece => {
    const botRing: Vec3[] = [];
    const topRing: Vec3[] = [];
    const tipCenter = v3(side * legLen * Math.sin(halfRad), collarH + legLen * Math.cos(halfRad), 0);
    // Tangent axis along the tilted outlet face
    const outX = v3(Math.cos(halfRad), -side * Math.sin(halfRad), 0);

    for (let i = 0; i <= N; i++) {
      // Parameter theta around the leg: 0 = outer heel, PI = inner crotch
      const theta = (i / N) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Top circular outlet in tilted plane
      const tPt = add3(tipCenter, v3(outX.x * (side * R2 * cosT), outX.y * (side * R2 * cosT), R2 * sinT));
      topRing.push(tPt);

      // Bottom D-profile on trunk top: outer semicircle (cosT >= 0) lies on trunk circle x = side*R1*cosT,
      // inner half (cosT < 0) rides along the raised crotch arch at x = 0!
      if (cosT >= 0) {
        botRing.push(v3(side * R1 * cosT, collarH, R1 * sinT));
      } else {
        const archLift = Math.max(0, -cosT) * Math.min(legLen * 0.24, R1 * 0.32);
        botRing.push(v3(0, collarH + archLift, R1 * sinT));
      }
    }

    const legCenter = v3(tipCenter.x * 0.55, collarH + legLen * 0.45, 0);
    const faces: FoldFace[] = [];
    let fid = 0;

    // Build triangulated strip starting from outer heel (idx = 0) expanding both ways to crotch seam
    const makePair = (idx: number) => {
      const b0 = botRing[idx];
      const b1 = botRing[idx + 1];
      const t0 = topRing[idx];
      const t1 = topRing[idx + 1];
      return {
        triA: ensureOutward([b0, b1, t1], legCenter),
        triB: ensureOutward([b0, t1, t0], legCenter),
        b0,
        b1,
        t0,
        t1,
      };
    };

    const p0 = makePair(0);
    const rootFace: FoldFace = {
      id: fid++,
      verts3D: p0.triB,
      parentId: null,
      unfoldAngle: 0,
      foldKind: "roll",
    };
    faces.push(rootFace);
    const f0A = makeChildFace(fid++, rootFace, p0.triA, p0.b0, p0.t1, true);
    faces.push(f0A);

    const halfN = Math.floor(N / 2);
    // Forward half (0 -> halfN - 1)
    let cur = f0A;
    for (let i = 1; i < halfN; i++) {
      const p = makePair(i);
      let tabsA: FoldFace["tabs"];
      if (i === halfN - 1 && seam > 0) {
        const sIdx = findEdgeIndex(p.triA, p.b1, p.t1);
        if (sIdx >= 0) tabsA = [{ edgeIndex: sIdx, width: seam, label: "Crotch Seam" }];
      }
      const fB = makeChildFace(fid++, cur, p.triB, p.b0, p.t0, true);
      faces.push(fB);
      const fA = makeChildFace(fid++, fB, p.triA, p.b0, p.t1, true, tabsA);
      faces.push(fA);
      cur = fA;
    }

    // Backward half (N - 1 down to halfN)
    cur = rootFace;
    for (let i = N - 1; i >= halfN; i--) {
      const p = makePair(i);
      const fA = makeChildFace(fid++, cur, p.triA, p.b1, p.t1, true);
      faces.push(fA);
      const fB = makeChildFace(fid++, fA, p.triB, p.b0, p.t1, true);
      faces.push(fB);
      cur = fB;
    }

    for (let i = 0; i < N; i++) {
      constructionLines.push({ a: topRing[i], b: topRing[i + 1], color: "#1d4ed8", group: "profile" });
      if (i % 2 === 0) {
        constructionLines.push({
          a: botRing[i],
          b: topRing[i],
          color: "#d97706",
          group: "construction",
          dashed: true,
        });
      }
    }
    constructionLines.push({ a: botRing[0], b: topRing[0], color: "#dc2626", group: "true_length" });
    constructionLines.push({
      a: botRing[halfN],
      b: topRing[halfN],
      color: "#7c3aed",
      group: "unroll",
      dashed: true,
    });

    return emptyPiece(
      side < 0 ? "pants_left" : "pants_right",
      side < 0 ? "Left Branch Leg" : "Right Branch Leg",
      `Ø${D2} @ ${(spreadDeg * 0.5).toFixed(0)}°`,
      faces,
      v3(side * Math.sin(halfRad), Math.cos(halfRad) * 0.5, 0),
      D1 * 0.65
    );
  };

  pieces.push(buildLeg(-1), buildLeg(1));

  const motionGuide: MotionGuideOverlay = {
    method: "Triangulation",
    constructionLines,
    steps: [
      {
        title: "1. Split Main Trunk Along Crotch Plane",
        formula: `Inlet Ø${D1} → 2 × Ø${D2} (${spreadDeg}° included)`,
        explanation:
          "Divide the main round trunk along its vertical centerline plane to define the shared saddle crotch between both diverging legs.",
        highlightMode: "profile",
      },
      {
        title: "2. Project Leg Elements to Tilted Outlets",
        formula: `Each leg tilts ${(spreadDeg * 0.5).toFixed(1)}° over rise ${legLen.toFixed(1)} ${params.unit}`,
        explanation:
          "Connect corresponding radial stations from each half-trunk base + crotch arch up to its tilted circular branch outlet.",
        highlightMode: "construction",
      },
      {
        title: "3. Triangulate Non-Parallel Element Quads",
        formula: `${N * 2} true-length triangles per leg`,
        explanation:
          "Split each trapezoidal strip along its diagonal so every tapered surface resolves into exact true-length triangles.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unroll Both Legs from Outer Heel",
        formula: `Seam placed along inner crotch (${seam} ${params.unit} flange)`,
        explanation:
          "Unfold each leg symmetrically from its outer heel toward the crotch seam, keeping the exposed outer sweep clean and rivet-free.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Triangulation",
    title: `Pants Y-Branch Ø${D1} → 2×Ø${D2} (${spreadDeg}°)`,
    pieces,
    motionGuide,
  };
}

// ============================================================================
// 2. OGEE / S-OFFSET DUCT — PARALLEL-LINE DEVELOPMENT
// ============================================================================
export function buildOgeeOffset(params: FittingParams): RawFittingBuild {
  const W = Math.max(2, params.inletWidth);
  const D = Math.max(2, params.inletDepth);
  const H = Math.max(4, params.height);
  const ox = Math.abs(params.offsetX) < 0.5 ? W * 0.6 : params.offsetX;
  const N = Math.max(10, Math.min(28, params.segments));
  const seam = Math.max(0, params.seamAllowance);

  const leftFront: Vec3[] = [];
  const leftBack: Vec3[] = [];
  const rightFront: Vec3[] = [];
  const rightBack: Vec3[] = [];

  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const y = u * H;
    const cx = ox * 0.5 * (1 - Math.cos(Math.PI * u));
    leftFront.push(v3(cx - W * 0.5, y, +D * 0.5));
    leftBack.push(v3(cx - W * 0.5, y, -D * 0.5));
    rightFront.push(v3(cx + W * 0.5, y, +D * 0.5));
    rightBack.push(v3(cx + W * 0.5, y, -D * 0.5));
  }

  let arcLen = 0;
  for (let i = 0; i < N; i++) {
    arcLen += dist3(leftFront[i], leftFront[i + 1]);
  }

  // Piece 1 & 2: Flat S-Curved Cheek Plates (Front +Z, Back -Z)
  const buildCheek = (isFront: boolean): PatternPiece => {
    const L = isFront ? leftFront : leftBack;
    const R = isFront ? rightFront : rightBack;
    const refIn = v3(ox * 0.5, H * 0.5, 0);
    const faces: FoldFace[] = [];
    let id = 0;
    const mid = Math.floor(N / 2);
    const makeQ = (idx: number) => ensureOutward([L[idx], R[idx], R[idx + 1], L[idx + 1]], refIn);
    const root: FoldFace = {
      id: id++,
      verts3D: makeQ(mid),
      parentId: null,
      unfoldAngle: 0,
      foldKind: "roll",
    };
    faces.push(root);
    let prev = root;
    for (let i = mid + 1; i < N; i++) {
      const f = makeChildFace(id++, prev, makeQ(i), L[i], R[i], true);
      faces.push(f);
      prev = f;
    }
    prev = root;
    for (let i = mid - 1; i >= 0; i--) {
      const f = makeChildFace(id++, prev, makeQ(i), L[i + 1], R[i + 1], true);
      faces.push(f);
      prev = f;
    }
    return emptyPiece(
      isFront ? "ogee_cheek_front" : "ogee_cheek_back",
      isFront ? "Front Ogee Cheek" : "Back Ogee Cheek",
      `${W}×${D} · Shift ${ox.toFixed(1)} ${params.unit}`,
      faces,
      v3(0, 0, isFront ? 1 : -1),
      D * 0.75
    );
  };

  // Piece 3 & 4: Curved Side Wrappers (Left & Right) with seam flanges
  const buildWrapper = (isRight: boolean): PatternPiece => {
    const F = isRight ? rightFront : leftFront;
    const B = isRight ? rightBack : leftBack;
    const faces: FoldFace[] = [];
    let id = 0;
    const mid = Math.floor(N / 2);
    const makeQ = (idx: number) => {
      const refIn = v3(
        0.5 * (leftFront[idx].x + rightFront[idx].x),
        0.5 * (F[idx].y + F[idx + 1].y),
        0
      );
      return ensureOutward([F[idx], F[idx + 1], B[idx + 1], B[idx]], refIn);
    };
    const makeTabs = (q: Vec3[], idx: number): FoldFace["tabs"] => {
      if (seam <= 0) return undefined;
      const tabs: NonNullable<FoldFace["tabs"]> = [];
      const eF = findEdgeIndex(q, F[idx], F[idx + 1]);
      if (eF >= 0) tabs.push({ edgeIndex: eF, width: seam });
      const eB = findEdgeIndex(q, B[idx], B[idx + 1]);
      if (eB >= 0) tabs.push({ edgeIndex: eB, width: seam });
      return tabs.length ? tabs : undefined;
    };

    const rootQ = makeQ(mid);
    const root: FoldFace = {
      id: id++,
      verts3D: rootQ,
      parentId: null,
      unfoldAngle: 0,
      foldKind: "roll",
      tabs: makeTabs(rootQ, mid),
    };
    faces.push(root);
    let prev = root;
    for (let i = mid + 1; i < N; i++) {
      const q = makeQ(i);
      const f = makeChildFace(id++, prev, q, F[i], B[i], true, makeTabs(q, i));
      faces.push(f);
      prev = f;
    }
    prev = root;
    for (let i = mid - 1; i >= 0; i--) {
      const q = makeQ(i);
      const f = makeChildFace(id++, prev, q, F[i + 1], B[i + 1], true, makeTabs(q, i));
      faces.push(f);
      prev = f;
    }

    return emptyPiece(
      isRight ? "ogee_wrapper_right" : "ogee_wrapper_left",
      isRight ? "Right S-Wrapper" : "Left S-Wrapper",
      `Stretchout ${arcLen.toFixed(2)} × ${D} ${params.unit}`,
      faces,
      v3(isRight ? 1 : -1, 0, 0),
      W * 0.6
    );
  };

  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  for (let i = 0; i < N; i++) {
    constructionLines.push({ a: leftFront[i], b: leftFront[i + 1], color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: rightFront[i], b: rightFront[i + 1], color: "#dc2626", group: "true_length" });
    if (i % 2 === 0) {
      constructionLines.push({
        a: leftFront[i],
        b: rightFront[i],
        color: "#d97706",
        group: "construction",
        dashed: true,
      });
    }
  }
  constructionLines.push({
    a: leftFront[0],
    b: leftFront[N],
    color: "#7c3aed",
    group: "unroll",
    dashed: true,
  });

  const motionGuide: MotionGuideOverlay = {
    method: "Parallel-Line Development",
    constructionLines,
    steps: [
      {
        title: "1. Lay Out Smooth Cosine S-Curve Cheeks",
        formula: `x(u) = (ΔX/2)·(1 − cos(πu)), ΔX = ${ox.toFixed(1)}, Run = ${H}`,
        explanation:
          "Plot matching front and back S-offset cheeks with tangent horizontal transitions at both ends to minimize airflow turbulence.",
        highlightMode: "profile",
      },
      {
        title: "2. Subdivide Offset Arc into Equal Stations",
        formula: `${N} stations across ${H} ${params.unit} run`,
        explanation:
          "Measure incremental chord segments along the curved heel/throat centerline to compute exact wrapper stretchout.",
        highlightMode: "construction",
      },
      {
        title: "3. Compute True Wrapper Stretchout",
        formula: `Arc Length = ${arcLen.toFixed(2)} ${params.unit} × Depth ${D} ${params.unit}`,
        explanation:
          "Because both cheeks are parallel, the curved left and right wrappers unroll into clean straight rectangular strips.",
        highlightMode: "true_length",
      },
      {
        title: "4. Add Lock Flanges & Unroll All 4 Parts",
        formula: `2 S-Cheeks + 2 Straight Wrappers (${seam} ${params.unit} seam)`,
        explanation:
          "Attach Pittsburgh or standing lock seams along the wrapper edges for quick knock-together assembly.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Parallel-Line Development",
    title: `Ogee S-Offset ${W}×${D} (Shift ${ox.toFixed(1)} ${params.unit})`,
    pieces: [buildCheek(true), buildCheek(false), buildWrapper(true), buildWrapper(false)],
    motionGuide,
  };
}

// ============================================================================
// 3. 90° REGISTER BOOT TRANSITION — TRIANGULATION
// ============================================================================
export function buildRegisterBoot(params: FittingParams): RawFittingBuild {
  const W = Math.max(2, params.inletWidth); // along Z or X (let's put register width along Z, depth along X)
  const D = Math.max(2, params.inletDepth);
  const Dia = Math.max(2, params.outletDiameter);
  const R = Dia * 0.5;
  const H = Math.max(Dia + 1, params.height);
  const collar = Math.max(params.unit === "mm" ? 25 : 1, params.collarLength || 2);
  const N = Math.max(12, Math.min(24, Math.round(params.segments / 2) * 2));
  const halfN = N / 2;
  const seam = Math.max(0, params.seamAllowance);

  // Register bottom collar sits at y = 0..collar, x in [-D/2, +D/2], z in [-W/2, +W/2]
  // Round outlet sits at x = +D/2 + H*0.55, centered at y = collar + R + H*0.18, z = 0 (facing +X)
  const outX = D * 0.5 + Math.max(R * 1.2, H * 0.52);
  const outY = collar + R + Math.max(0.4, H * 0.14);

  const rxL = -D * 0.5;
  const rxR = +D * 0.5;
  const rzF = +W * 0.5;
  const rzB = -W * 0.5;

  // Build symmetric Front (+Z) and Back (-Z) triangulated transition halves
  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  const buildBootHalf = (zSign: 1 | -1): PatternPiece => {
    const zCorner = zSign * rzF;
    const cLeft = v3(rxL, collar, zCorner);
    const cRight = v3(rxR, collar, zCorner);
    const cLeftMid = v3(rxL, collar, 0);
    const cRightMid = v3(rxR, collar, 0);

    // Semicircle points on the round outlet from top (phi = 0, y = outY + R, z = 0)
    // through outer side (phi = PI/2, y = outY, z = zSign*R) to bottom (phi = PI, y = outY - R, z = 0)
    const arcPts: Vec3[] = [];
    for (let i = 0; i <= halfN; i++) {
      const phi = (i / halfN) * Math.PI;
      arcPts.push(v3(outX, outY + R * Math.cos(phi), zSign * R * Math.sin(phi)));
    }
    const qMid = Math.floor(halfN / 2);
    const centerRef = v3(outX * 0.35, collar + (outY - collar) * 0.5, zSign * W * 0.15);

    const faces: FoldFace[] = [];
    let fid = 0;

    // Root: large side triangle connecting cLeft, cRight, and arcPts[qMid]
    const rootVerts = ensureOutward([cLeft, cRight, arcPts[qMid]], centerRef);
    const rootFace: FoldFace = {
      id: fid++,
      verts3D: rootVerts,
      parentId: null,
      unfoldAngle: 0,
      foldKind: "mountain",
    };
    faces.push(rootFace);

    // Upper fan from cLeft -> arcPts[qMid .. 0] (sweeping toward back/top of boot)
    let cur = rootFace;
    for (let i = qMid; i > 0; i--) {
      const tri = ensureOutward([cLeft, arcPts[i], arcPts[i - 1]], centerRef);
      const f = makeChildFace(fid++, cur, tri, cLeft, arcPts[i], i !== qMid);
      faces.push(f);
      cur = f;
    }
    // Back heel half-triangle closing to centerline (cLeftMid, cLeft, arcPts[0])
    const heelTri = ensureOutward([cLeftMid, cLeft, arcPts[0]], centerRef);
    let heelTabs: FoldFace["tabs"];
    if (seam > 0 && zSign > 0) {
      const eIdx = findEdgeIndex(heelTri, cLeftMid, arcPts[0]);
      if (eIdx >= 0) heelTabs = [{ edgeIndex: eIdx, width: seam, label: "Top Seam" }];
    }
    faces.push(makeChildFace(fid++, cur, heelTri, cLeft, arcPts[0], false, heelTabs));

    // Lower fan from cRight -> arcPts[qMid .. halfN] (sweeping into inner throat of boot)
    cur = rootFace;
    for (let i = qMid; i < halfN; i++) {
      const tri = ensureOutward([cRight, arcPts[i], arcPts[i + 1]], centerRef);
      const f = makeChildFace(fid++, cur, tri, cRight, arcPts[i], i !== qMid);
      faces.push(f);
      cur = f;
    }
    // Throat half-triangle closing to centerline (cRight, cRightMid, arcPts[halfN])
    const throatTri = ensureOutward([cRight, cRightMid, arcPts[halfN]], centerRef);
    let throatTabs: FoldFace["tabs"];
    if (seam > 0 && zSign > 0) {
      const eIdx = findEdgeIndex(throatTri, cRightMid, arcPts[halfN]);
      if (eIdx >= 0) throatTabs = [{ edgeIndex: eIdx, width: seam, label: "Throat Seam" }];
    }
    faces.push(makeChildFace(fid++, cur, throatTri, cRight, arcPts[halfN], false, throatTabs));

    for (let i = 0; i < halfN; i++) {
      constructionLines.push({ a: arcPts[i], b: arcPts[i + 1], color: "#1d4ed8", group: "profile" });
      const anchor = i < qMid ? cLeft : cRight;
      constructionLines.push({
        a: anchor,
        b: arcPts[i],
        color: "#d97706",
        group: "construction",
        dashed: true,
      });
    }
    constructionLines.push({ a: cLeft, b: arcPts[qMid], color: "#dc2626", group: "true_length" });

    return emptyPiece(
      zSign > 0 ? "boot_front" : "boot_back",
      zSign > 0 ? "Boot Shell — Front Half" : "Boot Shell — Back Half",
      `${W}×${D} to Ø${Dia} (90° Turn)`,
      faces,
      v3(0, 0.25, zSign),
      W * 0.55
    );
  };

  // Piece 3: Rectangular Register Collar Wrap (4 hinged sides around y = 0..collar)
  const b0 = v3(rxL, 0, rzF);
  const b1 = v3(rxR, 0, rzF);
  const b2 = v3(rxR, 0, rzB);
  const b3 = v3(rxL, 0, rzB);
  const t0 = v3(rxL, collar, rzF);
  const t1 = v3(rxR, collar, rzF);
  const t2 = v3(rxR, collar, rzB);
  const t3 = v3(rxL, collar, rzB);
  const colRef = v3(0, collar * 0.5, 0);

  const qFront = ensureOutward([b0, b1, t1, t0], colRef);
  const qRight = ensureOutward([b1, b2, t2, t1], colRef);
  const qBack = ensureOutward([b2, b3, t3, t2], colRef);
  const qLeft = ensureOutward([b3, b0, t0, t3], colRef);
  let colTabs: FoldFace["tabs"];
  if (seam > 0) {
    const idx = findEdgeIndex(qLeft, b0, t0);
    if (idx >= 0) colTabs = [{ edgeIndex: idx, width: seam, label: "Collar Lock" }];
  }
  const cFaces: FoldFace[] = [];
  const f0: FoldFace = { id: 0, verts3D: qFront, parentId: null, unfoldAngle: 0, foldKind: "mountain" };
  const f1 = makeChildFace(1, f0, qRight, b1, t1, false);
  const f2 = makeChildFace(2, f1, qBack, b2, t2, false);
  const f3 = makeChildFace(3, f2, qLeft, b3, t3, false, colTabs);
  cFaces.push(f0, f1, f2, f3);

  constructionLines.push(
    { a: b0, b: b1, color: "#1d4ed8", group: "profile" },
    { a: b1, b: b2, color: "#1d4ed8", group: "profile" },
    { a: b2, b: b3, color: "#1d4ed8", group: "profile" },
    { a: b3, b: b0, color: "#1d4ed8", group: "profile" },
    { a: v3(rxL, collar, 0), b: v3(outX, outY + R, 0), color: "#7c3aed", group: "unroll", dashed: true }
  );

  const collarPiece = emptyPiece(
    "boot_collar",
    "Register Base Collar",
    `${W}×${D} × ${collar.toFixed(1)} ${params.unit}`,
    cFaces,
    v3(0, -1, 0),
    collar * 1.4
  );

  const motionGuide: MotionGuideOverlay = {
    method: "Triangulation",
    constructionLines,
    steps: [
      {
        title: "1. Position Perpendicular Inlet & Outlet",
        formula: `Register ${W}×${D} (Horizontal) → Round Ø${Dia} (Vertical Face)`,
        explanation:
          "Set the rectangular register collar horizontally and orient the round duct outlet 90° onto the vertical branch plane.",
        highlightMode: "profile",
      },
      {
        title: "2. Radiate Triangulation Elements from Corners",
        formula: `${halfN} radial divisions per symmetrical half`,
        explanation:
          "Connect each register corner to its matching arc stations on the vertical round collar to form non-warping triangular facets.",
        highlightMode: "construction",
      },
      {
        title: "3. Solve 3D True Lengths",
        formula: `TL = √(Δx² + Δy² + Δz²)`,
        explanation:
          "Compute exact 3D distances across all three axes since the inlet and outlet lie on perpendicular planes.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unfold Symmetric Halves + Base Collar",
        formula: `2 Boot Halves + 4-Bend Register Collar`,
        explanation:
          "Split cleanly along the symmetry centerline seam so both halves nest tightly on sheet stock with minimal scrap.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Triangulation",
    title: `90° Register Boot ${W}×${D} → Ø${Dia}`,
    pieces: [buildBootHalf(1), buildBootHalf(-1), collarPiece],
    motionGuide,
  };
}

// ============================================================================
// 4. PITCHED ROOF FLASHING JACK + ELLIPTICAL APRON — RADIAL-LINE DEVELOPMENT
// ============================================================================
export function buildRoofFlashing(params: FittingParams): RawFittingBuild {
  const D1 = Math.max(3, params.inletDiameter);
  const D2 = Math.max(1.5, Math.min(D1 * 0.88, params.outletDiameter));
  const R1 = D1 * 0.5;
  const R2 = D2 * 0.5;
  const H = Math.max(3, params.height);
  const pitch = Math.max(0, Math.min(18, params.roofPitch));
  const slope = pitch / 12; // rise per 1 run
  const roofAngleDeg = (Math.atan(slope) * 180) / Math.PI;
  const N = Math.max(16, Math.min(32, params.segments));
  const seam = Math.max(0, params.seamAllowance);

  // Cone apex above center (0, apexY, 0)
  const baseMidY = Math.max(R1 * slope + 0.5, 1.5);
  const topY = baseMidY + H;
  const apexY = topY + (R2 * H) / Math.max(0.2, R1 - R2);

  // Compute exact intersection of each radial cone generator with tilted roof plane y = baseMidY + x * slope
  const botRing: Vec3[] = [];
  const topRing: Vec3[] = [];
  const apronHole3D: Vec3[] = [];

  for (let i = 0; i <= N; i++) {
    const phi = -Math.PI + (i / N) * Math.PI * 2;
    const cosP = Math.cos(phi);
    const sinP = Math.sin(phi);
    // Generator ray from apex (0, apexY, 0) through top ring (R2*cosP, topY, R2*sinP)
    // Parameter s >= 1: x = s*R2*cosP, z = s*R2*sinP, y = apexY - s*(apexY - topY)
    // Roof plane: y = baseMidY + x*slope => apexY - s*(apexY - topY) = baseMidY + s*R2*cosP*slope
    const denom = apexY - topY + R2 * cosP * slope;
    const s = Math.max(1.08, (apexY - baseMidY) / Math.max(0.1, denom));
    const bx = s * R2 * cosP;
    const bz = s * R2 * sinP;
    const by = baseMidY + bx * slope;
    const bp = v3(bx, by, bz);
    const tp = v3(R2 * cosP, topY, R2 * sinP);
    botRing.push(bp);
    topRing.push(tp);
    if (i < N) apronHole3D.push(bp);
  }

  // Piece 1: Conical Roof Jack
  const coneCenter = v3(0, baseMidY + H * 0.5, 0);
  const cFaces: FoldFace[] = [];
  let cid = 0;
  const mid = Math.floor(N / 2);
  const makeConeQ = (idx: number) =>
    ensureOutward([botRing[idx], botRing[idx + 1], topRing[idx + 1], topRing[idx]], coneCenter);

  const rootFace: FoldFace = {
    id: cid++,
    verts3D: makeConeQ(mid),
    parentId: null,
    unfoldAngle: 0,
    foldKind: "roll",
  };
  cFaces.push(rootFace);
  let prev = rootFace;
  for (let i = mid + 1; i < N; i++) {
    const q = makeConeQ(i);
    let tabs: FoldFace["tabs"];
    if (i === N - 1 && seam > 0) {
      const idx = findEdgeIndex(q, botRing[i + 1], topRing[i + 1]);
      if (idx >= 0) tabs = [{ edgeIndex: idx, width: seam, label: "Lock Seam" }];
    }
    const f = makeChildFace(cid++, prev, q, botRing[i], topRing[i], true, tabs);
    cFaces.push(f);
    prev = f;
  }
  prev = rootFace;
  for (let i = mid - 1; i >= 0; i--) {
    const q = makeConeQ(i);
    const f = makeChildFace(cid++, prev, q, botRing[i + 1], topRing[i + 1], true);
    cFaces.push(f);
    prev = f;
  }

  const conePiece = emptyPiece(
    "flashing_cone",
    "Conical Storm Collar",
    `${pitch}:12 Pitch (${roofAngleDeg.toFixed(1)}°) · Ø${D2} Top`,
    cFaces,
    v3(0, 1, 0),
    H * 0.65
  );

  // Piece 2: Flat Tilted Roof Apron Plate with Elliptical Cutout!
  let maxAbsX = R1;
  let maxAbsZ = R1;
  for (const pt of apronHole3D) {
    maxAbsX = Math.max(maxAbsX, Math.abs(pt.x));
    maxAbsZ = Math.max(maxAbsZ, Math.abs(pt.z));
  }
  const marginX = Math.max(params.unit === "mm" ? 75 : 3, D1 * 0.28);
  const marginZ = Math.max(params.unit === "mm" ? 75 : 3, D1 * 0.25);
  const axMin = -maxAbsX - marginX;
  const axMax = +maxAbsX + marginX;
  const azMin = -maxAbsZ - marginZ;
  const azMax = +maxAbsZ + marginZ;

  const apronVerts = ensureOutward(
    [
      v3(axMin, baseMidY + axMin * slope, azMin),
      v3(axMax, baseMidY + axMax * slope, azMin),
      v3(axMax, baseMidY + axMax * slope, azMax),
      v3(axMin, baseMidY + axMin * slope, azMax),
    ],
    v3(0, baseMidY - 5, 0)
  );

  const apronPiece = emptyPiece(
    "flashing_apron",
    "Roof Apron Plate (with Elliptical Cutout)",
    `${(Math.hypot(axMax - axMin, (axMax - axMin) * slope)).toFixed(1)}×${(azMax - azMin).toFixed(1)} ${params.unit}`,
    [
      {
        id: 0,
        verts3D: apronVerts,
        parentId: null,
        unfoldAngle: 0,
        foldKind: "mountain",
        cutoutLoops3D: [apronHole3D],
      },
    ],
    v3(0, -1, 0),
    H * 0.45
  );

  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  const apexPt = v3(0, apexY, 0);
  for (let i = 0; i < N; i++) {
    constructionLines.push({ a: topRing[i], b: topRing[i + 1], color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: botRing[i], b: botRing[i + 1], color: "#dc2626", group: "true_length" });
    if (i % 3 === 0) {
      constructionLines.push({ a: apexPt, b: botRing[i], color: "#d97706", group: "construction", dashed: true });
    }
  }
  constructionLines.push({ a: botRing[0], b: topRing[0], color: "#7c3aed", group: "unroll", dashed: true });

  const motionGuide: MotionGuideOverlay = {
    method: "Radial-Line Development",
    apexPoint: apexPt,
    constructionLines,
    steps: [
      {
        title: "1. Establish Roof Pitch Plane & Pipe Axis",
        formula: `Pitch = ${pitch}:12 (${roofAngleDeg.toFixed(1)}° slope)`,
        explanation:
          "Intersect a vertical tapered flashing cone with the pitched roof plane so the pipe stands plumb through the sloped deck.",
        highlightMode: "profile",
      },
      {
        title: "2. Project Radial Elements from Cone Apex",
        formula: `Apex Height = ${(apexY - baseMidY).toFixed(2)} ${params.unit}`,
        explanation:
          "Cast radial generator lines from the cone apex down to the sloped roof plane—each element terminates at a different true slant distance.",
        highlightMode: "construction",
      },
      {
        title: "3. Plot Elliptical Roof Intersection Curve",
        formula: `Base Ø${D1} → Collar Ø${D2}`,
        explanation:
          "Transfer each element's true slant length onto the radial stretchout to create the scalloped flashing base and matching elliptical apron cutout.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unroll Flashing Cone & Flat Apron",
        formula: `2 Pieces: Storm Collar + Sloped Deck Flashing`,
        explanation:
          "Open the cone along its uphill seam (high side) for best weather shedding and solder or lock-seam onto the elliptical apron.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Radial-Line Development",
    title: `Pitched Roof Flashing (${pitch}:12 · Ø${D2} Pipe)`,
    pieces: [conePiece, apronPiece],
    motionGuide,
  };
}

// ============================================================================
// 5. PYRAMIDAL CANOPY EXHAUST HOOD — TRIANGULATION
// ============================================================================
export function buildExhaustHood(params: FittingParams): RawFittingBuild {
  const W1 = Math.max(4, params.inletWidth);
  const D1 = Math.max(4, params.inletDepth);
  const W2 = Math.max(2, Math.min(W1 * 0.85, params.outletWidth));
  const D2 = Math.max(2, Math.min(D1 * 0.85, params.outletDepth));
  const H = Math.max(3, params.height);
  const ox = Math.max(-(W1 - W2) * 0.45, Math.min((W1 - W2) * 0.45, params.offsetX));
  const oz = Math.max(-(D1 - D2) * 0.45, Math.min((D1 - D2) * 0.45, params.offsetY));
  const collarH = Math.max(params.unit === "mm" ? 30 : 1.5, params.collarLength || 2.5);
  const skirtH = Math.max(params.unit === "mm" ? 35 : 1.5, Math.min(H * 0.25, collarH * 0.85));
  const seam = Math.max(0, params.seamAllowance);

  // Drip skirt bottom (y=0), skirt top / hood base (y=skirtH), hood top (y=skirtH+H), collar top (y=skirtH+H+collarH)
  const y0 = 0;
  const y1 = skirtH;
  const y2 = skirtH + H;
  const y3 = y2 + collarH;

  const sBot: Vec3[] = [
    v3(-W1 * 0.5, y0, +D1 * 0.5),
    v3(+W1 * 0.5, y0, +D1 * 0.5),
    v3(+W1 * 0.5, y0, -D1 * 0.5),
    v3(-W1 * 0.5, y0, -D1 * 0.5),
  ];
  const hBot: Vec3[] = [
    v3(-W1 * 0.5, y1, +D1 * 0.5),
    v3(+W1 * 0.5, y1, +D1 * 0.5),
    v3(+W1 * 0.5, y1, -D1 * 0.5),
    v3(-W1 * 0.5, y1, -D1 * 0.5),
  ];
  const hTop: Vec3[] = [
    v3(ox - W2 * 0.5, y2, oz + D2 * 0.5),
    v3(ox + W2 * 0.5, y2, oz + D2 * 0.5),
    v3(ox + W2 * 0.5, y2, oz - D2 * 0.5),
    v3(ox - W2 * 0.5, y2, oz - D2 * 0.5),
  ];
  const cTop: Vec3[] = [
    v3(ox - W2 * 0.5, y3, oz + D2 * 0.5),
    v3(ox + W2 * 0.5, y3, oz + D2 * 0.5),
    v3(ox + W2 * 0.5, y3, oz - D2 * 0.5),
    v3(ox - W2 * 0.5, y3, oz - D2 * 0.5),
  ];

  const centerRef = v3(ox * 0.5, y1 + H * 0.4, oz * 0.5);

  // Build 2 clean shop halves (Front + Right, and Back + Left) so large hoods nest efficiently!
  const buildHalf = (idxA: number, idxB: number, id: string, name: string, dir: Vec3): PatternPiece => {
    const faces: FoldFace[] = [];
    let fid = 0;

    const addPanel = (
      sideIdx: number,
      parent: FoldFace | null,
      hingeA?: Vec3,
      hingeB?: Vec3,
      addSeamOnRight?: boolean,
      addSeamOnLeft?: boolean
    ) => {
      const next = (sideIdx + 1) % 4;
      const hoodQ = ensureOutward([hBot[sideIdx], hBot[next], hTop[next], hTop[sideIdx]], centerRef);
      const hoodTabs: NonNullable<FoldFace["tabs"]> = [];
      if (seam > 0 && addSeamOnRight) {
        const ei = findEdgeIndex(hoodQ, hBot[next], hTop[next]);
        if (ei >= 0) hoodTabs.push({ edgeIndex: ei, width: seam, label: "Standing Seam" });
      }
      if (seam > 0 && addSeamOnLeft) {
        const ei = findEdgeIndex(hoodQ, hBot[sideIdx], hTop[sideIdx]);
        if (ei >= 0) hoodTabs.push({ edgeIndex: ei, width: seam, label: "Standing Seam" });
      }
      const hoodFace: FoldFace = parent
        ? makeChildFace(fid++, parent, hoodQ, hingeA!, hingeB!, false, hoodTabs.length ? hoodTabs : undefined)
        : {
            id: fid++,
            verts3D: hoodQ,
            parentId: null,
            unfoldAngle: 0,
            foldKind: "mountain",
            tabs: hoodTabs.length ? hoodTabs : undefined,
          };
      faces.push(hoodFace);

      // Attach drip skirt below hood face
      const skirtQ = ensureOutward([sBot[sideIdx], sBot[next], hBot[next], hBot[sideIdx]], v3(0, y1 * 0.5, 0));
      faces.push(makeChildFace(fid++, hoodFace, skirtQ, hBot[sideIdx], hBot[next], false));

      // Attach top exhaust collar above hood face
      const colQ = ensureOutward([hTop[sideIdx], hTop[next], cTop[next], cTop[sideIdx]], v3(ox, y2 + collarH * 0.5, oz));
      faces.push(makeChildFace(fid++, hoodFace, colQ, hTop[sideIdx], hTop[next], false));

      return hoodFace;
    };

    const fA = addPanel(idxA, null, undefined, undefined, false, true);
    const shared = (idxA + 1) % 4;
    addPanel(idxB, fA, hBot[shared], hTop[shared], true, false);

    return emptyPiece(id, name, `Canopy + ${skirtH.toFixed(1)} Drip Skirt + Collar`, faces, dir, W1 * 0.3);
  };

  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    constructionLines.push({ a: hBot[i], b: hBot[next], color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: hTop[i], b: hTop[next], color: "#1d4ed8", group: "profile" });
    constructionLines.push({ a: hBot[i], b: hTop[i], color: "#dc2626", group: "true_length" });
    constructionLines.push({ a: hBot[i], b: hTop[next], color: "#d97706", group: "construction", dashed: true });
  }
  constructionLines.push({ a: hBot[0], b: hTop[0], color: "#7c3aed", group: "unroll", dashed: true });

  const motionGuide: MotionGuideOverlay = {
    method: "Triangulation",
    constructionLines,
    steps: [
      {
        title: "1. Define Canopy Footprint & Offset Exhaust Collar",
        formula: `Base ${W1}×${D1} → Collar ${W2}×${D2} (ΔX=${ox.toFixed(1)}, ΔZ=${oz.toFixed(1)})`,
        explanation:
          "Establish the bottom capture apron, vertical grease/drip skirt, and top duct connection (centered or offset toward the back wall).",
        highlightMode: "profile",
      },
      {
        title: "2. Measure Sloped Corner Hip True Lengths",
        formula: `Hip TL = √(Δx² + H² + Δz²)`,
        explanation:
          "Each pyramidal trapezoid slope is solved by true-length triangulation of its four corner hip edges.",
        highlightMode: "true_length",
      },
      {
        title: "3. Hinge Drip Skirt & Top Exhaust Collar Integrally",
        formula: `Skirt ${skirtH.toFixed(1)} + Canopy H=${H} + Collar ${collarH.toFixed(1)} ${params.unit}`,
        explanation:
          "Keep the bottom drip apron and top duct collar attached directly to each sloped canopy panel so they bend on the press brake in one setup.",
        highlightMode: "construction",
      },
      {
        title: "4. Split into Two Nestable Canopy Halves",
        formula: `2 L-Shaped Halves with Standing Seam Flanges`,
        explanation:
          "Splitting diagonally into two 2-panel halves allows wide commercial hoods to fit neatly on standard 4×8 ft stainless stock.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Triangulation",
    title: `Canopy Exhaust Hood ${W1}×${D1} → ${W2}×${D2}`,
    pieces: [
      buildHalf(0, 1, "hood_front_right", "Front + Right Canopy Half", v3(0.7, 0.25, 0.7)),
      buildHalf(2, 3, "hood_back_left", "Back + Left Canopy Half", v3(-0.7, 0.25, -0.7)),
    ],
    motionGuide,
  };
}
