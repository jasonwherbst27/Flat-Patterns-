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
  | "papercraft_loft"
  | "imported_mesh";

export type CrossSectionShape = "square" | "round";

export type FacadeStyle = "none" | "stone" | "timber" | "brick" | "scifi";

export type MaterialPreset =
  | "galvanized"
  | "copper"
  | "stainless"
  | "kraft"
  | "cardstock";

export type SeamLockType =
  | "lap"
  | "pittsburgh"
  | "standing"
  | "grooved"
  | "glue_tab";

export type SheetGaugeId =
  | "ga26"
  | "ga24"
  | "ga22"
  | "ga20"
  | "ga18"
  | "ga16"
  | "card_65lb"
  | "card_110lb"
  | "chipboard";

export interface SheetGaugeSpec {
  id: SheetGaugeId;
  label: string;
  category: "HVAC Sheet Metal" | "Papercraft Stock";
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
  | "Architectural Facade Unfolding";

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
  // Papercraft loft params
  papercraftTitle: string;
  papercraftSides: number;
  papercraftColor: string;
  papercraftRings: PapercraftRing[];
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
  /** Optional 3D engraved surface segments (tactical 1" grid, stone/timber/sci-fi panel lines) */
  etchSegments3D?: Array<[Vec3, Vec3]>;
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
  | "poster_22x28";

export type PaperCategory =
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
