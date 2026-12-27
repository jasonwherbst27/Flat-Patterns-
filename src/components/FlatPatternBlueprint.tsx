import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  FileCode2,
  Grid3X3,
  LayoutGrid,
  Maximize2,
  Printer,
  RotateCw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { BuiltFitting, PaperCategory, PrintPaperSize } from "../types/fitting";
import { PAPER_SPECS, SCALE_PRESETS, SEAM_LOCK_SPECS, SHEET_GAUGES } from "../engine/presets";
import {
  computePrintTilePlan,
  generateNestedSheetDXF,
  generateNestedSheetSVG,
  generatePatternDXF,
  generatePatternSVG,
  triggerFileDownload,
} from "../engine/exporters";
import { mapPointToNestedSheet, nestFittingOnSheets } from "../engine/nester";
import { CrochetPatternSheet } from "./CrochetPatternSheet";

export type LayoutViewMode = "nested" | "tiled";

interface FlatPatternBlueprintProps {
  fitting: BuiltFitting;
  printScale: number;
  onPrintScaleChange: (scale: number) => void;
  paperSize: PrintPaperSize;
  onPaperSizeChange: (paper: PrintPaperSize) => void;
  landscape: boolean;
  onLandscapeChange: (landscape: boolean) => void;
  layoutMode: LayoutViewMode;
  onLayoutModeChange: (mode: LayoutViewMode) => void;
  nestQuantity: number;
  onNestQuantityChange: (qty: number) => void;
  partSpacing: number;
  onPartSpacingChange: (gap: number) => void;
  allowRotation: boolean;
  onAllowRotationChange: (allow: boolean) => void;
  mode: "blueprint" | "print";
}

const PAPER_CATEGORIES: PaperCategory[] = [
  "Standard Fabric Cuts & Bolts",
  "US Architectural (ARCH)",
  "US ANSI & Office",
  "ISO Architectural (A-Series)",
  "Sheet Metal & Craft Stock",
];

export const FlatPatternBlueprint: React.FC<FlatPatternBlueprintProps> = ({
  fitting,
  printScale,
  onPrintScaleChange,
  paperSize,
  onPaperSizeChange,
  landscape,
  onLandscapeChange,
  layoutMode,
  onLayoutModeChange,
  nestQuantity,
  onNestQuantityChange,
  partSpacing,
  onPartSpacingChange,
  allowRotation,
  onAllowRotationChange,
  mode,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showRollLines, setShowRollLines] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showTileGrid, setShowTileGrid] = useState(true);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [mobileOptionsOpen, setMobileOptionsOpen] = useState(false);
  const [mobileScheduleOpen, setMobileScheduleOpen] = useState(true);
  const [showWrittenCrochet, setShowWrittenCrochet] = useState<boolean>(
    Boolean(fitting.crochetPattern)
  );

  useEffect(() => {
    if (fitting.crochetPattern) {
      setShowWrittenCrochet(true);
    } else {
      setShowWrittenCrochet(false);
    }
  }, [Boolean(fitting.crochetPattern)]);

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  panRef.current = pan;
  zoomRef.current = zoom;

  const draggingRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const pinchRef = useRef<{
    active: boolean;
    startDist: number;
    startZoom: number;
    startMidX: number;
    startMidY: number;
    origPanX: number;
    origPanY: number;
  }>({
    active: false,
    startDist: 0,
    startZoom: 1,
    startMidX: 0,
    startMidY: 0,
    origPanX: 0,
    origPanY: 0,
  });

  const paperSpec = useMemo(
    () => PAPER_SPECS.find((p) => p.id === paperSize) ?? PAPER_SPECS[3],
    [paperSize]
  );

  const tilePlan = useMemo(
    () => computePrintTilePlan(fitting, paperSpec, printScale, landscape),
    [fitting, paperSpec, printScale, landscape]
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

  useEffect(() => {
    if (activeSheetIdx >= nesting.sheets.length) {
      setActiveSheetIdx(0);
    }
  }, [nesting.sheets.length, activeSheetIdx]);

  const activeSheet = nesting.sheets[Math.min(activeSheetIdx, nesting.sheets.length - 1)];

  const bb = fitting.totalBBox2D;
  const pad = Math.max(bb.width, bb.height) * 0.12 + (fitting.params.unit === "mm" ? 20 : 0.8);
  const vbW = Math.max(1, bb.width + pad * 2);
  const vbH = Math.max(1, bb.height + pad * 2);

  const tileModelW = tilePlan.printableW / Math.max(0.02, printScale);
  const tileModelH = tilePlan.printableH / Math.max(0.02, printScale);

  const strokeScale =
    layoutMode === "nested"
      ? Math.max(nesting.sheetW, nesting.sheetH) / 560
      : Math.max(bb.width, bb.height) / 480;

  const unit = fitting.params.unit;
  const gaugeSpec = SHEET_GAUGES.find((g) => g.id === fitting.params.gaugeId) ?? SHEET_GAUGES[1];
  const seamSpec =
    SEAM_LOCK_SPECS.find((s) => s.id === fitting.params.seamLockType) ?? SEAM_LOCK_SPECS[0];

  const handleDownloadSVG = () => {
    const slug = fitting.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (layoutMode === "nested" && activeSheet) {
      const svg = generateNestedSheetSVG(fitting, nesting, activeSheet, paperSpec.label, {
        scale: printScale,
        includeRollLines: showRollLines,
        includeAnnotations: showLabels,
        includeCalibrationBox: true,
      });
      triggerFileDownload(
        svg,
        `${slug}-nested-${paperSpec.id}-sheet${activeSheet.sheetIndex + 1}.svg`,
        "image/svg+xml"
      );
      return;
    }
    const svg = generatePatternSVG(fitting, {
      scale: printScale,
      includeRollLines: showRollLines,
      includeAnnotations: showLabels,
      includeCalibrationBox: true,
    });
    triggerFileDownload(svg, `${slug}-scale-${Math.round(printScale * 100)}pct.svg`, "image/svg+xml");
  };

  const handleDownloadDXF = () => {
    const slug = fitting.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (layoutMode === "nested" && activeSheet) {
      const dxf = generateNestedSheetDXF(fitting, nesting, activeSheet, {
        scale: printScale,
        includeRollLines: showRollLines,
        includeAnnotations: showLabels,
        includeCalibrationBox: false,
      });
      triggerFileDownload(
        dxf,
        `${slug}-nested-${paperSpec.id}-sheet${activeSheet.sheetIndex + 1}.dxf`,
        "application/dxf"
      );
      return;
    }
    const dxf = generatePatternDXF(fitting, {
      scale: printScale,
      includeRollLines: showRollLines,
      includeAnnotations: showLabels,
      includeCalibrationBox: false,
    });
    triggerFileDownload(dxf, `${slug}-scale-${Math.round(printScale * 100)}pct.dxf`, "application/dxf");
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const map = activePointersRef.current;
    map.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (map.size === 1) {
      pinchRef.current.active = false;
      draggingRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origX: panRef.current.x,
        origY: panRef.current.y,
      };
    } else if (map.size === 2) {
      draggingRef.current.active = false;
      const [p1, p2] = Array.from(map.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      pinchRef.current = {
        active: true,
        startDist: Math.max(10, dist),
        startZoom: zoomRef.current,
        startMidX: (p1.x + p2.x) * 0.5,
        startMidY: (p1.y + p2.y) * 0.5,
        origPanX: panRef.current.x,
        origPanY: panRef.current.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const map = activePointersRef.current;
    if (!map.has(e.pointerId)) return;
    map.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (map.size >= 2 && pinchRef.current.active) {
      const [p1, p2] = Array.from(map.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const midX = (p1.x + p2.x) * 0.5;
      const midY = (p1.y + p2.y) * 0.5;
      const nextZoom = Math.max(
        0.35,
        Math.min(6, pinchRef.current.startZoom * (dist / pinchRef.current.startDist))
      );
      setZoom(nextZoom);
      setPan({
        x: pinchRef.current.origPanX + (midX - pinchRef.current.startMidX),
        y: pinchRef.current.origPanY + (midY - pinchRef.current.startMidY),
      });
      return;
    }

    if (!draggingRef.current.active) return;
    const dx = e.clientX - draggingRef.current.startX;
    const dy = e.clientY - draggingRef.current.startY;
    setPan({
      x: draggingRef.current.origX + dx,
      y: draggingRef.current.origY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const map = activePointersRef.current;
    map.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (map.size === 1) {
      pinchRef.current.active = false;
      const [remaining] = Array.from(map.values());
      draggingRef.current = {
        active: true,
        startX: remaining.x,
        startY: remaining.y,
        origX: panRef.current.x,
        origY: panRef.current.y,
      };
    } else if (map.size === 0) {
      pinchRef.current.active = false;
      draggingRef.current.active = false;
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom((z) => Math.max(0.35, Math.min(6, z * factor)));
  };

  const printTiles = useMemo(() => {
    const tiles: Array<{ row: number; col: number; code: string; minX: number; minY: number }> = [];
    for (let r = 0; r < tilePlan.rows; r++) {
      for (let c = 0; c < tilePlan.cols; c++) {
        const rowLetter = String.fromCharCode(65 + (r % 26));
        tiles.push({
          row: r,
          col: c,
          code: `${rowLetter}${c + 1}`,
          minX: bb.minX + c * tileModelW,
          minY: bb.minY + r * tileModelH,
        });
      }
    }
    return tiles;
  }, [tilePlan.rows, tilePlan.cols, bb.minX, bb.minY, tileModelW, tileModelH]);

  const styleForLineKind = (kind: string, sc: number) => {
    if (kind === "cutout") return { stroke: "#dc2626", sw: sc * 1.9, dash: undefined };
    if (kind === "etch") return { stroke: "#0f766e", sw: sc * 0.95, dash: undefined };
    if (kind === "tab") return { stroke: "#334155", sw: sc * 1.4, dash: undefined };
    if (kind === "seam_score")
      return { stroke: "#7c3aed", sw: sc * 1.25, dash: `${sc * 5},${sc * 3}` };
    if (kind === "mountain")
      return { stroke: "#c2410c", sw: sc * 1.35, dash: `${sc * 7},${sc * 4}` };
    if (kind === "valley")
      return {
        stroke: "#1d4ed8",
        sw: sc * 1.35,
        dash: `${sc * 8},${sc * 3},${sc * 2},${sc * 3}`,
      };
    if (kind === "roll")
      return { stroke: "#94a3b8", sw: sc * 0.8, dash: `${sc * 2.5},${sc * 4}` };
    return { stroke: "#0f172a", sw: sc * 1.9, dash: undefined };
  };

  const nestPad = Math.max(nesting.sheetW, nesting.sheetH) * 0.08;
  const printCount = layoutMode === "nested" ? nesting.totalSheets : tilePlan.totalPages;

  return (
    <div className="flex flex-col h-full w-full bg-[#f8fafc]">
      {/* Primary Architectural Paper, Nesting & Export Toolbar */}
      <div className="no-print bg-white border-b border-slate-200 px-3 md:px-5 py-2 md:py-2.5 space-y-2 md:space-y-0">
        <div className="flex flex-wrap items-center justify-between gap-2 md:gap-2.5">
          {/* Always-visible compact row: Mode Toggle + Mobile Options/Print triggers */}
          <div className="flex items-center justify-between w-full md:w-auto gap-2">
            {/* Mode Toggle: Written Crochet Pattern (when crochet) / Sheet Nesting / Tiled Print */}
            <div className="flex items-center p-0.5 bg-slate-100 rounded-lg shrink-0">
              {fitting.crochetPattern && (
                <button
                  type="button"
                  onClick={() => setShowWrittenCrochet(true)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 md:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    showWrittenCrochet
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Crochet Pattern</span>
                  <span className="sm:hidden">Stitches</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowWrittenCrochet(false);
                  onLayoutModeChange("nested");
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 md:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  !showWrittenCrochet && layoutMode === "nested"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sheet Nesting</span>
                <span className="sm:hidden">Nested</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowWrittenCrochet(false);
                  onLayoutModeChange("tiled");
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 md:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  !showWrittenCrochet && layoutMode === "tiled"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tiled Print</span>
                <span className="sm:hidden">Tiled</span>
              </button>
            </div>

            {/* Mobile-only Options & Quick Print buttons */}
            <div className="flex md:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMobileOptionsOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  mobileOptionsOpen
                    ? "bg-slate-900 border-slate-900 text-white"
                    : "bg-slate-50 border-slate-200 text-slate-700"
                }`}
                aria-expanded={mobileOptionsOpen}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Sheet</span>
                {mobileOptionsOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg bg-[#1d4ed8] text-white hover:bg-[#1e40af] transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{printCount}</span>
              </button>
            </div>
          </div>

          {/* Sheet Controls & Export Buttons (collapsible on <md, inline on md+) */}
          <div
            className={`${
              mobileOptionsOpen ? "flex" : "hidden"
            } md:flex flex-wrap items-center justify-between gap-2.5 w-full md:w-auto md:flex-1 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100`}
          >
            <div className="flex flex-wrap items-center gap-2 md:gap-2.5 w-full md:w-auto">
              {/* Architectural Paper & Stock Sheet Picker */}
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <select
                  aria-label="Architectural paper or stock sheet size"
                  value={paperSize}
                  onChange={(e) => onPaperSizeChange(e.target.value as PrintPaperSize)}
                  className="flex-1 sm:flex-initial h-10 md:h-8 px-2.5 text-base md:text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-800 sm:max-w-[235px] focus:outline-none focus:border-[#1d4ed8]"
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
                <button
                  type="button"
                  onClick={() => onLandscapeChange(!landscape)}
                  className="inline-flex items-center gap-1 h-10 md:h-8 px-2.5 text-xs font-medium rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                  title="Toggle portrait/landscape sheet orientation"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  {landscape ? "Landscape" : "Portrait"}
                </button>
              </div>

              {/* Scale Selector */}
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Print scale preset"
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
                  className="h-10 md:h-8 px-2 text-base md:text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-[#1d4ed8]"
                >
                  {SCALE_PRESETS.map((p) => (
                    <option key={p.label} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                  {!SCALE_PRESETS.some((p) => Math.abs(p.value - printScale) < 0.001) && (
                    <option value="custom">Custom ({Math.round(printScale * 100)}%)</option>
                  )}
                </select>
                <input
                  type="number"
                  min={5}
                  max={200}
                  step={5}
                  value={Math.round(printScale * 100)}
                  onChange={(e) => {
                    const pct = Math.max(5, Math.min(200, Number(e.target.value) || 100));
                    onPrintScaleChange(pct / 100);
                  }}
                  aria-label="Custom scale percentage"
                  className="w-16 md:w-14 h-10 md:h-8 px-1.5 text-base md:text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-800 text-right focus:outline-none focus:border-[#1d4ed8]"
                />
                <span className="text-xs text-slate-500">%</span>
              </div>

              {/* Nesting-specific inline controls */}
              {layoutMode === "nested" && (
                <div className="flex flex-wrap items-center gap-2 md:pl-2 md:border-l border-slate-200">
                  <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                    <span>Qty</span>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={nestQuantity}
                      onChange={(e) =>
                        onNestQuantityChange(
                          Math.max(1, Math.min(24, parseInt(e.target.value, 10) || 1))
                        )
                      }
                      className="w-14 md:w-12 h-10 md:h-8 px-1.5 text-base md:text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-right text-slate-900"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                    <span>Gap</span>
                    <input
                      type="number"
                      min={0}
                      max={unit === "mm" ? 50 : 2}
                      step={unit === "mm" ? 2 : 0.125}
                      value={partSpacing}
                      onChange={(e) =>
                        onPartSpacingChange(Math.max(0, parseFloat(e.target.value) || 0))
                      }
                      className="w-16 md:w-14 h-10 md:h-8 px-1.5 text-base md:text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-right text-slate-900"
                    />
                    <span className="font-mono text-[11px] text-slate-400">{unit}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => onAllowRotationChange(!allowRotation)}
                    className={`h-10 md:h-8 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      allowRotation
                        ? "bg-slate-900 text-white"
                        : "border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    Auto-Rotate 90°
                  </button>
                </div>
              )}

              {layoutMode === "tiled" && (
                <button
                  type="button"
                  onClick={() => setShowTileGrid((v) => !v)}
                  className={`h-10 md:h-8 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    showTileGrid
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Tile Grid ({tilePlan.cols}×{tilePlan.rows})
                </button>
              )}
            </div>

            {/* Export & Print Action Buttons */}
            <div className="flex items-center gap-2 w-full md:w-auto">
              <button
                type="button"
                onClick={handleDownloadSVG}
                className="flex-1 md:flex-initial inline-flex items-center justify-center gap-1.5 h-10 md:h-8 px-3 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {layoutMode === "nested" ? `Sheet ${activeSheetIdx + 1} SVG` : "SVG"}
              </button>
              <button
                type="button"
                onClick={handleDownloadDXF}
                className="flex-1 md:flex-initial inline-flex items-center justify-center gap-1.5 h-10 md:h-8 px-3 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                {layoutMode === "nested" ? `Sheet ${activeSheetIdx + 1} DXF` : "DXF"}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="hidden md:inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-medium rounded-md bg-[#1d4ed8] text-white hover:bg-[#1e40af] transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Print {printCount} {printCount === 1 ? "Sheet" : "Sheets"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Written Round-by-Round Amigurumi Crochet Pattern View */}
      {showWrittenCrochet && fitting.crochetPattern ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <CrochetPatternSheet pattern={fitting.crochetPattern} />
        </div>
      ) : (
        <>
      {/* Secondary Sheet-Selector & Yield Strip (when in Sheet Nesting mode) */}
      {layoutMode === "nested" && (
        <div className="no-print flex items-center justify-between gap-2 md:gap-3 px-3 md:px-5 py-1.5 md:py-2 bg-slate-50 border-b border-slate-200 text-xs overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline font-medium text-slate-500 whitespace-nowrap">
              Nested Sheets:
            </span>
            {nesting.sheets.map((sh) => (
              <button
                key={sh.sheetIndex}
                type="button"
                onClick={() => setActiveSheetIdx(sh.sheetIndex)}
                className={`px-2.5 py-1 rounded-md font-mono text-xs transition-colors whitespace-nowrap ${
                  activeSheetIdx === sh.sheetIndex
                    ? "bg-[#1d4ed8] text-white font-semibold"
                    : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                S{sh.sheetIndex + 1} ({sh.utilizationPct.toFixed(0)}%)
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5 md:gap-4 text-slate-600 tabular-nums shrink-0 whitespace-nowrap">
            <span>
              Yield{" "}
              <strong className="font-mono text-slate-900">
                {nesting.overallUtilizationPct.toFixed(0)}%
              </strong>
            </span>
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden sm:inline">
              Scrap:{" "}
              <strong className="font-mono text-slate-700">{nesting.scrapPct.toFixed(1)}%</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Cut{" "}
              <strong className="font-mono text-slate-900">
                {nesting.totalCutLength.toFixed(1)} {unit}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => setShowRollLines((v) => !v)}
              className="hidden md:inline text-slate-600 hover:text-slate-900 underline-offset-2 hover:underline"
            >
              {showRollLines ? "Hide Roll Lines" : "Show Roll Lines"}
            </button>
            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              className="hidden md:inline text-slate-600 hover:text-slate-900 underline-offset-2 hover:underline"
            >
              {showLabels ? "Hide Labels" : "Show Labels"}
            </button>
          </div>
        </div>
      )}

      {/* Oversized Part Notice in Nesting Mode */}
      {layoutMode === "nested" && nesting.oversizedCount > 0 && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-3 md:px-5 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="leading-snug">
              {nesting.oversizedCount}{" "}
              {nesting.oversizedCount === 1 ? "part exceeds" : "parts exceed"}{" "}
              <strong>{paperSpec.shortLabel}</strong> at {Math.round(printScale * 100)}%. Pick a
              larger sheet, lower scale, or switch to Tiled Print.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onLayoutModeChange("tiled")}
            className="font-semibold text-amber-950 underline hover:text-amber-700 whitespace-nowrap"
          >
            Tiled Print →
          </button>
        </div>
      )}

      {/* Main Blueprint Canvas + Right-Hand / Collapsible Bottom Cut & Bend Deduction Rail */}
      <div className="no-print flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <div className="relative flex-1 min-h-[220px] overflow-hidden bg-[#eef2f6]">
          {layoutMode === "nested" && activeSheet ? (
            /* NESTED SHEET VECTOR CANVAS */
            <svg
              className="w-full h-full cursor-grab active:cursor-grabbing touch-none select-none"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              viewBox={`${-nestPad} ${-nestPad} ${nesting.sheetW + nestPad * 2} ${nesting.sheetH + nestPad * 2}`}
              preserveAspectRatio="xMidYMid meet"
            >
              <g
                transform={`translate(${pan.x * strokeScale * 1.4}, ${pan.y * strokeScale * 1.4}) translate(${nesting.sheetW * 0.5}, ${nesting.sheetH * 0.5}) scale(${zoom}) translate(${-nesting.sheetW * 0.5}, ${-nesting.sheetH * 0.5})`}
              >
                {/* Physical Architectural / Stock Sheet Backdrop */}
                <rect
                  x={0}
                  y={0}
                  width={nesting.sheetW}
                  height={nesting.sheetH}
                  fill="#ffffff"
                  stroke="#334155"
                  strokeWidth={strokeScale * 1.6}
                />
                {/* Printable / Usable Margin Boundary */}
                <rect
                  x={nesting.margin}
                  y={nesting.margin}
                  width={nesting.printableW}
                  height={nesting.printableH}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth={strokeScale * 0.9}
                  strokeDasharray={`${strokeScale * 5},${strokeScale * 4}`}
                />

                {/* Architectural Sheet Dimensions Header */}
                <text
                  x={0}
                  y={-strokeScale * 10}
                  fontSize={strokeScale * 12}
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="600"
                  fill="#334155"
                >
                  {paperSpec.label} ({nesting.sheetW.toFixed(1)} × {nesting.sheetH.toFixed(1)}{" "}
                  {unit}) · Sheet {activeSheet.sheetIndex + 1}/{nesting.totalSheets} · Yield{" "}
                  {activeSheet.utilizationPct.toFixed(1)}%
                </text>

                {/* Placed & Rotated Parts */}
                {activeSheet.placements.map((pl) => {
                  const lp = mapPointToNestedSheet(
                    pl.piece.labelPos2D.x,
                    pl.piece.labelPos2D.y,
                    pl,
                    printScale
                  );
                  return (
                    <g key={pl.placementId}>
                      {/* Subtle part footprint box when oversized */}
                      {pl.oversized && (
                        <rect
                          x={pl.x}
                          y={pl.y}
                          width={pl.placedW}
                          height={pl.placedH}
                          fill="rgba(251, 191, 36, 0.12)"
                          stroke="#d97706"
                          strokeWidth={strokeScale * 1.2}
                          strokeDasharray={`${strokeScale * 6},${strokeScale * 4}`}
                        />
                      )}

                      {/* Part filled facets */}
                      {pl.piece.outlinePolygons2D.map((poly, pIdx) => {
                        const pts = poly
                          .map((pt) => {
                            const m = mapPointToNestedSheet(pt.x, pt.y, pl, printScale);
                            return `${m.x},${m.y}`;
                          })
                          .join(" ");
                        const fillCol = pl.piece.outlinePolygonColors2D?.[pIdx];
                        return (
                          <polygon
                            key={pIdx}
                            points={pts}
                            fill={fillCol ?? "#f8fafc"}
                            fillOpacity={fillCol ? 0.86 : 1}
                            stroke="none"
                          />
                        );
                      })}

                      {/* Part vector lines */}
                      {pl.piece.lines2D.map((line, lIdx) => {
                        if (line.kind === "roll" && !showRollLines) return null;
                        const p1 = mapPointToNestedSheet(line.x1, line.y1, pl, printScale);
                        const p2 = mapPointToNestedSheet(line.x2, line.y2, pl, printScale);
                        const st = styleForLineKind(line.kind, strokeScale);
                        return (
                          <line
                            key={lIdx}
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                            stroke={st.stroke}
                            strokeWidth={st.sw}
                            strokeDasharray={st.dash}
                            strokeLinecap="round"
                          />
                        );
                      })}

                      {/* Part Label */}
                      {showLabels && (
                        <g
                          transform={
                            pl.rotationDeg === 90
                              ? `rotate(90 ${lp.x} ${lp.y})`
                              : undefined
                          }
                        >
                          <text
                            x={lp.x}
                            y={lp.y}
                            textAnchor="middle"
                            fontSize={strokeScale * 11}
                            fontFamily="Plus Jakarta Sans, sans-serif"
                            fontWeight="600"
                            fill="#0f172a"
                          >
                            {pl.piece.name}
                            {nestQuantity > 1 ? ` #${pl.copyIndex}` : ""}
                          </text>
                          <text
                            x={lp.x}
                            y={lp.y + strokeScale * 13}
                            textAnchor="middle"
                            fontSize={strokeScale * 8.5}
                            fontFamily="IBM Plex Mono, monospace"
                            fill="#64748b"
                          >
                            {pl.placedW.toFixed(1)}×{pl.placedH.toFixed(1)} {unit}
                            {pl.rotationDeg === 90 ? " · 90°" : ""}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          ) : (
            /* MULTI-PAGE TILED PRINT BLUEPRINT CANVAS */
            <svg
              className="w-full h-full cursor-grab active:cursor-grabbing touch-none select-none"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              viewBox={`${bb.minX - pad} ${bb.minY - pad} ${vbW} ${vbH}`}
              preserveAspectRatio="xMidYMid meet"
            >
              <defs>
                <pattern
                  id="drafting-grid-minor"
                  width={unit === "mm" ? 25 : 1}
                  height={unit === "mm" ? 25 : 1}
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d={`M ${unit === "mm" ? 25 : 1} 0 L 0 0 0 ${unit === "mm" ? 25 : 1}`}
                    fill="none"
                    stroke="#cbd5e1"
                    strokeWidth={strokeScale * 0.45}
                    opacity="0.55"
                  />
                </pattern>
              </defs>

              <g
                transform={`translate(${pan.x * strokeScale * 1.4}, ${pan.y * strokeScale * 1.4}) translate(${bb.minX + bb.width * 0.5}, ${bb.minY + bb.height * 0.5}) scale(${zoom}) translate(${-(bb.minX + bb.width * 0.5)}, ${-(bb.minY + bb.height * 0.5)})`}
              >
                <rect
                  x={bb.minX - pad * 4}
                  y={bb.minY - pad * 4}
                  width={vbW + pad * 8}
                  height={vbH + pad * 8}
                  fill="url(#drafting-grid-minor)"
                />

                {showTileGrid && (
                  <g>
                    {printTiles.map((tile) => (
                      <g key={tile.code}>
                        <rect
                          x={tile.minX}
                          y={tile.minY}
                          width={tileModelW}
                          height={tileModelH}
                          fill="rgba(255,255,255,0.68)"
                          stroke="#2563eb"
                          strokeWidth={strokeScale * 1.1}
                          strokeDasharray={`${strokeScale * 6},${strokeScale * 4}`}
                        />
                        <path
                          d={`M ${tile.minX + tileModelW - strokeScale * 8} ${tile.minY + strokeScale * 8} h ${strokeScale * 6} m ${-strokeScale * 3} ${-strokeScale * 3} v ${strokeScale * 6}`}
                          stroke="#2563eb"
                          strokeWidth={strokeScale * 0.8}
                        />
                        <text
                          x={tile.minX + strokeScale * 10}
                          y={tile.minY + strokeScale * 18}
                          fontSize={strokeScale * 12}
                          fontFamily="IBM Plex Mono, monospace"
                          fontWeight="600"
                          fill="#1d4ed8"
                          opacity="0.82"
                        >
                          {paperSpec.shortLabel} · {tile.code}
                        </text>
                      </g>
                    ))}
                  </g>
                )}

                {fitting.pieces.map((piece) => (
                  <g key={`fill-${piece.id}`}>
                    {piece.outlinePolygons2D.map((poly, idx) => {
                      const fillCol = piece.outlinePolygonColors2D?.[idx];
                      return (
                        <polygon
                          key={idx}
                          points={poly.map((p) => `${p.x},${p.y}`).join(" ")}
                          fill={fillCol ?? "#ffffff"}
                          fillOpacity={fillCol ? 0.86 : 0.92}
                          stroke="none"
                        />
                      );
                    })}
                  </g>
                ))}

                {fitting.pieces.map((piece) => (
                  <g key={`lines-${piece.id}`}>
                    {piece.lines2D.map((line, idx) => {
                      if (line.kind === "roll" && !showRollLines) return null;
                      const st = styleForLineKind(line.kind, strokeScale);
                      return (
                        <line
                          key={idx}
                          x1={line.x1}
                          y1={line.y1}
                          x2={line.x2}
                          y2={line.y2}
                          stroke={st.stroke}
                          strokeWidth={st.sw}
                          strokeDasharray={st.dash}
                          strokeLinecap="round"
                        />
                      );
                    })}

                    {showLabels && (
                      <g>
                        <text
                          x={piece.labelPos2D.x}
                          y={piece.labelPos2D.y}
                          textAnchor="middle"
                          fontSize={strokeScale * 13}
                          fontFamily="Plus Jakarta Sans, sans-serif"
                          fontWeight="600"
                          fill="#0f172a"
                        >
                          {piece.name}
                        </text>
                        <text
                          x={piece.labelPos2D.x}
                          y={piece.labelPos2D.y + strokeScale * 16}
                          textAnchor="middle"
                          fontSize={strokeScale * 10}
                          fontFamily="IBM Plex Mono, monospace"
                          fill="#475569"
                        >
                          {piece.bbox2D.width.toFixed(2)} × {piece.bbox2D.height.toFixed(2)} {unit}
                        </text>
                      </g>
                    )}
                  </g>
                ))}
              </g>
            </svg>
          )}

          {/* Legend & Zoom Controls */}
          <div className="absolute bottom-2.5 sm:bottom-4 left-2.5 sm:left-4 right-2.5 sm:right-4 flex items-end justify-between gap-2 pointer-events-none">
            <div className="pointer-events-auto flex items-center gap-3 bg-white/95 border border-slate-200 rounded-lg px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs text-slate-600 shadow-xs overflow-x-auto no-scrollbar whitespace-nowrap min-w-0">
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span className="w-3.5 sm:w-4 h-0.5 bg-[#0f172a] inline-block" /> Cut
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span className="w-3.5 sm:w-4 border-t-2 border-dashed border-[#c2410c] inline-block" />{" "}
                Mountain
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span className="w-3.5 sm:w-4 border-t-2 border-dotted border-[#1d4ed8] inline-block" />{" "}
                Valley
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span className="w-3.5 sm:w-4 border-t-2 border-dashed border-[#7c3aed] inline-block" />{" "}
                {fitting.params.fittingType.startsWith("sewing_") ? "Stitch Line" : "Lock Score"}
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span className="w-3.5 sm:w-4 h-0.5 bg-[#dc2626] inline-block" /> Cutout
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span className="w-3.5 sm:w-4 h-0.5 bg-[#0f766e] inline-block" />{" "}
                {fitting.params.fittingType.startsWith("sewing_") ? "Grainline / Notch" : "Etch / Grid"}
              </span>
            </div>

            <div className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 bg-white/95 border border-slate-200 rounded-lg p-1 shadow-xs shrink-0">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.35, z / 1.2))}
                className="p-2 sm:p-1.5 rounded hover:bg-slate-100 text-slate-700"
                aria-label="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="font-mono text-xs text-slate-700 px-1 sm:px-1.5 tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(6, z * 1.2))}
                className="p-2 sm:p-1.5 rounded hover:bg-slate-100 text-slate-700"
                aria-label="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="p-2 sm:p-1.5 rounded hover:bg-slate-100 text-slate-700"
                aria-label="Reset zoom"
                title="Reset view"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Dedicated Print, Nesting & K-Factor Bend Deduction Rail (right rail on lg+, collapsible bottom drawer on <lg) */}
        {mode === "print" && (
          <aside className="w-full lg:w-[340px] shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col max-h-[46dvh] lg:max-h-none">
            <button
              type="button"
              onClick={() => setMobileScheduleOpen((v) => !v)}
              className="lg:hidden flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-100 text-left bg-slate-50/70"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  Sheet &amp; Bend Schedule · {nesting.totalSheets}{" "}
                  {nesting.totalSheets === 1 ? "sheet" : "sheets"} (
                  {nesting.overallUtilizationPct.toFixed(0)}% yield)
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1d4ed8] shrink-0">
                {mobileScheduleOpen ? "Hide" : "Show"}
                {mobileScheduleOpen ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </span>
            </button>
            <div
              className={`${
                mobileScheduleOpen ? "block" : "hidden"
              } lg:block overflow-y-auto p-4 lg:p-5 space-y-5 lg:space-y-6`}
            >
            {/* Sheet Nesting & Material Yield Summary */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Architectural Sheet &amp; Nesting Summary
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {paperSpec.label} · {landscape ? "Landscape" : "Portrait"} ·{" "}
                {Math.round(printScale * 100)}% scale
              </p>

              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Stock Sheet Count</span>
                  <span className="font-mono font-semibold text-[#1d4ed8] tabular-nums">
                    {nesting.totalSheets} {nesting.totalSheets === 1 ? "sheet" : "sheets"} (Qty{" "}
                    {nestQuantity})
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Material Yield / Scrap</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {nesting.overallUtilizationPct.toFixed(1)}% / {nesting.scrapPct.toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Total Cut Perimeter</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {nesting.totalCutLength.toFixed(2)} {unit}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Seam Lock Profile</span>
                  <span className="font-medium text-slate-900">{seamSpec.label.split(" (")[0]}</span>
                </div>
              </div>
            </div>

            {/* Quilt Fabric Piece Count by Color OR Gauge & K-Factor Bend Deduction Schedule */}
            {fitting.quiltColorSummary ? (
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900">
                      Piece Count by Fabric Color
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {fitting.quiltColorSummary.paletteLabel}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#1d4ed8] tabular-nums shrink-0">
                    {fitting.quiltColorSummary.totalPieces} pcs
                  </span>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-1.5 px-2 font-medium">Fabric Color</th>
                        <th className="py-1.5 px-2 font-medium text-right">Pieces</th>
                        <th className="py-1.5 px-2 font-medium text-right">Est. 42&quot;</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {fitting.quiltColorSummary.entries.map((entry) => (
                        <tr key={entry.hex}>
                          <td className="py-1.5 px-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-3.5 h-3.5 rounded-xs border border-black/15 shrink-0"
                                style={{ backgroundColor: entry.hex }}
                              />
                              <div className="min-w-0">
                                <div className="font-medium text-slate-800 leading-tight">
                                  {entry.roleLabel}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {entry.blockCount > 0 && `${entry.blockCount} block`}
                                  {entry.blockCount > 0 && entry.sashingAndBorderCount > 0 && " · "}
                                  {entry.sashingAndBorderCount > 0 &&
                                    `${entry.sashingAndBorderCount} border/sash`}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-semibold text-slate-900 tabular-nums">
                            {entry.pieceCount}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-600 tabular-nums">
                            {entry.estYards42Wof.toFixed(2)} yd
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold">
                      <tr>
                        <td className="py-1.5 px-2 text-slate-800">Total Quilt Top</td>
                        <td className="py-1.5 px-2 text-right font-mono text-[#1d4ed8] tabular-nums">
                          {fitting.quiltColorSummary.totalPieces}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-slate-700 tabular-nums">
                          {fitting.quiltColorSummary.entries
                            .reduce((s, e) => s + e.estYards42Wof, 0)
                            .toFixed(2)}{" "}
                          yd
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900">
                    Gauge &amp; Bend Deduction Schedule
                  </h4>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                    {gaugeSpec.label.split(" (")[0]} · t={fitting.materialThickness.toFixed(3)} {unit} ·
                    K={fitting.params.kFactor.toFixed(2)} · R={fitting.params.bendRadius.toFixed(3)}{" "}
                    {unit}
                  </p>
                </div>

                {fitting.bendSchedule.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Smooth rolled fitting — no sharp press-brake bends required.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-1.5 px-2 font-medium">Angle</th>
                          <th className="py-1.5 px-2 font-medium">Qty</th>
                          <th className="py-1.5 px-2 font-medium text-right">BA ({unit})</th>
                          <th className="py-1.5 px-2 font-medium text-right">BD ({unit})</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {fitting.bendSchedule.slice(0, 8).map((row, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 px-2 text-slate-800">
                              {row.angleDeg}°{" "}
                              <span className="font-sans text-[10px] text-slate-400">
                                {row.direction.startsWith("Up") ? "Up" : "Dn"}
                              </span>
                            </td>
                            <td className="py-1.5 px-2 text-slate-600">×{row.bendCount}</td>
                            <td className="py-1.5 px-2 text-right text-slate-700">
                              {row.bendAllowance.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-2 text-right font-semibold text-[#c2410c]">
                              −{row.bendDeduction.toFixed(3)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="flex justify-between text-xs pt-1">
                  <span className="text-slate-500">Cumulative Bend Deduction</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    −{fitting.totalBendDeduction.toFixed(3)} {unit}
                  </span>
                </div>
              </div>
            )}

            {/* Part Cut-List */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Developed Parts ({fitting.pieces.length} × Qty {nestQuantity})
              </h4>
              <div className="space-y-1.5">
                {fitting.pieces.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/70"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 truncate">{p.name}</div>
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {(p.bbox2D.width * printScale).toFixed(2)} ×{" "}
                        {(p.bbox2D.height * printScale).toFixed(2)} {unit}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                      {(p.area * printScale * printScale).toFixed(1)} {unit}²
                    </span>
                  </div>
                ))}
              </div>
            </div>
            </div>
          </aside>
        )}
      </div>
        </>
      )}

      {/* Print-Only Output (renders either Nested Sheets OR Tiled Print Pages cleanly for window.print()) */}
      {!(showWrittenCrochet && fitting.crochetPattern) && (
      <div className="hidden print-only">
        {layoutMode === "nested"
          ? nesting.sheets.map((sheet, idx) => (
              <div
                key={sheet.sheetIndex}
                className={idx < nesting.sheets.length - 1 ? "print-page-break" : ""}
                style={{ width: "100%", padding: "4px 0" }}
              >
                <div className="flex items-center justify-between text-xs font-mono border-b border-black pb-1 mb-2">
                  <span>
                    {fitting.title} — Nested Sheet {sheet.sheetIndex + 1}/{nesting.totalSheets}
                  </span>
                  <span>
                    {paperSpec.label} · Scale {Math.round(printScale * 100)}% · Yield{" "}
                    {sheet.utilizationPct.toFixed(1)}%
                  </span>
                </div>
                <svg
                  width={`${nesting.sheetW}${unit}`}
                  height={`${nesting.sheetH}${unit}`}
                  viewBox={`0 0 ${nesting.sheetW} ${nesting.sheetH}`}
                  style={{ maxWidth: "100%", height: "auto", border: "0.5pt solid #333" }}
                >
                  {sheet.placements.map((pl) => (
                    <g key={pl.placementId}>
                      {pl.piece.lines2D.map((line, lIdx) => {
                        if (line.kind === "roll" && !showRollLines) return null;
                        const p1 = mapPointToNestedSheet(line.x1, line.y1, pl, printScale);
                        const p2 = mapPointToNestedSheet(line.x2, line.y2, pl, printScale);
                        const sw = unit === "mm" ? 0.35 : 0.014;
                        const dash =
                          line.kind === "mountain" || line.kind === "seam_score"
                            ? `${sw * 5},${sw * 3}`
                            : line.kind === "valley"
                              ? `${sw * 6},${sw * 2.5},${sw * 1.5},${sw * 2.5}`
                              : line.kind === "roll"
                                ? `${sw * 1.5},${sw * 3}`
                                : undefined;
                        return (
                          <line
                            key={lIdx}
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                            stroke={line.kind === "cutout" ? "#dc2626" : "#000000"}
                            strokeWidth={line.kind === "cut" ? sw * 1.3 : sw}
                            strokeDasharray={dash}
                          />
                        );
                      })}
                    </g>
                  ))}
                </svg>
              </div>
            ))
          : printTiles.map((tile, idx) => (
              <div
                key={tile.code}
                className={idx < printTiles.length - 1 ? "print-page-break" : ""}
                style={{ width: "100%", padding: "8px 0" }}
              >
                <div className="flex items-center justify-between text-xs font-mono border-b border-black pb-1 mb-2">
                  <span>
                    {fitting.title} — Tile {tile.code} ({idx + 1}/{printTiles.length})
                  </span>
                  <span>
                    Scale: {Math.round(printScale * 100)}% · Paper: {paperSpec.label}
                  </span>
                </div>
                <svg
                  width={`${tilePlan.printableW}${unit}`}
                  height={`${tilePlan.printableH}${unit}`}
                  viewBox={`${tile.minX} ${tile.minY} ${tileModelW} ${tileModelH}`}
                  style={{ maxWidth: "100%", height: "auto", border: "0.5pt dashed #666" }}
                >
                  {fitting.pieces.map((piece) => (
                    <g key={piece.id}>
                      {piece.lines2D.map((line, lIdx) => {
                        if (line.kind === "roll" && !showRollLines) return null;
                        const sw = unit === "mm" ? 0.35 / printScale : 0.015 / printScale;
                        const dash =
                          line.kind === "mountain" || line.kind === "seam_score"
                            ? `${sw * 5},${sw * 3}`
                            : line.kind === "valley"
                              ? `${sw * 6},${sw * 2.5},${sw * 1.5},${sw * 2.5}`
                              : line.kind === "roll"
                                ? `${sw * 1.5},${sw * 3}`
                                : undefined;
                        return (
                          <line
                            key={lIdx}
                            x1={line.x1}
                            y1={line.y1}
                            x2={line.x2}
                            y2={line.y2}
                            stroke={line.kind === "cutout" ? "#dc2626" : "#000000"}
                            strokeWidth={line.kind === "cut" ? sw * 1.4 : sw}
                            strokeDasharray={dash}
                          />
                        );
                      })}
                    </g>
                  ))}
                </svg>
              </div>
            ))}
      </div>
      )}
    </div>
  );
};
