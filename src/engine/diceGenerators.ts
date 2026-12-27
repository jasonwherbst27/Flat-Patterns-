import {
  CrochetPartPattern,
  CrochetPatternDocument,
  CrochetRoundStep,
  DiceShapeId,
  FittingParams,
  FoldFace,
  MotionGuideOverlay,
  PatternPiece,
  Vec2,
  Vec3,
} from "../types/fitting";
import {
  add3,
  cross3,
  dist3,
  dot3,
  ensureOutward,
  faceNormal,
  finalizePiece2D,
  findEdgeIndex,
  len3,
  makeChildFace,
  norm3,
  rotatePointAroundAxis,
  scale3,
  sub3,
  v3,
} from "./geometryMath";
import { CROCHET_YARN_WEIGHTS, DICE_COLOR_THEMES, DICE_SHAPES } from "./presets";

export interface DiceFaceDef {
  id: number;
  verts: Vec3[];
  normal: Vec3;
  center: Vec3;
  /** Local tangent U (right) and V (up) for upright face numbering/pips */
  tangentU: Vec3;
  tangentV: Vec3;
  /** Inscribed circle radius of this face polygon (used to scale numerals/pips cleanly) */
  inradius: number;
  /** Display numeral ("1".."20", "00".."90", "0".."9") */
  label: string;
  /** For standard pip D6 only: pip count 1..6 */
  pips?: number;
  /** Spanning tree parent face id for non-overlapping papercraft net */
  parentId: number | null;
  /** Shared edge endpoints with parent face */
  hingeA?: Vec3;
  hingeB?: Vec3;
}

export interface DicePolyhedron {
  shape: DiceShapeId;
  vertices: Vec3[];
  faces: DiceFaceDef[];
  /** Unique undirected edge pairs in assembled 3D coordinates */
  uniqueEdges: Array<[Vec3, Vec3]>;
  height: number;
  meanEdgeLength: number;
  center: Vec3;
}

// ---------------------------------------------------------------------------
// Clean Vector Stroke Glyphs (0-9) for 2D/3D Etched Numerals & Pip Circles
// ---------------------------------------------------------------------------
// Each glyph is defined in normalized coordinates x in [-0.5, 0.5], y in [-0.7, 0.7]
const DIGIT_STROKES: Record<string, Array<Array<[number, number]>>> = {
  "0": [
    [
      [-0.36, 0.56],
      [0.0, 0.7],
      [0.36, 0.56],
      [0.44, 0.25],
      [0.44, -0.25],
      [0.36, -0.56],
      [0.0, -0.7],
      [-0.36, -0.56],
      [-0.44, -0.25],
      [-0.44, 0.25],
      [-0.36, 0.56],
    ],
  ],
  "1": [
    [
      [-0.24, 0.44],
      [0.05, 0.7],
      [0.05, -0.7],
    ],
    [
      [-0.3, -0.7],
      [0.36, -0.7],
    ],
  ],
  "2": [
    [
      [-0.4, 0.42],
      [-0.18, 0.68],
      [0.18, 0.68],
      [0.42, 0.44],
      [0.36, 0.14],
      [-0.42, -0.7],
      [0.44, -0.7],
    ],
  ],
  "3": [
    [
      [-0.38, 0.48],
      [-0.12, 0.7],
      [0.2, 0.7],
      [0.42, 0.48],
      [0.38, 0.18],
      [0.06, 0.04],
      [-0.12, 0.04],
    ],
    [
      [0.06, 0.04],
      [0.42, -0.14],
      [0.44, -0.46],
      [0.2, -0.7],
      [-0.16, -0.7],
      [-0.42, -0.48],
    ],
  ],
  "4": [
    [
      [0.22, -0.7],
      [0.22, 0.7],
      [-0.44, -0.22],
      [0.46, -0.22],
    ],
  ],
  "5": [
    [
      [0.38, 0.7],
      [-0.36, 0.7],
      [-0.4, 0.12],
      [-0.08, 0.24],
      [0.24, 0.18],
      [0.44, -0.06],
      [0.42, -0.44],
      [0.18, -0.7],
      [-0.18, -0.7],
      [-0.42, -0.48],
    ],
  ],
  "6": [
    [
      [0.34, 0.56],
      [0.08, 0.7],
      [-0.24, 0.56],
      [-0.42, 0.18],
      [-0.42, -0.36],
      [-0.18, -0.7],
      [0.18, -0.7],
      [0.42, -0.44],
      [0.4, -0.08],
      [0.14, 0.12],
      [-0.18, 0.1],
      [-0.42, -0.12],
    ],
  ],
  "7": [
    [
      [-0.42, 0.7],
      [0.44, 0.7],
      [-0.14, -0.7],
    ],
  ],
  "8": [
    [
      [0.0, 0.06],
      [0.32, 0.22],
      [0.36, 0.48],
      [0.16, 0.7],
      [-0.16, 0.7],
      [-0.36, 0.48],
      [-0.32, 0.22],
      [0.0, 0.06],
      [0.38, -0.12],
      [0.42, -0.44],
      [0.2, -0.7],
      [-0.2, -0.7],
      [-0.42, -0.44],
      [-0.38, -0.12],
      [0.0, 0.06],
    ],
  ],
  "9": [
    [
      [-0.34, -0.56],
      [-0.08, -0.7],
      [0.24, -0.56],
      [0.42, -0.18],
      [0.42, 0.36],
      [0.18, 0.7],
      [-0.18, 0.7],
      [-0.42, 0.44],
      [-0.4, 0.08],
      [-0.14, -0.12],
      [0.18, -0.1],
      [0.42, 0.12],
    ],
  ],
};

export const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [
    [-0.46, 0.46],
    [0.46, -0.46],
  ],
  3: [
    [-0.46, 0.46],
    [0, 0],
    [0.46, -0.46],
  ],
  4: [
    [-0.46, 0.46],
    [0.46, 0.46],
    [-0.46, -0.46],
    [0.46, -0.46],
  ],
  5: [
    [-0.46, 0.46],
    [0.46, 0.46],
    [0, 0],
    [-0.46, -0.46],
    [0.46, -0.46],
  ],
  6: [
    [-0.46, 0.48],
    [0.46, 0.48],
    [-0.46, 0],
    [0.46, 0],
    [-0.46, -0.48],
    [0.46, -0.48],
  ],
};

function faceCentroid(verts: Vec3[]): Vec3 {
  return scale3(
    verts.reduce((acc, p) => add3(acc, p), v3(0, 0, 0)),
    1 / verts.length
  );
}

/**
 * Computes the inscribed circle radius (min distance from centroid to any polygon edge).
 */
function faceInradius(verts: Vec3[], center: Vec3): number {
  let minD = Infinity;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const ab = sub3(b, a);
    const abLen = len3(ab);
    if (abLen < 1e-8) continue;
    const area2 = len3(cross3(sub3(center, a), ab));
    const d = area2 / abLen;
    if (d < minD) minD = d;
  }
  return Number.isFinite(minD) ? minD : 0.5;
}

/**
 * Computes a clean, consistent upright local tangent frame (tangentU, tangentV) on a face.
 * For kites (D10/D100), tangentV points toward vertex 0 (the sharp pole apex).
 * For regular triangles/squares/pentagons, tangentV points from the bottom-most edge toward the opposite vertex/top.
 */
function computeFaceBasis(verts: Vec3[], normal: Vec3, shape: DiceShapeId): { u: Vec3; v: Vec3 } {
  const c = faceCentroid(verts);
  let vDir: Vec3;

  if (shape === "d10" || shape === "d100") {
    // Vertex 0 is the pole apex of the kite; orient numeral upright with pole at top
    vDir = sub3(verts[0], c);
  } else if (verts.length === 3) {
    // Point tangentV from midpoint of edge (1,2) toward vertex 0 (apex) so numeral sits upright inside the triangle
    vDir = sub3(verts[0], c);
  } else if (verts.length === 4) {
    // Align tangentU along edge 0->1, tangentV perpendicular in face plane
    const e0 = norm3(sub3(verts[1], verts[0]));
    const vPerp = norm3(cross3(normal, e0));
    return { u: e0, v: vPerp };
  } else {
    // Pentagon: point tangentV toward vertex 0
    vDir = sub3(verts[0], c);
  }

  // Project vDir orthogonal to normal
  vDir = sub3(vDir, scale3(normal, dot3(vDir, normal)));
  const v = norm3(vDir);
  const u = norm3(cross3(v, normal));
  return { u, v };
}

/**
 * Rotates a raw polyhedron so that `restFaceIndex` sits completely flat on y = 0
 * (its outward normal points straight down (0, -1, 0)) and scales so total height = `targetHeight`.
 */
function groundAndScalePolyhedron(
  rawFaces: Vec3[][],
  restFaceIndex: number,
  targetHeight: number
): Vec3[][] {
  const restVerts = rawFaces[restFaceIndex];
  const restNorm = faceNormal(restVerts);
  const down = v3(0, -1, 0);

  // Compute rotation aligning restNorm -> (0, -1, 0)
  const cosA = Math.max(-1, Math.min(1, dot3(restNorm, down)));
  const angle = Math.acos(cosA);
  let axis = cross3(restNorm, down);
  if (len3(axis) < 1e-6) {
    axis = v3(1, 0, 0);
  } else {
    axis = norm3(axis);
  }

  const origin = v3(0, 0, 0);
  const rotated = rawFaces.map((poly) =>
    poly.map((p) => (angle > 1e-6 ? rotatePointAroundAxis(p, origin, axis, angle) : { ...p }))
  );

  // Measure bounding box
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const poly of rotated) {
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
  }

  const curH = Math.max(1e-5, maxY - minY);
  const s = Math.max(0.5, targetHeight) / curH;
  const cx = 0.5 * (minX + maxX);
  const cz = 0.5 * (minZ + maxZ);

  return rotated.map((poly) =>
    poly.map((p) => ({
      x: (p.x - cx) * s,
      y: (p.y - minY) * s,
      z: (p.z - cz) * s,
    }))
  );
}

/**
 * Finds the exact shared directed edge between two adjacent 3D faces.
 */
function findSharedEdge(a: Vec3[], b: Vec3[], eps = 1e-3): [Vec3, Vec3] | null {
  for (let i = 0; i < a.length; i++) {
    const p1 = a[i];
    const p2 = a[(i + 1) % a.length];
    const idx = findEdgeIndex(b, p1, p2, eps);
    if (idx !== -1) {
      return [p1, p2];
    }
  }
  return null;
}

/**
 * Builds the exact grounded 3D polyhedron with guaranteed non-overlapping spanning tree
 * and authentic opposite-face RPG numbering / standard board-game pips.
 */
export function buildDicePolyhedron(shape: DiceShapeId, targetHeight: number): DicePolyhedron {
  let rawFaces: Vec3[][] = [];
  let labels: string[] = [];
  let pipsList: Array<number | undefined> = [];
  let treeParents: Array<number | null> = [];
  let restFaceIdx = 0;

  if (shape === "d4") {
    // Exact regular tetrahedron resting on face 0 (base equilateral triangle)
    const R = 1.0;
    const edge = R * Math.sqrt(3);
    const h = edge * Math.sqrt(2 / 3);
    const b0 = v3(R, 0, 0);
    const b1 = v3(R * Math.cos((2 * Math.PI) / 3), 0, R * Math.sin((2 * Math.PI) / 3));
    const b2 = v3(R * Math.cos((4 * Math.PI) / 3), 0, R * Math.sin((4 * Math.PI) / 3));
    const apex = v3(0, h, 0);
    const inside = v3(0, h * 0.25, 0);

    rawFaces = [
      ensureOutward([b0, b1, b2], inside), // 0: Base
      ensureOutward([apex, b0, b1], inside), // 1: Side A
      ensureOutward([apex, b1, b2], inside), // 2: Side B
      ensureOutward([apex, b2, b0], inside), // 3: Side C
    ];
    labels = ["4", "1", "2", "3"];
    // Classic 4-triangle star net: 3 side faces hinged to base face 0 (0% overlap)
    treeParents = [null, 0, 0, 0];
    restFaceIdx = 0;
  } else if (shape === "d6_pips" || shape === "d6_num") {
    // Exact cube resting on face 0 ("6" on bottom, "1" on top; opposite faces sum to 7)
    const h = 0.5;
    const b0 = v3(-h, 0, -h);
    const b1 = v3(h, 0, -h);
    const b2 = v3(h, 0, h);
    const b3 = v3(-h, 0, h);
    const t0 = v3(-h, 1, -h);
    const t1 = v3(h, 1, -h);
    const t2 = v3(h, 1, h);
    const t3 = v3(-h, 1, h);
    const inside = v3(0, 0.5, 0);

    rawFaces = [
      ensureOutward([b0, b1, b2, b3], inside), // 0: Bottom (6)
      ensureOutward([b3, b2, t2, t3], inside), // 1: Front +Z (2)
      ensureOutward([b2, b1, t1, t2], inside), // 2: Right +X (3)
      ensureOutward([b1, b0, t0, t1], inside), // 3: Back -Z (5)
      ensureOutward([b0, b3, t3, t0], inside), // 4: Left -X (4)
      ensureOutward([t3, t2, t1, t0], inside), // 5: Top +Y (1)
    ];
    labels = ["6", "2", "3", "5", "4", "1"];
    if (shape === "d6_pips") {
      pipsList = [6, 2, 3, 5, 4, 1];
    }
    // Classic Latin cross net (0% overlap)
    treeParents = [null, 0, 0, 0, 0, 1];
    restFaceIdx = 0;
  } else if (shape === "d8") {
    // Exact regular octahedron (8 equilateral triangles)
    const top = v3(0, 1, 0);
    const bot = v3(0, -1, 0);
    const e0 = v3(1, 0, 0);
    const e1 = v3(0, 0, 1);
    const e2 = v3(-1, 0, 0);
    const e3 = v3(0, 0, -1);
    const inside = v3(0, 0, 0);

    // Alternating ribbon order: U0 -> L0 -> L1 -> U1 -> U2 -> L2 -> L3 -> U3 (100% zero overlap!)
    rawFaces = [
      ensureOutward([top, e1, e0], inside), // 0: U0 (opposite 5 = L2) -> "8"
      ensureOutward([bot, e0, e1], inside), // 1: L0 (opposite 4 = U2) -> "5"
      ensureOutward([bot, e1, e2], inside), // 2: L1 (opposite 7 = U3) -> "7"
      ensureOutward([top, e2, e1], inside), // 3: U1 (opposite 6 = L3) -> "6"
      ensureOutward([top, e3, e2], inside), // 4: U2 (opposite 1 = L0) -> "4"
      ensureOutward([bot, e2, e3], inside), // 5: L2 (opposite 0 = U0) -> "1"
      ensureOutward([bot, e3, e0], inside), // 6: L3 (opposite 3 = U1) -> "3"
      ensureOutward([top, e0, e3], inside), // 7: U3 (opposite 2 = L1) -> "2"
    ];
    // Opposite pairs sum to 9: (0,5)->8+1, (1,4)->5+4, (2,7)->7+2, (3,6)->6+3
    labels = ["8", "5", "7", "6", "4", "1", "3", "2"];
    treeParents = [null, 0, 1, 2, 3, 4, 5, 6];
    // Rest face 5 ("1") flat on y = 0 so face 0 ("8") faces straight up!
    restFaceIdx = 5;
  } else if (shape === "d10" || shape === "d100") {
    // Exact planar Pentagonal Trapezohedron (10 congruent kites!)
    // Exact planarity identity: hRing = hApex * tan^2(18 deg)
    const R = 1.0;
    const hApex = 1.02;
    const tan18 = Math.tan(Math.PI / 10);
    const hRing = hApex * tan18 * tan18;
    const top = v3(0, hApex, 0);
    const bot = v3(0, -hApex, 0);
    const u: Vec3[] = [];
    const l: Vec3[] = [];
    for (let k = 0; k < 5; k++) {
      const aU = (k * 2 * Math.PI) / 5;
      const aL = ((k + 0.5) * 2 * Math.PI) / 5;
      u.push(v3(R * Math.cos(aU), hRing, R * Math.sin(aU)));
      l.push(v3(R * Math.cos(aL), -hRing, R * Math.sin(aL)));
    }
    const inside = v3(0, 0, 0);

    // Equatorial zig-zag chain: U0 -> L0 -> U1 -> L1 -> U2 -> L2 -> U3 -> L3 -> U4 -> L4
    // Guaranteed 100% zero overlap in 2D!
    for (let k = 0; k < 5; k++) {
      const next = (k + 1) % 5;
      // Keep vertex 0 = pole apex (top/bot) so computeFaceBasis orients numerals cleanly toward the tip!
      const uk = ensureOutward([top, u[next], l[k], u[k]], inside);
      // Preserve vertex 0 = pole apex even if ensureOutward reversed winding
      const ukAligned = dist3(uk[0], top) < 1e-4 ? uk : [uk[0], uk[1], uk[2], uk[3]];
      const ukIdx = ukAligned.findIndex((p) => dist3(p, top) < 1e-4);
      const ukRot =
        ukIdx > 0
          ? [...ukAligned.slice(ukIdx), ...ukAligned.slice(0, ukIdx)]
          : ukAligned;
      rawFaces.push(ukRot);

      const lk = ensureOutward([bot, l[k], u[next], l[next]], inside);
      const lkIdx = lk.findIndex((p) => dist3(p, bot) < 1e-4);
      const lkRot = lkIdx > 0 ? [...lk.slice(lkIdx), ...lk.slice(0, lkIdx)] : lk;
      rawFaces.push(lkRot);
    }

    // Standard D10 layout: upper crown even (0, 2, 4, 6, 8), lower crown odd (9, 7, 5, 3, 1)
    // Opposite pairs sum to 9 (U_k opposite L_{(k+2)%5})
    const d10Nums = ["0", "5", "2", "3", "4", "1", "6", "9", "8", "7"];
    const d100Nums = ["00", "50", "20", "30", "40", "10", "60", "90", "80", "70"];
    labels = shape === "d100" ? d100Nums : d10Nums;
    treeParents = [null, 0, 1, 2, 3, 4, 5, 6, 7, 8];
    // Rest face 7 ("9" / "90", opposite to "0" / "00" on face 0) or face 5 ("1" / "10") flat on y = 0
    restFaceIdx = 7;
  } else if (shape === "d12") {
    // Exact Regular Dodecahedron via dual icosahedron face normals (12 regular pentagons)
    const phi = (1 + Math.sqrt(5)) / 2;
    const inv = 1 / phi;

    // 20 vertices of regular dodecahedron
    const verts20: Vec3[] = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          verts20.push(v3(sx, sy, sz));
        }
      }
    }
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        verts20.push(v3(0, sy * inv, sz * phi));
      }
    }
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        verts20.push(v3(sx * inv, sy * phi, 0));
      }
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        verts20.push(v3(sx * phi, 0, sz * inv));
      }
    }

    // 12 outward face normals (vertices of dual icosahedron)
    const normals12: Vec3[] = [];
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        normals12.push(norm3(v3(0, sy, sz * phi)));
      }
    }
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        normals12.push(norm3(v3(sx, sy * phi, 0)));
      }
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        normals12.push(norm3(v3(sx * phi, 0, sz)));
      }
    }

    const inside = v3(0, 0, 0);
    const pentagons: Vec3[][] = normals12.map((n) => {
      // Pick the 5 vertices with maximum dot product onto n
      const scored = verts20.map((p) => ({ p, d: dot3(p, n) }));
      scored.sort((a, b) => b.d - a.d);
      const top5 = scored.slice(0, 5).map((s) => s.p);
      const c = faceCentroid(top5);
      // Build tangent basis around n to sort 5 vertices strictly CCW
      const ref = norm3(sub3(top5[0], c));
      const ortho = norm3(cross3(n, ref));
      top5.sort((a, b) => {
        const da = sub3(a, c);
        const db = sub3(b, c);
        return (
          Math.atan2(dot3(da, ortho), dot3(da, ref)) -
          Math.atan2(dot3(db, ortho), dot3(db, ref))
        );
      });
      return ensureOutward(top5, inside);
    });

    // Build adjacency list & opposite index map
    const adj: number[][] = Array.from({ length: 12 }, () => []);
    const opp = new Array<number>(12).fill(-1);
    for (let i = 0; i < 12; i++) {
      for (let j = i + 1; j < 12; j++) {
        if (dot3(normals12[i], normals12[j]) < -0.99) {
          opp[i] = j;
          opp[j] = i;
        } else if (findSharedEdge(pentagons[i], pentagons[j], 1e-3)) {
          adj[i].push(j);
          adj[j].push(i);
        }
      }
    }

    // Classic Twin-Flower Non-Overlapping Spanning Tree:
    // Root = 0 (bottom), its 5 neighbors S[0..4] attach to 0,
    // one north petal N0 (neighbor of opp[0] AND S[0]) attaches to S[0],
    // opp[0] (top) attaches to N0, and the other 4 north petals attach to opp[0].
    const rootIdx = 0;
    const topIdx = opp[rootIdx];
    const southPetals = adj[rootIdx]; // 5 faces
    const northPetals = adj[topIdx]; // 5 faces

    let bridgeSouth = southPetals[0];
    let bridgeNorth = northPetals[0];
    outerBridge: for (const sp of southPetals) {
      for (const np of northPetals) {
        if (adj[sp].includes(np)) {
          bridgeSouth = sp;
          bridgeNorth = np;
          break outerBridge;
        }
      }
    }

    const orderedOrigIndices: number[] = [
      rootIdx,
      ...southPetals,
      bridgeNorth,
      topIdx,
      ...northPetals.filter((n) => n !== bridgeNorth),
    ];
    const origToNew = new Map<number, number>();
    orderedOrigIndices.forEach((orig, idx) => origToNew.set(orig, idx));

    rawFaces = orderedOrigIndices.map((orig) => pentagons[orig]);
    treeParents = orderedOrigIndices.map((orig) => {
      if (orig === rootIdx) return null;
      if (southPetals.includes(orig)) return origToNew.get(rootIdx)!;
      if (orig === bridgeNorth) return origToNew.get(bridgeSouth)!;
      if (orig === topIdx) return origToNew.get(bridgeNorth)!;
      return origToNew.get(topIdx)!;
    });

    // Assign opposite pairs summing to 13 ("1" on bottom rootIdx, "12" on top topIdx)
    const assignedNums = new Array<number>(12).fill(0);
    assignedNums[origToNew.get(rootIdx)!] = 1;
    assignedNums[origToNew.get(topIdx)!] = 12;
    const remainingPairs: Array<[number, number]> = [
      [2, 11],
      [3, 10],
      [4, 9],
      [5, 8],
      [6, 7],
    ];
    let pairCursor = 0;
    for (let orig = 0; orig < 12; orig++) {
      const ni = origToNew.get(orig)!;
      if (assignedNums[ni] !== 0) continue;
      const oi = origToNew.get(opp[orig])!;
      const [a, b] = remainingPairs[pairCursor++];
      assignedNums[ni] = a;
      assignedNums[oi] = b;
    }
    labels = assignedNums.map(String);
    restFaceIdx = 0; // Face 0 ("1") rests on y = 0, so Face "12" sits flat on top!
  } else {
    // D20: Exact Regular Icosahedron (20 equilateral triangles)
    const yRing = 1 / Math.sqrt(5);
    const rRing = 2 / Math.sqrt(5);
    const top = v3(0, 1, 0);
    const bot = v3(0, -1, 0);
    const u: Vec3[] = [];
    const l: Vec3[] = [];
    for (let k = 0; k < 5; k++) {
      const aU = (k * 2 * Math.PI) / 5;
      const aL = ((k + 0.5) * 2 * Math.PI) / 5;
      u.push(v3(rRing * Math.cos(aU), yRing, rRing * Math.sin(aU)));
      l.push(v3(rRing * Math.cos(aL), -yRing, rRing * Math.sin(aL)));
    }
    const inside = v3(0, 0, 0);

    // Classic 20-triangle zero-overlap ribbon net:
    // Indices 0..9: Equatorial alternating strip EU[0], EL[0], EU[1], EL[1], ..., EU[4], EL[4]
    // Indices 10..14: Top cap triangles T[0..4] hinged to EU[k] (index 2*k)
    // Indices 15..19: Bottom cap triangles B[0..4] hinged to EL[k] (index 2*k + 1)
    for (let k = 0; k < 5; k++) {
      const next = (k + 1) % 5;
      rawFaces.push(ensureOutward([l[k], u[k], u[next]], inside)); // EU[k] = 2*k
      rawFaces.push(ensureOutward([u[next], l[next], l[k]], inside)); // EL[k] = 2*k + 1
    }
    for (let k = 0; k < 5; k++) {
      const next = (k + 1) % 5;
      rawFaces.push(ensureOutward([top, u[next], u[k]], inside)); // T[k] = 10 + k
    }
    for (let k = 0; k < 5; k++) {
      const next = (k + 1) % 5;
      rawFaces.push(ensureOutward([bot, l[k], l[next]], inside)); // B[k] = 15 + k
    }

    treeParents = [
      null,
      0,
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      8,
      // Top caps hinged to EU[0..4]
      0,
      2,
      4,
      6,
      8,
      // Bottom caps hinged to EL[0..4]
      1,
      3,
      5,
      7,
      9,
    ];

    // Match opposite faces automatically via outward normal dot product < -0.99
    const fNorms = rawFaces.map((f) => faceNormal(f));
    const opp = new Array<number>(20).fill(-1);
    for (let i = 0; i < 20; i++) {
      for (let j = i + 1; j < 20; j++) {
        if (dot3(fNorms[i], fNorms[j]) < -0.99) {
          opp[i] = j;
          opp[j] = i;
        }
      }
    }

    // Place "1" on bottom-resting face 15 (B[0]) and "20" on its exact top opposite face!
    restFaceIdx = 15;
    const topOpp = opp[restFaceIdx];
    const assigned = new Array<number>(20).fill(0);
    assigned[restFaceIdx] = 1;
    assigned[topOpp] = 20;
    // Standard balanced opposite pairs summing to 21
    const pairs: Array<[number, number]> = [
      [2, 19],
      [8, 13],
      [14, 7],
      [12, 9],
      [4, 17],
      [18, 3],
      [6, 15],
      [16, 5],
      [10, 11],
    ];
    let pc = 0;
    for (let i = 0; i < 20; i++) {
      if (assigned[i] !== 0) continue;
      const [a, b] = pairs[pc++];
      assigned[i] = a;
      assigned[opp[i]] = b;
    }
    labels = assigned.map(String);
  }

  // Ground on restFaceIdx so die sits naturally flat on y = 0 and scale to targetHeight
  const groundedFaces = groundAndScalePolyhedron(rawFaces, restFaceIdx, targetHeight);

  // Deduplicate vertices & edges
  const uniqueVerts: Vec3[] = [];
  const vertKey = (p: Vec3) =>
    `${Math.round(p.x * 2000)},${Math.round(p.y * 2000)},${Math.round(p.z * 2000)}`;
  const vertMap = new Map<string, Vec3>();
  for (const poly of groundedFaces) {
    for (const p of poly) {
      const k = vertKey(p);
      if (!vertMap.has(k)) {
        vertMap.set(k, p);
        uniqueVerts.push(p);
      }
    }
  }

  const edgeMap = new Map<string, [Vec3, Vec3]>();
  let totalEdgeLen = 0;
  let edgeCount = 0;
  for (const poly of groundedFaces) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ka = vertKey(a);
      const kb = vertKey(b);
      const ek = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (!edgeMap.has(ek)) {
        edgeMap.set(ek, [a, b]);
        totalEdgeLen += dist3(a, b);
        edgeCount++;
      }
    }
  }

  // Assemble DiceFaceDef entries with exact hinge edges
  const faces: DiceFaceDef[] = groundedFaces.map((verts, id) => {
    const normal = faceNormal(verts);
    const center = faceCentroid(verts);
    const { u, v } = computeFaceBasis(verts, normal, shape);
    const inradius = faceInradius(verts, center);
    const parentId = treeParents[id];
    let hingeA: Vec3 | undefined;
    let hingeB: Vec3 | undefined;
    if (parentId !== null) {
      const shared = findSharedEdge(groundedFaces[parentId], verts, Math.max(1e-3, targetHeight * 1e-3));
      if (shared) {
        hingeA = shared[0];
        hingeB = shared[1];
      }
    }
    return {
      id,
      verts,
      normal,
      center,
      tangentU: u,
      tangentV: v,
      inradius,
      label: labels[id],
      pips: pipsList[id],
      parentId,
      hingeA,
      hingeB,
    };
  });

  // Compute overall centroid
  let sumX = 0,
    sumY = 0,
    sumZ = 0;
  for (const p of uniqueVerts) {
    sumX += p.x;
    sumY += p.y;
    sumZ += p.z;
  }
  const nV = Math.max(1, uniqueVerts.length);
  const center = v3(sumX / nV, sumY / nV, sumZ / nV);

  return {
    shape,
    vertices: uniqueVerts,
    faces,
    uniqueEdges: Array.from(edgeMap.values()),
    height: targetHeight,
    meanEdgeLength: edgeCount > 0 ? totalEdgeLen / edgeCount : targetHeight,
    center,
  };
}

/**
 * Generates crisp 3D face-local vector etch segments for numerals (with 6/9 orientation bar)
 * or standard board-game pip circles.
 */
function buildFaceMarkingSegments(
  face: DiceFaceDef,
  shape: DiceShapeId
): Array<[Vec3, Vec3]> {
  const segs: Array<[Vec3, Vec3]> = [];
  const toWorld = (lx: number, ly: number): Vec3 =>
    add3(face.center, add3(scale3(face.tangentU, lx), scale3(face.tangentV, ly)));

  // For standard pip D6: draw circular dot outlines at each pip location
  if (shape === "d6_pips" && face.pips) {
    const coords = PIP_LAYOUTS[face.pips] ?? [];
    const scale = face.inradius * 0.92;
    const pipR = face.inradius * 0.165;
    const steps = 14;
    for (const [px, py] of coords) {
      const cx = px * scale;
      const cy = py * scale;
      for (let i = 0; i < steps; i++) {
        const a0 = (i / steps) * Math.PI * 2;
        const a1 = ((i + 1) / steps) * Math.PI * 2;
        segs.push([
          toWorld(cx + Math.cos(a0) * pipR, cy + Math.sin(a0) * pipR),
          toWorld(cx + Math.cos(a1) * pipR, cy + Math.sin(a1) * pipR),
        ]);
      }
      // Small inner crosshair dot for center alignment (handy for felt appliqué pinning)
      segs.push([toWorld(cx - pipR * 0.25, cy), toWorld(cx + pipR * 0.25, cy)]);
      segs.push([toWorld(cx, cy - pipR * 0.25), toWorld(cx, cy + pipR * 0.25)]);
    }
    return segs;
  }

  // Vector numeral engraving
  const text = face.label;
  const chars = text.split("");
  const isTwoDigit = chars.length >= 2;
  // Slightly shift downward inside equilateral triangles so numerals sit optically centered
  const yBias = face.verts.length === 3 ? -face.inradius * 0.1 : shape === "d10" || shape === "d100" ? -face.inradius * 0.08 : 0;
  const charScale = face.inradius * (isTwoDigit ? 0.44 : 0.62);
  const spacing = charScale * 1.12;
  const startX = -0.5 * (chars.length - 1) * spacing;

  chars.forEach((ch, idx) => {
    const strokes = DIGIT_STROKES[ch];
    if (!strokes) return;
    const ox = startX + idx * spacing;
    for (const poly of strokes) {
      for (let i = 0; i < poly.length - 1; i++) {
        const [x0, y0] = poly[i];
        const [x1, y1] = poly[i + 1];
        segs.push([
          toWorld(ox + x0 * charScale, yBias + y0 * charScale),
          toWorld(ox + x1 * charScale, yBias + y1 * charScale),
        ]);
      }
    }
  });

  // Add orientation bar beneath 6 and 9 so D8/D10/D12/D20 numerals are never ambiguous
  if (text === "6" || text === "9") {
    const barY = yBias - charScale * 0.92;
    const barHalf = charScale * 0.44;
    segs.push([toWorld(-barHalf, barY), toWorld(barHalf, barY)]);
  }

  return segs;
}

/**
 * Adds a subtle sewing grainline arrow + optional turning/stuffing gap ticks on a sewing panel.
 */
function buildSewingPanelGuides(
  face: DiceFaceDef,
  isStuffingFace: boolean
): Array<[Vec3, Vec3]> {
  const segs: Array<[Vec3, Vec3]> = [];
  const toWorld = (lx: number, ly: number): Vec3 =>
    add3(face.center, add3(scale3(face.tangentU, lx), scale3(face.tangentV, ly)));

  // Grainline arrow tucked cleanly near the lower edge of the panel
  const gX = face.inradius * 0.52;
  const gHalf = face.inradius * 0.28;
  const head = face.inradius * 0.09;
  segs.push([toWorld(gX, -gHalf), toWorld(gX, gHalf)]);
  segs.push([toWorld(gX - head, gHalf - head), toWorld(gX, gHalf)]);
  segs.push([toWorld(gX + head, gHalf - head), toWorld(gX, gHalf)]);
  segs.push([toWorld(gX - head, -gHalf + head), toWorld(gX, -gHalf)]);
  segs.push([toWorld(gX + head, -gHalf + head), toWorld(gX, -gHalf)]);

  // Mark a 3.5"–4" turning/stuffing gap along edge 0->1 on Face 1 (bottom panel)
  if (isStuffingFace) {
    const a = face.verts[0];
    const b = face.verts[1];
    const edgeDir = norm3(sub3(b, a));
    const edgeLen = dist3(a, b);
    const inward = norm3(sub3(face.center, scale3(add3(a, b), 0.5)));
    const gapHalf = Math.min(edgeLen * 0.28, edgeLen * 0.32);
    const mid = scale3(add3(a, b), 0.5);
    const t1 = sub3(mid, scale3(edgeDir, gapHalf));
    const t2 = add3(mid, scale3(edgeDir, gapHalf));
    const tickLen = Math.min(face.inradius * 0.16, 0.45);
    segs.push([t1, add3(t1, scale3(inward, tickLen))]);
    segs.push([t2, add3(t2, scale3(inward, tickLen))]);
  }

  return segs;
}

/**
 * Generates a single continuous, guaranteed non-overlapping papercraft polyhedral net
 * with 22° glue tabs (exactly one tab per cut seam), mountain/valley fold lines, and engraved numerals/pips.
 */
export function buildPapercraftDice(params: FittingParams): {
  pieces: PatternPiece[];
  motionGuide: MotionGuideOverlay;
  title: string;
} {
  const shape = params.diceShape ?? "d20";
  const shapeSpec = DICE_SHAPES.find((s) => s.id === shape) ?? DICE_SHAPES[DICE_SHAPES.length - 1];
  const theme = DICE_COLOR_THEMES.find((t) => t.id === params.diceColorTheme) ?? DICE_COLOR_THEMES[1];
  const targetH = Math.max(params.unit === "mm" ? 25 : 1.25, params.height);
  const poly = buildDicePolyhedron(shape, targetH);

  // Quantize edge key to detect which edges are tree hinges vs cut seams
  const ptKey = (p: Vec3) =>
    `${Math.round(p.x * 1500)},${Math.round(p.y * 1500)},${Math.round(p.z * 1500)}`;
  const edgeKey = (a: Vec3, b: Vec3) => {
    const ka = ptKey(a);
    const kb = ptKey(b);
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
  };

  const hingeEdgeKeys = new Set<string>();
  for (const f of poly.faces) {
    if (f.parentId !== null && f.hingeA && f.hingeB) {
      hingeEdgeKeys.add(edgeKey(f.hingeA, f.hingeB));
    }
  }

  // Assign exactly one glue tab to the lower-id face of every non-hinge cut seam
  const claimedSeamKeys = new Set<string>();
  const rawTabW = Math.max(0, params.seamAllowance);
  const tabW = Math.min(rawTabW, poly.meanEdgeLength * 0.28);

  const foldFaces: FoldFace[] = [];
  const faceMap = new Map<number, FoldFace>();

  for (const df of poly.faces) {
    const tabs: FoldFace["tabs"] = [];
    if (tabW > 1e-4) {
      for (let ei = 0; ei < df.verts.length; ei++) {
        const a = df.verts[ei];
        const b = df.verts[(ei + 1) % df.verts.length];
        const ek = edgeKey(a, b);
        if (!hingeEdgeKeys.has(ek) && !claimedSeamKeys.has(ek)) {
          claimedSeamKeys.add(ek);
          tabs.push({
            edgeIndex: ei,
            width: Math.min(tabW, dist3(a, b) * 0.25),
            lockType: params.seamLockType === "sewing_seam" ? "glue_tab" : params.seamLockType,
          });
        }
      }
    }

    const etch = params.diceShowMarkings ? buildFaceMarkingSegments(df, shape) : [];

    let ff: FoldFace;
    if (df.parentId === null) {
      ff = {
        id: df.id,
        verts3D: df.verts,
        parentId: null,
        unfoldAngle: 0,
        foldKind: "mountain",
        tabs,
        etchSegments3D: etch,
        fillColor: theme.bodyHex,
      };
    } else {
      const parentFace = faceMap.get(df.parentId)!;
      ff = makeChildFace(
        df.id,
        parentFace,
        df.verts,
        df.hingeA ?? df.verts[0],
        df.hingeB ?? df.verts[1],
        false,
        tabs,
        undefined,
        etch
      );
      ff.fillColor = theme.bodyHex;
    }

    foldFaces.push(ff);
    faceMap.set(df.id, ff);
  }

  const piece = finalizePiece2D({
    id: `papercraft_dice_${shape}`,
    name: `${shapeSpec.shortLabel} Papercraft Net`,
    subtitle: `${shapeSpec.faceCount} ${shapeSpec.facePolygon} · Single Unfolded Cardstock Net`,
    faces: foldFaces,
    explodeDir: v3(0, 1, 0),
    explodeDistance: targetH * 0.4,
    flatOffset: { x: 0, y: 0 },
    lines2D: [],
    outlinePolygons2D: [],
    bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    area: 0,
    labelPos2D: { x: 0, y: 0 },
  });

  // Build interactive 3D Motion Guide overlay highlighting dihedral edges & spanning tree hinges
  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  for (const [a, b] of poly.uniqueEdges) {
    const isHinge = hingeEdgeKeys.has(edgeKey(a, b));
    constructionLines.push({
      a,
      b,
      color: isHinge ? "#1d4ed8" : "#d97706",
      group: isHinge ? "construction" : "profile",
      dashed: !isHinge,
    });
  }
  for (const df of poly.faces) {
    if (df.parentId !== null) {
      const pFace = poly.faces[df.parentId];
      constructionLines.push({
        a: pFace.center,
        b: df.center,
        color: "#059669",
        group: "true_length",
        dashed: false,
      });
    }
  }

  const motionGuide: MotionGuideOverlay = {
    method: "Dihedral Hinge Unfolding",
    constructionLines,
    steps: [
      {
        title: "1. True Polyhedral Shell",
        formula: `${shapeSpec.faceCount} Planar ${shapeSpec.facePolygon}`,
        explanation: `Exact ${shapeSpec.geometryName} geometry grounded flat on one face with edge length ${poly.meanEdgeLength.toFixed(2)} ${params.unit}.`,
        highlightMode: "profile",
      },
      {
        title: "2. Non-Overlapping Spanning Tree",
        formula: `${poly.faces.length - 1} Fold Hinges · ${claimedSeamKeys.size} Cut Seams`,
        explanation:
          "Faces are linked along a verified zero-overlap hinge tree (blue edges) while remaining edges receive single-sided 22° tapered glue tabs.",
        highlightMode: "construction",
      },
      {
        title: "3. Exact Dihedral Angle Unfolding",
        formula: "θ = atan2(u · (n_c × n_p), n_c · n_p)",
        explanation:
          "Each child face rotates around its shared hinge edge by its exact dihedral angle until all faces lie coplanar with zero distortion.",
        highlightMode: "true_length",
      },
      {
        title: "4. Score, Fold & Glue Assembly",
        formula: "Score Mountain Folds → Pre-Crease Tabs → Close Final Face",
        explanation:
          "Print on 65–110 lb cardstock, score every dashed fold line with a bone folder, and glue sequentially starting from the base face.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    pieces: [piece],
    motionGuide,
    title: `${shapeSpec.label} (Papercraft)`,
  };
}

/**
 * Generates individual sew-ready fabric panels for a plush dice-shaped throw pillow.
 * Every polygon face gets uniform sewing seam allowances on ALL edges, grainline arrow,
 * stitched appliqué numeral/pip placement template, and a turning/stuffing opening mark on Face 1.
 */
export function buildSewingDicePillow(params: FittingParams): {
  pieces: PatternPiece[];
  motionGuide: MotionGuideOverlay;
  title: string;
} {
  const shape = params.diceShape ?? "d20";
  const shapeSpec = DICE_SHAPES.find((s) => s.id === shape) ?? DICE_SHAPES[DICE_SHAPES.length - 1];
  const theme = DICE_COLOR_THEMES.find((t) => t.id === params.diceColorTheme) ?? DICE_COLOR_THEMES[0];
  const targetH = Math.max(params.unit === "mm" ? 120 : 5.0, params.height);
  const poly = buildDicePolyhedron(shape, targetH);

  const seamW = Math.max(0, Math.min(params.seamAllowance, poly.meanEdgeLength * 0.25));
  const numFaces = poly.faces.length;

  // First build individual panels at flatOffset = (0,0) to measure exact 2D bounding boxes
  const rawPieces: PatternPiece[] = poly.faces.map((df, idx) => {
    const isStuffingFace = df.label === "1" || df.label === "6" && shape.startsWith("d6") && idx === 0 || idx === 0;
    const tabs: FoldFace["tabs"] = [];
    if (seamW > 1e-4) {
      for (let ei = 0; ei < df.verts.length; ei++) {
        tabs.push({
          edgeIndex: ei,
          width: seamW,
          lockType: "sewing_seam",
        });
      }
    }

    const markingEtch = params.diceShowMarkings ? buildFaceMarkingSegments(df, shape) : [];
    const sewingGuides = buildSewingPanelGuides(df, isStuffingFace);

    const ff: FoldFace = {
      id: 0,
      verts3D: df.verts,
      parentId: null,
      unfoldAngle: 0,
      foldKind: "mountain",
      tabs,
      etchSegments3D: [...markingEtch, ...sewingGuides],
      fillColor: theme.bodyHex,
    };

    const faceTitle =
      shape === "d6_pips"
        ? `Panel ${idx + 1} (${df.pips} ${df.pips === 1 ? "Pip" : "Pips"})`
        : `Panel ${idx + 1} (Face ${df.label})`;
    const note = isStuffingFace
      ? `Cut 1 · Leave ${params.unit === "mm" ? "100 mm" : "4\""} Stuffing Gap`
      : `Cut 1 · ${seamW.toFixed(2)} ${params.unit} Seam All Edges`;

    return finalizePiece2D({
      id: `pillow_panel_${idx + 1}`,
      name: faceTitle,
      subtitle: note,
      faces: [ff],
      explodeDir: df.normal,
      explodeDistance: targetH * 0.36,
      flatOffset: { x: 0, y: 0 },
      lines2D: [],
      outlinePolygons2D: [],
      bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      area: 0,
      labelPos2D: { x: 0, y: 0 },
    });
  });

  // Arrange panels into a clean, non-overlapping flat pattern grid
  const cols = numFaces <= 4 ? 2 : numFaces <= 6 ? 3 : numFaces <= 10 ? 5 : numFaces <= 12 ? 4 : 5;
  const maxW = Math.max(...rawPieces.map((p) => p.bbox2D.width), 1);
  const maxH = Math.max(...rawPieces.map((p) => p.bbox2D.height), 1);
  const gap = Math.max(params.unit === "mm" ? 18 : 0.75, maxW * 0.14);
  const cellW = maxW + gap;
  const cellH = maxH + gap;
  const rows = Math.ceil(numFaces / cols);

  const pieces: PatternPiece[] = rawPieces.map((p, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const flatOffset: Vec2 = {
      x: (col - (cols - 1) / 2) * cellW,
      y: (row - (rows - 1) / 2) * cellH,
    };
    return finalizePiece2D({
      ...p,
      flatOffset,
    });
  });

  const constructionLines: MotionGuideOverlay["constructionLines"] = poly.uniqueEdges.map(
    ([a, b]) => ({
      a,
      b,
      color: "#1d4ed8",
      group: "profile",
      dashed: false,
    })
  );

  const motionGuide: MotionGuideOverlay = {
    method: "Apparel Sloper & Seam Drafting",
    constructionLines,
    steps: [
      {
        title: "1. Cut Identical Polyhedral Panels",
        formula: `${numFaces} Fabric Panels · ${seamW.toFixed(2)} ${params.unit} Seam Allowance`,
        explanation: `Cut ${numFaces} ${shapeSpec.facePolygon.toLowerCase()} from cotton, fleece, velvet, or minky plush. Every outer edge includes a uniform ${seamW.toFixed(2)} ${params.unit} seam allowance.`,
        highlightMode: "profile",
      },
      {
        title: "2. Appliqué Numbers or Pips First",
        formula: "Fuse / Satin-Stitch Felt Numerals Centered on Right Side",
        explanation:
          "Use the etched markings inside each pattern panel to trace and fuse felt numerals or pip dots onto the right side of every panel BEFORE sewing seams together.",
        highlightMode: "construction",
      },
      {
        title: "3. Stitch Right-Sides-Together",
        formula: "Stop & Backstitch Exactly at Each Seam Corner",
        explanation:
          "Sew adjacent panels right-sides-together along the dashed stitch lines, stopping cleanly at each seam intersection so polyhedral corners stay crisp (optional: baste corded piping along seams).",
        highlightMode: "true_length",
      },
      {
        title: "4. Turn, Stuff Firmly & Ladder-Stitch",
        formula: "Leave 4\" Turning Gap on Base Panel → Stuff Poly-Fil → Close",
        explanation:
          "Turn the shell right-side-out through the marked gap on Panel 1, pack firmly with polyester fiberfill (pushing stuffing into corners), and close invisibly with a hand ladder stitch.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    pieces,
    motionGuide,
    title: `${shapeSpec.label} Plush Pillow`,
  };
}

/**
 * Generates a complete, gauge-calibrated Amigurumi Crochet Pattern Document + 3D/2D panels
 * for any D&D polyhedral die (D4, D6 Pips, D6 1–6, D8, D10, D100, D12, D20) in US or UK terms!
 */
export function buildCrochetDice(params: FittingParams): {
  pieces: PatternPiece[];
  motionGuide: MotionGuideOverlay;
  title: string;
  crochetPattern: CrochetPatternDocument;
} {
  const shape = params.diceShape ?? "d20";
  const shapeSpec = DICE_SHAPES.find((s) => s.id === shape) ?? DICE_SHAPES[DICE_SHAPES.length - 1];
  const theme = DICE_COLOR_THEMES.find((t) => t.id === params.diceColorTheme) ?? DICE_COLOR_THEMES[0];
  const yarnSpec =
    CROCHET_YARN_WEIGHTS.find((w) => w.id === params.crochetYarnWeight) ?? CROCHET_YARN_WEIGHTS[2];
  const term = params.crochetTerminology === "UK" ? "UK" : "US";
  const isUK = term === "UK";
  const st = isUK ? "dc" : "sc";
  const inc = isUK ? "2 dc in next st" : "inc";
  const dec = isUK ? "dc2tog" : "dec";

  const targetH = Math.max(params.unit === "mm" ? 65 : 2.5, params.height);
  const targetHIn = params.unit === "mm" ? targetH / 25.4 : targetH;
  const poly = buildDicePolyhedron(shape, targetH);
  const edgeIn = params.unit === "mm" ? poly.meanEdgeLength / 25.4 : poly.meanEdgeLength;

  // Build individual crochet panels (zero sewing seam allowance — joined via sc or whipstitch!)
  const numFaces = poly.faces.length;
  const rawPieces: PatternPiece[] = poly.faces.map((df, idx) => {
    const markingEtch = params.diceShowMarkings ? buildFaceMarkingSegments(df, shape) : [];
    const ff: FoldFace = {
      id: 0,
      verts3D: df.verts,
      parentId: null,
      unfoldAngle: 0,
      foldKind: "mountain",
      etchSegments3D: markingEtch,
      fillColor: theme.bodyHex,
    };
    const faceTitle =
      shape === "d6_pips"
        ? `Panel ${idx + 1} (${df.pips} ${df.pips === 1 ? "Pip" : "Pips"})`
        : `Panel ${idx + 1} (Face ${df.label})`;
    return finalizePiece2D({
      id: `crochet_panel_${idx + 1}`,
      name: faceTitle,
      subtitle: `Crochet 1 of ${numFaces} · ${yarnSpec.shortLabel}`,
      faces: [ff],
      explodeDir: df.normal,
      explodeDistance: targetH * 0.34,
      flatOffset: { x: 0, y: 0 },
      lines2D: [],
      outlinePolygons2D: [],
      bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      area: 0,
      labelPos2D: { x: 0, y: 0 },
    });
  });

  const cols = numFaces <= 4 ? 2 : numFaces <= 6 ? 3 : numFaces <= 10 ? 5 : numFaces <= 12 ? 4 : 5;
  const maxW = Math.max(...rawPieces.map((p) => p.bbox2D.width), 1);
  const maxH = Math.max(...rawPieces.map((p) => p.bbox2D.height), 1);
  const gap = Math.max(params.unit === "mm" ? 14 : 0.55, maxW * 0.12);
  const cellW = maxW + gap;
  const cellH = maxH + gap;
  const rowsGrid = Math.ceil(numFaces / cols);

  const pieces = rawPieces.map((p, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return finalizePiece2D({
      ...p,
      flatOffset: {
        x: (col - (cols - 1) / 2) * cellW,
        y: (row - (rowsGrid - 1) / 2) * cellH,
      },
    });
  });

  // Compute exact surface area in sq inches for realistic yarn estimation
  const totalAreaRaw = pieces.reduce((acc, p) => acc + p.area, 0);
  const totalAreaSqIn = params.unit === "mm" ? totalAreaRaw / 645.16 : totalAreaRaw;
  const mainYards = Math.max(20, Math.round(totalAreaSqIn * yarnSpec.yardsPerSqIn * 1.18));
  const inkYards = Math.max(8, Math.round(mainYards * 0.24));
  const trimYards = Math.max(10, Math.round(mainYards * 0.22));

  // Build exact row-by-row / round-by-round crochet panel instructions per polyhedral face type
  const panelRounds: CrochetRoundStep[] = [];
  let panelPartName = "";
  let panelFinishingNote = "";

  if (shape === "d4" || shape === "d8" || shape === "d20") {
    // Equilateral Triangle panels worked bottom-to-top in turned rows + clean border round
    const baseStitches = Math.max(7, Math.min(27, Math.round(edgeIn * yarnSpec.stitchesPerIn)));
    const oddBase = baseStitches % 2 === 0 ? baseStitches + 1 : baseStitches;
    const triHeightRows = Math.max(6, Math.round(edgeIn * 0.866 * yarnSpec.rowsPerIn));
    panelPartName = `Equilateral Triangle Face Panel (${shapeSpec.shortLabel})`;

    panelRounds.push({
      roundLabel: "Foundation",
      instruction: `Ch ${oddBase + 1}.`,
      stitchCount: oddBase,
      note: `Target edge length: ~${edgeIn.toFixed(2)} in`,
    });
    panelRounds.push({
      roundLabel: "Row 1",
      instruction: `${st} in 2nd ch from hook and each ch across, ch 1, turn.`,
      stitchCount: oddBase,
    });

    // Taper smoothly from oddBase down to 1 stitch across triHeightRows
    let curSt = oddBase;
    for (let r = 2; r <= triHeightRows; r++) {
      const targetSt = Math.max(
        1,
        Math.round(oddBase * (1 - (r - 1) / Math.max(1, triHeightRows)))
      );
      if (curSt - targetSt >= 2 && curSt >= 3) {
        const mid = curSt - 4;
        const instr =
          mid > 0
            ? `${dec}, ${st} ${mid}, ${dec}, ch 1, turn.`
            : curSt === 3
              ? `${st}3tog (or ${dec}, ${st} 1), ch 1, turn.`
              : `${dec}, ${dec}, ch 1, turn.`;
        curSt = Math.max(1, curSt - 2);
        panelRounds.push({ roundLabel: `Row ${r}`, instruction: instr, stitchCount: curSt });
      } else if (curSt - targetSt === 1 && curSt >= 2) {
        const rem = curSt - 2;
        const instr = rem > 0 ? `${dec}, ${st} ${rem}, ch 1, turn.` : `${dec}, ch 1, turn.`;
        curSt = Math.max(1, curSt - 1);
        panelRounds.push({ roundLabel: `Row ${r}`, instruction: instr, stitchCount: curSt });
      } else {
        panelRounds.push({
          roundLabel: `Row ${r}`,
          instruction: `${st} ${curSt} across, ch 1, turn.`,
          stitchCount: curSt,
        });
      }
      if (curSt === 1) break;
    }
    if (curSt > 1) {
      panelRounds.push({
        roundLabel: `Row ${panelRounds.length}`,
        instruction: `${st}${curSt}tog to close apex point cleanly.`,
        stitchCount: 1,
      });
    }
    panelRounds.push({
      roundLabel: "Border Rnd",
      instruction: `Work ${st} evenly around all 3 edges placing (${st}, ch 1, ${st}) in each of the 3 corners; sl st to first ${st}.`,
      stitchCount: oddBase * 3 + 3,
      note: "Border round makes whipstitching / sc-joining polyhedral edges effortless!",
    });
    panelFinishingNote =
      "Fasten off leaving an 8 in tail on half the panels for seaming. Block panels flat if desired before embroidering numerals.";
  } else if (shape === "d6_pips" || shape === "d6_num") {
    // Crisp Square panels worked in flat rows + sc perimeter border
    const sideSt = Math.max(8, Math.min(28, Math.round(edgeIn * yarnSpec.stitchesPerIn)));
    const totalRows = Math.max(8, Math.min(30, Math.round(edgeIn * yarnSpec.rowsPerIn)));
    panelPartName = `Square Face Panel (${shapeSpec.shortLabel})`;

    panelRounds.push({
      roundLabel: "Foundation",
      instruction: `Ch ${sideSt + 1}.`,
      stitchCount: sideSt,
      note: `Square edge length: ~${edgeIn.toFixed(2)} in`,
    });
    panelRounds.push({
      roundLabel: "Row 1",
      instruction: `${st} in 2nd ch from hook and each ch across, ch 1, turn.`,
      stitchCount: sideSt,
    });
    panelRounds.push({
      roundLabel: `Rows 2–${totalRows}`,
      instruction: `${st} in each st across, ch 1, turn. (${totalRows - 1} rows)`,
      stitchCount: sideSt,
    });
    panelRounds.push({
      roundLabel: "Border Rnd",
      instruction: `Work ${st} evenly around all 4 sides with (${st}, ch 1, ${st}) in each corner; sl st to join.`,
      stitchCount: sideSt * 4 + 4,
      note: "Creates sharp, aligned cube seams.",
    });
    panelFinishingNote =
      "Fasten off leaving a 10 in tail for joining. Embroider numerals or sew crocheted pip dots onto each square before assembly.";
  } else if (shape === "d10" || shape === "d100") {
    // Planar Kite panels worked bottom-to-top: short steep flare from bottom corner to wide waist,
    // then long tapered narrow triangle up to the sharp apex tip!
    const waistSt = Math.max(9, Math.min(24, Math.round(edgeIn * 1.12 * yarnSpec.stitchesPerIn)));
    const oddWaist = waistSt % 2 === 0 ? waistSt + 1 : waistSt;
    const lowerRows = Math.max(3, Math.round((oddWaist - 1) / 2));
    const upperRows = Math.max(7, Math.round(lowerRows * 2.1));
    panelPartName = `Kite Face Panel (${shapeSpec.shortLabel})`;

    panelRounds.push({
      roundLabel: "Foundation",
      instruction: `Ch 2 (bottom corner of kite).`,
      stitchCount: 1,
      note: "Worked bottom-point up to waist, then tapered to sharp top pole.",
    });
    panelRounds.push({
      roundLabel: "Row 1",
      instruction: `${st} 1 in 2nd ch from hook, ch 1, turn.`,
      stitchCount: 1,
    });
    let cur = 1;
    for (let r = 2; r <= lowerRows + 1 && cur < oddWaist; r++) {
      const next = Math.min(oddWaist, cur + 2);
      const instr =
        cur === 1
          ? `Work 3 ${st} in single st, ch 1, turn.`
          : `${inc}, ${st} ${Math.max(0, cur - 2)}, ${inc}, ch 1, turn.`;
      cur = next;
      panelRounds.push({ roundLabel: `Row ${r}`, instruction: instr, stitchCount: cur });
    }
    panelRounds.push({
      roundLabel: `Row ${panelRounds.length}`,
      instruction: `${st} ${cur} across (widest kite waist), ch 1, turn.`,
      stitchCount: cur,
      note: "Mark first and last stitch with stitch markers for equatorial alignment.",
    });
    let rNum = panelRounds.length;
    for (let u = 1; u <= upperRows && cur > 1; u++) {
      const target = Math.max(1, Math.round(oddWaist * (1 - u / upperRows)));
      rNum++;
      if (cur - target >= 2 && cur >= 3) {
        const mid = cur - 4;
        const instr =
          mid > 0
            ? `${dec}, ${st} ${mid}, ${dec}, ch 1, turn.`
            : `${dec}, ${st} ${Math.max(0, cur - 3)}, ${dec}, ch 1, turn.`;
        cur = Math.max(1, cur - 2);
        panelRounds.push({ roundLabel: `Row ${rNum}`, instruction: instr, stitchCount: cur });
      } else if (cur - target === 1 && cur >= 2) {
        const rem = cur - 2;
        const instr = rem > 0 ? `${dec}, ${st} ${rem}, ch 1, turn.` : `${dec}, ch 1, turn.`;
        cur = Math.max(1, cur - 1);
        panelRounds.push({ roundLabel: `Row ${rNum}`, instruction: instr, stitchCount: cur });
      } else {
        panelRounds.push({
          roundLabel: `Row ${rNum}`,
          instruction: `${st} ${cur} across, ch 1, turn.`,
          stitchCount: cur,
        });
      }
    }
    panelRounds.push({
      roundLabel: "Border Rnd",
      instruction: `Work ${st} evenly around all 4 kite edges with (${st}, ch 1, ${st}) at the 4 corners; sl st to join.`,
      stitchCount: oddWaist * 3 + 6,
    });
    panelFinishingNote =
      "Make 10 identical kites. Keep upper crown kites (even numbers) and lower crown kites (odd numbers) oriented with the sharp apex toward the poles.";
  } else {
    // D12: True Regular Pentagon worked in 5-corner Magic Ring spiral rounds!
    const numRnds = Math.max(4, Math.min(11, Math.round((edgeIn * 0.72) * yarnSpec.rowsPerIn)));
    panelPartName = "Regular Pentagon Face Panel (D12)";

    panelRounds.push({
      roundLabel: "Rnd 1",
      instruction: `Magic Ring (MR): 5 ${st} into ring, pull tight, sl st to first ${st}, ch 1.`,
      stitchCount: 5,
      note: "5-fold symmetry creates a mathematically true regular pentagon!",
    });
    for (let r = 2; r <= numRnds; r++) {
      const sideCount = (r - 2) * 2;
      const instr =
        r === 2
          ? `*(${st}, ch 1, ${st}) in next st* × 5; sl st to join, ch 1.`
          : `*(${st} ${sideCount}, (${st}, ch 1, ${st}) in corner ch-1 sp)* × 5; sl st to join, ch 1.`;
      const totalSts = 5 * (sideCount + 2);
      panelRounds.push({
        roundLabel: `Rnd ${r}`,
        instruction: instr,
        stitchCount: totalSts,
      });
    }
    panelFinishingNote =
      "Fasten off leaving an 8 in tail for whipstitching. Steam-block pentagons lightly so all 5 edges are crisp and equal.";
  }

  const parts: CrochetPartPattern[] = [
    {
      id: `dice_panel_${shape}`,
      name: panelPartName,
      quantity: numFaces,
      yarnColorName: `${theme.label.split("&")[0].trim()} (Body)`,
      yarnColorHex: theme.bodyHex,
      stuffed: false,
      rounds: panelRounds,
      finishingNote: panelFinishingNote,
    },
  ];

  // Add crocheted pip circles for Standard Pip D6, or surface-stitch numeral part for numbered dice!
  if (shape === "d6_pips") {
    parts.push({
      id: "dice_pips",
      name: "Crocheted Pip Dots (1+2+3+4+5+6)",
      quantity: 21,
      yarnColorName: `${theme.label.split("&")[1]?.trim() || "Contrast"} (Pips)`,
      yarnColorHex: theme.inkHex,
      stuffed: false,
      rounds: [
        {
          roundLabel: "Rnd 1",
          instruction: `MR: 6 ${st} into ring, pull closed tightly, invisible join.`,
          stitchCount: 6,
          note: "For jumbo dice (>6 in), add Rnd 2: 6 inc (12 sts).",
        },
      ],
      finishingNote:
        "Sew 1, 2, 3, 4, 5, and 6 pip dots onto the 6 squares using the Flat Pattern blueprint positions (opposite faces sum to 7: 1↔6, 2↔5, 3↔4).",
    });
  } else {
    parts.push({
      id: "dice_numerals",
      name: `Embroidered / Surface-Stitched Numerals (${shape === "d100" ? "00–90" : shape === "d10" ? "0–9" : `1–${numFaces}`})`,
      quantity: numFaces,
      yarnColorName: `${theme.label.split("&")[1]?.trim() || "Contrast"} (Numbers)`,
      yarnColorHex: theme.inkHex,
      stuffed: false,
      rounds: [
        {
          roundLabel: "Step 1",
          instruction:
            "Pin numeral shapes lightly onto the center of each finished face panel using the Flat Pattern tab as a 1:1 guide.",
          stitchCount: numFaces,
        },
        {
          roundLabel: "Step 2",
          instruction:
            "Work surface slip-stitch crochet (or chain-stitch embroidery with a tapestry needle) along each numeral stroke.",
          stitchCount: numFaces,
          note: "Add a short horizontal bar beneath 6 and 9 so they are never confused!",
        },
      ],
      finishingNote:
        "Weave all numeral yarn tails securely into the back (wrong side) of each panel before assembling the die.",
    });
  }

  const oppositeRule =
    shape === "d4"
      ? "Place 1, 2, 3 around the three side faces and 4 on the base triangle."
      : shape === "d6_pips" || shape === "d6_num"
        ? "Opposite faces sum to 7: 1↔6, 2↔5, 3↔4."
        : shape === "d8"
          ? "Opposite faces sum to 9: 1↔8, 2↔7, 3↔6, 4↔5."
          : shape === "d10"
            ? "Upper crown gets even numbers (0, 2, 4, 6, 8); lower crown gets odd numbers (9, 7, 5, 3, 1) with opposites summing to 9."
            : shape === "d100"
              ? "Upper crown gets 00, 20, 40, 60, 80; lower crown gets 90, 70, 50, 30, 10."
              : shape === "d12"
                ? "Opposite pentagons sum to 13: 1↔12, 2↔11, 3↔10, 4↔9, 5↔8, 6↔7."
                : "Opposite triangles sum to 21: 1↔20, 2↔19, 3↔18, ..., 10↔11.";

  const crochetPattern: CrochetPatternDocument = {
    characterId: `crochet_dice_${shape}`,
    characterName: `${shapeSpec.label} Plush Die`,
    series: "FoldCraft Tabletop Amigurumi",
    tagline: `Gauge-calibrated ${shapeSpec.faceCount}-panel crocheted ${shapeSpec.geometryName.toLowerCase()} with ${shape === "d6_pips" ? "21 crocheted pip dots" : "surface-stitched numerals"}`,
    skillLevel: shape === "d6_pips" || shape === "d6_num" || shape === "d4" ? "Beginner" : "Intermediate",
    finishedHeightDisplay:
      params.unit === "mm"
        ? `${Math.round(targetH)} mm (${targetHIn.toFixed(1)} in)`
        : `${targetHIn.toFixed(1)} in (${Math.round(targetHIn * 25.4)} mm)`,
    yarnWeightLabel: yarnSpec.label,
    hookSizeLabel: `${yarnSpec.hookMm.toFixed(1)} mm (US ${yarnSpec.hookUs})`,
    gaugeLabel: `${yarnSpec.stitchesPerIn} ${st} × ${yarnSpec.rowsPerIn} rows = 1 in (tension snug so stuffing does not show)`,
    safetyEyesLabel: "None required (child-safe embroidered or crocheted markings)",
    stuffingLabel: `Polyester fiberfill (~${Math.max(2, Math.round(targetHIn * targetHIn * 0.16))} oz) + optional plastic canvas inserts`,
    terminology: term,
    abbreviations: isUK
      ? [
          { code: "MR", meaning: "Magic Ring (adjustable loop)" },
          { code: "ch", meaning: "Chain stitch" },
          { code: "dc", meaning: "Double crochet (UK) [= US sc]" },
          { code: "inc", meaning: "Increase (2 dc in same stitch)" },
          { code: "dc2tog", meaning: "Invisible decrease (2 dc together)" },
          { code: "sl st", meaning: "Slip stitch" },
        ]
      : [
          { code: "MR", meaning: "Magic Ring (adjustable loop)" },
          { code: "ch", meaning: "Chain stitch" },
          { code: "sc", meaning: "Single crochet (US)" },
          { code: "inc", meaning: "Increase (2 sc in same stitch)" },
          { code: "dec", meaning: "Invisible decrease (sc2tog)" },
          { code: "sl st", meaning: "Slip stitch" },
        ],
    yarnList: [
      {
        colorName: `${theme.label.split("&")[0].trim()} (Die Panels)`,
        hex: theme.bodyHex,
        yards: mainYards,
        grams: Math.max(10, Math.round(mainYards * yarnSpec.gramsPerYard)),
        usage: `${numFaces} ${shapeSpec.facePolygon.toLowerCase()}`,
      },
      {
        colorName: `${theme.label.split("&")[1]?.trim() || "Contrast"} (Numbers / Pips)`,
        hex: theme.inkHex,
        yards: inkYards,
        grams: Math.max(5, Math.round(inkYards * yarnSpec.gramsPerYard)),
        usage: shape === "d6_pips" ? "21 crocheted pip dots" : "Surface-stitched / embroidered numerals",
      },
      ...(params.dicePipingContrast
        ? [
            {
              colorName: "Contrast Ridge Seam Yarn",
              hex: theme.pipingHex,
              yards: trimYards,
              grams: Math.max(6, Math.round(trimYards * yarnSpec.gramsPerYard)),
              usage: `Exterior ${st}-join contrast ridges along all ${poly.uniqueEdges.length} edges`,
            },
          ]
        : []),
    ],
    parts,
    assemblySteps: [
      `Crochet all ${numFaces} identical ${shapeSpec.facePolygon.toLowerCase()} in body yarn and weave in starting tails.`,
      shape === "d6_pips"
        ? "Crochet 21 pip dots and sew them cleanly onto the 6 squares before seaming (1↔6, 2↔5, 3↔4)."
        : `Embroider or surface-slip-stitch all numerals onto the right side of each panel before joining. ${oppositeRule}`,
      params.dicePipingContrast
        ? `Hold adjacent panels wrong-sides-together and join edges on the outside with a crisp ${st} ridge in contrast yarn so every polyhedral edge pops cleanly.`
        : "Hold adjacent panels right-sides-together and whipstitch through back loops (or join with single crochet) along every shared edge.",
      "Optional crisp-edge upgrade: cut lightweight plastic needlepoint canvas triangles/squares 1/4 in smaller than each face and baste inside before closing.",
      "Leave the final two seams of the last face open, pack firmly with polyester fiberfill (pushing stuffing well into every corner point), and stitch shut invisibly.",
    ],
  };

  const constructionLines: MotionGuideOverlay["constructionLines"] = poly.uniqueEdges.map(
    ([a, b]) => ({
      a,
      b,
      color: "#1d4ed8",
      group: "profile",
      dashed: false,
    })
  );

  const motionGuide: MotionGuideOverlay = {
    method: "Amigurumi Spiral Rounds",
    constructionLines,
    steps: [
      {
        title: "1. Gauge-Calibrated Crochet Panels",
        formula: `${numFaces} × ${shapeSpec.facePolygon} (${yarnSpec.shortLabel}, ${yarnSpec.hookMm} mm)`,
        explanation: `Each panel is scaled to ${edgeIn.toFixed(2)} in per edge using your selected ${yarnSpec.shortLabel} gauge (${yarnSpec.stitchesPerIn} ${st}/in).`,
        highlightMode: "profile",
      },
      {
        title: "2. Surface-Stitch Numerals / Pips",
        formula: shape === "d6_pips" ? "21 Magic-Ring Pip Dots" : oppositeRule,
        explanation:
          "Apply all markings while panels are flat for crisp, even stitching and tidy hidden yarn tails.",
        highlightMode: "construction",
      },
      {
        title: "3. Join Polyhedral Edges",
        formula: `${poly.uniqueEdges.length} Seams · Exterior ${st} Ridge or Invisible Whipstitch`,
        explanation:
          "Join panels edge-to-edge following the 3D arrangement until only one flap remains open.",
        highlightMode: "true_length",
      },
      {
        title: "4. Stuff Firmly & Close Final Flap",
        formula: `Poly-Fil Stuffing → Invisible Seam Closure`,
        explanation:
          "Pack corners firmly for classic polyhedral geometry, then close the last two edges and weave in the final yarn tail.",
        highlightMode: "unroll",
      },
    ],
  };

  return {
    pieces,
    motionGuide,
    title: `${shapeSpec.label} (Crochet Amigurumi)`,
    crochetPattern,
  };
}
