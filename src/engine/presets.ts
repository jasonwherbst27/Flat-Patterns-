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
  PaperSpec,
  PapercraftRing,
  QuiltBorderStyle,
  QuiltDesign,
  QuiltPaletteId,
  QuiltSizePreset,
  SeamLockType,
  SheetGaugeSpec,
} from "../types/fitting";

export const FACADE_STYLES: Array<{ id: FacadeStyle; label: string; description: string }> = [
  { id: "timber", label: "Medieval Half-Timber", description: "Framed posts, sills, and diagonal braces" },
  { id: "stone", label: "Ashlar Stone Masonry", description: "Running-bond dungeon/castle stone blocks" },
  { id: "brick", label: "Running-Bond Brick", description: "Fine architectural brick courses" },
  { id: "scifi", label: "Sci-Fi Armor Plating", description: "Beveled bulkhead panels and corner vents" },
  { id: "none", label: "Clean / Unetched", description: "Blank wall faces for hand painting" },
];

export const SHEET_GAUGES: SheetGaugeSpec[] = [
  {
    id: "ga26",
    label: "26 ga Galvanized (0.0217 in / 0.55 mm)",
    category: "HVAC Sheet Metal",
    thicknessIn: 0.0217,
    defaultKFactor: 0.38,
    defaultBendRadiusIn: 0.03,
  },
  {
    id: "ga24",
    label: "24 ga Galvanized (0.0276 in / 0.70 mm)",
    category: "HVAC Sheet Metal",
    thicknessIn: 0.0276,
    defaultKFactor: 0.4,
    defaultBendRadiusIn: 0.035,
  },
  {
    id: "ga22",
    label: "22 ga Galvanized (0.0336 in / 0.85 mm)",
    category: "HVAC Sheet Metal",
    thicknessIn: 0.0336,
    defaultKFactor: 0.42,
    defaultBendRadiusIn: 0.045,
  },
  {
    id: "ga20",
    label: "20 ga Mild/Galv (0.0396 in / 1.00 mm)",
    category: "HVAC Sheet Metal",
    thicknessIn: 0.0396,
    defaultKFactor: 0.44,
    defaultBendRadiusIn: 0.055,
  },
  {
    id: "ga18",
    label: "18 ga Sheet Metal (0.0516 in / 1.31 mm)",
    category: "HVAC Sheet Metal",
    thicknessIn: 0.0516,
    defaultKFactor: 0.45,
    defaultBendRadiusIn: 0.07,
  },
  {
    id: "ga16",
    label: "16 ga Heavy Duct (0.0635 in / 1.61 mm)",
    category: "HVAC Sheet Metal",
    thicknessIn: 0.0635,
    defaultKFactor: 0.46,
    defaultBendRadiusIn: 0.09,
  },
  {
    id: "card_65lb",
    label: "65 lb Cover Cardstock (176 gsm / 0.24 mm)",
    category: "Papercraft Stock",
    thicknessIn: 0.0095,
    defaultKFactor: 0.5,
    defaultBendRadiusIn: 0.01,
  },
  {
    id: "card_110lb",
    label: "110 lb Heavy Cardstock (300 gsm / 0.36 mm)",
    category: "Papercraft Stock",
    thicknessIn: 0.014,
    defaultKFactor: 0.5,
    defaultBendRadiusIn: 0.015,
  },
  {
    id: "chipboard",
    label: "Architectural Chipboard (1.0 mm / 0.040 in)",
    category: "Papercraft Stock",
    thicknessIn: 0.04,
    defaultKFactor: 0.48,
    defaultBendRadiusIn: 0.04,
  },
  {
    id: "quilting_cotton",
    label: "Quilting Cotton (145 gsm / 0.012 in)",
    category: "Sewing & Quilting Fabrics",
    thicknessIn: 0.012,
    defaultKFactor: 0.5,
    defaultBendRadiusIn: 0.01,
  },
  {
    id: "canvas_linen",
    label: "Linen / Midweight Canvas (240 gsm / 0.022 in)",
    category: "Sewing & Quilting Fabrics",
    thicknessIn: 0.022,
    defaultKFactor: 0.5,
    defaultBendRadiusIn: 0.02,
  },
  {
    id: "soft_leather",
    label: "Soft Baby Moccasin Leather (2–3 oz / 0.045 in)",
    category: "Sewing & Quilting Fabrics",
    thicknessIn: 0.045,
    defaultKFactor: 0.5,
    defaultBendRadiusIn: 0.04,
  },
];

export interface SeamLockSpec {
  id: SeamLockType;
  label: string;
  recommendedAllowanceIn: number;
  description: string;
}

export const SEAM_LOCK_SPECS: SeamLockSpec[] = [
  {
    id: "lap",
    label: "Lap / Rivet Seam",
    recommendedAllowanceIn: 0.5,
    description: "Standard single-fold chamfered overlap for spot welding, rivets, or screws.",
  },
  {
    id: "pittsburgh",
    label: "Pittsburgh Lock (Pocket + Flange)",
    recommendedAllowanceIn: 1.0,
    description: "Classic HVAC duct lock with 1\" female pocket (dual brake scores) and corner relief notches.",
  },
  {
    id: "standing",
    label: "Standing Seam (Double Fold)",
    recommendedAllowanceIn: 0.875,
    description: "Rigid exterior double-folded standing rib with dual score lines for structural stiffness.",
  },
  {
    id: "grooved",
    label: "Grooved / Flat Lock",
    recommendedAllowanceIn: 0.625,
    description: "Interlocking folded hem seam used on round pipe and cylindrical duct wrappers.",
  },
  {
    id: "glue_tab",
    label: "Papercraft Glue Tab",
    recommendedAllowanceIn: 0.375,
    description: "22° tapered adhesive tab for crisp cardstock & architectural scale-model assembly.",
  },
  {
    id: "sewing_seam",
    label: "Sewing / Quilting Seam Allowance",
    recommendedAllowanceIn: 0.25,
    description: "Uniform square fabric seam allowance (1/4\" for quilting, 3/8\" for baby shoes & hats) with stitch line.",
  },
];

// ============================================================================
// SEWING & QUILTING SIZE CHARTS, STYLES & PALETTES
// ============================================================================

export interface BabyShoeSizeSpec {
  id: BabyShoeSize;
  label: string;
  ageRange: string;
  soleLengthIn: number;
  soleWidthIn: number;
  ankleHeightIn: number;
}

export const BABY_SHOE_SIZES: BabyShoeSizeSpec[] = [
  { id: "nb", label: "Newborn (Size 0 · 0–3M)", ageRange: "0–3M", soleLengthIn: 3.5, soleWidthIn: 1.75, ankleHeightIn: 1.6 },
  { id: "s1", label: "Baby 1 (3–6M)", ageRange: "3–6M", soleLengthIn: 3.85, soleWidthIn: 1.9, ankleHeightIn: 1.75 },
  { id: "s2", label: "Baby 2 (6–9M)", ageRange: "6–9M", soleLengthIn: 4.2, soleWidthIn: 2.05, ankleHeightIn: 1.85 },
  { id: "s3", label: "Baby 3 (9–12M)", ageRange: "9–12M", soleLengthIn: 4.5, soleWidthIn: 2.15, ankleHeightIn: 2.0 },
  { id: "s4", label: "Baby 4 (12–18M)", ageRange: "12–18M", soleLengthIn: 4.85, soleWidthIn: 2.25, ankleHeightIn: 2.15 },
  { id: "s5", label: "Toddler 5 (18–24M)", ageRange: "18–24M", soleLengthIn: 5.2, soleWidthIn: 2.4, ankleHeightIn: 2.3 },
  { id: "s6", label: "Toddler 6 (2–2.5Y)", ageRange: "2–2.5Y", soleLengthIn: 5.5, soleWidthIn: 2.5, ankleHeightIn: 2.45 },
  { id: "s7", label: "Toddler 7 (2.5–3Y)", ageRange: "2.5–3Y", soleLengthIn: 5.85, soleWidthIn: 2.6, ankleHeightIn: 2.6 },
  { id: "s8", label: "Toddler 8 (3–3.5Y)", ageRange: "3–3.5Y", soleLengthIn: 6.2, soleWidthIn: 2.75, ankleHeightIn: 2.75 },
  { id: "s9", label: "Toddler 9 (3.5–4Y)", ageRange: "3.5–4Y", soleLengthIn: 6.5, soleWidthIn: 2.85, ankleHeightIn: 2.9 },
  { id: "s10", label: "Toddler 10 (4Y)", ageRange: "4Y", soleLengthIn: 6.85, soleWidthIn: 2.95, ankleHeightIn: 3.05 },
];

export const BABY_SHOE_STYLES: Array<{ id: BabyShoeStyle; label: string; description: string }> = [
  { id: "moccasin", label: "Soft-Sole Moccasin", description: "Gathered toe vamp, heel counter & elastic ankle fringe collar" },
  { id: "mary_jane", label: "Mary Jane T-Strap", description: "Rounded toe vamp, heel quarter & button instep strap" },
  { id: "bootie", label: "Cuffed Crib Bootie", description: "High-ankle cozy bootie with fold-over contrast cuff" },
  { id: "oxford", label: "Toddler Lace-Up Oxford", description: "Structured vamp, twin eye-stay quarters & center tongue" },
];

export interface BabyHatSizeSpec {
  id: BabyHatSize;
  label: string;
  headCircIn: number;
  crownHeightIn: number;
  brimWidthIn: number;
}

export const BABY_HAT_SIZES: BabyHatSizeSpec[] = [
  { id: "preemie", label: "Preemie (13.5\" head)", headCircIn: 13.5, crownHeightIn: 4.5, brimWidthIn: 1.5 },
  { id: "nb", label: "Newborn 0–3M (15\" head)", headCircIn: 15.0, crownHeightIn: 5.0, brimWidthIn: 1.75 },
  { id: "3_6m", label: "Baby 3–6M (16.5\" head)", headCircIn: 16.5, crownHeightIn: 5.5, brimWidthIn: 2.0 },
  { id: "6_12m", label: "Baby 6–12M (17.5\" head)", headCircIn: 17.5, crownHeightIn: 6.0, brimWidthIn: 2.25 },
  { id: "12_24m", label: "Toddler 1–2Y (18.5\" head)", headCircIn: 18.5, crownHeightIn: 6.4, brimWidthIn: 2.5 },
  { id: "2_4t", label: "Toddler 2–4T (19.5\" head)", headCircIn: 19.5, crownHeightIn: 6.8, brimWidthIn: 2.75 },
  { id: "4_6y", label: "Child 4–6Y (20.5\" head)", headCircIn: 20.5, crownHeightIn: 7.2, brimWidthIn: 3.0 },
];

export const BABY_HAT_STYLES: Array<{ id: BabyHatStyle; label: string; description: string }> = [
  { id: "sun_hat", label: "Reversible Sun / Bucket Hat", description: "Flat circular crown, tapered side band, flared brim & optional chin ties" },
  { id: "beanie_6panel", label: "6-Panel Dome Beanie", description: "Contoured petal crown gores with fold-over stretch cuff band" },
  { id: "pixie_bonnet", label: "Vintage Pixie Bonnet", description: "Pointed left & right hood panels, folded face trim & tie straps" },
  { id: "pilot_earflap", label: "Aviator Earflap Cap", description: "Multi-gore dome crown, contoured earflaps & front sun visor" },
];

export interface QuiltSizePresetSpec {
  id: QuiltSizePreset;
  label: string;
  cols: number;
  rows: number;
  blockSizeIn: number;
  sashingIn: number;
  innerBorderIn: number;
  outerBorderIn: number;
}

export const QUILT_SIZE_PRESETS: QuiltSizePresetSpec[] = [
  { id: "wall_mini", label: "Mini / Wall Hanging (~24 × 24 in)", cols: 2, rows: 2, blockSizeIn: 8, sashingIn: 1, innerBorderIn: 1, outerBorderIn: 2.5 },
  { id: "baby_crib", label: "Baby / Crib (~36 × 48 in)", cols: 3, rows: 4, blockSizeIn: 8, sashingIn: 1.5, innerBorderIn: 1.5, outerBorderIn: 3.5 },
  { id: "toddler", label: "Toddler / Nap (~44 × 56 in)", cols: 3, rows: 4, blockSizeIn: 10, sashingIn: 1.5, innerBorderIn: 1.5, outerBorderIn: 4 },
  { id: "lap_throw", label: "Lap / Throw (~56 × 68 in)", cols: 4, rows: 5, blockSizeIn: 10, sashingIn: 1.5, innerBorderIn: 1.5, outerBorderIn: 4.5 },
  { id: "twin", label: "Twin Bed (~68 × 88 in)", cols: 4, rows: 5, blockSizeIn: 12, sashingIn: 2, innerBorderIn: 2, outerBorderIn: 5 },
  { id: "queen", label: "Queen Bed (~88 × 98 in)", cols: 5, rows: 6, blockSizeIn: 12, sashingIn: 2, innerBorderIn: 2, outerBorderIn: 6 },
  { id: "king", label: "King Bed (~104 × 104 in)", cols: 6, rows: 6, blockSizeIn: 14, sashingIn: 2, innerBorderIn: 2, outerBorderIn: 6 },
];

export const QUILT_DESIGNS: Array<{
  id: QuiltDesign;
  label: string;
  description: string;
  group: "Traditional & Modern" | "Sacred Geometry";
}> = [
  { id: "nine_patch", label: "Classic Nine-Patch", description: "3×3 alternating checkerboard squares with balanced symmetry", group: "Traditional & Modern" },
  { id: "pinwheel", label: "Spinning Pinwheel", description: "8 directional half-square triangles radiating from center", group: "Traditional & Modern" },
  { id: "flying_geese", label: "Flying Geese Flock", description: "Stacked directional geese triangles in alternating columns", group: "Traditional & Modern" },
  { id: "ohio_star", label: "Ohio Star", description: "Center square framed by quarter-square hourglass star points", group: "Traditional & Modern" },
  { id: "log_cabin", label: "Traditional Log Cabin", description: "Light & dark spiral strips wrapping a warm hearth center", group: "Traditional & Modern" },
  { id: "sawtooth_star", label: "Sawtooth Star", description: "8-pointed crisp star built from flying-geese units & corners", group: "Traditional & Modern" },
  { id: "churn_dash", label: "Churn Dash", description: "Heritage center square, rail bars & corner half-square triangles", group: "Traditional & Modern" },
  { id: "chevron_hst", label: "Modern Chevron / Zigzag", description: "Bold graphic zigzag bands pieced from half-square triangles", group: "Traditional & Modern" },
  { id: "flower_of_life", label: "Flower of Life Rosette", description: "6-petal interlocking sacred seed rosette framed in a golden hexagram lattice", group: "Sacred Geometry" },
  { id: "metatrons_cube", label: "Metatron's Cube", description: "Inscribed hexagram and isometric 3D center cube inside a hexagonal starburst", group: "Sacred Geometry" },
  { id: "sri_yantra", label: "Sri Yantra Mandala", description: "Concentric interlocking upward & downward sacred triangles with 8-petal lotus frame", group: "Sacred Geometry" },
  { id: "vesica_mandala", label: "Vesica Piscis Compass", description: "8-fold gothic rose & overlapping vesica lenses with radiating solstice rays", group: "Sacred Geometry" },
  { id: "golden_spiral", label: "Golden Ratio Spiral (φ)", description: "Fibonacci nested harmonic squares pieced into a sweeping golden-ratio spiral", group: "Sacred Geometry" },
  { id: "merkaba_star", label: "Merkaba 3D Star Tetrahedron", description: "Luminous isometric 3D interlocking tetrahedra with faceted light-to-shadow shading", group: "Sacred Geometry" },
];

export const QUILT_BORDER_STYLES: Array<{ id: QuiltBorderStyle; label: string; description: string }> = [
  { id: "none", label: "Binding Only (No Border)", description: "Edge-to-edge quilt blocks finished with narrow binding" },
  { id: "single", label: "Single Solid Frame", description: "Clean continuous outer border framing the quilt center" },
  { id: "double", label: "Double Framed (Stop + Outer)", description: "Narrow accent stop border inside a wide outer frame" },
  { id: "cornerstone_frame", label: "Cornerstone Framed Border", description: "Double border accented with contrasting corner blocks" },
  { id: "triple_piano", label: "Triple Piano-Key Pieced Border", description: "Inner stop border + alternating vertical/horizontal piano keys" },
  { id: "checkerboard", label: "Double Checkerboard Border", description: "Inner stop border + two-row pieced checkerboard perimeter" },
  { id: "sawtooth_border", label: "Sawtooth / Flying-Geese Border", description: "Inner stop border + pointed triangular sawtooth outer border" },
];

export interface QuiltPaletteSpec {
  id: QuiltPaletteId;
  label: string;
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  sashing: string;
  innerBorder: string;
  outerBorder: string;
}

export const QUILT_PALETTES: QuiltPaletteSpec[] = [
  {
    id: "heirloom_indigo",
    label: "Heirloom Indigo & Terracotta",
    primary: "#2c4a70",
    secondary: "#6c8ead",
    accent: "#c86d51",
    background: "#f6f1e7",
    sashing: "#ebe3d5",
    innerBorder: "#c86d51",
    outerBorder: "#233c5b",
  },
  {
    id: "meadow_sage",
    label: "Meadow Sage & Ochre",
    primary: "#58725a",
    secondary: "#9db49d",
    accent: "#d49b4b",
    background: "#f7f4ec",
    sashing: "#e9e3d5",
    innerBorder: "#d49b4b",
    outerBorder: "#3f5742",
  },
  {
    id: "nursery_pastel",
    label: "Nursery Blossom & Sky",
    primary: "#d8959b",
    secondary: "#8eb8cc",
    accent: "#e5c67b",
    background: "#fbf8f3",
    sashing: "#f0e9df",
    innerBorder: "#e5c67b",
    outerBorder: "#7a9fb3",
  },
  {
    id: "modern_bauhaus",
    label: "Modern Studio Primary",
    primary: "#234987",
    secondary: "#d64e3b",
    accent: "#e2b23b",
    background: "#f8f9fa",
    sashing: "#e2e6ec",
    innerBorder: "#2b303a",
    outerBorder: "#234987",
  },
  {
    id: "autumn_spice",
    label: "Autumn Spice & Deep Teal",
    primary: "#a84a32",
    secondary: "#2f666c",
    accent: "#d99d43",
    background: "#f5efe6",
    sashing: "#e6dbc9",
    innerBorder: "#d99d43",
    outerBorder: "#244e53",
  },
  {
    id: "monochrome_linen",
    label: "Nordic Slate & Warm Linen",
    primary: "#434c59",
    secondary: "#8c96a4",
    accent: "#b89f82",
    background: "#f5f3ef",
    sashing: "#e5e1d8",
    innerBorder: "#b89f82",
    outerBorder: "#2f3742",
  },
  {
    id: "celestial_gold",
    label: "Celestial Midnight & Burnished Gold",
    primary: "#1e2e52",
    secondary: "#3e5c8a",
    accent: "#d9a94e",
    background: "#f7f2e7",
    sashing: "#e6dcc8",
    innerBorder: "#d9a94e",
    outerBorder: "#141f38",
  },
  {
    id: "lotus_amethyst",
    label: "Sacred Lotus Amethyst & Rose Gold",
    primary: "#4e336b",
    secondary: "#946b9e",
    accent: "#d89c6a",
    background: "#faf5f2",
    sashing: "#ece1df",
    innerBorder: "#d89c6a",
    outerBorder: "#34204a",
  },
];

// ============================================================================
// D&D POLYHEDRAL & STANDARD DICE SHAPES AND COLOR PALETTES
// ============================================================================

export interface DiceShapeSpec {
  id: DiceShapeId;
  shortLabel: string;
  label: string;
  geometryName: string;
  faceCount: number;
  facePolygon: string;
  description: string;
}

export const DICE_SHAPES: DiceShapeSpec[] = [
  {
    id: "d4",
    shortLabel: "D4",
    label: "D4 · Tetrahedron",
    geometryName: "Regular Tetrahedron",
    faceCount: 4,
    facePolygon: "Equilateral Triangles",
    description: "4-sided pyramid die numbered 1–4 on each triangular face",
  },
  {
    id: "d6_pips",
    shortLabel: "D6 (Pips)",
    label: "D6 · Standard Pip Die",
    geometryName: "Cube (Standard Board Game)",
    faceCount: 6,
    facePolygon: "Squares",
    description: "Classic board-game cube with traditional 1–6 dot pips (opposites sum to 7)",
  },
  {
    id: "d6_num",
    shortLabel: "D6 (1–6)",
    label: "D6 · Numbered RPG Cube",
    geometryName: "Cube (Numbered RPG)",
    faceCount: 6,
    facePolygon: "Squares",
    description: "6-sided cube die with bold engraved numerals 1–6",
  },
  {
    id: "d8",
    shortLabel: "D8",
    label: "D8 · Octahedron",
    geometryName: "Regular Octahedron",
    faceCount: 8,
    facePolygon: "Equilateral Triangles",
    description: "8-sided diamond polyhedron numbered 1–8 (opposites sum to 9)",
  },
  {
    id: "d10",
    shortLabel: "D10",
    label: "D10 · Pentagonal Trapezohedron",
    geometryName: "Pentagonal Trapezohedron",
    faceCount: 10,
    facePolygon: "Planar Kites",
    description: "10-sided RPG kite polyhedron numbered 0–9",
  },
  {
    id: "d100",
    shortLabel: "D100 / D%",
    label: "D100 · Percentile Die",
    geometryName: "Pentagonal Trapezohedron (Tens)",
    faceCount: 10,
    facePolygon: "Planar Kites",
    description: "10-sided percentile die numbered 00–90 in increments of 10",
  },
  {
    id: "d12",
    shortLabel: "D12",
    label: "D12 · Dodecahedron",
    geometryName: "Regular Dodecahedron",
    faceCount: 12,
    facePolygon: "Regular Pentagons",
    description: "12-sided pentagonal polyhedron numbered 1–12 (opposites sum to 13)",
  },
  {
    id: "d20",
    shortLabel: "D20",
    label: "D20 · Icosahedron",
    geometryName: "Regular Icosahedron",
    faceCount: 20,
    facePolygon: "Equilateral Triangles",
    description: "Classic 20-sided D&D icosahedron numbered 1–20 (opposites sum to 21)",
  },
];

export interface DiceColorThemeSpec {
  id: DiceColorThemeId;
  label: string;
  bodyHex: string;
  inkHex: string;
  pipingHex: string;
  appliqueBgHex: string;
}

export const DICE_COLOR_THEMES: DiceColorThemeSpec[] = [
  {
    id: "arcane_indigo",
    label: "Arcane Indigo & Gold",
    bodyHex: "#273b69",
    inkHex: "#f3cf7a",
    pipingHex: "#d9a94e",
    appliqueBgHex: "#1c2b4f",
  },
  {
    id: "ivory_classic",
    label: "Classic Ivory & Obsidian",
    bodyHex: "#f4efe4",
    inkHex: "#1e2430",
    pipingHex: "#b84a39",
    appliqueBgHex: "#e8e0cf",
  },
  {
    id: "dragon_crimson",
    label: "Dragon Crimson & Brass",
    bodyHex: "#8d242d",
    inkHex: "#f4d78b",
    pipingHex: "#d49a42",
    appliqueBgHex: "#6f1a22",
  },
  {
    id: "forest_emerald",
    label: "Ranger Emerald & Cream",
    bodyHex: "#265947",
    inkHex: "#f5eedc",
    pipingHex: "#c99b4f",
    appliqueBgHex: "#1d4537",
  },
  {
    id: "royal_amethyst",
    label: "Feywild Amethyst & Silver",
    bodyHex: "#553875",
    inkHex: "#edeef7",
    pipingHex: "#c4b2de",
    appliqueBgHex: "#412a5c",
  },
  {
    id: "nursery_pastel",
    label: "Cozy Sage & Warm Cream",
    bodyHex: "#7b9a8d",
    inkHex: "#fbf7ef",
    pipingHex: "#d98d6c",
    appliqueBgHex: "#678578",
  },
];

// ============================================================================
// CROCHET AMIGURUMI CHARACTER CATALOG (FUTURAMA MAIN CAST) & YARN WEIGHTS
// ============================================================================

export interface CrochetYarnWeightSpec {
  id: CrochetYarnWeight;
  label: string;
  shortLabel: string;
  hookMm: number;
  hookUs: string;
  stitchesPerIn: number;
  rowsPerIn: number;
  yardsPerSqIn: number;
  gramsPerYard: number;
}

export const CROCHET_YARN_WEIGHTS: CrochetYarnWeightSpec[] = [
  {
    id: "sport",
    label: "Sport / Fine (#2) · 2.5 mm Hook",
    shortLabel: "Sport #2",
    hookMm: 2.5,
    hookUs: "B/1–C/2",
    stitchesPerIn: 6.5,
    rowsPerIn: 7.0,
    yardsPerSqIn: 1.55,
    gramsPerYard: 0.34,
  },
  {
    id: "dk",
    label: "DK / Light Worsted (#3) · 3.0 mm Hook",
    shortLabel: "DK #3",
    hookMm: 3.0,
    hookUs: "D/3",
    stitchesPerIn: 5.5,
    rowsPerIn: 6.0,
    yardsPerSqIn: 1.35,
    gramsPerYard: 0.43,
  },
  {
    id: "worsted",
    label: "Worsted / Medium (#4) · 3.5 mm Hook",
    shortLabel: "Worsted #4",
    hookMm: 3.5,
    hookUs: "E/4",
    stitchesPerIn: 4.6,
    rowsPerIn: 5.0,
    yardsPerSqIn: 1.15,
    gramsPerYard: 0.56,
  },
  {
    id: "bulky",
    label: "Bulky / Chunky (#5) · 5.0 mm Hook",
    shortLabel: "Bulky #5",
    hookMm: 5.0,
    hookUs: "H/8",
    stitchesPerIn: 3.4,
    rowsPerIn: 3.8,
    yardsPerSqIn: 0.92,
    gramsPerYard: 0.85,
  },
  {
    id: "super_bulky",
    label: "Super Bulky Plush (#6) · 6.5 mm Hook",
    shortLabel: "Plush #6",
    hookMm: 6.5,
    hookUs: "K/10.5",
    stitchesPerIn: 2.5,
    rowsPerIn: 2.8,
    yardsPerSqIn: 0.78,
    gramsPerYard: 1.35,
  },
];

export interface CrochetCharacterSpec {
  id: CrochetCharacterId;
  name: string;
  shortName: string;
  series: string;
  role: string;
  skillLevel: "Beginner" | "Intermediate" | "Advanced";
  defaultHeightIn: number;
  swatches: string[];
  description: string;
}

export const CROCHET_CHARACTERS: CrochetCharacterSpec[] = [
  {
    id: "bender",
    name: "Bender Bending Rodríguez",
    shortName: "Bender",
    series: "Futurama",
    role: "Planet Express Bending Unit",
    skillLevel: "Intermediate",
    defaultHeightIn: 9.5,
    swatches: ["#8d9fb0", "#f4eed2", "#627382", "#1e293b"],
    description: "Cylindrical metallic blue-gray body, antenna spire, visor & square-pupil eyes, chest door",
  },
  {
    id: "fry",
    name: "Philip J. Fry",
    shortName: "Fry",
    series: "Futurama",
    role: "Delivery Boy",
    skillLevel: "Beginner",
    defaultHeightIn: 8.5,
    swatches: ["#d95b26", "#c62828", "#2b5b84", "#f3c7a0"],
    description: "Signature bright orange spiky hair, red zip jacket over white tee, blue jeans & sneakers",
  },
  {
    id: "leela",
    name: "Turanga Leela",
    shortName: "Leela",
    series: "Futurama",
    role: "Ship Captain",
    skillLevel: "Intermediate",
    defaultHeightIn: 8.8,
    swatches: ["#7e4ca5", "#f8fafc", "#334155", "#65a30d"],
    description: "Swinging purple ponytail & bangs, crocheted oversized cyclops eye, white tank, boots & wristlojackimator",
  },
  {
    id: "zoidberg",
    name: "Dr. John A. Zoidberg",
    shortName: "Dr. Zoidberg",
    series: "Futurama",
    role: "Staff Doctor",
    skillLevel: "Advanced",
    defaultHeightIn: 9.0,
    swatches: ["#d9534f", "#f8fafc", "#2d7d8a", "#b83b37"],
    description: "Coral-red Decapodian head with 4 curled face tentacles, white lab coat, teal tunic & twin pincer claws",
  },
  {
    id: "farnsworth",
    name: "Prof. Hubert J. Farnsworth",
    shortName: "Prof. Farnsworth",
    series: "Futurama",
    role: "Mad Scientist & CEO",
    skillLevel: "Intermediate",
    defaultHeightIn: 8.8,
    swatches: ["#f8fafc", "#9ec5e6", "#f2c6a0", "#cbd5e1"],
    description: "White hair tufts, thick round spectacles, long white lab coat over pale blue turtleneck & slippers",
  },
  {
    id: "amy",
    name: "Amy Wong",
    shortName: "Amy Wong",
    series: "Futurama",
    role: "Engineering Intern",
    skillLevel: "Beginner",
    defaultHeightIn: 8.2,
    swatches: ["#e972a6", "#1e293b", "#f3c7a0", "#f8fafc"],
    description: "Jet-black cropped bob hair, signature bubblegum-pink tracksuit top & pants, white sneakers",
  },
  {
    id: "hermes",
    name: "Hermes Conrad",
    shortName: "Hermes",
    series: "Futurama",
    role: "Grade 36 Bureaucrat",
    skillLevel: "Intermediate",
    defaultHeightIn: 8.2,
    swatches: ["#8c9c5e", "#4e342e", "#8d5524", "#5d4037"],
    description: "Cascading brown crochet dreadlocks, round glasses, olive bureaucrat shirt & brown slacks",
  },
  {
    id: "nibbler",
    name: "Lord Nibbler",
    shortName: "Nibbler",
    series: "Futurama",
    role: "Nibblonian Ambassador",
    skillLevel: "Beginner",
    defaultHeightIn: 6.5,
    swatches: ["#1f242b", "#c62828", "#f8fafc", "#eab308"],
    description: "Plush black Nibblonian body, 3 eyes including stalked third eye, pointed ears, white diaper & royal red cape",
  },
  {
    id: "zapp",
    name: "Captain Zapp Brannigan",
    shortName: "Zapp Brannigan",
    series: "Futurama",
    role: "25-Star General (DOOP)",
    skillLevel: "Intermediate",
    defaultHeightIn: 9.0,
    swatches: ["#e8c15a", "#c82333", "#f8fafc", "#eab308"],
    description: "Swooping golden pompadour hair, short red-velour DOOP tunic with gold belt, white gloves & tall go-go boots",
  },
];

export const DEFAULT_FITTING_PARAMS: FittingParams = {
  fittingType: "square_to_round",
  unit: "in",
  materialPreset: "galvanized",
  inletShape: "square",
  outletShape: "round",
  inletWidth: 14,
  inletDepth: 12,
  inletDiameter: 12,
  outletWidth: 10,
  outletDepth: 8,
  outletDiameter: 8,
  height: 11,
  offsetX: 0,
  offsetY: 0,
  throatRadius: 6,
  elbowAngle: 90,
  goreCount: 4,
  branchAngle: 90,
  branchLength: 8,
  roofPitch: 6,
  collarLength: 1.5,
  seamLockType: "pittsburgh",
  seamAllowance: 0.75,
  gaugeId: "ga24",
  kFactor: 0.4,
  bendRadius: 0.035,
  segments: 20,
  eaveOverhang: 0.4,
  removableRoof: true,
  includeOpenings: true,
  tabletopGrid: true,
  facadeStyle: "timber",
  stepCount: 5,
  babyShoeSize: "s3",
  babyShoeStyle: "moccasin",
  babyHatSize: "6_12m",
  babyHatStyle: "sun_hat",
  includeChinTies: true,
  quiltSizePreset: "baby_crib",
  quiltDesign: "ohio_star",
  quiltCols: 3,
  quiltRows: 4,
  quiltBlockSize: 8,
  quiltSashingWidth: 1.5,
  quiltBorderStyle: "double",
  quiltBorderCorner: "mitered",
  quiltInnerBorderWidth: 1.5,
  quiltOuterBorderWidth: 3.5,
  quiltPalette: "heirloom_indigo",
  quiltAlternateBlocks: true,
  crochetCharacter: "bender",
  crochetYarnWeight: "worsted",
  crochetTerminology: "US",
  crochetIncludeAccessories: true,
  papercraftTitle: "Origami Diamond Lantern",
  papercraftSides: 8,
  papercraftColor: "#d97706",
  papercraftRings: [
    { y: 0, radiusX: 2.6, radiusZ: 2.6, twistDeg: 0 },
    { y: 3.2, radiusX: 4.5, radiusZ: 4.5, twistDeg: 22.5 },
    { y: 6.8, radiusX: 4.2, radiusZ: 4.2, twistDeg: 0 },
    { y: 9.8, radiusX: 2.2, radiusZ: 2.2, twistDeg: 22.5 },
  ],
  diceShape: "d20",
  diceColorTheme: "arcane_indigo",
  diceShowMarkings: true,
  dicePipingContrast: true,
  importedMesh: null,
};

export interface FittingCatalogItem {
  type: FittingType;
  label: string;
  shortLabel: string;
  category:
    | "HVAC Sheet Metal"
    | "Sewing & Quilting"
    | "Crochet Characters"
    | "Tabletop Gaming Terrain"
    | "Papercraft & Polyhedra";
  method: string;
  defaults: Partial<FittingParams>;
}

export const FITTING_CATALOG: FittingCatalogItem[] = [
  {
    type: "square_to_round",
    label: "Square-to-Round Transition",
    shortLabel: "Square to Round",
    category: "HVAC Sheet Metal",
    method: "Triangulation",
    defaults: {
      inletShape: "square",
      outletShape: "round",
      inletWidth: 14,
      inletDepth: 12,
      outletDiameter: 8,
      height: 11,
      offsetX: 0,
      offsetY: 0,
      seamLockType: "pittsburgh",
      seamAllowance: 0.75,
      gaugeId: "ga24",
      segments: 20,
      materialPreset: "galvanized",
    },
  },
  {
    type: "round_elbow",
    label: "Multi-Gore Round Elbow",
    shortLabel: "Round Elbow",
    category: "HVAC Sheet Metal",
    method: "Parallel-Line",
    defaults: {
      inletShape: "round",
      outletShape: "round",
      inletDiameter: 10,
      throatRadius: 6,
      elbowAngle: 90,
      goreCount: 4,
      seamLockType: "grooved",
      seamAllowance: 0.5,
      gaugeId: "ga24",
      segments: 20,
      materialPreset: "galvanized",
    },
  },
  {
    type: "round_reducer",
    label: "Round Cone Reducer",
    shortLabel: "Cone Reducer",
    category: "HVAC Sheet Metal",
    method: "Radial-Line",
    defaults: {
      inletShape: "round",
      outletShape: "round",
      inletDiameter: 14,
      outletDiameter: 8,
      height: 12,
      offsetX: 0,
      offsetY: 0,
      seamLockType: "grooved",
      seamAllowance: 0.5,
      gaugeId: "ga22",
      segments: 24,
      materialPreset: "stainless",
    },
  },
  {
    type: "pipe_tee",
    label: "Pipe Tee / Wye Branch",
    shortLabel: "Pipe Tee",
    category: "HVAC Sheet Metal",
    method: "Parallel-Line",
    defaults: {
      inletShape: "round",
      outletShape: "round",
      inletDiameter: 12,
      outletDiameter: 8,
      branchAngle: 90,
      branchLength: 7,
      seamLockType: "lap",
      seamAllowance: 0.5,
      gaugeId: "ga22",
      segments: 24,
      materialPreset: "copper",
    },
  },
  {
    type: "rect_taper",
    label: "Rectangular Taper / Offset",
    shortLabel: "Rect Taper",
    category: "HVAC Sheet Metal",
    method: "Triangulation",
    defaults: {
      inletShape: "square",
      outletShape: "square",
      inletWidth: 16,
      inletDepth: 12,
      outletWidth: 10,
      outletDepth: 8,
      height: 12,
      offsetX: 2,
      offsetY: 0,
      seamLockType: "pittsburgh",
      seamAllowance: 0.875,
      gaugeId: "ga24",
      materialPreset: "galvanized",
    },
  },
  {
    type: "rect_elbow",
    label: "Rectangular Radius Elbow",
    shortLabel: "Rect Elbow",
    category: "HVAC Sheet Metal",
    method: "Parallel-Line",
    defaults: {
      inletShape: "square",
      outletShape: "square",
      inletWidth: 10,
      inletDepth: 8,
      throatRadius: 6,
      elbowAngle: 90,
      seamLockType: "pittsburgh",
      seamAllowance: 0.75,
      gaugeId: "ga24",
      segments: 16,
      materialPreset: "galvanized",
    },
  },
  {
    type: "pants_wye",
    label: "Pants / Y-Branch (Breeching)",
    shortLabel: "Pants Y-Branch",
    category: "HVAC Sheet Metal",
    method: "Triangulation",
    defaults: {
      inletShape: "round",
      outletShape: "round",
      inletDiameter: 12,
      outletDiameter: 8,
      height: 12,
      branchAngle: 60,
      seamLockType: "grooved",
      seamAllowance: 0.5,
      gaugeId: "ga24",
      segments: 20,
      materialPreset: "galvanized",
    },
  },
  {
    type: "ogee_offset",
    label: "Ogee / S-Offset Duct",
    shortLabel: "Ogee S-Offset",
    category: "HVAC Sheet Metal",
    method: "Parallel-Line",
    defaults: {
      inletShape: "square",
      outletShape: "square",
      inletWidth: 12,
      inletDepth: 8,
      height: 18,
      offsetX: 6,
      seamLockType: "pittsburgh",
      seamAllowance: 0.75,
      gaugeId: "ga24",
      segments: 16,
      materialPreset: "galvanized",
    },
  },
  {
    type: "register_boot",
    label: "90° Register Boot Transition",
    shortLabel: "Register Boot",
    category: "HVAC Sheet Metal",
    method: "Triangulation",
    defaults: {
      inletShape: "square",
      outletShape: "round",
      inletWidth: 10,
      inletDepth: 4,
      outletDiameter: 6,
      height: 8,
      collarLength: 2,
      seamLockType: "pittsburgh",
      seamAllowance: 0.5,
      gaugeId: "ga26",
      segments: 16,
      materialPreset: "galvanized",
    },
  },
  {
    type: "roof_flashing",
    label: "Pitched Roof Flashing Jack",
    shortLabel: "Roof Flashing",
    category: "HVAC Sheet Metal",
    method: "Radial-Line",
    defaults: {
      inletShape: "round",
      outletShape: "round",
      inletDiameter: 14,
      outletDiameter: 8,
      height: 9,
      roofPitch: 6,
      seamLockType: "grooved",
      seamAllowance: 0.5,
      gaugeId: "ga24",
      segments: 24,
      materialPreset: "copper",
    },
  },
  {
    type: "exhaust_hood",
    label: "Pyramidal Canopy Exhaust Hood",
    shortLabel: "Exhaust Hood",
    category: "HVAC Sheet Metal",
    method: "Triangulation",
    defaults: {
      inletShape: "square",
      outletShape: "square",
      inletWidth: 24,
      inletDepth: 16,
      outletWidth: 8,
      outletDepth: 8,
      height: 11,
      offsetX: 0,
      offsetY: -3,
      collarLength: 2.5,
      seamLockType: "standing",
      seamAllowance: 0.75,
      gaugeId: "ga20",
      materialPreset: "stainless",
    },
  },
  {
    type: "tabletop_cottage",
    label: "Medieval Gable Cottage (28mm)",
    shortLabel: "Gable Cottage",
    category: "Tabletop Gaming Terrain",
    method: "Facade Unfolding",
    defaults: {
      inletWidth: 6,
      inletDepth: 4,
      height: 2.75,
      roofPitch: 9,
      eaveOverhang: 0.4,
      removableRoof: true,
      includeOpenings: true,
      tabletopGrid: true,
      facadeStyle: "timber",
      seamLockType: "glue_tab",
      seamAllowance: 0.3,
      gaugeId: "card_110lb",
      materialPreset: "kraft",
    },
  },
  {
    type: "tabletop_tower",
    label: "Castle Watchtower & Spire",
    shortLabel: "Watchtower",
    category: "Tabletop Gaming Terrain",
    method: "Facade Unfolding",
    defaults: {
      inletDiameter: 4.2,
      height: 6.5,
      papercraftSides: 8,
      roofPitch: 12,
      eaveOverhang: 0.35,
      removableRoof: true,
      includeOpenings: true,
      tabletopGrid: true,
      facadeStyle: "stone",
      seamLockType: "glue_tab",
      seamAllowance: 0.28,
      gaugeId: "card_110lb",
      materialPreset: "cardstock",
    },
  },
  {
    type: "tabletop_bunker",
    label: "Sci-Fi Armored Bunker / Hab",
    shortLabel: "Sci-Fi Bunker",
    category: "Tabletop Gaming Terrain",
    method: "Facade Unfolding",
    defaults: {
      inletWidth: 5.5,
      inletDepth: 5.5,
      height: 2.6,
      offsetX: 0.65,
      removableRoof: true,
      includeOpenings: true,
      tabletopGrid: true,
      facadeStyle: "scifi",
      seamLockType: "glue_tab",
      seamAllowance: 0.3,
      gaugeId: "chipboard",
      materialPreset: "cardstock",
    },
  },
  {
    type: "tabletop_stairs",
    label: "Dungeon Stairs & Ruined Bridge",
    shortLabel: "Dungeon Stairs",
    category: "Tabletop Gaming Terrain",
    method: "Facade Unfolding",
    defaults: {
      inletWidth: 3,
      inletDepth: 5,
      height: 2.5,
      stepCount: 5,
      includeOpenings: true,
      tabletopGrid: true,
      facadeStyle: "stone",
      seamLockType: "glue_tab",
      seamAllowance: 0.28,
      gaugeId: "card_110lb",
      materialPreset: "kraft",
    },
  },
  {
    type: "sewing_baby_shoe",
    label: "Baby & Toddler Shoes (NB–10T)",
    shortLabel: "Baby Shoe",
    category: "Sewing & Quilting",
    method: "Apparel Drafting",
    defaults: {
      babyShoeSize: "s3",
      babyShoeStyle: "moccasin",
      inletDepth: 4.5,
      inletWidth: 2.15,
      height: 2.0,
      seamLockType: "sewing_seam",
      seamAllowance: 0.375,
      gaugeId: "soft_leather",
      materialPreset: "leather",
    },
  },
  {
    type: "sewing_baby_hat",
    label: "Baby & Toddler Hats (Preemie–6Y)",
    shortLabel: "Baby Hat",
    category: "Sewing & Quilting",
    method: "Apparel Drafting",
    defaults: {
      babyHatSize: "6_12m",
      babyHatStyle: "sun_hat",
      inletDiameter: 17.5, // head circumference
      height: 6.0,
      eaveOverhang: 2.25, // brim width
      papercraftSides: 6,
      includeChinTies: true,
      seamLockType: "sewing_seam",
      seamAllowance: 0.375,
      gaugeId: "quilting_cotton",
      materialPreset: "cotton",
    },
  },
  {
    type: "sewing_quilt",
    label: "Quilt Designer & Border Studio",
    shortLabel: "Quilt Pattern",
    category: "Sewing & Quilting",
    method: "Quilt Piecing",
    defaults: {
      quiltSizePreset: "baby_crib",
      quiltDesign: "ohio_star",
      quiltCols: 3,
      quiltRows: 4,
      quiltBlockSize: 8,
      quiltSashingWidth: 1.5,
      quiltBorderStyle: "double",
      quiltBorderCorner: "mitered",
      quiltInnerBorderWidth: 1.5,
      quiltOuterBorderWidth: 3.5,
      quiltPalette: "heirloom_indigo",
      quiltAlternateBlocks: true,
      seamLockType: "sewing_seam",
      seamAllowance: 0.25,
      gaugeId: "quilting_cotton",
      materialPreset: "cotton",
    },
  },
  {
    type: "sewing_dice_pillow",
    label: "D&D & Standard Dice Pillows (D4–D20)",
    shortLabel: "Dice Pillow",
    category: "Sewing & Quilting",
    method: "Apparel Drafting",
    defaults: {
      diceShape: "d20",
      diceColorTheme: "arcane_indigo",
      diceShowMarkings: true,
      dicePipingContrast: true,
      height: 12,
      seamLockType: "sewing_seam",
      seamAllowance: 0.5,
      gaugeId: "quilting_cotton",
      materialPreset: "cotton",
    },
  },
  {
    type: "crochet_character",
    label: "Futurama Cast Amigurumi (9 Characters)",
    shortLabel: "Futurama Crochet",
    category: "Crochet Characters",
    method: "Amigurumi Rounds",
    defaults: {
      crochetCharacter: "bender",
      crochetYarnWeight: "worsted",
      crochetTerminology: "US",
      crochetIncludeAccessories: true,
      height: 9.5,
      seamLockType: "sewing_seam",
      seamAllowance: 0,
      gaugeId: "quilting_cotton",
      materialPreset: "yarn",
    },
  },
  {
    type: "crochet_dice",
    label: "D&D & Standard Dice Amigurumi (D4–D20)",
    shortLabel: "Crochet Dice",
    category: "Crochet Characters",
    method: "Amigurumi Rounds",
    defaults: {
      diceShape: "d20",
      diceColorTheme: "arcane_indigo",
      diceShowMarkings: true,
      dicePipingContrast: true,
      crochetYarnWeight: "worsted",
      crochetTerminology: "US",
      height: 6.5,
      seamLockType: "sewing_seam",
      seamAllowance: 0,
      gaugeId: "quilting_cotton",
      materialPreset: "yarn",
    },
  },
  {
    type: "papercraft_dice",
    label: "D&D & Standard Dice Nets (D4–D20)",
    shortLabel: "RPG Dice Net",
    category: "Papercraft & Polyhedra",
    method: "Dihedral Unfolding",
    defaults: {
      diceShape: "d20",
      diceColorTheme: "ivory_classic",
      diceShowMarkings: true,
      dicePipingContrast: true,
      height: 3.5,
      seamLockType: "glue_tab",
      seamAllowance: 0.35,
      gaugeId: "card_110lb",
      materialPreset: "cardstock",
    },
  },
  {
    type: "papercraft_loft",
    label: "Faceted Papercraft Sculpture",
    shortLabel: "Papercraft Loft",
    category: "Papercraft & Polyhedra",
    method: "Dihedral Unfolding",
    defaults: {
      height: 10,
      seamLockType: "glue_tab",
      seamAllowance: 0.4,
      gaugeId: "card_110lb",
      materialPreset: "kraft",
      papercraftTitle: "Origami Diamond Lantern",
      papercraftSides: 8,
      papercraftRings: [
        { y: 0, radiusX: 2.6, radiusZ: 2.6, twistDeg: 0 },
        { y: 3.2, radiusX: 4.5, radiusZ: 4.5, twistDeg: 22.5 },
        { y: 6.8, radiusX: 4.2, radiusZ: 4.2, twistDeg: 0 },
        { y: 9.8, radiusX: 2.2, radiusZ: 2.2, twistDeg: 22.5 },
      ],
    },
  },
  {
    type: "imported_mesh",
    label: "Imported 3D Mesh (.OBJ / .STL)",
    shortLabel: "3D Mesh Unfold",
    category: "Papercraft & Polyhedra",
    method: "Spanning-Tree Unfolding",
    defaults: {
      height: 9,
      seamLockType: "glue_tab",
      seamAllowance: 0.35,
      gaugeId: "card_110lb",
      materialPreset: "cardstock",
    },
  },
];

export interface PapercraftStarter {
  id: string;
  name: string;
  description: string;
  sides: number;
  height: number;
  materialPreset: FittingParams["materialPreset"];
  rings: PapercraftRing[];
}

export const PAPERCRAFT_STARTERS: PapercraftStarter[] = [
  {
    id: "diamond_lantern",
    name: "Origami Diamond Lantern",
    description: "8-sided twisted polyhedral pendant shade with alternating diamond facets",
    sides: 8,
    height: 10,
    materialPreset: "kraft",
    rings: [
      { y: 0, radiusX: 2.6, radiusZ: 2.6, twistDeg: 0 },
      { y: 3.2, radiusX: 4.5, radiusZ: 4.5, twistDeg: 22.5 },
      { y: 6.8, radiusX: 4.2, radiusZ: 4.2, twistDeg: 0 },
      { y: 9.8, radiusX: 2.2, radiusZ: 2.2, twistDeg: 22.5 },
    ],
  },
  {
    id: "twisted_vase",
    name: "Twisted Architectural Vase",
    description: "6-sided helical vessel with pinched waist and flared hexagonal lip",
    sides: 6,
    height: 11,
    materialPreset: "cardstock",
    rings: [
      { y: 0, radiusX: 2.5, radiusZ: 2.5, twistDeg: 0 },
      { y: 3.0, radiusX: 3.9, radiusZ: 3.9, twistDeg: 18 },
      { y: 6.5, radiusX: 2.0, radiusZ: 2.0, twistDeg: 36 },
      { y: 9.0, radiusX: 2.8, radiusZ: 2.8, twistDeg: 54 },
      { y: 11.0, radiusX: 3.4, radiusZ: 3.4, twistDeg: 66 },
    ],
  },
  {
    id: "lowpoly_planter",
    name: "Low-Poly Gem Planter",
    description: "7-sided asymmetric faceted tabletop succulent pot with beveled shoulder",
    sides: 7,
    height: 6.5,
    materialPreset: "kraft",
    rings: [
      { y: 0, radiusX: 2.4, radiusZ: 2.2, twistDeg: 0 },
      { y: 2.4, radiusX: 3.8, radiusZ: 3.5, twistDeg: 15 },
      { y: 4.8, radiusX: 3.4, radiusZ: 3.2, twistDeg: 30 },
      { y: 6.5, radiusX: 2.7, radiusZ: 2.6, twistDeg: 15 },
    ],
  },
  {
    id: "sculptural_bust",
    name: "Faceted Owl Trophy Mask",
    description: "Elliptical low-poly sculptural shell demonstrating non-circular lofting",
    sides: 8,
    height: 9.5,
    materialPreset: "cardstock",
    rings: [
      { y: 0, radiusX: 2.2, radiusZ: 1.6, offsetZ: 0.2, twistDeg: 0 },
      { y: 2.5, radiusX: 3.4, radiusZ: 2.5, offsetZ: 0.5, twistDeg: 0 },
      { y: 5.5, radiusX: 3.8, radiusZ: 2.8, offsetZ: 0.3, twistDeg: 12 },
      { y: 8.0, radiusX: 3.1, radiusZ: 2.2, offsetZ: -0.1, twistDeg: 0 },
      { y: 9.5, radiusX: 1.8, radiusZ: 1.3, offsetZ: -0.2, twistDeg: 0 },
    ],
  },
];

export const DICTATION_EXAMPLES = [
  "D20 dice plush pillow 14 inches tall with half inch seam allowance",
  "Standard pip D6 papercraft die 3 inches tall in classic ivory",
  "D12 dodecahedron throw pillow 12 inches in dragon crimson",
  "Crochet Bender from Futurama 10 inches tall in worsted weight yarn",
  "Toddler size 6 soft-sole leather moccasin shoe with 3/8 inch seam allowance",
  "Baby crib Ohio Star quilt 3 by 4 blocks with 1.5 inch sashing and mitered piano-key border",
  "Square-to-round transition, 14 by 10 inches to 8 inch round, 12 inches tall with 2 inch X offset",
];

/**
 * Complete catalog of architectural practice paper standards (ARCH, ANSI, ISO A-series)
 * plus standard HVAC sheet metal and craft cutting mats.
 */
export const PAPER_SPECS: PaperSpec[] = [
  // US Architectural (ARCH) — standard in North American architectural studios
  {
    id: "arch_a",
    label: "ARCH A (9 × 12 in)",
    shortLabel: "ARCH A",
    category: "US Architectural (ARCH)",
    widthIn: 9,
    heightIn: 12,
    marginIn: 0.5,
  },
  {
    id: "arch_b",
    label: "ARCH B (12 × 18 in)",
    shortLabel: "ARCH B",
    category: "US Architectural (ARCH)",
    widthIn: 12,
    heightIn: 18,
    marginIn: 0.5,
  },
  {
    id: "arch_c",
    label: "ARCH C (18 × 24 in)",
    shortLabel: "ARCH C",
    category: "US Architectural (ARCH)",
    widthIn: 18,
    heightIn: 24,
    marginIn: 0.625,
  },
  {
    id: "arch_d",
    label: "ARCH D (24 × 36 in)",
    shortLabel: "ARCH D",
    category: "US Architectural (ARCH)",
    widthIn: 24,
    heightIn: 36,
    marginIn: 0.75,
  },
  {
    id: "arch_e1",
    label: "ARCH E1 (30 × 42 in)",
    shortLabel: "ARCH E1",
    category: "US Architectural (ARCH)",
    widthIn: 30,
    heightIn: 42,
    marginIn: 0.75,
  },
  {
    id: "arch_e",
    label: "ARCH E (36 × 48 in)",
    shortLabel: "ARCH E",
    category: "US Architectural (ARCH)",
    widthIn: 36,
    heightIn: 48,
    marginIn: 0.75,
  },

  // US ANSI & Office Engineering Formats
  {
    id: "letter",
    label: "ANSI A / US Letter (8.5 × 11 in)",
    shortLabel: "Letter",
    category: "US ANSI & Office",
    widthIn: 8.5,
    heightIn: 11,
    marginIn: 0.5,
  },
  {
    id: "legal",
    label: "US Legal (8.5 × 14 in)",
    shortLabel: "Legal",
    category: "US ANSI & Office",
    widthIn: 8.5,
    heightIn: 14,
    marginIn: 0.5,
  },
  {
    id: "tabloid",
    label: "ANSI B / Tabloid (11 × 17 in)",
    shortLabel: "11×17",
    category: "US ANSI & Office",
    widthIn: 11,
    heightIn: 17,
    marginIn: 0.5,
  },
  {
    id: "ansi_c",
    label: "ANSI C (17 × 22 in)",
    shortLabel: "ANSI C",
    category: "US ANSI & Office",
    widthIn: 17,
    heightIn: 22,
    marginIn: 0.625,
  },
  {
    id: "ansi_d",
    label: "ANSI D (22 × 34 in)",
    shortLabel: "ANSI D",
    category: "US ANSI & Office",
    widthIn: 22,
    heightIn: 34,
    marginIn: 0.75,
  },
  {
    id: "ansi_e",
    label: "ANSI E (34 × 44 in)",
    shortLabel: "ANSI E",
    category: "US ANSI & Office",
    widthIn: 34,
    heightIn: 44,
    marginIn: 0.75,
  },

  // ISO Architectural (International A-Series)
  {
    id: "a4",
    label: "ISO A4 (210 × 297 mm)",
    shortLabel: "A4",
    category: "ISO Architectural (A-Series)",
    widthIn: 8.268,
    heightIn: 11.693,
    marginIn: 0.45,
  },
  {
    id: "a3",
    label: "ISO A3 (297 × 420 mm)",
    shortLabel: "A3",
    category: "ISO Architectural (A-Series)",
    widthIn: 11.693,
    heightIn: 16.535,
    marginIn: 0.5,
  },
  {
    id: "a2",
    label: "ISO A2 (420 × 594 mm)",
    shortLabel: "A2",
    category: "ISO Architectural (A-Series)",
    widthIn: 16.535,
    heightIn: 23.386,
    marginIn: 0.6,
  },
  {
    id: "a1",
    label: "ISO A1 (594 × 841 mm)",
    shortLabel: "A1",
    category: "ISO Architectural (A-Series)",
    widthIn: 23.386,
    heightIn: 33.11,
    marginIn: 0.75,
  },
  {
    id: "a0",
    label: "ISO A0 (841 × 1189 mm)",
    shortLabel: "A0",
    category: "ISO Architectural (A-Series)",
    widthIn: 33.11,
    heightIn: 46.811,
    marginIn: 0.75,
  },

  // Sheet Metal Stock & Craft / Laser Mats
  {
    id: "sheet_3x8",
    label: "Sheet Metal 3 × 8 ft (36 × 96 in)",
    shortLabel: "3×8 ft Metal",
    category: "Sheet Metal & Craft Stock",
    widthIn: 36,
    heightIn: 96,
    marginIn: 0.5,
  },
  {
    id: "sheet_4x8",
    label: "Sheet Metal 4 × 8 ft (48 × 96 in)",
    shortLabel: "4×8 ft Metal",
    category: "Sheet Metal & Craft Stock",
    widthIn: 48,
    heightIn: 96,
    marginIn: 0.5,
  },
  {
    id: "sheet_4x10",
    label: "Sheet Metal 4 × 10 ft (48 × 120 in)",
    shortLabel: "4×10 ft Metal",
    category: "Sheet Metal & Craft Stock",
    widthIn: 48,
    heightIn: 120,
    marginIn: 0.5,
  },
  {
    id: "craft_12x12",
    label: "Craft / Cricut Mat (12 × 12 in)",
    shortLabel: "12×12 Mat",
    category: "Sheet Metal & Craft Stock",
    widthIn: 12,
    heightIn: 12,
    marginIn: 0.35,
  },
  {
    id: "craft_12x24",
    label: "Long Craft Mat (12 × 24 in)",
    shortLabel: "12×24 Mat",
    category: "Sheet Metal & Craft Stock",
    widthIn: 12,
    heightIn: 24,
    marginIn: 0.35,
  },
  {
    id: "laser_30x20",
    label: "Laser (30 × 20 in)",
    shortLabel: "Laser",
    category: "Sheet Metal & Craft Stock",
    widthIn: 20,
    heightIn: 30,
    marginIn: 0.25,
  },
  {
    id: "poster_22x28",
    label: "Bristol / Poster Board (22 × 28 in)",
    shortLabel: "22×28 Board",
    category: "Sheet Metal & Craft Stock",
    widthIn: 22,
    heightIn: 28,
    marginIn: 0.5,
  },

  // Standard Sewing & Quilting Fabric Cuts & Bolts (selvage allowance 0.5 in)
  {
    id: "fabric_fat_eighth",
    label: "Fat Eighth Cut (9 × 22 in)",
    shortLabel: "Fat Eighth",
    category: "Standard Fabric Cuts & Bolts",
    widthIn: 9,
    heightIn: 22,
    marginIn: 0.375,
  },
  {
    id: "fabric_fat_quarter",
    label: "Fat Quarter Cut (18 × 22 in)",
    shortLabel: "Fat Quarter",
    category: "Standard Fabric Cuts & Bolts",
    widthIn: 18,
    heightIn: 22,
    marginIn: 0.5,
  },
  {
    id: "fabric_half_yard_44",
    label: "Half Yard · 44\" Bolt (18 × 44 in)",
    shortLabel: "½ Yd (44\")",
    category: "Standard Fabric Cuts & Bolts",
    widthIn: 18,
    heightIn: 44,
    marginIn: 0.5,
  },
  {
    id: "fabric_yard_44",
    label: "1 Yard Quilting Cotton · 44\" Bolt (36 × 44 in)",
    shortLabel: "1 Yd (44\")",
    category: "Standard Fabric Cuts & Bolts",
    widthIn: 36,
    heightIn: 44,
    marginIn: 0.5,
  },
  {
    id: "fabric_yard_54",
    label: "1 Yard Apparel / Linen · 54\" Bolt (36 × 54 in)",
    shortLabel: "1 Yd (54\")",
    category: "Standard Fabric Cuts & Bolts",
    widthIn: 36,
    heightIn: 54,
    marginIn: 0.5,
  },
  {
    id: "fabric_yard_60",
    label: "1 Yard Knit / Fleece · 60\" Bolt (36 × 60 in)",
    shortLabel: "1 Yd (60\")",
    category: "Standard Fabric Cuts & Bolts",
    widthIn: 36,
    heightIn: 60,
    marginIn: 0.5,
  },
  {
    id: "fabric_2yard_44",
    label: "2 Yards Quilting Cotton · 44\" Bolt (44 × 72 in)",
    shortLabel: "2 Yd (44\")",
    category: "Standard Fabric Cuts & Bolts",
    widthIn: 44,
    heightIn: 72,
    marginIn: 0.5,
  },
  {
    id: "fabric_wide_108",
    label: "Wide Quilt Backing · 108\" Bolt (108 × 108 in)",
    shortLabel: "108\" Wideback",
    category: "Standard Fabric Cuts & Bolts",
    widthIn: 108,
    heightIn: 108,
    marginIn: 0.75,
  },
];

export const SCALE_PRESETS = [
  { label: "1:1 Full Size / 28mm Heroic (100%)", value: 1 },
  { label: "32mm Skirmish / 1:50 (112% of 28mm)", value: 1.12 },
  { label: "HO Scale / 1:87 (64% of 28mm)", value: 0.64 },
  { label: "15mm Tabletop / 1:100 (56% of 28mm)", value: 0.56 },
  { label: "1:2 Half Scale (50%)", value: 0.5 },
  { label: "N Scale / 1:160 (35% of 28mm)", value: 0.35 },
  { label: "1:4 Quarter Scale (25%)", value: 0.25 },
  { label: "1:8 Arch 1½\"=1'-0\" (12.5%)", value: 0.125 },
  { label: "1:12 Arch 1\"=1'-0\" (8.3%)", value: 1 / 12 },
];
