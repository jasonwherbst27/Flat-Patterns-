import * as THREE from "three";
import { BuiltFitting, DiceShapeId, MaterialPreset } from "../types/fitting";
import { buildDicePolyhedron, DiceFaceDef, PIP_LAYOUTS } from "../engine/diceGenerators";
import { DICE_COLOR_THEMES } from "../engine/presets";
import { createProceduralBumpTexture } from "./materials";
import type { FinishedProductResult } from "./finishedProductBuilder";

class LocalBag {
  geometries: THREE.BufferGeometry[] = [];
  materials: THREE.Material[] = [];
  textures: THREE.Texture[] = [];

  geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  mat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  tex<T extends THREE.Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }

  dispose() {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}

/**
 * Generates a crisp 512×512 procedural face texture for either:
 *  - a stitched plush felt appliqué pillow panel (`isPillow = true`), OR
 *  - a crisp inked papercraft / tabletop RPG die face (`isPillow = false`).
 */
function createDiceFaceTexture(
  bag: LocalBag,
  face: DiceFaceDef,
  shape: DiceShapeId,
  bodyHex: string,
  inkHex: string,
  pipingHex: string,
  showMarkings: boolean,
  mode: "pillow" | "crochet" | "paper",
  maxAnisotropy: number,
  maxRadius: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // 1. Base body fill
  ctx.fillStyle = bodyHex;
  ctx.fillRect(0, 0, size, size);

  if (mode === "crochet") {
    // Authentic amigurumi V-stitch crochet rows baked cleanly into texture
    ctx.save();
    const rowH = 14;
    const colW = 14;
    for (let y = 4; y < size; y += rowH) {
      for (let x = 4; x < size; x += colW) {
        const offset = (Math.floor(y / rowH) % 2) * 3;
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x + offset, y);
        ctx.lineTo(x + offset + 5, y + 9);
        ctx.lineTo(x + offset + 10, y);
        ctx.stroke();

        ctx.strokeStyle = "rgba(0,0,0,0.18)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + offset + 1, y + 10);
        ctx.lineTo(x + offset + 9, y + 10);
        ctx.stroke();
      }
    }
    ctx.restore();

    const grad = ctx.createRadialGradient(
      size * 0.46,
      size * 0.44,
      size * 0.04,
      size * 0.5,
      size * 0.5,
      size * 0.54
    );
    grad.addColorStop(0, "rgba(255,255,255,0.15)");
    grad.addColorStop(0.6, "rgba(255,255,255,0.0)");
    grad.addColorStop(1, "rgba(0,0,0,0.26)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else if (mode === "pillow") {
    // Tactile subtle woven cotton / velvet crosshatch grain
    ctx.save();
    ctx.globalAlpha = 0.065;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    for (let i = 0; i < size; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }
    ctx.strokeStyle = "#000000";
    for (let j = 0; j < size; j += 6) {
      ctx.beginPath();
      ctx.moveTo(0, j);
      ctx.lineTo(size, j);
      ctx.stroke();
    }
    ctx.restore();

    // Soft pillow-puff center highlight + stitched-seam edge ambient occlusion
    const grad = ctx.createRadialGradient(
      size * 0.46,
      size * 0.44,
      size * 0.04,
      size * 0.5,
      size * 0.5,
      size * 0.54
    );
    grad.addColorStop(0, "rgba(255,255,255,0.14)");
    grad.addColorStop(0.62, "rgba(255,255,255,0.0)");
    grad.addColorStop(1, "rgba(0,0,0,0.22)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else {
    // Crisp matte cardstock / satin RPG die surface micro-speckle + soft edge framing
    ctx.save();
    ctx.globalAlpha = 0.04;
    for (let i = 0; i < 450; i++) {
      const rx = ((i * 733) % 509) + 1;
      const ry = ((i * 419 + 97) % 509) + 1;
      ctx.fillStyle = i % 2 === 0 ? "#ffffff" : "#000000";
      ctx.fillRect(rx, ry, 2, 2);
    }
    ctx.restore();

    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.1,
      size * 0.5,
      size * 0.5,
      size * 0.55
    );
    grad.addColorStop(0, "rgba(255,255,255,0.08)");
    grad.addColorStop(1, "rgba(0,0,0,0.12)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  if (showMarkings) {
    const pxPerUnit = size / (2.25 * Math.max(1e-4, maxRadius));
    const inrPx = face.inradius * pxPerUnit;

    if (shape === "d6_pips" && face.pips) {
      const coords = PIP_LAYOUTS[face.pips] ?? [];
      const spreadPx = inrPx * 0.92;
      const pipR = Math.max(14, inrPx * 0.17);
      for (const [px, py] of coords) {
        const cx = size * 0.5 + px * spreadPx;
        const cy = size * 0.5 - py * spreadPx;

        if (mode === "crochet") {
          // Crocheted magic-ring spiral pip dot
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,0.38)";
          ctx.shadowBlur = 8;
          ctx.shadowOffsetX = 2;
          ctx.shadowOffsetY = 3;
          ctx.fillStyle = inkHex;
          ctx.beginPath();
          ctx.arc(cx, cy, pipR * 1.04, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Radial yarn stitches inside magic-ring circle
          ctx.save();
          ctx.strokeStyle = "rgba(0,0,0,0.22)";
          ctx.lineWidth = 2;
          for (let s = 0; s < 6; s++) {
            const a = (s / 6) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(a) * pipR * 0.2, cy + Math.sin(a) * pipR * 0.2);
            ctx.lineTo(cx + Math.cos(a) * pipR * 0.95, cy + Math.sin(a) * pipR * 0.95);
            ctx.stroke();
          }
          ctx.restore();
        } else if (mode === "pillow") {
          // Plush stitched felt pip appliqué patch
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,0.32)";
          ctx.shadowBlur = 7;
          ctx.shadowOffsetX = 2;
          ctx.shadowOffsetY = 3;
          ctx.fillStyle = inkHex;
          ctx.beginPath();
          ctx.arc(cx, cy, pipR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          ctx.save();
          ctx.strokeStyle = pipingHex;
          ctx.globalAlpha = 0.72;
          ctx.lineWidth = Math.max(2, pipR * 0.08);
          ctx.setLineDash([Math.max(4, pipR * 0.22), Math.max(3, pipR * 0.16)]);
          ctx.beginPath();
          ctx.arc(cx, cy, pipR * 0.82, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else {
          // Recessed glossy concave dimple pip on classic die
          const pGrad = ctx.createRadialGradient(
            cx - pipR * 0.28,
            cy - pipR * 0.28,
            pipR * 0.08,
            cx,
            cy,
            pipR
          );
          pGrad.addColorStop(0, inkHex);
          pGrad.addColorStop(0.82, inkHex);
          pGrad.addColorStop(1, "rgba(0,0,0,0.45)");
          ctx.fillStyle = pGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, pipR, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = "rgba(255,255,255,0.28)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, pipR + 1, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        }
      }
    } else {
      const text = face.label;
      const isTwoDigit = text.length >= 2;
      const yBiasPx =
        face.verts.length === 3
          ? inrPx * 0.12
          : shape === "d10" || shape === "d100"
            ? inrPx * 0.08
            : 0;
      const fontSize = Math.round(
        Math.max(44, Math.min(220, inrPx * (isTwoDigit ? 0.96 : 1.32)))
      );

      ctx.save();
      ctx.font =
        mode === "crochet"
          ? `800 ${fontSize}px ui-rounded, "Trebuchet MS", sans-serif`
          : `800 ${fontSize}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const tx = size * 0.5;
      const ty = size * 0.5 + yBiasPx;

      if (mode === "crochet") {
        // Chunky yarn surface-stitch embroidered numeral
        ctx.shadowColor = "rgba(0,0,0,0.42)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetX = 3;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = inkHex;
        ctx.fillText(text, tx, ty);
        ctx.shadowColor = "transparent";

        ctx.strokeStyle = "rgba(255,255,255,0.26)";
        ctx.lineWidth = Math.max(2, fontSize * 0.032);
        ctx.setLineDash([7, 5]);
        ctx.strokeText(text, tx, ty);
        ctx.setLineDash([]);
      } else if (mode === "pillow") {
        ctx.shadowColor = "rgba(0,0,0,0.34)";
        ctx.shadowBlur = 9;
        ctx.shadowOffsetX = 3;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = inkHex;
        ctx.fillText(text, tx, ty);
        ctx.shadowColor = "transparent";

        ctx.strokeStyle = pipingHex;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = Math.max(2, fontSize * 0.024);
        ctx.setLineDash([6, 5]);
        ctx.strokeText(text, tx, ty);
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = "rgba(0,0,0,0.32)";
        ctx.fillText(text, tx + 2, ty + 2);
        ctx.fillStyle = inkHex;
        ctx.fillText(text, tx, ty);
      }

      if (text === "6" || text === "9") {
        const barW = fontSize * 0.46;
        const barH = Math.max(5, fontSize * 0.075);
        const barY = ty + fontSize * 0.47;
        ctx.globalAlpha = 1;
        ctx.fillStyle = inkHex;
        ctx.fillRect(tx - barW * 0.5, barY, barW, barH);
      }
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return bag.tex(tex);
}

/**
 * Builds a subdivided, smoothly puffed polygon mesh for one face of a stuffed plush pillow or crochet die.
 */
function buildPuffedFaceGeometry(
  bag: LocalBag,
  face: DiceFaceDef,
  puffHeight: number,
  maxRadius: number,
  rings = 6,
  edgeSegs = 4
): THREE.BufferGeometry {
  const nVerts = face.verts.length;
  const ringPtsPerLap = nVerts * edgeSegs;

  const centerV = new THREE.Vector3(face.center.x, face.center.y, face.center.z);
  const normalV = new THREE.Vector3(face.normal.x, face.normal.y, face.normal.z).normalize();
  const uV = new THREE.Vector3(face.tangentU.x, face.tangentU.y, face.tangentU.z).normalize();
  const vV = new THREE.Vector3(face.tangentV.x, face.tangentV.y, face.tangentV.z).normalize();

  const perimeter: THREE.Vector3[] = [];
  for (let ei = 0; ei < nVerts; ei++) {
    const a = face.verts[ei];
    const b = face.verts[(ei + 1) % nVerts];
    for (let s = 0; s < edgeSegs; s++) {
      const t = s / edgeSegs;
      perimeter.push(
        new THREE.Vector3(
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t,
          a.z + (b.z - a.z) * t
        )
      );
    }
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const uvScale = 1 / (2.25 * Math.max(1e-4, maxRadius));
  const pushVertex = (p: THREE.Vector3, basePos: THREE.Vector3) => {
    positions.push(p.x, p.y, p.z);
    const rel = new THREE.Vector3().subVectors(basePos, centerV);
    const lx = rel.dot(uV);
    const ly = rel.dot(vV);
    uvs.push(0.5 + lx * uvScale, 0.5 + ly * uvScale);
  };

  const centerPuffed = centerV.clone().addScaledVector(normalV, puffHeight);
  pushVertex(centerPuffed, centerV);

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings;
    const dome = Math.pow(Math.max(0, Math.cos(frac * Math.PI * 0.5)), 1.05);
    for (let k = 0; k < ringPtsPerLap; k++) {
      const perimPt = perimeter[k];
      const basePos = new THREE.Vector3().lerpVectors(centerV, perimPt, frac);
      const edgeMod = Math.sin((k / edgeSegs) * Math.PI);
      const localPuff = puffHeight * dome * (0.94 + 0.06 * Math.abs(edgeMod));
      const finalPos = basePos.clone().addScaledVector(normalV, localPuff);
      pushVertex(finalPos, basePos);
    }
  }

  for (let k = 0; k < ringPtsPerLap; k++) {
    const nextK = (k + 1) % ringPtsPerLap;
    indices.push(0, 1 + k, 1 + nextK);
  }

  for (let r = 1; r < rings; r++) {
    const ringStart = 1 + (r - 1) * ringPtsPerLap;
    const nextRingStart = 1 + r * ringPtsPerLap;
    for (let k = 0; k < ringPtsPerLap; k++) {
      const nextK = (k + 1) % ringPtsPerLap;
      const a = ringStart + k;
      const b = ringStart + nextK;
      const c = nextRingStart + nextK;
      const d = nextRingStart + k;
      indices.push(a, d, c);
      indices.push(a, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return bag.geo(geo);
}

/**
 * Builds a crisp flat polygon mesh with exact face-aligned UVs for papercraft / RPG dice.
 */
function buildFlatFaceGeometry(
  bag: LocalBag,
  face: DiceFaceDef,
  maxRadius: number
): THREE.BufferGeometry {
  const centerV = new THREE.Vector3(face.center.x, face.center.y, face.center.z);
  const uV = new THREE.Vector3(face.tangentU.x, face.tangentU.y, face.tangentU.z).normalize();
  const vV = new THREE.Vector3(face.tangentV.x, face.tangentV.y, face.tangentV.z).normalize();
  const uvScale = 1 / (2.25 * Math.max(1e-4, maxRadius));

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const p of face.verts) {
    positions.push(p.x, p.y, p.z);
    const rel = new THREE.Vector3(p.x - centerV.x, p.y - centerV.y, p.z - centerV.z);
    uvs.push(0.5 + rel.dot(uV) * uvScale, 0.5 + rel.dot(vV) * uvScale);
  }

  for (let i = 1; i < face.verts.length - 1; i++) {
    indices.push(0, i, i + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return bag.geo(geo);
}

/**
 * Builds the realistic 3D Finished Product Showcase model for all 3 Dice craft modes:
 *  - `sewing_dice_pillow`: Plump stuffed plush polyhedral pillow with corded piping seams & felt appliqué.
 *  - `crochet_dice`: Chunky crocheted yarn-stuffed amigurumi die with V-stitch texture & braided yarn ridges.
 *  - `papercraft_dice`: Crisp beveled polyhedral tabletop RPG / standard pip die with inked numerals/pips.
 */
export function buildFinishedDiceModel(
  fitting: BuiltFitting,
  materialPreset: MaterialPreset,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): FinishedProductResult {
  const bag = new LocalBag();
  const root = new THREE.Group();
  const mode: "pillow" | "crochet" | "paper" =
    fitting.params.fittingType === "sewing_dice_pillow"
      ? "pillow"
      : fitting.params.fittingType === "crochet_dice"
        ? "crochet"
        : "paper";
  const isStuffed = mode === "pillow" || mode === "crochet";
  const shape = fitting.params.diceShape ?? "d20";
  const theme =
    DICE_COLOR_THEMES.find((t) => t.id === fitting.params.diceColorTheme) ??
    DICE_COLOR_THEMES[isStuffed ? 0 : 1];
  const showMarkings = fitting.params.diceShowMarkings ?? true;
  const contrastPiping = fitting.params.dicePipingContrast ?? true;

  const minH =
    fitting.params.unit === "mm"
      ? mode === "pillow"
        ? 120
        : mode === "crochet"
          ? 65
          : 25
      : mode === "pillow"
        ? 5
        : mode === "crochet"
          ? 2.5
          : 1.25;
  const targetH = Math.max(minH, fitting.params.height);
  const poly = buildDicePolyhedron(shape, targetH);

  const maxFaceRadius = Math.max(
    ...poly.faces.map((f) =>
      Math.max(
        ...f.verts.map((p) =>
          Math.hypot(p.x - f.center.x, p.y - f.center.y, p.z - f.center.z)
        )
      )
    ),
    0.1
  );

  const bumpTex = bag.tex(
    createProceduralBumpTexture(
      mode === "crochet"
        ? "yarn"
        : mode === "pillow"
          ? materialPreset === "linen" || materialPreset === "leather" || materialPreset === "yarn"
            ? materialPreset
            : "cotton"
          : materialPreset === "kraft"
            ? "kraft"
            : "cardstock",
      maxAnisotropy
    )
  );
  bumpTex.repeat.set(mode === "crochet" ? 3.5 : mode === "pillow" ? 3 : 2, mode === "crochet" ? 3.5 : mode === "pillow" ? 3 : 2);

  const castShadow = !isSoftwareGl;
  const puffHeight =
    mode === "crochet"
      ? poly.meanEdgeLength * (shape === "d20" ? 0.145 : 0.16)
      : mode === "pillow"
        ? poly.meanEdgeLength * (shape === "d20" ? 0.13 : 0.145)
        : 0;

  for (const face of poly.faces) {
    const faceTex = createDiceFaceTexture(
      bag,
      face,
      shape,
      theme.bodyHex,
      theme.inkHex,
      contrastPiping ? theme.pipingHex : theme.inkHex,
      showMarkings,
      mode,
      maxAnisotropy,
      maxFaceRadius
    );

    const mat = bag.mat(
      mode === "crochet"
        ? new THREE.MeshPhysicalMaterial({
            map: faceTex,
            bumpMap: bumpTex,
            bumpScale: 0.072,
            roughness: 0.94,
            metalness: 0.0,
            sheen: 0.88,
            sheenRoughness: 0.78,
            sheenColor: new THREE.Color(0xfffaf0),
            side: THREE.DoubleSide,
          })
        : mode === "pillow"
          ? new THREE.MeshPhysicalMaterial({
              map: faceTex,
              bumpMap: bumpTex,
              bumpScale: 0.042,
              roughness: 0.89,
              metalness: 0.0,
              sheen: 0.82,
              sheenRoughness: 0.72,
              sheenColor: new THREE.Color(0xfff9ef),
              side: THREE.DoubleSide,
            })
          : new THREE.MeshPhysicalMaterial({
              map: faceTex,
              bumpMap: bumpTex,
              bumpScale: 0.012,
              roughness: 0.48,
              metalness: 0.04,
              clearcoat: 0.28,
              clearcoatRoughness: 0.36,
              side: THREE.DoubleSide,
            })
    );

    const geo = isStuffed
      ? buildPuffedFaceGeometry(
          bag,
          face,
          puffHeight,
          maxFaceRadius,
          isSoftwareGl ? 4 : 6,
          isSoftwareGl ? 3 : 4
        )
      : buildFlatFaceGeometry(bag, face, maxFaceRadius);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
    root.add(mesh);
  }

  // Edge corded piping (pillow), braided yarn sc-join ridge (crochet), or chamfered bevel (papercraft)
  const edgeRadius =
    mode === "crochet"
      ? Math.max(0.035, poly.meanEdgeLength * 0.031)
      : mode === "pillow"
        ? Math.max(0.04, poly.meanEdgeLength * 0.024)
        : Math.max(0.012, poly.meanEdgeLength * 0.015);
  const edgeMat = bag.mat(
    isStuffed
      ? new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(contrastPiping ? theme.pipingHex : theme.appliqueBgHex),
          bumpMap: bumpTex,
          bumpScale: mode === "crochet" ? 0.075 : 0.038,
          roughness: mode === "crochet" ? 0.94 : 0.86,
          sheen: 0.76,
          sheenRoughness: 0.72,
          sheenColor: new THREE.Color(0xfffaf0),
        })
      : new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(theme.bodyHex).lerp(new THREE.Color(theme.inkHex), 0.16),
          roughness: 0.38,
          metalness: 0.08,
          clearcoat: 0.35,
          clearcoatRoughness: 0.3,
        })
  );

  const radialSegs = isSoftwareGl ? 6 : 10;
  for (const [a, b] of poly.uniqueEdges) {
    const curve = new THREE.LineCurve3(
      new THREE.Vector3(a.x, a.y, a.z),
      new THREE.Vector3(b.x, b.y, b.z)
    );
    const tubeGeo = bag.geo(new THREE.TubeGeometry(curve, 2, edgeRadius, radialSegs, false));
    const tubeMesh = new THREE.Mesh(tubeGeo, edgeMat);
    tubeMesh.castShadow = castShadow;
    tubeMesh.receiveShadow = castShadow;
    root.add(tubeMesh);
  }

  const capGeo = bag.geo(new THREE.SphereGeometry(edgeRadius * 1.03, radialSegs, radialSegs));
  for (const v of poly.vertices) {
    const cap = new THREE.Mesh(capGeo, edgeMat);
    cap.position.set(v.x, v.y, v.z);
    cap.castShadow = castShadow;
    root.add(cap);
  }

  const preBox = new THREE.Box3().setFromObject(root);
  if (Number.isFinite(preBox.min.y)) {
    root.position.y -= preBox.min.y;
  }

  const finalBox = new THREE.Box3().setFromObject(root);
  const center = finalBox.getCenter(new THREE.Vector3());
  const sphere = finalBox.getBoundingSphere(new THREE.Sphere());

  return {
    group: root,
    boundingRadius: Math.max(1.2, sphere.radius),
    center,
    dispose: () => bag.dispose(),
  };
}
