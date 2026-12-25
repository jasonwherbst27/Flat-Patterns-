import {
  BuiltFitting,
  NestedPartPlacement,
  NestedSheet,
  NestingResult,
  PaperSpec,
  PatternPiece,
} from "../types/fitting";

export interface NestingOptions {
  paper: PaperSpec;
  scale: number;
  landscape: boolean;
  quantity: number; // number of complete fittings to nest
  partSpacing: number; // gap/kerf between nested parts (in fitting units, scaled)
  allowRotation: boolean; // allow 90-degree rotation for tighter packing
}

interface FreeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * MaxRects (Best-Short-Side-Fit) 2D Bin Packer for nesting flat-pattern parts
 * across architectural paper formats and standard 4x8 / 4x10 ft sheet-metal stock.
 */
class MaxRectsBin {
  public freeRects: FreeRect[];

  constructor(width: number, height: number) {
    this.freeRects = [{ x: 0, y: 0, w: width, h: height }];
  }

  public insert(
    w: number,
    h: number,
    allowRotate: boolean
  ): { x: number; y: number; w: number; h: number; rotated: boolean } | null {
    let bestScore1 = Infinity;
    let bestScore2 = Infinity;
    let bestRect: { x: number; y: number; w: number; h: number; rotated: boolean } | null = null;

    for (const free of this.freeRects) {
      // Orientation 0 deg
      if (w <= free.w + 1e-6 && h <= free.h + 1e-6) {
        const leftoverH = Math.abs(free.w - w);
        const leftoverV = Math.abs(free.h - h);
        const shortSide = Math.min(leftoverH, leftoverV);
        const longSide = Math.max(leftoverH, leftoverV);
        if (shortSide < bestScore1 || (shortSide === bestScore1 && longSide < bestScore2)) {
          bestScore1 = shortSide;
          bestScore2 = longSide;
          bestRect = { x: free.x, y: free.y, w, h, rotated: false };
        }
      }
      // Orientation 90 deg
      if (allowRotate && h <= free.w + 1e-6 && w <= free.h + 1e-6) {
        const leftoverH = Math.abs(free.w - h);
        const leftoverV = Math.abs(free.h - w);
        const shortSide = Math.min(leftoverH, leftoverV);
        const longSide = Math.max(leftoverH, leftoverV);
        if (shortSide < bestScore1 || (shortSide === bestScore1 && longSide < bestScore2)) {
          bestScore1 = shortSide;
          bestScore2 = longSide;
          bestRect = { x: free.x, y: free.y, w: h, h: w, rotated: true };
        }
      }
    }

    if (!bestRect) return null;

    this.splitFreeRects(bestRect);
    this.pruneFreeRects();
    return bestRect;
  }

  private splitFreeRects(used: { x: number; y: number; w: number; h: number }) {
    const next: FreeRect[] = [];
    for (const free of this.freeRects) {
      // Check intersection
      if (
        used.x >= free.x + free.w - 1e-6 ||
        used.x + used.w <= free.x + 1e-6 ||
        used.y >= free.y + free.h - 1e-6 ||
        used.y + used.h <= free.y + 1e-6
      ) {
        next.push(free);
        continue;
      }

      if (used.x > free.x + 1e-6) {
        next.push({ x: free.x, y: free.y, w: used.x - free.x, h: free.h });
      }
      if (used.x + used.w < free.x + free.w - 1e-6) {
        next.push({
          x: used.x + used.w,
          y: free.y,
          w: free.x + free.w - (used.x + used.w),
          h: free.h,
        });
      }
      if (used.y > free.y + 1e-6) {
        next.push({ x: free.x, y: free.y, w: free.w, h: used.y - free.y });
      }
      if (used.y + used.h < free.y + free.h - 1e-6) {
        next.push({
          x: free.x,
          y: used.y + used.h,
          w: free.w,
          h: free.y + free.h - (used.y + used.h),
        });
      }
    }
    this.freeRects = next;
  }

  private pruneFreeRects() {
    for (let i = 0; i < this.freeRects.length; i++) {
      for (let j = i + 1; j < this.freeRects.length; j++) {
        const a = this.freeRects[i];
        const b = this.freeRects[j];
        if (
          a.x >= b.x - 1e-6 &&
          a.y >= b.y - 1e-6 &&
          a.x + a.w <= b.x + b.w + 1e-6 &&
          a.y + a.h <= b.y + b.h + 1e-6
        ) {
          this.freeRects.splice(i, 1);
          i--;
          break;
        }
        if (
          b.x >= a.x - 1e-6 &&
          b.y >= a.y - 1e-6 &&
          b.x + b.w <= a.x + a.w + 1e-6 &&
          b.y + b.h <= a.y + a.h + 1e-6
        ) {
          this.freeRects.splice(j, 1);
          j--;
        }
      }
    }
  }
}

function pieceCutLength(piece: PatternPiece, scale: number): number {
  let len = 0;
  for (const line of piece.lines2D) {
    if (line.kind === "cut" || line.kind === "tab" || line.kind === "cutout") {
      len += Math.hypot(line.x2 - line.x1, line.y2 - line.y1) * scale;
    }
  }
  return len;
}

/**
 * Nests all developed parts (× quantity) onto the chosen architectural paper
 * or sheet-metal stock size at the selected scale.
 */
export function nestFittingOnSheets(fitting: BuiltFitting, opts: NestingOptions): NestingResult {
  const unitFactor = fitting.params.unit === "mm" ? 25.4 : 1.0;
  const sheetW = (opts.landscape ? opts.paper.heightIn : opts.paper.widthIn) * unitFactor;
  const sheetH = (opts.landscape ? opts.paper.widthIn : opts.paper.heightIn) * unitFactor;
  const margin = opts.paper.marginIn * unitFactor;
  const printableW = Math.max(1, sheetW - margin * 2);
  const printableH = Math.max(1, sheetH - margin * 2);
  const s = Math.max(0.02, opts.scale);
  const gap = Math.max(0, opts.partSpacing);
  const qty = Math.max(1, Math.min(24, Math.round(opts.quantity)));

  // Expand all parts × quantity
  interface PackItem {
    piece: PatternPiece;
    copyIndex: number;
    w: number;
    h: number;
    area: number;
  }

  const items: PackItem[] = [];
  for (let q = 0; q < qty; q++) {
    for (const piece of fitting.pieces) {
      const w = piece.bbox2D.width * s;
      const h = piece.bbox2D.height * s;
      items.push({
        piece,
        copyIndex: q + 1,
        w,
        h,
        area: piece.area * s * s,
      });
    }
  }

  // Sort descending by max dimension then area (yields tightest sheet utilization)
  items.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.area - a.area);

  const bins: MaxRectsBin[] = [];
  const placementsBySheet: NestedPartPlacement[][] = [];
  let oversizedCount = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const reqW = item.w + gap;
    const reqH = item.h + gap;

    // Check if part fits at all on a fresh sheet
    const fitsNormal = item.w <= printableW + 1e-4 && item.h <= printableH + 1e-4;
    const fitsRotated = opts.allowRotation && item.h <= printableW + 1e-4 && item.w <= printableH + 1e-4;

    if (!fitsNormal && !fitsRotated) {
      // Oversized part: place on its own dedicated sheet and flag it clearly
      oversizedCount++;
      const sheetIdx = bins.length;
      bins.push(new MaxRectsBin(0, 0));
      const rotateForBetterFit =
        opts.allowRotation &&
        Math.max(item.h / printableW, item.w / printableH) <
          Math.max(item.w / printableW, item.h / printableH);
      placementsBySheet.push([
        {
          placementId: `${item.piece.id}-c${item.copyIndex}-${i}`,
          piece: item.piece,
          copyIndex: item.copyIndex,
          sheetIndex: sheetIdx,
          x: margin,
          y: margin,
          rotationDeg: rotateForBetterFit ? 90 : 0,
          placedW: rotateForBetterFit ? item.h : item.w,
          placedH: rotateForBetterFit ? item.w : item.h,
          oversized: true,
        },
      ]);
      continue;
    }

    // Try existing bins first
    let placed = false;
    for (let b = 0; b < bins.length; b++) {
      const pos = bins[b].insert(reqW, reqH, opts.allowRotation);
      if (pos) {
        placementsBySheet[b].push({
          placementId: `${item.piece.id}-c${item.copyIndex}-${i}`,
          piece: item.piece,
          copyIndex: item.copyIndex,
          sheetIndex: b,
          x: margin + pos.x,
          y: margin + pos.y,
          rotationDeg: pos.rotated ? 90 : 0,
          placedW: pos.rotated ? item.h : item.w,
          placedH: pos.rotated ? item.w : item.h,
          oversized: false,
        });
        placed = true;
        break;
      }
    }

    if (!placed) {
      // Open a new sheet
      const sheetIdx = bins.length;
      const newBin = new MaxRectsBin(printableW + gap, printableH + gap);
      const pos = newBin.insert(reqW, reqH, opts.allowRotation) ?? {
        x: 0,
        y: 0,
        w: item.w,
        h: item.h,
        rotated: !fitsNormal && fitsRotated,
      };
      bins.push(newBin);
      placementsBySheet.push([
        {
          placementId: `${item.piece.id}-c${item.copyIndex}-${i}`,
          piece: item.piece,
          copyIndex: item.copyIndex,
          sheetIndex: sheetIdx,
          x: margin + pos.x,
          y: margin + pos.y,
          rotationDeg: pos.rotated ? 90 : 0,
          placedW: pos.rotated ? item.h : item.w,
          placedH: pos.rotated ? item.w : item.h,
          oversized: false,
        },
      ]);
    }
  }

  const sheetArea = sheetW * sheetH;
  const sheets: NestedSheet[] = placementsBySheet.map((placements, idx) => {
    const usedArea = placements.reduce((sum, p) => sum + p.piece.area * s * s, 0);
    const cutLength = placements.reduce((sum, p) => sum + pieceCutLength(p.piece, s), 0);
    const utilizationPct = Math.min(100, (usedArea / Math.max(1e-5, sheetArea)) * 100);
    return {
      sheetIndex: idx,
      placements,
      usedArea,
      sheetArea,
      utilizationPct,
      cutLength,
    };
  });

  const totalUsedArea = sheets.reduce((sum, sh) => sum + sh.usedArea, 0);
  const totalSheetArea = Math.max(1e-5, sheets.length * sheetArea);
  const overallUtilizationPct = Math.min(100, (totalUsedArea / totalSheetArea) * 100);
  const totalCutLength = sheets.reduce((sum, sh) => sum + sh.cutLength, 0);

  return {
    sheets,
    totalSheets: sheets.length,
    overallUtilizationPct,
    scrapPct: Math.max(0, 100 - overallUtilizationPct),
    totalCutLength,
    oversizedCount,
    sheetW,
    sheetH,
    margin,
    printableW,
    printableH,
  };
}

/**
 * Maps a point (px, py) from a piece's native 2D pattern coordinates into exact
 * nested sheet coordinates (taking into account scale and optional 90-degree rotation).
 */
export function mapPointToNestedSheet(
  px: number,
  py: number,
  placement: NestedPartPlacement,
  scale: number
): { x: number; y: number } {
  const bb = placement.piece.bbox2D;
  const lx = (px - bb.minX) * scale;
  const ly = (py - bb.minY) * scale;
  if (placement.rotationDeg === 90) {
    // 90° clockwise rotation inside [0..placedW] × [0..placedH]:
    // (lx, ly) -> (placedW - ly, lx)
    return {
      x: placement.x + (placement.placedW - ly),
      y: placement.y + lx,
    };
  }
  return {
    x: placement.x + lx,
    y: placement.y + ly,
  };
}
