import React, { useRef, useState } from "react";
import {
  ArrowRight,
  Box,
  ImageUp,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { FittingParams, FittingType, ImportedMeshData, PapercraftRing } from "../types/fitting";
import { PAPERCRAFT_STARTERS } from "../engine/presets";
import {
  createSamplePolyhedronMesh,
  parseOBJText,
  parseSTLBuffer,
} from "../engine/meshImporter";

interface PapercraftStudioProps {
  params: FittingParams;
  onApplyParams: (next: FittingParams) => void;
  onJumpTo3D: () => void;
  onJumpToBlueprint: () => void;
}

interface ImageAnalysisResult {
  objectName: string;
  detectedCategory: "papercraft" | "hvac_fitting";
  fittingType: FittingType;
  recommendedMethod: string;
  foldComplexity: string;
  fabricationNotes: string;
  papercraftSides?: number;
  papercraftRings?: PapercraftRing[];
  inletWidth?: number;
  inletDepth?: number;
  inletDiameter?: number;
  outletWidth?: number;
  outletDepth?: number;
  outletDiameter?: number;
  height?: number;
  elbowAngle?: number;
  goreCount?: number;
}

export const PapercraftStudio: React.FC<PapercraftStudioProps> = ({
  params,
  onApplyParams,
  onJumpTo3D,
  onJumpToBlueprint,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const meshInputRef = useRef<HTMLInputElement | null>(null);

  // Photo-to-Papercraft state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imagePayload, setImagePayload] = useState<{ base64: string; mimeType: string } | null>(
    null
  );
  const [targetHeight, setTargetHeight] = useState<number>(params.unit === "mm" ? 240 : 10);
  const [styleNote, setStyleNote] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<ImageAnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Direct .OBJ / .STL Mesh Unfolder state
  const [meshStatus, setMeshStatus] = useState<string | null>(null);
  const [meshError, setMeshError] = useState<string | null>(null);

  const handleFileSelected = (file: File) => {
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("Please upload a PNG, JPG, or WebP photo or 3D image.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setPreviewUrl(dataUrl);
      const commaIdx = dataUrl.indexOf(",");
      if (commaIdx > 0) {
        setImagePayload({
          base64: dataUrl.slice(commaIdx + 1),
          mimeType: file.type,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const applyMeshData = (mesh: ImportedMeshData) => {
    const defaultTab = params.unit === "mm" ? 9 : 0.35;
    onApplyParams({
      ...params,
      fittingType: "imported_mesh",
      height: targetHeight,
      seamLockType: "glue_tab",
      seamAllowance: defaultTab,
      gaugeId: "card_110lb",
      materialPreset: "cardstock",
      importedMesh: mesh,
    });
    const unfoldedTris = Math.floor(mesh.normalizedTriangles.length / 9);
    setMeshStatus(
      `Loaded "${mesh.name}" (${unfoldedTris} triangles unfolded from ${mesh.originalFaceCount} original faces). Ready to scrub in 3D or nest on sheets.`
    );
    setMeshError(null);
  };

  const handleMeshFileSelected = async (file: File) => {
    setMeshError(null);
    setMeshStatus(null);
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith(".obj")) {
        const text = await file.text();
        const mesh = parseOBJText(text, file.name);
        applyMeshData(mesh);
      } else if (lower.endsWith(".stl")) {
        const buffer = await file.arrayBuffer();
        const mesh = parseSTLBuffer(buffer, file.name);
        applyMeshData(mesh);
      } else {
        setMeshError("Please upload a Wavefront .OBJ or ASCII/Binary .STL 3D mesh file.");
      }
    } catch (err: unknown) {
      setMeshError(err instanceof Error ? err.message : "Could not parse 3D mesh file.");
    }
  };

  const handleAnalyze = async () => {
    if (!imagePayload) return;
    setAnalyzing(true);
    setError(null);
    setAnalysis(null);

    try {
      const resp = await fetch("/api/analyze-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: imagePayload.base64,
          mimeType: imagePayload.mimeType,
          targetHeight,
          unit: params.unit,
          styleNote: styleNote.trim() || undefined,
        }),
      });
      const data = (await resp.json()) as ImageAnalysisResult & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || "Image analysis failed.");
      }

      setAnalysis(data);

      const next: FittingParams = {
        ...params,
        fittingType: data.fittingType || "papercraft_loft",
        height: data.height && data.height > 0 ? data.height : targetHeight,
        materialPreset: data.detectedCategory === "papercraft" ? "kraft" : "galvanized",
        seamLockType: data.detectedCategory === "papercraft" ? "glue_tab" : params.seamLockType,
      };

      if (data.fittingType === "papercraft_loft") {
        next.papercraftTitle = data.objectName || "Custom Photo Papercraft";
        next.papercraftSides = Math.max(4, Math.min(12, Math.round(data.papercraftSides || 7)));
        if (Array.isArray(data.papercraftRings) && data.papercraftRings.length >= 2) {
          next.papercraftRings = data.papercraftRings;
        }
      } else {
        if (data.inletWidth) next.inletWidth = data.inletWidth;
        if (data.inletDepth) next.inletDepth = data.inletDepth;
        if (data.inletDiameter) next.inletDiameter = data.inletDiameter;
        if (data.outletWidth) next.outletWidth = data.outletWidth;
        if (data.outletDepth) next.outletDepth = data.outletDepth;
        if (data.outletDiameter) next.outletDiameter = data.outletDiameter;
        if (data.elbowAngle) next.elbowAngle = data.elbowAngle;
        if (data.goreCount) next.goreCount = data.goreCount;
      }

      onApplyParams(next);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not analyze uploaded image.");
    } finally {
      setAnalyzing(false);
    }
  };

  const loadStarter = (starter: (typeof PAPERCRAFT_STARTERS)[number]) => {
    const scale = params.unit === "mm" ? 25.4 : 1;
    onApplyParams({
      ...params,
      fittingType: "papercraft_loft",
      materialPreset: starter.materialPreset,
      seamLockType: "glue_tab",
      height: Math.round(starter.height * scale * 10) / 10,
      papercraftTitle: starter.name,
      papercraftSides: starter.sides,
      papercraftRings: starter.rings.map((r) => ({
        ...r,
        y: Math.round(r.y * scale * 10) / 10,
        radiusX: Math.round(r.radiusX * scale * 10) / 10,
        radiusZ: Math.round(r.radiusZ * scale * 10) / 10,
        offsetX: r.offsetX ? Math.round(r.offsetX * scale * 10) / 10 : 0,
        offsetZ: r.offsetZ ? Math.round(r.offsetZ * scale * 10) / 10 : 0,
      })),
    });
  };

  const updateRing = (index: number, patch: Partial<PapercraftRing>) => {
    const rings = params.papercraftRings.map((r, i) => (i === index ? { ...r, ...patch } : r));
    onApplyParams({
      ...params,
      fittingType: "papercraft_loft",
      papercraftRings: rings,
    });
  };

  const addRing = () => {
    const last = params.papercraftRings[params.papercraftRings.length - 1] ?? {
      y: 0,
      radiusX: 3,
      radiusZ: 3,
      twistDeg: 0,
    };
    const step = params.unit === "mm" ? 60 : 2.5;
    onApplyParams({
      ...params,
      fittingType: "papercraft_loft",
      papercraftRings: [
        ...params.papercraftRings,
        {
          y: Number((last.y + step).toFixed(1)),
          radiusX: Math.max(0.5, Number((last.radiusX * 0.85).toFixed(2))),
          radiusZ: Math.max(0.5, Number((last.radiusZ * 0.85).toFixed(2))),
          twistDeg: ((last.twistDeg ?? 0) + 15) % 90,
        },
      ],
    });
  };

  const removeRing = (index: number) => {
    if (params.papercraftRings.length <= 2) return;
    onApplyParams({
      ...params,
      fittingType: "papercraft_loft",
      papercraftRings: params.papercraftRings.filter((_, i) => i !== index),
    });
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#f5f7fa]">
      <div className="max-w-[1220px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 sm:pb-5">
          <div className="max-w-2xl">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Papercraft &amp; 3D Mesh Unfolding Studio
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
              Upload any <span className="font-mono text-slate-800">.OBJ</span> /{" "}
              <span className="font-mono text-slate-800">.STL</span> 3D mesh for automatic
              overlap-free spanning-tree unfolding, convert a reference photo into a faceted loft,
              or sculpt ring profiles manually.
            </p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onJumpTo3D}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 h-10 sm:h-auto px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              3D Studio
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onJumpToBlueprint}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 h-10 sm:h-auto px-3.5 py-2 text-xs font-medium rounded-lg bg-[#1d4ed8] text-white hover:bg-[#1e40af] transition-colors whitespace-nowrap"
            >
              Nest / Export
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Main 2-Column Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Left Column: Direct .OBJ / .STL Unfolder + Photo Vision Analyzer */}
          <div className="lg:col-span-6 space-y-5 sm:space-y-6">
            {/* Card A: Direct .OBJ / .STL 3D Mesh Upload & Spanning-Tree Unfolder */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    1. Direct .OBJ / .STL 3D Mesh Unfolder
                  </h2>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Imports Wavefront OBJ or ASCII/Binary STL files locally, builds an overlap-free
                    hinge spanning tree, and generates tabbed foldable islands.
                  </p>
                </div>
                <Box className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
              </div>

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleMeshFileSelected(file);
                }}
                onClick={() => meshInputRef.current?.click()}
                className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 hover:border-[#1d4ed8] bg-slate-50/70 px-5 py-6 cursor-pointer transition-colors"
              >
                <input
                  ref={meshInputRef}
                  type="file"
                  accept=".obj,.stl"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleMeshFileSelected(file);
                  }}
                />
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 mb-2">
                  <Upload className="w-4 h-4" />
                </div>
                <p className="text-sm font-medium text-slate-800">
                  Drop an .OBJ or .STL 3D model here, or browse
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ideal for low-poly papercraft &amp; architectural massing models (up to 320 faces)
                </p>
              </div>

              {/* 1-Click Sample 3D Polyhedra */}
              <div className="space-y-2">
                <span className="block text-[11px] font-medium text-slate-500">
                  Or unfold a sample 3D polyhedron immediately:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: "geodesic_dome", label: "Geodesic Dome" },
                      { id: "icosahedron", label: "Icosahedron" },
                      { id: "faceted_crystal", label: "Crystal Spire" },
                    ] as const
                  ).map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => applyMeshData(createSamplePolyhedronMesh(sample.id))}
                      className="h-10 sm:h-auto px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-800 hover:border-[#1d4ed8] hover:text-[#1d4ed8] transition-colors whitespace-nowrap"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>

              {meshStatus && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
                  <p className="text-xs text-slate-700 leading-relaxed">{meshStatus}</p>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={onJumpTo3D}
                      className="text-xs font-semibold text-[#1d4ed8] hover:underline"
                    >
                      Unfold in 3D Studio →
                    </button>
                    <button
                      type="button"
                      onClick={onJumpToBlueprint}
                      className="text-xs font-semibold text-slate-700 hover:underline"
                    >
                      Nest Islands on Sheet →
                    </button>
                  </div>
                </div>
              )}

              {meshError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                  {meshError}
                </div>
              )}
            </div>

            {/* Card B: Photo / 3D Image Vision Analyzer */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4 sm:space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  2. Photo or Render to Papercraft Net
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Upload a photo of a vessel, lamp, sculpture, or duct fitting. FoldCraft extracts
                  its cross-sectional silhouette and builds a foldable faceted net.
                </p>
              </div>

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileSelected(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 hover:border-[#1d4ed8] bg-slate-50/70 p-5 sm:p-6 cursor-pointer transition-colors min-h-[148px] sm:min-h-[170px]"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileSelected(file);
                  }}
                />
                {previewUrl ? (
                  <div className="w-full flex flex-col items-center gap-3">
                    <img
                      src={previewUrl}
                      alt="Uploaded reference for papercraft conversion"
                      referrerPolicy="no-referrer"
                      className="max-h-44 rounded-lg object-contain border border-slate-200 bg-white"
                    />
                    <span className="text-xs font-medium text-[#1d4ed8]">
                      Tap or drop another image to replace
                    </span>
                  </div>
                ) : (
                  <div className="text-center space-y-1.5">
                    <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center mx-auto text-slate-600">
                      <ImageUp className="w-4 h-4" />
                    </div>
                    <p className="text-sm font-medium text-slate-800">
                      Tap to take or choose a photo
                    </p>
                    <p className="text-xs text-slate-500">PNG, JPG, or WebP up to 10 MB</p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Target Height ({params.unit})
                  </label>
                  <input
                    type="number"
                    min={params.unit === "mm" ? 50 : 2}
                    max={params.unit === "mm" ? 1200 : 48}
                    value={targetHeight}
                    onChange={(e) => setTargetHeight(Number(e.target.value) || 10)}
                    className="w-full h-11 sm:h-9 px-3 text-base sm:text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Faceting / Craft Preference (optional)
                  </label>
                  <input
                    type="text"
                    value={styleNote}
                    onChange={(e) => setStyleNote(e.target.value)}
                    placeholder="e.g. 6 bold geometric facets, or sleek twisted vase"
                    className="w-full h-11 sm:h-9 px-3 text-base sm:text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1d4ed8]"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={!imagePayload || analyzing}
                onClick={() => void handleAnalyze()}
                className="w-full inline-flex items-center justify-center gap-2 h-11 sm:h-10 px-4 rounded-lg bg-[#1d4ed8] text-white text-sm font-medium hover:bg-[#1e40af] disabled:opacity-45 transition-colors"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Analyzing Silhouette &amp; Generating Net…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Generate Foldable Pattern from Image
                  </>
                )}
              </button>

              {error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                  {error}
                </div>
              )}

              {analysis && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{analysis.objectName}</h3>
                    <span className="text-xs font-mono text-slate-500">
                      {analysis.recommendedMethod} · {analysis.foldComplexity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {analysis.fabricationNotes}
                  </p>
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onJumpTo3D}
                      className="text-xs font-semibold text-[#1d4ed8] hover:underline"
                    >
                      Open in 3D Unfolder →
                    </button>
                    <button
                      type="button"
                      onClick={onJumpToBlueprint}
                      className="text-xs font-semibold text-slate-700 hover:underline"
                    >
                      Nest on Sheet / Export →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Starter Papercraft Templates + Cross-Section Ring Editor */}
          <div className="lg:col-span-6 space-y-5 sm:space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  3. Starter Papercraft Templates
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Load a faceted polyhedral form immediately, then customize its rings or unfold it
                  in 3D.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PAPERCRAFT_STARTERS.map((starter) => {
                  const isActive =
                    params.fittingType === "papercraft_loft" &&
                    params.papercraftTitle === starter.name;
                  return (
                    <button
                      key={starter.id}
                      type="button"
                      onClick={() => loadStarter(starter)}
                      className={`text-left p-3.5 rounded-lg border transition-colors ${
                        isActive
                          ? "border-[#1d4ed8] bg-[#1d4ed8]/5"
                          : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900">{starter.name}</div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                        {starter.sides} facets · {starter.rings.length} rings
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1.5 leading-snug">
                        {starter.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    4. Cross-Section Ring Profile ({params.unit})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Fine-tune each elevation ring&apos;s X/Z radius and twist angle to sculpt the
                    exact flat pattern.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addRing}
                  className="inline-flex items-center gap-1 h-9 sm:h-auto px-3 sm:px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Ring
                </button>
              </div>

              <div className="overflow-x-auto -mx-1 px-1">
                <table className="w-full min-w-[420px] text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] text-slate-500 font-medium">
                      <th className="py-2 pr-2">Ring</th>
                      <th className="py-2 px-1.5">Height (Y)</th>
                      <th className="py-2 px-1.5">Radius X</th>
                      <th className="py-2 px-1.5">Radius Z</th>
                      <th className="py-2 px-1.5">Twist (°)</th>
                      <th className="py-2 pl-1 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {params.papercraftRings.map((ring, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-2 font-mono text-slate-500 tabular-nums">
                          R{idx + 1}
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="number"
                            step={params.unit === "mm" ? 5 : 0.25}
                            value={ring.y}
                            onChange={(e) =>
                              updateRing(idx, { y: parseFloat(e.target.value) || 0 })
                            }
                            className="w-16 h-9 sm:h-7 px-2 text-base sm:text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded text-right"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="number"
                            min={0.2}
                            step={params.unit === "mm" ? 5 : 0.25}
                            value={ring.radiusX}
                            onChange={(e) =>
                              updateRing(idx, {
                                radiusX: Math.max(0.2, parseFloat(e.target.value) || 0.5),
                              })
                            }
                            className="w-16 h-9 sm:h-7 px-2 text-base sm:text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded text-right"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="number"
                            min={0.2}
                            step={params.unit === "mm" ? 5 : 0.25}
                            value={ring.radiusZ}
                            onChange={(e) =>
                              updateRing(idx, {
                                radiusZ: Math.max(0.2, parseFloat(e.target.value) || 0.5),
                              })
                            }
                            className="w-16 h-9 sm:h-7 px-2 text-base sm:text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded text-right"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="number"
                            step={5}
                            value={ring.twistDeg ?? 0}
                            onChange={(e) =>
                              updateRing(idx, { twistDeg: parseFloat(e.target.value) || 0 })
                            }
                            className="w-16 h-9 sm:h-7 px-2 text-base sm:text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded text-right"
                          />
                        </td>
                        <td className="py-1.5 pl-1 text-right">
                          <button
                            type="button"
                            disabled={params.papercraftRings.length <= 2}
                            onClick={() => removeRing(idx)}
                            className="p-2 sm:p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 transition-colors"
                            aria-label={`Remove ring ${idx + 1}`}
                          >
                            <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
