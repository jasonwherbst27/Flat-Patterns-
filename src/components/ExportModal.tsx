import React, { useMemo, useState } from "react";
import { Download, FileCode2, LayoutGrid, Printer, X } from "lucide-react";
import { BuiltFitting, PaperCategory, PrintPaperSize } from "../types/fitting";
import { PAPER_SPECS, SCALE_PRESETS } from "../engine/presets";
import {
  generateNestedSheetDXF,
  generateNestedSheetSVG,
  generatePatternDXF,
  generatePatternSVG,
  triggerFileDownload,
} from "../engine/exporters";
import { nestFittingOnSheets } from "../engine/nester";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  fitting: BuiltFitting;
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
  "US Architectural (ARCH)",
  "US ANSI & Office",
  "ISO Architectural (A-Series)",
  "Sheet Metal & Craft Stock",
];

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  fitting,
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
      return;
    }
    const svg = generatePatternSVG(fitting, opts);
    triggerFileDownload(svg, `${slug}-${Math.round(printScale * 100)}pct.svg`, "image/svg+xml");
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
      return;
    }
    const dxf = generatePatternDXF(fitting, opts);
    triggerFileDownload(dxf, `${slug}-${Math.round(printScale * 100)}pct.dxf`, "application/dxf");
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border-t sm:border border-slate-200 rounded-t-3xl sm:rounded-xl shadow-xl overflow-hidden max-h-[90dvh] flex flex-col pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0 pr-2">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              Export Vector Flat Pattern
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

        <div className="p-4 sm:p-5 space-y-4 sm:space-y-5 overflow-y-auto">
          {/* Export Layout Mode */}
          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setExportScope("nested")}
              className={`inline-flex items-center justify-center gap-1.5 py-2.5 sm:py-1.5 text-xs font-medium rounded-md transition-colors ${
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
              className={`py-2.5 sm:py-1.5 text-xs font-medium rounded-md transition-colors ${
                exportScope === "unpacked"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Unpacked Pattern
            </button>
          </div>

          {/* Architectural Paper / Stock Size */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Architectural Paper / Stock
              </label>
              <select
                value={paperSize}
                onChange={(e) => onPaperSizeChange(e.target.value as PrintPaperSize)}
                className="w-full h-11 sm:h-9 px-2.5 text-base sm:text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                className="w-full h-11 sm:h-9 px-2.5 text-base sm:text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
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

          {/* Live Nesting Metrics */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5 tabular-nums">
            <span className="text-slate-600">
              {exportScope === "nested"
                ? `${nesting.totalSheets} × ${paperSpec.shortLabel} · Yield ${nesting.overallUtilizationPct.toFixed(1)}%`
                : `Envelope ${(fitting.totalBBox2D.width * printScale).toFixed(2)} × ${(fitting.totalBBox2D.height * printScale).toFixed(2)} ${u}`}
            </span>
            <span className="font-mono font-medium text-slate-900">
              Cut: {nesting.totalCutLength.toFixed(1)} {u}
            </span>
          </div>

          {/* Layer Options */}
          <div className="space-y-2.5 sm:space-y-2 pt-1 border-t border-slate-100">
            <span className="block text-xs font-semibold text-slate-700">Vector CAD Layers</span>
            <label className="flex items-center gap-3 text-xs text-slate-700 cursor-pointer py-0.5">
              <input
                type="checkbox"
                checked={includeRollLines}
                onChange={(e) => setIncludeRollLines(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#1d4ed8]"
              />
              Include roll / generator reference lines
            </label>
            <label className="flex items-center gap-3 text-xs text-slate-700 cursor-pointer py-0.5">
              <input
                type="checkbox"
                checked={includeAnnotations}
                onChange={(e) => setIncludeAnnotations(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#1d4ed8]"
              />
              Include part labels, copy indices &amp; bend annotations
            </label>
            <label className="flex items-center gap-3 text-xs text-slate-700 cursor-pointer py-0.5">
              <input
                type="checkbox"
                checked={includeCalibrationBox}
                onChange={(e) => setIncludeCalibrationBox(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#1d4ed8]"
              />
              Include {u === "mm" ? "50 mm" : "1 inch"} print calibration check (SVG)
            </label>
          </div>

          {/* Export Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleSVG}
              className="inline-flex items-center justify-center gap-2 h-11 sm:h-10 px-4 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold hover:bg-[#1e40af] transition-colors"
            >
              <Download className="w-4 h-4" />
              {exportScope === "nested"
                ? `Export ${nesting.totalSheets} Nested SVG`
                : "Download SVG"}
            </button>
            <button
              type="button"
              onClick={handleDXF}
              className="inline-flex items-center justify-center gap-2 h-11 sm:h-10 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
            >
              <FileCode2 className="w-4 h-4" />
              {exportScope === "nested"
                ? `Export ${nesting.totalSheets} Nested DXF`
                : "Download DXF"}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPrintTab();
            }}
            className="w-full inline-flex items-center justify-center gap-2 h-11 sm:h-9 px-4 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Open Full Sheet Nesting &amp; Bend Schedule View
          </button>
        </div>
      </div>
    </div>
  );
};
