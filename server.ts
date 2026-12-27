import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add your key in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "16mb" }));

  // 1. Parse voice or natural-language fitting dictation into exact CAD parameters
  app.post("/api/parse-dictation", async (req, res) => {
    try {
      const { transcript, currentUnit } = req.body as {
        transcript?: string;
        currentUnit?: "in" | "mm";
      };

      if (!transcript || typeof transcript !== "string" || !transcript.trim()) {
        return res.status(400).json({ error: "Please provide a dictation prompt." });
      }

      const ai = getAiClient();

      const systemInstruction = `You are a master sheet-metal layout engineer, apparel/sewing pattern drafter, quilt designer, and tabletop gaming terrain modelmaker.
Convert the user's spoken or typed description of an HVAC fitting, baby/toddler shoe, baby/toddler hat, quilt pattern, tabletop gaming building/terrain, or papercraft object into exact structured parameters.
Available fittingType values:
HVAC Sheet Metal:
- "square_to_round": Square or rectangular inlet transitioning to a round outlet (triangulation).
- "rect_taper": Rectangular/square inlet to rectangular/square outlet transition or offset.
- "round_reducer": Concentric or eccentric round-to-round cone/frustum reducer.
- "round_elbow": Multi-gore mitered round pipe elbow.
- "pipe_tee": Cylindrical pipe-to-pipe tee or angled wye branch intersection.
- "rect_elbow": Rectangular radius duct elbow.
- "pants_wye": Pants / Y-branch breeching splitting one main round trunk (inletDiameter) into two angled round branches (outletDiameter, branchAngle).
- "ogee_offset": Smooth S-curve rectangular duct offset (inletWidth, inletDepth, height = run length, offsetX = lateral shift).
- "register_boot": 90-degree rectangular-to-round register boot transition (inletWidth, inletDepth, outletDiameter, height, collarLength).
- "roof_flashing": Conical storm collar & elliptical roof apron plate trimmed to a pitched roof slope (inletDiameter, outletDiameter, height, roofPitch in rise/12).
- "exhaust_hood": Pyramidal commercial canopy exhaust hood with drip skirt and top collar (inletWidth, inletDepth, outletWidth, outletDepth, height, offsetY).
Sewing & Quilting Patterns:
- "sewing_baby_shoe": Baby or toddler shoe pattern. Set babyShoeSize ("nb","s1".."s10"), babyShoeStyle ("moccasin","mary_jane","bootie","oxford"), optional inletDepth (sole length), inletWidth (sole width), height (ankle height), materialPreset ("leather","cotton","linen").
- "sewing_baby_hat": Baby or toddler hat pattern. Set babyHatSize ("preemie","nb","3_6m","6_12m","12_24m","2_4t","4_6y"), babyHatStyle ("sun_hat","beanie_6panel","pixie_bonnet","pilot_earflap"), includeChinTies, optional inletDiameter (head circumference), height (crown height), eaveOverhang (brim width), papercraftSides (4..8 crown panels), materialPreset ("cotton","linen").
- "sewing_quilt": Quilt top & border designer. Set quiltSizePreset ("wall_mini","baby_crib","toddler","lap_throw","twin","queen","king"), quiltDesign ("nine_patch","pinwheel","flying_geese","ohio_star","log_cabin","sawtooth_star","churn_dash","chevron_hst"), quiltBorderStyle ("none","single","double","cornerstone_frame","triple_piano","checkerboard","sawtooth_border"), quiltBorderCorner ("butted","mitered"), quiltPalette ("heirloom_indigo","meadow_sage","nursery_pastel","modern_bauhaus","autumn_spice","monochrome_linen"), quiltCols (2..6), quiltRows (2..6), quiltBlockSize, quiltSashingWidth, quiltInnerBorderWidth, quiltOuterBorderWidth, quiltAlternateBlocks, materialPreset ("cotton","linen").
Crochet Amigurumi Characters (Futurama Main Cast):
- "crochet_character": Amigurumi crochet character pattern. Set crochetCharacter ("bender","fry","leela","zoidberg","farnsworth","amy","hermes","nibbler","zapp"), crochetYarnWeight ("sport","dk","worsted","bulky","super_bulky"), crochetTerminology ("US" or "UK"), crochetIncludeAccessories (boolean), height (finished doll height), materialPreset ("yarn").
Tabletop Gaming Buildings & Terrain:
- "tabletop_cottage": Medieval gable-roof cottage/house (inletWidth, inletDepth, height, roofPitch, eaveOverhang, removableRoof, includeOpenings, tabletopGrid, facadeStyle).
- "tabletop_tower": Castle watchtower with fold-up crenellated battlements and conical spire (inletDiameter, height, papercraftSides 6..12, roofPitch, removableRoof, includeOpenings, tabletopGrid, facadeStyle).
- "tabletop_bunker": Sci-fi sloped armored bunker/hab module with hatch and buttresses (inletWidth, inletDepth, height, offsetX = armor batter, removableRoof, includeOpenings, tabletopGrid, facadeStyle).
- "tabletop_stairs": Single-net fold-up dungeon staircase / ruined bridge (inletWidth, inletDepth = run, height = rise, stepCount 3..8, includeOpenings, tabletopGrid, facadeStyle).
Papercraft:
- "papercraft_loft": Multi-ring faceted papercraft vessel, lantern, sculpture, or polyhedral form.

Rules:
- Respect the user's unit ("in" for inches, "mm" for millimeters). If not mentioned, default to "${currentUnit || "in"}".
- Convert feet to inches if unit is "in" (e.g. 2 feet = 24).
- For sewing & quilting, default to standard apparel/quilting seam allowances (0.375 in for shoes/hats, 0.25 in for quilts).
- For tabletop gaming buildings in inches, default to 28mm heroic scale (e.g., 1 inch = 5 ft tactical square, wall height ~2.5–3 in).
- Choose realistic, buildable defaults for any unspecified dimension.
- If the user asks for a papercraft sculpture/lamp/vase/animal/geometric form, use "papercraft_loft" and populate papercraftRings (4 to 7 rings from bottom y=0 to top y=height).
- Always provide a concise, helpful summary explaining the pattern drafted.`;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: `User dictation: "${transcript.trim()}"`,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              fittingType: {
                type: "string",
                enum: [
                  "square_to_round",
                  "rect_taper",
                  "round_reducer",
                  "round_elbow",
                  "pipe_tee",
                  "rect_elbow",
                  "pants_wye",
                  "ogee_offset",
                  "register_boot",
                  "roof_flashing",
                  "exhaust_hood",
                  "sewing_baby_shoe",
                  "sewing_baby_hat",
                  "sewing_quilt",
                  "crochet_character",
                  "tabletop_cottage",
                  "tabletop_tower",
                  "tabletop_bunker",
                  "tabletop_stairs",
                  "papercraft_loft",
                ],
              },
              unit: { type: "string", enum: ["in", "mm"] },
              materialPreset: {
                type: "string",
                enum: [
                  "galvanized",
                  "copper",
                  "stainless",
                  "kraft",
                  "cardstock",
                  "cotton",
                  "linen",
                  "leather",
                  "yarn",
                ],
              },
              inletWidth: { type: "number" },
              inletDepth: { type: "number" },
              inletDiameter: { type: "number" },
              outletWidth: { type: "number" },
              outletDepth: { type: "number" },
              outletDiameter: { type: "number" },
              height: { type: "number" },
              offsetX: { type: "number" },
              offsetY: { type: "number" },
              throatRadius: { type: "number" },
              elbowAngle: { type: "number" },
              goreCount: { type: "integer" },
              branchAngle: { type: "number" },
              branchLength: { type: "number" },
              roofPitch: { type: "number" },
              collarLength: { type: "number" },
              eaveOverhang: { type: "number" },
              removableRoof: { type: "boolean" },
              includeOpenings: { type: "boolean" },
              tabletopGrid: { type: "boolean" },
              facadeStyle: {
                type: "string",
                enum: ["none", "stone", "timber", "brick", "scifi"],
              },
              stepCount: { type: "integer" },
              babyShoeSize: {
                type: "string",
                enum: ["nb", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10"],
              },
              babyShoeStyle: {
                type: "string",
                enum: ["moccasin", "mary_jane", "bootie", "oxford"],
              },
              babyHatSize: {
                type: "string",
                enum: ["preemie", "nb", "3_6m", "6_12m", "12_24m", "2_4t", "4_6y"],
              },
              babyHatStyle: {
                type: "string",
                enum: ["sun_hat", "beanie_6panel", "pixie_bonnet", "pilot_earflap"],
              },
              includeChinTies: { type: "boolean" },
              quiltSizePreset: {
                type: "string",
                enum: ["wall_mini", "baby_crib", "toddler", "lap_throw", "twin", "queen", "king"],
              },
              quiltDesign: {
                type: "string",
                enum: [
                  "nine_patch",
                  "pinwheel",
                  "flying_geese",
                  "ohio_star",
                  "log_cabin",
                  "sawtooth_star",
                  "churn_dash",
                  "chevron_hst",
                ],
              },
              quiltCols: { type: "integer" },
              quiltRows: { type: "integer" },
              quiltBlockSize: { type: "number" },
              quiltSashingWidth: { type: "number" },
              quiltBorderStyle: {
                type: "string",
                enum: [
                  "none",
                  "single",
                  "double",
                  "cornerstone_frame",
                  "triple_piano",
                  "checkerboard",
                  "sawtooth_border",
                ],
              },
              quiltBorderCorner: {
                type: "string",
                enum: ["butted", "mitered"],
              },
              quiltInnerBorderWidth: { type: "number" },
              quiltOuterBorderWidth: { type: "number" },
              quiltPalette: {
                type: "string",
                enum: [
                  "heirloom_indigo",
                  "meadow_sage",
                  "nursery_pastel",
                  "modern_bauhaus",
                  "autumn_spice",
                  "monochrome_linen",
                ],
              },
              quiltAlternateBlocks: { type: "boolean" },
              crochetCharacter: {
                type: "string",
                enum: [
                  "fry",
                  "leela",
                  "bender",
                  "farnsworth",
                  "zoidberg",
                  "amy",
                  "hermes",
                  "nibbler",
                  "zapp",
                ],
              },
              crochetYarnWeight: {
                type: "string",
                enum: ["sport", "dk", "worsted", "bulky", "super_bulky"],
              },
              crochetTerminology: {
                type: "string",
                enum: ["US", "UK"],
              },
              crochetIncludeAccessories: { type: "boolean" },
              seamAllowance: { type: "number" },
              segments: { type: "integer" },
              papercraftTitle: { type: "string" },
              papercraftSides: { type: "integer" },
              papercraftRings: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    y: { type: "number" },
                    radiusX: { type: "number" },
                    radiusZ: { type: "number" },
                    offsetX: { type: "number" },
                    offsetZ: { type: "number" },
                    twistDeg: { type: "number" },
                  },
                  required: ["y", "radiusX", "radiusZ"],
                },
              },
              summary: { type: "string" },
            },
            required: ["fittingType", "unit", "summary"],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: "Model returned an empty response." });
      }
      const parsed = JSON.parse(raw);
      return res.json(parsed);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to parse dictation.";
      console.error("[/api/parse-dictation] error:", err);
      return res.status(500).json({ error: message });
    }
  });

  // 2. Analyze an uploaded photo or 3D image into an unfoldable papercraft / fitting model
  app.post("/api/analyze-image", async (req, res) => {
    try {
      const { imageBase64, mimeType, targetHeight, unit, styleNote } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        targetHeight?: number;
        unit?: "in" | "mm";
        styleNote?: string;
      };

      if (!imageBase64 || !mimeType) {
        return res.status(400).json({ error: "Image data and MIME type are required." });
      }

      const ai = getAiClient();
      const desiredUnit = unit === "mm" ? "mm" : "in";
      const desiredHeight =
        typeof targetHeight === "number" && targetHeight > 0
          ? targetHeight
          : desiredUnit === "mm"
            ? 220
            : 9;

      const prompt = `Analyze this image (photo, sketch, or 3D render) and design a buildable, faceted flat-pattern development for it.
If the image shows an HVAC duct fitting (like a square-to-round transition, elbow, cone reducer, or pipe tee), classify it accurately and output its proportions.
Otherwise, design a sculptural faceted papercraft model ("papercraft_loft") that faithfully captures the object's silhouette, taper, waist, shoulders, and cross-sectional symmetry using 5 to 8 stacked polygonal rings from y=0 to y=${desiredHeight} ${desiredUnit}.
Choose between 5 and 10 radial facets (papercraftSides) so it looks sculptural yet cleanly foldable from cardstock with glue tabs.
${styleNote ? `User note: ${styleNote}` : ""}
Return valid JSON matching the schema.`;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: [
          {
            type: "image",
            mime_type: mimeType,
            data: imageBase64,
          },
          {
            type: "text",
            text: prompt,
          },
        ],
        system_instruction:
          "You are a precision 3D geometrician who converts reference photos and 3D images into buildable multi-ring faceted papercraft nets and HVAC sheet-metal fittings. Ensure every ring radius is positive and monotonically ordered in y from 0 to targetHeight.",
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              objectName: { type: "string" },
              detectedCategory: {
                type: "string",
                enum: ["papercraft", "hvac_fitting"],
              },
              fittingType: {
                type: "string",
                enum: [
                  "square_to_round",
                  "rect_taper",
                  "round_reducer",
                  "round_elbow",
                  "pipe_tee",
                  "rect_elbow",
                  "papercraft_loft",
                ],
              },
              recommendedMethod: { type: "string" },
              foldComplexity: { type: "string", enum: ["Beginner", "Intermediate", "Advanced"] },
              papercraftSides: { type: "integer" },
              papercraftRings: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    y: { type: "number" },
                    radiusX: { type: "number" },
                    radiusZ: { type: "number" },
                    offsetX: { type: "number" },
                    offsetZ: { type: "number" },
                    twistDeg: { type: "number" },
                  },
                  required: ["y", "radiusX", "radiusZ"],
                },
              },
              inletWidth: { type: "number" },
              inletDepth: { type: "number" },
              inletDiameter: { type: "number" },
              outletWidth: { type: "number" },
              outletDepth: { type: "number" },
              outletDiameter: { type: "number" },
              height: { type: "number" },
              elbowAngle: { type: "number" },
              goreCount: { type: "integer" },
              accentColorHex: { type: "string" },
              fabricationNotes: { type: "string" },
            },
            required: [
              "objectName",
              "detectedCategory",
              "fittingType",
              "recommendedMethod",
              "foldComplexity",
              "fabricationNotes",
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: "Image analysis returned an empty response." });
      }
      const parsed = JSON.parse(raw);
      return res.json(parsed);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to analyze image.";
      console.error("[/api/analyze-image] error:", err);
      return res.status(500).json({ error: message });
    }
  });

  // Mount Vite middleware in dev or serve static dist/ in production
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FoldCraft server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
