import React, { useEffect, useState } from "react";
import { Check, Copy, FileDown, Printer, RotateCcw } from "lucide-react";
import { CrochetPatternDocument } from "../types/fitting";
import { generateCrochetMarkdown, triggerFileDownload } from "../engine/exporters";

interface CrochetPatternSheetProps {
  pattern: CrochetPatternDocument;
}

export const CrochetPatternSheet: React.FC<CrochetPatternSheetProps> = ({ pattern }) => {
  const [checkedKeys, setCheckedKeys] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  // Reset checklist when switching characters
  useEffect(() => {
    setCheckedKeys({});
    setCopied(false);
  }, [pattern.characterId, pattern.terminology]);

  const toggleKey = (key: string) => {
    setCheckedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const totalCheckable =
    pattern.parts.reduce((sum, p) => sum + p.rounds.length, 0) + pattern.assemblySteps.length;
  const completedCount = Object.values(checkedKeys).filter(Boolean).length;

  const formatPlainText = (): string => {
    const lines: string[] = [
      `${pattern.characterName} — Amigurumi Crochet Pattern (${pattern.series})`,
      `${pattern.tagline}`,
      `Finished Height: ${pattern.finishedHeightDisplay} | Skill: ${pattern.skillLevel}`,
      `Yarn: ${pattern.yarnWeightLabel} | Hook: ${pattern.hookSizeLabel}`,
      `Gauge: ${pattern.gaugeLabel} | Terminology: ${pattern.terminology}`,
      `Eyes: ${pattern.safetyEyesLabel}`,
      `Stuffing: ${pattern.stuffingLabel}`,
      "",
      "YARN COLORS & ESTIMATED YARDAGE:",
      ...pattern.yarnList.map(
        (y) => `- ${y.colorName}: ~${y.yards} yd (${y.grams} g) — ${y.usage}`
      ),
      "",
      `ABBREVIATIONS (${pattern.terminology} TERMS):`,
      ...pattern.abbreviations.map((a) => `- ${a.code}: ${a.meaning}`),
      "",
    ];
    for (const part of pattern.parts) {
      lines.push(
        `=== ${part.name.toUpperCase()} (Make ${part.quantity}) — ${part.yarnColorName} ===`
      );
      for (const r of part.rounds) {
        const note = r.note ? ` [${r.note}]` : "";
        lines.push(`${r.roundLabel}: ${r.instruction} (${r.stitchCount} sts)${note}`);
      }
      lines.push(`Note: ${part.finishingNote}`);
      lines.push("");
    }
    lines.push("ASSEMBLY & FINISHING:");
    pattern.assemblySteps.forEach((s, idx) => {
      lines.push(`${idx + 1}. ${s}`);
    });
    return lines.join("\n");
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatPlainText());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored if blocked by iframe permissions
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#f8fafc] px-4 py-5 sm:px-8 sm:py-7">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Pattern Header Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-semibold tracking-wide uppercase text-[#1d4ed8]">
                {pattern.series} Cast · Amigurumi Crochet Pattern ({pattern.terminology} Terms)
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {pattern.characterName}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-2xl">
                {pattern.tagline}
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy Text"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const md = generateCrochetMarkdown(pattern, true);
                  const slug = pattern.characterName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
                  triggerFileDownload(md, `${slug}-crochet-pattern.md`, "text/markdown;charset=utf-8");
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors"
              >
                <FileDown className="w-3.5 h-3.5" />
                Download .md
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg bg-[#1d4ed8] text-white hover:bg-[#1e40af] transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
            </div>
          </div>

          {/* Core Specs Grid */}
          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 text-xs">
            <div>
              <span className="block text-[11px] text-slate-400">Finished Height</span>
              <span className="font-mono font-semibold text-slate-900">
                {pattern.finishedHeightDisplay}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-400">Hook Size</span>
              <span className="font-mono font-semibold text-slate-900">{pattern.hookSizeLabel}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-400">Skill Level</span>
              <span className="font-semibold text-slate-900">{pattern.skillLevel}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-400">Gauge</span>
              <span className="font-mono text-slate-800">{pattern.gaugeLabel}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-400">Eyes &amp; Face</span>
              <span className="text-slate-800">{pattern.safetyEyesLabel}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-400">Stuffing</span>
              <span className="text-slate-800">{pattern.stuffingLabel}</span>
            </div>
          </div>
        </div>

        {/* Yarn Color Shopping List & Abbreviations */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-5">
          <div className="md:col-span-3 bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Yarn Palette &amp; Estimated Yardage
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">{pattern.yarnWeightLabel}</p>
            <div className="mt-3 divide-y divide-slate-100">
              {pattern.yarnList.map((y) => (
                <div key={y.colorName} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-5 h-5 rounded-md border border-black/15 shrink-0"
                      style={{ backgroundColor: y.hex }}
                    />
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{y.colorName}</div>
                      <div className="text-[11px] text-slate-500 truncate">{y.usage}</div>
                    </div>
                  </div>
                  <div className="font-mono text-slate-800 tabular-nums shrink-0 text-right">
                    ~{y.yards} yd <span className="text-slate-400">({y.grams} g)</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Stitch Key ({pattern.terminology} Terms)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Work continuously in spiral rounds unless marked otherwise.
            </p>
            <dl className="mt-3 space-y-1.5 text-xs">
              {pattern.abbreviations.map((ab) => (
                <div key={ab.code} className="flex items-baseline gap-2.5">
                  <dt className="font-mono font-semibold text-[#1d4ed8] w-16 shrink-0">
                    {ab.code}
                  </dt>
                  <dd className="text-slate-600">{ab.meaning}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* Interactive Round Progress Strip */}
        <div className="no-print flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="font-semibold text-slate-800 whitespace-nowrap">
              Stitch Progress: {completedCount} / {totalCheckable}
            </span>
            <div className="flex-1 max-w-xs h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1d4ed8] transition-all duration-200"
                style={{
                  width: `${totalCheckable > 0 ? (completedCount / totalCheckable) * 100 : 0}%`,
                }}
              />
            </div>
          </div>
          {completedCount > 0 && (
            <button
              type="button"
              onClick={() => setCheckedKeys({})}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 font-medium whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>

        {/* Round-by-Round Part Instructions */}
        <div className="space-y-4">
          {pattern.parts.map((part) => (
            <section
              key={part.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs break-inside-avoid"
            >
              <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-4 h-4 rounded border border-black/15 shrink-0"
                    style={{ backgroundColor: part.yarnColorHex }}
                  />
                  <h4 className="text-sm font-semibold text-slate-900">
                    {part.name}{" "}
                    <span className="font-mono text-xs font-medium text-[#1d4ed8]">
                      (Make {part.quantity})
                    </span>
                  </h4>
                </div>
                <div className="text-xs text-slate-500">
                  {part.yarnColorName} · {part.stuffed ? "Stuff firmly" : "Flat / unstuffed"}
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {part.rounds.map((r, rIdx) => {
                  const key = `${part.id}-${rIdx}`;
                  const done = Boolean(checkedKeys[key]);
                  return (
                    <label
                      key={key}
                      className={`flex items-start gap-3 px-5 py-2.5 text-xs cursor-pointer transition-colors ${
                        done ? "bg-slate-50/80 text-slate-400" : "hover:bg-slate-50/60 text-slate-800"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={() => toggleKey(key)}
                        className="no-print mt-0.5 rounded border-slate-300 text-[#1d4ed8] focus:ring-[#1d4ed8]"
                      />
                      <span className="font-mono font-semibold text-slate-900 w-24 shrink-0">
                        {r.roundLabel}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className={done ? "line-through" : ""}>{r.instruction}</div>
                        {r.note && (
                          <div className="text-[11px] text-[#1d4ed8] font-medium mt-0.5">
                            {r.note}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {r.colorHex && (
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/15"
                            title={r.colorName}
                            style={{ backgroundColor: r.colorHex }}
                          />
                        )}
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums w-14 text-right">
                          ({r.stitchCount} sts)
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="px-5 py-3 bg-slate-50/50 border-t border-slate-100 text-[11px] text-slate-600 leading-relaxed">
                <strong className="text-slate-800">Finishing:</strong> {part.finishingNote}
              </div>
            </section>
          ))}
        </div>

        {/* Assembly & Finishing Checklist */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs break-inside-avoid">
          <h3 className="text-sm font-semibold text-slate-900">Assembly &amp; Finishing</h3>
          <ol className="mt-3 space-y-2.5">
            {pattern.assemblySteps.map((step, idx) => {
              const key = `asm-${idx}`;
              const done = Boolean(checkedKeys[key]);
              return (
                <li key={key}>
                  <label className="flex items-start gap-3 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => toggleKey(key)}
                      className="no-print mt-0.5 rounded border-slate-300 text-[#1d4ed8] focus:ring-[#1d4ed8]"
                    />
                    <span className="font-mono font-semibold text-[#1d4ed8] shrink-0">
                      {idx + 1}.
                    </span>
                    <span className={done ? "line-through text-slate-400" : "text-slate-700 leading-relaxed"}>
                      {step}
                    </span>
                  </label>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
};
