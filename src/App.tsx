import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Download,
  LayoutGrid,
  Scissors,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { FittingParams, PrintPaperSize, SavedPreset } from "./types/fitting";
import { DEFAULT_FITTING_PARAMS } from "./engine/presets";
import { generateFitting } from "./engine/fittingGenerator";
import { exportFittingToGLB } from "./engine/export3D";
import { triggerBinaryDownload } from "./engine/exporters";
import { ParameterSidebar } from "./components/ParameterSidebar";
import { ScrubMode, Viewport3D } from "./components/Viewport3D";
import { FlatPatternBlueprint, LayoutViewMode } from "./components/FlatPatternBlueprint";
import { PapercraftStudio } from "./components/PapercraftStudio";
import { ExportModal } from "./components/ExportModal";

type ActiveTab = "studio" | "blueprint" | "papercraft" | "print";

const STORAGE_KEY = "foldcraft_saved_presets_v1";

const NAV_TABS = [
  { id: "studio" as const, label: "3D Studio", mobileLabel: "3D View", icon: Box },
  { id: "blueprint" as const, label: "Flat Pattern", mobileLabel: "Pattern", icon: Scissors },
  { id: "papercraft" as const, label: "Papercraft & 3D", mobileLabel: "3D & Photo", icon: Sparkles },
  { id: "print" as const, label: "Nest & Print", mobileLabel: "Nest/Print", icon: LayoutGrid },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("studio");
  const [params, setParams] = useState<FittingParams>(DEFAULT_FITTING_PARAMS);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // 3D Unfold / Exploded Scrub Bar State
  const [scrubMode, setScrubMode] = useState<ScrubMode>("unfold");
  const [scrubValue, setScrubValue] = useState<number>(0);
  const [motionGuideOpen, setMotionGuideOpen] = useState<boolean>(false);

  // Architectural Sheet Nesting, Print & Export State
  const [printScale, setPrintScale] = useState<number>(1.0);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>("arch_d");
  const [landscape, setLandscape] = useState<boolean>(true);
  const [layoutMode, setLayoutMode] = useState<LayoutViewMode>("nested");
  const [nestQuantity, setNestQuantity] = useState<number>(1);
  const [partSpacing, setPartSpacing] = useState<number>(0.375);
  const [allowRotation, setAllowRotation] = useState<boolean>(true);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [glbExporting, setGlbExporting] = useState<boolean>(false);

  // Saved Presets in localStorage
  const [savedPresets, setSavedPresets] = useState<SavedPreset[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedPreset[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedPresets));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedPresets]);

  // Keep partSpacing and default stock/fabric size sensible when switching units or pattern families
  const handleParamsChange = (next: FittingParams) => {
    if (next.unit !== params.unit) {
      setPartSpacing(next.unit === "mm" ? 10 : 0.375);
    }
    if (next.fittingType !== params.fittingType) {
      if (next.fittingType === "sewing_baby_shoe") {
        setPaperSize("fabric_fat_quarter");
        setLandscape(true);
      } else if (next.fittingType === "sewing_baby_hat") {
        setPaperSize("fabric_half_yard_44");
        setLandscape(true);
      } else if (next.fittingType === "sewing_quilt" || next.fittingType === "sewing_dice_pillow") {
        setPaperSize("fabric_yard_44");
        setLandscape(true);
      } else if (next.fittingType === "papercraft_dice") {
        setPaperSize("letter");
        setLandscape(true);
      } else if (paperSize.startsWith("fabric_")) {
        setPaperSize("arch_d");
      }
    }
    setParams(next);
  };

  // Real-time parametric geometry & flat-pattern computation
  const builtFitting = useMemo(() => generateFitting(params), [params]);

  const handleSavePreset = (name: string) => {
    const entry: SavedPreset = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      createdAt: new Date().toISOString(),
      params: structuredClone(params),
    };
    setSavedPresets((prev) => [entry, ...prev]);
  };

  const handleDeletePreset = (id: string) => {
    setSavedPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const handleLoadPreset = (preset: SavedPreset) => {
    const merged: FittingParams = {
      ...DEFAULT_FITTING_PARAMS,
      ...structuredClone(preset.params),
    };
    handleParamsChange(merged);
  };

  const handleImportPresets = (bundle: {
    activeParams?: Partial<FittingParams>;
    savedPresets?: SavedPreset[];
  }) => {
    if (bundle.activeParams) {
      handleParamsChange({
        ...DEFAULT_FITTING_PARAMS,
        ...bundle.activeParams,
      });
    }
    if (bundle.savedPresets && bundle.savedPresets.length > 0) {
      setSavedPresets((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const incoming = bundle.savedPresets!.filter((p) => p && p.id && !existingIds.has(p.id));
        return [...incoming, ...prev];
      });
    }
  };

  const handleQuickExportGLB = async () => {
    setGlbExporting(true);
    try {
      const unfoldT = scrubMode === "unfold" ? scrubValue : 0;
      const explodeT = scrubMode === "explode" ? scrubValue : 0;
      const glb = await exportFittingToGLB(
        builtFitting,
        params.materialPreset,
        unfoldT,
        explodeT
      );
      const slug = builtFitting.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      triggerBinaryDownload(glb, `${slug}.glb`, "model/gltf-binary");
    } finally {
      setGlbExporting(false);
    }
  };

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden bg-[#f4f6f9] text-slate-900">
      {/* Adaptive Top Navigation Bar: Compact Mobile Bar (<lg) & Strict 3-Zone Bar (lg+) */}
      <header className="no-print h-[52px] lg:h-14 shrink-0 flex items-center justify-between gap-3 lg:gap-8 px-3.5 sm:px-6 bg-white border-b border-slate-200 z-30">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab("studio");
          }}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          FoldCraft
        </a>

        {/* Zone 2 (Desktop): 4 Concise Single-Line Navigation Links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600">
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-4 text-sm transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "text-slate-900 font-semibold"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-0.5 bg-[#1d4ed8]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary Action CTA (+ Mobile Specs Sheet Trigger on <lg) */}
        <div className="flex items-center gap-2 shrink-0">
          {activeTab !== "papercraft" && (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 min-h-[38px] px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              aria-label="Open fitting parameters"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#1d4ed8]" />
              Specs
            </button>
          )}
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[38px] lg:min-h-0 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-[#1d4ed8] rounded-lg hover:bg-[#1e40af] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export Center</span>
            <span className="sm:hidden">Export</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Area */}
      <main className="flex-1 flex min-h-0 overflow-hidden relative">
        {activeTab !== "papercraft" && (
          <ParameterSidebar
            params={params}
            onChange={handleParamsChange}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
            mobileOpen={mobileDrawerOpen}
            onMobileClose={() => setMobileDrawerOpen(false)}
            savedPresets={savedPresets}
            onSavePreset={handleSavePreset}
            onDeletePreset={handleDeletePreset}
            onLoadPreset={handleLoadPreset}
            onImportPresets={handleImportPresets}
            quiltColorSummary={builtFitting.quiltColorSummary}
          />
        )}

        <div className="flex-1 min-w-0 h-full relative">
          {activeTab === "studio" && (
            <Viewport3D
              fitting={builtFitting}
              materialPreset={params.materialPreset}
              onMaterialChange={(materialPreset) =>
                setParams((prev) => ({ ...prev, materialPreset }))
              }
              scrubMode={scrubMode}
              onScrubModeChange={setScrubMode}
              scrubValue={scrubValue}
              onScrubChange={setScrubValue}
              motionGuideOpen={motionGuideOpen}
              onToggleMotionGuide={() => setMotionGuideOpen((o) => !o)}
              onOpenMobileSpecs={() => setMobileDrawerOpen(true)}
              onQuickExportGLB={() => void handleQuickExportGLB()}
              glbExporting={glbExporting}
            />
          )}

          {(activeTab === "blueprint" || activeTab === "print") && (
            <FlatPatternBlueprint
              fitting={builtFitting}
              printScale={printScale}
              onPrintScaleChange={setPrintScale}
              paperSize={paperSize}
              onPaperSizeChange={setPaperSize}
              landscape={landscape}
              onLandscapeChange={setLandscape}
              layoutMode={layoutMode}
              onLayoutModeChange={setLayoutMode}
              nestQuantity={nestQuantity}
              onNestQuantityChange={setNestQuantity}
              partSpacing={partSpacing}
              onPartSpacingChange={setPartSpacing}
              allowRotation={allowRotation}
              onAllowRotationChange={setAllowRotation}
              mode={activeTab === "print" ? "print" : "blueprint"}
            />
          )}

          {activeTab === "papercraft" && (
            <PapercraftStudio
              params={params}
              onApplyParams={handleParamsChange}
              onJumpTo3D={() => setActiveTab("studio")}
              onJumpToBlueprint={() => setActiveTab("print")}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (Thumb Reach Zone, <lg only) */}
      <nav
        aria-label="Primary mobile navigation"
        className="no-print lg:hidden shrink-0 bg-white/95 backdrop-blur-md border-t border-slate-200 z-30 pb-safe"
      >
        <div className="grid grid-cols-4 h-[60px]">
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                  active ? "text-[#1d4ed8]" : "text-slate-500 active:text-slate-900"
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? "stroke-[2.25]" : "stroke-[1.75]"}`} />
                <span className={`text-[10px] leading-tight tracking-tight ${active ? "font-semibold" : "font-medium"}`}>
                  {tab.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Unified Offline Export Center */}
      <ExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        fitting={builtFitting}
        scrubMode={scrubMode}
        scrubValue={scrubValue}
        savedPresets={savedPresets}
        printScale={printScale}
        onPrintScaleChange={setPrintScale}
        paperSize={paperSize}
        onPaperSizeChange={setPaperSize}
        landscape={landscape}
        nestQuantity={nestQuantity}
        partSpacing={partSpacing}
        allowRotation={allowRotation}
        onOpenPrintTab={() => setActiveTab("print")}
      />
    </div>
  );
}
