import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  UnfoldHorizontal,
} from "lucide-react";
import { BuiltFitting, MaterialPreset } from "../types/fitting";
import { evaluatePieceAtUnfold, faceNormal } from "../engine/geometryMath";
import {
  createContactShadowTexture,
  createDraftingFloorTexture,
  createMaterialBundle,
  MaterialBundle,
} from "../three/materials";

export type ScrubMode = "unfold" | "explode";

interface Viewport3DProps {
  fitting: BuiltFitting;
  materialPreset: MaterialPreset;
  onMaterialChange: (preset: MaterialPreset) => void;
  scrubMode: ScrubMode;
  onScrubModeChange: (mode: ScrubMode) => void;
  scrubValue: number; // 0 to 1
  onScrubChange: (val: number) => void;
  motionGuideOpen: boolean;
  onToggleMotionGuide: () => void;
  onOpenMobileSpecs?: () => void;
}

const MATERIAL_SWATCHES: Array<{ id: MaterialPreset; label: string; color: string }> = [
  { id: "galvanized", label: "Galvanized", color: "#cbd5e1" },
  { id: "copper", label: "Copper", color: "#c97a52" },
  { id: "stainless", label: "Stainless", color: "#e2e8f0" },
  { id: "kraft", label: "Kraft Paper", color: "#cfa97e" },
  { id: "cardstock", label: "Cardstock", color: "#f1efe9" },
  { id: "cotton", label: "Cotton", color: "#f7f3ea" },
  { id: "linen", label: "Linen", color: "#e5dccb" },
  { id: "leather", label: "Soft Leather", color: "#b67e54" },
  { id: "yarn", label: "Crochet Yarn", color: "#d6b89c" },
];

const _faceColor = new THREE.Color();

/**
 * Computes crease-aware smooth vertex normals on non-indexed triangle soup
 * so sculpted crochet amigurumi shells look soft and plush while keeping sharp seams crisp.
 */
function computeSmoothNormals(positions: number[], cosThreshold = 0.42): Float32Array {
  const triCount = Math.floor(positions.length / 9);
  const faceNormals = new Float32Array(triCount * 3);
  const faceAreas = new Float32Array(triCount);
  const buckets = new Map<string, number[]>();

  for (let t = 0; t < triCount; t++) {
    const i = t * 9;
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
    const cx = positions[i + 6], cy = positions[i + 7], cz = positions[i + 8];
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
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

type CameraPreset = "iso" | "front" | "top" | "side";

export const Viewport3D: React.FC<Viewport3DProps> = ({
  fitting,
  materialPreset,
  onMaterialChange,
  scrubMode,
  onScrubModeChange,
  scrubValue,
  onScrubChange,
  motionGuideOpen,
  onToggleMotionGuide,
  onOpenMobileSpecs,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [guideStepIdx, setGuideStepIdx] = useState(0);
  const [webglLost, setWebglLost] = useState(false);

  // Refs synced to the imperative Three.js runtime so React UI never tears down the WebGL context
  const fittingRef = useRef(fitting);
  fittingRef.current = fitting;
  const scrubModeRef = useRef(scrubMode);
  scrubModeRef.current = scrubMode;
  const scrubTargetRef = useRef(scrubValue);
  scrubTargetRef.current = scrubValue;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const onScrubChangeRef = useRef(onScrubChange);
  onScrubChangeRef.current = onScrubChange;
  const motionGuideOpenRef = useRef(motionGuideOpen);
  motionGuideOpenRef.current = motionGuideOpen;
  const guideStepIdxRef = useRef(guideStepIdx);
  guideStepIdxRef.current = guideStepIdx;

  // Imperative bridge functions exposed by the Three.js setup effect
  const sceneBridgeRef = useRef<{
    rebuildGeometry: (unfoldT: number, explodeT: number) => void;
    updateMaterial: (preset: MaterialPreset, ghost: boolean) => void;
    updateMotionGuide: () => void;
    setCameraPreset: (preset: CameraPreset) => void;
    requestRender: () => void;
  } | null>(null);

  // Reset motion guide step index when fitting type changes
  useEffect(() => {
    setGuideStepIdx(0);
  }, [fitting.params.fittingType]);

  // Mount Three.js scene ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect Software WebGL (SwiftShader/llvmpipe) from renderer string
    const isSoftwareGl = (() => {
      const probeCanvas = document.createElement("canvas");
      const gl = probeCanvas.getContext("webgl2");
      if (!gl) return true;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xedf1f6);
    scene.fog = new THREE.Fog(0xedf1f6, 180, 620);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.2, 1600);
    camera.position.set(22, 18, 26);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => {
      setWebglLost(false);
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    // Studio PBR environment reflections (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // 3-Point Studio Lighting Rig (warm key + cool hemisphere fill + crisp rim)
    const hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x94a3b8, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    keyLight.position.set(28, 42, 30);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 160;
    keyLight.shadow.camera.left = -40;
    keyLight.shadow.camera.right = 40;
    keyLight.shadow.camera.top = 40;
    keyLight.shadow.camera.bottom = -40;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.72);
    rimLight.position.set(-28, 22, -26);
    scene.add(rimLight);

    // Grounded Architectural Drafting Floor & Soft Contact Shadow
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const floorTex = createDraftingFloorTexture(maxAniso);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.92,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.04;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const contactShadowTex = createContactShadowTexture();
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    const contactShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), contactShadowMat);
    contactShadowMesh.rotation.x = -Math.PI / 2;
    contactShadowMesh.position.y = -0.02;
    scene.add(contactShadowMesh);

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 3;
    controls.maxDistance = 480;

    // Scene groups for fitting mesh, lines, and 3D motion-graphics overlay
    const fittingGroup = new THREE.Group();
    scene.add(fittingGroup);

    const guideGroup = new THREE.Group();
    scene.add(guideGroup);

    // Animated pulse bead for 3D motion graphics explainer
    const pulseSphereGeo = new THREE.SphereGeometry(0.28, 16, 16);
    const pulseSphereMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
    const pulseBead = new THREE.Mesh(pulseSphereGeo, pulseSphereMat);
    pulseBead.visible = false;
    scene.add(pulseBead);

    const apexSphereGeo = new THREE.SphereGeometry(0.32, 16, 16);
    const apexSphereMat = new THREE.MeshBasicMaterial({ color: 0xd97706 });
    const apexMarker = new THREE.Mesh(apexSphereGeo, apexSphereMat);
    apexMarker.visible = false;
    scene.add(apexMarker);

    let materialBundle: MaterialBundle = createMaterialBundle(
      fittingRef.current.params.materialPreset,
      maxAniso,
      motionGuideOpenRef.current
    );

    const cutLineMat = new THREE.LineBasicMaterial({ color: 0x0f172a });
    const foldLineMat = new THREE.LineBasicMaterial({ color: 0xc2410c });
    const cutoutLineMat = new THREE.LineBasicMaterial({ color: 0xb91c1c });
    const cutoutFillMat = new THREE.MeshBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const etchLineMat = new THREE.LineBasicMaterial({
      color: 0x0f766e,
      transparent: true,
      opacity: 0.78,
    });
    const rollLineMat = new THREE.LineBasicMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.42,
    });
    const leaderLineMat = new THREE.LineDashedMaterial({
      color: 0x1d4ed8,
      dashSize: 0.4,
      gapSize: 0.25,
      transparent: true,
      opacity: 0.65,
    });

    // Helper to dispose children of a Group
    const clearGroup = (grp: THREE.Group) => {
      while (grp.children.length > 0) {
        const obj = grp.children[0];
        grp.remove(obj);
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
        }
      }
    };

    // Keep track of animated highlight segments for the pulse bead
    let activeSweepSegments: Array<{ a: THREE.Vector3; b: THREE.Vector3 }> = [];

    const rebuildGeometry = (unfoldT: number, explodeT: number) => {
      clearGroup(fittingGroup);
      const fit = fittingRef.current;

      // Normalize scale into a comfortable 3D studio world size (~16 units tall/wide)
      const worldScale = fit.params.unit === "mm" ? 1 / 25.4 : 1.0;
      const isCrochet = fit.params.fittingType === "crochet_character";
      const isPlushCrochet = isCrochet && unfoldT < 0.25;
      const uvScale = isCrochet ? 0.16 : 0.08;

      const bodyPositions: number[] = [];
      const bodyUVs: number[] = [];
      const bodyColors: number[] = [];
      const tabPositions: number[] = [];
      const cutoutFillPositions: number[] = [];
      const cutoutEdgePositions: number[] = [];
      const etchEdgePositions: number[] = [];
      const cutEdgePositions: number[] = [];
      const foldEdgePositions: number[] = [];
      const rollEdgePositions: number[] = [];
      const leaderPositions: number[] = [];

      for (const piece of fit.pieces) {
        const evalFaces = evaluatePieceAtUnfold(piece, unfoldT, explodeT);

        // Exploded leader line from assembled centroid toward exploded centroid
        if (explodeT > 0.02 && evalFaces.length > 0) {
          const baseEval = evaluatePieceAtUnfold(piece, 0, 0);
          const p0 = baseEval[0]?.verts[0];
          const p1 = evalFaces[0]?.verts[0];
          if (p0 && p1) {
            leaderPositions.push(
              p0.x * worldScale,
              p0.y * worldScale,
              p0.z * worldScale,
              p1.x * worldScale,
              p1.y * worldScale,
              p1.z * worldScale
            );
          }
        }

        for (const ef of evalFaces) {
          const vs = ef.verts;
          if (vs.length >= 3) {
            let cr = 1;
            let cg = 1;
            let cb = 1;
            if (ef.fillColor) {
              _faceColor.set(ef.fillColor);
              cr = _faceColor.r;
              cg = _faceColor.g;
              cb = _faceColor.b;
            }
            // Fan triangulate polygon (3 or 4 verts)
            for (let i = 1; i < vs.length - 1; i++) {
              const a = vs[0];
              const b = vs[i];
              const c = vs[i + 1];
              bodyPositions.push(
                a.x * worldScale,
                a.y * worldScale,
                a.z * worldScale,
                b.x * worldScale,
                b.y * worldScale,
                b.z * worldScale,
                c.x * worldScale,
                c.y * worldScale,
                c.z * worldScale
              );
              // Planar box-ish UV coordinates for procedural metal/paper/fabric/yarn grain
              bodyUVs.push(
                (a.x + a.z) * uvScale * worldScale,
                a.y * uvScale * worldScale,
                (b.x + b.z) * uvScale * worldScale,
                b.y * uvScale * worldScale,
                (c.x + c.z) * uvScale * worldScale,
                c.y * uvScale * worldScale
              );
              bodyColors.push(cr, cg, cb, cr, cg, cb, cr, cg, cb);
            }
          }

          // Tabs
          for (const tab of ef.tabs) {
            const [t0, t1, t2, t3] = tab.quad;
            tabPositions.push(
              t0.x * worldScale, t0.y * worldScale, t0.z * worldScale,
              t1.x * worldScale, t1.y * worldScale, t1.z * worldScale,
              t2.x * worldScale, t2.y * worldScale, t2.z * worldScale,
              t0.x * worldScale, t0.y * worldScale, t0.z * worldScale,
              t2.x * worldScale, t2.y * worldScale, t2.z * worldScale,
              t3.x * worldScale, t3.y * worldScale, t3.z * worldScale
            );
            // Tab outer outline
            cutEdgePositions.push(
              t1.x * worldScale, t1.y * worldScale, t1.z * worldScale,
              t2.x * worldScale, t2.y * worldScale, t2.z * worldScale,
              t2.x * worldScale, t2.y * worldScale, t2.z * worldScale,
              t3.x * worldScale, t3.y * worldScale, t3.z * worldScale,
              t3.x * worldScale, t3.y * worldScale, t3.z * worldScale,
              t0.x * worldScale, t0.y * worldScale, t0.z * worldScale
            );
          }

          // Hinge line
          if (ef.hingeSegment) {
            const [ha, hb] = ef.hingeSegment;
            const targetArr = ef.foldKind === "roll" ? rollEdgePositions : foldEdgePositions;
            targetArr.push(
              ha.x * worldScale, ha.y * worldScale, ha.z * worldScale,
              hb.x * worldScale, hb.y * worldScale, hb.z * worldScale
            );
          }

          // Perimeter/face edges (draw crisp silhouette outline)
          for (let i = 0; i < vs.length; i++) {
            const pA = vs[i];
            const pB = vs[(i + 1) % vs.length];
            // Only add subtle outlines for non-hinge boundary feel; EdgesGeometry on body will handle crisp creases!
            if (vs.length === 3 && unfoldT > 0.92) {
              // Extra clarity when fully flat
              rollEdgePositions.push(
                pA.x * worldScale, pA.y * worldScale, pA.z * worldScale,
                pB.x * worldScale, pB.y * worldScale, pB.z * worldScale
              );
            }
          }

          // Face-local door/window/hatch cutouts & engraved tactical grid / facade lines
          if (ef.cutoutLoops.length > 0 || ef.etchSegments.length > 0) {
            const fn = faceNormal(vs);
            const eps = 0.016; // world-space normal offset to avoid z-fighting
            const nx = fn.x * eps;
            const ny = fn.y * eps;
            const nz = fn.z * eps;

            for (const loop of ef.cutoutLoops) {
              if (loop.length < 3) continue;
              // Dark recessed window/door fill on front (+n) & back (-n) when 3D assembled
              for (let i = 1; i < loop.length - 1; i++) {
                const a = loop[0];
                const b = loop[i];
                const c = loop[i + 1];
                cutoutFillPositions.push(
                  a.x * worldScale + nx, a.y * worldScale + ny, a.z * worldScale + nz,
                  b.x * worldScale + nx, b.y * worldScale + ny, b.z * worldScale + nz,
                  c.x * worldScale + nx, c.y * worldScale + ny, c.z * worldScale + nz
                );
              }
              for (let i = 0; i < loop.length; i++) {
                const a = loop[i];
                const b = loop[(i + 1) % loop.length];
                cutoutEdgePositions.push(
                  a.x * worldScale + nx * 1.4, a.y * worldScale + ny * 1.4, a.z * worldScale + nz * 1.4,
                  b.x * worldScale + nx * 1.4, b.y * worldScale + ny * 1.4, b.z * worldScale + nz * 1.4
                );
              }
            }

            for (const [sa, sb] of ef.etchSegments) {
              etchEdgePositions.push(
                sa.x * worldScale + nx * 1.15, sa.y * worldScale + ny * 1.15, sa.z * worldScale + nz * 1.15,
                sb.x * worldScale + nx * 1.15, sb.y * worldScale + ny * 1.15, sb.z * worldScale + nz * 1.15
              );
            }
          }
        }
      }

      if (bodyPositions.length > 0) {
        const bodyGeo = new THREE.BufferGeometry();
        bodyGeo.setAttribute("position", new THREE.Float32BufferAttribute(bodyPositions, 3));
        bodyGeo.setAttribute("uv", new THREE.Float32BufferAttribute(bodyUVs, 2));
        bodyGeo.setAttribute("color", new THREE.Float32BufferAttribute(bodyColors, 3));
        if (isPlushCrochet) {
          const smoothNormals = computeSmoothNormals(bodyPositions, 0.35);
          bodyGeo.setAttribute("normal", new THREE.BufferAttribute(smoothNormals, 3));
        } else {
          bodyGeo.computeVertexNormals();
        }
        const bodyMesh = new THREE.Mesh(bodyGeo, materialBundle.bodyMaterial);
        bodyMesh.castShadow = !isSoftwareGl;
        bodyMesh.receiveShadow = !isSoftwareGl;
        fittingGroup.add(bodyMesh);

        // Crisp dark outline edges (skipped for assembled plush crochet dolls so yarn silhouettes stay clean)
        if (!isPlushCrochet) {
          const edgeGeo = new THREE.EdgesGeometry(bodyGeo, 18);
          const edgeLines = new THREE.LineSegments(edgeGeo, cutLineMat);
          fittingGroup.add(edgeLines);
        }
      }

      if (tabPositions.length > 0) {
        const tabGeo = new THREE.BufferGeometry();
        tabGeo.setAttribute("position", new THREE.Float32BufferAttribute(tabPositions, 3));
        tabGeo.computeVertexNormals();
        const tabMesh = new THREE.Mesh(tabGeo, materialBundle.tabMaterial);
        fittingGroup.add(tabMesh);
      }

      if (cutEdgePositions.length > 0 && !isPlushCrochet) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(cutEdgePositions, 3));
        fittingGroup.add(new THREE.LineSegments(geo, cutLineMat));
      }

      if (foldEdgePositions.length > 0 && !isPlushCrochet) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(foldEdgePositions, 3));
        fittingGroup.add(new THREE.LineSegments(geo, foldLineMat));
      }

      if (rollEdgePositions.length > 0 && !isPlushCrochet) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(rollEdgePositions, 3));
        fittingGroup.add(new THREE.LineSegments(geo, rollLineMat));
      }

      if (cutoutFillPositions.length > 0) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(cutoutFillPositions, 3));
        fittingGroup.add(new THREE.Mesh(geo, cutoutFillMat));
      }

      if (cutoutEdgePositions.length > 0) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(cutoutEdgePositions, 3));
        fittingGroup.add(new THREE.LineSegments(geo, cutoutLineMat));
      }

      if (etchEdgePositions.length > 0) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(etchEdgePositions, 3));
        fittingGroup.add(new THREE.LineSegments(geo, isPlushCrochet ? cutLineMat : etchLineMat));
      }

      if (leaderPositions.length > 0) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(leaderPositions, 3));
        const lines = new THREE.LineSegments(geo, leaderLineMat);
        lines.computeLineDistances();
        fittingGroup.add(lines);
      }

      // Scale contact shadow disc to match model footprint
      const shadowSize = Math.max(12, fit.boundingRadius3D * worldScale * 2.9 * (1 + unfoldT * 0.6));
      contactShadowMesh.scale.set(shadowSize / 24, shadowSize / 24, 1);
      contactShadowMesh.position.x = fit.modelCenter3D.x * worldScale * (1 - unfoldT);
      contactShadowMesh.position.z = fit.modelCenter3D.z * worldScale * (1 - unfoldT);
      contactShadowMat.opacity = Math.max(0.18, 0.65 - unfoldT * 0.35);
    };

    const updateMotionGuide = () => {
      clearGroup(guideGroup);
      activeSweepSegments = [];
      apexMarker.visible = false;
      pulseBead.visible = false;

      if (!motionGuideOpenRef.current) return;

      const fit = fittingRef.current;
      const worldScale = fit.params.unit === "mm" ? 1 / 25.4 : 1.0;
      const steps = fit.motionGuide.steps;
      const activeStep = steps[Math.min(guideStepIdxRef.current, steps.length - 1)];
      const activeMode = activeStep?.highlightMode ?? "profile";

      // Group lines by color & highlight status
      const activePositionsByColor = new Map<string, number[]>();
      const dimmedPositions: number[] = [];

      for (const seg of fit.motionGuide.constructionLines) {
        const ax = seg.a.x * worldScale;
        const ay = seg.a.y * worldScale;
        const az = seg.a.z * worldScale;
        const bx = seg.b.x * worldScale;
        const by = seg.b.y * worldScale;
        const bz = seg.b.z * worldScale;

        if (seg.group === activeMode) {
          const arr = activePositionsByColor.get(seg.color) ?? [];
          arr.push(ax, ay, az, bx, by, bz);
          activePositionsByColor.set(seg.color, arr);
          activeSweepSegments.push({
            a: new THREE.Vector3(ax, ay, az),
            b: new THREE.Vector3(bx, by, bz),
          });
        } else {
          dimmedPositions.push(ax, ay, az, bx, by, bz);
        }
      }

      if (dimmedPositions.length > 0) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(dimmedPositions, 3));
        const m = new THREE.LineBasicMaterial({
          color: 0x64748b,
          transparent: true,
          opacity: 0.25,
        });
        guideGroup.add(new THREE.LineSegments(g, m));
      }

      for (const [hex, coords] of activePositionsByColor.entries()) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(coords, 3));
        const m = new THREE.LineBasicMaterial({ color: new THREE.Color(hex) });
        guideGroup.add(new THREE.LineSegments(g, m));
      }

      if (fit.motionGuide.apexPoint && (activeMode === "construction" || activeMode === "true_length")) {
        apexMarker.visible = true;
        apexMarker.position.set(
          fit.motionGuide.apexPoint.x * worldScale,
          fit.motionGuide.apexPoint.y * worldScale,
          fit.motionGuide.apexPoint.z * worldScale
        );
      }

      if (activeSweepSegments.length > 0) {
        pulseBead.visible = true;
      }
    };

    // Smooth camera preset transition state
    const camTargetPos = new THREE.Vector3();
    const camTargetLook = new THREE.Vector3();
    let camTransitionActive = false;

    const setCameraPreset = (preset: CameraPreset) => {
      const fit = fittingRef.current;
      const worldScale = fit.params.unit === "mm" ? 1 / 25.4 : 1.0;
      const isFlat = scrubModeRef.current === "unfold" && scrubTargetRef.current > 0.7;
      const rad = Math.max(
        6,
        isFlat
          ? Math.max(fit.totalBBox2D.width, fit.totalBBox2D.height) * worldScale * 0.55
          : fit.boundingRadius3D * worldScale * 1.45
      );
      const center = isFlat
        ? new THREE.Vector3(0, 0.5, 0)
        : new THREE.Vector3(
            fit.modelCenter3D.x * worldScale,
            fit.modelCenter3D.y * worldScale,
            fit.modelCenter3D.z * worldScale
          );

      const dist = rad * 2.4;
      camTargetLook.copy(center);
      if (preset === "top") {
        camTargetPos.set(center.x, center.y + dist * 1.15, center.z + 0.01);
      } else if (preset === "front") {
        camTargetPos.set(center.x, center.y + dist * 0.12, center.z + dist);
      } else if (preset === "side") {
        camTargetPos.set(center.x + dist, center.y + dist * 0.12, center.z);
      } else {
        camTargetPos.set(center.x + dist * 0.78, center.y + dist * 0.62, center.z + dist * 0.88);
      }
      camTransitionActive = true;
      requestRender();
    };

    // Cancel scripted camera transition when user interacts manually
    controls.addEventListener("start", () => {
      camTransitionActive = false;
    });

    // Animation & software-WebGL paced render scheduler
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let currentUnfold = scrubModeRef.current === "unfold" ? scrubTargetRef.current : 0;
    let currentExplode = scrubModeRef.current === "explode" ? scrubTargetRef.current : 0;
    let lastBuiltUnfold = -1;
    let lastBuiltExplode = -1;
    let playDir = 1;
    let clockPrev = performance.now();
    let sweepPhase = 0;
    const _sweepVec = new THREE.Vector3();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        renderDirty = false;
        const dt = Math.min(0.05, Math.max(0.001, (now - clockPrev) / 1000));
        clockPrev = now;

        let needsMoreFrames = false;

        // Auto-play scrub bar animation
        if (isPlayingRef.current) {
          let nextVal = scrubTargetRef.current + playDir * dt * 0.32;
          if (nextVal >= 1) {
            nextVal = 1;
            playDir = -1;
          } else if (nextVal <= 0) {
            nextVal = 0;
            playDir = 1;
          }
          scrubTargetRef.current = nextVal;
          onScrubChangeRef.current(nextVal);
          needsMoreFrames = true;
        }

        const goalUnfold = scrubModeRef.current === "unfold" ? scrubTargetRef.current : 0;
        const goalExplode = scrubModeRef.current === "explode" ? scrubTargetRef.current : 0;

        currentUnfold = THREE.MathUtils.damp(currentUnfold, goalUnfold, 11, dt);
        currentExplode = THREE.MathUtils.damp(currentExplode, goalExplode, 11, dt);

        if (Math.abs(currentUnfold - goalUnfold) > 0.0015 || Math.abs(currentExplode - goalExplode) > 0.0015) {
          needsMoreFrames = true;
        } else {
          currentUnfold = goalUnfold;
          currentExplode = goalExplode;
        }

        if (
          Math.abs(currentUnfold - lastBuiltUnfold) > 0.0008 ||
          Math.abs(currentExplode - lastBuiltExplode) > 0.0008
        ) {
          rebuildGeometry(currentUnfold, currentExplode);
          lastBuiltUnfold = currentUnfold;
          lastBuiltExplode = currentExplode;
        }

        // Motion graphics pulse bead sweep along active geometric construction lines
        if (motionGuideOpenRef.current && activeSweepSegments.length > 0) {
          sweepPhase = (sweepPhase + dt * 0.75) % activeSweepSegments.length;
          const idx = Math.floor(sweepPhase);
          const frac = sweepPhase - idx;
          const seg = activeSweepSegments[idx];
          _sweepVec.lerpVectors(seg.a, seg.b, frac);
          pulseBead.position.copy(_sweepVec);
          pulseBead.visible = true;
          needsMoreFrames = true;
        } else {
          pulseBead.visible = false;
        }

        // Smooth camera transitions
        if (camTransitionActive) {
          camera.position.lerp(camTargetPos, 1 - Math.exp(-7 * dt));
          controls.target.lerp(camTargetLook, 1 - Math.exp(-7 * dt));
          if (
            camera.position.distanceTo(camTargetPos) < 0.06 &&
            controls.target.distanceTo(camTargetLook) < 0.06
          ) {
            camera.position.copy(camTargetPos);
            controls.target.copy(camTargetLook);
            camTransitionActive = false;
          } else {
            needsMoreFrames = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMoreFrames) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener("change", requestRender);

    // ResizeObserver handles sidebar collapsing & viewport resizing seamlessly
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    // Initial build & frame
    rebuildGeometry(currentUnfold, currentExplode);
    lastBuiltUnfold = currentUnfold;
    lastBuiltExplode = currentExplode;
    updateMotionGuide();
    setCameraPreset("iso");
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    sceneBridgeRef.current = {
      rebuildGeometry: (u, e) => {
        lastBuiltUnfold = -1;
        lastBuiltExplode = -1;
        rebuildGeometry(u, e);
        requestRender();
      },
      updateMaterial: (preset, ghost) => {
        materialBundle.dispose();
        materialBundle = createMaterialBundle(preset, maxAniso, ghost);
        lastBuiltUnfold = -1;
        rebuildGeometry(currentUnfold, currentExplode);
        requestRender();
      },
      updateMotionGuide: () => {
        updateMotionGuide();
        requestRender();
      },
      setCameraPreset,
      requestRender,
    };

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
      clearGroup(fittingGroup);
      clearGroup(guideGroup);
      materialBundle.dispose();
      floorTex.dispose();
      floorMat.dispose();
      floorMesh.geometry.dispose();
      contactShadowTex.dispose();
      contactShadowMat.dispose();
      contactShadowMesh.geometry.dispose();
      pulseSphereGeo.dispose();
      pulseSphereMat.dispose();
      apexSphereGeo.dispose();
      apexSphereMat.dispose();
      cutLineMat.dispose();
      foldLineMat.dispose();
      cutoutLineMat.dispose();
      cutoutFillMat.dispose();
      etchLineMat.dispose();
      rollLineMat.dispose();
      leaderLineMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneBridgeRef.current = null;
    };
  }, []);

  // React to fitting geometry updates
  useEffect(() => {
    const bridge = sceneBridgeRef.current;
    if (!bridge) return;
    const u = scrubMode === "unfold" ? scrubValue : 0;
    const e = scrubMode === "explode" ? scrubValue : 0;
    bridge.rebuildGeometry(u, e);
    bridge.updateMotionGuide();
  }, [fitting]);

  // Reframe camera smoothly when switching fitting families, quilt presets, or crochet characters
  useEffect(() => {
    const bridge = sceneBridgeRef.current;
    if (!bridge) return;
    bridge.setCameraPreset(fitting.params.fittingType === "sewing_quilt" ? "top" : "iso");
  }, [fitting.params.fittingType, fitting.params.quiltSizePreset, fitting.params.crochetCharacter]);

  // React to material or motion guide ghost mode updates
  useEffect(() => {
    const bridge = sceneBridgeRef.current;
    if (!bridge) return;
    bridge.updateMaterial(materialPreset, motionGuideOpen);
    bridge.updateMotionGuide();
  }, [materialPreset, motionGuideOpen, guideStepIdx]);

  // React to scrub slider / mode / playback changes
  useEffect(() => {
    sceneBridgeRef.current?.requestRender();
  }, [scrubValue, scrubMode, isPlaying]);

  const activeSteps = fitting.motionGuide.steps;
  const activeStep = activeSteps[Math.min(guideStepIdx, activeSteps.length - 1)];

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#edf1f6] select-none">
      {/* Dedicated WebGL Mount Container (touch-none ensures smooth 1-finger orbit & 2-finger pinch zoom) */}
      <div ref={mountRef} className="w-full h-full touch-none" />

      {/* Graceful WebGL fallback */}
      {webglLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#edf1f6] z-30 p-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-sm text-center shadow-sm">
            <p className="text-sm font-semibold text-slate-900">3D Graphics Context Suspended</p>
            <p className="text-xs text-slate-500 mt-1">
              Switch to the Flat Pattern tab to continue inspecting and exporting SVG/DXF blueprints.
            </p>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Spec Readout (tappable on mobile to open Specs drawer) */}
      <div className="absolute top-3 left-3 right-3 sm:top-4 sm:left-4 sm:right-auto z-10 pointer-events-none">
        <button
          type="button"
          onClick={() => onOpenMobileSpecs?.()}
          className="pointer-events-auto lg:pointer-events-none text-left max-w-full bg-white/95 border border-slate-200/90 rounded-lg px-3 py-1.5 sm:px-3.5 sm:py-2 shadow-xs active:bg-slate-50"
        >
          <h2 className="text-xs sm:text-sm font-semibold text-slate-900 leading-tight truncate">
            {fitting.title}
          </h2>
          <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums truncate">
            <span className="truncate">{fitting.method}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">
              {fitting.partCount} {fitting.partCount === 1 ? "part" : "parts"}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono shrink-0">
              {fitting.totalArea.toFixed(1)} {fitting.params.unit}²
            </span>
          </div>
        </button>
      </div>

      {/* Motion Graphics 3D Explainer Banner (top-anchored on phones, dock-anchored on desktop) */}
      {motionGuideOpen && activeStep && (
        <div
          className="absolute left-1/2 -translate-x-1/2 z-20 w-[min(780px,94%)] top-[68px] sm:top-auto transition-all duration-200"
          style={{
            bottom:
              typeof window !== "undefined" && window.innerWidth >= 640
                ? dockCollapsed
                  ? "64px"
                  : "152px"
                : undefined,
          }}
        >
          <div className="bg-white/96 border border-slate-200 rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-md max-h-[34dvh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500">
                  <span className="font-semibold text-[#1d4ed8] truncate">
                    3D Guide · {fitting.method}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {guideStepIdx + 1}/{activeSteps.length}
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5">
                  {activeStep.title}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setGuideStepIdx((i) => (i - 1 + activeSteps.length) % activeSteps.length)
                  }
                  className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                  aria-label="Previous step"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setGuideStepIdx((i) => (i + 1) % activeSteps.length)}
                  className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                  aria-label="Next step"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-600 mt-1.5 leading-relaxed">
              {activeStep.explanation}
            </p>
            <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs">
              <span className="font-mono text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
                {activeStep.formula}
              </span>
              <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-500 shrink-0">
                <span>Blue: Profiles</span>
                <span>Amber: Elements</span>
                <span>Red: True Length</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Center Occlusion, Touch-Optimized) */}
      <div className="absolute bottom-2.5 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(860px,96%)] sm:w-[min(860px,94%)] flex flex-col items-center pointer-events-none">
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-1 rounded-md bg-white/95 border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 shadow-xs transition-colors whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide Controls
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full bg-white/96 border border-slate-200 rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 shadow-md space-y-2 sm:space-y-2.5">
            {/* Row 1: Primary Left-to-Right Unfold / Exploded Scrub Bar */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              {/* Mode Toggle + Play Button */}
              <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-start">
                <div className="flex items-center p-0.5 bg-slate-100 rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => onScrubModeChange("unfold")}
                    className={`inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      scrubMode === "unfold"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <UnfoldHorizontal className="w-3.5 h-3.5" />
                    Unfold
                  </button>
                  <button
                    type="button"
                    onClick={() => onScrubModeChange("explode")}
                    className={`inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      scrubMode === "explode"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Exploded
                  </button>
                </div>

                {/* Play / Pause */}
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-[#1d4ed8] text-white hover:bg-[#1e40af] transition-colors shrink-0"
                  aria-label={isPlaying ? "Pause animation" : "Play unfold animation"}
                >
                  {isPlaying ? <Pause className="w-4 h-4 sm:w-3.5 sm:h-3.5" /> : <Play className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
                </button>
              </div>

              {/* Left-to-Right Scrub Slider (Full Width on Phone for Maximum Thumb Precision) */}
              <div className="flex-1 min-w-[200px] flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    onScrubChange(0);
                  }}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap py-1"
                >
                  3D
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.005}
                  value={scrubValue}
                  onChange={(e) => {
                    setIsPlaying(false);
                    onScrubChange(parseFloat(e.target.value));
                  }}
                  aria-label="Scrub between 3D fitting and flat pattern or exploded view"
                  className="drafting-slider flex-1"
                />
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    onScrubChange(1);
                    if (scrubMode === "unfold") {
                      sceneBridgeRef.current?.setCameraPreset("top");
                    }
                  }}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap py-1"
                >
                  {scrubMode === "unfold" ? "Flat" : "Exploded"}
                </button>
                <span className="font-mono text-xs font-medium text-slate-800 w-9 text-right tabular-nums shrink-0">
                  {Math.round(scrubValue * 100)}%
                </span>
              </div>
            </div>

            {/* Row 2: Single-Row Horizontally Scrollable Material / Camera / Guide Strip on Phone */}
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 overflow-x-auto no-scrollbar">
              {/* Material Finish Swatches */}
              <div className="flex items-center gap-1 shrink-0">
                <span className="hidden sm:inline text-[11px] font-medium text-slate-400 mr-1">
                  Material
                </span>
                {MATERIAL_SWATCHES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onMaterialChange(m.id)}
                    title={m.label}
                    className={`inline-flex items-center justify-center gap-1.5 min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 px-2 py-1 rounded-md text-xs transition-colors whitespace-nowrap ${
                      materialPreset === m.id
                        ? "bg-slate-900 text-white font-medium"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <span
                      className="w-3 h-3 sm:w-2.5 sm:h-2.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: m.color }}
                    />
                    <span className="hidden md:inline">{m.label}</span>
                  </button>
                ))}
              </div>

              {/* Camera & Motion Guide Controls */}
              <div className="flex items-center gap-1 shrink-0">
                {(["iso", "front", "top", "side"] as CameraPreset[]).map((cam) => (
                  <button
                    key={cam}
                    type="button"
                    onClick={() => sceneBridgeRef.current?.setCameraPreset(cam)}
                    className="min-h-[34px] sm:min-h-0 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md capitalize transition-colors whitespace-nowrap"
                  >
                    {cam}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    onScrubChange(0);
                    sceneBridgeRef.current?.setCameraPreset("iso");
                  }}
                  className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                  title="Reset view"
                  aria-label="Reset camera and fold state"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <div className="w-px h-4 bg-slate-200 mx-0.5" />
                <button
                  type="button"
                  onClick={onToggleMotionGuide}
                  className={`inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    motionGuideOpen
                      ? "bg-[#1d4ed8] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">3D Motion Guide</span>
                  <span className="sm:hidden">Guide</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
