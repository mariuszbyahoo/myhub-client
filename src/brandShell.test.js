import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

// docker/40-brand-shell.sh: turns BRAND_* env into nginx includes at container start. Run for real under sh.
// nginx itself is exercised by the stack test; here: what is written, what is escaped, what is refused.
const ROOT = path.join(__dirname, "..");
const SCRIPT = path.join(ROOT, "docker", "40-brand-shell.sh");

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "brand-shell-")); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const run = (env = {}) => {
  execFileSync("sh", [SCRIPT], { env: { PATH: process.env.PATH, BRAND_CONF_DIR: dir, ...env }, stdio: "pipe" });
  return Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]));
};

test("no env writes nothing, and removes what an earlier start left", () => {
  expect(run()).toEqual({});
  run({ BRAND_TITLE: "X", BRAND_NOINDEX: "true", API_UPSTREAM: "http://a-api:8080" });
  expect(run()).toEqual({});
});

test("every needle it replaces exists in public/index.html", () => {
  const shell = run({
    BRAND_TITLE: "T", BRAND_DESCRIPTION: "D", BRAND_LANG: "pl", BRAND_FAVICON: "/brand/f.png", BRAND_APPLE_TOUCH_ICON: "/brand/a.png",
  })["shell.conf"];
  const needles = [...shell.matchAll(/^sub_filter '([^']*)'/gm)].map((m) => m[1]);
  expect(needles.length).toBe(7);
  // The build minifies the template: no %PUBLIC_URL%, no " />", attributes on one line.
  const built = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8")
    .replace(/%PUBLIC_URL%/g, "").replace(/\s+/g, " ").replace(/ \/>/g, "/>").replace(/<meta name="description" content/, '<meta name="description" content');
  for (const needle of needles) expect(built).toContain(needle);
});

test("title, description and og tags", () => {
  const shell = run({ BRAND_TITLE: "Na Pieńku", BRAND_DESCRIPTION: "Opis", BRAND_OG_IMAGE: "https://x.example/brand/og.jpg" })["shell.conf"];
  expect(shell).toContain("<title>Na Pieńku</title>");
  expect(shell).toContain('<meta name="description" content="Opis"/>');
  expect(shell).toContain('<meta property="og:title" content="Na Pieńku"/>');
  expect(shell).toContain('<meta property="og:image" content="https://x.example/brand/og.jpg"/>');
  expect(shell).not.toContain("noindex");
});

test("a value cannot leave its tag, the nginx string, or name an nginx variable", () => {
  const shell = run({ BRAND_TITLE: `a'; } b </title><script>"$host"\\ & c\nd` })["shell.conf"];
  const line = shell.split("\n").find((l) => l.includes("<title>"));
  expect(line).toContain("<title>a&#39;; } b &lt;/title&gt;&lt;script&gt;&quot;&#36;host&quot;&#92; &amp; c d</title>");
  expect(shell).not.toContain("$host");
});

test("noindex: robots meta, header and robots.txt", () => {
  const files = run({ BRAND_NOINDEX: "true" });
  expect(files["shell.conf"]).toContain('<meta name="robots" content="noindex,nofollow"/>');
  expect(files["shell.conf"]).toContain('add_header X-Robots-Tag "noindex, nofollow" always;');
  expect(files["server.conf"]).toContain("Disallow: /\\n");
  expect(run({ BRAND_NOINDEX: "false" })).toEqual({});
});

test("the API upstream is a plain http origin or the container does not start", () => {
  expect(run({ API_UPSTREAM: "http://demo-a1-api:8080" })["upstream.conf"]).toMatch(/^set \$\w+_upstream http:\/\/demo-a1-api:8080;\n$/);
  for (const bad of ["demo-a1-api", "http://x;return 200", "http://x/ y", "file:///x"]) {
    expect(() => run({ API_UPSTREAM: bad })).toThrow();
  }
});
