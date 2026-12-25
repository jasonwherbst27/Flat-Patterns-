import {
  FoldFace,
  ImportedMeshData,
  MotionGuideOverlay,
  PatternPiece,
  SeamLockType,
  Vec2,
  Vec3,
} from "../types/fitting";
import {
  add3,
  computeUnfoldAngle,
  cross3,
  dist3,
  dot3,
  faceNormal,
  len3,
  norm3,
  scale3,
  sub3,
  v3,
} from "./geometryMath";

const MAX_UNFOLD_TRIANGLES = 320;

function normalizeTriangleList(rawTris: number[]): { normalized: number[]; originalCount: number } {
  const triCount = Math.floor(rawTris.length / 9);
  if (triCount === 0) {
    throw new Error("No valid triangular faces found in this 3D file.");
  }

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  for (let i = 0; i < triCount * 9; i += 3) {
    const x = rawTris[i];
    const y = rawTris[i + 1];
    const z = rawTris[i + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const cx = 0.5 * (minX + maxX);
  const cz = 0.5 * (minZ + maxZ);
  const height = Math.max(1e-5, maxY - minY);

  // Guard against extremely dense hi-poly meshes (for craft unfolding, keep <= MAX_UNFOLD_TRIANGLES)
  const stride = triCount > MAX_UNFOLD_TRIANGLES ? Math.ceil(triCount / MAX_UNFOLD_TRIANGLES) : 1;
  const normalized: number[] = [];

  for (let t = 0; t < triCount; t += stride) {
    const base = t * 9;
    const p0 = v3((rawTris[base] - cx) / height, (rawTris[base + 1] - minY) / height, (rawTris[base + 2] - cz) / height);
    const p1 = v3((rawTris[base + 3] - cx) / height, (rawTris[base + 4] - minY) / height, (rawTris[base + 5] - cz) / height);
    const p2 = v3((rawTris[base + 6] - cx) / height, (rawTris[base + 7] - minY) / height, (rawTris[base + 8] - cz) / height);

    // Filter out degenerate zero-area triangles
    const area = 0.5 * len3(cross3(sub3(p1, p0), sub3(p2, p0)));
    if (area < 1e-7) continue;

    normalized.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
  }

  return { normalized, originalCount: triCount };
}

/**
 * Parses a Wavefront .OBJ text string into normalized triangle soup.
 */
export function parseOBJText(text: string, filename: string): ImportedMeshData {
  const verts: Vec3[] = [];
  const rawTris: number[] = [];

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === "v" && parts.length >= 4) {
      verts.push(v3(parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3])));
    } else if (parts[0] === "f" && parts.length >= 4) {
      const indices: number[] = [];
      for (let i = 1; i < parts.length; i++) {
        const token = parts[i].split("/")[0];
        let idx = parseInt(token, 10);
        if (Number.isNaN(idx)) continue;
        idx = idx < 0 ? verts.length + idx : idx - 1;
        if (idx >= 0 && idx < verts.length) {
          indices.push(idx);
        }
      }
      // Fan triangulate n-gons
      for (let i = 1; i < indices.length - 1; i++) {
        const a = verts[indices[0]];
        const b = verts[indices[i]];
        const c = verts[indices[i + 1]];
        rawTris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
    }
  }

  const { normalized, originalCount } = normalizeTriangleList(rawTris);
  return {
    name: filename.replace(/\.(obj|stl)$/i, "") || "Imported OBJ Mesh",
    format: "obj",
    normalizedTriangles: normalized,
    originalFaceCount: originalCount,
  };
}

/**
 * Parses either Binary or ASCII .STL ArrayBuffer into normalized triangle soup.
 */
export function parseSTLBuffer(buffer: ArrayBuffer, filename: string): ImportedMeshData {
  const rawTris: number[] = [];
  const bytes = new Uint8Array(buffer);

  // Detect binary vs ASCII STL robustly:
  // Binary STL has 80-byte header + 4-byte uint32 triCount, and exact byteLength = 84 + 50 * triCount.
  let isBinary = false;
  if (bytes.byteLength >= 84) {
    const view = new DataView(buffer);
    const triCount = view.getUint32(80, true);
    if (84 + triCount * 50 === bytes.byteLength && triCount > 0) {
      isBinary = true;
      for (let t = 0; t < triCount; t++) {
        const off = 84 + t * 50 + 12; // skip 12-byte normal
        for (let v = 0; v < 3; v++) {
          const x = view.getFloat32(off + v * 12, true);
          const y = view.getFloat32(off + v * 12 + 4, true);
          const z = view.getFloat32(off + v * 12 + 8, true);
          // STL is often Z-up; map (x, z, -y) so it stands upright cleanly in Y-up Three.js
          rawTris.push(x, z, -y);
        }
      }
    }
  }

  if (!isBinary) {
    const text = new TextDecoder("utf-8").decode(bytes);
    const vertexRegex = /vertex\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)/g;
    let match: RegExpExecArray | null;
    while ((match = vertexRegex.exec(text)) !== null) {
      const x = parseFloat(match[1]);
      const y = parseFloat(match[2]);
      const z = parseFloat(match[3]);
      rawTris.push(x, z, -y);
    }
  }

  const { normalized, originalCount } = normalizeTriangleList(rawTris);
  return {
    name: filename.replace(/\.(obj|stl)$/i, "") || "Imported STL Mesh",
    format: "stl",
    normalizedTriangles: normalized,
    originalFaceCount: originalCount,
  };
}

/**
 * Generates ready-to-unfold sample polyhedral 3D meshes so users can test
 * the .OBJ/.STL spanning-tree unfolder immediately with 1 click.
 */
export function createSamplePolyhedronMesh(
  kind: "icosahedron" | "geodesic_dome" | "faceted_crystal"
): ImportedMeshData {
  const rawTris: number[] = [];

  if (kind === "icosahedron") {
    const phi = (1 + Math.sqrt(5)) / 2;
    const rawV: Vec3[] = [
      v3(-1, phi, 0), v3(1, phi, 0), v3(-1, -phi, 0), v3(1, -phi, 0),
      v3(0, -1, phi), v3(0, 1, phi), v3(0, -1, -phi), v3(0, 1, -phi),
      v3(phi, 0, -1), v3(phi, 0, 1), v3(-phi, 0, -1), v3(-phi, 0, 1),
    ];
    const faces = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    for (const [a, b, c] of faces) {
      rawTris.push(
        rawV[a].x, rawV[a].y, rawV[a].z,
        rawV[b].x, rawV[b].y, rawV[b].z,
        rawV[c].x, rawV[c].y, rawV[c].z
      );
    }
    const { normalized, originalCount } = normalizeTriangleList(rawTris);
    return {
      name: "Regular Icosahedron (20-Face Polyhedron)",
      format: "obj",
      normalizedTriangles: normalized,
      originalFaceCount: originalCount,
    };
  }

  if (kind === "geodesic_dome") {
    // 2-tier 10-sided architectural geodesic pavilion dome
    const n = 10;
    const r0 = 1.0, y0 = 0;
    const r1 = 0.88, y1 = 0.48;
    const r2 = 0.52, y2 = 0.85;
    const apex = v3(0, 1.0, 0);
    const ring = (r: number, y: number, phase: number) =>
      Array.from({ length: n }, (_, i) => {
        const a = ((i + phase) / n) * Math.PI * 2;
        return v3(r * Math.cos(a), y, r * Math.sin(a));
      });
    const R0 = ring(r0, y0, 0);
    const R1 = ring(r1, y1, 0.5);
    const R2 = ring(r2, y2, 0);
    const pushTri = (a: Vec3, b: Vec3, c: Vec3) => {
      rawTris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    };
    for (let i = 0; i < n; i++) {
      const ni = (i + 1) % n;
      pushTri(R0[i], R0[ni], R1[i]);
      pushTri(R0[ni], R1[ni], R1[i]);
      pushTri(R1[i], R1[ni], R2[ni]);
      pushTri(R1[i], R2[ni], R2[i]);
      pushTri(R2[i], R2[ni], apex);
    }
    const { normalized, originalCount } = normalizeTriangleList(rawTris);
    return {
      name: "Architectural Geodesic Dome Pavilion",
      format: "obj",
      normalizedTriangles: normalized,
      originalFaceCount: originalCount,
    };
  }

  // Faceted Crystal Spire (6-sided asymmetric quartz cluster)
  const sides = 6;
  const base = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    return v3(0.32 * Math.cos(a), 0, 0.28 * Math.sin(a));
  });
  const mid = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 + 0.18;
    return v3(0.45 * Math.cos(a), 0.62 + (i % 2) * 0.08, 0.38 * Math.sin(a));
  });
  const tip = v3(0.05, 1.0, -0.02);
  const botCenter = v3(0, 0, 0);
  const pushTri = (a: Vec3, b: Vec3, c: Vec3) => {
    rawTris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  for (let i = 0; i < sides; i++) {
    const ni = (i + 1) % sides;
    pushTri(base[i], base[ni], mid[i]);
    pushTri(base[ni], mid[ni], mid[i]);
    pushTri(mid[i], mid[ni], tip);
    pushTri(botCenter, base[ni], base[i]);
  }
  const { normalized, originalCount } = normalizeTriangleList(rawTris);
  return {
    name: "Faceted Quartz Crystal Spire",
    format: "stl",
    normalizedTriangles: normalized,
    originalFaceCount: originalCount,
  };
}

// --- 2D Triangle Overlap Check (Separating Axis Theorem with small inset tolerance) ---
function shrinkTri2D(tri: [Vec2, Vec2, Vec2], eps: number): [Vec2, Vec2, Vec2] {
  const cx = (tri[0].x + tri[1].x + tri[2].x) / 3;
  const cy = (tri[0].y + tri[1].y + tri[2].y) / 3;
  const shrink = (p: Vec2): Vec2 => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) return p;
    const f = Math.max(0.5, (l - eps) / l);
    return { x: cx + dx * f, y: cy + dy * f };
  };
  return [shrink(tri[0]), shrink(tri[1]), shrink(tri[2])];
}

function trianglesOverlap2D(rawA: [Vec2, Vec2, Vec2], rawB: [Vec2, Vec2, Vec2], tol: number): boolean {
  const a = shrinkTri2D(rawA, tol);
  const b = shrinkTri2D(rawB, tol);

  const testAxes = (t1: [Vec2, Vec2, Vec2], t2: [Vec2, Vec2, Vec2]): boolean => {
    for (let i = 0; i < 3; i++) {
      const p1 = t1[i];
      const p2 = t1[(i + 1) % 3];
      const nx = -(p2.y - p1.y);
      const ny = p2.x - p1.x;
      const len = Math.hypot(nx, ny);
      if (len < 1e-8) continue;
      let min1 = Infinity, max1 = -Infinity;
      let min2 = Infinity, max2 = -Infinity;
      for (const p of t1) {
        const proj = p.x * nx + p.y * ny;
        if (proj < min1) min1 = proj;
        if (proj > max1) max1 = proj;
      }
      for (const p of t2) {
        const proj = p.x * nx + p.y * ny;
        if (proj < min2) min2 = proj;
        if (proj > max2) max2 = proj;
      }
      if (max1 <= min2 || max2 <= min1) return false; // Separated!
    }
    return true;
  };

  return testAxes(a, b) && testAxes(b, a);
}

/**
 * Unfolds an arbitrary imported 3D triangle mesh (.OBJ or .STL) into non-overlapping
 * foldable PatternPieces (Islands) with exact hinge trees and glue tabs!
 */
export function unfoldImportedMesh(
  mesh: ImportedMeshData,
  targetHeight: number,
  seamAllowance: number,
  seamLockType: SeamLockType,
  unitLabel: string
): { pieces: PatternPiece[]; motionGuide: MotionGuideOverlay } {
  const H = Math.max(1, targetHeight);
  const coords = mesh.normalizedTriangles;
  const numTris = Math.floor(coords.length / 9);

  // Build scaled triangles
  const tris: Array<[Vec3, Vec3, Vec3]> = [];
  let sumX = 0, sumY = 0, sumZ = 0;
  for (let t = 0; t < numTris; t++) {
    const b = t * 9;
    const p0 = v3(coords[b] * H, coords[b + 1] * H, coords[b + 2] * H);
    const p1 = v3(coords[b + 3] * H, coords[b + 4] * H, coords[b + 5] * H);
    const p2 = v3(coords[b + 6] * H, coords[b + 7] * H, coords[b + 8] * H);
    tris.push([p0, p1, p2]);
    sumX += p0.x + p1.x + p2.x;
    sumY += p0.y + p1.y + p2.y;
    sumZ += p0.z + p1.z + p2.z;
  }
  const meshCentroid = v3(sumX / (numTris * 3), sumY / (numTris * 3), sumZ / (numTris * 3));

  // Ensure outward normals where possible
  const orientedTris: Array<[Vec3, Vec3, Vec3]> = tris.map((tri) => {
    const n = faceNormal(tri);
    const c = scale3(add3(add3(tri[0], tri[1]), tri[2]), 1 / 3);
    if (dot3(n, sub3(c, meshCentroid)) < 0) {
      return [tri[0], tri[2], tri[1]];
    }
    return tri;
  });

  // Build quantized edge adjacency map
  const vKey = (p: Vec3) =>
    `${Math.round(p.x * 500)},${Math.round(p.y * 500)},${Math.round(p.z * 500)}`;
  const eKey = (a: Vec3, b: Vec3) => {
    const ka = vKey(a);
    const kb = vKey(b);
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
  };

  interface EdgeAdj {
    triIdx: number;
    edgeIdx: number;
    a: Vec3;
    b: Vec3;
  }

  const edgeMap = new Map<string, EdgeAdj[]>();
  for (let t = 0; t < numTris; t++) {
    const tri = orientedTris[t];
    for (let e = 0; e < 3; e++) {
      const a = tri[e];
      const b = tri[(e + 1) % 3];
      const k = eKey(a, b);
      const list = edgeMap.get(k) ?? [];
      list.push({ triIdx: t, edgeIdx: e, a, b });
      edgeMap.set(k, list);
    }
  }

  // Adjacency per triangle
  const neighbors: Array<Array<{ to: number; edgeIdx: number; a: Vec3; b: Vec3; edgeKey: string }>> =
    Array.from({ length: numTris }, () => []);

  for (const [k, adjList] of edgeMap.entries()) {
    if (adjList.length === 2) {
      const [u, w] = adjList;
      neighbors[u.triIdx].push({ to: w.triIdx, edgeIdx: u.edgeIdx, a: u.a, b: u.b, edgeKey: k });
      neighbors[w.triIdx].push({ to: u.triIdx, edgeIdx: w.edgeIdx, a: w.a, b: w.b, edgeKey: k });
    }
  }

  // Greedy overlap-free spanning-tree island decomposition!
  const visited = new Uint8Array(numTris);
  const usedHingeEdgeKeys = new Set<string>();
  const pieces: PatternPiece[] = [];
  const maxFacesPerIsland = 26;
  const overlapTol = H * 0.012;

  // Helper: place child triangle in 2D plane given parent's 2D edge (A2 -> B2) and 3D edge (A3 -> B3)
  const projectChildTo2D = (
    parent2D: [Vec2, Vec2, Vec2],
    parentTri3D: [Vec3, Vec3, Vec3],
    childTri3D: [Vec3, Vec3, Vec3],
    sharedA: Vec3,
    sharedB: Vec3
  ): [Vec2, Vec2, Vec2] | null => {
    // Find sharedA, sharedB in parentTri3D
    const idxA = parentTri3D.findIndex((p) => dist3(p, sharedA) < H * 0.005);
    const idxB = parentTri3D.findIndex((p) => dist3(p, sharedB) < H * 0.005);
    if (idxA < 0 || idxB < 0) return null;
    const idxOtherP = 3 - idxA - idxB;

    const a2 = parent2D[idxA];
    const b2 = parent2D[idxB];
    const otherP2 = parent2D[idxOtherP];

    // Find the third vertex C of childTri3D
    const cIdxA = childTri3D.findIndex((p) => dist3(p, sharedA) < H * 0.005);
    const cIdxB = childTri3D.findIndex((p) => dist3(p, sharedB) < H * 0.005);
    if (cIdxA < 0 || cIdxB < 0) return null;
    const cIdxC = 3 - cIdxA - cIdxB;
    const c3 = childTri3D[cIdxC];

    const ab3 = sub3(sharedB, sharedA);
    const lenAB = len3(ab3);
    if (lenAB < 1e-6) return null;
    const ac3 = sub3(c3, sharedA);
    const projAlong = dot3(ac3, ab3) / lenAB;
    const perpDist = len3(sub3(ac3, scale3(ab3, projAlong / lenAB)));

    // 2D basis along a2 -> b2
    const dx = (b2.x - a2.x) / lenAB;
    const dy = (b2.y - a2.y) / lenAB;
    // Choose normal side OPPOSITE to parent's third vertex otherP2
    let nx = -dy;
    let ny = dx;
    const sideParent = (otherP2.x - a2.x) * nx + (otherP2.y - a2.y) * ny;
    if (sideParent > 0) {
      nx = -nx;
      ny = -ny;
    }

    const c2: Vec2 = {
      x: a2.x + dx * projAlong + nx * perpDist,
      y: a2.y + dy * projAlong + ny * perpDist,
    };

    const result: Vec2[] = [a2, b2, c2];
    const ordered: [Vec2, Vec2, Vec2] = [a2, b2, c2];
    ordered[cIdxA] = result[0];
    ordered[cIdxB] = result[1];
    ordered[cIdxC] = result[2];
    return ordered;
  };

  let islandCounter = 0;
  for (let startTri = 0; startTri < numTris; startTri++) {
    if (visited[startTri]) continue;
    islandCounter++;
    visited[startTri] = 1;

    const rootTri = orientedTris[startTri];
    const rootFace: FoldFace = {
      id: startTri,
      verts3D: rootTri,
      parentId: null,
      unfoldAngle: 0,
      foldKind: "mountain",
    };

    // Place root triangle in 2D
    const e01 = sub3(rootTri[1], rootTri[0]);
    const l01 = Math.max(1e-6, len3(e01));
    const e02 = sub3(rootTri[2], rootTri[0]);
    const u02 = dot3(e02, e01) / l01;
    const v02 = len3(sub3(e02, scale3(e01, u02 / l01)));
    const root2D: [Vec2, Vec2, Vec2] = [
      { x: 0, y: 0 },
      { x: l01, y: 0 },
      { x: u02, y: v02 },
    ];

    const islandFaces: FoldFace[] = [rootFace];
    const island2DMap = new Map<number, [Vec2, Vec2, Vec2]>();
    island2DMap.set(startTri, root2D);
    const island2DList: Array<[Vec2, Vec2, Vec2]> = [root2D];

    const queue: number[] = [startTri];

    while (queue.length > 0 && islandFaces.length < maxFacesPerIsland) {
      const curIdx = queue.shift()!;
      const curFace = islandFaces.find((f) => f.id === curIdx)!;
      const cur2D = island2DMap.get(curIdx)!;
      const curTri = orientedTris[curIdx];

      for (const nb of neighbors[curIdx]) {
        if (visited[nb.to] || islandFaces.length >= maxFacesPerIsland) continue;
        const childTri = orientedTris[nb.to];
        const child2D = projectChildTo2D(cur2D, curTri, childTri, nb.a, nb.b);
        if (!child2D) continue;

        // Check overlap against all existing triangles in this island
        let overlaps = false;
        for (const existing of island2DList) {
          if (trianglesOverlap2D(child2D, existing, overlapTol)) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;

        // Accept into island!
        visited[nb.to] = 1;
        usedHingeEdgeKeys.add(nb.edgeKey);
        const pNorm = faceNormal(curFace.verts3D);
        const cNorm = faceNormal(childTri);
        const unfoldAngle = computeUnfoldAngle(pNorm, cNorm, nb.a, nb.b);
        const childFace: FoldFace = {
          id: nb.to,
          verts3D: childTri,
          parentId: curFace.id,
          hingeA: nb.a,
          hingeB: nb.b,
          unfoldAngle,
          foldKind: unfoldAngle >= 0 ? "mountain" : "valley",
        };
        islandFaces.push(childFace);
        island2DMap.set(nb.to, child2D);
        island2DList.push(child2D);
        queue.push(nb.to);
      }
    }

    // Compute island centroid for Exploded View radial direction
    let ix = 0, iy = 0, iz = 0, vc = 0;
    for (const f of islandFaces) {
      for (const p of f.verts3D) {
        ix += p.x;
        iy += p.y;
        iz += p.z;
        vc++;
      }
    }
    const islandCenter = v3(ix / vc, iy / vc, iz / vc);
    const explodeDir = norm3(sub3(islandCenter, meshCentroid));

    pieces.push({
      id: `island_${islandCounter}`,
      name: `Mesh Island ${islandCounter}`,
      subtitle: `${islandFaces.length} faces`,
      faces: islandFaces,
      explodeDir,
      explodeDistance: H * 0.45,
      flatOffset: { x: 0, y: 0 },
      lines2D: [],
      outlinePolygons2D: [],
      bbox2D: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      area: 0,
      labelPos2D: { x: 0, y: 0 },
    });
  }

  // Attach numbered glue/seam tabs on one side of every cut edge between two triangles!
  if (seamAllowance > 0) {
    const tabbedEdges = new Set<string>();
    let tabNum = 1;
    for (const piece of pieces) {
      for (const face of piece.faces) {
        const tabs: NonNullable<FoldFace["tabs"]> = [];
        for (const nb of neighbors[face.id]) {
          if (!usedHingeEdgeKeys.has(nb.edgeKey) && !tabbedEdges.has(nb.edgeKey)) {
            tabbedEdges.add(nb.edgeKey);
            tabs.push({
              edgeIndex: nb.edgeIdx,
              width: seamAllowance,
              label: `T${tabNum++}`,
              lockType: seamLockType,
            });
          }
        }
        if (tabs.length > 0) {
          face.tabs = tabs;
        }
      }
    }
  }

  // Motion Guide Overlay showing spanning-tree hinges vs seam cut edges
  const constructionLines: MotionGuideOverlay["constructionLines"] = [];
  for (const [k, adjList] of edgeMap.entries()) {
    const e = adjList[0];
    if (usedHingeEdgeKeys.has(k)) {
      constructionLines.push({ a: e.a, b: e.b, color: "#1d4ed8", group: "profile" });
      constructionLines.push({ a: e.a, b: e.b, color: "#d97706", group: "construction", dashed: true });
    } else if (adjList.length === 2) {
      // Seam cut edge
      constructionLines.push({ a: e.a, b: e.b, color: "#dc2626", group: "true_length" });
      constructionLines.push({ a: e.a, b: e.b, color: "#7c3aed", group: "unroll", dashed: true });
    } else {
      constructionLines.push({ a: e.a, b: e.b, color: "#1d4ed8", group: "profile" });
    }
  }

  const motionGuide: MotionGuideOverlay = {
    method: "Spanning-Tree Mesh Unfolding",
    constructionLines,
    steps: [
      {
        title: "1. Build Face Adjacency Graph",
        formula: `${numTris} triangles · ${edgeMap.size} unique edges`,
        explanation:
          "Weld shared vertices across the uploaded 3D mesh to identify every neighboring face pair and boundary perimeter.",
        highlightMode: "profile",
      },
      {
        title: "2. Grow Overlap-Free Hinge Spanning Tree",
        formula: `${usedHingeEdgeKeys.size} fold hinges across ${pieces.length} net islands`,
        explanation:
          "Traverse adjacent faces using 2D triangle-intersection tests so connected faces unfold cleanly without overlapping on paper.",
        highlightMode: "construction",
      },
      {
        title: "3. Cut Closed Loops & Add Glue Tabs",
        formula: `Cut seams highlighted in red + ${seamAllowance} ${unitLabel} tabs`,
        explanation:
          "Shared edges not in the spanning tree become cut seams. Numbered chamfered tabs are automatically attached to one side of every seam.",
        highlightMode: "true_length",
      },
      {
        title: "4. Unfold Every Island Coplanar",
        formula: `Height ${H.toFixed(1)} ${unitLabel} · Ready for SVG/DXF nesting`,
        explanation:
          "Hinge every triangle around its parent edge by its exact dihedral angle until all islands rest flat for sheet nesting and cutting.",
        highlightMode: "unroll",
      },
    ],
  };

  return { pieces, motionGuide };
}
