import { useEffect, useMemo, useState } from "react";
import { FittingParams, PrintPaperSize, SavedPreset } from "./types/fitting";
import { DEFAULT_FITTING_PARAMS } from "./engine/presets";
import { generateFitting } from "./engine/fittingGenerator";
import { ParameterSidebar } from "./components/ParameterSidebar";
import { ScrubMode, Viewport3D } from "./components/Viewport3D";
import { FlatPatternBlueprint, LayoutViewMode } from "./components/FlatPatternBlueprint";
import { PapercraftStudio } from "./components/PapercraftStudio";
import { ExportModal } from "./components/ExportModal";

type ActiveTab = "studio" | "blueprint" | "papercraft" | "print";

const STORAGE_KEY = "foldcraft_saved_presets_v1";

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("studio");
  const [params, setParams] = useState<FittingParams>(DEFAULT_FITTING_PARAMS);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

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

  // Keep partSpacing sensible when switching units (in <-> mm)
  const handleParamsChange = (next: FittingParams) => {
    if (next.unit !== params.unit) {
      setPartSpacing(next.unit === "mm" ? 10 : 0.375);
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

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#f4f6f9] text-slate-900">
      {/* Strict 3-Zone Top Navigation Bar Contract */}
      <header className="no-print h-14 shrink-0 flex items-center justify-between gap-8 px-6 bg-white border-b border-slate-200 z-30">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab("studio");
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          FoldCraft
        </a>

        {/* Zone 2: 4 Concise Single-Line Navigation Links */}
        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600 overflow-x-auto">
          {(
            [
              { id: "studio", label: "3D Studio" },
              { id: "blueprint", label: "Flat Pattern" },
              { id: "papercraft", label: "Papercraft & 3D" },
              { id: "print", label: "Nest & Print" },
            ] as const
          ).map((tab) => {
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

        {/* Zone 3: 1 Primary Action CTA */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1d4ed8] rounded-lg hover:bg-[#1e40af] transition-colors whitespace-nowrap shrink-0"
          >
            Export DXF / SVG
          </button>
        </div>
      </header>

      {/* Main Workspace Area */}
      <main className="flex-1 flex min-h-0 overflow-hidden">
        {activeTab !== "papercraft" && (
          <ParameterSidebar
            params={params}
            onChange={handleParamsChange}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
            savedPresets={savedPresets}
            onSavePreset={handleSavePreset}
            onDeletePreset={handleDeletePreset}
            onLoadPreset={handleLoadPreset}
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

      {/* Quick Export Modal */}
      <ExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        fitting={builtFitting}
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
