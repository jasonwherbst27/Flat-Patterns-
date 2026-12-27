import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { BuiltFitting, MaterialPreset } from "../types/fitting";
import { evaluatePieceAtUnfold } from "./geometryMath";
import { createMaterialBundle } from "../three/materials";
import { buildFinishedProductGroup } from "../three/finishedProductBuilder";

const _tmpColor = new THREE.Color();

/**
 * Computes crease-aware smooth vertex normals on non-indexed triangle soup
 * so sculpted crochet amigurumi shells look soft and plush while keeping sharp seams crisp.
 */
export function computeSmoothNormals(positions: number[], cosThreshold = 0.42): Float32Array {
  const triCount = Math.floor(positions.length / 9);
  const faceNormals = new Float32Array(triCount * 3);
  const faceAreas = new Float32Array(triCount);
  const buckets = new Map<string, number[]>();

  for (let t = 0; t < triCount; t++) {
    const i = t * 9;
    const ax = positions[i];
    const ay = positions[i + 1];
    const az = positions[i + 2];
    const bx = positions[i + 3];
    const by = positions[i + 4];
    const bz = positions[i + 5];
    const cx = positions[i + 6];
    const cy = positions[i + 7];
    const cz = positions[i + 8];
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const acx = cx - ax;
    const acy = cy - ay;
    const acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-8) {
      faceNormals[t * 3] = nx / len;
      faceNormals[t * 3 + 1] = ny / len;
      faceNormals[t * 3 + 2] = nz / len;
      faceAreas[t] = len;
    } else {
      faceNormals[t * 3 + 1] = 1;
      faceAreas[t] = 0;
    }

    for (let v = 0; v < 3; v++) {
      const vi = i + v * 3;
      const key = `${Math.round(positions[vi] * 500)},${Math.round(positions[vi + 1] * 500)},${Math.round(positions[vi + 2] * 500)}`;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(t);
    }
  }

  const out = new Float32Array(positions.length);
  for (let t = 0; t < triCount; t++) {
    const fnx = faceNormals[t * 3];
    const fny = faceNormals[t * 3 + 1];
    const fnz = faceNormals[t * 3 + 2];
    const i = t * 9;
    for (let v = 0; v < 3; v++) {
      const vi = i + v * 3;
      const key = `${Math.round(positions[vi] * 500)},${Math.round(positions[vi + 1] * 500)},${Math.round(positions[vi + 2] * 500)}`;
      const adj = buckets.get(key);
      let sx = fnx * faceAreas[t];
      let sy = fny * faceAreas[t];
      let sz = fnz * faceAreas[t];
      if (adj && adj.length > 1) {
        for (let k = 0; k < adj.length; k++) {
          const ot = adj[k];
          if (ot === t) continue;
          const onx = faceNormals[ot * 3];
          const ony = faceNormals[ot * 3 + 1];
          const onz = faceNormals[ot * 3 + 2];
          if (fnx * onx + fny * ony + fnz * onz >= cosThreshold) {
            const w = faceAreas[ot];
            sx += onx * w;
            sy += ony * w;
            sz += onz * w;
          }
        }
      }
      const slen = Math.hypot(sx, sy, sz);
      if (slen > 1e-8) {
        out[vi] = sx / slen;
        out[vi + 1] = sy / slen;
        out[vi + 2] = sz / slen;
      } else {
        out[vi] = fnx;
        out[vi + 1] = fny;
        out[vi + 2] = fnz;
      }
    }
  }
  return out;
}

/**
 * Exports the current parametric fitting or character as a binary glTF 2.0 (.glb)
 * with smooth vertex normals, vertex colors, and embedded procedural material texture.
 * When assembled, exports the realistic finished 3D showcase model for clothing & Futurama figures.
 */
export async function exportFittingToGLB(
  fitting: BuiltFitting,
  materialPreset: MaterialPreset,
  unfoldT = 0,
  explodeT = 0
): Promise<ArrayBuffer> {
  // When fully assembled, export the realistic finished 3D showcase model if available
  if (unfoldT < 0.02 && explodeT < 0.02) {
    const finished = buildFinishedProductGroup(fitting, materialPreset, 1, true);
    if (finished) {
      try {
        // Finished builder coordinates are in inches; convert cleanly to glTF meters
        finished.group.scale.multiplyScalar(0.0254);
        finished.group.updateMatrixWorld(true);
        const exporter = new GLTFExporter();
        return await new Promise<ArrayBuffer>((resolve, reject) => {
          exporter.parse(
            finished.group,
            (result) => {
              if (result instanceof ArrayBuffer) {
                resolve(result);
              } else {
                const encoded = new TextEncoder().encode(JSON.stringify(result));
                resolve(encoded.buffer);
              }
            },
            (err) => reject(err),
            { binary: true }
          );
        });
      } finally {
        finished.dispose();
      }
    }
  }

  // glTF standard unit is meters; convert inches/mm cleanly to meters for proper scale in viewers
  const meterScale = fitting.params.unit === "mm" ? 0.001 : 0.0254;
  const worldUvScale = fitting.params.unit === "mm" ? 1 / 25.4 : 1.0;
  const isCrochet = fitting.params.fittingType === "crochet_character";
  const isPlushCrochet = isCrochet && unfoldT < 0.25;
  const uvScale = isCrochet ? 0.16 : 0.08;

  const bundle = createMaterialBundle(materialPreset, 1, false);
  const bodyStdMat = new THREE.MeshStandardMaterial({
    name: `FoldCraft_${materialPreset}`,
    map: bundle.bodyMaterial.map,
    color: bundle.bodyMaterial.color.clone(),
    vertexColors: true,
    metalness: bundle.bodyMaterial.metalness,
    roughness: bundle.bodyMaterial.roughness,
    side: THREE.DoubleSide,
  });

  const tabStdMat = new THREE.MeshStandardMaterial({
    name: `FoldCraft_Tabs`,
    color: bundle.tabMaterial.color.clone(),
    metalness: bundle.tabMaterial.metalness,
    roughness: bundle.tabMaterial.roughness,
    side: THREE.DoubleSide,
  });

  const exportGroup = new THREE.Group();
  exportGroup.name = fitting.title.replace(/[^a-zA-Z0-9_-]+/g, "_");
  const geometries: THREE.BufferGeometry[] = [];

  try {
    for (const piece of fitting.pieces) {
      const evalFaces = evaluatePieceAtUnfold(piece, unfoldT, explodeT);
      const bodyPositions: number[] = [];
      const bodyUVs: number[] = [];
      const bodyColors: number[] = [];
      const tabPositions: number[] = [];

      for (const ef of evalFaces) {
        const vs = ef.verts;
        if (vs.length >= 3) {
          let cr = 1;
          let cg = 1;
          let cb = 1;
          if (ef.fillColor) {
            _tmpColor.set(ef.fillColor);
            cr = _tmpColor.r;
            cg = _tmpColor.g;
            cb = _tmpColor.b;
          }
          for (let i = 1; i < vs.length - 1; i++) {
            const a = vs[0];
            const b = vs[i];
            const c = vs[i + 1];
            bodyPositions.push(
              a.x * meterScale,
              a.y * meterScale,
              a.z * meterScale,
              b.x * meterScale,
              b.y * meterScale,
              b.z * meterScale,
              c.x * meterScale,
              c.y * meterScale,
              c.z * meterScale
            );
            bodyUVs.push(
              (a.x + a.z) * uvScale * worldUvScale,
              a.y * uvScale * worldUvScale,
              (b.x + b.z) * uvScale * worldUvScale,
              b.y * uvScale * worldUvScale,
              (c.x + c.z) * uvScale * worldUvScale,
              c.y * uvScale * worldUvScale
            );
            bodyColors.push(cr, cg, cb, cr, cg, cb, cr, cg, cb);
          }
        }

        for (const tab of ef.tabs) {
          const [t0, t1, t2, t3] = tab.quad;
          tabPositions.push(
            t0.x * meterScale,
            t0.y * meterScale,
            t0.z * meterScale,
            t1.x * meterScale,
            t1.y * meterScale,
            t1.z * meterScale,
            t2.x * meterScale,
            t2.y * meterScale,
            t2.z * meterScale,
            t0.x * meterScale,
            t0.y * meterScale,
            t0.z * meterScale,
            t2.x * meterScale,
            t2.y * meterScale,
            t2.z * meterScale,
            t3.x * meterScale,
            t3.y * meterScale,
            t3.z * meterScale
          );
        }
      }

      const pieceName = piece.name.replace(/[^a-zA-Z0-9_-]+/g, "_");
      if (bodyPositions.length > 0) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(bodyPositions, 3));
        geo.setAttribute("uv", new THREE.Float32BufferAttribute(bodyUVs, 2));
        geo.setAttribute("color", new THREE.Float32BufferAttribute(bodyColors, 3));
        if (isPlushCrochet) {
          const smooth = computeSmoothNormals(bodyPositions, 0.35);
          geo.setAttribute("normal", new THREE.BufferAttribute(smooth, 3));
        } else {
          geo.computeVertexNormals();
        }
        geometries.push(geo);
        const mesh = new THREE.Mesh(geo, bodyStdMat);
        mesh.name = pieceName;
        exportGroup.add(mesh);
      }

      if (tabPositions.length > 0) {
        const tabGeo = new THREE.BufferGeometry();
        tabGeo.setAttribute("position", new THREE.Float32BufferAttribute(tabPositions, 3));
        tabGeo.computeVertexNormals();
        geometries.push(tabGeo);
        const tabMesh = new THREE.Mesh(tabGeo, tabStdMat);
        tabMesh.name = `${pieceName}_Tabs`;
        exportGroup.add(tabMesh);
      }
    }

    const exporter = new GLTFExporter();
    const glb = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        exportGroup,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            const encoded = new TextEncoder().encode(JSON.stringify(result));
            resolve(encoded.buffer);
          }
        },
        (err) => reject(err),
        { binary: true }
      );
    });
    return glb;
  } finally {
    for (const g of geometries) g.dispose();
    bodyStdMat.dispose();
    tabStdMat.dispose();
    bundle.dispose();
  }
}

/**
 * Generates an exact IEEE-754 little-endian Binary STL (Z-up in millimeters)
 * ready for 3D printing slicers and GitHub interactive STL file previews.
 */
export function exportFittingToBinarySTL(
  fitting: BuiltFitting,
  unfoldT = 0,
  explodeT = 0
): ArrayBuffer {
  // Standard STL slicers expect millimeters with +Z pointing up
  const mmScale = fitting.params.unit === "mm" ? 1.0 : 25.4;
  const tris: number[] = [];

  for (const piece of fitting.pieces) {
    const evalFaces = evaluatePieceAtUnfold(piece, unfoldT, explodeT);
    for (const ef of evalFaces) {
      const vs = ef.verts;
      if (vs.length >= 3) {
        for (let i = 1; i < vs.length - 1; i++) {
          const a = vs[0];
          const b = vs[i];
          const c = vs[i + 1];
          // Convert Y-up (x, y, z) -> Z-up (x, -z, y)
          tris.push(
            a.x * mmScale,
            -a.z * mmScale,
            a.y * mmScale,
            b.x * mmScale,
            -b.z * mmScale,
            b.y * mmScale,
            c.x * mmScale,
            -c.z * mmScale,
            c.y * mmScale
          );
        }
      }
    }
  }

  const triCount = Math.floor(tris.length / 9);
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);

  // 80-byte ASCII header
  const header = `FoldCraft STL (${fitting.title.slice(0, 50)}) mm Z-up`;
  for (let i = 0; i < Math.min(80, header.length); i++) {
    view.setUint8(i, header.charCodeAt(i));
  }
  view.setUint32(80, triCount, true);

  let offset = 84;
  for (let t = 0; t < triCount; t++) {
    const i = t * 9;
    const ax = tris[i];
    const ay = tris[i + 1];
    const az = tris[i + 2];
    const bx = tris[i + 3];
    const by = tris[i + 4];
    const bz = tris[i + 5];
    const cx = tris[i + 6];
    const cy = tris[i + 7];
    const cz = tris[i + 8];

    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const acx = cx - ax;
    const acy = cy - ay;
    const acz = cz - az;
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    view.setFloat32(offset, nx, true);
    view.setFloat32(offset + 4, ny, true);
    view.setFloat32(offset + 8, nz, true);
    view.setFloat32(offset + 12, ax, true);
    view.setFloat32(offset + 16, ay, true);
    view.setFloat32(offset + 20, az, true);
    view.setFloat32(offset + 24, bx, true);
    view.setFloat32(offset + 28, by, true);
    view.setFloat32(offset + 32, bz, true);
    view.setFloat32(offset + 36, cx, true);
    view.setFloat32(offset + 40, cy, true);
    view.setFloat32(offset + 44, cz, true);
    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }

  return buffer;
}

/**
 * Generates a clean Wavefront .OBJ mesh string with named object groups per piece.
 */
export function exportFittingToOBJ(
  fitting: BuiltFitting,
  unfoldT = 0,
  explodeT = 0
): string {
  const lines: string[] = [
    `# FoldCraft 3D Export — ${fitting.title}`,
    `# Units: ${fitting.params.unit} | Method: ${fitting.method}`,
    "",
  ];

  let vOffset = 1;
  let vnOffset = 1;

  for (const piece of fitting.pieces) {
    const safeName = piece.name.replace(/[^a-zA-Z0-9_-]+/g, "_");
    lines.push(`o ${safeName}`);
    const evalFaces = evaluatePieceAtUnfold(piece, unfoldT, explodeT);

    for (const ef of evalFaces) {
      const vs = ef.verts;
      if (vs.length < 3) continue;

      const a = vs[0];
      const b = vs[1];
      const c = vs[2];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abz = b.z - a.z;
      const acx = c.x - a.x;
      const acy = c.y - a.y;
      const acz = c.z - a.z;
      let nx = aby * acz - abz * acy;
      let ny = abz * acx - abx * acz;
      let nz = abx * acy - aby * acx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      for (const v of vs) {
        lines.push(`v ${v.x.toFixed(4)} ${v.y.toFixed(4)} ${v.z.toFixed(4)}`);
      }
      lines.push(`vn ${nx.toFixed(4)} ${ny.toFixed(4)} ${nz.toFixed(4)}`);

      for (let i = 1; i < vs.length - 1; i++) {
        const i0 = vOffset;
        const i1 = vOffset + i;
        const i2 = vOffset + i + 1;
        lines.push(`f ${i0}//${vnOffset} ${i1}//${vnOffset} ${i2}//${vnOffset}`);
      }
      vOffset += vs.length;
      vnOffset += 1;
    }
    lines.push("");
  }

  return lines.join("\n");
}
