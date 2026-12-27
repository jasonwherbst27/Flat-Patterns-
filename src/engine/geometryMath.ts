import { FoldFace, PatternLine2D, PatternPiece, Vec2, Vec3 } from "../types/fitting";

// --- Pure 3D Vector Math Helpers ---
export function v3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function len3(a: Vec3): number {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

export function norm3(a: Vec3): Vec3 {
  const l = len3(a);
  if (l < 1e-9) return { x: 0, y: 1, z: 0 };
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

export function dist3(a: Vec3, b: Vec3): number {
  return len3(sub3(a, b));
}

export function faceNormal(verts: Vec3[]): Vec3 {
  if (verts.length < 3) return { x: 0, y: 1, z: 0 };
  // Newell's method handles both triangles and slightly non-planar quads robustly
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < verts.length; i++) {
    const c = verts[i];
    const n = verts[(i + 1) % verts.length];
    nx += (c.y - n.y) * (c.z + n.z);
    ny += (c.z - n.z) * (c.x + n.x);
    nz += (c.x - n.x) * (c.y + n.y);
  }
  return norm3({ x: nx, y: ny, z: nz });
}

export function faceArea3D(verts: Vec3[]): number {
  if (verts.length < 3) return 0;
  let area = 0;
  const v0 = verts[0];
  for (let i = 1; i < verts.length - 1; i++) {
    const e1 = sub3(verts[i], v0);
    const e2 = sub3(verts[i + 1], v0);
    area += 0.5 * len3(cross3(e1, e2));
  }
  return area;
}

/**
 * Rodrigues' rotation of point P around axis (origin A, unit direction U) by angle theta (radians).
 */
export function rotatePointAroundAxis(p: Vec3, origin: Vec3, axisUnit: Vec3, theta: number): Vec3 {
  if (Math.abs(theta) < 1e-9) return { ...p };
  const v = sub3(p, origin);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const kCrossV = cross3(axisUnit, v);
  const kDotV = dot3(axisUnit, v);
  const rotated: Vec3 = {
    x: v.x * cosT + kCrossV.x * sinT + axisUnit.x * kDotV * (1 - cosT),
    y: v.y * cosT + kCrossV.y * sinT + axisUnit.y * kDotV * (1 - cosT),
    z: v.z * cosT + kCrossV.z * sinT + axisUnit.z * kDotV * (1 - cosT),
  };
  return add3(origin, rotated);
}

/**
 * Compute exact signed rotation angle around directed hinge edge (hingeA -> hingeB)
 * that rotates `childNormal` onto `parentNormal` (making the two faces coplanar with aligned normals).
 */
export function computeUnfoldAngle(
  parentNormal: Vec3,
  childNormal: Vec3,
  hingeA: Vec3,
  hingeB: Vec3
): number {
  const axis = norm3(sub3(hingeB, hingeA));
  // Project both normals onto the plane perpendicular to axis
  const pProj = norm3(sub3(parentNormal, scale3(axis, dot3(parentNormal, axis))));
  const cProj = norm3(sub3(childNormal, scale3(axis, dot3(childNormal, axis))));
  const cosA = Math.max(-1, Math.min(1, dot3(cProj, pProj)));
  const sinA = dot3(axis, cross3(cProj, pProj));
  return Math.atan2(sinA, cosA);
}

export function ensureOutward(verts: Vec3[], refInside: Vec3): Vec3[] {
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

export function findEdgeIndex(poly: Vec3[], pA: Vec3, pB: Vec3, eps = 1e-4): number {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (
      (dist3(a, pA) < eps && dist3(b, pB) < eps) ||
      (dist3(a, pB) < eps && dist3(b, pA) < eps)
    ) {
      return i;
    }
  }
  return -1;
}

export function makeChildFace(
  id: number,
  parentFace: FoldFace,
  verts3D: Vec3[],
  hingeA: Vec3,
  hingeB: Vec3,
  isSmoothCurve: boolean,
  tabs?: FoldFace["tabs"],
  cutoutLoops3D?: Vec3[][],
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
    tabs,
    cutoutLoops3D,
    etchSegments3D,
  };
}

/**
 * Computes the 3D vertices of every face in a PatternPiece at a given unfold factor t in [0, 1],
 * plus optional glue/seam tab quads.
 *
 * At t = 0: Exact assembled 3D vertices.
 * At t = 1: Completely flat coplanar sheet laid onto the horizontal XZ plane (y = 0) centered at flatOffset.
 */
export interface EvaluatedFace3D {
  faceId: number;
  verts: Vec3[];
  tabs: Array<{
    quad: [Vec3, Vec3, Vec3, Vec3];
    scoreLine?: [Vec3, Vec3];
    label?: string;
    lockType?: string;
  }>;
  cutoutLoops: Vec3[][];
  etchSegments: Array<[Vec3, Vec3]>;
  hingeSegment?: [Vec3, Vec3];
  foldKind: "mountain" | "valley" | "roll";
  unfoldAngle: number;
  fillColor?: string;
}

interface Mat3 {
  // column-major or basis vectors
  x: Vec3;
  y: Vec3;
  z: Vec3;
}

function buildRootFlatTransform(rootVerts: Vec3[]): {
  origin: Vec3;
  basis: Mat3;
} {
  const n = faceNormal(rootVerts);
  const e0 = norm3(sub3(rootVerts[1], rootVerts[0]));
  const b = norm3(cross3(n, e0));
  // Re-orthogonalize e0
  const x = norm3(cross3(b, n));
  return {
    origin: rootVerts[0],
    basis: { x, y: n, z: b },
  };
}

/**
 * Evaluates exact hinged 3D positions of all faces in a piece at unfoldT in [0, 1].
 * First unfolds all child faces recursively around their hinge edges in parent space,
 * then smoothly aligns the root face onto the XZ horizontal plane (y=0) at `piece.flatOffset`.
 */
export function evaluatePieceAtUnfold(
  piece: PatternPiece,
  unfoldT: number,
  explodeT: number = 0
): EvaluatedFace3D[] {
  const t = Math.max(0, Math.min(1, unfoldT));
  const faces = piece.faces;
  if (faces.length === 0) return [];

  // Map faceId -> index
  const byId = new Map<number, FoldFace>();
  for (const f of faces) byId.set(f.id, f);

  // Build parent -> children adjacency and depth order (BFS from roots)
  const childrenMap = new Map<number, number[]>();
  const roots: FoldFace[] = [];
  for (const f of faces) {
    if (f.parentId === null || !byId.has(f.parentId)) {
      roots.push(f);
    } else {
      const list = childrenMap.get(f.parentId) ?? [];
      list.push(f.id);
      childrenMap.set(f.parentId, list);
    }
  }

  // Transform chain: each face stores the cumulative chain of hinge rotations from its ancestors + itself
  interface HingeRot {
    origin: Vec3;
    axis: Vec3;
    angle: number;
  }

  const faceRotChain = new Map<number, HingeRot[]>();
  const evaluatedVerts = new Map<number, Vec3[]>();
  const evaluatedHinges = new Map<number, [Vec3, Vec3]>();

  const applyChain = (pt: Vec3, chain: HingeRot[]): Vec3 => {
    let cur = pt;
    // Apply from innermost (face's own hinge) outward to root ancestor
    for (let i = chain.length - 1; i >= 0; i--) {
      cur = rotatePointAroundAxis(cur, chain[i].origin, chain[i].axis, chain[i].angle);
    }
    return cur;
  };

  const queue: FoldFace[] = [...roots];
  for (const r of roots) {
    faceRotChain.set(r.id, []);
    evaluatedVerts.set(
      r.id,
      r.verts3D.map((p) => ({ ...p }))
    );
  }

  while (queue.length > 0) {
    const parent = queue.shift()!;
    const parentChain = faceRotChain.get(parent.id) ?? [];
    const kids = childrenMap.get(parent.id) ?? [];
    for (const kidId of kids) {
      const kid = byId.get(kidId)!;
      const hingeA = kid.hingeA ?? kid.verts3D[0];
      const hingeB = kid.hingeB ?? kid.verts3D[1];
      const axis = norm3(sub3(hingeB, hingeA));
      const rot: HingeRot = {
        origin: hingeA,
        axis,
        angle: kid.unfoldAngle * t,
      };
      const kidChain = [...parentChain, rot];
      faceRotChain.set(kid.id, kidChain);
      evaluatedVerts.set(
        kid.id,
        kid.verts3D.map((p) => applyChain(p, kidChain))
      );
      evaluatedHinges.set(kid.id, [applyChain(hingeA, parentChain), applyChain(hingeB, parentChain)]);
      queue.push(kid);
    }
  }

  // Now compute the root-to-flat-table rigid transform so at t=1 the piece lies flat on y=0
  // centered cleanly at piece.flatOffset!
  const root = roots[0];
  const rootFrame = buildRootFlatTransform(root.verts3D);

  // Compute the flat (t=1) centroid in local root-plane coordinates (x, z) so flat layout is centered
  let minLX = Infinity;
  let maxLX = -Infinity;
  let minLZ = Infinity;
  let maxLZ = -Infinity;

  // Map a point from assembled space into root local frame (lx, ly, lz) where ly = 0 for coplanar points
  const toRootLocal = (p: Vec3): Vec3 => {
    const d = sub3(p, rootFrame.origin);
    return {
      x: dot3(d, rootFrame.basis.x),
      y: dot3(d, rootFrame.basis.y),
      z: dot3(d, rootFrame.basis.z),
    };
  };

  // Compute bounding box of current unfolded vertices in root local frame (use t=1 exact positions for stable flat anchor)
  // Actually computing the flat anchor once from rootFrame:
  const flatAnchorVerts = (f: FoldFace, chain: HingeRot[]): Vec3[] => {
    const fullChain = chain.map((c) => ({
      origin: c.origin,
      axis: c.axis,
      angle: t > 1e-6 ? c.angle / t : 0,
    }));
    // Wait: if t=0 we don't need flat anchor except for interpolation; let's compute full unfold chain cleanly if t>0
    return f.verts3D.map((p) => applyChain(p, fullChain));
  };

  // Build full unfold chain (angle = kid.unfoldAngle) only when needed for smooth root-to-table transition
  const fullChains = new Map<number, HingeRot[]>();
  const fq: FoldFace[] = [...roots];
  for (const r of roots) fullChains.set(r.id, []);
  while (fq.length > 0) {
    const p = fq.shift()!;
    const pc = fullChains.get(p.id) ?? [];
    for (const kidId of childrenMap.get(p.id) ?? []) {
      const kid = byId.get(kidId)!;
      const hA = kid.hingeA ?? kid.verts3D[0];
      const hB = kid.hingeB ?? kid.verts3D[1];
      fullChains.set(kid.id, [
        ...pc,
        { origin: hA, axis: norm3(sub3(hB, hA)), angle: kid.unfoldAngle },
      ]);
      fq.push(kid);
    }
  }

  for (const f of faces) {
    const fc = fullChains.get(f.id) ?? [];
    for (const pt of f.verts3D) {
      const flatP = applyChain(pt, fc);
      const loc = toRootLocal(flatP);
      if (loc.x < minLX) minLX = loc.x;
      if (loc.x > maxLX) maxLX = loc.x;
      if (loc.z < minLZ) minLZ = loc.z;
      if (loc.z > maxLZ) maxLZ = loc.z;
    }
  }
  const centerLX = 0.5 * (minLX + maxLX);
  const centerLZ = 0.5 * (minLZ + maxLZ);

  // Target world position of a point `p` when completely flat on y=0:
  const toFlatWorld = (p: Vec3): Vec3 => {
    const loc = toRootLocal(p);
    return {
      x: loc.x - centerLX + piece.flatOffset.x,
      y: loc.y, // 0 when fully unfolded!
      z: loc.z - centerLZ + piece.flatOffset.y,
    };
  };

  // Smoothly interpolate rigid pose of the piece from assembled world pose (t=0) to flat table pose (t=1)
  // Using smoothstep on the rigid table-landing phase so unfolding + laying down feels silky and natural!
  const landT = t * t * (3 - 2 * t);

  // Compute rotation matrix R_flat that maps rootFrame.basis -> world (X, Y, Z)
  // Wait: rootFrame.basis.x -> (1,0,0), rootFrame.basis.y -> (0,1,0), rootFrame.basis.z -> (0,0,1)
  // We can convert R_flat to an axis-angle rotation (theta, axis) and scale theta by landT!
  // R_flat rows are basis.x, basis.y, basis.z:
  const r00 = rootFrame.basis.x.x, r01 = rootFrame.basis.x.y, r02 = rootFrame.basis.x.z;
  const r10 = rootFrame.basis.y.x, r11 = rootFrame.basis.y.y, r12 = rootFrame.basis.y.z;
  const r20 = rootFrame.basis.z.x, r21 = rootFrame.basis.z.y, r22 = rootFrame.basis.z.z;

  const trace = r00 + r11 + r22;
  let rotAngle = Math.acos(Math.max(-1, Math.min(1, (trace - 1) * 0.5)));
  let rotAxis: Vec3 = { x: 0, y: 1, z: 0 };
  if (rotAngle > 1e-5) {
    if (Math.abs(Math.PI - rotAngle) < 1e-4) {
      // 180-degree rotation: pick largest diagonal component
      if (r00 >= r11 && r00 >= r22) {
        const sx = Math.sqrt(Math.max(0, (r00 + 1) * 0.5));
        rotAxis = norm3({ x: sx, y: r01 / (2 * sx || 1), z: r02 / (2 * sx || 1) });
      } else if (r11 >= r22) {
        const sy = Math.sqrt(Math.max(0, (r11 + 1) * 0.5));
        rotAxis = norm3({ x: r01 / (2 * sy || 1), y: sy, z: r12 / (2 * sy || 1) });
      } else {
        const sz = Math.sqrt(Math.max(0, (r22 + 1) * 0.5));
        rotAxis = norm3({ x: r02 / (2 * sz || 1), y: r12 / (2 * sz || 1), z: sz });
      }
    } else {
      const denom = 2 * Math.sin(rotAngle);
      rotAxis = norm3({
        x: (r21 - r12) / denom,
        y: (r02 - r20) / denom,
        z: (r10 - r01) / denom,
      });
    }
  } else {
    rotAngle = 0;
  }

  // Pivot around the assembled piece's flat-center point in world space
  const assembledCenterWorld = add3(
    rootFrame.origin,
    add3(scale3(rootFrame.basis.x, centerLX), scale3(rootFrame.basis.z, centerLZ))
  );
  const flatCenterWorld: Vec3 = {
    x: piece.flatOffset.x,
    y: 0,
    z: piece.flatOffset.y,
  };

  const explodeVec = scale3(piece.explodeDir, piece.explodeDistance * explodeT);

  const transformToWorld = (p: Vec3): Vec3 => {
    if (landT > 0.9999 && explodeT < 1e-6) {
      return toFlatWorld(p);
    }
    // Rotate p around assembledCenterWorld by landT * rotAngle
    const rotated = rotatePointAroundAxis(p, assembledCenterWorld, rotAxis, rotAngle * landT);
    // Translate center from assembledCenterWorld to flatCenterWorld
    const shift = scale3(sub3(flatCenterWorld, assembledCenterWorld), landT);
    return add3(add3(rotated, shift), explodeVec);
  };

  // Build final evaluated faces + chamfered seam/glue tabs
  const results: EvaluatedFace3D[] = [];
  for (const f of faces) {
    const rawVerts = evaluatedVerts.get(f.id) ?? f.verts3D;
    const worldVerts = rawVerts.map(transformToWorld);
    const n = faceNormal(worldVerts);

    const tabs: EvaluatedFace3D["tabs"] = [];
    if (f.tabs && f.tabs.length > 0) {
      for (const tab of f.tabs) {
        if (tab.width <= 1e-5) continue;
        const a = worldVerts[tab.edgeIndex % worldVerts.length];
        const b = worldVerts[(tab.edgeIndex + 1) % worldVerts.length];
        const edgeVec = sub3(b, a);
        const edgeLen = len3(edgeVec);
        if (edgeLen < 1e-5) continue;
        const edgeDir = scale3(edgeVec, 1 / edgeLen);
        // Outward perpendicular vector in face plane (assuming CCW winding with outward normal n)
        let outward = norm3(cross3(edgeDir, n));
        // Verify outward points away from face centroid
        const centroid = scale3(
          worldVerts.reduce((acc, v) => add3(acc, v), v3(0, 0, 0)),
          1 / worldVerts.length
        );
        const edgeMid = scale3(add3(a, b), 0.5);
        if (dot3(outward, sub3(edgeMid, centroid)) < 0) {
          outward = scale3(outward, -1);
        }
        const lockType = tab.lockType ?? "lap";
        // Distinct chamfer & internal score lines per HVAC seam lock / papercraft profile
        let chamferFactor = 0.45;
        let scoreRatio = 0; // 0 = single fold; >0 = secondary brake score line at ratio of tab width
        if (lockType === "pittsburgh") {
          chamferFactor = 0.16;
          scoreRatio = 0.55;
        } else if (lockType === "standing") {
          chamferFactor = 0.08;
          scoreRatio = 0.5;
        } else if (lockType === "grooved") {
          chamferFactor = 0.12;
          scoreRatio = 0.5;
        } else if (lockType === "lap") {
          chamferFactor = 0.25;
          scoreRatio = 0;
        } else if (lockType === "sewing_seam") {
          // Square fabric seam allowance
          chamferFactor = 0.04;
          scoreRatio = 0;
        } else {
          // glue_tab (22 deg chamfer)
          chamferFactor = 0.45;
          scoreRatio = 0;
        }
        const chamfer = Math.min(tab.width * chamferFactor, edgeLen * 0.28);
        const c = add3(add3(b, scale3(edgeDir, -chamfer)), scale3(outward, tab.width));
        const d = add3(add3(a, scale3(edgeDir, chamfer)), scale3(outward, tab.width));
        let scoreLine: [Vec3, Vec3] | undefined;
        if (scoreRatio > 0) {
          const sChamfer = chamfer * scoreRatio;
          const sA = add3(add3(a, scale3(edgeDir, sChamfer)), scale3(outward, tab.width * scoreRatio));
          const sB = add3(add3(b, scale3(edgeDir, -sChamfer)), scale3(outward, tab.width * scoreRatio));
          scoreLine = [sA, sB];
        }
        tabs.push({
          quad: [a, b, c, d],
          scoreLine,
          label: tab.label,
          lockType,
        });
      }
    }

    const rawHinge = evaluatedHinges.get(f.id);
    const hingeSegment: [Vec3, Vec3] | undefined = rawHinge
      ? [transformToWorld(rawHinge[0]), transformToWorld(rawHinge[1])]
      : undefined;

    const chain = faceRotChain.get(f.id) ?? [];
    const cutoutLoops: Vec3[][] = (f.cutoutLoops3D ?? []).map((loop) =>
      loop.map((pt) => transformToWorld(applyChain(pt, chain)))
    );
    const etchSegments: Array<[Vec3, Vec3]> = (f.etchSegments3D ?? []).map(([pA, pB]) => [
      transformToWorld(applyChain(pA, chain)),
      transformToWorld(applyChain(pB, chain)),
    ]);

    results.push({
      faceId: f.id,
      verts: worldVerts,
      tabs,
      cutoutLoops,
      etchSegments,
      hingeSegment,
      foldKind: f.foldKind,
      unfoldAngle: f.unfoldAngle,
      fillColor: f.fillColor,
    });
  }

  return results;
}

/**
 * Extracts exact 2D flat pattern lines, polygons, bounding box, and area for a PatternPiece
 * by evaluating the hinge tree at unfoldT = 1.0!
 */
export function finalizePiece2D(piece: PatternPiece): PatternPiece {
  const flatFaces = evaluatePieceAtUnfold(piece, 1.0, 0);

  // Build edge map to classify cut edges vs internal fold edges
  // Quantize 2D coordinates to match shared edges reliably
  const keyOf = (x: number, y: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
  const edgeKey = (a: Vec2, b: Vec2) => {
    const ka = keyOf(a.x, a.y);
    const kb = keyOf(b.x, b.y);
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
  };

  const hingeKeys = new Map<
    string,
    { x1: number; y1: number; x2: number; y2: number; kind: "mountain" | "valley" | "roll"; angleDeg: number }
  >();

  for (const ef of flatFaces) {
    if (ef.hingeSegment) {
      const a: Vec2 = { x: ef.hingeSegment[0].x, y: ef.hingeSegment[0].z };
      const b: Vec2 = { x: ef.hingeSegment[1].x, y: ef.hingeSegment[1].z };
      const ek = edgeKey(a, b);
      hingeKeys.set(ek, {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        kind: ef.foldKind,
        angleDeg: Math.round(Math.abs((ef.unfoldAngle * 180) / Math.PI) * 10) / 10,
      });
    }
  }

  const edgeCounts = new Map<string, { a: Vec2; b: Vec2; count: number }>();
  const outlinePolygons2D: Vec2[][] = [];
  const outlinePolygonColors2D: Array<string | undefined> = [];
  let area = 0;

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;

  const includePt = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const ef of flatFaces) {
    const poly2D: Vec2[] = ef.verts.map((v) => ({ x: v.x, y: v.z }));
    outlinePolygons2D.push(poly2D);
    outlinePolygonColors2D.push(ef.fillColor);
    area += faceArea3D(ef.verts);

    for (let i = 0; i < poly2D.length; i++) {
      const a = poly2D[i];
      const b = poly2D[(i + 1) % poly2D.length];
      includePt(a.x, a.y);
      const ek = edgeKey(a, b);
      const existing = edgeCounts.get(ek);
      if (existing) {
        existing.count += 1;
      } else {
        edgeCounts.set(ek, { a, b, count: 1 });
      }
    }
  }

  const lines2D: PatternLine2D[] = [];

  // Track edges that have a glue/seam tab attached so their base edge becomes a fold or stitch line instead of cut line
  const tabBaseEdges = new Set<string>();
  for (const ef of flatFaces) {
    for (const tab of ef.tabs) {
      const [a, b, c, d] = tab.quad.map((v) => ({ x: v.x, y: v.z }));
      includePt(c.x, c.y);
      includePt(d.x, d.y);
      tabBaseEdges.add(edgeKey(a, b));
      // Outer 3 sides of the tab are cut lines (tagged as "tab" for styling + TABS layer in DXF)
      lines2D.push({ x1: b.x, y1: b.y, x2: c.x, y2: c.y, kind: "tab" });
      lines2D.push({ x1: c.x, y1: c.y, x2: d.x, y2: d.y, kind: "tab" });
      lines2D.push({ x1: d.x, y1: d.y, x2: a.x, y2: a.y, kind: "tab" });
      if (tab.lockType === "sewing_seam") {
        // Sewing stitch line (dashed, no press-brake bend deduction)
        lines2D.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind: "seam_score" });
      } else {
        // Base of tab is a fold line (90 deg seam or glue fold)
        lines2D.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind: "mountain", angleDeg: 90 });
      }
      // Secondary internal brake score line for Pittsburgh, Standing, and Grooved lock seams
      if (tab.scoreLine) {
        const [sa, sb] = tab.scoreLine;
        lines2D.push({ x1: sa.x, y1: sa.z, x2: sb.x, y2: sb.z, kind: "seam_score", angleDeg: 90 });
      }
    }
  }

  // Classify face edges
  for (const [ek, { a, b, count }] of edgeCounts.entries()) {
    if (hingeKeys.has(ek)) {
      const h = hingeKeys.get(ek)!;
      if (h.angleDeg >= 0.4) {
        lines2D.push({
          x1: h.x1,
          y1: h.y1,
          x2: h.x2,
          y2: h.y2,
          kind: h.kind,
          angleDeg: h.angleDeg,
        });
      }
    } else if (count === 1) {
      if (!tabBaseEdges.has(ek)) {
        lines2D.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind: "cut" });
      }
    }
  }

  // Add face-local 3D cutouts (windows, doors, hatches) and surface etch/grid lines
  for (const ef of flatFaces) {
    for (const loop of ef.cutoutLoops) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        lines2D.push({ x1: a.x, y1: a.z, x2: b.x, y2: b.z, kind: "cutout" });
      }
    }
    for (const [sa, sb] of ef.etchSegments) {
      lines2D.push({ x1: sa.x, y1: sa.z, x2: sb.x, y2: sb.z, kind: "etch" });
    }
  }

  // Add any piece-level 2D cutout polygons (e.g. pipe tee saddle cutout on main pipe wrapper)
  if (piece.cutoutPolygons2D) {
    for (const loop of piece.cutoutPolygons2D) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        // Offset by piece.flatOffset
        const ax = a.x + piece.flatOffset.x;
        const ay = a.y + piece.flatOffset.y;
        const bx = b.x + piece.flatOffset.x;
        const by = b.y + piece.flatOffset.y;
        includePt(ax, ay);
        lines2D.push({ x1: ax, y1: ay, x2: bx, y2: by, kind: "cutout" });
      }
    }
  }

  if (!isFinite(minX)) {
    minX = minY = maxX = maxY = 0;
  }

  return {
    ...piece,
    lines2D,
    outlinePolygons2D,
    outlinePolygonColors2D,
    area,
    bbox2D: {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    },
    labelPos2D: {
      x: 0.5 * (minX + maxX),
      y: 0.5 * (minY + maxY),
    },
  };
}
