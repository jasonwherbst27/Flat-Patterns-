import * as THREE from "three";
import { MaterialPreset } from "../types/fitting";

export interface MaterialBundle {
  bodyMaterial: THREE.MeshPhysicalMaterial;
  tabMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export interface TexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeSeededRand(seedInit: number): () => number {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function createProceduralTexture(
  preset: MaterialPreset,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  if (preset === "galvanized") {
    ctx.fillStyle = "#c8d0d8";
    ctx.fillRect(0, 0, size, size);
    const rand = makeSeededRand(42);
    for (let i = 0; i < 320; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rad = 12 + rand() * 34;
      const shade = Math.floor(182 + rand() * 38);
      ctx.fillStyle = `rgba(${shade}, ${shade + 5}, ${shade + 11}, 0.28)`;
      ctx.beginPath();
      const sides = 5 + Math.floor(rand() * 3);
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2 + rand() * 0.4;
        const x = cx + Math.cos(a) * rad;
        const y = cy + Math.sin(a) * rad;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    for (let y = 0; y < size; y += 3) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  } else if (preset === "copper") {
    ctx.fillStyle = "#c97a52";
    ctx.fillRect(0, 0, size, size);
    const rand = makeSeededRand(99);
    for (let i = 0; i < 900; i++) {
      const y = rand() * size;
      const alpha = 0.04 + rand() * 0.08;
      ctx.strokeStyle =
        rand() > 0.5 ? `rgba(255, 224, 198, ${alpha})` : `rgba(115, 52, 24, ${alpha})`;
      ctx.lineWidth = 1 + rand() * 1.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + (rand() - 0.5) * 4);
      ctx.stroke();
    }
  } else if (preset === "stainless") {
    ctx.fillStyle = "#d8dde3";
    ctx.fillRect(0, 0, size, size);
    const rand = makeSeededRand(17);
    for (let i = 0; i < 1200; i++) {
      const y = rand() * size;
      ctx.strokeStyle = rand() > 0.5 ? "rgba(255,255,255,0.14)" : "rgba(100,116,139,0.11)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  } else if (preset === "kraft") {
    ctx.fillStyle = "#cfb089";
    ctx.fillRect(0, 0, size, size);
    const rand = makeSeededRand(73);
    for (let i = 0; i < 2400; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 3 + rand() * 12;
      const ang = rand() * Math.PI * 2;
      ctx.strokeStyle =
        rand() > 0.45 ? "rgba(138, 99, 55, 0.14)" : "rgba(245, 232, 212, 0.16)";
      ctx.lineWidth = 0.8 + rand() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
  } else if (preset === "cotton") {
    // Soft woven organic cotton (neutral white base so fabric colors multiply cleanly)
    ctx.fillStyle = "#f9f8f5";
    ctx.fillRect(0, 0, size, size);
    const step = 4;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const parity = ((x / step) + (y / step)) % 2;
        ctx.fillStyle = parity === 0 ? "rgba(255,255,255,0.28)" : "rgba(100,116,139,0.065)";
        ctx.fillRect(x, y, step - 1, step - 1);
      }
    }
    const rand = makeSeededRand(211);
    for (let i = 0; i < 1600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.24)" : "rgba(71,85,105,0.05)";
      ctx.fillRect(x, y, 2, 1.5);
    }
  } else if (preset === "linen") {
    // Organic slubbed natural linen canvas weave
    ctx.fillStyle = "#f2ede4";
    ctx.fillRect(0, 0, size, size);
    const rand = makeSeededRand(313);
    for (let i = 0; i < size; i += 5) {
      ctx.strokeStyle = rand() > 0.5 ? "rgba(130, 108, 82, 0.12)" : "rgba(255, 250, 240, 0.24)";
      ctx.lineWidth = 1 + (rand() > 0.78 ? 1 : 0);
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    for (let i = 0; i < 900; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const horiz = rand() > 0.5;
      ctx.fillStyle = rand() > 0.45 ? "rgba(120, 96, 68, 0.08)" : "rgba(255, 252, 246, 0.22)";
      ctx.fillRect(x, y, horiz ? 14 : 2, horiz ? 2 : 14);
    }
  } else if (preset === "leather") {
    // Neutral-tinted pebbled supple leather/suede grain so piece colors multiply faithfully
    ctx.fillStyle = "#f2ebe2";
    ctx.fillRect(0, 0, size, size);
    const rand = makeSeededRand(419);
    for (let i = 0; i < 4200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.4 + rand() * 2.8;
      ctx.fillStyle = rand() > 0.48 ? "rgba(92, 62, 36, 0.085)" : "rgba(255, 248, 238, 0.14)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (preset === "yarn") {
    // Tactile amigurumi single-crochet interlocking V-stitch texture
    ctx.fillStyle = "#f4f2ee";
    ctx.fillRect(0, 0, size, size);
    const cellW = 16;
    const cellH = 14;
    for (let row = 0; row <= Math.ceil(size / cellH); row++) {
      const y = row * cellH;
      const xShift = (row % 2) * (cellW * 0.5);
      ctx.strokeStyle = "rgba(30, 41, 59, 0.12)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();

      for (let col = -1; col <= Math.ceil(size / cellW) + 1; col++) {
        const cx = col * cellW + xShift;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx - cellW * 0.32, y + 2.5);
        ctx.lineTo(cx, y + cellH - 2.5);
        ctx.lineTo(cx + cellW * 0.32, y + 2.5);
        ctx.stroke();

        ctx.strokeStyle = "rgba(51, 65, 85, 0.17)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(cx - cellW * 0.36, y + 3.2);
        ctx.lineTo(cx, y + cellH - 1.5);
        ctx.lineTo(cx + cellW * 0.36, y + 3.2);
        ctx.stroke();
      }
    }
    const rand = makeSeededRand(521);
    for (let i = 0; i < 1600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.22)" : "rgba(71,85,105,0.08)";
      ctx.fillRect(x, y, 2, 1.5);
    }
  } else {
    // Architectural white cardstock
    ctx.fillStyle = "#f2f0ea";
    ctx.fillRect(0, 0, size, size);
    const rand = makeSeededRand(123);
    for (let i = 0; i < 3000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? "rgba(180,175,165,0.14)" : "rgba(255,255,255,0.3)";
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  if (preset === "yarn") {
    texture.repeat.set(5, 5);
  } else if (preset === "cotton" || preset === "linen" || preset === "leather") {
    texture.repeat.set(3, 3);
  } else {
    texture.repeat.set(2, 2);
  }
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates linear-space procedural bump height maps for all material presets
 * so fabric weaves, pebbled leather, knit yarn, paper tooth, and brushed metal catch real studio light.
 */
export function createProceduralBumpTexture(
  preset: MaterialPreset,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  if (preset === "yarn") {
    ctx.fillStyle = "#525252";
    ctx.fillRect(0, 0, size, size);
    const cellW = 16;
    const cellH = 14;
    for (let row = 0; row <= Math.ceil(size / cellH); row++) {
      const y = row * cellH;
      const xShift = (row % 2) * (cellW * 0.5);
      ctx.strokeStyle = "#181818";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();

      for (let col = -1; col <= Math.ceil(size / cellW) + 1; col++) {
        const cx = col * cellW + xShift;
        ctx.strokeStyle = "#d8d8d8";
        ctx.lineWidth = 4.4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(cx - cellW * 0.31, y + 2.4);
        ctx.lineTo(cx, y + cellH - 2.4);
        ctx.lineTo(cx + cellW * 0.31, y + 2.4);
        ctx.stroke();

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - cellW * 0.3, y + 2.6);
        ctx.lineTo(cx, y + cellH - 2.8);
        ctx.lineTo(cx + cellW * 0.3, y + 2.6);
        ctx.stroke();
      }
    }
  } else if (preset === "leather") {
    // Organic pebbled full-grain suede/leather micro-cells
    ctx.fillStyle = "#6c6c6c";
    ctx.fillRect(0, 0, size, size);
    const rand = makeSeededRand(709);
    for (let i = 0; i < 5200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.5 + rand() * 3.4;
      const g = ctx.createRadialGradient(x, y, 0.2, x, y, r);
      const peak = Math.floor(185 + rand() * 65);
      g.addColorStop(0, `rgb(${peak},${peak},${peak})`);
      g.addColorStop(0.75, "rgb(110,110,110)");
      g.addColorStop(1, "rgba(45,45,45,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (preset === "cotton" || preset === "linen") {
    const step = preset === "linen" ? 6 : 4;
    ctx.fillStyle = "#707070";
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const over = ((x / step) + (y / step)) % 2 === 0;
        ctx.fillStyle = over ? "#d8d8d8" : "#9c9c9c";
        ctx.fillRect(x + 0.5, y + 0.5, step - 1.2, step - 1.2);
      }
    }
    const rand = makeSeededRand(preset === "linen" ? 811 : 613);
    const slubCount = preset === "linen" ? 1100 : 500;
    for (let i = 0; i < slubCount; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const horiz = rand() > 0.5;
      ctx.fillStyle = rand() > 0.4 ? "rgba(255,255,255,0.22)" : "rgba(35,35,35,0.18)";
      ctx.fillRect(x, y, horiz ? 12 + rand() * 14 : 2, horiz ? 2 : 12 + rand() * 14);
    }
  } else if (preset === "kraft" || preset === "cardstock") {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, size, size);
    const rand = makeSeededRand(919);
    for (let i = 0; i < 4000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = Math.floor(95 + rand() * 95);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2.5, 2.5);
    }
  } else {
    // Brushed metal hairline micro-relief
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, size, size);
    const rand = makeSeededRand(331);
    for (let i = 0; i < 1600; i++) {
      const y = rand() * size;
      const v = Math.floor(108 + rand() * 44);
      ctx.strokeStyle = `rgb(${v},${v},${v})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  }

  const bump = new THREE.CanvasTexture(canvas);
  // Linear color space (default NoColorSpace) for height/bump maps
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  if (preset === "yarn") {
    bump.repeat.set(5, 5);
  } else if (preset === "cotton" || preset === "linen" || preset === "leather") {
    bump.repeat.set(3, 3);
  } else {
    bump.repeat.set(2, 2);
  }
  bump.anisotropy = maxAnisotropy;
  bump.needsUpdate = true;
  return bump;
}

export function createMaterialBundle(
  preset: MaterialPreset,
  maxAnisotropy: number,
  ghostMode: boolean
): MaterialBundle {
  const tex = createProceduralTexture(preset, maxAnisotropy);
  const bumpTex = createProceduralBumpTexture(preset, maxAnisotropy);

  const specs: Record<
    MaterialPreset,
    {
      color: number;
      metalness: number;
      roughness: number;
      sheen?: number;
      bumpScale: number;
      tabColor: number;
      tabRoughness: number;
    }
  > = {
    galvanized: {
      color: 0xdbe2ea,
      metalness: 0.78,
      roughness: 0.34,
      bumpScale: 0.012,
      tabColor: 0x93c5fd,
      tabRoughness: 0.62,
    },
    copper: {
      color: 0xd98a63,
      metalness: 0.86,
      roughness: 0.25,
      bumpScale: 0.012,
      tabColor: 0xfdba74,
      tabRoughness: 0.58,
    },
    stainless: {
      color: 0xe5eaf0,
      metalness: 0.9,
      roughness: 0.22,
      bumpScale: 0.01,
      tabColor: 0x94a3b8,
      tabRoughness: 0.55,
    },
    kraft: {
      color: 0xd4b48c,
      metalness: 0.0,
      roughness: 0.86,
      bumpScale: 0.025,
      tabColor: 0xb0895e,
      tabRoughness: 0.95,
    },
    cardstock: {
      color: 0xf4f2ec,
      metalness: 0.0,
      roughness: 0.9,
      bumpScale: 0.018,
      tabColor: 0xcbd5e1,
      tabRoughness: 0.96,
    },
    cotton: {
      color: 0xffffff,
      metalness: 0.0,
      roughness: 0.87,
      sheen: 0.42,
      bumpScale: 0.032,
      tabColor: 0xbfdbfe,
      tabRoughness: 0.92,
    },
    linen: {
      color: 0xfaf6ee,
      metalness: 0.0,
      roughness: 0.91,
      sheen: 0.34,
      bumpScale: 0.048,
      tabColor: 0xd6c7b2,
      tabRoughness: 0.95,
    },
    leather: {
      color: 0xffffff,
      metalness: 0.02,
      roughness: 0.66,
      sheen: 0.3,
      bumpScale: 0.042,
      tabColor: 0xd4a373,
      tabRoughness: 0.85,
    },
    yarn: {
      color: 0xffffff,
      metalness: 0.0,
      roughness: 0.92,
      sheen: 0.72,
      bumpScale: 0.075,
      tabColor: 0xfde68a,
      tabRoughness: 0.96,
    },
  };

  const s = specs[preset] ?? specs.cotton;

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    map: tex,
    bumpMap: bumpTex,
    bumpScale: s.bumpScale,
    color: s.color,
    vertexColors: true,
    metalness: s.metalness,
    roughness: s.roughness,
    sheen: s.sheen ?? 0.0,
    sheenRoughness: preset === "yarn" ? 0.82 : 0.72,
    sheenColor: new THREE.Color(0xfffaf3),
    clearcoat: s.metalness > 0.5 ? 0.18 : 0.0,
    clearcoatRoughness: 0.35,
    side: THREE.DoubleSide,
    transparent: ghostMode,
    opacity: ghostMode ? 0.42 : 1.0,
    depthWrite: !ghostMode,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  const tabMaterial = new THREE.MeshStandardMaterial({
    color: s.tabColor,
    metalness: s.metalness * 0.4,
    roughness: s.tabRoughness,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: ghostMode ? 0.3 : 0.82,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  return {
    bodyMaterial,
    tabMaterial,
    dispose: () => {
      tex.dispose();
      bumpTex.dispose();
      bodyMaterial.dispose();
      tabMaterial.dispose();
    },
  };
}

/**
 * Specialty procedural 2x2 ribbed knit texture pair for beanie & bonnet cuffs.
 */
export function createKnitRibTextures(maxAnisotropy: number): TexturePair {
  const size = 256;
  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext("2d")!;

  actx.fillStyle = "#f2efe9";
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = "#484848";
  bctx.fillRect(0, 0, size, size);

  const ribW = 16;
  const rowH = 10;
  for (let x = 0; x < size; x += ribW) {
    // Raised rib wale column
    const ag = actx.createLinearGradient(x, 0, x + ribW, 0);
    ag.addColorStop(0, "#d7d2c8");
    ag.addColorStop(0.28, "#ffffff");
    ag.addColorStop(0.62, "#f3efe8");
    ag.addColorStop(1, "#cec8bc");
    actx.fillStyle = ag;
    actx.fillRect(x, 0, ribW, size);

    const bg = bctx.createLinearGradient(x, 0, x + ribW, 0);
    bg.addColorStop(0, "#242424");
    bg.addColorStop(0.32, "#ebebeb");
    bg.addColorStop(0.68, "#d4d4d4");
    bg.addColorStop(1, "#242424");
    bctx.fillStyle = bg;
    bctx.fillRect(x, 0, ribW, size);

    // Knit V-loops down each wale
    for (let y = 0; y < size; y += rowH) {
      actx.strokeStyle = "rgba(80, 72, 62, 0.14)";
      actx.lineWidth = 1.2;
      actx.beginPath();
      actx.moveTo(x + 3, y + 1);
      actx.lineTo(x + ribW * 0.5, y + rowH - 1);
      actx.lineTo(x + ribW - 3, y + 1);
      actx.stroke();

      bctx.strokeStyle = "#ffffff";
      bctx.lineWidth = 1.8;
      bctx.beginPath();
      bctx.moveTo(x + 3.5, y + 1.5);
      bctx.lineTo(x + ribW * 0.5, y + rowH - 2);
      bctx.lineTo(x + ribW - 3.5, y + 1.5);
      bctx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 2);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 2);
  bumpMap.anisotropy = maxAnisotropy;

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Specialty procedural curly sherpa fleece texture pair for bootie cuffs & aviator linings.
 */
export function createSherpaFleeceTextures(maxAnisotropy: number): TexturePair {
  const size = 256;
  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext("2d")!;

  actx.fillStyle = "#f4ede1";
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = "#4a4a4a";
  bctx.fillRect(0, 0, size, size);

  const rand = makeSeededRand(1049);
  for (let i = 0; i < 620; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 7;

    const ag = actx.createRadialGradient(x - r * 0.25, y - r * 0.25, 0.5, x, y, r);
    ag.addColorStop(0, "rgba(255, 252, 246, 0.85)");
    ag.addColorStop(0.65, "rgba(237, 228, 214, 0.55)");
    ag.addColorStop(1, "rgba(196, 182, 162, 0.0)");
    actx.fillStyle = ag;
    actx.beginPath();
    actx.arc(x, y, r, 0, Math.PI * 2);
    actx.fill();

    const bg = bctx.createRadialGradient(x, y, 0.5, x, y, r);
    bg.addColorStop(0, "rgba(255, 255, 255, 0.92)");
    bg.addColorStop(0.7, "rgba(145, 145, 145, 0.65)");
    bg.addColorStop(1, "rgba(32, 32, 32, 0)");
    bctx.fillStyle = bg;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 2);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 2);
  bumpMap.anisotropy = maxAnisotropy;

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Boutique woven gingham cotton texture for interior sun-hat and shoe sock linings.
 */
export function createGinghamLiningTexture(
  stripeHex: string,
  baseHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const cell = 32;
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = stripeHex;
  for (let x = 0; x < size; x += cell * 2) {
    ctx.fillRect(x, 0, cell, size);
  }
  for (let y = 0; y < size; y += cell * 2) {
    ctx.fillRect(0, y, size, cell);
  }
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tactile natural crepe rubber / brushed suede outsole texture pair.
 */
export function createCrepeSoleTextures(maxAnisotropy: number): TexturePair {
  const size = 256;
  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext("2d")!;

  actx.fillStyle = "#e3d6c1";
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = "#787878";
  bctx.fillRect(0, 0, size, size);

  const rand = makeSeededRand(1429);
  for (let i = 0; i < 1800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 2.4;
    actx.fillStyle = rand() > 0.5 ? "rgba(255,250,242,0.22)" : "rgba(130,108,82,0.16)";
    actx.beginPath();
    actx.arc(x, y, r, 0, Math.PI * 2);
    actx.fill();

    const bv = Math.floor(80 + rand() * 140);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);
  bumpMap.anisotropy = maxAnisotropy;

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Pale Nordic beechwood texture for minimalist millinery display stands.
 */
export function createWoodStandTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#dec6a6";
  ctx.fillRect(0, 0, size, size);

  const rand = makeSeededRand(1889);
  for (let i = 0; i < 140; i++) {
    const y = rand() * size;
    ctx.strokeStyle = rand() > 0.4 ? "rgba(156, 118, 78, 0.16)" : "rgba(250, 236, 214, 0.22)";
    ctx.lineWidth = 1 + rand() * 2.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      size * 0.33,
      y + (rand() - 0.5) * 14,
      size * 0.66,
      y + (rand() - 0.5) * 14,
      size,
      y
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warm boutique editorial studio floor sweep (linen/travertine neutral)
 * used in Finished Product mode so apparel & quilts look like real studio photography.
 */
export function createStudioBackdropFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#f4f1ea";
  ctx.fillRect(0, 0, size, size);

  const rand = makeSeededRand(2027);
  for (let i = 0; i < 3600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.2;
    ctx.fillStyle = rand() > 0.5 ? "rgba(255, 253, 249, 0.22)" : "rgba(180, 170, 155, 0.065)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createDraftingFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#eef2f6";
  ctx.fillRect(0, 0, size, size);

  // Minor grid
  ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
  ctx.lineWidth = 1;
  const minor = size / 8;
  for (let i = 0; i <= 8; i++) {
    const p = i * minor + 0.5;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Major grid
  ctx.strokeStyle = "rgba(100, 116, 139, 0.34)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0.75, 0);
  ctx.lineTo(0.75, size);
  ctx.moveTo(0, 0.75);
  ctx.lineTo(size, 0.75);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.05,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  grad.addColorStop(0, "rgba(15, 23, 42, 0.24)");
  grad.addColorStop(0.55, "rgba(15, 23, 42, 0.09)");
  grad.addColorStop(1, "rgba(15, 23, 42, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
