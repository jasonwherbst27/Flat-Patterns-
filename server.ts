import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "16mb" }));

  const getLatestMtimeMs = (targetPath: string): number => {
    if (!fs.existsSync(targetPath)) return 0;
    const stat = fs.statSync(targetPath);
    if (!stat.isDirectory()) return stat.mtimeMs;
    let latest = stat.mtimeMs;
    for (const entry of fs.readdirSync(targetPath)) {
      latest = Math.max(latest, getLatestMtimeMs(path.join(targetPath, entry)));
    }
    return latest;
  };

  // Serve the single-file, 100% offline self-contained dist/index.html for GitHub Pages download
  app.get("/api/standalone-html", (_req, res) => {
    try {
      const distIndex = path.resolve(__dirname, "dist", "index.html");
      let needsBuild = !fs.existsSync(distIndex);
      if (!needsBuild) {
        const distMtime = fs.statSync(distIndex).mtimeMs;
        const latestSrcMtime = Math.max(
          getLatestMtimeMs(path.resolve(__dirname, "src")),
          getLatestMtimeMs(path.resolve(__dirname, "index.html")),
          getLatestMtimeMs(path.resolve(__dirname, "vite.config.ts"))
        );
        const existing = fs.readFileSync(distIndex, "utf-8");
        if (
          latestSrcMtime > distMtime ||
          !existing.includes('<script id="foldcraft-inline-bundle">') ||
          existing.includes("jsxDEV")
        ) {
          needsBuild = true;
        }
      }

      if (needsBuild) {
        execFileSync("npm", ["run", "build"], {
          cwd: __dirname,
          env: { ...process.env, NODE_ENV: "production" },
          stdio: "pipe",
          timeout: 120_000,
        });
      }

      if (!fs.existsSync(distIndex)) {
        return res.status(500).send("Standalone HTML build artifact was not created.");
      }

      const html = fs.readFileSync(distIndex, "utf-8");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="index.html"');
      res.setHeader("Cache-Control", "no-store");
      return res.send(html);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to build standalone HTML.";
      console.error("[/api/standalone-html] error:", err);
      return res.status(500).send(msg);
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
