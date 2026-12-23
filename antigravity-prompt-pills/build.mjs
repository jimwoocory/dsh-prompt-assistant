import esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, "dist");
fs.mkdirSync(outDir, { recursive: true });

const bundled = await esbuild.build({
  entryPoints: [path.join(__dirname, "src", "app.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  write: false,
});

const jsCode = bundled.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: transparent;
    color: var(--color-text-primary, #1e293b);
    font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif);
    font-size: 12.5px;
    line-height: 1.4;
    -webkit-font-smoothing: antialiased;
  }
  .pa-stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 7px;
    padding: 2px 6px 2px;
    width: 100%;
  }
  .pa-anchor {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    min-height: 27px;
    padding: 2px 10px 2px 5px;
    border-radius: 999px;
    border: 1px solid var(--color-border-primary, rgba(148, 163, 184, 0.28));
    background: color-mix(in srgb, var(--color-background-primary, #ffffff) 92%, #3b66f5 3%);
    font-size: 11.5px;
    color: var(--color-text-secondary, #64748b);
  }
  .pa-anchor.is-sent {
    border-color: rgba(34, 197, 94, 0.34);
  }
  .pa-anchor-text {
    max-width: min(460px, 72vw);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pa-dot {
    opacity: 0.45;
    user-select: none;
  }
  .pa-linkbtn {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 20px;
    padding: 0 7px;
    border: 0;
    border-radius: 999px;
    background: rgba(59, 102, 245, 0.09);
    color: #3b66f5;
    font: inherit;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.14s ease, color 0.14s ease;
  }
  .pa-linkbtn:hover, .pa-linkbtn.is-pinned {
    background: #3b66f5;
    color: #ffffff;
  }
  .pa-badge {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: 19px;
    height: 19px;
    border-radius: 7px;
    background: #ebf1ff;
    color: #3b66f5;
    font-size: 11px;
    font-weight: 650;
  }
  .pa-badge.is-sent {
    background: rgba(34, 197, 94, 0.15);
    color: #16a34a;
  }
  .pa-pills-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 8px;
    max-width: 100%;
  }
  .pa-pill {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    min-height: 34px;
    padding: 3px 5px;
    border-radius: 999px;
    border: 1px solid var(--color-border-primary, #e2e8f0);
    background: var(--color-background-primary, #ffffff);
    box-shadow: 0 4px 14px -3px rgba(15, 23, 42, 0.08);
    transition: border-color 0.14s ease, box-shadow 0.14s ease;
  }
  .pa-pill:hover, .pa-pill.is-active {
    border-color: rgba(59, 102, 245, 0.55);
    box-shadow: 0 6px 18px -4px rgba(59, 102, 245, 0.16);
  }
  .pa-pill-main {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding: 2px 7px 2px 2px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--color-text-primary, #1e293b);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    text-align: left;
  }
  .pa-pill-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: min(290px, calc(100vw - 100px));
  }
  .pa-pill-send {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: 23px;
    height: 23px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: #ebf1ff;
    color: #3b66f5;
    cursor: pointer;
    transition: background-color 0.14s ease, color 0.14s ease;
  }
  .pa-pill-send:hover:not(:disabled) {
    background: #3b66f5;
    color: #ffffff;
  }
  .pa-iconbtn {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--color-text-secondary, #64748b);
    cursor: pointer;
  }
  .pa-iconbtn:hover {
    background: rgba(148, 163, 184, 0.15);
    color: var(--color-text-primary, #1e293b);
  }
  .pa-editor-drawer {
    width: min(600px, 96%);
  }
  .pa-editor-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px 4px 8px;
    border-radius: 999px;
    border: 1px solid rgba(59, 102, 245, 0.5);
    background: var(--color-background-primary, #ffffff);
  }
  .pa-editor-input {
    flex: 1 1 auto;
    min-width: 0;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--color-text-primary, #1e293b);
    font: inherit;
    font-size: 13px;
    padding: 2px 4px;
  }
  .pa-editor-send {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding: 0 10px 0 8px;
    border: 0;
    border-radius: 999px;
    background: #3b66f5;
    color: #ffffff;
    font: inherit;
    font-size: 11.5px;
    font-weight: 500;
    cursor: pointer;
  }
  .toast {
    position: fixed;
    right: 10px;
    top: 2px;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 11px;
    background: #0f172a;
    color: #ffffff;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.15s ease;
    z-index: 50;
  }
  .toast.visible { opacity: 0.94; }
</style>
</head>
<body>
  <div id="root"></div>
  <div id="toast" class="toast"></div>
  <script>${jsCode}</script>
</body>
</html>
`;

fs.writeFileSync(path.join(outDir, "app.html"), html, "utf8");
console.log("Built dist/app.html bytes=" + Buffer.byteLength(html, "utf8"));
