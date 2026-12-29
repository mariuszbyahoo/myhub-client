/*
 * Builds the SSR islands with esbuild — OUTSIDE the CRA webpack graph — into build/islands/. Runs as the
 * `postbuild` hook (after `react-scripts build`, which cleans build/ and copies public/), so the islands
 * survive into the deployed static output. Also stages the hls.js UMD as a lazily-loadable /islands/hls.min.js
 * (kept out of the island's initial bundle; the island pulls it only on first play).
 */
const path = require("path");
const fs = require("fs");
const esbuild = require("esbuild");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "build", "islands");
fs.mkdirSync(outDir, { recursive: true });

esbuild.buildSync({
  entryPoints: [path.join(root, "islands", "video-showcase.tsx")],
  bundle: true,
  format: "iife",
  minify: true,
  target: ["es2018"],
  outfile: path.join(outDir, "video-showcase.js"),
});

// Stage the hls.js UMD (already a project dependency) for on-demand loading by the island.
const hlsSrc = path.join(root, "node_modules", "hls.js", "dist", "hls.min.js");
fs.copyFileSync(hlsSrc, path.join(outDir, "hls.min.js"));

console.log("[build-islands] wrote build/islands/video-showcase.js + hls.min.js");
