/*
 * Build-time brand ASSET isolation.
 *
 * public/branding is a GENERATED, git-ignored staging dir. This script (run by the npm `prebuild`
 * and `prestart` hooks — so it fires before every `react-scripts build`/`start`) copies ONLY the
 * active brand's assets from brand-assets/<key>/ into public/branding/. react-scripts then copies
 * public/ into build/, so the emitted bundle contains ONLY the active brand's images — the other
 * brand's logo/icon/camo are never present. Pairs with the conditional CSS require in
 * src/branding/activeBrand.js (which drops the other brand's stylesheet from the JS/CSS bundle).
 *
 * Brand is selected by REACT_APP_BRAND_KEY (the same var CRA bakes into the JS). Default: myhub.
 */
const fs = require("fs");
const path = require("path");

const KEY = (process.env.REACT_APP_BRAND_KEY || "myhub").trim().toLowerCase();
const root = path.resolve(__dirname, "..");
const srcDir = path.join(root, "brand-assets", KEY);
const destDir = path.join(root, "public", "branding");

if (!fs.existsSync(srcDir)) {
  console.error(
    `[stage-brand-assets] Unknown brand key "${KEY}" — no brand-assets/${KEY}/ directory. ` +
      `Set REACT_APP_BRAND_KEY to one of: ${fs
        .readdirSync(path.join(root, "brand-assets"))
        .join(", ")}`
  );
  process.exit(1);
}

// Wipe the staging dir so no previous brand's assets can linger, then copy this brand's assets only.
fs.rmSync(destDir, { recursive: true, force: true });
fs.mkdirSync(destDir, { recursive: true });
// Files only: a subdirectory (source/, the editable originals) is never served.
const files = fs
  .readdirSync(srcDir, { withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => entry.name);
for (const f of files) {
  fs.copyFileSync(path.join(srcDir, f), path.join(destDir, f));
}

console.log(
  `[stage-brand-assets] brand="${KEY}" -> public/branding/ (${files.length} assets: ${files.join(", ")})`
);
