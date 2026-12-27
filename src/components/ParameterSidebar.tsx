import React, { useRef, useState } from "react";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  BabyHatSize,
  BabyHatStyle,
  BabyShoeSize,
  BabyShoeStyle,
  CrochetCharacterId,
  CrochetTerminology,
  CrochetYarnWeight,
  CrossSectionShape,
  DiceColorThemeId,
  DiceShapeId,
  FacadeStyle,
  FittingParams,
  FittingType,
  QuiltBorderCorner,
  QuiltBorderStyle,
  QuiltColorSummary,
  QuiltDesign,
  QuiltPaletteId,
  QuiltSizePreset,
  SavedPreset,
  SeamLockType,
  SheetGaugeId,
  UnitSystem,
} from "../types/fitting";
import {
  BABY_HAT_SIZES,
  BABY_HAT_STYLES,
  BABY_SHOE_SIZES,
  BABY_SHOE_STYLES,
  CROCHET_CHARACTERS,
  CROCHET_YARN_WEIGHTS,
  DICE_COLOR_THEMES,
  DICE_SHAPES,
  DICTATION_EXAMPLES,
  FACADE_STYLES,
  FITTING_CATALOG,
  QUILT_BORDER_STYLES,
  QUILT_DESIGNS,
  QUILT_PALETTES,
  QUILT_SIZE_PRESETS,
  SEAM_LOCK_SPECS,
  SHEET_GAUGES,
} from "../engine/presets";
import { parseOfflineCommand } from "../engine/offlineParser";
import {
  parsePresetBundle,
  serializePresetBundle,
  triggerFileDownload,
} from "../engine/exporters";

interface ParameterSidebarProps {
  params: FittingParams;
  onChange: (next: FittingParams) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  savedPresets: SavedPreset[];
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onLoadPreset: (preset: SavedPreset) => void;
  onImportPresets?: (bundle: {
    activeParams?: Partial<FittingParams>;
    savedPresets?: SavedPreset[];
  }) => void;
  quiltColorSummary?: QuiltColorSummary;
}

function DimensionField({
  label,
  value,
  unit,
  min,
  max,
  step = 0.5,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-slate-600">{label}</label>
        <div className="flex items-center gap-1">
          <input
            type="number"
            value={Number.isFinite(value) ? Number(value.toFixed(2)) : 0}
            min={min}
            max={max}
            step={step}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (Number.isFinite(parsed)) {
                onChange(Math.max(min, Math.min(max, parsed)));
              }
            }}
            className="w-20 h-9 lg:h-7 px-2 text-base lg:text-xs font-mono tabular-nums text-right bg-slate-50 border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
          />
          <span className="text-[11px] font-mono text-slate-400 w-6">{unit}</span>
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, value))}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="drafting-slider w-full"
      />
    </div>
  );
}

export const ParameterSidebar: React.FC<ParameterSidebarProps> = ({
  params,
  onChange,
  collapsed,
  onToggleCollapse,
  mobileOpen = false,
  onMobileClose,
  savedPresets,
  onSavePreset,
  onDeletePreset,
  onLoadPreset,
  onImportPresets,
  quiltColorSummary,
}) => {
  const [commandText, setCommandText] = useState("");
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [showExamples, setShowExamples] = useState(false);
  const [presetName, setPresetName] = useState("");
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const update = (patch: Partial<FittingParams>) => {
    onChange({ ...params, ...patch });
  };

  const handleSelectFittingType = (type: FittingType) => {
    const item = FITTING_CATALOG.find((c) => c.type === type);
    const scaleFactor = params.unit === "mm" ? 25.4 : 1;
    if (!item) {
      update({ fittingType: type });
      return;
    }
    // Scale default inch values if currently in mm
    const d = item.defaults;
    const scaled: Partial<FittingParams> = {
      ...d,
      fittingType: type,
    };
    if (scaleFactor !== 1) {
      const dimKeys: Array<keyof FittingParams> = [
        "inletWidth",
        "inletDepth",
        "inletDiameter",
        "outletWidth",
        "outletDepth",
        "outletDiameter",
        "height",
        "offsetX",
        "offsetY",
        "throatRadius",
        "branchLength",
        "collarLength",
        "seamAllowance",
        "eaveOverhang",
        "quiltBlockSize",
        "quiltSashingWidth",
        "quiltInnerBorderWidth",
        "quiltOuterBorderWidth",
      ];
      for (const k of dimKeys) {
        if (typeof d[k] === "number") {
          (scaled as Record<string, unknown>)[k] = Math.round((d[k] as number) * scaleFactor);
        }
      }
      if (d.papercraftRings) {
        scaled.papercraftRings = d.papercraftRings.map((r) => ({
          ...r,
          y: Math.round(r.y * scaleFactor),
          radiusX: Math.round(r.radiusX * scaleFactor),
          radiusZ: Math.round(r.radiusZ * scaleFactor),
          offsetX: r.offsetX ? Math.round(r.offsetX * scaleFactor) : 0,
          offsetZ: r.offsetZ ? Math.round(r.offsetZ * scaleFactor) : 0,
        }));
      }
    }
    update(scaled);
  };

  const handleUnitChange = (nextUnit: UnitSystem) => {
    if (nextUnit === params.unit) return;
    const f = nextUnit === "mm" ? 25.4 : 1 / 25.4;
    const round = (n: number) =>
      nextUnit === "mm" ? Math.round(n * f) : Math.round(n * f * 100) / 100;
    update({
      unit: nextUnit,
      inletWidth: round(params.inletWidth),
      inletDepth: round(params.inletDepth),
      inletDiameter: round(params.inletDiameter),
      outletWidth: round(params.outletWidth),
      outletDepth: round(params.outletDepth),
      outletDiameter: round(params.outletDiameter),
      height: round(params.height),
      offsetX: round(params.offsetX),
      offsetY: round(params.offsetY),
      throatRadius: round(params.throatRadius),
      branchLength: round(params.branchLength),
      collarLength: round(params.collarLength),
      seamAllowance: round(params.seamAllowance),
      eaveOverhang: round(params.eaveOverhang),
      quiltBlockSize: round(params.quiltBlockSize),
      quiltSashingWidth: round(params.quiltSashingWidth),
      quiltInnerBorderWidth: round(params.quiltInnerBorderWidth),
      quiltOuterBorderWidth: round(params.quiltOuterBorderWidth),
      bendRadius: Math.max(
        nextUnit === "mm" ? 0.2 : 0.01,
        Math.round(params.bendRadius * f * 1000) / 1000
      ),
      papercraftRings: params.papercraftRings.map((r) => ({
        ...r,
        y: round(r.y),
        radiusX: round(r.radiusX),
        radiusZ: round(r.radiusZ),
        offsetX: r.offsetX ? round(r.offsetX) : 0,
        offsetZ: r.offsetZ ? round(r.offsetZ) : 0,
      })),
    });
  };

  // Seamless Inlet / Outlet Shape switching (Square vs Round)
  const handleShapeChange = (end: "inlet" | "outlet", shape: CrossSectionShape) => {
    const nextInlet = end === "inlet" ? shape : params.inletShape;
    const nextOutlet = end === "outlet" ? shape : params.outletShape;

    let nextType: FittingType = params.fittingType;
    if (
      params.fittingType === "square_to_round" ||
      params.fittingType === "rect_taper" ||
      params.fittingType === "round_reducer"
    ) {
      if (nextInlet === "square" && nextOutlet === "square") nextType = "rect_taper";
      else if (nextInlet === "round" && nextOutlet === "round") nextType = "round_reducer";
      else nextType = "square_to_round";
    } else if (params.fittingType === "round_elbow" || params.fittingType === "rect_elbow") {
      nextType = shape === "round" ? "round_elbow" : "rect_elbow";
    }

    update({
      inletShape: nextInlet,
      outletShape: nextOutlet,
      fittingType: nextType,
    });
  };

  const submitCommand = (overrideText?: string) => {
    const prompt = (overrideText ?? commandText).trim();
    if (!prompt) return;
    setParseError(null);
    setParseFeedback(null);

    const { patch, summary } = parseOfflineCommand(prompt, params.unit);
    if (Object.keys(patch).length > 0) {
      onChange({ ...params, ...patch });
    }
    setParseFeedback(summary);
  };

  const handleImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parsePresetBundle(text);
      if (!parsed) {
        setParseError("Could not read FoldCraft JSON preset file.");
        return;
      }
      onImportPresets?.(parsed);
      setParseError(null);
      setParseFeedback(`Imported presets from ${file.name}.`);
    } catch {
      setParseError("Could not import JSON preset file.");
    }
  };

  const u = params.unit;
  const minDim = u === "mm" ? 50 : 2;
  const maxDim = u === "mm" ? 1200 : 48;
  const maxOffset = u === "mm" ? 400 : 16;
  const stepDim = u === "mm" ? 5 : 0.5;
  const stepSeam = u === "mm" ? 1 : 0.125;
  const maxSeam = u === "mm" ? 40 : 2;

  const isTransition =
    params.fittingType === "square_to_round" ||
    params.fittingType === "rect_taper" ||
    params.fittingType === "round_reducer";

  const sidebarContent = (
    <aside
      onClick={(e) => e.stopPropagation()}
      className="no-print w-full lg:w-[336px] shrink-0 max-h-[84dvh] lg:max-h-none lg:h-full bg-white rounded-t-3xl lg:rounded-none border-t lg:border-t-0 lg:border-r border-slate-200 flex flex-col overflow-hidden shadow-2xl lg:shadow-none"
    >
      {/* Mobile Bottom Sheet Drag Handle */}
      <div className="lg:hidden flex justify-center pt-2.5 pb-1 shrink-0">
        <div className="w-10 h-1.5 rounded-full bg-slate-300" />
      </div>

      {/* Sidebar Header */}
      <div className="flex items-center justify-between px-4 py-2.5 lg:py-3 border-b border-slate-200 shrink-0">
        <span className="text-sm lg:text-xs font-semibold text-slate-900">Fitting Parameters</span>
        <div className="flex items-center gap-2">
          {/* Unit Switcher */}
          <div className="flex items-center p-0.5 bg-slate-100 rounded-md">
            {(["in", "mm"] as UnitSystem[]).map((unitOpt) => (
              <button
                key={unitOpt}
                type="button"
                onClick={() => handleUnitChange(unitOpt)}
                className={`min-h-[32px] lg:min-h-0 px-2.5 lg:px-2 py-0.5 text-xs lg:text-[11px] font-mono font-medium rounded transition-colors ${
                  params.unit === unitOpt
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {unitOpt}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onMobileClose}
            className="lg:hidden inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
            aria-label="Close parameters drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 pb-8 lg:pb-4 space-y-6 pb-safe">
        {/* 1. Offline Quick-Command Parser (Zero Audio / Zero Network) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900">Quick Command</h3>
            <button
              type="button"
              onClick={() => setShowExamples((s) => !s)}
              className="text-xs lg:text-[11px] font-medium text-[#1d4ed8] hover:underline py-1"
            >
              {showExamples ? "Hide examples" : "Try an example"}
            </button>
          </div>

          <div className="flex items-start gap-2 lg:gap-1.5">
            <textarea
              rows={2}
              value={commandText}
              onChange={(e) => setCommandText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitCommand();
                }
              }}
              placeholder='e.g. "Bender 10 in UK", "size 5 toddler moccasin", or "12x12 to 8 round 14 tall"'
              className="flex-1 px-3 py-2 text-base lg:text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 resize-none focus:outline-none focus:border-[#1d4ed8]"
            />
            <button
              type="button"
              disabled={!commandText.trim()}
              onClick={() => submitCommand()}
              className="w-11 h-11 lg:w-9 lg:h-9 inline-flex items-center justify-center rounded-lg bg-[#1d4ed8] text-white hover:bg-[#1e40af] disabled:opacity-45 transition-colors shrink-0"
              title="Apply quick command"
              aria-label="Apply quick command"
            >
              <Send className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
            </button>
          </div>

          {parseFeedback && (
            <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-md px-2.5 py-1.5 leading-relaxed">
              {parseFeedback}
            </p>
          )}
          {parseError && (
            <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5 leading-relaxed">
              {parseError}
            </p>
          )}

          {showExamples && (
            <div className="space-y-1 pt-1">
              {DICTATION_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setCommandText(ex);
                    setShowExamples(false);
                    submitCommand(ex);
                  }}
                  className="w-full text-left text-[11px] text-slate-600 hover:text-slate-900 hover:bg-slate-50 px-2 py-1.5 rounded border border-slate-100 transition-colors leading-snug"
                >
                  “{ex}”
                </button>
              ))}
            </div>
          )}
        </section>

        <hr className="border-slate-100" />

        {/* 2. Fitting Type Selector */}
        <section className="space-y-2.5">
          <label htmlFor="fitting-type-select" className="block text-xs font-semibold text-slate-900">
            Fitting Family
          </label>
          <select
            id="fitting-type-select"
            value={params.fittingType}
            onChange={(e) => handleSelectFittingType(e.target.value as FittingType)}
            className="w-full h-9 px-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
          >
            <optgroup label="HVAC Sheet Metal Fittings">
              {FITTING_CATALOG.filter((c) => c.category === "HVAC Sheet Metal").map((item) => (
                <option key={item.type} value={item.type}>
                  {item.label} ({item.method})
                </option>
              ))}
            </optgroup>
            <optgroup label="Sewing &amp; Quilting Patterns">
              {FITTING_CATALOG.filter((c) => c.category === "Sewing & Quilting").map((item) => (
                <option key={item.type} value={item.type}>
                  {item.label} ({item.method})
                </option>
              ))}
            </optgroup>
            <optgroup label="Crochet Characters (Amigurumi)">
              {FITTING_CATALOG.filter((c) => c.category === "Crochet Characters").map((item) => (
                <option key={item.type} value={item.type}>
                  {item.label} ({item.method})
                </option>
              ))}
            </optgroup>
            <optgroup label="Tabletop Gaming Buildings &amp; Terrain">
              {FITTING_CATALOG.filter((c) => c.category === "Tabletop Gaming Terrain").map((item) => (
                <option key={item.type} value={item.type}>
                  {item.label} ({item.method})
                </option>
              ))}
            </optgroup>
            <optgroup label="Papercraft &amp; Polyhedra">
              {FITTING_CATALOG.filter((c) => c.category === "Papercraft & Polyhedra").map((item) => (
                <option key={item.type} value={item.type}>
                  {item.label} ({item.method})
                </option>
              ))}
            </optgroup>
          </select>

          {/* Explicit Inlet / Outlet Shape Toggle (Round vs Square) for Transitions */}
          {isTransition && (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500">Inlet Shape</span>
                <div className="grid grid-cols-2 p-0.5 bg-slate-100 rounded-md">
                  {(["square", "round"] as CrossSectionShape[]).map((sh) => (
                    <button
                      key={sh}
                      type="button"
                      onClick={() => handleShapeChange("inlet", sh)}
                      className={`py-1 text-[11px] font-medium rounded capitalize transition-colors ${
                        params.inletShape === sh
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {sh}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500">Outlet Shape</span>
                <div className="grid grid-cols-2 p-0.5 bg-slate-100 rounded-md">
                  {(["square", "round"] as CrossSectionShape[]).map((sh) => (
                    <button
                      key={sh}
                      type="button"
                      onClick={() => handleShapeChange("outlet", sh)}
                      className={`py-1 text-[11px] font-medium rounded capitalize transition-colors ${
                        params.outletShape === sh
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {sh}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        <hr className="border-slate-100" />

        {/* 3. Parametric Dimension Input Areas */}
        <section className="space-y-3.5">
          <h3 className="text-xs font-semibold text-slate-900">Dimensions ({u})</h3>

          {/* Square-to-Round or Round-to-Square */}
          {params.fittingType === "square_to_round" && (
            <>
              {params.inletShape === "square" ? (
                <>
                  <DimensionField
                    label="Inlet Width (W)"
                    value={params.inletWidth}
                    unit={u}
                    min={u === "mm" ? 50 : 2}
                    max={maxDim}
                    step={stepDim}
                    onChange={(v) => update({ inletWidth: v })}
                  />
                  <DimensionField
                    label="Inlet Depth (D)"
                    value={params.inletDepth}
                    unit={u}
                    min={u === "mm" ? 50 : 2}
                    max={maxDim}
                    step={stepDim}
                    onChange={(v) => update({ inletDepth: v })}
                  />
                  <DimensionField
                    label="Outlet Round Diameter (Ø)"
                    value={params.outletDiameter}
                    unit={u}
                    min={u === "mm" ? 40 : 2}
                    max={maxDim}
                    step={stepDim}
                    onChange={(v) => update({ outletDiameter: v })}
                  />
                </>
              ) : (
                <>
                  <DimensionField
                    label="Inlet Round Diameter (Ø)"
                    value={params.inletDiameter}
                    unit={u}
                    min={u === "mm" ? 40 : 2}
                    max={maxDim}
                    step={stepDim}
                    onChange={(v) => update({ inletDiameter: v })}
                  />
                  <DimensionField
                    label="Outlet Width (W)"
                    value={params.outletWidth}
                    unit={u}
                    min={u === "mm" ? 50 : 2}
                    max={maxDim}
                    step={stepDim}
                    onChange={(v) => update({ outletWidth: v })}
                  />
                  <DimensionField
                    label="Outlet Depth (D)"
                    value={params.outletDepth}
                    unit={u}
                    min={u === "mm" ? 50 : 2}
                    max={maxDim}
                    step={stepDim}
                    onChange={(v) => update({ outletDepth: v })}
                  />
                </>
              )}
              <DimensionField
                label="Transition Height (H)"
                value={params.height}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Centerline Offset X"
                value={params.offsetX}
                unit={u}
                min={-maxOffset}
                max={maxOffset}
                step={stepDim}
                onChange={(v) => update({ offsetX: v })}
              />
              <DimensionField
                label="Centerline Offset Y"
                value={params.offsetY}
                unit={u}
                min={-maxOffset}
                max={maxOffset}
                step={stepDim}
                onChange={(v) => update({ offsetY: v })}
              />
            </>
          )}

          {/* Rectangular Taper */}
          {params.fittingType === "rect_taper" && (
            <>
              <DimensionField
                label="Inlet Width (W1)"
                value={params.inletWidth}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletWidth: v })}
              />
              <DimensionField
                label="Inlet Depth (D1)"
                value={params.inletDepth}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletDepth: v })}
              />
              <DimensionField
                label="Outlet Width (W2)"
                value={params.outletWidth}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ outletWidth: v })}
              />
              <DimensionField
                label="Outlet Depth (D2)"
                value={params.outletDepth}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ outletDepth: v })}
              />
              <DimensionField
                label="Height (H)"
                value={params.height}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Offset X"
                value={params.offsetX}
                unit={u}
                min={-maxOffset}
                max={maxOffset}
                step={stepDim}
                onChange={(v) => update({ offsetX: v })}
              />
              <DimensionField
                label="Offset Y"
                value={params.offsetY}
                unit={u}
                min={-maxOffset}
                max={maxOffset}
                step={stepDim}
                onChange={(v) => update({ offsetY: v })}
              />
            </>
          )}

          {/* Round Cone Reducer */}
          {params.fittingType === "round_reducer" && (
            <>
              <DimensionField
                label="Inlet Diameter (Ø1)"
                value={params.inletDiameter}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletDiameter: v })}
              />
              <DimensionField
                label="Outlet Diameter (Ø2)"
                value={params.outletDiameter}
                unit={u}
                min={u === "mm" ? 40 : 1.5}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ outletDiameter: v })}
              />
              <DimensionField
                label="Cone Height (H)"
                value={params.height}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Eccentric Offset X"
                value={params.offsetX}
                unit={u}
                min={-maxOffset}
                max={maxOffset}
                step={stepDim}
                onChange={(v) => update({ offsetX: v })}
              />
            </>
          )}

          {/* Multi-Gore Round Elbow */}
          {params.fittingType === "round_elbow" && (
            <>
              <DimensionField
                label="Pipe Diameter (Ø)"
                value={params.inletDiameter}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletDiameter: v })}
              />
              <DimensionField
                label="Throat Radius (R)"
                value={params.throatRadius}
                unit={u}
                min={u === "mm" ? 25 : 1}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ throatRadius: v })}
              />
              <DimensionField
                label="Elbow Angle"
                value={params.elbowAngle}
                unit="°"
                min={30}
                max={180}
                step={5}
                onChange={(v) => update({ elbowAngle: v })}
              />
              <DimensionField
                label="Piece / Gore Count"
                value={params.goreCount}
                unit="pcs"
                min={2}
                max={6}
                step={1}
                onChange={(v) => update({ goreCount: Math.round(v) })}
              />
            </>
          )}

          {/* Pipe Tee */}
          {params.fittingType === "pipe_tee" && (
            <>
              <DimensionField
                label="Main Trunk Diameter (Ø)"
                value={params.inletDiameter}
                unit={u}
                min={u === "mm" ? 75 : 3}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletDiameter: v })}
              />
              <DimensionField
                label="Branch Diameter (Ø)"
                value={params.outletDiameter}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={params.inletDiameter}
                step={stepDim}
                onChange={(v) => update({ outletDiameter: v })}
              />
              <DimensionField
                label="Branch Angle"
                value={params.branchAngle}
                unit="°"
                min={45}
                max={90}
                step={5}
                onChange={(v) => update({ branchAngle: v })}
              />
              <DimensionField
                label="Branch Extension"
                value={params.branchLength}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ branchLength: v })}
              />
            </>
          )}

          {/* Rectangular Radius Elbow */}
          {params.fittingType === "rect_elbow" && (
            <>
              <DimensionField
                label="Duct Width (W)"
                value={params.inletWidth}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletWidth: v })}
              />
              <DimensionField
                label="Duct Depth (D)"
                value={params.inletDepth}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletDepth: v })}
              />
              <DimensionField
                label="Inner Throat Radius"
                value={params.throatRadius}
                unit={u}
                min={u === "mm" ? 25 : 1}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ throatRadius: v })}
              />
              <DimensionField
                label="Elbow Sweep Angle"
                value={params.elbowAngle}
                unit="°"
                min={30}
                max={180}
                step={5}
                onChange={(v) => update({ elbowAngle: v })}
              />
            </>
          )}

          {/* Pants / Y-Branch (Breeching) */}
          {params.fittingType === "pants_wye" && (
            <>
              <DimensionField
                label="Main Trunk Diameter"
                value={params.inletDiameter}
                unit={u}
                min={minDim}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletDiameter: v })}
              />
              <DimensionField
                label="Branch Leg Diameter (×2)"
                value={params.outletDiameter}
                unit={u}
                min={minDim}
                max={Math.max(minDim, params.inletDiameter * 0.95)}
                step={stepDim}
                onChange={(v) => update({ outletDiameter: v })}
              />
              <DimensionField
                label="Overall Height"
                value={params.height}
                unit={u}
                min={minDim}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Included Y Spread Angle"
                value={params.branchAngle}
                unit="°"
                min={30}
                max={110}
                step={5}
                onChange={(v) => update({ branchAngle: v })}
              />
            </>
          )}

          {/* Ogee / S-Offset Duct */}
          {params.fittingType === "ogee_offset" && (
            <>
              <DimensionField
                label="Duct Width"
                value={params.inletWidth}
                unit={u}
                min={minDim}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletWidth: v })}
              />
              <DimensionField
                label="Duct Depth"
                value={params.inletDepth}
                unit={u}
                min={minDim}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletDepth: v })}
              />
              <DimensionField
                label="Offset Run Length"
                value={params.height}
                unit={u}
                min={minDim * 2}
                max={maxDim * 1.4}
                step={stepDim}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Lateral S-Shift (ΔX)"
                value={params.offsetX}
                unit={u}
                min={-maxDim * 0.5}
                max={maxDim * 0.5}
                step={stepDim}
                onChange={(v) => update({ offsetX: v })}
              />
            </>
          )}

          {/* 90° Register Boot Transition */}
          {params.fittingType === "register_boot" && (
            <>
              <DimensionField
                label="Register Width"
                value={params.inletWidth}
                unit={u}
                min={minDim}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletWidth: v })}
              />
              <DimensionField
                label="Register Depth"
                value={params.inletDepth}
                unit={u}
                min={minDim}
                max={maxDim * 0.7}
                step={stepDim}
                onChange={(v) => update({ inletDepth: v })}
              />
              <DimensionField
                label="Round Collar Diameter"
                value={params.outletDiameter}
                unit={u}
                min={minDim}
                max={maxDim * 0.7}
                step={stepDim}
                onChange={(v) => update({ outletDiameter: v })}
              />
              <DimensionField
                label="Boot Reach / Height"
                value={params.height}
                unit={u}
                min={minDim * 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Base Collar Depth"
                value={params.collarLength}
                unit={u}
                min={u === "mm" ? 25 : 1}
                max={u === "mm" ? 150 : 6}
                step={stepDim}
                onChange={(v) => update({ collarLength: v })}
              />
            </>
          )}

          {/* Pitched Roof Flashing Jack */}
          {params.fittingType === "roof_flashing" && (
            <>
              <DimensionField
                label="Cone Base Diameter"
                value={params.inletDiameter}
                unit={u}
                min={minDim * 1.5}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ inletDiameter: v })}
              />
              <DimensionField
                label="Top Pipe Diameter"
                value={params.outletDiameter}
                unit={u}
                min={minDim}
                max={Math.max(minDim, params.inletDiameter * 0.85)}
                step={stepDim}
                onChange={(v) => update({ outletDiameter: v })}
              />
              <DimensionField
                label="Storm Collar Height"
                value={params.height}
                unit={u}
                min={minDim}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Roof Pitch (Rise / 12)"
                value={params.roofPitch}
                unit=":12"
                min={0}
                max={16}
                step={1}
                onChange={(v) => update({ roofPitch: v })}
              />
            </>
          )}

          {/* Pyramidal Canopy Exhaust Hood */}
          {params.fittingType === "exhaust_hood" && (
            <>
              <DimensionField
                label="Canopy Width"
                value={params.inletWidth}
                unit={u}
                min={minDim * 2}
                max={maxDim * 1.5}
                step={stepDim}
                onChange={(v) => update({ inletWidth: v })}
              />
              <DimensionField
                label="Canopy Depth"
                value={params.inletDepth}
                unit={u}
                min={minDim * 2}
                max={maxDim * 1.2}
                step={stepDim}
                onChange={(v) => update({ inletDepth: v })}
              />
              <DimensionField
                label="Exhaust Collar Width"
                value={params.outletWidth}
                unit={u}
                min={minDim}
                max={Math.max(minDim, params.inletWidth * 0.8)}
                step={stepDim}
                onChange={(v) => update({ outletWidth: v })}
              />
              <DimensionField
                label="Exhaust Collar Depth"
                value={params.outletDepth}
                unit={u}
                min={minDim}
                max={Math.max(minDim, params.inletDepth * 0.8)}
                step={stepDim}
                onChange={(v) => update({ outletDepth: v })}
              />
              <DimensionField
                label="Canopy Rise Height"
                value={params.height}
                unit={u}
                min={minDim}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Collar Back Offset (ΔZ)"
                value={params.offsetY}
                unit={u}
                min={-params.inletDepth * 0.35}
                max={params.inletDepth * 0.35}
                step={stepDim}
                onChange={(v) => update({ offsetY: v })}
              />
            </>
          )}

          {/* Tabletop Gaming: Medieval Gable Cottage */}
          {params.fittingType === "tabletop_cottage" && (
            <>
              <DimensionField
                label="Footprint Width"
                value={params.inletWidth}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={u === "mm" ? 400 : 16}
                step={u === "mm" ? 5 : 0.25}
                onChange={(v) => update({ inletWidth: v })}
              />
              <DimensionField
                label="Footprint Depth"
                value={params.inletDepth}
                unit={u}
                min={u === "mm" ? 40 : 2}
                max={u === "mm" ? 320 : 12}
                step={u === "mm" ? 5 : 0.25}
                onChange={(v) => update({ inletDepth: v })}
              />
              <DimensionField
                label="Wall Height"
                value={params.height}
                unit={u}
                min={u === "mm" ? 35 : 1.5}
                max={u === "mm" ? 200 : 8}
                step={u === "mm" ? 5 : 0.25}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Roof Pitch (Rise / 12)"
                value={params.roofPitch}
                unit=":12"
                min={3}
                max={16}
                step={1}
                onChange={(v) => update({ roofPitch: v })}
              />
              <DimensionField
                label="Eave Overhang"
                value={params.eaveOverhang}
                unit={u}
                min={0}
                max={u === "mm" ? 25 : 1.0}
                step={u === "mm" ? 2 : 0.1}
                onChange={(v) => update({ eaveOverhang: v })}
              />
            </>
          )}

          {/* Tabletop Gaming: Castle Watchtower & Spire */}
          {params.fittingType === "tabletop_tower" && (
            <>
              <DimensionField
                label="Tower Diameter"
                value={params.inletDiameter}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={u === "mm" ? 260 : 10}
                step={u === "mm" ? 5 : 0.2}
                onChange={(v) => update({ inletDiameter: v })}
              />
              <DimensionField
                label="Tower Wall Height"
                value={params.height}
                unit={u}
                min={u === "mm" ? 60 : 2.5}
                max={u === "mm" ? 360 : 14}
                step={u === "mm" ? 5 : 0.25}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Tower Sides (6=Hex, 8=Oct)"
                value={params.papercraftSides}
                unit="sides"
                min={6}
                max={12}
                step={1}
                onChange={(v) => update({ papercraftSides: Math.round(v) })}
              />
              <DimensionField
                label="Spire Steepness"
                value={params.roofPitch}
                unit=":12"
                min={6}
                max={20}
                step={1}
                onChange={(v) => update({ roofPitch: v })}
              />
            </>
          )}

          {/* Tabletop Gaming: Sci-Fi Armored Bunker */}
          {params.fittingType === "tabletop_bunker" && (
            <>
              <DimensionField
                label="Base Width"
                value={params.inletWidth}
                unit={u}
                min={u === "mm" ? 60 : 2.5}
                max={u === "mm" ? 360 : 14}
                step={u === "mm" ? 5 : 0.25}
                onChange={(v) => update({ inletWidth: v })}
              />
              <DimensionField
                label="Base Depth"
                value={params.inletDepth}
                unit={u}
                min={u === "mm" ? 60 : 2.5}
                max={u === "mm" ? 360 : 14}
                step={u === "mm" ? 5 : 0.25}
                onChange={(v) => update({ inletDepth: v })}
              />
              <DimensionField
                label="Bunker Height"
                value={params.height}
                unit={u}
                min={u === "mm" ? 35 : 1.5}
                max={u === "mm" ? 180 : 7}
                step={u === "mm" ? 5 : 0.2}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Sloped Armor Batter"
                value={params.offsetX}
                unit={u}
                min={u === "mm" ? 6 : 0.25}
                max={u === "mm" ? 40 : 1.5}
                step={u === "mm" ? 2 : 0.1}
                onChange={(v) => update({ offsetX: v })}
              />
            </>
          )}

          {/* Tabletop Gaming: Modular Dungeon Stairs */}
          {params.fittingType === "tabletop_stairs" && (
            <>
              <DimensionField
                label="Stair Width"
                value={params.inletWidth}
                unit={u}
                min={u === "mm" ? 40 : 1.5}
                max={u === "mm" ? 200 : 8}
                step={u === "mm" ? 5 : 0.25}
                onChange={(v) => update({ inletWidth: v })}
              />
              <DimensionField
                label="Total Run Length"
                value={params.inletDepth}
                unit={u}
                min={u === "mm" ? 60 : 2.5}
                max={u === "mm" ? 300 : 12}
                step={u === "mm" ? 5 : 0.25}
                onChange={(v) => update({ inletDepth: v })}
              />
              <DimensionField
                label="Total Rise Height"
                value={params.height}
                unit={u}
                min={u === "mm" ? 30 : 1.25}
                max={u === "mm" ? 160 : 6}
                step={u === "mm" ? 5 : 0.25}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Step Count"
                value={params.stepCount}
                unit="steps"
                min={3}
                max={8}
                step={1}
                onChange={(v) => update({ stepCount: Math.round(v) })}
              />
            </>
          )}

          {/* Shared Tabletop Gaming Details (Etch Style, Grid, Cutouts, Lift-Off Roof) */}
          {params.fittingType.startsWith("tabletop_") && (
            <div className="pt-2 space-y-2.5 border-t border-slate-100">
              <div className="space-y-1">
                <label htmlFor="facade-style-select" className="block text-xs font-medium text-slate-600">
                  Facade Etch Linework (ETCH Layer)
                </label>
                <select
                  id="facade-style-select"
                  value={params.facadeStyle}
                  onChange={(e) => update({ facadeStyle: e.target.value as FacadeStyle })}
                  className="w-full h-8 px-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                >
                  {FACADE_STYLES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 text-xs text-slate-700">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.includeOpenings}
                    onChange={(e) => update({ includeOpenings: e.target.checked })}
                    className="rounded border-slate-300 text-[#1d4ed8] focus:ring-[#1d4ed8]"
                  />
                  <span>Door / window / hatch cutouts (CUTOUT)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.tabletopGrid}
                    onChange={(e) => update({ tabletopGrid: e.target.checked })}
                    className="rounded border-slate-300 text-[#1d4ed8] focus:ring-[#1d4ed8]"
                  />
                  <span>Etch {u === "mm" ? "25 mm" : '1"'} tactical floor grid</span>
                </label>

                {params.fittingType !== "tabletop_stairs" && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={params.removableRoof}
                      onChange={(e) => update({ removableRoof: e.target.checked })}
                      className="rounded border-slate-300 text-[#1d4ed8] focus:ring-[#1d4ed8]"
                    />
                    <span>Lift-off roof (playable interior)</span>
                  </label>
                )}
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Tip: In the <span className="font-semibold text-slate-700">2D Flat Pattern</span> tab,
                pick <strong>28mm</strong>, <strong>32mm</strong>, <strong>15mm</strong>,{" "}
                <strong>HO</strong>, or <strong>N</strong> scale presets before printing or nesting.
              </p>
            </div>
          )}

          {/* Sewing: Baby & Toddler Shoes */}
          {params.fittingType === "sewing_baby_shoe" && (
            <div className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="baby-shoe-size" className="block text-xs font-medium text-slate-600">
                  US Baby / Toddler Size
                </label>
                <select
                  id="baby-shoe-size"
                  value={params.babyShoeSize}
                  onChange={(e) => {
                    const sizeId = e.target.value as BabyShoeSize;
                    const spec = BABY_SHOE_SIZES.find((s) => s.id === sizeId);
                    const f = u === "mm" ? 25.4 : 1;
                    const r = (n: number) =>
                      u === "mm" ? Math.round(n * f) : Math.round(n * 100) / 100;
                    if (spec) {
                      update({
                        babyShoeSize: sizeId,
                        inletDepth: r(spec.soleLengthIn),
                        inletWidth: r(spec.soleWidthIn),
                        height: r(spec.ankleHeightIn),
                      });
                    } else {
                      update({ babyShoeSize: sizeId });
                    }
                  }}
                  className="w-full h-10 lg:h-8 px-2.5 text-base lg:text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                >
                  {BABY_SHOE_SIZES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="baby-shoe-style" className="block text-xs font-medium text-slate-600">
                  Shoe Style
                </label>
                <select
                  id="baby-shoe-style"
                  value={params.babyShoeStyle}
                  onChange={(e) => update({ babyShoeStyle: e.target.value as BabyShoeStyle })}
                  className="w-full h-10 lg:h-8 px-2.5 text-base lg:text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                >
                  {BABY_SHOE_STYLES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 leading-snug">
                  {BABY_SHOE_STYLES.find((st) => st.id === params.babyShoeStyle)?.description}
                </p>
              </div>

              <DimensionField
                label="Sole Length (Heel-to-Toe)"
                value={params.inletDepth}
                unit={u}
                min={u === "mm" ? 75 : 3.0}
                max={u === "mm" ? 210 : 8.25}
                step={u === "mm" ? 2 : 0.1}
                onChange={(v) => update({ inletDepth: v })}
              />
              <DimensionField
                label="Forefoot Sole Width"
                value={params.inletWidth}
                unit={u}
                min={u === "mm" ? 38 : 1.5}
                max={u === "mm" ? 95 : 3.75}
                step={u === "mm" ? 1 : 0.05}
                onChange={(v) => update({ inletWidth: v })}
              />
              <DimensionField
                label="Ankle Collar Height"
                value={params.height}
                unit={u}
                min={u === "mm" ? 32 : 1.25}
                max={u === "mm" ? 110 : 4.25}
                step={u === "mm" ? 2 : 0.1}
                onChange={(v) => update({ height: v })}
              />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Drafted at 100% scale with center-toe/heel notches and grainline arrows. Print on US
                Letter or Laser 30×20&quot; and cut mirrored pairs.
              </p>
            </div>
          )}

          {/* Sewing: Baby & Toddler Hats */}
          {params.fittingType === "sewing_baby_hat" && (
            <div className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="baby-hat-size" className="block text-xs font-medium text-slate-600">
                  Age / Head Circumference Size
                </label>
                <select
                  id="baby-hat-size"
                  value={params.babyHatSize}
                  onChange={(e) => {
                    const sizeId = e.target.value as BabyHatSize;
                    const spec = BABY_HAT_SIZES.find((s) => s.id === sizeId);
                    const f = u === "mm" ? 25.4 : 1;
                    const r = (n: number) =>
                      u === "mm" ? Math.round(n * f) : Math.round(n * 100) / 100;
                    if (spec) {
                      update({
                        babyHatSize: sizeId,
                        inletDiameter: r(spec.headCircIn),
                        height: r(spec.crownHeightIn),
                        eaveOverhang: r(spec.brimWidthIn),
                      });
                    } else {
                      update({ babyHatSize: sizeId });
                    }
                  }}
                  className="w-full h-10 lg:h-8 px-2.5 text-base lg:text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                >
                  {BABY_HAT_SIZES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="baby-hat-style" className="block text-xs font-medium text-slate-600">
                  Hat Style
                </label>
                <select
                  id="baby-hat-style"
                  value={params.babyHatStyle}
                  onChange={(e) => update({ babyHatStyle: e.target.value as BabyHatStyle })}
                  className="w-full h-10 lg:h-8 px-2.5 text-base lg:text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                >
                  {BABY_HAT_STYLES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 leading-snug">
                  {BABY_HAT_STYLES.find((st) => st.id === params.babyHatStyle)?.description}
                </p>
              </div>

              <DimensionField
                label="Head Circumference"
                value={params.inletDiameter}
                unit={u}
                min={u === "mm" ? 300 : 12}
                max={u === "mm" ? 580 : 23}
                step={u === "mm" ? 5 : 0.25}
                onChange={(v) => update({ inletDiameter: v })}
              />
              <DimensionField
                label="Crown Height / Depth"
                value={params.height}
                unit={u}
                min={u === "mm" ? 95 : 3.75}
                max={u === "mm" ? 230 : 9.0}
                step={u === "mm" ? 5 : 0.2}
                onChange={(v) => update({ height: v })}
              />

              {params.babyHatStyle !== "beanie_6panel" && (
                <DimensionField
                  label={
                    params.babyHatStyle === "pixie_bonnet"
                      ? "Face Trim Band Width"
                      : params.babyHatStyle === "pilot_earflap"
                        ? "Front Visor Depth"
                        : "Sun Brim Width"
                  }
                  value={params.eaveOverhang}
                  unit={u}
                  min={u === "mm" ? 25 : 1.0}
                  max={u === "mm" ? 115 : 4.5}
                  step={u === "mm" ? 3 : 0.125}
                  onChange={(v) => update({ eaveOverhang: v })}
                />
              )}

              {(params.babyHatStyle === "beanie_6panel" ||
                params.babyHatStyle === "pilot_earflap") && (
                <DimensionField
                  label="Crown Gore Panels"
                  value={params.papercraftSides}
                  unit="pcs"
                  min={4}
                  max={8}
                  step={1}
                  onChange={(v) => update({ papercraftSides: Math.round(v) })}
                />
              )}

              {params.babyHatStyle !== "beanie_6panel" && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={params.includeChinTies}
                    onChange={(e) => update({ includeChinTies: e.target.checked })}
                    className="rounded border-slate-300 text-[#1d4ed8] focus:ring-[#1d4ed8]"
                  />
                  <span>Include matching chin-tie straps</span>
                </label>
              )}
            </div>
          )}

          {/* Sewing & Quilting: Quilt Designer & Border Studio */}
          {params.fittingType === "sewing_quilt" && (() => {
            const hasInnerBorder =
              params.quiltBorderStyle === "double" ||
              params.quiltBorderStyle === "cornerstone_frame" ||
              params.quiltBorderStyle === "triple_piano" ||
              params.quiltBorderStyle === "checkerboard" ||
              params.quiltBorderStyle === "sawtooth_border";
            const hasOuterBorder = params.quiltBorderStyle !== "none";
            const centerW =
              params.quiltCols * params.quiltBlockSize +
              Math.max(0, params.quiltCols - 1) * params.quiltSashingWidth;
            const centerH =
              params.quiltRows * params.quiltBlockSize +
              Math.max(0, params.quiltRows - 1) * params.quiltSashingWidth;
            const borderTotal =
              (hasInnerBorder ? params.quiltInnerBorderWidth * 2 : 0) +
              (hasOuterBorder ? params.quiltOuterBorderWidth * 2 : 0);
            const totalW = centerW + borderTotal;
            const totalH = centerH + borderTotal;
            const areaSqIn =
              u === "mm" ? (totalW / 25.4) * (totalH / 25.4) : totalW * totalH;
            const estTopYards = Math.max(0.5, (areaSqIn * 1.25) / (42 * 36));
            const estBackYards = Math.max(0.75, ((areaSqIn * 1.18) / (42 * 36)));

            return (
              <div className="space-y-3.5">
                <div className="space-y-1">
                  <label htmlFor="quilt-size-preset" className="block text-xs font-medium text-slate-600">
                    Quilt Size Preset
                  </label>
                  <select
                    id="quilt-size-preset"
                    value={params.quiltSizePreset}
                    onChange={(e) => {
                      const presetId = e.target.value as QuiltSizePreset;
                      const spec = QUILT_SIZE_PRESETS.find((s) => s.id === presetId);
                      const f = u === "mm" ? 25.4 : 1;
                      const r = (n: number) =>
                        u === "mm" ? Math.round(n * f) : Math.round(n * 100) / 100;
                      if (spec) {
                        update({
                          quiltSizePreset: presetId,
                          quiltCols: spec.cols,
                          quiltRows: spec.rows,
                          quiltBlockSize: r(spec.blockSizeIn),
                          quiltSashingWidth: r(spec.sashingIn),
                          quiltInnerBorderWidth: r(spec.innerBorderIn),
                          quiltOuterBorderWidth: r(spec.outerBorderIn),
                        });
                      } else {
                        update({ quiltSizePreset: presetId });
                      }
                    }}
                    className="w-full h-10 lg:h-8 px-2.5 text-base lg:text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                  >
                    {QUILT_SIZE_PRESETS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="quilt-design-select" className="block text-xs font-medium text-slate-600">
                    Block Pattern Design
                  </label>
                  <select
                    id="quilt-design-select"
                    value={params.quiltDesign}
                    onChange={(e) => update({ quiltDesign: e.target.value as QuiltDesign })}
                    className="w-full h-10 lg:h-8 px-2.5 text-base lg:text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                  >
                    <optgroup label="Traditional &amp; Modern Blocks">
                      {QUILT_DESIGNS.filter((d) => d.group === "Traditional & Modern").map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Sacred Geometry">
                      {QUILT_DESIGNS.filter((d) => d.group === "Sacred Geometry").map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    {QUILT_DESIGNS.find((d) => d.id === params.quiltDesign)?.description}
                  </p>
                </div>

                {/* Block Grid Layout & Block Size (Adjustable 1–12 cols/rows & custom block size) */}
                <div className="rounded-lg bg-slate-50/90 border border-slate-200/80 p-2.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Block Grid &amp; Size
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {params.quiltCols} × {params.quiltRows} = {params.quiltCols * params.quiltRows}{" "}
                      {params.quiltCols * params.quiltRows === 1 ? "block" : "blocks"}
                    </span>
                  </div>

                  {/* Block Columns & Block Rows side-by-side steppers */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label htmlFor="quilt-cols-input" className="block text-[11px] font-medium text-slate-600">
                        Block Columns
                      </label>
                      <div className="flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
                        <button
                          type="button"
                          aria-label="Decrease block columns"
                          disabled={params.quiltCols <= 1}
                          onClick={() => update({ quiltCols: Math.max(1, params.quiltCols - 1) })}
                          className="w-7 h-8 lg:h-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent text-sm font-medium border-r border-slate-200"
                        >
                          −
                        </button>
                        <input
                          id="quilt-cols-input"
                          type="number"
                          min={1}
                          max={12}
                          step={1}
                          value={params.quiltCols}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            if (!Number.isNaN(v)) {
                              update({ quiltCols: Math.max(1, Math.min(12, v)) });
                            }
                          }}
                          className="w-full h-8 lg:h-7 text-center font-mono text-xs font-semibold text-slate-900 focus:outline-none tabular-nums"
                        />
                        <button
                          type="button"
                          aria-label="Increase block columns"
                          disabled={params.quiltCols >= 12}
                          onClick={() => update({ quiltCols: Math.min(12, params.quiltCols + 1) })}
                          className="w-7 h-8 lg:h-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent text-sm font-medium border-l border-slate-200"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="quilt-rows-input" className="block text-[11px] font-medium text-slate-600">
                        Block Rows
                      </label>
                      <div className="flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
                        <button
                          type="button"
                          aria-label="Decrease block rows"
                          disabled={params.quiltRows <= 1}
                          onClick={() => update({ quiltRows: Math.max(1, params.quiltRows - 1) })}
                          className="w-7 h-8 lg:h-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent text-sm font-medium border-r border-slate-200"
                        >
                          −
                        </button>
                        <input
                          id="quilt-rows-input"
                          type="number"
                          min={1}
                          max={12}
                          step={1}
                          value={params.quiltRows}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            if (!Number.isNaN(v)) {
                              update({ quiltRows: Math.max(1, Math.min(12, v)) });
                            }
                          }}
                          className="w-full h-8 lg:h-7 text-center font-mono text-xs font-semibold text-slate-900 focus:outline-none tabular-nums"
                        />
                        <button
                          type="button"
                          aria-label="Increase block rows"
                          disabled={params.quiltRows >= 12}
                          onClick={() => update({ quiltRows: Math.min(12, params.quiltRows + 1) })}
                          className="w-7 h-8 lg:h-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent text-sm font-medium border-l border-slate-200"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Finished Block Size slider + quick standard quilt block sizes */}
                  <div className="space-y-1.5">
                    <DimensionField
                      label="Finished Block Size"
                      value={params.quiltBlockSize}
                      unit={u}
                      min={u === "mm" ? 50 : 2}
                      max={u === "mm" ? 760 : 30}
                      step={u === "mm" ? 5 : 0.5}
                      onChange={(v) => update({ quiltBlockSize: v })}
                    />
                    <div className="grid grid-cols-6 gap-1">
                      {(u === "mm" ? [100, 150, 200, 250, 300, 400] : [4, 6, 8, 10, 12, 16]).map((sz) => {
                        const active = Math.abs(params.quiltBlockSize - sz) < 0.01;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => update({ quiltBlockSize: sz })}
                            className={`py-1 text-[10px] font-mono font-medium rounded border transition-colors tabular-nums ${
                              active
                                ? "border-[#1d4ed8] bg-[#1d4ed8] text-white"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {u === "mm" ? `${sz}` : `${sz}"`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Curated Multi-Fabric Color Palettes */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-600">Fabric Colorway</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {QUILT_PALETTES.map((pal) => {
                      const active = params.quiltPalette === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => update({ quiltPalette: pal.id as QuiltPaletteId })}
                          className={`text-left px-2 py-1.5 rounded-md border transition-colors ${
                            active
                              ? "border-[#1d4ed8] bg-blue-50/60 text-slate-900"
                              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center gap-0.5 mb-1">
                            {[pal.primary, pal.secondary, pal.accent, pal.outerBorder, pal.background].map(
                              (hex, idx) => (
                                <span
                                  key={idx}
                                  className="h-2.5 flex-1 first:rounded-l-xs last:rounded-r-xs border border-black/10"
                                  style={{ backgroundColor: hex }}
                                />
                              )
                            )}
                          </div>
                          <span className="block text-[11px] font-medium leading-tight truncate">
                            {pal.label.split("&")[0].trim()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sashing & Block Alternation */}
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <DimensionField
                    label="Sashing Width (0 = None)"
                    value={params.quiltSashingWidth}
                    unit={u}
                    min={0}
                    max={u === "mm" ? 75 : 3}
                    step={u === "mm" ? 5 : 0.25}
                    onChange={(v) => update({ quiltSashingWidth: v })}
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={params.quiltAlternateBlocks}
                      onChange={(e) => update({ quiltAlternateBlocks: e.target.checked })}
                      className="rounded border-slate-300 text-[#1d4ed8] focus:ring-[#1d4ed8]"
                    />
                    <span>Alternate block color inversion</span>
                  </label>
                </div>

                {/* Border Designer */}
                <div className="pt-2.5 border-t border-slate-100 space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="quilt-border-style" className="block text-xs font-medium text-slate-600">
                      Border Design
                    </label>
                    <select
                      id="quilt-border-style"
                      value={params.quiltBorderStyle}
                      onChange={(e) =>
                        update({ quiltBorderStyle: e.target.value as QuiltBorderStyle })
                      }
                      className="w-full h-10 lg:h-8 px-2.5 text-base lg:text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                    >
                      {QUILT_BORDER_STYLES.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      {QUILT_BORDER_STYLES.find((b) => b.id === params.quiltBorderStyle)?.description}
                    </p>
                  </div>

                  {hasOuterBorder && (
                    <>
                      <div className="space-y-1">
                        <span className="block text-[11px] font-medium text-slate-500">
                          Border Corner Join
                        </span>
                        <div className="grid grid-cols-2 p-0.5 bg-slate-100 rounded-md">
                          {(
                            [
                              { id: "butted", label: "Butted Square" },
                              { id: "mitered", label: "45° Mitered" },
                            ] as Array<{ id: QuiltBorderCorner; label: string }>
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => update({ quiltBorderCorner: opt.id })}
                              className={`py-1.5 lg:py-1 text-xs lg:text-[11px] font-medium rounded transition-colors ${
                                params.quiltBorderCorner === opt.id
                                  ? "bg-white text-slate-900 shadow-xs"
                                  : "text-slate-500 hover:text-slate-800"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {hasInnerBorder && (
                        <DimensionField
                          label="Inner Stop Border Width"
                          value={params.quiltInnerBorderWidth}
                          unit={u}
                          min={u === "mm" ? 15 : 0.75}
                          max={u === "mm" ? 100 : 4}
                          step={u === "mm" ? 5 : 0.25}
                          onChange={(v) => update({ quiltInnerBorderWidth: v })}
                        />
                      )}

                      <DimensionField
                        label="Outer Border Width"
                        value={params.quiltOuterBorderWidth}
                        unit={u}
                        min={u === "mm" ? 35 : 1.5}
                        max={u === "mm" ? 230 : 9}
                        step={u === "mm" ? 5 : 0.5}
                        onChange={(v) => update({ quiltOuterBorderWidth: v })}
                      />
                    </>
                  )}
                </div>

                {/* Live Finished Dimensions & Yardage Estimator */}
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2.5 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Finished Quilt Top</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {totalW.toFixed(1)} × {totalH.toFixed(1)} {u}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Est. Top / Backing (42&quot; WOF)</span>
                    <span className="font-mono text-slate-700 tabular-nums">
                      ~{estTopYards.toFixed(1)} yd / ~{estBackYards.toFixed(1)} yd
                    </span>
                  </div>
                </div>

                {/* Live Piece Count by Fabric Color */}
                {quiltColorSummary && quiltColorSummary.entries.length > 0 && (
                  <div className="rounded-lg bg-white border border-slate-200 overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-b border-slate-200">
                      <span className="text-[11px] font-semibold text-slate-800">
                        Piece Count by Color
                      </span>
                      <span className="text-[11px] font-mono font-semibold text-[#1d4ed8] tabular-nums">
                        {quiltColorSummary.totalPieces} total
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {quiltColorSummary.entries.map((entry) => (
                        <div
                          key={entry.hex}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3.5 h-3.5 rounded-xs border border-black/15 shrink-0"
                              style={{ backgroundColor: entry.hex }}
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-800 truncate">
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
                          <div className="text-right shrink-0 font-mono tabular-nums">
                            <div className="font-semibold text-slate-900">
                              {entry.pieceCount} pcs
                            </div>
                            <div className="text-[10px] text-slate-500">
                              ~{entry.estYards42Wof.toFixed(2)} yd
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Crochet Amigurumi Characters: Futurama Main Cast */}
          {params.fittingType === "crochet_character" && (() => {
            const activeChar =
              CROCHET_CHARACTERS.find((c) => c.id === params.crochetCharacter) ??
              CROCHET_CHARACTERS[0];
            return (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600">
                      Futurama Main Cast ({CROCHET_CHARACTERS.length})
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {activeChar.skillLevel}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CROCHET_CHARACTERS.map((char) => {
                      const active = params.crochetCharacter === char.id;
                      return (
                        <button
                          key={char.id}
                          type="button"
                          onClick={() => {
                            const f = u === "mm" ? 25.4 : 1;
                            const nextH =
                              u === "mm"
                                ? Math.round(char.defaultHeightIn * f)
                                : char.defaultHeightIn;
                            update({
                              crochetCharacter: char.id,
                              height: nextH,
                            });
                          }}
                          className={`text-left px-2 py-1.5 rounded-md border transition-colors ${
                            active
                              ? "border-[#1d4ed8] bg-blue-50/70 text-slate-900"
                              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center gap-0.5 mb-1">
                            {char.swatches.map((hex, i) => (
                              <span
                                key={i}
                                className="h-2 flex-1 first:rounded-l-xs last:rounded-r-xs border border-black/10"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <span className="block text-[11px] font-medium leading-tight truncate">
                            {char.shortName}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug pt-0.5">
                    <strong className="text-slate-700">{activeChar.name}:</strong>{" "}
                    {activeChar.description}
                  </p>
                </div>

                <DimensionField
                  label="Finished Doll Height"
                  value={params.height}
                  unit={u}
                  min={u === "mm" ? 100 : 4}
                  max={u === "mm" ? 460 : 18}
                  step={u === "mm" ? 10 : 0.5}
                  onChange={(v) => update({ height: v })}
                />

                <div className="space-y-1">
                  <label htmlFor="crochet-yarn-weight" className="block text-xs font-medium text-slate-600">
                    Yarn Weight &amp; Recommended Hook
                  </label>
                  <select
                    id="crochet-yarn-weight"
                    value={params.crochetYarnWeight}
                    onChange={(e) =>
                      update({ crochetYarnWeight: e.target.value as CrochetYarnWeight })
                    }
                    className="w-full h-10 lg:h-8 px-2.5 text-base lg:text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                  >
                    {CROCHET_YARN_WEIGHTS.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <span className="block text-[11px] font-medium text-slate-500">
                    Stitch Terminology
                  </span>
                  <div className="grid grid-cols-2 p-0.5 bg-slate-100 rounded-md">
                    {(
                      [
                        { id: "US", label: "US Terms (sc)" },
                        { id: "UK", label: "UK Terms (dc)" },
                      ] as Array<{ id: CrochetTerminology; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => update({ crochetTerminology: opt.id })}
                        className={`py-1.5 lg:py-1 text-xs lg:text-[11px] font-medium rounded transition-colors ${
                          params.crochetTerminology === opt.id
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={params.crochetIncludeAccessories}
                    onChange={(e) => update({ crochetIncludeAccessories: e.target.checked })}
                    className="rounded border-slate-300 text-[#1d4ed8] focus:ring-[#1d4ed8]"
                  />
                  <span>Include signature hair, outfit &amp; accessories</span>
                </label>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Open the <span className="font-semibold text-slate-700">Flat Pattern</span> tab for
                  the full checkable round-by-round crochet pattern, yarn yardage list, and
                  printable sheet.
                </p>
              </div>
            );
          })()}

          {/* D&D & Standard Dice Studio (Papercraft Net / Plush Sewing Pillow / Crochet Amigurumi) */}
          {(params.fittingType === "papercraft_dice" ||
            params.fittingType === "sewing_dice_pillow" ||
            params.fittingType === "crochet_dice") &&
            (() => {
              const isPaper = params.fittingType === "papercraft_dice";
              const isPillow = params.fittingType === "sewing_dice_pillow";
              const isCrochet = params.fittingType === "crochet_dice";
              const unitFactor = u === "mm" ? 25.4 : 1;
              const shapeSpec =
                DICE_SHAPES.find((s) => s.id === params.diceShape) ?? DICE_SHAPES[DICE_SHAPES.length - 1];

              const switchDiceCraftMode = (targetType: FittingType) => {
                if (targetType === params.fittingType) return;
                const defaultH =
                  targetType === "sewing_dice_pillow"
                    ? 12
                    : targetType === "crochet_dice"
                      ? 6.5
                      : 3.5;
                update({
                  fittingType: targetType,
                  height: Math.round(defaultH * unitFactor * 10) / 10,
                  seamLockType:
                    targetType === "papercraft_dice" ? "glue_tab" : "sewing_seam",
                  seamAllowance:
                    targetType === "sewing_dice_pillow"
                      ? Math.round(0.5 * unitFactor * 100) / 100
                      : targetType === "papercraft_dice"
                        ? Math.round(0.35 * unitFactor * 100) / 100
                        : 0,
                  gaugeId:
                    targetType === "papercraft_dice" ? "card_110lb" : "quilting_cotton",
                  materialPreset:
                    targetType === "crochet_dice"
                      ? "yarn"
                      : targetType === "sewing_dice_pillow"
                        ? "cotton"
                        : "cardstock",
                });
              };

              return (
                <div className="space-y-3.5">
                  {/* Quick 3-Way Craft Mode Switcher */}
                  <div className="space-y-1">
                    <span className="block text-xs font-medium text-slate-600">
                      Craft Format
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-md">
                      {(
                        [
                          { id: "papercraft_dice" as const, label: "Papercraft" },
                          { id: "sewing_dice_pillow" as const, label: "Sew Pillow" },
                          { id: "crochet_dice" as const, label: "Crochet" },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => switchDiceCraftMode(mode.id)}
                          className={`py-1.5 text-[11px] font-semibold rounded transition-colors ${
                            params.fittingType === mode.id
                              ? "bg-white text-[#1d4ed8] shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Polyhedral Die Shape Grid */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-slate-600">
                      Die Shape (D&amp;D Set + Standard)
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {DICE_SHAPES.map((die) => {
                        const active = params.diceShape === die.id;
                        return (
                          <button
                            key={die.id}
                            type="button"
                            onClick={() => update({ diceShape: die.id as DiceShapeId })}
                            className={`text-left px-2.5 py-2 rounded-md border transition-colors ${
                              active
                                ? "border-[#1d4ed8] bg-blue-50/70 text-slate-900"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <div className="text-xs font-semibold leading-tight">
                              {die.shortLabel}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                              {die.faceCount} {die.facePolygon}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      {shapeSpec.description}
                    </p>
                  </div>

                  {/* Finished Size */}
                  <DimensionField
                    label={
                      isPillow
                        ? "Finished Pillow Height"
                        : isCrochet
                          ? "Finished Crochet Die Height"
                          : "Finished Die Height"
                    }
                    value={params.height}
                    unit={u}
                    min={
                      isPillow
                        ? u === "mm"
                          ? 120
                          : 5
                        : isCrochet
                          ? u === "mm"
                            ? 65
                            : 2.5
                          : u === "mm"
                            ? 30
                            : 1.5
                    }
                    max={
                      isPillow
                        ? u === "mm"
                          ? 610
                          : 24
                        : isCrochet
                          ? u === "mm"
                            ? 400
                            : 16
                          : u === "mm"
                            ? 260
                            : 10
                    }
                    step={u === "mm" ? 5 : 0.25}
                    onChange={(v) => update({ height: v })}
                  />

                  {/* Crochet Yarn Weight & US/UK Terminology (only for Crochet Dice) */}
                  {isCrochet && (
                    <>
                      <div className="space-y-1">
                        <label
                          htmlFor="crochet-dice-yarn"
                          className="block text-xs font-medium text-slate-600"
                        >
                          Yarn Weight &amp; Hook Size
                        </label>
                        <select
                          id="crochet-dice-yarn"
                          value={params.crochetYarnWeight}
                          onChange={(e) =>
                            update({
                              crochetYarnWeight: e.target.value as CrochetYarnWeight,
                            })
                          }
                          className="w-full h-10 lg:h-8 px-2 text-base lg:text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                        >
                          {CROCHET_YARN_WEIGHTS.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <span className="block text-xs font-medium text-slate-600">
                          Stitch Terminology
                        </span>
                        <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-md">
                          {(["US", "UK"] as CrochetTerminology[]).map((term) => (
                            <button
                              key={term}
                              type="button"
                              onClick={() => update({ crochetTerminology: term })}
                              className={`py-1.5 text-xs font-semibold rounded transition-colors ${
                                params.crochetTerminology === term
                                  ? "bg-white text-[#1d4ed8] shadow-xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              {term} ({term === "US" ? "sc / inc / dec" : "dc / inc / dc2tog"})
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Colorway Swatches */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-slate-600">
                      Color Palette
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {DICE_COLOR_THEMES.map((theme) => {
                        const active = params.diceColorTheme === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() =>
                              update({ diceColorTheme: theme.id as DiceColorThemeId })
                            }
                            className={`text-left px-2 py-1.5 rounded-md border transition-colors ${
                              active
                                ? "border-[#1d4ed8] bg-blue-50/60 text-slate-900"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <div className="flex items-center gap-0.5 mb-1">
                              <span
                                className="h-2.5 flex-[2] rounded-l-xs border border-black/10"
                                style={{ backgroundColor: theme.bodyHex }}
                              />
                              <span
                                className="h-2.5 flex-1 border border-black/10"
                                style={{ backgroundColor: theme.inkHex }}
                              />
                              <span
                                className="h-2.5 flex-1 rounded-r-xs border border-black/10"
                                style={{ backgroundColor: theme.pipingHex }}
                              />
                            </div>
                            <div className="text-[10px] font-medium leading-tight truncate">
                              {theme.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Surface Markings & Piping Toggles */}
                  <div className="space-y-2 pt-0.5">
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={params.diceShowMarkings}
                        onChange={(e) => update({ diceShowMarkings: e.target.checked })}
                        className="rounded border-slate-300 text-[#1d4ed8] focus:ring-[#1d4ed8]"
                      />
                      <span>
                        {params.diceShape === "d6_pips"
                          ? "Include 1–6 Pip Markings"
                          : "Include Engraved / Appliqué Numbers"}
                      </span>
                    </label>

                    {!isPaper && (
                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={params.dicePipingContrast}
                          onChange={(e) =>
                            update({ dicePipingContrast: e.target.checked })
                          }
                          className="rounded border-slate-300 text-[#1d4ed8] focus:ring-[#1d4ed8]"
                        />
                        <span>
                          {isCrochet
                            ? "Contrast Exterior Single-Crochet Ridges"
                            : "Contrast Corded Piping Welt Seams"}
                        </span>
                      </label>
                    )}
                  </div>

                  {isCrochet && (
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Open <span className="font-semibold text-slate-700">Flat Pattern</span>{" "}
                      for the full row-by-row crochet instructions, or{" "}
                      <span className="font-semibold text-slate-700">Export Center</span> to
                      download Markdown or Printable PDF.
                    </p>
                  )}
                </div>
              );
            })()}

          {/* Papercraft Loft */}
          {params.fittingType === "papercraft_loft" && (
            <>
              <DimensionField
                label="Total Model Height"
                value={params.height}
                unit={u}
                min={u === "mm" ? 60 : 3}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ height: v })}
              />
              <DimensionField
                label="Radial Facet Sides"
                value={params.papercraftSides}
                unit="sides"
                min={4}
                max={12}
                step={1}
                onChange={(v) => update({ papercraftSides: Math.round(v) })}
              />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Open the <span className="font-semibold text-slate-700">Papercraft &amp; 3D</span> tab to
                upload a reference photo or edit individual cross-section rings.
              </p>
            </>
          )}

          {/* Imported .OBJ / .STL Mesh */}
          {params.fittingType === "imported_mesh" && (
            <>
              <DimensionField
                label="Finished Mesh Height"
                value={params.height}
                unit={u}
                min={u === "mm" ? 50 : 2}
                max={maxDim}
                step={stepDim}
                onChange={(v) => update({ height: v })}
              />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Upload any <span className="font-mono font-semibold">.OBJ</span> or{" "}
                <span className="font-mono font-semibold">.STL</span> file in the{" "}
                <span className="font-semibold text-slate-700">Papercraft &amp; 3D</span> tab to unfold
                it into non-overlapping tabbed nets.
              </p>
            </>
          )}
        </section>

        {params.fittingType !== "crochet_character" &&
          params.fittingType !== "crochet_dice" && (
          <>
        <hr className="border-slate-100" />

        {/* 4. Seam Lock Profiles, Gauge & K-Factor Bend Deduction */}
        <section className="space-y-3.5">
          <h3 className="text-xs font-semibold text-slate-900">
            {params.fittingType.startsWith("sewing_")
              ? "Seam Allowance & Fabric Stock"
              : "Seam Lock & Gauge (K-Factor)"}
          </h3>

          <div className="space-y-1">
            <label htmlFor="seam-lock-select" className="block text-xs font-medium text-slate-600">
              Seam Lock Profile
            </label>
            <select
              id="seam-lock-select"
              value={params.seamLockType}
              onChange={(e) => {
                const lockId = e.target.value as SeamLockType;
                const spec = SEAM_LOCK_SPECS.find((s) => s.id === lockId);
                const unitFactor = u === "mm" ? 25.4 : 1;
                update({
                  seamLockType: lockId,
                  seamAllowance: spec
                    ? Math.round(spec.recommendedAllowanceIn * unitFactor * 100) / 100
                    : params.seamAllowance,
                });
              }}
              className="w-full h-10 lg:h-8 px-2 text-base lg:text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
            >
              {SEAM_LOCK_SPECS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 leading-snug">
              {SEAM_LOCK_SPECS.find((s) => s.id === params.seamLockType)?.description}
            </p>
          </div>

          <DimensionField
            label={
              params.seamLockType === "sewing_seam"
                ? "Sewing Seam Allowance"
                : params.seamLockType === "glue_tab"
                  ? "Glue Tab Width"
                  : "Seam Lock Allowance"
            }
            value={params.seamAllowance}
            unit={u}
            min={0}
            max={maxSeam}
            step={stepSeam}
            onChange={(v) => update({ seamAllowance: v })}
          />

          <div className="space-y-1">
            <label htmlFor="gauge-select" className="block text-xs font-medium text-slate-600">
              Material Gauge / Stock
            </label>
            <select
              id="gauge-select"
              value={params.gaugeId}
              onChange={(e) => {
                const gId = e.target.value as SheetGaugeId;
                const g = SHEET_GAUGES.find((item) => item.id === gId);
                const unitFactor = u === "mm" ? 25.4 : 1;
                if (g) {
                  update({
                    gaugeId: gId,
                    kFactor: g.defaultKFactor,
                    bendRadius: Math.round(g.defaultBendRadiusIn * unitFactor * 1000) / 1000,
                  });
                } else {
                  update({ gaugeId: gId });
                }
              }}
              className="w-full h-10 lg:h-8 px-2 text-base lg:text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
            >
              <optgroup label="HVAC Sheet Metal">
                {SHEET_GAUGES.filter((g) => g.category === "HVAC Sheet Metal").map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Sewing &amp; Quilting Fabrics">
                {SHEET_GAUGES.filter((g) => g.category === "Sewing & Quilting Fabrics").map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Papercraft & Model Stock">
                {SHEET_GAUGES.filter((g) => g.category === "Papercraft Stock").map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {!params.fittingType.startsWith("sewing_") && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600">K-Factor</label>
                <input
                  type="number"
                  min={0.25}
                  max={0.55}
                  step={0.01}
                  value={params.kFactor}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (Number.isFinite(val)) {
                      update({ kFactor: Math.max(0.25, Math.min(0.55, val)) });
                    }
                  }}
                  className="w-full h-9 lg:h-7 px-2 text-base lg:text-xs font-mono tabular-nums text-right bg-slate-50 border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600">
                  Bend Radius ({u})
                </label>
                <input
                  type="number"
                  min={u === "mm" ? 0.2 : 0.01}
                  max={u === "mm" ? 12 : 0.5}
                  step={u === "mm" ? 0.1 : 0.005}
                  value={params.bendRadius}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (Number.isFinite(val) && val > 0) {
                      update({ bendRadius: val });
                    }
                  }}
                  className="w-full h-9 lg:h-7 px-2 text-base lg:text-xs font-mono tabular-nums text-right bg-slate-50 border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-[#1d4ed8]"
                />
              </div>
            </div>
          )}

          {params.fittingType !== "rect_taper" &&
            params.fittingType !== "papercraft_loft" &&
            params.fittingType !== "papercraft_dice" &&
            params.fittingType !== "imported_mesh" &&
            !params.fittingType.startsWith("sewing_") && (
              <DimensionField
                label="Curve Divisions"
                value={params.segments}
                unit="seg"
                min={12}
                max={32}
                step={4}
                onChange={(v) => update({ segments: Math.round(v) })}
              />
            )}
        </section>
          </>
        )}

        <hr className="border-slate-100" />

        {/* 5. Saved Local Presets + JSON Backup */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5 text-slate-400" />
              <h3 className="text-xs font-semibold text-slate-900">Saved Fittings</h3>
            </div>
            <div className="flex items-center gap-1">
              <input
                ref={importFileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportJsonFile(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => importFileRef.current?.click()}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                title="Import JSON presets"
              >
                <Upload className="w-3 h-3" />
                Import
              </button>
              <button
                type="button"
                onClick={() => {
                  const json = serializePresetBundle(params, savedPresets);
                  triggerFileDownload(json, "foldcraft-presets.json", "application/json");
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                title="Export active settings & presets as JSON"
              >
                <Download className="w-3 h-3" />
                JSON
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Preset name..."
              className="flex-1 h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1d4ed8]"
            />
            <button
              type="button"
              onClick={() => {
                const trimmed = presetName.trim();
                if (!trimmed) return;
                onSavePreset(trimmed);
                setPresetName("");
              }}
              disabled={!presetName.trim()}
              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Save
            </button>
          </div>

          {savedPresets.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              No saved presets yet. Save custom fittings for quick reuse.
            </p>
          ) : (
            <div className="space-y-1">
              {savedPresets.map((preset) => (
                <div
                  key={preset.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-100"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onLoadPreset(preset);
                      onMobileClose?.();
                    }}
                    className="flex-1 text-left text-xs font-medium text-slate-700 hover:text-[#1d4ed8] truncate py-1"
                  >
                    {preset.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePreset(preset.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                    aria-label={`Delete ${preset.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar (lg+) */}
      {collapsed ? (
        <div className="no-print hidden lg:flex h-full w-11 shrink-0 bg-white border-r border-slate-200 flex-col items-center py-3">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            title="Expand dimension inspector"
            aria-label="Expand dimension inspector"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="hidden lg:flex h-full shrink-0">{sidebarContent}</div>
      )}

      {/* Mobile Slide-Up Bottom Sheet Drawer (<lg) */}
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex flex-col justify-end bg-slate-900/45 backdrop-blur-[2px] lg:hidden"
          onClick={onMobileClose}
        >
          {sidebarContent}
        </div>
      )}
    </>
  );
};
