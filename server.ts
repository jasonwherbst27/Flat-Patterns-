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

      const systemInstruction = `You are a master sheet-metal layout engineer, architectural modelmaker, and tabletop gaming terrain designer.
Convert the user's spoken or typed description of an HVAC fitting, tabletop gaming building/terrain, or papercraft object into exact structured parameters.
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
- For tabletop gaming buildings in inches, default to 28mm heroic scale (e.g., 1 inch = 5 ft tactical square, wall height ~2.5–3 in).
- Choose realistic, buildable defaults for any unspecified dimension.
- If the user asks for a papercraft sculpture/lamp/vase/animal/geometric form, use "papercraft_loft" and populate papercraftRings (4 to 7 rings from bottom y=0 to top y=height).
- Always provide a concise, helpful engineering summary explaining the layout method selected.`;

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
                enum: ["galvanized", "copper", "stainless", "kraft", "cardstock"],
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
