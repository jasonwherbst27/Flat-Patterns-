import {
  BuiltFitting,
  CrochetPatternDocument,
  FittingParams,
  NestedSheet,
  NestingResult,
  PaperSpec,
  SavedPreset,
} from "../types/fitting";
import { mapPointToNestedSheet } from "./nester";

export interface ExportOptions {
  scale: number; // e.g. 1 = 1:1, 0.5 = 1:2, 0.25 = 1:4
  includeRollLines: boolean;
  includeAnnotations: boolean;
  includeCalibrationBox: boolean;
}

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(4) : "0";
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates a real physical-unit layered SVG string ready for laser cutters,
 * vinyl/craft plotters (Cricut/Silhouette), Illustrator, or full-scale printing.
 */
export function generatePatternSVG(fitting: BuiltFitting, opts: ExportOptions): string {
  const unit = fitting.params.unit; // "in" or "mm"
  const s = Math.max(0.02, opts.scale);
  const pad = unit === "mm" ? 15 : 0.6;
  const calSize = unit === "mm" ? 50 : 1.0;

  const bb = fitting.totalBBox2D;
  const scaledW = bb.width * s;
  const scaledH = bb.height * s;

  const extraBottom = opts.includeCalibrationBox ? calSize + pad : pad;
  const docW = Math.max(scaledW + pad * 2, calSize * 3 + pad * 2);
  const docH = scaledH + pad + extraBottom;

  const tx = (x: number) => (x - bb.minX) * s + pad;
  const ty = (y: number) => (y - bb.minY) * s + pad;

  const strokeBase = unit === "mm" ? 0.35 : 0.014;
  const dashMajor = unit === "mm" ? "3.5,2.2" : "0.14,0.09";
  const dashValley = unit === "mm" ? "4,1.6,1,1.6" : "0.16,0.06,0.04,0.06";
  const dashRoll = unit === "mm" ? "1.2,2.2" : "0.05,0.09";
  const dashSeam = unit === "mm" ? "2.4,1.6" : "0.09,0.06";
  const fontSize = unit === "mm" ? 4.2 : 0.16;
  const smallFont = unit === "mm" ? 3.0 : 0.115;

  const cutLines: string[] = [];
  const cutoutLines: string[] = [];
  const etchLines: string[] = [];
  const tabLines: string[] = [];
  const seamScoreLines: string[] = [];
  const mountainLines: string[] = [];
  const valleyLines: string[] = [];
  const rollLines: string[] = [];
  const annotations: string[] = [];

  for (const piece of fitting.pieces) {
    for (const line of piece.lines2D) {
      const attrs = `x1="${fmt(tx(line.x1))}" y1="${fmt(ty(line.y1))}" x2="${fmt(tx(line.x2))}" y2="${fmt(ty(line.y2))}"`;
      if (line.kind === "cut") {
        cutLines.push(`    <line ${attrs} />`);
      } else if (line.kind === "cutout") {
        cutoutLines.push(`    <line ${attrs} />`);
      } else if (line.kind === "etch") {
        etchLines.push(`    <line ${attrs} />`);
      } else if (line.kind === "tab") {
        tabLines.push(`    <line ${attrs} />`);
      } else if (line.kind === "seam_score") {
        seamScoreLines.push(`    <line ${attrs} />`);
      } else if (line.kind === "mountain") {
        mountainLines.push(`    <line ${attrs} />`);
      } else if (line.kind === "valley") {
        valleyLines.push(`    <line ${attrs} />`);
      } else if (line.kind === "roll" && opts.includeRollLines) {
        rollLines.push(`    <line ${attrs} />`);
      }
    }

    if (opts.includeAnnotations) {
      const lx = tx(piece.labelPos2D.x);
      const ly = ty(piece.labelPos2D.y);
      annotations.push(
        `    <text x="${fmt(lx)}" y="${fmt(ly)}" text-anchor="middle" font-size="${fmt(fontSize)}" font-family="sans-serif" font-weight="600" fill="#0f172a">${escapeXml(piece.name)}</text>`
      );
      annotations.push(
        `    <text x="${fmt(lx)}" y="${fmt(ly + fontSize * 1.35)}" text-anchor="middle" font-size="${fmt(smallFont)}" font-family="monospace" fill="#475569">${escapeXml(piece.subtitle)}</text>`
      );
    }
  }

  const calBlock: string[] = [];
  if (opts.includeCalibrationBox) {
    const cx = pad;
    const cy = scaledH + pad * 1.3;
    calBlock.push(
      `  <g id="layer-calibration" stroke="#0f172a" stroke-width="${fmt(strokeBase * 0.85)}" fill="none">`
    );
    calBlock.push(
      `    <rect x="${fmt(cx)}" y="${fmt(cy)}" width="${fmt(calSize)}" height="${fmt(calSize)}" />`
    );
    calBlock.push(
      `    <text x="${fmt(cx + calSize + pad * 0.35)}" y="${fmt(cy + calSize * 0.42)}" font-size="${fmt(smallFont)}" font-family="monospace" stroke="none" fill="#0f172a">${unit === "mm" ? "50 × 50 mm" : "1.00 × 1.00 in"} Calibration Check · Scale ${s === 1 ? "1:1" : `1:${(1 / s).toFixed(2).replace(/\.00$/, "")}`}</text>`
    );
    calBlock.push(
      `    <text x="${fmt(cx + calSize + pad * 0.35)}" y="${fmt(cy + calSize * 0.82)}" font-size="${fmt(smallFont * 0.9)}" font-family="sans-serif" stroke="none" fill="#475569">${escapeXml(fitting.title)} · ${fitting.method} · Seam: ${fitting.params.seamLockType.toUpperCase()} · K=${fitting.params.kFactor.toFixed(2)}</text>`
    );
    calBlock.push(`  </g>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="${fmt(docW)}${unit}"
     height="${fmt(docH)}${unit}"
     viewBox="0 0 ${fmt(docW)} ${fmt(docH)}">
  <title>${escapeXml(fitting.title)} — Flat Pattern</title>
  <rect x="0" y="0" width="${fmt(docW)}" height="${fmt(docH)}" fill="#ffffff" />
  <g id="layer-roll-lines" stroke="#64748b" stroke-width="${fmt(strokeBase * 0.65)}" stroke-dasharray="${dashRoll}" fill="none">
${rollLines.join("\n")}
  </g>
  <g id="layer-seam-score" stroke="#7c3aed" stroke-width="${fmt(strokeBase * 0.85)}" stroke-dasharray="${dashSeam}" fill="none">
${seamScoreLines.join("\n")}
  </g>
  <g id="layer-fold-mountain" stroke="#c2410c" stroke-width="${fmt(strokeBase * 0.95)}" stroke-dasharray="${dashMajor}" fill="none">
${mountainLines.join("\n")}
  </g>
  <g id="layer-fold-valley" stroke="#1d4ed8" stroke-width="${fmt(strokeBase * 0.95)}" stroke-dasharray="${dashValley}" fill="none">
${valleyLines.join("\n")}
  </g>
  <g id="layer-etch" stroke="#0f766e" stroke-width="${fmt(strokeBase * 0.65)}" fill="none">
${etchLines.join("\n")}
  </g>
  <g id="layer-tabs" stroke="#334155" stroke-width="${fmt(strokeBase * 0.95)}" fill="none">
${tabLines.join("\n")}
  </g>
  <g id="layer-cutout" stroke="#dc2626" stroke-width="${fmt(strokeBase * 1.25)}" stroke-linecap="round" fill="none">
${cutoutLines.join("\n")}
  </g>
  <g id="layer-cut" stroke="#0f172a" stroke-width="${fmt(strokeBase * 1.3)}" stroke-linecap="round" fill="none">
${cutLines.join("\n")}
  </g>
  <g id="layer-annotations">
${annotations.join("\n")}
  </g>
${calBlock.join("\n")}
</svg>`;
}

/**
 * Generates an exact physical-size SVG for a specific Nested Sheet (e.g. ARCH D, A1, or 4x8 ft stock)
 * with all placed & rotated parts, sheet margin boundary, and utilization title block.
 */
export function generateNestedSheetSVG(
  fitting: BuiltFitting,
  nesting: NestingResult,
  sheet: NestedSheet,
  paperLabel: string,
  opts: ExportOptions
): string {
  const unit = fitting.params.unit;
  const s = Math.max(0.02, opts.scale);
  const docW = nesting.sheetW;
  const docH = nesting.sheetH;
  const strokeBase = unit === "mm" ? 0.35 : 0.014;
  const dashMajor = unit === "mm" ? "3.5,2.2" : "0.14,0.09";
  const dashValley = unit === "mm" ? "4,1.6,1,1.6" : "0.16,0.06,0.04,0.06";
  const dashRoll = unit === "mm" ? "1.2,2.2" : "0.05,0.09";
  const dashSeam = unit === "mm" ? "2.4,1.6" : "0.09,0.06";
  const fontSize = unit === "mm" ? 4.0 : 0.15;

  const cutLines: string[] = [];
  const cutoutLines: string[] = [];
  const etchLines: string[] = [];
  const tabLines: string[] = [];
  const seamScoreLines: string[] = [];
  const mountainLines: string[] = [];
  const valleyLines: string[] = [];
  const rollLines: string[] = [];
  const annotations: string[] = [];

  for (const pl of sheet.placements) {
    for (const line of pl.piece.lines2D) {
      if (line.kind === "roll" && !opts.includeRollLines) continue;
      const p1 = mapPointToNestedSheet(line.x1, line.y1, pl, s);
      const p2 = mapPointToNestedSheet(line.x2, line.y2, pl, s);
      const attrs = `x1="${fmt(p1.x)}" y1="${fmt(p1.y)}" x2="${fmt(p2.x)}" y2="${fmt(p2.y)}"`;
      if (line.kind === "cut") cutLines.push(`    <line ${attrs} />`);
      else if (line.kind === "cutout") cutoutLines.push(`    <line ${attrs} />`);
      else if (line.kind === "etch") etchLines.push(`    <line ${attrs} />`);
      else if (line.kind === "tab") tabLines.push(`    <line ${attrs} />`);
      else if (line.kind === "seam_score") seamScoreLines.push(`    <line ${attrs} />`);
      else if (line.kind === "mountain") mountainLines.push(`    <line ${attrs} />`);
      else if (line.kind === "valley") valleyLines.push(`    <line ${attrs} />`);
      else if (line.kind === "roll") rollLines.push(`    <line ${attrs} />`);
    }

    if (opts.includeAnnotations) {
      const lp = mapPointToNestedSheet(pl.piece.labelPos2D.x, pl.piece.labelPos2D.y, pl, s);
      const rotAttr = pl.rotationDeg === 90 ? ` transform="rotate(90 ${fmt(lp.x)} ${fmt(lp.y)})"` : "";
      annotations.push(
        `    <text x="${fmt(lp.x)}" y="${fmt(lp.y)}"${rotAttr} text-anchor="middle" font-size="${fmt(fontSize)}" font-family="sans-serif" font-weight="600" fill="#0f172a">${escapeXml(pl.piece.name)} #${pl.copyIndex}</text>`
      );
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="${fmt(docW)}${unit}"
     height="${fmt(docH)}${unit}"
     viewBox="0 0 ${fmt(docW)} ${fmt(docH)}">
  <title>${escapeXml(fitting.title)} — Nested Sheet ${sheet.sheetIndex + 1} (${escapeXml(paperLabel)})</title>
  <rect x="0" y="0" width="${fmt(docW)}" height="${fmt(docH)}" fill="#ffffff" />
  <g id="layer-sheet-border" stroke="#94a3b8" stroke-width="${fmt(strokeBase * 0.7)}" fill="none">
    <rect x="0" y="0" width="${fmt(docW)}" height="${fmt(docH)}" />
    <rect x="${fmt(nesting.margin)}" y="${fmt(nesting.margin)}" width="${fmt(nesting.printableW)}" height="${fmt(nesting.printableH)}" stroke-dasharray="${dashRoll}" />
  </g>
  <g id="layer-roll-lines" stroke="#64748b" stroke-width="${fmt(strokeBase * 0.65)}" stroke-dasharray="${dashRoll}" fill="none">
${rollLines.join("\n")}
  </g>
  <g id="layer-seam-score" stroke="#7c3aed" stroke-width="${fmt(strokeBase * 0.85)}" stroke-dasharray="${dashSeam}" fill="none">
${seamScoreLines.join("\n")}
  </g>
  <g id="layer-fold-mountain" stroke="#c2410c" stroke-width="${fmt(strokeBase * 0.95)}" stroke-dasharray="${dashMajor}" fill="none">
${mountainLines.join("\n")}
  </g>
  <g id="layer-fold-valley" stroke="#1d4ed8" stroke-width="${fmt(strokeBase * 0.95)}" stroke-dasharray="${dashValley}" fill="none">
${valleyLines.join("\n")}
  </g>
  <g id="layer-etch" stroke="#0f766e" stroke-width="${fmt(strokeBase * 0.65)}" fill="none">
${etchLines.join("\n")}
  </g>
  <g id="layer-tabs" stroke="#334155" stroke-width="${fmt(strokeBase * 0.95)}" fill="none">
${tabLines.join("\n")}
  </g>
  <g id="layer-cutout" stroke="#dc2626" stroke-width="${fmt(strokeBase * 1.25)}" stroke-linecap="round" fill="none">
${cutoutLines.join("\n")}
  </g>
  <g id="layer-cut" stroke="#0f172a" stroke-width="${fmt(strokeBase * 1.3)}" stroke-linecap="round" fill="none">
${cutLines.join("\n")}
  </g>
  <g id="layer-annotations">
${annotations.join("\n")}
    <text x="${fmt(nesting.margin)}" y="${fmt(docH - nesting.margin * 0.35)}" font-size="${fmt(fontSize * 0.8)}" font-family="monospace" fill="#475569">Sheet ${sheet.sheetIndex + 1}/${nesting.totalSheets} · ${escapeXml(paperLabel)} · Scale ${Math.round(s * 100)}% · Yield ${sheet.utilizationPct.toFixed(1)}% · ${escapeXml(fitting.title)}</text>
  </g>
</svg>`;
}

function writeDXFHeaderAndTables(out: string[], unit: "in" | "mm") {
  const pushPair = (code: number, value: string | number) => {
    out.push(String(code), String(value));
  };

  pushPair(0, "SECTION");
  pushPair(2, "HEADER");
  pushPair(9, "$ACADVER");
  pushPair(1, "AC1009");
  pushPair(9, "$INSUNITS");
  pushPair(70, unit === "mm" ? 4 : 1);
  pushPair(0, "ENDSEC");

  pushPair(0, "SECTION");
  pushPair(2, "TABLES");

  pushPair(0, "TABLE");
  pushPair(2, "LTYPE");
  pushPair(70, 3);
  for (const [name, desc, dashLen] of [
    ["CONTINUOUS", "Solid line", 0],
    ["DASHED", "Dashed fold line", 0.25],
    ["DASHDOT", "Valley fold line", 0.2],
  ] as const) {
    pushPair(0, "LTYPE");
    pushPair(2, name);
    pushPair(70, 64);
    pushPair(3, desc);
    pushPair(72, 65);
    if (dashLen === 0) {
      pushPair(73, 0);
      pushPair(40, 0.0);
    } else {
      pushPair(73, 2);
      pushPair(40, dashLen * 2);
      pushPair(49, dashLen);
      pushPair(49, -dashLen);
    }
  }
  pushPair(0, "ENDTAB");

  const layers: Array<[string, number, string]> = [
    ["CUT", 7, "CONTINUOUS"],
    ["CUTOUT", 1, "CONTINUOUS"],
    ["ETCH", 4, "CONTINUOUS"],
    ["TABS", 3, "CONTINUOUS"],
    ["SEAM_SCORE", 6, "DASHED"],
    ["BEND_MOUNTAIN", 30, "DASHED"],
    ["BEND_VALLEY", 5, "DASHDOT"],
    ["ROLL_LINES", 8, "DASHED"],
    ["SHEET_BORDER", 9, "CONTINUOUS"],
    ["TEXT", 2, "CONTINUOUS"],
  ];
  pushPair(0, "TABLE");
  pushPair(2, "LAYER");
  pushPair(70, layers.length);
  for (const [layerName, colorIdx, ltype] of layers) {
    pushPair(0, "LAYER");
    pushPair(2, layerName);
    pushPair(70, 0);
    pushPair(62, colorIdx);
    pushPair(6, ltype);
  }
  pushPair(0, "ENDTAB");
  pushPair(0, "ENDSEC");
}

function lineKindToLayer(kind: string): string {
  if (kind === "cutout") return "CUTOUT";
  if (kind === "etch") return "ETCH";
  if (kind === "tab") return "TABS";
  if (kind === "seam_score") return "SEAM_SCORE";
  if (kind === "mountain") return "BEND_MOUNTAIN";
  if (kind === "valley") return "BEND_VALLEY";
  if (kind === "roll") return "ROLL_LINES";
  return "CUT";
}

/**
 * Generates a valid AutoCAD R12 ASCII DXF file for the entire flat pattern.
 */
export function generatePatternDXF(fitting: BuiltFitting, opts: ExportOptions): string {
  const s = Math.max(0.02, opts.scale);
  const bb = fitting.totalBBox2D;
  const out: string[] = [];
  const pushPair = (code: number, value: string | number) => {
    out.push(String(code), String(value));
  };

  writeDXFHeaderAndTables(out, fitting.params.unit);

  pushPair(0, "SECTION");
  pushPair(2, "ENTITIES");

  const mapX = (x: number) => (x - bb.minX) * s;
  const mapY = (y: number) => (bb.maxY - y) * s;

  for (const piece of fitting.pieces) {
    for (const line of piece.lines2D) {
      if (line.kind === "roll" && !opts.includeRollLines) continue;
      pushPair(0, "LINE");
      pushPair(8, lineKindToLayer(line.kind));
      pushPair(10, fmt(mapX(line.x1)));
      pushPair(20, fmt(mapY(line.y1)));
      pushPair(30, "0.0");
      pushPair(11, fmt(mapX(line.x2)));
      pushPair(21, fmt(mapY(line.y2)));
      pushPair(31, "0.0");
    }

    if (opts.includeAnnotations) {
      const textH = fitting.params.unit === "mm" ? 5.0 : 0.22;
      pushPair(0, "TEXT");
      pushPair(8, "TEXT");
      pushPair(10, fmt(mapX(piece.labelPos2D.x)));
      pushPair(20, fmt(mapY(piece.labelPos2D.y)));
      pushPair(30, "0.0");
      pushPair(40, fmt(textH));
      pushPair(1, `${piece.name} (${piece.subtitle})`);
    }
  }

  pushPair(0, "ENDSEC");
  pushPair(0, "EOF");
  return out.join("\n") + "\n";
}

/**
 * Generates an AutoCAD R12 ASCII DXF file for a specific Nested Stock Sheet
 * (with SHEET_BORDER rectangle and all rotated/nested parts ready for CNC plasma/laser).
 */
export function generateNestedSheetDXF(
  fitting: BuiltFitting,
  nesting: NestingResult,
  sheet: NestedSheet,
  opts: ExportOptions
): string {
  const s = Math.max(0.02, opts.scale);
  const out: string[] = [];
  const pushPair = (code: number, value: string | number) => {
    out.push(String(code), String(value));
  };

  writeDXFHeaderAndTables(out, fitting.params.unit);

  pushPair(0, "SECTION");
  pushPair(2, "ENTITIES");

  // Sheet outer border rectangle (Y flipped so CAD +Y points up)
  const w = nesting.sheetW;
  const h = nesting.sheetH;
  const borderSegs = [
    [0, 0, w, 0],
    [w, 0, w, h],
    [w, h, 0, h],
    [0, h, 0, 0],
  ];
  for (const [x1, y1, x2, y2] of borderSegs) {
    pushPair(0, "LINE");
    pushPair(8, "SHEET_BORDER");
    pushPair(10, fmt(x1));
    pushPair(20, fmt(y1));
    pushPair(30, "0.0");
    pushPair(11, fmt(x2));
    pushPair(21, fmt(y2));
    pushPair(31, "0.0");
  }

  for (const pl of sheet.placements) {
    for (const line of pl.piece.lines2D) {
      if (line.kind === "roll" && !opts.includeRollLines) continue;
      const p1 = mapPointToNestedSheet(line.x1, line.y1, pl, s);
      const p2 = mapPointToNestedSheet(line.x2, line.y2, pl, s);
      pushPair(0, "LINE");
      pushPair(8, lineKindToLayer(line.kind));
      pushPair(10, fmt(p1.x));
      pushPair(20, fmt(h - p1.y));
      pushPair(30, "0.0");
      pushPair(11, fmt(p2.x));
      pushPair(21, fmt(h - p2.y));
      pushPair(31, "0.0");
    }

    if (opts.includeAnnotations) {
      const lp = mapPointToNestedSheet(pl.piece.labelPos2D.x, pl.piece.labelPos2D.y, pl, s);
      const textH = fitting.params.unit === "mm" ? 5.0 : 0.2;
      pushPair(0, "TEXT");
      pushPair(8, "TEXT");
      pushPair(10, fmt(lp.x));
      pushPair(20, fmt(h - lp.y));
      pushPair(30, "0.0");
      pushPair(40, fmt(textH));
      pushPair(1, `${pl.piece.name} #${pl.copyIndex}`);
    }
  }

  pushPair(0, "ENDSEC");
  pushPair(0, "EOF");
  return out.join("\n") + "\n";
}

export function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Calculates multi-page print tiling layout for any paper size and print scale.
 */
export interface PrintTilePlan {
  cols: number;
  rows: number;
  totalPages: number;
  printableW: number;
  printableH: number;
  paperW: number;
  paperH: number;
  margin: number;
  scaledPatternW: number;
  scaledPatternH: number;
}

export function computePrintTilePlan(
  fitting: BuiltFitting,
  paper: PaperSpec,
  scale: number,
  landscape: boolean
): PrintTilePlan {
  const unitFactor = fitting.params.unit === "mm" ? 25.4 : 1.0;
  const rawW = (landscape ? paper.heightIn : paper.widthIn) * unitFactor;
  const rawH = (landscape ? paper.widthIn : paper.heightIn) * unitFactor;
  const margin = paper.marginIn * unitFactor;
  const printableW = Math.max(1, rawW - margin * 2);
  const printableH = Math.max(1, rawH - margin * 2);

  const s = Math.max(0.02, scale);
  const scaledPatternW = fitting.totalBBox2D.width * s;
  const scaledPatternH = fitting.totalBBox2D.height * s;

  const cols = Math.max(1, Math.ceil(scaledPatternW / printableW));
  const rows = Math.max(1, Math.ceil(scaledPatternH / printableH));

  return {
    cols,
    rows,
    totalPages: cols * rows,
    printableW,
    printableH,
    paperW: rawW,
    paperH: rawH,
    margin,
    scaledPatternW,
    scaledPatternH,
  };
}

export function triggerBinaryDownload(
  data: ArrayBuffer | Uint8Array,
  filename: string,
  mimeType: string
) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: mimeType,
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates GitHub-Flavored Markdown (.md) for an amigurumi crochet pattern
 * with optional YAML front-matter, yarn table, stitch key, and checkable round lists.
 */
export function generateCrochetMarkdown(
  pattern: CrochetPatternDocument,
  includeFrontMatter = true
): string {
  const lines: string[] = [];

  if (includeFrontMatter) {
    lines.push("---");
    lines.push(`title: "${pattern.characterName} Amigurumi Crochet Pattern"`);
    lines.push(`series: "${pattern.series}"`);
    lines.push(`skill_level: "${pattern.skillLevel}"`);
    lines.push(`terminology: "${pattern.terminology}"`);
    lines.push(`finished_height: "${pattern.finishedHeightDisplay}"`);
    lines.push(`yarn_weight: "${pattern.yarnWeightLabel}"`);
    lines.push(`hook_size: "${pattern.hookSizeLabel}"`);
    lines.push("---");
    lines.push("");
  }

  lines.push(`# ${pattern.characterName} — Amigurumi Crochet Pattern`);
  lines.push("");
  lines.push(`> ${pattern.tagline}`);
  lines.push("");
  lines.push("## Specifications");
  lines.push("");
  lines.push("| Spec | Details |");
  lines.push("| :--- | :--- |");
  lines.push(`| **Series** | ${pattern.series} |`);
  lines.push(`| **Finished Height** | ${pattern.finishedHeightDisplay} |`);
  lines.push(`| **Skill Level** | ${pattern.skillLevel} |`);
  lines.push(`| **Terminology** | ${pattern.terminology} Terms |`);
  lines.push(`| **Yarn Weight** | ${pattern.yarnWeightLabel} |`);
  lines.push(`| **Hook Size** | ${pattern.hookSizeLabel} |`);
  lines.push(`| **Gauge** | ${pattern.gaugeLabel} |`);
  lines.push(`| **Eyes & Face** | ${pattern.safetyEyesLabel} |`);
  lines.push(`| **Stuffing** | ${pattern.stuffingLabel} |`);
  lines.push("");

  lines.push("## Yarn Palette & Estimated Yardage");
  lines.push("");
  lines.push("| Color | Hex | Est. Yardage | Weight | Usage |");
  lines.push("| :--- | :--- | ---: | ---: | :--- |");
  for (const y of pattern.yarnList) {
    lines.push(
      `| **${y.colorName}** | \`${y.hex}\` | ~${y.yards} yd | ${y.grams} g | ${y.usage} |`
    );
  }
  lines.push("");

  lines.push(`## Stitch Key (${pattern.terminology} Terms)`);
  lines.push("");
  lines.push("| Code | Meaning |");
  lines.push("| :--- | :--- |");
  for (const ab of pattern.abbreviations) {
    lines.push(`| \`${ab.code}\` | ${ab.meaning} |`);
  }
  lines.push("");

  lines.push("## Round-by-Round Instructions");
  lines.push("");
  for (const part of pattern.parts) {
    lines.push(`### ${part.name} (Make ${part.quantity})`);
    lines.push("");
    lines.push(
      `**Yarn:** ${part.yarnColorName} (\`${part.yarnColorHex}\`) · **Construction:** ${
        part.stuffed ? "Stuff firmly as you go" : "Flat / unstuffed"
      }`
    );
    lines.push("");
    for (const r of part.rounds) {
      const note = r.note ? ` — *${r.note}*` : "";
      lines.push(`- [ ] **${r.roundLabel}:** ${r.instruction} **(${r.stitchCount} sts)**${note}`);
    }
    lines.push("");
    lines.push(`*Finishing:* ${part.finishingNote}`);
    lines.push("");
  }

  lines.push("## Assembly & Finishing Checklist");
  lines.push("");
  pattern.assemblySteps.forEach((step, idx) => {
    lines.push(`- [ ] **Step ${idx + 1}:** ${step}`);
  });
  lines.push("");

  return lines.join("\n");
}

export function serializePresetBundle(
  params: FittingParams,
  savedPresets: SavedPreset[]
): string {
  return JSON.stringify(
    {
      format: "foldcraft-preset-bundle",
      version: 1,
      exportedAt: new Date().toISOString(),
      activeParams: params,
      savedPresets,
    },
    null,
    2
  );
}

export function parsePresetBundle(rawJson: string): {
  activeParams?: Partial<FittingParams>;
  savedPresets?: SavedPreset[];
} | null {
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.activeParams && typeof parsed.activeParams === "object") {
      return {
        activeParams: parsed.activeParams as Partial<FittingParams>,
        savedPresets: Array.isArray(parsed.savedPresets)
          ? (parsed.savedPresets as SavedPreset[])
          : undefined,
      };
    }
    if (typeof parsed.fittingType === "string") {
      return { activeParams: parsed as Partial<FittingParams> };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Downloads a 100% self-contained single-file HTML copy of FoldCraft (`index.html`)
 * ready to upload straight to GitHub Pages or open offline from disk.
 * Works both inside an already-bundled standalone HTML file AND in the live dev server.
 */
export async function downloadStandaloneHtml(): Promise<{
  ok: boolean;
  mode: "self" | "server";
  error?: string;
}> {
  const inlineScript = document.getElementById("foldcraft-inline-bundle");
  if (inlineScript && inlineScript.textContent && inlineScript.textContent.trim().length > 100) {
    const styleBlocks: string[] = [];
    document.querySelectorAll("head style").forEach((styleEl) => {
      styleBlocks.push(`<style>${styleEl.textContent ?? ""}</style>`);
    });

    const titleText = document.title || "FoldCraft — Offline 3D & Flat-Pattern Studio";
    const descMeta =
      document.querySelector('meta[name="description"]')?.getAttribute("content") ??
      "Offline parametric 3D & flat-pattern studio for sheet metal, sewing, quilting, crochet, tabletop terrain, and papercraft.";

    const closeScriptTag = "</" + "script>";
    const safeScript = inlineScript.textContent
      .replace(/<\/script/gi, "<\\/script")
      .replace(/<!--/g, "<\\!--");
    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#f8fafc" />
    <title>${escapeXml(titleText)}</title>
    <meta name="description" content="${escapeXml(descMeta)}" />
    <meta property="og:title" content="${escapeXml(titleText)}" />
    <meta property="og:description" content="${escapeXml(descMeta)}" />
    ${styleBlocks.join("\n    ")}
  </head>
  <body class="bg-[#f4f6f9] text-[#0f172a] antialiased">
    <div id="root"></div>
    <script id="foldcraft-inline-bundle">${safeScript}${closeScriptTag}
  </body>
</html>
`;
    triggerFileDownload(html, "index.html", "text/html;charset=utf-8");
    return { ok: true, mode: "self" };
  }

  // Running inside Vite dev server: fetch the compiled single-file dist/index.html
  try {
    const res = await fetch("/api/standalone-html");
    if (!res.ok) {
      return {
        ok: false,
        mode: "server",
        error: `Could not generate standalone HTML (HTTP ${res.status}).`,
      };
    }
    const html = await res.text();
    triggerFileDownload(html, "index.html", "text/html;charset=utf-8");
    return { ok: true, mode: "server" };
  } catch (err) {
    return {
      ok: false,
      mode: "server",
      error: err instanceof Error ? err.message : "Unable to download standalone HTML.",
    };
  }
}
