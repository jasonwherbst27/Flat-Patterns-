import {
  DevelopmentMethod,
  FittingParams,
  FoldFace,
  MotionGuideOverlay,
  PatternPiece,
  QuiltColorCountEntry,
  QuiltColorSummary,
  Vec3,
} from "../types/fitting";
import {
  add3,
  computeUnfoldAngle,
  dot3,
  faceArea3D,
  faceNormal,
  scale3,
  sub3,
  v3,
} from "./geometryMath";
import {
  BABY_HAT_SIZES,
  BABY_HAT_STYLES,
  BABY_SHOE_SIZES,
  BABY_SHOE_STYLES,
  QUILT_BORDER_STYLES,
  QUILT_DESIGNS,
  QUILT_PALETTES,
  QuiltPaletteSpec,
} from "./presets";

export interface SewingGeneratorOutput {
  method: DevelopmentMethod;
  title: string;
  pieces: PatternPiece[];
  motionGuide: MotionGuideOverlay;
  quiltColorSummary?: QuiltColorSummary;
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
  isSmoothCurve: boolean,
  fillColor?: string,
  tabs?: FoldFace["tabs"],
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
    foldKind: isSmoothCurve ? "roll" : unfoldAngle >= 0 ? "mountain" : "valley",
    fillColor,
    tabs,
    etchSegments3D,
  };
}

/** Adds a classic sewing grainline arrow (double-ended line) on a flat XZ face at y */
function grainlineXZ(cx: number, cz: number, halfLen: number, y: number): Array<[Vec3, Vec3]> {
  const a = halfLen * 0.16;
  return [
    [v3(cx, y, cz - halfLen), v3(cx, y, cz + halfLen)],
    [v3(cx, y, cz + halfLen), v3(cx - a, y, cz + halfLen - a * 1.4)],
    [v3(cx, y, cz + halfLen), v3(cx + a, y, cz + halfLen - a * 1.4)],
    [v3(cx, y, cz - halfLen), v3(cx - a, y, cz - halfLen + a * 1.4)],
    [v3(cx, y, cz - halfLen), v3(cx + a, y, cz - halfLen + a * 1.4)],
  ];
}

// ============================================================================
// 1. BABY & TODDLER SHOES (Moccasin, Mary Jane, Bootie, Lace-Up Oxford)
// ============================================================================
export function buildBabyShoe(params: FittingParams): SewingGeneratorOutput {
  const L = Math.max(params.unit === "mm" ? 65 : 2.6, params.inletDepth);
  const W = Math.max(params.unit === "mm" ? 35 : 1.4, params.inletWidth);
  const H = Math.max(params.unit === "mm" ? 30 : 1.2, params.height);
  const sa = Math.max(0, params.seamAllowance);
  const lock = params.seamLockType;
  const style = params.babyShoeStyle ?? "moccasin";
  const sizeSpec = BABY_SHOE_SIZES.find((s) => s.id === params.babyShoeSize) ?? BABY_SHOE_SIZES[3];
  const styleSpec = BABY_SHOE_STYLES.find((s) => s.id === style) ?? BABY_SHOE_STYLES[0];

  // Style-specific color palette (warm tactile baby leather/cotton swatches)
  const colors =
    style === "moccasin"
      ? { sole: "#e6d8c3", vamp: "#c68b59", heel: "#b87c4b", accent: "#d9a574" }
      : style === "mary_jane"
        ? { sole: "#f1e9dc", vamp: "#c97b84", heel: "#c97b84", accent: "#e8b4ba" }
        : style === "bootie"
          ? { sole: "#e2d9cb", vamp: "#6c8672", heel: "#5c7562", accent: "#f5efe6" }
          : { sole: "#ebe6dc", vamp: "#47627d", heel: "#3a526b", accent: "#d7c9b3" };

  // Parametric anatomical baby foot sole curve: theta in [0, 2PI)
  // theta = 0 is TOE (+Z), theta = PI is HEEL (-Z)
  const solePoint = (theta: number, scaleFactor = 1.0): { x: number; z: number } => {
    const cosT = Math.cos(theta); // +1 at toe, -1 at heel
    const sinT = Math.sin(theta);
    // Baby foot is plump & rounded at toe (0.50*W), subtly narrower at arch (0.42*W), snug at heel (0.38*W)
    const widthProfile =
      0.44 +
      0.08 * Math.max(0, cosT) -
      0.06 * Math.max(0, -cosT) -
      0.03 * Math.exp(-Math.pow((cosT + 0.15) * 3.5, 2));
    // Slight natural big-toe asymmetry on left/right
    const toeSway = cosT > 0.2 ? 0.035 * W * Math.pow(cosT, 2) : 0;
    const x = (sinT * W * widthProfile + toeSway) * scaleFactor;
    const z = cosT * (L * 0.5) * scaleFactor;
    return { x, z };
  };

  const N = 24;
  const soleY = 0.04;
  const soleRing: Vec3[] = [];
  const soleStitchRing: Vec3[] = [];
  const insetRatio = Math.max(0.7, 1 - (sa * 1.1) / Math.max(W * 0.5, 0.5));
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const p = solePoint(t, 1.0);
    const ps = solePoint(t, insetRatio);
    soleRing.push(v3(p.x, soleY, p.z));
    soleStitchRing.push(v3(ps.x, soleY, ps.z));
  }

  // Piece 1: Anatomical Sole (triangulated fan around center, coplanar faces with parentId: 0)
  const soleFaces: FoldFace[] = [];
  const centerSole = v3(0, soleY, 0);
  for (let i = 0; i < N; i++) {
    const a = soleRing[i];
    const b = soleRing[(i + 1) % N];
    const saPt = soleStitchRing[i];
    const sbPt = soleStitchRing[(i + 1) % N];
    const etch: Array<[Vec3, Vec3]> = [[saPt, sbPt]];
    // Add center-toe (i=0) and center-heel (i=N/2) registration notches + grainline on first face
    if (i === 0) {
      etch.push(...grainlineXZ(0, 0, L * 0.22, soleY));
      etch.push([v3(0, soleY, L * 0.5), v3(0, soleY, L * 0.43)]);
    }
    if (i === N / 2) {
      etch.push([v3(0, soleY, -L * 0.5), v3(0, soleY, -L * 0.43)]);
    }
    const verts = ensureOutward([centerSole, b, a], v3(0, soleY - 2, 0));
    soleFaces.push({
      id: i,
      verts3D: verts,
      parentId: i === 0 ? null : 0,
      hingeA: centerSole,
      hingeB: b,
      unfoldAngle: 0,
      foldKind: "roll",
      fillColor: colors.sole,
      etchSegments3D: etch,
    });
  }

  const pieces: PatternPiece[] = [
    emptyPiece(
      "sole",
      `Anatomical Sole (${sizeSpec.ageRange})`,
      `Cut 2 mirrored + 2 lining · ${L.toFixed(2)}×${W.toFixed(2)} ${params.unit}`,
      soleFaces,
      v3(0, -1, 0),
      Math.max(0.8, H * 0.75)
    ),
  ];

  // Piece 2: Front Toe Vamp (wraps front half of sole from -95° to +95°, rising gracefully to instep)
  const vampSegs = 12;
  const vampAngleSpan = Math.PI * 0.56; // +/- ~100 deg around toe
  const vampLower: Vec3[] = [];
  const vampMid: Vec3[] = [];
  const vampTop: Vec3[] = [];

  const collarOpenRatio =
    style === "mary_jane" ? 0.52 : style === "moccasin" ? 0.68 : style === "bootie" ? 0.88 : 0.76;

  for (let i = 0; i <= vampSegs; i++) {
    const frac = i / vampSegs; // 0 = left instep, 0.5 = center toe, 1 = right instep
    const theta = -vampAngleSpan + frac * (vampAngleSpan * 2);
    const pBase = solePoint(theta, 1.0);
    // Mid-height bulges slightly outward like a soft baby toe box
    const midY = soleY + H * 0.34;
    const pMid = solePoint(theta, 0.96);
    // Top edge curves back over the top of the toes toward the instep opening
    const topZ =
      pBase.z * (1 - collarOpenRatio * 0.65) +
      L * 0.04 * Math.cos(theta) -
      (style === "bootie" ? L * 0.06 : 0);
    const topX = pBase.x * (0.64 + 0.16 * Math.abs(Math.sin(theta)));
    const topY =
      soleY +
      H * (style === "bootie" ? 0.82 : style === "mary_jane" ? 0.44 : 0.62) +
      H * 0.1 * Math.cos(theta);

    vampLower.push(v3(pBase.x, soleY, pBase.z));
    vampMid.push(v3(pMid.x, midY, pMid.z));
    vampTop.push(v3(topX, topY, topZ));
  }

  const refShoeInside = v3(0, soleY + H * 0.35, L * 0.08);
  const vampFaces: FoldFace[] = [];
  let fId = 0;
  // Build lower-to-mid strip as spine, then hinge mid-to-top dome flaps upward from each mid segment
  const centerIdx = Math.floor(vampSegs / 2);
  const spineOrder: number[] = [centerIdx];
  for (let d = 1; d <= vampSegs; d++) {
    if (centerIdx + d < vampSegs) spineOrder.push(centerIdx + d);
    if (centerIdx - d >= 0) spineOrder.push(centerIdx - d);
  }

  const lowerFaceBySeg = new Map<number, FoldFace>();
  for (const s of spineOrder) {
    const b0 = vampLower[s];
    const b1 = vampLower[s + 1];
    const m1 = vampMid[s + 1];
    const m0 = vampMid[s];
    const qVerts = ensureOutward([b0, b1, m1, m0], refShoeInside);
    const tabs: FoldFace["tabs"] = [];
    // Add sole-attachment seam allowance along bottom edge (b0 -> b1)
    if (sa > 0) {
      const idxB0 = qVerts.findIndex((p) => p === b0);
      const idxB1 = qVerts.findIndex((p) => p === b1);
      if ((idxB0 + 1) % 4 === idxB1) {
        tabs.push({ edgeIndex: idxB0, width: sa * 0.7, lockType: lock });
      } else if ((idxB1 + 1) % 4 === idxB0) {
        tabs.push({ edgeIndex: idxB1, width: sa * 0.7, lockType: lock });
      }
    }

    let face: FoldFace;
    if (s === centerIdx) {
      face = {
        id: fId++,
        verts3D: qVerts,
        parentId: null,
        unfoldAngle: 0,
        foldKind: "roll",
        fillColor: colors.vamp,
        tabs,
      };
    } else if (s > centerIdx) {
      const parent = lowerFaceBySeg.get(s - 1)!;
      face = makeChildFace(fId++, parent, qVerts, b0, m0, true, colors.vamp, tabs);
    } else {
      const parent = lowerFaceBySeg.get(s + 1)!;
      face = makeChildFace(fId++, parent, qVerts, b1, m1, true, colors.vamp, tabs);
    }
    lowerFaceBySeg.set(s, face);
    vampFaces.push(face);

    // Attach upper dome flap hinged along (m0 -> m1)
    const t0 = vampTop[s];
    const t1 = vampTop[s + 1];
    const topVerts = ensureOutward([m0, m1, t1, t0], refShoeInside);
    const etchTop: Array<[Vec3, Vec3]> = [];
    // Moccasin decorative top-stitch line across upper vamp
    if (style === "moccasin") {
      const e0 = add3(scale3(m0, 0.35), scale3(t0, 0.65));
      const e1 = add3(scale3(m1, 0.35), scale3(t1, 0.65));
      etchTop.push([e0, e1]);
    }
    const upperFace = makeChildFace(
      fId++,
      face,
      topVerts,
      m0,
      m1,
      true,
      colors.vamp,
      undefined,
      etchTop.length > 0 ? etchTop : undefined
    );
    vampFaces.push(upperFace);
  }

  pieces.push(
    emptyPiece(
      "toe_vamp",
      `Toe Vamp Upper (${styleSpec.label})`,
      `Cut 2 outer + 2 lining · ${sa.toFixed(2)} ${params.unit} seam`,
      vampFaces,
      v3(0, 0.35, 1),
      Math.max(1.2, L * 0.45)
    )
  );

  // Piece 3: Heel Quarter / Back Counter (wraps back half from +90° through 180° to +270°)
  const heelSegs = 12;
  const heelStart = Math.PI * 0.44;
  const heelEnd = Math.PI * 1.56;
  const heelLower: Vec3[] = [];
  const heelTop: Vec3[] = [];
  const heelHeightScale = style === "bootie" ? 1.18 : style === "mary_jane" ? 0.82 : 1.0;

  for (let i = 0; i <= heelSegs; i++) {
    const frac = i / heelSegs;
    const theta = heelStart + frac * (heelEnd - heelStart);
    const pBase = solePoint(theta, 1.0);
    // Gentle ankle curve: highest at center back heel, dipping slightly over ankle bones
    const backFactor = Math.max(0, -Math.cos(theta));
    const hHere = H * heelHeightScale * (0.76 + 0.24 * backFactor);
    const pTop = solePoint(theta, 0.92);
    heelLower.push(v3(pBase.x, soleY, pBase.z));
    heelTop.push(v3(pTop.x, soleY + hHere, pTop.z));
  }

  const heelFaces: FoldFace[] = [];
  let hId = 0;
  const hCenter = Math.floor(heelSegs / 2);
  const hOrder: number[] = [hCenter];
  for (let d = 1; d <= heelSegs; d++) {
    if (hCenter + d < heelSegs) hOrder.push(hCenter + d);
    if (hCenter - d >= 0) hOrder.push(hCenter - d);
  }

  const heelBySeg = new Map<number, FoldFace>();
  const refHeelInside = v3(0, soleY + H * 0.4, -L * 0.2);
  for (const s of hOrder) {
    const b0 = heelLower[s];
    const b1 = heelLower[s + 1];
    const t1 = heelTop[s + 1];
    const t0 = heelTop[s];
    const qVerts = ensureOutward([b0, b1, t1, t0], refHeelInside);
    const tabs: FoldFace["tabs"] = [];
    if (sa > 0) {
      const idxB0 = qVerts.findIndex((p) => p === b0);
      const idxB1 = qVerts.findIndex((p) => p === b1);
      if ((idxB0 + 1) % 4 === idxB1) {
        tabs.push({ edgeIndex: idxB0, width: sa * 0.7, lockType: lock });
      } else if ((idxB1 + 1) % 4 === idxB0) {
        tabs.push({ edgeIndex: idxB1, width: sa * 0.7, lockType: lock });
      }
    }
    // Elastic casing stitch line along top of heel counter
    const c0 = add3(scale3(t0, 0.8), scale3(b0, 0.2));
    const c1 = add3(scale3(t1, 0.8), scale3(b1, 0.2));
    const etchHeel: Array<[Vec3, Vec3]> = [[c0, c1]];

    let face: FoldFace;
    if (s === hCenter) {
      face = {
        id: hId++,
        verts3D: qVerts,
        parentId: null,
        unfoldAngle: 0,
        foldKind: "roll",
        fillColor: colors.heel,
        tabs,
        etchSegments3D: etchHeel,
      };
    } else if (s > hCenter) {
      const parent = heelBySeg.get(s - 1)!;
      face = makeChildFace(hId++, parent, qVerts, b0, t0, true, colors.heel, tabs, etchHeel);
    } else {
      const parent = heelBySeg.get(s + 1)!;
      face = makeChildFace(hId++, parent, qVerts, b1, t1, true, colors.heel, tabs, etchHeel);
    }
    heelBySeg.set(s, face);
    heelFaces.push(face);
  }

  pieces.push(
    emptyPiece(
      "heel_quarter",
      style === "oxford" ? "Eye-Stay Heel Quarters" : "Heel Counter & Elastic Casing",
      `Cut 2 outer + 2 lining · elastic channel marked`,
      heelFaces,
      v3(0, 0.25, -1),
      Math.max(1.2, L * 0.48)
    )
  );

  // Piece 4: Style-Specific Signature Component (Fringe Collar / Mary Jane Strap / Bootie Cuff / Oxford Tongue)
  if (style === "mary_jane") {
    // Arched instep button strap spanning left-to-right across the arch
    const strapSegs = 8;
    const strapW = H * 0.24;
    const strapZ = L * 0.04;
    const strapFaces: FoldFace[] = [];
    const strapArchH = H * 0.72;
    const strapHalfX = W * 0.44;
    let prev: FoldFace | null = null;
    for (let i = 0; i < strapSegs; i++) {
      const u0 = -1 + (i / strapSegs) * 2;
      const u1 = -1 + ((i + 1) / strapSegs) * 2;
      const x0 = u0 * strapHalfX;
      const x1 = u1 * strapHalfX;
      const y0 = soleY + H * 0.46 + (1 - u0 * u0) * (strapArchH - H * 0.46);
      const y1 = soleY + H * 0.46 + (1 - u1 * u1) * (strapArchH - H * 0.46);
      const p0 = v3(x0, y0, strapZ - strapW * 0.5);
      const p1 = v3(x1, y1, strapZ - strapW * 0.5);
      const p2 = v3(x1, y1, strapZ + strapW * 0.5);
      const p3 = v3(x0, y0, strapZ + strapW * 0.5);
      const verts = ensureOutward([p0, p1, p2, p3], v3(0, soleY, strapZ));
      const etch: Array<[Vec3, Vec3]> = [];
      if (i === strapSegs - 1) {
        // Buttonhole slot etch mark
        const bm0 = v3((x0 + x1) * 0.5 - strapW * 0.25, (y0 + y1) * 0.5, strapZ);
        const bm1 = v3((x0 + x1) * 0.5 + strapW * 0.25, (y0 + y1) * 0.5, strapZ);
        etch.push([bm0, bm1]);
      }
      if (!prev) {
        prev = {
          id: i,
          verts3D: verts,
          parentId: null,
          unfoldAngle: 0,
          foldKind: "roll",
          fillColor: colors.accent,
          etchSegments3D: etch.length ? etch : undefined,
        };
      } else {
        prev = makeChildFace(
          i,
          prev,
          verts,
          p0,
          p3,
          true,
          colors.accent,
          undefined,
          etch.length ? etch : undefined
        );
      }
      strapFaces.push(prev);
    }
    pieces.push(
      emptyPiece(
        "mary_jane_strap",
        "Instep Button Strap",
        "Cut 4 (2 lined straps) · buttonhole marked",
        strapFaces,
        v3(0, 1, 0.1),
        Math.max(1.0, H * 0.9)
      )
    );
  } else if (style === "oxford") {
    // Center curved shoe tongue tucked between vamp and ankle opening
    const tSegs = 6;
    const tHalfW = W * 0.25;
    const tongueFaces: FoldFace[] = [];
    let prev: FoldFace | null = null;
    for (let i = 0; i < tSegs; i++) {
      const f0 = i / tSegs;
      const f1 = (i + 1) / tSegs;
      const z0 = L * (0.16 - f0 * 0.24);
      const z1 = L * (0.16 - f1 * 0.24);
      const y0 = soleY + H * (0.58 + f0 * 0.52);
      const y1 = soleY + H * (0.58 + f1 * 0.52);
      const w0 = tHalfW * (0.85 + 0.15 * Math.sin(f0 * Math.PI));
      const w1 = tHalfW * (0.85 + 0.15 * Math.sin(f1 * Math.PI));
      const p0 = v3(-w0, y0, z0);
      const p1 = v3(w0, y0, z0);
      const p2 = v3(w1, y1, z1);
      const p3 = v3(-w1, y1, z1);
      const verts = ensureOutward([p0, p1, p2, p3], v3(0, soleY, -L * 0.2));
      if (!prev) {
        prev = {
          id: i,
          verts3D: verts,
          parentId: null,
          unfoldAngle: 0,
          foldKind: "roll",
          fillColor: colors.accent,
        };
      } else {
        prev = makeChildFace(i, prev, verts, p0, p1, true, colors.accent);
      }
      tongueFaces.push(prev);
    }
    pieces.push(
      emptyPiece(
        "oxford_tongue",
        "Center Padded Tongue",
        "Cut 2 outer + 2 lining · topstitch perimeter",
        tongueFaces,
        v3(0, 1, 0.35),
        Math.max(1.0, H * 0.9)
      )
    );
  } else {
    // Moccasin Fringe Collar OR Bootie Fold-Over Contrast Cuff wrapping ankle collar
    const cuffSegs = 14;
    const isBootie = style === "bootie";
    const cuffH = isBootie ? H * 0.44 : H * 0.34;
    const cuffTopY = soleY + H * (isBootie ? 1.18 : 0.96);
    const cuffBotY = cuffTopY - cuffH;
    const cuffRX = W * 0.44;
    const cuffRZ = L * 0.31;
    const cuffCenterZ = -L * 0.14;

    const cuffFaces: FoldFace[] = [];
    let prev: FoldFace | null = null;
    for (let i = 0; i < cuffSegs; i++) {
      const a0 = -Math.PI + (i / cuffSegs) * Math.PI * 2;
      const a1 = -Math.PI + ((i + 1) / cuffSegs) * Math.PI * 2;
      const flare = isBootie ? 1.08 : 1.12;
      const t0 = v3(Math.sin(a0) * cuffRX, cuffTopY, cuffCenterZ + Math.cos(a0) * cuffRZ);
      const t1 = v3(Math.sin(a1) * cuffRX, cuffTopY, cuffCenterZ + Math.cos(a1) * cuffRZ);
      const b1 = v3(Math.sin(a1) * cuffRX * flare, cuffBotY, cuffCenterZ + Math.cos(a1) * cuffRZ * flare);
      const b0 = v3(Math.sin(a0) * cuffRX * flare, cuffBotY, cuffCenterZ + Math.cos(a0) * cuffRZ * flare);
      const verts = ensureOutward([b0, b1, t1, t0], v3(0, cuffTopY - cuffH * 0.5, cuffCenterZ));

      // Moccasin vertical fringe snip lines on ETCH layer
      const etch: Array<[Vec3, Vec3]> = [];
      if (!isBootie) {
        const midBot = scale3(add3(b0, b1), 0.5);
        const midTop = add3(scale3(add3(t0, t1), 0.35), scale3(midBot, 0.3));
        etch.push([midBot, midTop]);
      }

      const tabs: FoldFace["tabs"] =
        sa > 0 && i === cuffSegs - 1 ? [{ edgeIndex: 1, width: sa * 0.8, lockType: lock }] : undefined;

      if (!prev) {
        prev = {
          id: i,
          verts3D: verts,
          parentId: null,
          unfoldAngle: 0,
          foldKind: "roll",
          fillColor: colors.accent,
          tabs,
          etchSegments3D: etch.length ? etch : undefined,
        };
      } else {
        prev = makeChildFace(
          i,
          prev,
          verts,
          b0,
          t0,
          true,
          colors.accent,
          tabs,
          etch.length ? etch : undefined
        );
      }
      cuffFaces.push(prev);
    }

    pieces.push(
      emptyPiece(
        isBootie ? "bootie_cuff" : "moccasin_fringe",
        isBootie ? "Fold-Over Cozy Ankle Cuff" : "Scalloped Fringe Collar Band",
        isBootie
          ? "Cut 2 on fold · contrast fleece/cotton"
          : "Cut 2 leather strips · fringe snip marks included",
        cuffFaces,
        v3(0, 1, -0.15),
        Math.max(1.0, H * 0.95)
      )
    );
  }

  const constructionLines: MotionGuideOverlay["constructionLines"] = [
    { a: v3(0, soleY, -L * 0.5), b: v3(0, soleY, L * 0.5), color: "#1d4ed8", group: "profile" },
    { a: v3(-W * 0.5, soleY, L * 0.12), b: v3(W * 0.5, soleY, L * 0.12), color: "#d97706", group: "construction", dashed: true },
    { a: v3(0, soleY, -L * 0.45), b: v3(0, soleY + H, -L * 0.45), color: "#dc2626", group: "true_length" },
  ];

  const motionGuide: MotionGuideOverlay = {
    method: "Apparel Sloper & Seam Drafting",
    constructionLines,
    steps: [
      {
        title: `1. Draft Anatomical Baby Sole (${sizeSpec.label})`,
        formula: `Sole ${L.toFixed(2)} × ${W.toFixed(2)} ${params.unit} + ${sa.toFixed(2)} ${params.unit} seam`,
        explanation:
          "Cut 2 mirrored soles in suede/non-slip leather plus 2 soft cotton lining soles. Align center-toe and center-heel notches before basting.",
        highlightMode: "profile",
      },
      {
        title: "2. Ease Toe Vamp to Front Sole Perimeter",
        formula: `Match CF notch to toe tip · gather excess gently along curved vamp`,
        explanation:
          "Pin the Toe Vamp right-sides-together along the front half of the sole. Clip curves inside the seam allowance every 3/8 inch so the toe turns smoothly.",
        highlightMode: "construction",
      },
      {
        title: "3. Stitch Heel Counter & Elastic Channel",
        formula: `Ankle Height H = ${H.toFixed(2)} ${params.unit} · insert 1/4" soft knit elastic`,
        explanation:
          "Sew the Heel Counter overlap tabs to the Toe Vamp side edges, then topstitch the elastic channel to keep the baby shoe snug on kicking feet.",
        highlightMode: "true_length",
      },
      {
        title: `4. Attach ${styleSpec.label} Trim & Turn Right-Side Out`,
        formula: `${pieces.length} ready-to-cut pattern pieces · mirror for Left & Right pair`,
        explanation:
          "Attach the collar fringe, cuff, button strap, or tongue before final sole closure. Scrub Unfold to 100% or export SVG/DXF at 1:1 scale for cutting.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Apparel Sloper & Seam Drafting",
    title: `${sizeSpec.ageRange} ${styleSpec.label} Shoe`,
    pieces,
    motionGuide,
  };
}

// ============================================================================
// 2. BABY & TODDLER HATS (Sun/Bucket Hat, 6-Panel Beanie, Pixie Bonnet, Pilot Cap)
// ============================================================================
export function buildBabyHat(params: FittingParams): SewingGeneratorOutput {
  const circ = Math.max(params.unit === "mm" ? 280 : 11, params.inletDiameter);
  const R = circ / (Math.PI * 2);
  const H = Math.max(params.unit === "mm" ? 90 : 3.5, params.height);
  const brimW = Math.max(params.unit === "mm" ? 25 : 1.0, params.eaveOverhang);
  const sa = Math.max(0, params.seamAllowance);
  const lock = params.seamLockType;
  const style = params.babyHatStyle ?? "sun_hat";
  const panels = Math.max(4, Math.min(8, Math.round(params.papercraftSides || 6)));
  const sizeSpec = BABY_HAT_SIZES.find((s) => s.id === params.babyHatSize) ?? BABY_HAT_SIZES[3];
  const styleSpec = BABY_HAT_STYLES.find((s) => s.id === style) ?? BABY_HAT_STYLES[0];

  const colors =
    style === "sun_hat"
      ? { crown: "#8eb8cc", side: "#74a3ba", brim: "#f2d6a2", accent: "#e5b869" }
      : style === "beanie_6panel"
        ? { crown: "#78927c", side: "#92ab95", brim: "#d9a566", accent: "#d9a566" }
        : style === "pixie_bonnet"
          ? { crown: "#d69ca1", side: "#c4848a", brim: "#f5eee4", accent: "#e3b8bc" }
          : { crown: "#5a6c7d", side: "#485868", brim: "#c88a55", accent: "#ebe2d2" };

  const pieces: PatternPiece[] = [];
  const constructionLines: MotionGuideOverlay["constructionLines"] = [];

  if (style === "sun_hat") {
    const segs = 20;
    const rTop = R * 0.78;
    const crownBaseY = brimW * 0.45;
    const crownTopY = crownBaseY + H * 0.72;

    // Piece 1: Circular Flat Top Crown Disc
    const discFaces: FoldFace[] = [];
    const discCenter = v3(0, crownTopY, 0);
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const p0 = v3(Math.cos(a0) * rTop, crownTopY, Math.sin(a0) * rTop);
      const p1 = v3(Math.cos(a1) * rTop, crownTopY, Math.sin(a1) * rTop);
      const verts = ensureOutward([discCenter, p1, p0], v3(0, crownTopY - 2, 0));
      const etch: Array<[Vec3, Vec3]> = [];
      if (i === 0) etch.push(...grainlineXZ(0, 0, rTop * 0.48, crownTopY));
      // Quarter alignment notches
      if (i % (segs / 4) === 0) {
        etch.push([p0, add3(scale3(p0, 0.85), scale3(discCenter, 0.15))]);
      }
      discFaces.push({
        id: i,
        verts3D: verts,
        parentId: i === 0 ? null : 0,
        hingeA: discCenter,
        hingeB: p1,
        unfoldAngle: 0,
        foldKind: "roll",
        fillColor: colors.crown,
        etchSegments3D: etch.length ? etch : undefined,
      });
    }
    pieces.push(
      emptyPiece(
        "crown_disc",
        "Flat Crown Top Disc",
        `Cut 1 outer + 1 reversible lining · Ø${(rTop * 2).toFixed(2)} ${params.unit}`,
        discFaces,
        v3(0, 1, 0),
        H * 0.55
      )
    );

    // Piece 2: Tapered Side Crown Band (conical frustum -> unfolds into curved rainbow band)
    const sideFaces: FoldFace[] = [];
    let prevSide: FoldFace | null = null;
    for (let i = 0; i < segs; i++) {
      const a0 = -Math.PI + (i / segs) * Math.PI * 2;
      const a1 = -Math.PI + ((i + 1) / segs) * Math.PI * 2;
      const b0 = v3(Math.cos(a0) * R, crownBaseY, Math.sin(a0) * R);
      const b1 = v3(Math.cos(a1) * R, crownBaseY, Math.sin(a1) * R);
      const t1 = v3(Math.cos(a1) * rTop, crownTopY, Math.sin(a1) * rTop);
      const t0 = v3(Math.cos(a0) * rTop, crownTopY, Math.sin(a0) * rTop);
      const verts = ensureOutward([b0, b1, t1, t0], v3(0, (crownBaseY + crownTopY) * 0.5, 0));
      const tabs: FoldFace["tabs"] =
        sa > 0 && i === segs - 1 ? [{ edgeIndex: 1, width: sa, lockType: lock }] : undefined;
      if (!prevSide) {
        prevSide = {
          id: i,
          verts3D: verts,
          parentId: null,
          unfoldAngle: 0,
          foldKind: "roll",
          fillColor: colors.side,
          tabs,
        };
      } else {
        prevSide = makeChildFace(i, prevSide, verts, b0, t0, true, colors.side, tabs);
      }
      sideFaces.push(prevSide);
    }
    pieces.push(
      emptyPiece(
        "crown_side",
        "Tapered Side Crown Band",
        `Cut 2 outer + 2 lining · Circ ${circ.toFixed(1)} ${params.unit}`,
        sideFaces,
        v3(0, 0.25, 0),
        H * 0.25
      )
    );

    // Piece 3: Flared Sun Brim (angles outward & down 32° from headband)
    const brimAngle = (32 * Math.PI) / 180;
    const rBrimOut = R + Math.cos(brimAngle) * brimW;
    const brimEdgeY = Math.max(0.05, crownBaseY - Math.sin(brimAngle) * brimW);
    const brimFaces: FoldFace[] = [];
    let prevBrim: FoldFace | null = null;
    for (let i = 0; i < segs; i++) {
      const a0 = -Math.PI + (i / segs) * Math.PI * 2;
      const a1 = -Math.PI + ((i + 1) / segs) * Math.PI * 2;
      const in0 = v3(Math.cos(a0) * R, crownBaseY, Math.sin(a0) * R);
      const in1 = v3(Math.cos(a1) * R, crownBaseY, Math.sin(a1) * R);
      const out1 = v3(Math.cos(a1) * rBrimOut, brimEdgeY, Math.sin(a1) * rBrimOut);
      const out0 = v3(Math.cos(a0) * rBrimOut, brimEdgeY, Math.sin(a0) * rBrimOut);
      const verts = ensureOutward([in0, in1, out1, out0], v3(0, crownBaseY - 3, 0));
      // Decorative concentric top-stitch rings on brim
      const st0 = add3(scale3(in0, 0.45), scale3(out0, 0.55));
      const st1 = add3(scale3(in1, 0.45), scale3(out1, 0.55));
      const tabs: FoldFace["tabs"] =
        sa > 0 && i === segs - 1 ? [{ edgeIndex: 1, width: sa, lockType: lock }] : undefined;
      if (!prevBrim) {
        prevBrim = {
          id: i,
          verts3D: verts,
          parentId: null,
          unfoldAngle: 0,
          foldKind: "roll",
          fillColor: colors.brim,
          tabs,
          etchSegments3D: [[st0, st1]],
        };
      } else {
        prevBrim = makeChildFace(i, prevBrim, verts, in0, out0, true, colors.brim, tabs, [[st0, st1]]);
      }
      brimFaces.push(prevBrim);
    }
    pieces.push(
      emptyPiece(
        "sun_brim",
        "Flared Sun Brim",
        `Cut 2 outer + 2 lining + interfacing · ${brimW.toFixed(2)} ${params.unit} wide`,
        brimFaces,
        v3(0, -1, 0),
        H * 0.45
      )
    );

    if (params.includeChinTies) {
      const tieLen = Math.max(params.unit === "mm" ? 180 : 7.0, R * 2.4);
      const tieW = params.unit === "mm" ? 18 : 0.7;
      for (const sideSign of [-1, 1]) {
        const tx = sideSign * (R * 0.96);
        const topY = crownBaseY;
        const botY = Math.max(0.05, crownBaseY - tieLen * 0.42);
        const p0 = v3(tx, topY, -tieW * 0.5);
        const p1 = v3(tx, topY, tieW * 0.5);
        const p2 = v3(tx + sideSign * 0.35, botY, tieW * 0.5);
        const p3 = v3(tx + sideSign * 0.35, botY, -tieW * 0.5);
        pieces.push(
          emptyPiece(
            sideSign < 0 ? "tie_left" : "tie_right",
            sideSign < 0 ? "Left Chin Tie Strap" : "Right Chin Tie Strap",
            `Cut 2 strips (${(tieW * 2.5).toFixed(2)} × ${tieLen.toFixed(1)} ${params.unit})`,
            [
              {
                id: 0,
                verts3D: ensureOutward([p0, p1, p2, p3], v3(0, topY, 0)),
                parentId: null,
                unfoldAngle: 0,
                foldKind: "roll",
                fillColor: colors.accent,
              },
            ],
            v3(sideSign, -0.4, 0),
            R * 0.85
          )
        );
      }
    }

    constructionLines.push(
      { a: v3(-R, crownBaseY, 0), b: v3(R, crownBaseY, 0), color: "#1d4ed8", group: "profile" },
      { a: v3(0, crownBaseY, 0), b: v3(0, crownTopY, 0), color: "#dc2626", group: "true_length" },
      { a: v3(R, crownBaseY, 0), b: v3(rBrimOut, brimEdgeY, 0), color: "#d97706", group: "construction", dashed: true }
    );
  } else if (style === "beanie_6panel" || style === "pilot_earflap") {
    // Multi-gore spherical dome crown built from `panels` contoured petal gores!
    const isPilot = style === "pilot_earflap";
    const cuffH = isPilot ? H * 0.14 : H * 0.28;
    const domeBaseY = isPilot ? H * 0.34 : cuffH * 0.5;
    const domeH = H * (isPilot ? 0.78 : 0.88);
    const rings = 5;

    for (let g = 0; g < panels; g++) {
      const a0 = (g / panels) * Math.PI * 2;
      const a1 = ((g + 1) / panels) * Math.PI * 2;
      const goreFaces: FoldFace[] = [];
      let prev: FoldFace | null = null;
      const goreColor = g % 2 === 0 ? colors.crown : colors.side;

      for (let r = 0; r < rings; r++) {
        const phi0 = (r / rings) * (Math.PI * 0.5);
        const phi1 = ((r + 1) / rings) * (Math.PI * 0.5);
        const rad0 = Math.cos(phi0) * R;
        const rad1 = Math.cos(phi1) * R;
        const y0 = domeBaseY + Math.sin(phi0) * domeH;
        const y1 = domeBaseY + Math.sin(phi1) * domeH;

        const p0 = v3(Math.cos(a0) * rad0, y0, Math.sin(a0) * rad0);
        const p1 = v3(Math.cos(a1) * rad0, y0, Math.sin(a1) * rad0);

        let verts: Vec3[];
        if (r === rings - 1) {
          const apex = v3(0, domeBaseY + domeH, 0);
          verts = ensureOutward([p0, p1, apex], v3(0, domeBaseY, 0));
        } else {
          const p2 = v3(Math.cos(a1) * rad1, y1, Math.sin(a1) * rad1);
          const p3 = v3(Math.cos(a0) * rad1, y1, Math.sin(a0) * rad1);
          verts = ensureOutward([p0, p1, p2, p3], v3(0, domeBaseY, 0));
        }

        const tabs: FoldFace["tabs"] =
          sa > 0 && r < rings - 1 ? [{ edgeIndex: 1, width: sa * 0.65, lockType: lock }] : undefined;

        if (!prev) {
          prev = {
            id: r,
            verts3D: verts,
            parentId: null,
            unfoldAngle: 0,
            foldKind: "roll",
            fillColor: goreColor,
            tabs,
          };
        } else {
          prev = makeChildFace(r, prev, verts, p0, p1, true, goreColor, tabs);
        }
        goreFaces.push(prev);
      }

      const midA = (a0 + a1) * 0.5;
      pieces.push(
        emptyPiece(
          `crown_gore_${g + 1}`,
          `Crown Petal Gore ${g + 1}`,
          `Cut ${panels} outer + ${panels} lining · ${sa.toFixed(2)} ${params.unit} seam`,
          goreFaces,
          v3(Math.cos(midA), 0.45, Math.sin(midA)),
          R * 0.65
        )
      );
    }

    if (!isPilot) {
      // Fold-Over Knit Cuff Band for 6-Panel Beanie
      const cSegs = 16;
      const cuffFaces: FoldFace[] = [];
      let prevCuff: FoldFace | null = null;
      const cuffR = R * 1.03;
      for (let i = 0; i < cSegs; i++) {
        const a0 = -Math.PI + (i / cSegs) * Math.PI * 2;
        const a1 = -Math.PI + ((i + 1) / cSegs) * Math.PI * 2;
        const b0 = v3(Math.cos(a0) * cuffR, 0.05, Math.sin(a0) * cuffR);
        const b1 = v3(Math.cos(a1) * cuffR, 0.05, Math.sin(a1) * cuffR);
        const t1 = v3(Math.cos(a1) * cuffR, 0.05 + cuffH, Math.sin(a1) * cuffR);
        const t0 = v3(Math.cos(a0) * cuffR, 0.05 + cuffH, Math.sin(a0) * cuffR);
        const verts = ensureOutward([b0, b1, t1, t0], v3(0, cuffH * 0.5, 0));
        // Fold line midway up cuff
        const f0 = v3(Math.cos(a0) * cuffR, 0.05 + cuffH * 0.5, Math.sin(a0) * cuffR);
        const f1 = v3(Math.cos(a1) * cuffR, 0.05 + cuffH * 0.5, Math.sin(a1) * cuffR);
        if (!prevCuff) {
          prevCuff = {
            id: i,
            verts3D: verts,
            parentId: null,
            unfoldAngle: 0,
            foldKind: "roll",
            fillColor: colors.brim,
            etchSegments3D: [[f0, f1]],
          };
        } else {
          prevCuff = makeChildFace(i, prevCuff, verts, b0, t0, true, colors.brim, undefined, [[f0, f1]]);
        }
        cuffFaces.push(prevCuff);
      }
      pieces.push(
        emptyPiece(
          "beanie_cuff",
          "Fold-Over Ribbing Cuff Band",
          `Cut 1 on fold · ${circ.toFixed(1)} × ${(cuffH * 2).toFixed(2)} ${params.unit}`,
          cuffFaces,
          v3(0, -1, 0),
          H * 0.45
        )
      );
    } else {
      // Pilot Cap: Contoured Left & Right Earflaps + Front Sun Visor
      const earDrop = H * 0.42;
      for (const sideSign of [-1, 1]) {
        const earFaces: FoldFace[] = [];
        const earSpan = 0.65; // radians around +/- X
        const baseA = sideSign > 0 ? 0 : Math.PI;
        const eSteps = 6;
        const pTop0 = v3(Math.cos(baseA - earSpan) * R, domeBaseY, Math.sin(baseA - earSpan) * R);
        const pTop1 = v3(Math.cos(baseA + earSpan) * R, domeBaseY, Math.sin(baseA + earSpan) * R);
        const eCenter = scale3(add3(pTop0, pTop1), 0.5);
        for (let i = 0; i < eSteps; i++) {
          const u0 = i / eSteps;
          const u1 = (i + 1) / eSteps;
          const ang0 = baseA - earSpan + u0 * earSpan * 2;
          const ang1 = baseA - earSpan + u1 * earSpan * 2;
          const drop0 = Math.sin(u0 * Math.PI) * earDrop;
          const drop1 = Math.sin(u1 * Math.PI) * earDrop;
          const q0 = v3(Math.cos(ang0) * R * 1.02, domeBaseY - drop0, Math.sin(ang0) * R * 1.02);
          const q1 = v3(Math.cos(ang1) * R * 1.02, domeBaseY - drop1, Math.sin(ang1) * R * 1.02);
          const verts = ensureOutward([eCenter, q0, q1], v3(0, domeBaseY - earDrop * 0.4, 0));
          earFaces.push({
            id: i,
            verts3D: verts,
            parentId: i === 0 ? null : 0,
            hingeA: eCenter,
            hingeB: q0,
            unfoldAngle: 0,
            foldKind: "roll",
            fillColor: colors.accent,
          });
        }
        pieces.push(
          emptyPiece(
            sideSign < 0 ? "earflap_left" : "earflap_right",
            sideSign < 0 ? "Left Contoured Earflap" : "Right Contoured Earflap",
            "Cut 2 outer + 2 sherpa lining",
            earFaces,
            v3(sideSign, -0.45, 0),
            R * 0.85
          )
        );
      }

      // Front Curved Sun Visor (centered on +Z)
      const vSegs = 8;
      const vFaces: FoldFace[] = [];
      let prevV: FoldFace | null = null;
      for (let i = 0; i < vSegs; i++) {
        const u0 = -1 + (i / vSegs) * 2;
        const u1 = -1 + ((i + 1) / vSegs) * 2;
        const ang0 = Math.PI * 0.5 + u0 * 0.92;
        const ang1 = Math.PI * 0.5 + u1 * 0.92;
        const ext0 = Math.cos(u0 * Math.PI * 0.5) * brimW;
        const ext1 = Math.cos(u1 * Math.PI * 0.5) * brimW;
        const in0 = v3(Math.cos(ang0) * R, domeBaseY, Math.sin(ang0) * R);
        const in1 = v3(Math.cos(ang1) * R, domeBaseY, Math.sin(ang1) * R);
        const out1 = v3(Math.cos(ang1) * (R + ext1), domeBaseY - ext1 * 0.25, Math.sin(ang1) * (R + ext1));
        const out0 = v3(Math.cos(ang0) * (R + ext0), domeBaseY - ext0 * 0.25, Math.sin(ang0) * (R + ext0));
        const verts = ensureOutward([in0, in1, out1, out0], v3(0, domeBaseY - 2, 0));
        if (!prevV) {
          prevV = {
            id: i,
            verts3D: verts,
            parentId: null,
            unfoldAngle: 0,
            foldKind: "roll",
            fillColor: colors.brim,
          };
        } else {
          prevV = makeChildFace(i, prevV, verts, in0, out0, true, colors.brim);
        }
        vFaces.push(prevV);
      }
      pieces.push(
        emptyPiece(
          "pilot_visor",
          "Curved Front Visor Bill",
          `Cut 2 fabric + 1 stiff interfacing · ${brimW.toFixed(2)} ${params.unit} reach`,
          vFaces,
          v3(0, -0.2, 1),
          R * 0.8
        )
      );
    }

    constructionLines.push(
      { a: v3(-R, domeBaseY, 0), b: v3(R, domeBaseY, 0), color: "#1d4ed8", group: "profile" },
      { a: v3(0, domeBaseY, 0), b: v3(0, domeBaseY + domeH, 0), color: "#dc2626", group: "true_length" }
    );
  } else {
    // Vintage Pixie Bonnet: Left & Right Pointed Hood Panels + Front Face Trim + Chin Ties
    const hoodDepth = R * 1.95;
    const hoodH = H * 1.08;
    const baseY = 0.25;
    // Outline of each pixie hood side profile in (Z, Y), bowed gently in +/- X
    const profileZY: Array<[number, number]> = [
      [hoodDepth * 0.48, baseY], // lower chin corner
      [hoodDepth * 0.54, baseY + hoodH * 0.48], // front cheek edge
      [hoodDepth * 0.42, baseY + hoodH * 0.92], // forehead brow
      [hoodDepth * 0.02, baseY + hoodH * 1.02], // top crown
      [-hoodDepth * 0.62, baseY + hoodH * 1.08], // iconic pointed pixie peak!
      [-hoodDepth * 0.42, baseY + hoodH * 0.52], // back nape curve
      [-hoodDepth * 0.22, baseY + hoodH * 0.06], // lower neck base
    ];

    for (const sideSign of [-1, 1]) {
      const sideFaces: FoldFace[] = [];
      const center3D = v3(sideSign * R * 0.94, baseY + hoodH * 0.52, 0);
      const ring3D = profileZY.map(([pz, py], idx) => {
        // Center-back seam (indices 3, 4, 5) meets at X = 0; cheek/side bows out to +/- R
        const onCenterSeam = idx >= 3 && idx <= 5;
        const px = onCenterSeam ? sideSign * 0.04 : sideSign * R * (idx === 2 ? 0.58 : 0.92);
        return v3(px, py, pz);
      });
      for (let i = 0; i < ring3D.length; i++) {
        const a = ring3D[i];
        const b = ring3D[(i + 1) % ring3D.length];
        const verts = ensureOutward([center3D, a, b], v3(0, baseY + hoodH * 0.5, 0));
        const tabs: FoldFace["tabs"] =
          sa > 0 && i >= 2 && i <= 4 ? [{ edgeIndex: 1, width: sa * 0.85, lockType: lock }] : undefined;
        sideFaces.push({
          id: i,
          verts3D: verts,
          parentId: i === 0 ? null : 0,
          hingeA: center3D,
          hingeB: a,
          unfoldAngle: 0,
          foldKind: "roll",
          fillColor: sideSign < 0 ? colors.crown : colors.side,
          tabs,
        });
      }
      pieces.push(
        emptyPiece(
          sideSign < 0 ? "bonnet_left" : "bonnet_right",
          sideSign < 0 ? "Left Pixie Hood Panel" : "Right Pixie Hood Panel",
          `Cut 2 outer + 2 lining (mirrored) · ${sa.toFixed(2)} ${params.unit} seam`,
          sideFaces,
          v3(sideSign, 0.2, -0.15),
          R * 0.85
        )
      );
    }

    // Front Face-Framing Folded Brim Strip
    const trimSegs = 10;
    const trimW = Math.min(brimW, R * 0.72);
    const trimFaces: FoldFace[] = [];
    let prevT: FoldFace | null = null;
    for (let i = 0; i < trimSegs; i++) {
      const a0 = -Math.PI * 0.5 + (i / trimSegs) * Math.PI;
      const a1 = -Math.PI * 0.5 + ((i + 1) / trimSegs) * Math.PI;
      const x0 = Math.sin(a0) * R * 0.94;
      const x1 = Math.sin(a1) * R * 0.94;
      const y0 = baseY + hoodH * 0.45 + Math.cos(a0) * hoodH * 0.5;
      const y1 = baseY + hoodH * 0.45 + Math.cos(a1) * hoodH * 0.5;
      const zIn = hoodDepth * 0.48;
      const zOut = zIn + trimW;
      const p0 = v3(x0, y0, zIn);
      const p1 = v3(x1, y1, zIn);
      const p2 = v3(x1 * 1.05, y1 + 0.08, zOut);
      const p3 = v3(x0 * 1.05, y0 + 0.08, zOut);
      const verts = ensureOutward([p0, p1, p2, p3], v3(0, baseY + hoodH * 0.4, zIn - 1));
      if (!prevT) {
        prevT = {
          id: i,
          verts3D: verts,
          parentId: null,
          unfoldAngle: 0,
          foldKind: "roll",
          fillColor: colors.brim,
        };
      } else {
        prevT = makeChildFace(i, prevT, verts, p0, p3, true, colors.brim);
      }
      trimFaces.push(prevT);
    }
    pieces.push(
      emptyPiece(
        "bonnet_brim",
        "Front Face-Framing Brim Cuff",
        `Cut 1 on fold · ${trimW.toFixed(2)} ${params.unit} folded trim`,
        trimFaces,
        v3(0, 0.15, 1),
        R * 0.9
      )
    );

    constructionLines.push(
      { a: v3(0, baseY + hoodH, hoodDepth * 0.4), b: v3(0, baseY + hoodH * 1.08, -hoodDepth * 0.62), color: "#dc2626", group: "true_length" },
      { a: v3(-R, baseY + hoodH * 0.5, hoodDepth * 0.48), b: v3(R, baseY + hoodH * 0.5, hoodDepth * 0.48), color: "#1d4ed8", group: "profile" }
    );
  }

  const motionGuide: MotionGuideOverlay = {
    method: "Apparel Sloper & Seam Drafting",
    constructionLines,
    steps: [
      {
        title: `1. Fit Head Circumference (${sizeSpec.label})`,
        formula: `Head Circ = ${circ.toFixed(1)} ${params.unit} · Crown Depth = ${H.toFixed(2)} ${params.unit}`,
        explanation:
          "All hat pieces include ease for comfortable baby wear plus uniform fabric seam allowances. Print at 100% scale and check the calibration square.",
        highlightMode: "profile",
      },
      {
        title: "2. Construct Outer Shell & Reversible Lining",
        formula: `Seam Allowance = ${sa.toFixed(2)} ${params.unit} · press seams open or grade`,
        explanation:
          "Sew both the outer shell and lining separately, matching quarter-point notches on the crown disc, gores, and brim.",
        highlightMode: "construction",
      },
      {
        title: "3. Bag Out Brim & Add Chin Ties",
        formula: `Brim Width = ${brimW.toFixed(2)} ${params.unit} · concentric topstitching stabilizes brim`,
        explanation:
          "Sandwich optional chin ties between outer and lining layers at the side seams, stitch around the brim, clip curves, turn right-side out, and topstitch.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    method: "Apparel Sloper & Seam Drafting",
    title: `${sizeSpec.label.split(" (")[0]} ${styleSpec.label}`,
    pieces,
    motionGuide,
  };
}

// ============================================================================
// 3. QUILT PATTERN & BORDER STUDIO (8 Designs × 7 Border Styles × 6 Colorways)
// ============================================================================

interface QuiltPatch {
  pts: Array<[number, number]>; // [x, z] coordinates in quilt plane
  color: string;
}

/** Generates exact geometric sub-patches inside rectangle [x0..x0+s, z0..z0+s] for any quilt block */
function generateQuiltBlockPatches(
  design: FittingParams["quiltDesign"],
  x0: number,
  z0: number,
  s: number,
  pal: QuiltPaletteSpec,
  altFlag: boolean
): QuiltPatch[] {
  const patches: QuiltPatch[] = [];
  const C1 = altFlag ? pal.secondary : pal.primary;
  const C2 = altFlag ? pal.primary : pal.secondary;
  const ACC = pal.accent;
  const BG = pal.background;

  const rect = (rx: number, rz: number, rw: number, rh: number, color: string) => {
    patches.push({
      pts: [
        [x0 + rx * s, z0 + rz * s],
        [x0 + (rx + rw) * s, z0 + rz * s],
        [x0 + (rx + rw) * s, z0 + (rz + rh) * s],
        [x0 + rx * s, z0 + (rz + rh) * s],
      ],
      color,
    });
  };

  const tri = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    cx: number,
    cz: number,
    color: string
  ) => {
    patches.push({
      pts: [
        [x0 + ax * s, z0 + az * s],
        [x0 + bx * s, z0 + bz * s],
        [x0 + cx * s, z0 + cz * s],
      ],
      color,
    });
  };

  if (design === "nine_patch") {
    const step = 1 / 3;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const isCenter = r === 1 && c === 1;
        const isOdd = (r + c) % 2 === 0;
        const col = isCenter ? ACC : isOdd ? C1 : BG;
        rect(c * step, r * step, step, step, col);
      }
    }
  } else if (design === "pinwheel") {
    // 4 quadrants, each split into 2 spinning HSTs
    // Top-left (0..0.5, 0..0.5)
    tri(0, 0, 0.5, 0, 0.5, 0.5, C1);
    tri(0, 0, 0.5, 0.5, 0, 0.5, BG);
    // Top-right (0.5..1, 0..0.5)
    tri(0.5, 0, 1, 0, 0.5, 0.5, BG);
    tri(1, 0, 1, 0.5, 0.5, 0.5, C2);
    // Bottom-right (0.5..1, 0.5..1)
    tri(0.5, 0.5, 1, 0.5, 1, 1, BG);
    tri(0.5, 0.5, 1, 1, 0.5, 1, C1);
    // Bottom-left (0..0.5, 0.5..1)
    tri(0, 0.5, 0.5, 0.5, 0, 1, C2);
    tri(0.5, 0.5, 0.5, 1, 0, 1, BG);
  } else if (design === "flying_geese") {
    // 2 columns × 4 stacked flying geese units (pointing up on col 0, down on col 1)
    for (let col = 0; col < 2; col++) {
      const cx0 = col * 0.5;
      const cx1 = cx0 + 0.5;
      const cxM = cx0 + 0.25;
      const pointUp = (col === 0) !== altFlag;
      for (let row = 0; row < 4; row++) {
        const rz0 = row * 0.25;
        const rz1 = rz0 + 0.25;
        const gooseCol = row % 2 === 0 ? C1 : row === 1 ? ACC : C2;
        if (pointUp) {
          tri(cx0, rz1, cx1, rz1, cxM, rz0, gooseCol);
          tri(cx0, rz0, cxM, rz0, cx0, rz1, BG);
          tri(cxM, rz0, cx1, rz0, cx1, rz1, BG);
        } else {
          tri(cx0, rz0, cx1, rz0, cxM, rz1, gooseCol);
          tri(cx0, rz0, cx0, rz1, cxM, rz1, BG);
          tri(cx1, rz0, cxM, rz1, cx1, rz1, BG);
        }
      }
    }
  } else if (design === "ohio_star") {
    const t = 1 / 3;
    const t2 = 2 / 3;
    // 4 Corner background squares + Accent center square
    rect(0, 0, t, t, BG);
    rect(t2, 0, t, t, BG);
    rect(0, t2, t, t, BG);
    rect(t2, t2, t, t, BG);
    rect(t, t, t, t, ACC);

    // 4 Quarter-Square Triangle hourglass units on N/S/E/W edges
    const qst = (qx: number, qz: number, topC: string, rightC: string, botC: string, leftC: string) => {
      const mx = qx + t * 0.5;
      const mz = qz + t * 0.5;
      tri(qx, qz, qx + t, qz, mx, mz, topC);
      tri(qx + t, qz, qx + t, qz + t, mx, mz, rightC);
      tri(qx + t, qz + t, qx, qz + t, mx, mz, botC);
      tri(qx, qz + t, qx, qz, mx, mz, leftC);
    };
    qst(t, 0, BG, C1, C2, C1); // North
    qst(t, t2, C2, C1, BG, C1); // South
    qst(0, t, C1, C2, C1, BG); // West
    qst(t2, t, C1, BG, C1, C2); // East
  } else if (design === "log_cabin") {
    // 5×5 grid units (u = 0.2): hearth center + 2 concentric light/dark spiral rounds
    const u = 0.2;
    rect(2 * u, 2 * u, u, u, ACC); // Hearth center
    // Round 1 (Light on Top/Right, Dark on Bottom/Left)
    rect(2 * u, u, u, u, BG);
    rect(3 * u, u, u, 2 * u, C2);
    rect(u, 3 * u, 3 * u, u, C1);
    rect(u, u, u, 2 * u, pal.outerBorder);
    // Round 2
    rect(u, 0, 3 * u, u, BG);
    rect(4 * u, 0, u, 4 * u, C2);
    rect(0, 4 * u, 5 * u, u, C1);
    rect(0, 0, u, 4 * u, pal.outerBorder);
  } else if (design === "sawtooth_star") {
    // Classic 4×4 grid: large center square (0.25..0.75), 4 corners, 4 flying geese star points
    rect(0, 0, 0.25, 0.25, BG);
    rect(0.75, 0, 0.25, 0.25, BG);
    rect(0, 0.75, 0.25, 0.25, BG);
    rect(0.75, 0.75, 0.25, 0.25, BG);
    rect(0.25, 0.25, 0.5, 0.5, ACC);
    // Top geese pointing up
    tri(0.25, 0.25, 0.5, 0.25, 0.375, 0, C1);
    tri(0.5, 0.25, 0.75, 0.25, 0.625, 0, C1);
    tri(0.25, 0, 0.375, 0, 0.25, 0.25, BG);
    tri(0.375, 0, 0.625, 0, 0.5, 0.25, BG);
    tri(0.625, 0, 0.75, 0, 0.75, 0.25, BG);
    // Bottom geese pointing down
    tri(0.25, 0.75, 0.5, 0.75, 0.375, 1, C1);
    tri(0.5, 0.75, 0.75, 0.75, 0.625, 1, C1);
    tri(0.25, 0.75, 0.375, 1, 0.25, 1, BG);
    tri(0.375, 1, 0.5, 0.75, 0.625, 1, BG);
    tri(0.75, 0.75, 0.75, 1, 0.625, 1, BG);
    // Left geese pointing left
    tri(0.25, 0.25, 0.25, 0.5, 0, 0.375, C2);
    tri(0.25, 0.5, 0.25, 0.75, 0, 0.625, C2);
    tri(0, 0.25, 0.25, 0.25, 0, 0.375, BG);
    tri(0, 0.375, 0.25, 0.5, 0, 0.625, BG);
    tri(0, 0.625, 0.25, 0.75, 0, 0.75, BG);
    // Right geese pointing right
    tri(0.75, 0.25, 0.75, 0.5, 1, 0.375, C2);
    tri(0.75, 0.5, 0.75, 0.75, 1, 0.625, C2);
    tri(0.75, 0.25, 1, 0.25, 1, 0.375, BG);
    tri(1, 0.375, 0.75, 0.5, 1, 0.625, BG);
    tri(0.75, 0.75, 1, 0.625, 1, 0.75, BG);
  } else if (design === "churn_dash") {
    const t = 1 / 3;
    const t2 = 2 / 3;
    rect(t, t, t, t, ACC); // Center
    // 4 Edge split rail bars
    rect(t, 0, t, t * 0.5, C1);
    rect(t, t * 0.5, t, t * 0.5, BG);
    rect(t, t2, t, t * 0.5, BG);
    rect(t, t2 + t * 0.5, t, t * 0.5, C1);
    rect(0, t, t * 0.5, t, C2);
    rect(t * 0.5, t, t * 0.5, t, BG);
    rect(t2, t, t * 0.5, t, BG);
    rect(t2 + t * 0.5, t, t * 0.5, t, C2);
    // 4 Corner HSTs pointing outward
    tri(0, 0, t, 0, 0, t, BG);
    tri(t, 0, t, t, 0, t, C1);
    tri(t2, 0, 1, 0, 1, t, BG);
    tri(t2, 0, 1, t, t2, t, C1);
    tri(0, t2, t, t2, t, 1, C1);
    tri(0, t2, t, 1, 0, 1, BG);
    tri(t2, t2, 1, t2, t2, 1, C1);
    tri(1, t2, 1, 1, t2, 1, BG);
  } else if (design === "chevron_hst") {
    // Modern Chevron / Zigzag HST (2×2 pairs of bold directional triangles)
    const half = 0.5;
    for (let r = 0; r < 2; r++) {
      const zA = r * half;
      const zB = zA + half;
      const colMain = r === 0 ? C1 : ACC;
      // Left half diagonal up-right, Right half diagonal down-right -> crisp chevron peak!
      tri(0, zB, 0.5, zA, 0.5, zB, colMain);
      tri(0, zA, 0.5, zA, 0, zB, BG);
      tri(0.5, zA, 1, zB, 0.5, zB, colMain);
      tri(0.5, zA, 1, zA, 1, zB, BG);
    }
  } else if (design === "flower_of_life") {
    // Sacred Geometry: 6-Petal Flower of Life Rosette inside a regular hexagram halo,
    // cleanly tiled edge-to-edge to [0..1, 0..1] using exact non-overlapping convex polygons.
    const cx = 0.5;
    const cz = 0.5;
    const poly = (pts: Array<[number, number]>, color: string) => {
      patches.push({
        pts: pts.map(([px, pz]) => [x0 + px * s, z0 + pz * s]),
        color,
      });
    };
    const rOuter = 0.48; // Outer hexagon vertices touching square margin
    const rMid = rOuter * 0.54; // Petal waist ring
    const rPetal = rOuter * 0.86; // Outer petal tip ring
    const hexPt = (r: number, deg: number): [number, number] => {
      const a = (deg * Math.PI) / 180;
      return [cx + r * Math.cos(a), cz + r * Math.sin(a)];
    };

    // 6-fold Seed of Life core: 6 pointed vesica petals radiating from center + 6 interstitial background wedges
    for (let k = 0; k < 6; k++) {
      const a0 = k * 60 - 90;
      const aMidL = a0 - 18;
      const aMidR = a0 + 18;
      const aNext = (k + 1) * 60 - 90;
      const aMidGap = a0 + 30;

      const tip = hexPt(rPetal, a0);
      const waistL = hexPt(rMid, aMidL);
      const waistR = hexPt(rMid, aMidR);
      const outerA = hexPt(rOuter, a0);
      const outerGap = hexPt(rOuter, aMidGap);
      const outerB = hexPt(rOuter, aNext);
      const nextWaistL = hexPt(rMid, aNext - 18);

      // Central Seed Petal (kite split cleanly into 2 triangles or 4-pt convex kite)
      const petalColor = k % 2 === 0 ? C1 : C2;
      poly([[cx, cz], waistL, tip, waistR], petalColor);

      // Interstitial golden inner seed triangle between waistR and nextWaistL
      poly([[cx, cz], waistR, nextWaistL], BG);

      // Outer interlocking Flower-of-Life second-ring petal (diamond between adjacent tips)
      const outerTipA = hexPt(rPetal, a0);
      const outerTipB = hexPt(rPetal, aNext);
      poly([waistR, outerTipA, outerGap, nextWaistL], ACC);
      poly([nextWaistL, outerGap, outerTipB], C2);

      // Outer hex halo cap behind each petal tip
      poly([outerTipA, outerA, outerGap], pal.outerBorder);
      poly([outerGap, outerB, outerTipB], pal.outerBorder);
    }

    // Fill the 4 corners between the vertical-pointed outer hexagon and unit square [0..1, 0..1]
    const topV = hexPt(rOuter, -90);
    const topR = hexPt(rOuter, -30);
    const botR = hexPt(rOuter, 30);
    const botV = hexPt(rOuter, 90);
    const botL = hexPt(rOuter, 150);
    const topL = hexPt(rOuter, 210);

    // Top-left & top-right corner framing triangles
    poly([[0, 0], topV, topL], BG);
    poly([[0, 0], [1, 0], topV], BG);
    poly([[1, 0], topR, topV], BG);
    // Left & right side framing trapezoids/triangles
    poly([[0, 0], topL, botL, [0, 1]], BG);
    poly([[1, 0], [1, 1], botR, topR], BG);
    // Bottom-left & bottom-right corner framing triangles
    poly([[0, 1], botL, botV], BG);
    poly([[0, 1], botV, [1, 1]], BG);
    poly([[1, 1], botV, botR], BG);
  } else if (design === "metatrons_cube") {
    // Sacred Geometry: Metatron's Cube — central isometric cube inside inscribed hexagram & Fruit-of-Life starburst
    const cx = 0.5;
    const cz = 0.5;
    const poly = (pts: Array<[number, number]>, color: string) => {
      patches.push({
        pts: pts.map(([px, pz]) => [x0 + px * s, z0 + pz * s]),
        color,
      });
    };
    const rOut = 0.48;
    const rIn = rOut * 0.57735; // Exact inner hexagon radius of regular hexagram (rOut / sqrt(3))
    const rCube = rIn * 0.62;
    const hexPt = (r: number, deg: number): [number, number] => {
      const a = (deg * Math.PI) / 180;
      return [cx + r * Math.cos(a), cz + r * Math.sin(a)];
    };

    // 1. Central Isometric 3D Cube (3 shaded rhombi meeting at center)
    const cPts: Array<[number, number]> = [];
    for (let k = 0; k < 6; k++) cPts.push(hexPt(rCube, k * 60 - 90));
    poly([[cx, cz], cPts[5], cPts[0], cPts[1]], ACC); // Top luminous face
    poly([[cx, cz], cPts[1], cPts[2], cPts[3]], C1); // Right mid-tone face
    poly([[cx, cz], cPts[3], cPts[4], cPts[5]], pal.outerBorder); // Left deep shadow face

    // 2. Inner Hexagram collar between central cube (cPts) and inner hexagram ring (iPts at 30 deg offset)
    const iPts: Array<[number, number]> = [];
    const oPts: Array<[number, number]> = [];
    for (let k = 0; k < 6; k++) {
      iPts.push(hexPt(rIn, k * 60 - 60));
      oPts.push(hexPt(rOut, k * 60 - 90));
    }
    for (let k = 0; k < 6; k++) {
      const prevI = iPts[(k + 5) % 6];
      const curI = iPts[k];
      const nextC = cPts[(k + 1) % 6];
      poly([cPts[k], prevI, curI], BG);
      poly([cPts[k], curI, nextC], C2);
    }

    // 3. 6 Star-of-David outer points (triangles pointing to oPts) + 6 outer Metatron perimeter rays
    for (let k = 0; k < 6; k++) {
      const prevI = iPts[(k + 5) % 6];
      const curI = iPts[k];
      const nextO = oPts[(k + 1) % 6];
      // Star tip
      poly([prevI, oPts[k], curI], k % 2 === 0 ? C1 : ACC);
      // Outer sacred hexagon facet between adjacent star tips
      poly([oPts[k], nextO, curI], k % 2 === 0 ? C2 : pal.sashing);
    }

    // 4. Clean square-block framing around outer hexagon
    poly([[0, 0], oPts[0], oPts[5]], BG);
    poly([[0, 0], [1, 0], oPts[0]], BG);
    poly([[1, 0], oPts[1], oPts[0]], BG);
    poly([[0, 0], oPts[5], oPts[4], [0, 1]], BG);
    poly([[1, 0], [1, 1], oPts[2], oPts[1]], BG);
    poly([[0, 1], oPts[4], oPts[3]], BG);
    poly([[0, 1], oPts[3], [1, 1]], BG);
    poly([[1, 1], oPts[3], oPts[2]], BG);
  } else if (design === "sri_yantra") {
    // Sacred Geometry: Sri Yantra Mandala — central Bindu diamond, concentric interlocking Shiva/Shakti triangles,
    // 8-petal lotus ring, and 4-gate Bhupura square sanctuary border!
    const cx = 0.5;
    const cz = 0.5;
    const poly = (pts: Array<[number, number]>, color: string) => {
      patches.push({
        pts: pts.map(([px, pz]) => [x0 + px * s, z0 + pz * s]),
        color,
      });
    };

    // Outer Bhupura 4-gate frame (0..0.11 margin around perimeter)
    const m = 0.1;
    const gA = 0.36;
    const gB = 0.64;
    // Corner squares of sanctuary frame
    rect(0, 0, m, m, pal.outerBorder);
    rect(1 - m, 0, m, m, pal.outerBorder);
    rect(0, 1 - m, m, m, pal.outerBorder);
    rect(1 - m, 1 - m, m, m, pal.outerBorder);
    // 4 Edge rails + cardinal T-gates
    rect(m, 0, gA - m, m, C1);
    rect(gA, 0, gB - gA, m, ACC); // North gate
    rect(gB, 0, 1 - m - gB, m, C1);
    rect(m, 1 - m, gA - m, m, C1);
    rect(gA, 1 - m, gB - gA, m, ACC); // South gate
    rect(gB, 1 - m, 1 - m - gB, m, C1);
    rect(0, m, m, gA - m, C1);
    rect(0, gA, m, gB - gA, ACC); // West gate
    rect(0, gB, m, 1 - m - gB, C1);
    rect(1 - m, m, m, gA - m, C1);
    rect(1 - m, gA, m, gB - gA, ACC); // East gate
    rect(1 - m, gB, m, 1 - m - gB, C1);

    // Inner field [m..1-m] split into 8-petal sacred lotus ring around concentric yantra octagon
    const rLotus = 0.39;
    const rMid = 0.27;
    const rCore = 0.13;
    const octPt = (r: number, deg: number): [number, number] => {
      const a = (deg * Math.PI) / 180;
      return [cx + r * Math.cos(a), cz + r * Math.sin(a)];
    };

    // 4 corners inside Bhupura frame meeting outer lotus octagon
    const cNW: [number, number] = [m, m];
    const cNE: [number, number] = [1 - m, m];
    const cSE: [number, number] = [1 - m, 1 - m];
    const cSW: [number, number] = [m, 1 - m];
    const lPts: Array<[number, number]> = [];
    const mPts: Array<[number, number]> = [];
    const iPts: Array<[number, number]> = [];
    for (let k = 0; k < 8; k++) {
      lPts.push(octPt(rLotus, k * 45 - 90)); // N, NE, E, SE, S, SW, W, NW
      mPts.push(octPt(rMid, k * 45 - 67.5));
      iPts.push(octPt(rCore, k * 45 - 90));
    }

    // Fill gap between inner Bhupura square and outer lotus tips
    poly([cNW, [cx, m], lPts[0], lPts[7]], BG);
    poly([[cx, m], cNE, lPts[1], lPts[0]], BG);
    poly([cNE, [1 - m, cz], lPts[2], lPts[1]], BG);
    poly([[1 - m, cz], cSE, lPts[3], lPts[2]], BG);
    poly([cSE, [cx, 1 - m], lPts[4], lPts[3]], BG);
    poly([[cx, 1 - m], cSW, lPts[5], lPts[4]], BG);
    poly([cSW, [m, cz], lPts[6], lPts[5]], BG);
    poly([[m, cz], cNW, lPts[7], lPts[6]], BG);

    // 8 Lotus petals + interlocking Shakti/Shiva star ring
    for (let k = 0; k < 8; k++) {
      const prevM = mPts[(k + 7) % 8];
      const curM = mPts[k];
      const nextL = lPts[(k + 1) % 8];
      const nextI = iPts[(k + 1) % 8];
      // Lotus petal pointing outward
      poly([prevM, lPts[k], curM], k % 2 === 0 ? C2 : ACC);
      // Outer petal valley
      poly([lPts[k], nextL, curM], BG);
      // Interlocking Yantra triangle pointing inward
      poly([prevM, curM, iPts[k]], k % 2 === 0 ? C1 : pal.outerBorder);
      poly([curM, nextI, iPts[k]], k % 2 === 0 ? ACC : C2);
      // Central Bindu radiant star
      poly([[cx, cz], iPts[k], nextI], k % 2 === 0 ? ACC : C1);
    }
  } else if (design === "vesica_mandala") {
    // Sacred Geometry: 8-Fold Vesica Piscis Compass & Gothic Rose Window
    const cx = 0.5;
    const cz = 0.5;
    const poly = (pts: Array<[number, number]>, color: string) => {
      patches.push({
        pts: pts.map(([px, pz]) => [x0 + px * s, z0 + pz * s]),
        color,
      });
    };
    const pt = (r: number, deg: number): [number, number] => {
      const a = (deg * Math.PI) / 180;
      return [cx + r * Math.cos(a), cz + r * Math.sin(a)];
    };

    const r1 = 0.14;
    const r2 = 0.28;
    const r3 = 0.44;
    const rEdge = 0.5;

    // 8-sector compass mandala: 4 cardinal vesica lenses + 4 diagonal solstice beams
    for (let k = 0; k < 8; k++) {
      const a0 = k * 45 - 90;
      const aL = a0 - 22.5;
      const aR = a0 + 22.5;
      const isCardinal = k % 2 === 0;

      const p1L = pt(r1, aL);
      const p1R = pt(r1, aR);
      const p2 = pt(r2, a0);
      const p2L = pt(r2, aL);
      const p2R = pt(r2, aR);
      const p3 = pt(r3, a0);
      const p3L = pt(r3, aL);
      const p3R = pt(r3, aR);

      // Core 8-fold rosette
      poly([[cx, cz], p1L, p1R], isCardinal ? ACC : C1);
      // Inner Vesica lens lower half
      poly([p1L, p2L, p2], isCardinal ? C1 : BG);
      poly([p1R, p2, p2R], isCardinal ? C1 : BG);
      poly([p1L, p2, p1R], isCardinal ? C2 : ACC);
      // Outer Vesica lens upper half
      poly([p2L, p3, p2], isCardinal ? ACC : C2);
      poly([p2, p3, p2R], isCardinal ? ACC : C2);
      poly([p2L, p3L, p3], BG);
      poly([p3, p3R, p2R], BG);
    }

    // Perimeter octagonal sanctuary frame filling cleanly to square boundary [0..1, 0..1]
    const nEdge = pt(rEdge, -90);
    const eEdge = pt(rEdge, 0);
    const sEdge = pt(rEdge, 90);
    const wEdge = pt(rEdge, 180);
    const corners: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const edgeMids: Array<[number, number]> = [nEdge, eEdge, sEdge, wEdge];
    for (let q = 0; q < 4; q++) {
      const aCard = q * 90 - 90;
      const aDiag = aCard + 45;
      const pCard = pt(r3, aCard);
      const pMid1 = pt(r3, aCard + 22.5);
      const pDiag = pt(r3, aDiag);
      const pMid2 = pt(r3, aDiag + 22.5);
      const pNextCard = pt(r3, aCard + 90);
      const corner = corners[(q + 1) % 4];
      const eCur = edgeMids[q];
      const eNext = edgeMids[(q + 1) % 4];

      poly([eCur, corner, pMid1, pCard], pal.outerBorder);
      poly([corner, pDiag, pMid1], C1);
      poly([corner, pMid2, pDiag], C2);
      poly([corner, eNext, pNextCard, pMid2], pal.outerBorder);
    }
  } else if (design === "golden_spiral") {
    // Sacred Geometry: Golden Ratio / Fibonacci Harmonic Spiral (exact 8×8 Fibonacci subdivision
    // with faceted quarter-arc diagonal wedges tracing a sweeping golden spiral through every block!)
    const u = 1 / 8;
    const poly = (pts: Array<[number, number]>, color: string) => {
      patches.push({
        pts: pts.map(([px, pz]) => [x0 + px * s, z0 + pz * s]),
        color,
      });
    };

    // Helper: fills a square [sx..sx+sz, sz0..sz0+sz] with a 3-segment faceted quarter-circle arc
    // centered at corner `arcCorner` (0=TL, 1=TR, 2=BR, 3=BL)
    const spiralSquare = (
      sx: number,
      sy: number,
      sz: number,
      arcCorner: 0 | 1 | 2 | 3,
      innerCol: string,
      outerCol: string
    ) => {
      const corners: Array<[number, number]> = [
        [sx, sy],
        [sx + sz, sy],
        [sx + sz, sy + sz],
        [sx, sy + sz],
      ];
      const center = corners[arcCorner];
      const opp = corners[(arcCorner + 2) % 4];
      const startAngle = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5][arcCorner];
      const arcPts: Array<[number, number]> = [];
      const segs = 3;
      for (let i = 0; i <= segs; i++) {
        const a = startAngle + (i / segs) * (Math.PI * 0.5);
        arcPts.push([center[0] + Math.cos(a) * sz, center[1] + Math.sin(a) * sz]);
      }
      for (let i = 0; i < segs; i++) {
        // Inner sweeping spiral fan wedge
        poly([center, arcPts[i], arcPts[i + 1]], innerCol);
        // Outer spandrel wedge meeting opposite corner
        poly([opp, arcPts[i + 1], arcPts[i]], outerCol);
      }
    };

    // Fibonacci nested layout inside 8×8 grid (5+3=8):
    // 1. Large 5×5 square on left-top [0..5, 0..5] — arc centered at BR (5,5)
    spiralSquare(0, 0, 5 * u, 2, C1, BG);
    // 2. 3×3 square on top-right [5..8, 0..3] — arc centered at BL (5,3)
    spiralSquare(5 * u, 0, 3 * u, 3, C2, BG);
    // 3. 3×3 bottom-right corner strip split into 2×2 [6..8, 3..5] + 1×1s
    spiralSquare(6 * u, 3 * u, 2 * u, 0, ACC, pal.sashing);
    // 4. Inner 1×1 spiral eye [5..6, 4..5] & [5..6, 3..4]
    spiralSquare(5 * u, 4 * u, 1 * u, 1, C1, ACC);
    spiralSquare(5 * u, 3 * u, 1 * u, 2, pal.outerBorder, ACC);
    // 5. Lower harmonic golden band [0..8, 5..8] (height 3u = golden complement 3:5!)
    // Split into 3×3 [5..8, 5..8], 3×3 [2..5, 5..8], and 2×3 [0..2, 5..8] harmonic counter-spiral
    spiralSquare(5 * u, 5 * u, 3 * u, 0, pal.outerBorder, BG);
    spiralSquare(2 * u, 5 * u, 3 * u, 1, ACC, BG);
    spiralSquare(0, 5 * u, 2 * u, 2, C2, BG);
    rect(0, 7 * u, 2 * u, 1 * u, C1);
  } else {
    // Sacred Geometry: Merkaba (3D Isometric Star Tetrahedron)
    // Two interlocking 3D tetrahedra rendered with luminous light/mid/shadow shading
    const cx = 0.5;
    const cz = 0.5;
    const poly = (pts: Array<[number, number]>, color: string) => {
      patches.push({
        pts: pts.map(([px, pz]) => [x0 + px * s, z0 + pz * s]),
        color,
      });
    };
    const rOut = 0.48;
    const rIn = rOut * 0.57735;
    const pt = (r: number, deg: number): [number, number] => {
      const a = (deg * Math.PI) / 180;
      return [cx + r * Math.cos(a), cz + r * Math.sin(a)];
    };

    const oPts: Array<[number, number]> = [];
    const iPts: Array<[number, number]> = [];
    for (let k = 0; k < 6; k++) {
      oPts.push(pt(rOut, k * 60 - 90));
      iPts.push(pt(rIn, k * 60 - 60));
    }

    // Central octahedron core (6 radial triangles shaded in 3D isometric lighting)
    const coreShades = [ACC, C2, C1, pal.outerBorder, C1, C2];
    for (let k = 0; k < 6; k++) {
      const prevI = iPts[(k + 5) % 6];
      const curI = iPts[k];
      poly([[cx, cz], prevI, curI], coreShades[k]);

      // Each outer Merkaba tetrahedron spike split down its 3D ridge line into lit & shaded facets!
      const tip = oPts[k];
      const ridgeMid: [number, number] = [
        (prevI[0] + curI[0]) * 0.5,
        (prevI[1] + curI[1]) * 0.5,
      ];
      const isUpTetra = k % 2 === 0;
      poly([prevI, tip, ridgeMid], isUpTetra ? ACC : C2);
      poly([ridgeMid, tip, curI], isUpTetra ? C1 : pal.outerBorder);

      // Background facet between adjacent star tips
      const nextO = oPts[(k + 1) % 6];
      poly([tip, nextO, curI], BG);
    }

    // Crisp square framing around the outer Merkaba hexagon
    poly([[0, 0], oPts[0], oPts[5]], BG);
    poly([[0, 0], [1, 0], oPts[0]], BG);
    poly([[1, 0], oPts[1], oPts[0]], BG);
    poly([[0, 0], oPts[5], oPts[4], [0, 1]], BG);
    poly([[1, 0], [1, 1], oPts[2], oPts[1]], BG);
    poly([[0, 1], oPts[4], oPts[3]], BG);
    poly([[0, 1], oPts[3], [1, 1]], BG);
    poly([[1, 1], oPts[3], oPts[2]], BG);
  }

  return patches;
}

/** Converts an array of 2D [x,z] QuiltPatches into coplanar FoldFaces for a single PatternPiece */
function patchesToFaces(
  patches: QuiltPatch[],
  y: number,
  includeInternalEtch: boolean,
  seamAllowance = 0,
  addPerimeterTabs = false
): FoldFace[] {
  return patches.map((patch, idx) => {
    const verts3D = ensureOutward(
      patch.pts.map(([px, pz]) => v3(px, y, pz)),
      v3(0, y - 4, 0)
    );
    const etchSegments3D: Array<[Vec3, Vec3]> = [];
    if (includeInternalEtch) {
      for (let i = 0; i < verts3D.length; i++) {
        etchSegments3D.push([verts3D[i], verts3D[(i + 1) % verts3D.length]]);
      }
    }
    const tabs: FoldFace["tabs"] | undefined =
      addPerimeterTabs && seamAllowance > 0 && idx === 0 && patches.length === 1
        ? verts3D.map((_, edgeIndex) => ({
            edgeIndex,
            width: seamAllowance,
            lockType: "sewing_seam" as const,
          }))
        : undefined;

    return {
      id: idx,
      verts3D,
      parentId: idx === 0 ? null : 0,
      hingeA: verts3D[0],
      hingeB: verts3D[1],
      unfoldAngle: 0,
      foldKind: "roll",
      fillColor: patch.color,
      etchSegments3D: etchSegments3D.length > 0 ? etchSegments3D : undefined,
      tabs,
    };
  });
}

export function buildQuiltPattern(params: FittingParams): SewingGeneratorOutput {
  const cols = Math.max(1, Math.min(12, Math.round(params.quiltCols || 3)));
  const rows = Math.max(1, Math.min(12, Math.round(params.quiltRows || 4)));
  const B = Math.max(
    params.unit === "mm" ? 50 : 2,
    Math.min(params.unit === "mm" ? 900 : 36, params.quiltBlockSize || 8)
  );
  const sash = Math.max(0, params.quiltSashingWidth || 0);
  const sa = Math.max(0, params.seamAllowance);
  const borderStyle = params.quiltBorderStyle ?? "double";
  const borderCorner = params.quiltBorderCorner ?? "mitered";
  const innerW =
    borderStyle === "none" || borderStyle === "single"
      ? 0
      : Math.max(params.unit === "mm" ? 12 : 0.5, params.quiltInnerBorderWidth || 1.5);
  const outerW =
    borderStyle === "none"
      ? params.unit === "mm" ? 12 : 0.5 // narrow binding only
      : Math.max(params.unit === "mm" ? 25 : 1.0, params.quiltOuterBorderWidth || 3.5);

  const pal = QUILT_PALETTES.find((p) => p.id === params.quiltPalette) ?? QUILT_PALETTES[0];
  const designSpec = QUILT_DESIGNS.find((d) => d.id === params.quiltDesign) ?? QUILT_DESIGNS[0];
  const borderSpec =
    QUILT_BORDER_STYLES.find((b) => b.id === borderStyle) ?? QUILT_BORDER_STYLES[2];

  // Center field dimensions (blocks + internal sashing)
  const fieldW = cols * B + (cols - 1) * sash;
  const fieldH = rows * B + (rows - 1) * sash;
  const totalW = fieldW + 2 * (innerW + outerW);
  const totalH = fieldH + 2 * (innerW + outerW);

  const originX = -fieldW * 0.5;
  const originZ = -fieldH * 0.5;
  const quiltY = 0.08;

  const pieces: PatternPiece[] = [];
  let totalPatches = 0;

  // 1. Center Pieced Quilt Blocks (rows × cols)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bx = originX + c * (B + sash);
      const bz = originZ + r * (B + sash);
      const altFlag = params.quiltAlternateBlocks ? (r + c) % 2 === 1 : false;
      const patches = generateQuiltBlockPatches(params.quiltDesign, bx, bz, B, pal, altFlag);
      totalPatches += patches.length;
      const faces = patchesToFaces(patches, quiltY, true);
      const dx = (c - (cols - 1) * 0.5) / Math.max(1, cols * 0.5);
      const dz = (r - (rows - 1) * 0.5) / Math.max(1, rows * 0.5);
      pieces.push(
        emptyPiece(
          `block_r${r + 1}_c${c + 1}`,
          `Block R${r + 1}C${c + 1} (${designSpec.label})`,
          `${B.toFixed(1)}×${B.toFixed(1)} ${params.unit} finished · cut +${(sa * 2).toFixed(2)} ${params.unit}`,
          faces,
          v3(dx * 0.6, 0.05, dz * 0.6),
          B * 0.45
        )
      );
    }
  }

  // 2. Sashing Strips & Cornerstone Squares (when sashing > 0)
  if (sash > 0.05) {
    const sashPatches: QuiltPatch[] = [];
    // Vertical sashing strips between columns
    for (let r = 0; r < rows; r++) {
      const bz = originZ + r * (B + sash);
      for (let c = 0; c < cols - 1; c++) {
        const sx = originX + (c + 1) * B + c * sash;
        sashPatches.push({
          pts: [
            [sx, bz],
            [sx + sash, bz],
            [sx + sash, bz + B],
            [sx, bz + B],
          ],
          color: pal.sashing,
        });
      }
    }
    // Horizontal sashing strips between rows
    for (let r = 0; r < rows - 1; r++) {
      const sz = originZ + (r + 1) * B + r * sash;
      for (let c = 0; c < cols; c++) {
        const bx = originX + c * (B + sash);
        sashPatches.push({
          pts: [
            [bx, sz],
            [bx + B, sz],
            [bx + B, sz + sash],
            [bx, sz + sash],
          ],
          color: pal.sashing,
        });
      }
    }
    // Cornerstones at every sashing intersection
    for (let r = 0; r < rows - 1; r++) {
      const sz = originZ + (r + 1) * B + r * sash;
      for (let c = 0; c < cols - 1; c++) {
        const sx = originX + (c + 1) * B + c * sash;
        sashPatches.push({
          pts: [
            [sx, sz],
            [sx + sash, sz],
            [sx + sash, sz + sash],
            [sx, sz + sash],
          ],
          color: pal.accent,
        });
      }
    }
    if (sashPatches.length > 0) {
      totalPatches += sashPatches.length;
      pieces.push(
        emptyPiece(
          "sashing_grid",
          "Sashing Strips & Cornerstones",
          `${sash.toFixed(2)} ${params.unit} wide · ${(cols - 1) * rows + (rows - 1) * cols} strips + ${(cols - 1) * (rows - 1)} cornerstones`,
          patchesToFaces(sashPatches, quiltY + 0.015, true),
          v3(0, 1, 0),
          B * 0.55
        )
      );
    }
  }

  // Helper for rectangular or 45-degree mitered frame strips around box [-hw..hw, -hh..hh] of width `w`
  const addSolidFramePieces = (
    prefix: string,
    labelPrefix: string,
    hw: number,
    hh: number,
    w: number,
    color: string,
    yLevel: number,
    explodeScale: number,
    mitered: boolean
  ) => {
    const sides: Array<{
      id: string;
      name: string;
      pts: Array<[number, number]>;
      dir: Vec3;
      len: number;
    }> = mitered
      ? [
          {
            id: "top",
            name: `${labelPrefix} Top (Mitered 45°)`,
            pts: [
              [-hw - w, -hh - w],
              [hw + w, -hh - w],
              [hw, -hh],
              [-hw, -hh],
            ],
            dir: v3(0, 0.15, -1),
            len: 2 * (hw + w),
          },
          {
            id: "bottom",
            name: `${labelPrefix} Bottom (Mitered 45°)`,
            pts: [
              [-hw, hh],
              [hw, hh],
              [hw + w, hh + w],
              [-hw - w, hh + w],
            ],
            dir: v3(0, 0.15, 1),
            len: 2 * (hw + w),
          },
          {
            id: "left",
            name: `${labelPrefix} Left (Mitered 45°)`,
            pts: [
              [-hw - w, -hh - w],
              [-hw, -hh],
              [-hw, hh],
              [-hw - w, hh + w],
            ],
            dir: v3(-1, 0.15, 0),
            len: 2 * (hh + w),
          },
          {
            id: "right",
            name: `${labelPrefix} Right (Mitered 45°)`,
            pts: [
              [hw, -hh],
              [hw + w, -hh - w],
              [hw + w, hh + w],
              [hw, hh],
            ],
            dir: v3(1, 0.15, 0),
            len: 2 * (hh + w),
          },
        ]
      : [
          {
            id: "top",
            name: `${labelPrefix} Top Strip`,
            pts: [
              [-hw - w, -hh - w],
              [hw + w, -hh - w],
              [hw + w, -hh],
              [-hw - w, -hh],
            ],
            dir: v3(0, 0.15, -1),
            len: 2 * (hw + w),
          },
          {
            id: "bottom",
            name: `${labelPrefix} Bottom Strip`,
            pts: [
              [-hw - w, hh],
              [hw + w, hh],
              [hw + w, hh + w],
              [-hw - w, hh + w],
            ],
            dir: v3(0, 0.15, 1),
            len: 2 * (hw + w),
          },
          {
            id: "left",
            name: `${labelPrefix} Left Strip`,
            pts: [
              [-hw - w, -hh],
              [-hw, -hh],
              [-hw, hh],
              [-hw - w, hh],
            ],
            dir: v3(-1, 0.15, 0),
            len: 2 * hh,
          },
          {
            id: "right",
            name: `${labelPrefix} Right Strip`,
            pts: [
              [hw, -hh],
              [hw + w, -hh],
              [hw + w, hh],
              [hw, hh],
            ],
            dir: v3(1, 0.15, 0),
            len: 2 * hh,
          },
        ];

    for (const side of sides) {
      totalPatches += 1;
      pieces.push(
        emptyPiece(
          `${prefix}_${side.id}`,
          side.name,
          `Cut ${(w + sa * 2).toFixed(2)} × ${(side.len + sa * 2).toFixed(1)} ${params.unit}`,
          patchesToFaces([{ pts: side.pts, color }], yLevel, true, sa, true),
          side.dir,
          explodeScale
        )
      );
    }
  };

  // 3. Inner Stop Border (for double, cornerstone, piano-key, checkerboard, sawtooth borders)
  const fieldHW = fieldW * 0.5;
  const fieldHH = fieldH * 0.5;
  if (innerW > 0) {
    addSolidFramePieces(
      "inner_border",
      "Inner Stop Border",
      fieldHW,
      fieldHH,
      innerW,
      pal.innerBorder,
      quiltY + 0.02,
      B * 0.55,
      borderCorner === "mitered"
    );
  }

  // 4. Outer Border (supports Solid, Binding, Cornerstone Frame, Piano-Key, Checkerboard, & Sawtooth!)
  const outInnerHW = fieldHW + innerW;
  const outInnerHH = fieldHH + innerW;

  if (borderStyle === "none" || borderStyle === "single" || borderStyle === "double") {
    addSolidFramePieces(
      "outer_border",
      borderStyle === "none" ? "Quilt Binding Strip" : "Outer Framing Border",
      outInnerHW,
      outInnerHH,
      outerW,
      pal.outerBorder,
      quiltY + 0.025,
      B * 0.95,
      borderCorner === "mitered"
    );
  } else {
    // Pieced Outer Borders (Cornerstone Frame, Piano-Key, Checkerboard, Sawtooth)
    const buildPiecedSide = (
      side: "top" | "bottom" | "left" | "right",
      xStart: number,
      zStart: number,
      spanLen: number,
      isHoriz: boolean
    ): QuiltPatch[] => {
      const sidePatches: QuiltPatch[] = [];
      if (borderStyle === "cornerstone_frame") {
        const pts: Array<[number, number]> = isHoriz
          ? [
              [xStart, zStart],
              [xStart + spanLen, zStart],
              [xStart + spanLen, zStart + outerW],
              [xStart, zStart + outerW],
            ]
          : [
              [xStart, zStart],
              [xStart + outerW, zStart],
              [xStart + outerW, zStart + spanLen],
              [xStart, zStart + spanLen],
            ];
        sidePatches.push({ pts, color: pal.outerBorder });
      } else if (borderStyle === "triple_piano") {
        // Piano-Key alternating fabric bars across the outer border
        const keyTarget = Math.max(outerW * 0.45, params.unit === "mm" ? 32 : 1.25);
        const keyCount = Math.max(4, Math.round(spanLen / keyTarget));
        const keyStep = spanLen / keyCount;
        const keyColors = [pal.primary, pal.background, pal.secondary, pal.accent];
        for (let i = 0; i < keyCount; i++) {
          const col = keyColors[i % keyColors.length];
          const pts: Array<[number, number]> = isHoriz
            ? [
                [xStart + i * keyStep, zStart],
                [xStart + (i + 1) * keyStep, zStart],
                [xStart + (i + 1) * keyStep, zStart + outerW],
                [xStart + i * keyStep, zStart + outerW],
              ]
            : [
                [xStart, zStart + i * keyStep],
                [xStart + outerW, zStart + i * keyStep],
                [xStart + outerW, zStart + (i + 1) * keyStep],
                [xStart, zStart + (i + 1) * keyStep],
              ];
          sidePatches.push({ pts, color: col });
        }
      } else if (borderStyle === "checkerboard") {
        // Two-row pieced checkerboard border
        const sq = outerW * 0.5;
        const count = Math.max(4, Math.round(spanLen / sq));
        const step = spanLen / count;
        for (let row = 0; row < 2; row++) {
          for (let i = 0; i < count; i++) {
            const col = (row + i) % 2 === 0 ? pal.outerBorder : pal.background;
            const pts: Array<[number, number]> = isHoriz
              ? [
                  [xStart + i * step, zStart + row * sq],
                  [xStart + (i + 1) * step, zStart + row * sq],
                  [xStart + (i + 1) * step, zStart + (row + 1) * sq],
                  [xStart + i * step, zStart + (row + 1) * sq],
                ]
              : [
                  [xStart + row * sq, zStart + i * step],
                  [xStart + (row + 1) * sq, zStart + i * step],
                  [xStart + (row + 1) * sq, zStart + (i + 1) * step],
                  [xStart + row * sq, zStart + (i + 1) * step],
                ];
            sidePatches.push({ pts, color: col });
          }
        }
      } else {
        // Sawtooth / Flying-Geese outward-pointing triangular border
        const unitTarget = outerW * 1.6;
        const count = Math.max(3, Math.round(spanLen / unitTarget));
        const step = spanLen / count;
        for (let i = 0; i < count; i++) {
          const toothCol = i % 2 === 0 ? pal.outerBorder : pal.secondary;
          if (side === "top") {
            const a = xStart + i * step;
            const b = a + step;
            const m = a + step * 0.5;
            sidePatches.push({ pts: [[a, zStart + outerW], [b, zStart + outerW], [m, zStart]], color: toothCol });
            sidePatches.push({ pts: [[a, zStart], [m, zStart], [a, zStart + outerW]], color: pal.background });
            sidePatches.push({ pts: [[m, zStart], [b, zStart], [b, zStart + outerW]], color: pal.background });
          } else if (side === "bottom") {
            const a = xStart + i * step;
            const b = a + step;
            const m = a + step * 0.5;
            sidePatches.push({ pts: [[a, zStart], [b, zStart], [m, zStart + outerW]], color: toothCol });
            sidePatches.push({ pts: [[a, zStart], [a, zStart + outerW], [m, zStart + outerW]], color: pal.background });
            sidePatches.push({ pts: [[b, zStart], [m, zStart + outerW], [b, zStart + outerW]], color: pal.background });
          } else if (side === "left") {
            const a = zStart + i * step;
            const b = a + step;
            const m = a + step * 0.5;
            sidePatches.push({ pts: [[xStart + outerW, a], [xStart + outerW, b], [xStart, m]], color: toothCol });
            sidePatches.push({ pts: [[xStart, a], [xStart + outerW, a], [xStart, m]], color: pal.background });
            sidePatches.push({ pts: [[xStart, m], [xStart + outerW, b], [xStart, b]], color: pal.background });
          } else {
            const a = zStart + i * step;
            const b = a + step;
            const m = a + step * 0.5;
            sidePatches.push({ pts: [[xStart, a], [xStart, b], [xStart + outerW, m]], color: toothCol });
            sidePatches.push({ pts: [[xStart, a], [xStart + outerW, a], [xStart + outerW, m]], color: pal.background });
            sidePatches.push({ pts: [[xStart, b], [xStart + outerW, m], [xStart + outerW, b]], color: pal.background });
          }
        }
      }
      return sidePatches;
    };

    const piecedSides: Array<{
      side: "top" | "bottom" | "left" | "right";
      label: string;
      x: number;
      z: number;
      len: number;
      horiz: boolean;
      dir: Vec3;
    }> = [
      {
        side: "top",
        label: `Outer ${borderSpec.label.split(" (")[0]} — Top`,
        x: -outInnerHW,
        z: -outInnerHH - outerW,
        len: outInnerHW * 2,
        horiz: true,
        dir: v3(0, 0.15, -1),
      },
      {
        side: "bottom",
        label: `Outer ${borderSpec.label.split(" (")[0]} — Bottom`,
        x: -outInnerHW,
        z: outInnerHH,
        len: outInnerHW * 2,
        horiz: true,
        dir: v3(0, 0.15, 1),
      },
      {
        side: "left",
        label: `Outer ${borderSpec.label.split(" (")[0]} — Left`,
        x: -outInnerHW - outerW,
        z: -outInnerHH,
        len: outInnerHH * 2,
        horiz: false,
        dir: v3(-1, 0.15, 0),
      },
      {
        side: "right",
        label: `Outer ${borderSpec.label.split(" (")[0]} — Right`,
        x: outInnerHW,
        z: -outInnerHH,
        len: outInnerHH * 2,
        horiz: false,
        dir: v3(1, 0.15, 0),
      },
    ];

    for (const ps of piecedSides) {
      const pList = buildPiecedSide(ps.side, ps.x, ps.z, ps.len, ps.horiz);
      totalPatches += pList.length;
      pieces.push(
        emptyPiece(
          `outer_pieced_${ps.side}`,
          ps.label,
          `${outerW.toFixed(1)} × ${ps.len.toFixed(1)} ${params.unit} · ${pList.length} pieced units`,
          patchesToFaces(pList, quiltY + 0.025, true),
          ps.dir,
          B * 0.95
        )
      );
    }

    // 4 Cornerstone Border Blocks (Pieced 4-Patch or Contrasting Square)
    const corners: Array<{ id: string; cx: number; cz: number; dir: Vec3 }> = [
      { id: "nw", cx: -outInnerHW - outerW, cz: -outInnerHH - outerW, dir: v3(-1, 0.25, -1) },
      { id: "ne", cx: outInnerHW, cz: -outInnerHH - outerW, dir: v3(1, 0.25, -1) },
      { id: "sw", cx: -outInnerHW - outerW, cz: outInnerHH, dir: v3(-1, 0.25, 1) },
      { id: "se", cx: outInnerHW, cz: outInnerHH, dir: v3(1, 0.25, 1) },
    ];
    for (const cr of corners) {
      const cPatches: QuiltPatch[] =
        borderCorner === "mitered"
          ? [
              // Diagonal 45° mitered cornerstone split
              {
                pts: [
                  [cr.cx, cr.cz],
                  [cr.cx + outerW, cr.cz],
                  [cr.cx + outerW, cr.cz + outerW],
                ],
                color: pal.accent,
              },
              {
                pts: [
                  [cr.cx, cr.cz],
                  [cr.cx + outerW, cr.cz + outerW],
                  [cr.cx, cr.cz + outerW],
                ],
                color: pal.primary,
              },
            ]
          : [
              // Crisp contrasting 4-patch cornerstone
              {
                pts: [
                  [cr.cx, cr.cz],
                  [cr.cx + outerW * 0.5, cr.cz],
                  [cr.cx + outerW * 0.5, cr.cz + outerW * 0.5],
                  [cr.cx, cr.cz + outerW * 0.5],
                ],
                color: pal.accent,
              },
              {
                pts: [
                  [cr.cx + outerW * 0.5, cr.cz],
                  [cr.cx + outerW, cr.cz],
                  [cr.cx + outerW, cr.cz + outerW * 0.5],
                  [cr.cx + outerW * 0.5, cr.cz + outerW * 0.5],
                ],
                color: pal.background,
              },
              {
                pts: [
                  [cr.cx, cr.cz + outerW * 0.5],
                  [cr.cx + outerW * 0.5, cr.cz + outerW * 0.5],
                  [cr.cx + outerW * 0.5, cr.cz + outerW],
                  [cr.cx, cr.cz + outerW],
                ],
                color: pal.background,
              },
              {
                pts: [
                  [cr.cx + outerW * 0.5, cr.cz + outerW * 0.5],
                  [cr.cx + outerW, cr.cz + outerW * 0.5],
                  [cr.cx + outerW, cr.cz + outerW],
                  [cr.cx + outerW * 0.5, cr.cz + outerW],
                ],
                color: pal.accent,
              },
            ];
      totalPatches += cPatches.length;
      pieces.push(
        emptyPiece(
          `cornerstone_${cr.id}`,
          `Border Cornerstone (${cr.id.toUpperCase()})`,
          `Cut ${(outerW + sa * 2).toFixed(2)} × ${(outerW + sa * 2).toFixed(2)} ${params.unit}`,
          patchesToFaces(cPatches, quiltY + 0.03, true),
          cr.dir,
          B * 1.15
        )
      );
    }
  }

  // Yardage calculation (assuming 42" usable Width of Fabric + 15% seam/cutting buffer)
  const unitToIn = params.unit === "mm" ? 1 / 25.4 : 1;
  const areaIn2 = totalW * unitToIn * (totalH * unitToIn);
  const topYards = Math.max(0.5, Math.ceil(((areaIn2 * 1.25) / (42 * 36)) * 4) / 4);
  const backingYards = Math.max(0.75, Math.ceil((((totalW * unitToIn + 8) * (totalH * unitToIn + 8)) / (42 * 36)) * 4) / 4);

  const constructionLines: MotionGuideOverlay["constructionLines"] = [
    { a: v3(-totalW * 0.5, quiltY + 0.2, -totalH * 0.5), b: v3(totalW * 0.5, quiltY + 0.2, -totalH * 0.5), color: "#1d4ed8", group: "profile" },
    { a: v3(totalW * 0.5, quiltY + 0.2, -totalH * 0.5), b: v3(totalW * 0.5, quiltY + 0.2, totalH * 0.5), color: "#1d4ed8", group: "profile" },
    { a: v3(-fieldHW, quiltY + 0.25, -fieldHH), b: v3(fieldHW, quiltY + 0.25, fieldHH), color: "#d97706", group: "construction", dashed: true },
  ];

  const motionGuide: MotionGuideOverlay = {
    method: "Quilt Piecing & Border Drafting",
    constructionLines,
    steps: [
      {
        title: `1. Quilt Top Dimensions & Yardage (${pal.label})`,
        formula: `Finished ${totalW.toFixed(1)} × ${totalH.toFixed(1)} ${params.unit} · Top ~${topYards.toFixed(2)} yd · Backing ~${backingYards.toFixed(2)} yd`,
        explanation: `${cols}×${rows} grid of ${B.toFixed(1)} ${params.unit} ${designSpec.label} blocks (${totalPatches} total pieced patches) using a scant ${sa.toFixed(2)} ${params.unit} seam allowance.`,
        highlightMode: "profile",
      },
      {
        title: "2. Chain-Piece Center Blocks & Sashing",
        formula: sash > 0 ? `Sashing ${sash.toFixed(2)} ${params.unit} + contrasting cornerstones` : `Edge-to-edge block seams (no sashing)`,
        explanation:
          "Press seams in alternating directions so adjacent block intersections nest tightly without bulk. Use the Explode slider to inspect every assembly ring.",
        highlightMode: "construction",
      },
      {
        title: `3. Attach ${borderSpec.label} (${borderCorner === "mitered" ? "45° Mitered" : "Butted"})`,
        formula: innerW > 0 ? `Inner ${innerW.toFixed(1)} + Outer ${outerW.toFixed(1)} ${params.unit}` : `Outer ${outerW.toFixed(1)} ${params.unit}`,
        explanation:
          borderCorner === "mitered"
            ? "Leave border strips long by 2× border width + seam allowance, stop stitching 1/4\" from corners, fold diagonally at 45°, and sew the crisp miter seam."
            : "Measure the quilt center horizontally and vertically through the middle before cutting borders so the finished quilt lies perfectly flat.",
        highlightMode: "unroll",
      },
    ],
  };

  // Compute exact per-color piece counts & fabric yardage breakdown across all blocks, sashing & borders
  const roleSpec: Array<{ hex: string; label: string }> = [
    { hex: pal.primary.toLowerCase(), label: "Primary" },
    { hex: pal.secondary.toLowerCase(), label: "Secondary" },
    { hex: pal.accent.toLowerCase(), label: "Accent" },
    { hex: pal.background.toLowerCase(), label: "Background" },
    { hex: pal.sashing.toLowerCase(), label: "Sashing" },
    { hex: pal.innerBorder.toLowerCase(), label: "Inner Border" },
    { hex: pal.outerBorder.toLowerCase(), label: "Outer Border" },
  ];
  const roleLabelByHex = new Map<string, string>();
  const roleOrderByHex = new Map<string, number>();
  roleSpec.forEach((item, idx) => {
    const existing = roleLabelByHex.get(item.hex);
    if (existing) {
      if (!existing.split(" / ").includes(item.label)) {
        roleLabelByHex.set(item.hex, `${existing} / ${item.label}`);
      }
    } else {
      roleLabelByHex.set(item.hex, item.label);
      roleOrderByHex.set(item.hex, idx);
    }
  });

  const colorBuckets = new Map<
    string,
    {
      hex: string;
      blockCount: number;
      sashingAndBorderCount: number;
      areaSqUnits: number;
    }
  >();

  let totalBlockPieces = 0;
  let totalBorderAndSashingPieces = 0;

  for (const piece of pieces) {
    const isBlock = piece.id.startsWith("block_");
    for (const face of piece.faces) {
      const hex = (face.fillColor ?? pal.background).toLowerCase();
      const area = faceArea3D(face.verts3D);
      let bucket = colorBuckets.get(hex);
      if (!bucket) {
        bucket = { hex, blockCount: 0, sashingAndBorderCount: 0, areaSqUnits: 0 };
        colorBuckets.set(hex, bucket);
      }
      if (isBlock) {
        bucket.blockCount += 1;
        totalBlockPieces += 1;
      } else {
        bucket.sashingAndBorderCount += 1;
        totalBorderAndSashingPieces += 1;
      }
      bucket.areaSqUnits += area;
    }
  }

  const entries: QuiltColorCountEntry[] = Array.from(colorBuckets.values())
    .map((b) => {
      const areaIn2Color = b.areaSqUnits * unitToIn * unitToIn;
      const rawYards = (areaIn2Color * 1.28) / (42 * 36);
      const estYards42Wof = Math.max(0.25, Math.ceil(rawYards * 8) / 8);
      return {
        hex: b.hex,
        roleLabel: roleLabelByHex.get(b.hex) ?? "Fabric",
        pieceCount: b.blockCount + b.sashingAndBorderCount,
        blockCount: b.blockCount,
        sashingAndBorderCount: b.sashingAndBorderCount,
        areaSqUnits: b.areaSqUnits,
        estYards42Wof,
      };
    })
    .sort((a, b) => {
      const oa = roleOrderByHex.get(a.hex) ?? 99;
      const ob = roleOrderByHex.get(b.hex) ?? 99;
      return oa - ob;
    });

  const quiltColorSummary: QuiltColorSummary = {
    paletteLabel: pal.label,
    totalPieces: totalBlockPieces + totalBorderAndSashingPieces,
    totalBlockPieces,
    totalBorderAndSashingPieces,
    entries,
  };

  return {
    method: "Quilt Piecing & Border Drafting",
    title: `${designSpec.label} Quilt (${totalW.toFixed(0)}×${totalH.toFixed(0)} ${params.unit})`,
    pieces,
    motionGuide,
    quiltColorSummary,
  };
}
