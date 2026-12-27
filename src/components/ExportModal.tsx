import React, { useMemo, useState } from "react";
import {
  Box,
  Download,
  FileCode2,
  FileDown,
  FileJson,
  Globe,
  LayoutGrid,
  Loader2,
  Printer,
  X,
} from "lucide-react";
import { BuiltFitting, PaperCategory, PrintPaperSize, SavedPreset } from "../types/fitting";
import { PAPER_SPECS, SCALE_PRESETS } from "../engine/presets";
import {
  downloadStandaloneHtml,
  generateCrochetMarkdown,
  generateNestedSheetDXF,
  generateNestedSheetSVG,
  generatePatternDXF,
  generatePatternSVG,
  serializePresetBundle,
  triggerBinaryDownload,
  triggerFileDownload,
} from "../engine/exporters";
import {
  exportFittingToBinarySTL,
  exportFittingToGLB,
  exportFittingToOBJ,
} from "../engine/export3D";
import { nestFittingOnSheets } from "../engine/nester";
import { ScrubMode } from "./Viewport3D";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  fitting: BuiltFitting;
  scrubMode: ScrubMode;
  scrubValue: number;
  savedPresets: SavedPreset[];
  printScale: number;
  onPrintScaleChange: (s: number) => void;
  paperSize: PrintPaperSize;
  onPaperSizeChange: (paper: PrintPaperSize) => void;
  landscape: boolean;
  nestQuantity: number;
  partSpacing: number;
  allowRotation: boolean;
  onOpenPrintTab: () => void;
}

const PAPER_CATEGORIES: PaperCategory[] = [
  "Standard Fabric Cuts & Bolts",
  "US Architectural (ARCH)",
  "US ANSI & Office",
  "ISO Architectural (A-Series)",
  "Sheet Metal & Craft Stock",
];

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  fitting,
  scrubMode,
  scrubValue,
  savedPresets,
  printScale,
  onPrintScaleChange,
  paperSize,
  onPaperSizeChange,
  landscape,
  nestQuantity,
  partSpacing,
  allowRotation,
  onOpenPrintTab,
}) => {
  const [exportScope, setExportScope] = useState<"nested" | "unpacked">("nested");
  const [includeRollLines, setIncludeRollLines] = useState(true);
  const [includeAnnotations, setIncludeAnnotations] = useState(true);
  const [includeCalibrationBox, setIncludeCalibrationBox] = useState(true);
  const [glbBusy, setGlbBusy] = useState(false);
  const [htmlBusy, setHtmlBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const paperSpec = useMemo(
    () => PAPER_SPECS.find((p) => p.id === paperSize) ?? PAPER_SPECS[3],
    [paperSize]
  );

  const nesting = useMemo(
    () =>
      nestFittingOnSheets(fitting, {
        paper: paperSpec,
        scale: printScale,
        landscape,
        quantity: nestQuantity,
        partSpacing,
        allowRotation,
      }),
    [fitting, paperSpec, printScale, landscape, nestQuantity, partSpacing, allowRotation]
  );

  if (!open) return null;

  const slug = fitting.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const u = fitting.params.unit;
  const currentUnfold = scrubMode === "unfold" ? scrubValue : 0;
  const currentExplode = scrubMode === "explode" ? scrubValue : 0;

  const handleSVG = () => {
    const opts = {
      scale: printScale,
      includeRollLines,
      includeAnnotations,
      includeCalibrationBox,
    };
    if (exportScope === "nested") {
      nesting.sheets.forEach((sheet) => {
        const svg = generateNestedSheetSVG(fitting, nesting, sheet, paperSpec.label, opts);
        triggerFileDownload(
          svg,
          `${slug}-${paperSpec.id}-sheet${sheet.sheetIndex + 1}.svg`,
          "image/svg+xml"
        );
      });
      setStatusMessage(`Exported ${nesting.totalSheets} nested SVG sheet(s).`);
      return;
    }
    const svg = generatePatternSVG(fitting, opts);
    triggerFileDownload(svg, `${slug}-${Math.round(printScale * 100)}pct.svg`, "image/svg+xml");
    setStatusMessage("Exported full-scale SVG pattern.");
  };

  const handleDXF = () => {
    const opts = {
      scale: printScale,
      includeRollLines,
      includeAnnotations,
      includeCalibrationBox: false,
    };
    if (exportScope === "nested") {
      nesting.sheets.forEach((sheet) => {
        const dxf = generateNestedSheetDXF(fitting, nesting, sheet, opts);
        triggerFileDownload(
          dxf,
          `${slug}-${paperSpec.id}-sheet${sheet.sheetIndex + 1}.dxf`,
          "application/dxf"
        );
      });
      setStatusMessage(`Exported ${nesting.totalSheets} nested AutoCAD R12 DXF sheet(s).`);
      return;
    }
    const dxf = generatePatternDXF(fitting, opts);
    triggerFileDownload(dxf, `${slug}-${Math.round(printScale * 100)}pct.dxf`, "application/dxf");
    setStatusMessage("Exported AutoCAD R12 DXF pattern.");
  };

  const handleGLB = async () => {
    setGlbBusy(true);
    setStatusMessage(null);
    try {
      const glb = await exportFittingToGLB(
        fitting,
        fitting.params.materialPreset,
        currentUnfold,
        currentExplode
      );
      triggerBinaryDownload(glb, `${slug}.glb`, "model/gltf-binary");
      setStatusMessage("Exported colored 3D .GLB model ready for GitHub Pages.");
    } catch {
      setStatusMessage("Could not export 3D .GLB model.");
    } finally {
      setGlbBusy(false);
    }
  };

  const handleSTL = () => {
    const stl = exportFittingToBinarySTL(fitting, currentUnfold, currentExplode);
    triggerBinaryDownload(stl, `${slug}.stl`, "model/stl");
    setStatusMessage("Exported binary .STL (mm, Z-up) for 3D printing & GitHub preview.");
  };

  const handleOBJ = () => {
    const obj = exportFittingToOBJ(fitting, currentUnfold, currentExplode);
    triggerFileDownload(obj, `${slug}.obj`, "text/plain;charset=utf-8");
    setStatusMessage("Exported Wavefront .OBJ 3D mesh.");
  };

  const handleMarkdown = () => {
    if (!fitting.crochetPattern) return;
    const md = generateCrochetMarkdown(fitting.crochetPattern, true);
    triggerFileDownload(md, `${slug}-crochet-pattern.md`, "text/markdown;charset=utf-8");
    setStatusMessage("Exported GitHub-Flavored Markdown (.md) crochet pattern.");
  };

  const handlePresetJSON = () => {
    const json = serializePresetBundle(fitting.params, savedPresets);
    triggerFileDownload(json, `${slug}-presets.json`, "application/json");
    setStatusMessage("Exported active settings & saved presets (.json).");
  };

  const handleStandaloneHtml = async () => {
    setHtmlBusy(true);
    setStatusMessage(null);
    const res = await downloadStandaloneHtml();
    setHtmlBusy(false);
    if (res.ok) {
      setStatusMessage("Downloaded self-contained index.html — upload directly to GitHub Pages.");
    } else {
      setStatusMessage(res.error || "Could not generate standalone HTML file.");
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border-t sm:border border-slate-200 rounded-t-3xl sm:rounded-xl shadow-xl overflow-hidden max-h-[92dvh] flex flex-col pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0 pr-2">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              Offline Export Center
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {fitting.title} · {fitting.partCount} {fitting.partCount === 1 ? "part" : "parts"} ·
              K={fitting.params.kFactor.toFixed(2)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 sm:p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors shrink-0"
            aria-label="Close export dialog"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5 overflow-y-auto">
          {statusMessage && (
            <div className="text-xs text-slate-800 bg-slate-100 border border-slate-200 rounded-lg px-3.5 py-2.5">
              {statusMessage}
            </div>
          )}

          {/* Section 1: 2D Vector CAD Fabrication (SVG & DXF) */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                1. 2D Vector Flat Patterns (SVG &amp; DXF)
              </h3>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                Cut: {nesting.totalCutLength.toFixed(1)} {u}
              </span>
            </div>

            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setExportScope("nested")}
                className={`inline-flex items-center justify-center gap-1.5 py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors ${
                  exportScope === "nested"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Nested ({nesting.totalSheets})
              </button>
              <button
                type="button"
                onClick={() => setExportScope("unpacked")}
                className={`py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors ${
                  exportScope === "unpacked"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Unpacked Full-Scale
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Architectural Paper / Stock (incl. Laser 30×20&quot;)
                </label>
                <select
                  value={paperSize}
                  onChange={(e) => onPaperSizeChange(e.target.value as PrintPaperSize)}
                  className="w-full h-10 sm:h-9 px-2.5 text-sm sm:text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                >
                  {PAPER_CATEGORIES.map((cat) => (
                    <optgroup key={cat} label={cat}>
                      {PAPER_SPECS.filter((p) => p.category === cat).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Output Scale
                </label>
                <select
                  value={
                    SCALE_PRESETS.some((p) => Math.abs(p.value - printScale) < 0.001)
                      ? String(printScale)
                      : "custom"
                  }
                  onChange={(e) => {
                    if (e.target.value !== "custom") {
                      onPrintScaleChange(parseFloat(e.target.value));
                    }
                  }}
                  className="w-full h-10 sm:h-9 px-2.5 text-sm sm:text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                >
                  {SCALE_PRESETS.map((preset) => (
                    <option key={preset.label} value={preset.value}>
                      {preset.label}
                    </option>
                  ))}
                  {!SCALE_PRESETS.some((p) => Math.abs(p.value - printScale) < 0.001) && (
                    <option value="custom">Custom ({Math.round(printScale * 100)}%)</option>
                  )}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeRollLines}
                  onChange={(e) => setIncludeRollLines(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#1d4ed8]"
                />
                Roll lines
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAnnotations}
                  onChange={(e) => setIncludeAnnotations(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#1d4ed8]"
                />
                Labels &amp; bends
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCalibrationBox}
                  onChange={(e) => setIncludeCalibrationBox(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#1d4ed8]"
                />
                {u === "mm" ? "50 mm" : "1 in"} check
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleSVG}
                className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold hover:bg-[#1e40af] transition-colors"
              >
                <Download className="w-4 h-4" />
                {exportScope === "nested"
                  ? `Nested SVG (${nesting.totalSheets})`
                  : "Download SVG"}
              </button>
              <button
                type="button"
                onClick={handleDXF}
                className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
              >
                <FileCode2 className="w-4 h-4" />
                {exportScope === "nested"
                  ? `Nested DXF (${nesting.totalSheets})`
                  : "Download DXF"}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPrintTab();
              }}
              className="w-full inline-flex items-center justify-center gap-2 h-9 px-4 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Open Full Sheet Nesting &amp; Print Tiling
            </button>
          </section>

          <hr className="border-slate-100" />

          {/* Section 2: 3D Models (GLB, STL, OBJ) */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              2. 3D Models (GitHub &amp; 3D Printing)
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={glbBusy}
                onClick={() => void handleGLB()}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                {glbBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Box className="w-3.5 h-3.5" />}
                .GLB
              </button>
              <button
                type="button"
                onClick={handleSTL}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors"
              >
                <Box className="w-3.5 h-3.5" />
                .STL
              </button>
              <button
                type="button"
                onClick={handleOBJ}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors"
              >
                <Box className="w-3.5 h-3.5" />
                .OBJ
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Exports the active 3D model with vertex colors &amp; yarn/fabric texture (.GLB) or Z-up millimeter print mesh (.STL).
            </p>
          </section>

          <hr className="border-slate-100" />

          {/* Section 3: Crochet Pattern, Presets & GitHub Pages Self-Contained HTML */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              3. Documents, Presets &amp; GitHub Pages App
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {fitting.crochetPattern && (
                <>
                  <button
                    type="button"
                    onClick={handleMarkdown}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Crochet Pattern (.md)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      window.setTimeout(() => window.print(), 120);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print / Save PDF
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handlePresetJSON}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 transition-colors"
              >
                <FileJson className="w-3.5 h-3.5" />
                Export Presets (.json)
              </button>
              <button
                type="button"
                disabled={htmlBusy}
                onClick={() => void handleStandaloneHtml()}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#0f766e] text-white text-xs font-semibold hover:bg-[#115e59] disabled:opacity-50 transition-colors"
              >
                {htmlBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                Download Standalone HTML
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Standalone <span className="font-mono text-slate-700">index.html</span> bundles the entire FoldCraft studio offline with zero external links — drop straight into a GitHub Pages repo.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
