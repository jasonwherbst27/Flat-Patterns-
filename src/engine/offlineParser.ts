import {
  BabyHatSize,
  BabyHatStyle,
  BabyShoeSize,
  BabyShoeStyle,
  CrochetCharacterId,
  CrochetYarnWeight,
  DiceColorThemeId,
  DiceShapeId,
  FacadeStyle,
  FittingParams,
  FittingType,
  MaterialPreset,
  PapercraftRing,
  QuiltBorderStyle,
  QuiltDesign,
  QuiltPaletteId,
  QuiltSizePreset,
  UnitSystem,
} from "../types/fitting";
import { FITTING_CATALOG } from "./presets";

function getDefaultsForType(type: FittingType, unit: UnitSystem): Partial<FittingParams> {
  const item = FITTING_CATALOG.find((c) => c.type === type);
  if (!item) return { fittingType: type };
  const scale = unit === "mm" ? 25.4 : 1;
  const d = item.defaults;
  const out: Partial<FittingParams> = { ...d, fittingType: type, unit };
  if (scale !== 1) {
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
        (out as Record<string, unknown>)[k] = Math.round((d[k] as number) * scale);
      }
    }
    if (d.papercraftRings) {
      out.papercraftRings = d.papercraftRings.map((r) => ({
        ...r,
        y: Math.round(r.y * scale),
        radiusX: Math.round(r.radiusX * scale),
        radiusZ: Math.round(r.radiusZ * scale),
        offsetX: r.offsetX ? Math.round(r.offsetX * scale) : 0,
        offsetZ: r.offsetZ ? Math.round(r.offsetZ * scale) : 0,
      }));
    }
  }
  return out;
}

export interface OfflineParseResult {
  patch: Partial<FittingParams>;
  summary: string;
}

/**
 * 100% offline natural-language command parser for FoldCraft.
 * Understands HVAC fittings, sewing & quilting presets, all 9 Futurama crochet characters,
 * tabletop gaming terrain, materials, units, and numeric dimensions with zero network calls.
 */
export function parseOfflineCommand(
  rawInput: string,
  currentUnit: UnitSystem
): OfflineParseResult {
  const text = rawInput.trim();
  const lower = text.toLowerCase();
  const patch: Partial<FittingParams> = {};
  const notes: string[] = [];

  // 1. Detect unit override
  let unit: UnitSystem = currentUnit;
  if (/\b(mm|millimeter|millimeters|millimetre|cm|centimeter)\b/.test(lower)) {
    unit = "mm";
    patch.unit = "mm";
    notes.push("Metric (mm)");
  } else if (/\b(in|inch|inches|")\b/.test(lower)) {
    unit = "in";
    patch.unit = "in";
    notes.push("Imperial (in)");
  }

  // 2. Detect Futurama Crochet Characters first (high specificity)
  const crochetCharMap: Array<[RegExp, CrochetCharacterId, string]> = [
    [/\b(fry|philip)\b/, "fry", "Philip J. Fry"],
    [/\b(leela|turanga)\b/, "leela", "Turanga Leela"],
    [/\b(bender|rodriguez)\b/, "bender", "Bender"],
    [/\b(farnsworth|professor|hubert)\b/, "farnsworth", "Prof. Farnsworth"],
    [/\b(zoidberg|doctor zoidberg|dr\.?\s*zoidberg)\b/, "zoidberg", "Dr. Zoidberg"],
    [/\b(amy|wong)\b/, "amy", "Amy Wong"],
    [/\b(hermes|conrad)\b/, "hermes", "Hermes Conrad"],
    [/\b(nibbler|lord nibbler)\b/, "nibbler", "Lord Nibbler"],
    [/\b(zapp|brannigan)\b/, "zapp", "Zapp Brannigan"],
  ];

  let detectedType: FittingType | null = null;
  for (const [rx, charId, label] of crochetCharMap) {
    if (rx.test(lower)) {
      detectedType = "crochet_character";
      patch.crochetCharacter = charId;
      notes.push(`Crochet: ${label}`);
      break;
    }
  }

  // 2b. Detect D&D / Standard Dice (Papercraft, Sewing Pillow, or Crochet)
  const diceMatch = lower.match(
    /\b(d4|d6|d8|d100|d%|d10|d12|d20|dice|die|tetrahedron|octahedron|dodecahedron|icosahedron|trapezohedron|percentile)\b/
  );
  if (!detectedType && diceMatch) {
    if (/\b(crochet|amigurumi|yarn)\b/.test(lower)) {
      detectedType = "crochet_dice";
      notes.push("Crochet Dice");
    } else if (/\b(pillow|plush|sew|sewing|fabric|cushion)\b/.test(lower)) {
      detectedType = "sewing_dice_pillow";
      notes.push("Dice Pillow");
    } else {
      detectedType = "papercraft_dice";
      notes.push("Papercraft Dice");
    }
  }

  // 3. Detect other fitting / craft families if not matched above
  if (!detectedType) {
    const typeRules: Array<[RegExp, FittingType, string]> = [
      [/\b(crochet|amigurumi|plush|futurama)\b/, "crochet_character", "Crochet Character"],
      [/\b(quilt|patchwork|sawtooth|pinwheel|ohio star|log cabin|churn dash|flying geese|nine patch|chevron|sacred geometry|flower of life|metatron|sri yantra|vesica|golden ratio|golden spiral|fibonacci|merkaba)\b/, "sewing_quilt", "Quilt Pattern"],
      [/\b(baby shoe|toddler shoe|moccasin|mary jane|bootie|oxford|shoe)\b/, "sewing_baby_shoe", "Baby/Toddler Shoe"],
      [/\b(baby hat|toddler hat|sun hat|beanie|bonnet|pixie|earflap|pilot hat|hat)\b/, "sewing_baby_hat", "Baby/Toddler Hat"],
      [/\b(cottage|house|tavern|cabin)\b/, "tabletop_cottage", "Tabletop Cottage"],
      [/\b(tower|turret|castle|lighthouse)\b/, "tabletop_tower", "Tabletop Tower"],
      [/\b(bunker|sci-fi|scifi|outpost|fortress)\b/, "tabletop_bunker", "Sci-Fi Bunker"],
      [/\b(stair|stairs|staircase|riser|steps)\b/, "tabletop_stairs", "Tabletop Stairs"],
      [/\b(square\s*to\s*round|sq\s*to\s*rd|s2r|transition)\b/, "square_to_round", "Square-to-Round"],
      [/\b(rect(?:angular)?\s*taper|taper|hopper|chute)\b/, "rect_taper", "Rectangular Taper"],
      [/\b(reducer|cone|frustum|concentric|eccentric)\b/, "round_reducer", "Round Reducer"],
      [/\b(rect(?:angular)?\s*elbow|square\s*elbow)\b/, "rect_elbow", "Rectangular Elbow"],
      [/\b(elbow|gore|bend|90\s*deg|45\s*deg)\b/, "round_elbow", "Round Gore Elbow"],
      [/\b(tee|saddle|branch|takeoff)\b/, "pipe_tee", "Pipe Saddle Tee"],
      [/\b(wye|y-branch|pants|breeching)\b/, "pants_wye", "Pants Wye"],
      [/\b(ogee|offset|s-offset)\b/, "ogee_offset", "Ogee Offset"],
      [/\b(register|boot|floor\s*boot)\b/, "register_boot", "Register Boot"],
      [/\b(flashing|roof\s*jack|pitch|chimney)\b/, "roof_flashing", "Roof Flashing"],
      [/\b(hood|exhaust|canopy)\b/, "exhaust_hood", "Exhaust Hood"],
      [/\b(papercraft|vase|trophy|lantern|loft)\b/, "papercraft_loft", "Papercraft Loft"],
    ];
    for (const [rx, ft, label] of typeRules) {
      if (rx.test(lower)) {
        detectedType = ft;
        notes.push(label);
        break;
      }
    }
  }

  if (detectedType) {
    const base = getDefaultsForType(detectedType, unit);
    Object.assign(patch, base, patch);
    patch.fittingType = detectedType;
  }

  // 4. Crochet specific options
  const yarnMap: Array<[RegExp, CrochetYarnWeight, string]> = [
    [/\bsuper\s*bulky\b/, "super_bulky", "Super Bulky"],
    [/\bbulky\b/, "bulky", "Bulky"],
    [/\bworsted\b/, "worsted", "Worsted"],
    [/\bdk\b/, "dk", "DK"],
    [/\bsport\b/, "sport", "Sport"],
  ];
  for (const [rx, w, label] of yarnMap) {
    if (rx.test(lower)) {
      patch.crochetYarnWeight = w;
      notes.push(`${label} yarn`);
      break;
    }
  }
  if (/\buk\b/.test(lower)) {
    patch.crochetTerminology = "UK";
    notes.push("UK terms");
  } else if (/\bus\b/.test(lower)) {
    patch.crochetTerminology = "US";
    notes.push("US terms");
  }

  // 5. Sewing Baby Shoe / Hat options
  const shoeStyleMap: Array<[RegExp, BabyShoeStyle]> = [
    [/\bmoccasin\b/, "moccasin"],
    [/\bmary\s*jane\b/, "mary_jane"],
    [/\bbootie\b/, "bootie"],
    [/\boxford\b/, "oxford"],
  ];
  for (const [rx, st] of shoeStyleMap) {
    if (rx.test(lower)) patch.babyShoeStyle = st;
  }
  const shoeSizeMatch = lower.match(/\b(?:size\s*)?(nb|newborn|10|[1-9])\b/);
  if (shoeSizeMatch && (detectedType === "sewing_baby_shoe" || /\bshoe|moccasin|bootie|oxford\b/.test(lower))) {
    const raw = shoeSizeMatch[1];
    patch.babyShoeSize = (raw === "nb" || raw === "newborn" ? "nb" : `s${raw}`) as BabyShoeSize;
    notes.push(`Size ${raw.toUpperCase()}`);
  }

  const hatStyleMap: Array<[RegExp, BabyHatStyle]> = [
    [/\bsun\s*hat\b/, "sun_hat"],
    [/\bbeanie\b/, "beanie_6panel"],
    [/\bpixie|bonnet\b/, "pixie_bonnet"],
    [/\bpilot|earflap\b/, "pilot_earflap"],
  ];
  for (const [rx, hs] of hatStyleMap) {
    if (rx.test(lower)) patch.babyHatStyle = hs;
  }
  const hatSizeMap: Array<[RegExp, BabyHatSize]> = [
    [/\bpreemie\b/, "preemie"],
    [/\b(newborn|nb)\b/, "nb"],
    [/\b3[\s-]*6\s*m\b/, "3_6m"],
    [/\b6[\s-]*12\s*m\b/, "6_12m"],
    [/\b12[\s-]*24\s*m\b/, "12_24m"],
    [/\b2[\s-]*4\s*t\b/, "2_4t"],
    [/\b4[\s-]*6\s*y\b/, "4_6y"],
  ];
  for (const [rx, sz] of hatSizeMap) {
    if (rx.test(lower) && (detectedType === "sewing_baby_hat" || /\bhat|beanie|bonnet\b/.test(lower))) {
      patch.babyHatSize = sz;
    }
  }

  // 5b. Dice shape & colorway detection
  const diceShapeMap: Array<[RegExp, DiceShapeId, string]> = [
    [/\b(d4|tetrahedron)\b/, "d4", "D4"],
    [/\b(d100|d%|percentile)\b/, "d100", "D100"],
    [/\b(d10|trapezohedron)\b/, "d10", "D10"],
    [/\b(d12|dodecahedron)\b/, "d12", "D12"],
    [/\b(d20|icosahedron)\b/, "d20", "D20"],
    [/\b(d8|octahedron)\b/, "d8", "D8"],
    [/\b(pip|pips|standard die|regular die|regular dice|board game)\b/, "d6_pips", "D6 (Pips)"],
    [/\bd6\b/, /\b(num|number|numbered|rpg)\b/.test(lower) ? "d6_num" : "d6_pips", "D6"],
  ];
  for (const [rx, ds, label] of diceShapeMap) {
    if (rx.test(lower)) {
      patch.diceShape = ds;
      notes.push(label);
      break;
    }
  }

  const diceThemeMap: Array<[RegExp, DiceColorThemeId]> = [
    [/\b(ivory|white|classic)\b/, "ivory_classic"],
    [/\b(indigo|blue|arcane)\b/, "arcane_indigo"],
    [/\b(crimson|red|dragon)\b/, "dragon_crimson"],
    [/\b(emerald|green|forest|ranger)\b/, "forest_emerald"],
    [/\b(amethyst|purple|violet|feywild)\b/, "royal_amethyst"],
    [/\b(sage|pastel|nursery)\b/, "nursery_pastel"],
  ];
  if (
    detectedType === "papercraft_dice" ||
    detectedType === "sewing_dice_pillow" ||
    detectedType === "crochet_dice"
  ) {
    for (const [rx, dt] of diceThemeMap) {
      if (rx.test(lower)) {
        patch.diceColorTheme = dt;
        break;
      }
    }
  }

  // 6. Quilt options (design, border, size, palette)
  const quiltDesignMap: Array<[RegExp, QuiltDesign]> = [
    [/\bnine\s*patch\b/, "nine_patch"],
    [/\bpinwheel\b/, "pinwheel"],
    [/\bflying\s*geese\b/, "flying_geese"],
    [/\bohio\s*star\b/, "ohio_star"],
    [/\blog\s*cabin\b/, "log_cabin"],
    [/\bsawtooth\s*star\b/, "sawtooth_star"],
    [/\bchurn\s*dash\b/, "churn_dash"],
    [/\bchevron\b/, "chevron_hst"],
    [/\bflower\s*of\s*life\b/, "flower_of_life"],
    [/\bmetatron/, "metatrons_cube"],
    [/\bsri\s*yantra|yantra\b/, "sri_yantra"],
    [/\bvesica|mandala\b/, "vesica_mandala"],
    [/\bgolden\s*(ratio|spiral)|fibonacci\b/, "golden_spiral"],
    [/\bmerkaba|star\s*tetrahedron\b/, "merkaba_star"],
    [/\bsacred\s*geometry\b/, "flower_of_life"],
  ];
  for (const [rx, qd] of quiltDesignMap) {
    if (rx.test(lower)) patch.quiltDesign = qd;
  }

  const quiltBorderMap: Array<[RegExp, QuiltBorderStyle]> = [
    [/\bno\s*border\b/, "none"],
    [/\bsingle\s*border\b/, "single"],
    [/\bdouble\s*border\b/, "double"],
    [/\bpiano|triple\b/, "triple_piano"],
    [/\bcheckerboard\b/, "checkerboard"],
    [/\bsawtooth\s*border\b/, "sawtooth_border"],
    [/\bcornerstone\b/, "cornerstone_frame"],
  ];
  for (const [rx, qb] of quiltBorderMap) {
    if (rx.test(lower)) patch.quiltBorderStyle = qb;
  }

  const quiltSizeMap: Array<[RegExp, QuiltSizePreset]> = [
    [/\b(mini|wall)\b/, "wall_mini"],
    [/\b(crib|baby)\b/, "baby_crib"],
    [/\btoddler\b/, "toddler"],
    [/\b(lap|throw)\b/, "lap_throw"],
    [/\btwin\b/, "twin"],
    [/\bqueen\b/, "queen"],
    [/\bking\b/, "king"],
  ];
  for (const [rx, qs] of quiltSizeMap) {
    if (rx.test(lower) && (detectedType === "sewing_quilt" || /\bquilt\b/.test(lower))) {
      patch.quiltSizePreset = qs;
    }
  }

  const quiltPaletteMap: Array<[RegExp, QuiltPaletteId]> = [
    [/\bcelestial|midnight|gold\b/, "celestial_gold"],
    [/\blotus|amethyst|purple\b/, "lotus_amethyst"],
    [/\bindigo|blue\b/, "heirloom_indigo"],
    [/\bsage|meadow|green\b/, "meadow_sage"],
    [/\bpastel|nursery\b/, "nursery_pastel"],
    [/\bbauhaus|modern\b/, "modern_bauhaus"],
    [/\bautumn|spice\b/, "autumn_spice"],
    [/\bmonochrome|linen\b/, "monochrome_linen"],
  ];
  for (const [rx, qp] of quiltPaletteMap) {
    if (rx.test(lower) && (detectedType === "sewing_quilt" || /\bquilt\b/.test(lower))) {
      patch.quiltPalette = qp;
    }
  }

  // 7. Tabletop facade & material overrides
  const facadeMap: Array<[RegExp, FacadeStyle]> = [
    [/\bstone\b/, "stone"],
    [/\btimber\b/, "timber"],
    [/\bbrick\b/, "brick"],
    [/\bsci-?fi\b/, "scifi"],
  ];
  for (const [rx, f] of facadeMap) {
    if (rx.test(lower)) patch.facadeStyle = f;
  }

  const materialMap: Array<[RegExp, MaterialPreset]> = [
    [/\bgalvanized\b/, "galvanized"],
    [/\bcopper\b/, "copper"],
    [/\bstainless\b/, "stainless"],
    [/\bkraft\b/, "kraft"],
    [/\bcardstock\b/, "cardstock"],
    [/\bcotton\b/, "cotton"],
    [/\blinen\b/, "linen"],
    [/\bleather\b/, "leather"],
    [/\byarn\b/, "yarn"],
  ];
  for (const [rx, mat] of materialMap) {
    if (rx.test(lower)) patch.materialPreset = mat;
  }

  // 8. Parse numeric dimensions: e.g. "12x10", "8 round", "14 tall", "6 gore", "90 deg", "6:12 pitch"
  const isQuiltCmd =
    detectedType === "sewing_quilt" ||
    /\b(col|cols|column|columns|row|rows|block|blocks)\b/.test(lower);
  const dimPairs = [...lower.matchAll(/(\d+(?:\.\d+)?)\s*(?:x|by|×)\s*(\d+(?:\.\d+)?)/g)];
  if (isQuiltCmd) {
    if (dimPairs.length >= 1) {
      const c = Math.max(1, Math.min(12, Math.round(parseFloat(dimPairs[0][1]))));
      const r = Math.max(1, Math.min(12, Math.round(parseFloat(dimPairs[0][2]))));
      patch.quiltCols = c;
      patch.quiltRows = r;
      notes.push(`${c}×${r} blocks`);
    }
    const colMatch = lower.match(/(\d+)\s*(?:col|cols|column|columns)\b/);
    if (colMatch) {
      patch.quiltCols = Math.max(1, Math.min(12, parseInt(colMatch[1], 10)));
      notes.push(`${patch.quiltCols} cols`);
    }
    const rowMatch = lower.match(/(\d+)\s*(?:row|rows)\b/);
    if (rowMatch) {
      patch.quiltRows = Math.max(1, Math.min(12, parseInt(rowMatch[1], 10)));
      notes.push(`${patch.quiltRows} rows`);
    }
    const blkSizeMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:in|inch|inches|mm|")?\s*(?:block|blocks|sq|square)\b/);
    if (blkSizeMatch) {
      const sz = parseFloat(blkSizeMatch[1]);
      if (sz >= 2) {
        patch.quiltBlockSize = sz;
        notes.push(`${sz} block size`);
      }
    }
  } else {
    if (dimPairs.length >= 1) {
      patch.inletWidth = parseFloat(dimPairs[0][1]);
      patch.inletDepth = parseFloat(dimPairs[0][2]);
      notes.push(`${dimPairs[0][1]}×${dimPairs[0][2]}`);
    }
    if (dimPairs.length >= 2) {
      patch.outletWidth = parseFloat(dimPairs[1][1]);
      patch.outletDepth = parseFloat(dimPairs[1][2]);
      notes.push(`to ${dimPairs[1][1]}×${dimPairs[1][2]}`);
    }
  }

  const roundMatch = lower.match(/(?:to\s*)?(\d+(?:\.\d+)?)\s*(?:in|inch|inches|mm|")?\s*(?:round|dia|diameter|pipe)\b/);
  if (roundMatch) {
    const d = parseFloat(roundMatch[1]);
    if (dimPairs.length >= 1 || /\bto\b/.test(roundMatch[0])) {
      patch.outletDiameter = d;
    } else {
      patch.inletDiameter = d;
    }
    notes.push(`Ø${d}`);
  }

  const tallMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:in|inch|inches|mm|")?\s*(?:tall|high|height|long)\b/);
  if (tallMatch) {
    patch.height = parseFloat(tallMatch[1]);
    notes.push(`H=${tallMatch[1]}`);
  }

  const goreMatch = lower.match(/(\d+)\s*(?:gore|gores|piece|pieces|segment|segments)\b/);
  if (goreMatch) {
    patch.goreCount = Math.max(2, Math.min(9, parseInt(goreMatch[1], 10)));
    notes.push(`${patch.goreCount} gores`);
  }

  const degMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:deg|degree|degrees|°)\b/);
  if (degMatch) {
    const angle = Math.max(15, Math.min(180, parseFloat(degMatch[1])));
    if (detectedType === "pipe_tee") {
      patch.branchAngle = Math.min(90, Math.max(30, angle));
    } else {
      patch.elbowAngle = angle;
    }
    notes.push(`${angle}°`);
  }

  const pitchMatch = lower.match(/(\d+(?:\.\d+)?)\s*[:/]\s*12\b/);
  if (pitchMatch) {
    patch.roofPitch = Math.max(1, Math.min(18, parseFloat(pitchMatch[1])));
    notes.push(`${patch.roofPitch}:12 pitch`);
  }

  const offsetMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:in|inch|inches|mm|")?\s*offset\b/);
  if (offsetMatch) {
    patch.offsetX = parseFloat(offsetMatch[1]);
    notes.push(`Offset ${patch.offsetX}`);
  }

  const summary =
    notes.length > 0
      ? `Applied offline command: ${notes.join(" · ")}`
      : "No recognized pattern keyword or dimension found. Try e.g. '12x12 to 8 round 14 tall', 'Bender worsted UK', or 'Ohio star queen quilt'.";

  return { patch, summary };
}

/**
 * 100% offline local HTML5 Canvas Silhouette Extractor.
 * Reads an uploaded image onto an offscreen canvas, estimates background color from the 4 corners,
 * measures foreground silhouette spans across 7 vertical bands, and outputs foldable papercraft rings.
 */
export async function extractSilhouetteRingsFromImage(
  imageDataUrl: string,
  targetHeight: number,
  unit: UnitSystem,
  styleNote: string
): Promise<{
  objectName: string;
  sides: number;
  rings: PapercraftRing[];
  notes: string;
}> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 128;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas 2D context unavailable.");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);

        // Fit image preserving aspect ratio inside 128×128
        const scale = Math.min(size / img.width, size / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (size - drawW) / 2;
        const dy = (size - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);

        const imgData = ctx.getImageData(0, 0, size, size).data;

        // Sample 4 corner pixels to estimate background RGB
        const sampleRGB = (x: number, y: number): [number, number, number] => {
          const idx = (y * size + x) * 4;
          return [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
        };
        const corners = [
          sampleRGB(2, 2),
          sampleRGB(size - 3, 2),
          sampleRGB(2, size - 3),
          sampleRGB(size - 3, size - 3),
        ];
        const bgR = corners.reduce((s, c) => s + c[0], 0) / 4;
        const bgG = corners.reduce((s, c) => s + c[1], 0) / 4;
        const bgB = corners.reduce((s, c) => s + c[2], 0) / 4;

        // Threshold foreground pixels
        const threshold = 36;
        let minY = size;
        let maxY = 0;
        const rowBounds: Array<{ minX: number; maxX: number } | null> = new Array(size).fill(null);

        for (let y = 0; y < size; y++) {
          let rMinX = size;
          let rMaxX = -1;
          for (let x = 0; x < size; x++) {
            const idx = (y * size + x) * 4;
            const dr = imgData[idx] - bgR;
            const dg = imgData[idx + 1] - bgG;
            const db = imgData[idx + 2] - bgB;
            const dist = Math.hypot(dr, dg, db);
            if (dist > threshold) {
              if (x < rMinX) rMinX = x;
              if (x > rMaxX) rMaxX = x;
            }
          }
          if (rMaxX >= rMinX) {
            rowBounds[y] = { minX: rMinX, maxX: rMaxX };
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }

        const heightPx = Math.max(8, maxY - minY);
        const aspectUnitsPerPx = targetHeight / heightPx;
        const sliceCount = 7;
        const rings: PapercraftRing[] = [];
        const minR = unit === "mm" ? 12 : 0.45;
        const maxR = targetHeight * 0.52;

        for (let i = 0; i < sliceCount; i++) {
          const frac = i / (sliceCount - 1); // 0 = bottom, 1 = top
          const sampleY = Math.round(maxY - frac * (maxY - minY));
          // Average over a 5-row vertical window for clean smooth silhouette radii
          let spanSum = 0;
          let centerSum = 0;
          let count = 0;
          for (let oy = -2; oy <= 2; oy++) {
            const ry = Math.max(0, Math.min(size - 1, sampleY + oy));
            const b = rowBounds[ry];
            if (b) {
              spanSum += b.maxX - b.minX + 1;
              centerSum += (b.minX + b.maxX) * 0.5;
              count++;
            }
          }
          const avgSpanPx = count > 0 ? spanSum / count : heightPx * (0.28 + 0.16 * Math.sin(frac * Math.PI));
          const avgCenterPx = count > 0 ? centerSum / count : size * 0.5;
          const radiusX = Math.max(minR, Math.min(maxR, (avgSpanPx * 0.5) * aspectUnitsPerPx));
          const radiusZ = Number((radiusX * 0.92).toFixed(2));
          const offsetX = Number((((avgCenterPx - size * 0.5) * aspectUnitsPerPx) * 0.35).toFixed(2));

          rings.push({
            y: Number((frac * targetHeight).toFixed(2)),
            radiusX: Number(radiusX.toFixed(2)),
            radiusZ,
            offsetX,
            offsetZ: 0,
            twistDeg: 0,
          });
        }

        const noteLower = styleNote.toLowerCase();
        const sides = noteLower.includes("hex")
          ? 6
          : noteLower.includes("smooth") || noteLower.includes("round")
          ? 12
          : 8;

        resolve({
          objectName: styleNote.trim() ? `${styleNote.trim().slice(0, 28)} Loft` : "Photo Silhouette Loft",
          sides,
          rings,
          notes: `Extracted ${sliceCount} elevation rings locally from silhouette (${sides}-sided foldable facets).`,
        });
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error("Could not decode the selected image."));
    img.src = imageDataUrl;
  });
}
