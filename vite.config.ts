import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

/**
 * Post-build plugin that merges emitted CSS and JS bundles directly into dist/index.html
 * (and mirrors it to docs/index.html for branch-based GitHub Pages), producing a single
 * 100% offline, self-contained HTML file that runs on GitHub Pages AND local file:// URLs.
 */
function inlineSingleFileHtmlPlugin() {
  return {
    name: 'inline-single-file-html',
    apply: 'build' as const,
    enforce: 'post' as const,
    closeBundle(error?: Error): void {
      if (error) return;
      const distDir = path.resolve(__dirname, 'dist');
      const indexPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexPath)) return;

      let html = fs.readFileSync(indexPath, 'utf-8');
      const filesToDelete: string[] = [];
      const inlinedScripts: string[] = [];

      // Remove modulepreload hints since everything is inlined into one script tag
      html = html.replace(/<link[^>]*rel=["']modulepreload["'][^>]*>\s*/gi, '');

      // Remove dev-only static GitHub Pages root fallback script if present
      html = html.replace(
        /<script\b[^>]*id=["']dev-ghpages-fallback["'][^>]*>[\s\S]*?<\/script>\s*/gi,
        ''
      );

      // Inline all emitted local stylesheet links inside <head>
      html = html.replace(
        /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
        (match, href: string) => {
          if (/^https?:\/\//i.test(href)) return match;
          const cleanRel = href.replace(/^\.?\//, '');
          const cssPath = path.join(distDir, cleanRel);
          if (!fs.existsSync(cssPath)) return match;
          const css = fs.readFileSync(cssPath, 'utf-8').replace(/<\/style/gi, '<\\/style');
          filesToDelete.push(cssPath);
          return `<style>${css}</style>`;
        }
      );

      // Extract emitted local script bundles (remove from <head> so they run AFTER <div id="root">)
      html = html.replace(
        /<script\b[^>]*src=["']([^"']+)["'][^>]*><\/script>\s*/gi,
        (match, src: string) => {
          if (/^https?:\/\//i.test(src)) return match;
          const cleanRel = src.replace(/^\.?\//, '');
          const jsPath = path.join(distDir, cleanRel);
          if (!fs.existsSync(jsPath)) return match;
          const js = fs
            .readFileSync(jsPath, 'utf-8')
            .replace(/<\/script/gi, '<\\/script')
            .replace(/<!--/g, '<\\!--');
          filesToDelete.push(jsPath);
          inlinedScripts.push(js);
          return '';
        }
      );

      // Inject classic IIFE bundle at the end of <body> right after <div id="root"></div>
      // Classic <script> (non-module) works seamlessly on both https:// GitHub Pages AND file:// disk
      if (inlinedScripts.length > 0) {
        const combinedJs = inlinedScripts.join('\n;\n');
        const scriptTag = `\n    <script id="foldcraft-inline-bundle">${combinedJs}</script>\n  `;
        if (/<\/body>/i.test(html)) {
          html = html.replace(/<\/body>/i, () => `${scriptTag}</body>`);
        } else {
          html += scriptTag;
        }
      }

      fs.writeFileSync(indexPath, html, 'utf-8');

      // Mirror the standalone single-file build to docs/index.html for zero-config GitHub Pages
      const docsDir = path.resolve(__dirname, 'docs');
      fs.mkdirSync(docsDir, {recursive: true});
      fs.writeFileSync(path.join(docsDir, 'index.html'), html, 'utf-8');
      // Prevent GitHub Pages Jekyll from altering or ignoring files
      fs.writeFileSync(path.join(distDir, '.nojekyll'), '', 'utf-8');
      fs.writeFileSync(path.join(docsDir, '.nojekyll'), '', 'utf-8');

      // Remove now-inlined loose asset files and empty assets folder
      for (const filePath of filesToDelete) {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
      const assetsDir = path.join(distDir, 'assets');
      if (fs.existsSync(assetsDir) && fs.readdirSync(assetsDir).length === 0) {
        fs.rmdirSync(assetsDir);
      }
    },
  };
}

export default defineConfig(({command}) => {
  return {
    base: './',
    define:
      command === 'build'
        ? {
            'process.env.NODE_ENV': JSON.stringify('production'),
          }
        : undefined,
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      inlineSingleFileHtmlPlugin(),
    ],
    build: {
      cssCodeSplit: false,
      assetsInlineLimit: 100_000_000,
      chunkSizeWarningLimit: 3000,
      rollupOptions: {
        output: {
          format: 'iife',
          name: 'FoldCraftApp',
          codeSplitting: false,
        },
      },
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
