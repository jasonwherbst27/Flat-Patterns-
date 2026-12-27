import * as THREE from "three";
import { MaterialPreset } from "../types/fitting";

export interface MaterialBundle {
  bodyMaterial: THREE.MeshPhysicalMaterial;
  tabMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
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
    // Realistic spangled galvanized sheet metal texture
    ctx.fillStyle = "#c8d0d8";
    ctx.fillRect(0, 0, size, size);
    // Subtle polygonal crystalline zinc spangles
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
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
    // Fine rolling-mill hairline streaks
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
    let seed = 99;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 900; i++) {
      const y = rand() * size;
      const alpha = 0.04 + rand() * 0.08;
      ctx.strokeStyle = rand() > 0.5 ? `rgba(255, 224, 198, ${alpha})` : `rgba(115, 52, 24, ${alpha})`;
      ctx.lineWidth = 1 + rand() * 1.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + (rand() - 0.5) * 4);
      ctx.stroke();
    }
  } else if (preset === "stainless") {
    ctx.fillStyle = "#d8dde3";
    ctx.fillRect(0, 0, size, size);
    let seed = 17;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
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
    let seed = 73;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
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
    // Crisp plain-weave quilting cotton micro-grid
    ctx.fillStyle = "#f7f5f0";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    for (let i = 0; i < size; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i + 0.5, 0);
      ctx.lineTo(i + 0.5, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i + 0.5);
      ctx.lineTo(size, i + 0.5);
      ctx.stroke();
    }
    let seed = 211;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 1800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.22)" : "rgba(100,116,139,0.06)";
      ctx.fillRect(x, y, 2, 2);
    }
  } else if (preset === "linen") {
    // Organic slubbed natural linen canvas weave
    ctx.fillStyle = "#e6dccb";
    ctx.fillRect(0, 0, size, size);
    let seed = 313;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < size; i += 5) {
      ctx.strokeStyle = rand() > 0.5 ? "rgba(130, 108, 82, 0.14)" : "rgba(255, 248, 236, 0.22)";
      ctx.lineWidth = 1 + (rand() > 0.8 ? 1 : 0);
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  } else if (preset === "leather") {
    // Supple baby moccasin leather / soft pebble suede
    ctx.fillStyle = "#c79a6b";
    ctx.fillRect(0, 0, size, size);
    let seed = 419;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 3600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.2 + rand() * 2.4;
      ctx.fillStyle = rand() > 0.48 ? "rgba(92, 56, 28, 0.09)" : "rgba(250, 228, 200, 0.11)";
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
      // Subtle horizontal round groove shadow
      ctx.strokeStyle = "rgba(30, 41, 59, 0.12)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();

      for (let col = -1; col <= Math.ceil(size / cellW) + 1; col++) {
        const cx = col * cellW + xShift;
        // Left & right legs of single-crochet "V" / "X" yarn under stitch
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
    // Soft micro yarn halo flecks
    let seed = 521;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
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
    let seed = 123;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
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
  } else {
    texture.repeat.set(2, 2);
  }
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

function createYarnBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // Mid-low neutral valley base
  ctx.fillStyle = "#525252";
  ctx.fillRect(0, 0, size, size);

  const cellW = 16;
  const cellH = 14;
  for (let row = 0; row <= Math.ceil(size / cellH); row++) {
    const y = row * cellH;
    const xShift = (row % 2) * (cellW * 0.5);

    // Deep round valley crease between spiral crochet rounds
    ctx.strokeStyle = "#181818";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    for (let col = -1; col <= Math.ceil(size / cellW) + 1; col++) {
      const cx = col * cellW + xShift;
      // Raised plush V-stitch yarn loops catching light
      ctx.strokeStyle = "#d8d8d8";
      ctx.lineWidth = 4.4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(cx - cellW * 0.31, y + 2.4);
      ctx.lineTo(cx, y + cellH - 2.4);
      ctx.lineTo(cx + cellW * 0.31, y + 2.4);
      ctx.stroke();

      // Bright crest highlight down the center of each yarn strand
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - cellW * 0.3, y + 2.6);
      ctx.lineTo(cx, y + cellH - 2.8);
      ctx.lineTo(cx + cellW * 0.3, y + 2.6);
      ctx.stroke();
    }
  }

  const bump = new THREE.CanvasTexture(canvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(5, 5);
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
  const bumpTex = preset === "yarn" ? createYarnBumpTexture(maxAnisotropy) : null;

  const specs: Record<
    MaterialPreset,
    {
      color: number;
      metalness: number;
      roughness: number;
      sheen?: number;
      tabColor: number;
      tabRoughness: number;
    }
  > = {
    galvanized: {
      color: 0xdbe2ea,
      metalness: 0.78,
      roughness: 0.34,
      tabColor: 0x93c5fd,
      tabRoughness: 0.62,
    },
    copper: {
      color: 0xd98a63,
      metalness: 0.86,
      roughness: 0.25,
      tabColor: 0xfdba74,
      tabRoughness: 0.58,
    },
    stainless: {
      color: 0xe5eaf0,
      metalness: 0.9,
      roughness: 0.22,
      tabColor: 0x94a3b8,
      tabRoughness: 0.55,
    },
    kraft: {
      color: 0xd4b48c,
      metalness: 0.0,
      roughness: 0.86,
      tabColor: 0xb0895e,
      tabRoughness: 0.95,
    },
    cardstock: {
      color: 0xf4f2ec,
      metalness: 0.0,
      roughness: 0.9,
      tabColor: 0xcbd5e1,
      tabRoughness: 0.96,
    },
    cotton: {
      color: 0xffffff,
      metalness: 0.0,
      roughness: 0.88,
      sheen: 0.35,
      tabColor: 0xbfdbfe,
      tabRoughness: 0.92,
    },
    linen: {
      color: 0xf5efe6,
      metalness: 0.0,
      roughness: 0.92,
      sheen: 0.28,
      tabColor: 0xd6c7b2,
      tabRoughness: 0.95,
    },
    leather: {
      color: 0xf7eee5,
      metalness: 0.02,
      roughness: 0.72,
      sheen: 0.22,
      tabColor: 0xd4a373,
      tabRoughness: 0.85,
    },
    yarn: {
      color: 0xffffff,
      metalness: 0.0,
      roughness: 0.92,
      sheen: 0.72,
      tabColor: 0xfde68a,
      tabRoughness: 0.96,
    },
  };

  const s = specs[preset] ?? specs.cotton;

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    map: tex,
    bumpMap: bumpTex ?? undefined,
    bumpScale: bumpTex ? 0.075 : 0,
    color: s.color,
    vertexColors: true,
    metalness: s.metalness,
    roughness: s.roughness,
    sheen: s.sheen ?? 0.0,
    sheenRoughness: preset === "yarn" ? 0.82 : 0.75,
    sheenColor: new THREE.Color(0xffffff),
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
      bumpTex?.dispose();
      bodyMaterial.dispose();
      tabMaterial.dispose();
    },
  };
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
