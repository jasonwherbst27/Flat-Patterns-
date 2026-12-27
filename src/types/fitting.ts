export type UnitSystem = "in" | "mm";

export type FittingType =
  | "square_to_round"
  | "rect_taper"
  | "round_reducer"
  | "round_elbow"
  | "pipe_tee"
  | "rect_elbow"
  | "pants_wye"
  | "ogee_offset"
  | "register_boot"
  | "roof_flashing"
  | "exhaust_hood"
  | "tabletop_cottage"
  | "tabletop_tower"
  | "tabletop_bunker"
  | "tabletop_stairs"
  | "sewing_baby_shoe"
  | "sewing_baby_hat"
  | "sewing_quilt"
  | "sewing_dice_pillow"
  | "crochet_character"
  | "crochet_dice"
  | "papercraft_dice"
  | "papercraft_loft"
  | "imported_mesh";

export type CrossSectionShape = "square" | "round";

export type FacadeStyle = "none" | "stone" | "timber" | "brick" | "scifi";

export type BabyShoeSize =
  | "nb"
  | "s1"
  | "s2"
  | "s3"
  | "s4"
  | "s5"
  | "s6"
  | "s7"
  | "s8"
  | "s9"
  | "s10";

export type BabyShoeStyle = "moccasin" | "mary_jane" | "bootie" | "oxford";

export type BabyHatSize = "preemie" | "nb" | "3_6m" | "6_12m" | "12_24m" | "2_4t" | "4_6y";

export type BabyHatStyle = "sun_hat" | "beanie_6panel" | "pixie_bonnet" | "pilot_earflap";

export type QuiltSizePreset =
  | "wall_mini"
  | "baby_crib"
  | "toddler"
  | "lap_throw"
  | "twin"
  | "queen"
  | "king";

export type QuiltDesign =
  | "nine_patch"
  | "pinwheel"
  | "flying_geese"
  | "ohio_star"
  | "log_cabin"
  | "sawtooth_star"
  | "churn_dash"
  | "chevron_hst"
  | "flower_of_life"
  | "metatrons_cube"
  | "sri_yantra"
  | "vesica_mandala"
  | "golden_spiral"
  | "merkaba_star";

export type QuiltBorderStyle =
  | "none"
  | "single"
  | "double"
  | "triple_piano"
  | "checkerboard"
  | "sawtooth_border"
  | "cornerstone_frame";

export type QuiltBorderCorner = "butted" | "mitered";

export type QuiltPaletteId =
  | "heirloom_indigo"
  | "meadow_sage"
  | "nursery_pastel"
  | "modern_bauhaus"
  | "autumn_spice"
  | "monochrome_linen"
  | "celestial_gold"
  | "lotus_amethyst";

export type CrochetCharacterId =
  | "fry"
  | "leela"
  | "bender"
  | "farnsworth"
  | "zoidberg"
  | "amy"
  | "hermes"
  | "nibbler"
  | "zapp";

export type CrochetYarnWeight = "sport" | "dk" | "worsted" | "bulky" | "super_bulky";

export type CrochetTerminology = "US" | "UK";

export type DiceShapeId =
  | "d4"
  | "d6_pips"
  | "d6_num"
  | "d8"
  | "d10"
  | "d100"
  | "d12"
  | "d20";

export type DiceColorThemeId =
  | "arcane_indigo"
  | "ivory_classic"
  | "dragon_crimson"
  | "forest_emerald"
  | "royal_amethyst"
  | "nursery_pastel";

export type MaterialPreset =
  | "galvanized"
  | "copper"
  | "stainless"
  | "kraft"
  | "cardstock"
  | "cotton"
  | "linen"
  | "leather"
  | "yarn";

export type SeamLockType =
  | "lap"
  | "pittsburgh"
  | "standing"
  | "grooved"
  | "glue_tab"
  | "sewing_seam";

export type SheetGaugeId =
  | "ga26"
  | "ga24"
  | "ga22"
  | "ga20"
  | "ga18"
  | "ga16"
  | "card_65lb"
  | "card_110lb"
  | "chipboard"
  | "quilting_cotton"
  | "canvas_linen"
  | "soft_leather";

export interface SheetGaugeSpec {
  id: SheetGaugeId;
  label: string;
  category: "HVAC Sheet Metal" | "Papercraft Stock" | "Sewing & Quilting Fabrics";
  thicknessIn: number;
  defaultKFactor: number;
  defaultBendRadiusIn: number;
}

export type DevelopmentMethod =
  | "Triangulation"
  | "Parallel-Line Development"
  | "Radial-Line Development"
  | "Dihedral Hinge Unfolding"
  | "Spanning-Tree Mesh Unfolding"
  | "Architectural Facade Unfolding"
  | "Apparel Sloper & Seam Drafting"
  | "Quilt Piecing & Border Drafting"
  | "Amigurumi Spiral Rounds";

export interface PapercraftRing {
  y: number;
  radiusX: number;
  radiusZ: number;
  offsetX?: number;
  offsetZ?: number;
  twistDeg?: number;
}

export interface ImportedMeshData {
  name: string;
  format: "obj" | "stl";
  /** Flat array of triangle positions [x0,y0,z0, x1,y1,z1, x2,y2,z2, ...] normalized so minY=0 and height=1 */
  normalizedTriangles: number[];
  originalFaceCount: number;
}

export interface FittingParams {
  fittingType: FittingType;
  unit: UnitSystem;
  materialPreset: MaterialPreset;
  // Transition / duct cross sections
  inletShape: CrossSectionShape;
  outletShape: CrossSectionShape;
  inletWidth: number;
  inletDepth: number;
  inletDiameter: number;
  outletWidth: number;
  outletDepth: number;
  outletDiameter: number;
  height: number;
  offsetX: number;
  offsetY: number;
  // Elbow, Tee, Flashing & Hood params
  throatRadius: number;
  elbowAngle: number;
  goreCount: number;
  branchAngle: number;
  branchLength: number;
  roofPitch: number; // rise per 12 run (e.g. 6 = 6:12 pitch)
  // Fabrication, Seam Locks & Bend Deduction (K-Factor)
  collarLength: number;
  seamLockType: SeamLockType;
  seamAllowance: number;
  gaugeId: SheetGaugeId;
  kFactor: number;
  bendRadius: number;
  segments: number;
  // Tabletop gaming building & terrain params
  eaveOverhang: number;
  removableRoof: boolean;
  includeOpenings: boolean;
  tabletopGrid: boolean;
  facadeStyle: FacadeStyle;
  stepCount: number;
  // Sewing & Quilting params
  babyShoeSize: BabyShoeSize;
  babyShoeStyle: BabyShoeStyle;
  babyHatSize: BabyHatSize;
  babyHatStyle: BabyHatStyle;
  includeChinTies: boolean;
  quiltSizePreset: QuiltSizePreset;
  quiltDesign: QuiltDesign;
  quiltCols: number;
  quiltRows: number;
  quiltBlockSize: number;
  quiltSashingWidth: number;
  quiltBorderStyle: QuiltBorderStyle;
  quiltBorderCorner: QuiltBorderCorner;
  quiltInnerBorderWidth: number;
  quiltOuterBorderWidth: number;
  quiltPalette: QuiltPaletteId;
  quiltAlternateBlocks: boolean;
  // Crochet Amigurumi Character params
  crochetCharacter: CrochetCharacterId;
  crochetYarnWeight: CrochetYarnWeight;
  crochetTerminology: CrochetTerminology;
  crochetIncludeAccessories: boolean;
  // Papercraft loft params
  papercraftTitle: string;
  papercraftSides: number;
  papercraftColor: string;
  papercraftRings: PapercraftRing[];
  // D&D & Standard Dice (Papercraft & Pillow Sewing) params
  diceShape: DiceShapeId;
  diceColorTheme: DiceColorThemeId;
  diceShowMarkings: boolean;
  dicePipingContrast: boolean;
  // Imported .OBJ / .STL mesh data
  importedMesh?: ImportedMeshData | null;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface FoldFace {
  id: number;
  /** Local polygon vertices (3 or 4 vertices) in assembled 3D coordinates */
  verts3D: Vec3[];
  /** Parent face id in hinge tree, or null for root */
  parentId: number | null;
  /** Shared 3D edge endpoints (a -> b) with parent */
  hingeA?: Vec3;
  hingeB?: Vec3;
  /** Signed angle (radians) to rotate this face around (hingeB - hingeA) to make it coplanar with parent */
  unfoldAngle: number;
  /** Mountain fold (convex), valley fold (concave), or gentle roll bend */
  foldKind: "mountain" | "valley" | "roll";
  /** Optional seam/glue tabs attached to specific boundary edges of this face */
  tabs?: Array<{
    edgeIndex: number;
    width: number;
    label?: string;
    lockType?: SeamLockType;
  }>;
  /** Optional 3D interior cutout loops (windows, doors, hatches) coplanar with this face */
  cutoutLoops3D?: Vec3[][];
  /** Optional 3D engraved surface segments (tactical 1" grid, stone/timber/sci-fi panel lines, stitch lines, grainlines) */
  etchSegments3D?: Array<[Vec3, Vec3]>;
  /** Optional hex fabric/surface fill color for multi-fabric sewing & quilting visualizations */
  fillColor?: string;
}

export interface PatternLine2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: "cut" | "mountain" | "valley" | "roll" | "tab" | "cutout" | "seam_score" | "etch";
  angleDeg?: number;
}

export interface BendScheduleEntry {
  pieceName: string;
  bendCount: number;
  angleDeg: number;
  direction: "Up (Mountain)" | "Down (Valley)";
  bendAllowance: number;
  bendDeduction: number;
}

export interface PatternPiece {
  id: string;
  name: string;
  subtitle: string;
  faces: FoldFace[];
  /** Direction vector along which this piece moves during Exploded View */
  explodeDir: Vec3;
  explodeDistance: number;
  /** Target offset in flat 2D layout (in world X, Z plane) so multi-piece fittings spread cleanly */
  flatOffset: Vec2;
  /** Optional cutout loops (e.g. branch hole on main pipe wrapper) in 2D pattern space */
  cutoutPolygons2D?: Vec2[][];
  /** Precomputed 2D flat lines & metadata */
  lines2D: PatternLine2D[];
  outlinePolygons2D: Vec2[][];
  outlinePolygonColors2D?: Array<string | undefined>;
  bbox2D: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  area: number;
  labelPos2D: Vec2;
}

export interface MotionGuideStep {
  title: string;
  formula: string;
  explanation: string;
  highlightMode: "profile" | "construction" | "true_length" | "unroll";
}

export interface MotionGuideOverlay {
  method: DevelopmentMethod;
  /** 3D construction line segments for animated 3D explainer */
  constructionLines: Array<{
    a: Vec3;
    b: Vec3;
    color: string;
    group: "profile" | "construction" | "true_length" | "unroll";
    dashed?: boolean;
  }>;
  /** Optional apex point for radial-line cone explainer */
  apexPoint?: Vec3;
  steps: MotionGuideStep[];
}

export interface CrochetRoundStep {
  roundLabel: string;
  instruction: string;
  stitchCount: number;
  colorName?: string;
  colorHex?: string;
  note?: string;
}

export interface CrochetPartPattern {
  id: string;
  name: string;
  quantity: number;
  yarnColorName: string;
  yarnColorHex: string;
  stuffed: boolean;
  rounds: CrochetRoundStep[];
  finishingNote: string;
}

export interface CrochetYarnRequirement {
  colorName: string;
  hex: string;
  yards: number;
  grams: number;
  usage: string;
}

export interface CrochetPatternDocument {
  characterId: string;
  characterName: string;
  series: string;
  tagline: string;
  skillLevel: "Beginner" | "Intermediate" | "Advanced";
  finishedHeightDisplay: string;
  yarnWeightLabel: string;
  hookSizeLabel: string;
  gaugeLabel: string;
  safetyEyesLabel: string;
  stuffingLabel: string;
  terminology: CrochetTerminology;
  abbreviations: Array<{ code: string; meaning: string }>;
  yarnList: CrochetYarnRequirement[];
  parts: CrochetPartPattern[];
  assemblySteps: string[];
}

export interface QuiltColorCountEntry {
  hex: string;
  roleLabel: string;
  pieceCount: number;
  blockCount: number;
  sashingAndBorderCount: number;
  areaSqUnits: number;
  estYards42Wof: number;
}

export interface QuiltColorSummary {
  paletteLabel: string;
  totalPieces: number;
  totalBlockPieces: number;
  totalBorderAndSashingPieces: number;
  entries: QuiltColorCountEntry[];
}

export interface BuiltFitting {
  params: FittingParams;
  method: DevelopmentMethod;
  title: string;
  pieces: PatternPiece[];
  totalArea: number;
  totalBBox2D: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  boundingRadius3D: number;
  modelCenter3D: Vec3;
  motionGuide: MotionGuideOverlay;
  partCount: number;
  bendSchedule: BendScheduleEntry[];
  totalBendDeduction: number;
  materialThickness: number;
  crochetPattern?: CrochetPatternDocument;
  quiltColorSummary?: QuiltColorSummary;
}

export interface SavedPreset {
  id: string;
  name: string;
  createdAt: string;
  params: FittingParams;
}

export type PrintPaperSize =
  | "arch_a"
  | "arch_b"
  | "arch_c"
  | "arch_d"
  | "arch_e"
  | "arch_e1"
  | "letter"
  | "legal"
  | "tabloid"
  | "ansi_c"
  | "ansi_d"
  | "ansi_e"
  | "a4"
  | "a3"
  | "a2"
  | "a1"
  | "a0"
  | "sheet_3x8"
  | "sheet_4x8"
  | "sheet_4x10"
  | "craft_12x12"
  | "craft_12x24"
  | "laser_30x20"
  | "poster_22x28"
  | "fabric_fat_eighth"
  | "fabric_fat_quarter"
  | "fabric_half_yard_44"
  | "fabric_yard_44"
  | "fabric_yard_54"
  | "fabric_yard_60"
  | "fabric_2yard_44"
  | "fabric_wide_108";

export type PaperCategory =
  | "Standard Fabric Cuts & Bolts"
  | "US Architectural (ARCH)"
  | "US ANSI & Office"
  | "ISO Architectural (A-Series)"
  | "Sheet Metal & Craft Stock";

export interface PaperSpec {
  id: PrintPaperSize;
  label: string;
  shortLabel: string;
  category: PaperCategory;
  widthIn: number;
  heightIn: number;
  marginIn: number;
}

export interface NestedPartPlacement {
  placementId: string;
  piece: PatternPiece;
  copyIndex: number;
  sheetIndex: number;
  /** Bottom-left corner of rotated bounding box inside printable sheet coordinates (fitting units) */
  x: number;
  y: number;
  /** Rotation angle in degrees (0 or 90) */
  rotationDeg: 0 | 90;
  /** Dimensions after rotation */
  placedW: number;
  placedH: number;
  /** Whether part exceeded single sheet dimensions (marked as oversized / needs tiling or smaller scale) */
  oversized: boolean;
}

export interface NestedSheet {
  sheetIndex: number;
  placements: NestedPartPlacement[];
  usedArea: number;
  sheetArea: number;
  utilizationPct: number;
  cutLength: number;
}

export interface NestingResult {
  sheets: NestedSheet[];
  totalSheets: number;
  overallUtilizationPct: number;
  scrapPct: number;
  totalCutLength: number;
  oversizedCount: number;
  sheetW: number;
  sheetH: number;
  margin: number;
  printableW: number;
  printableH: number;
}
