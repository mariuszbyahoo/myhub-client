// src/account/ is cherry-picked byte-identical between clients, so it must not reach into either app's
// brand code. This scans every source file in the directory for import/require specifiers.
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return /\.(js|jsx|ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

function specifiers(source) {
  const out = [];
  const re = /(?:import\s[^'"]*?from\s*|import\s*\(\s*|import\s+|require\s*\(\s*|export\s[^'"]*?from\s*)['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(source))) out.push(m[1]);
  return out;
}

const files = sourceFiles(ROOT);

describe("src/account isolation", () => {
  test("has source files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  test.each(files.map((f) => [path.relative(ROOT, f), f]))("%s has no brand or shell imports", (_rel, file) => {
    const source = fs.readFileSync(file, "utf8");
    for (const spec of specifiers(source)) {
      if (!spec.startsWith(".")) {
        expect(spec).not.toMatch(/branding|components\/Shell/);
        continue;
      }
      const resolved = path.resolve(path.dirname(file), spec);
      // Relative imports must stay inside src/account/.
      expect(resolved === ROOT || resolved.startsWith(ROOT + path.sep)).toBe(true);
      expect(resolved).not.toMatch(/[\\/]branding[\\/]brands[\\/]/);
      expect(resolved).not.toMatch(/[\\/]components[\\/]Shell[\\/]/);
    }
  });
});
