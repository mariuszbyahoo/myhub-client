import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";

// docker/30-runtime-config.sh: turns API_ADDRESS, CLIENT_ID, REDIRECT_URI and the two cookie names into /runtime-config.js
// at container start. Run for real under sh; the file it writes is evaluated as the browser would.
const ROOT = path.join(__dirname, "..");
const SCRIPT = path.join(ROOT, "docker", "30-runtime-config.sh");
const DEFAULT_FILE = path.join(ROOT, "public", "runtime-config.js");

const ALL = {
  API_ADDRESS: "api.runtime.example:8443",
  CLIENT_ID: "11111111-2222-4333-8444-555555555555",
  REDIRECT_URI: "https://runtime.example/sign-in-landing",
  STATE_COOKIE_NAME: "rt_oauth_state",
  CODE_VERIFIER_COOKIE_NAME: "rt.pkce-verifier",
};

let dir;
let file;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "runtime-config-"));
  file = path.join(dir, "runtime-config.js");
  fs.copyFileSync(DEFAULT_FILE, file);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const run = (env = {}) => {
  const r = spawnSync("sh", [SCRIPT], { env: { PATH: process.env.PATH, RUNTIME_CONFIG_FILE: file, ...env }, encoding: "utf8" });
  return { status: r.status, stderr: r.stderr, text: fs.readFileSync(file, "utf8") };
};
const evaluate = (text) => {
  const window = {};
  vm.runInNewContext(text, { window });
  return window.__APP_CONFIG__;
};
const defaultText = () => fs.readFileSync(DEFAULT_FILE, "utf8");

test("the committed default defines an empty object and nothing else", () => {
  const window = {};
  const context = { window };
  vm.runInNewContext(defaultText(), context);
  expect(window).toEqual({ __APP_CONFIG__: {} });
  expect(Object.keys(context)).toEqual(["window"]);
});

test("nothing set: the default file stays as it is", () => {
  const r = run();
  expect(r.status).toBe(0);
  expect(r.text).toBe(defaultText());
});

test("all set: every value, under the keys src/runtimeConfig.js reads", () => {
  const r = run(ALL);
  expect(r.status).toBe(0);
  expect(evaluate(r.text)).toEqual({
    apiAddress: ALL.API_ADDRESS,
    clientId: ALL.CLIENT_ID,
    redirectUri: ALL.REDIRECT_URI,
    stateCookieName: ALL.STATE_COOKIE_NAME,
    codeVerifierCookieName: ALL.CODE_VERIFIER_COOKIE_NAME,
  });
});

test("only some set: only those keys are written", () => {
  const r = run({ API_ADDRESS: "api.runtime.example" });
  expect(r.status).toBe(0);
  expect(evaluate(r.text)).toEqual({ apiAddress: "api.runtime.example" });
});

test.each([
  ["API_ADDRESS", "https://api.runtime.example"],
  ["API_ADDRESS", "api.runtime.example/path"],
  ["API_ADDRESS", "api.runtime.example\nevil.example"],
  ["CLIENT_ID", "not-a-guid"],
  ["CLIENT_ID", "11111111-2222-4333-8444-5555555555555"],
  ["REDIRECT_URI", "http://runtime.example/sign-in-landing"],
  ["REDIRECT_URI", "https://runtime.example/a b"],
  // eslint-disable-next-line no-script-url
  ["REDIRECT_URI", "javascript:alert(1)"],
  ["STATE_COOKIE_NAME", "state;Path=/"],
  ["CODE_VERIFIER_COOKIE_NAME", 'verifier"'],
])("%s=%j is refused: the start fails, names the variable, and writes nothing", (name, value) => {
  const r = run({ ...ALL, [name]: value });
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain(name);
  expect(r.text).toBe(defaultText());
});

test("a value with quotes or a closing script tag cannot leave its JSON string", () => {
  const redirect = `https://runtime.example/landing?x="});alert(1);//</script><script>alert(2)</script>&y=\\`;
  const r = run({ REDIRECT_URI: redirect });
  expect(r.status).toBe(0);
  expect(r.text).not.toMatch(/<|>/);
  expect(r.text.trim().split("\n")).toHaveLength(1);
  expect(evaluate(r.text)).toEqual({ redirectUri: redirect });
});

test("the shell loads the file before the bundle, and nginx never caches it nor falls back to the shell", () => {
  const html = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  expect(scripts[0]).toBe('<script src="%PUBLIC_URL%/runtime-config.js">');
  // CRA appends the bundle as deferred scripts, which run after every classic script in the document.
  expect(scripts[0]).not.toMatch(/\b(defer|async|type=)/);

  const nginx = fs.readFileSync(path.join(ROOT, "nginx.conf"), "utf8");
  const block = nginx.match(/location = \/runtime-config\.js \{([^}]*)\}/);
  expect(block).not.toBeNull();
  expect(block[1]).toContain('add_header Cache-Control "no-store" always;');
  expect(block[1]).toMatch(/try_files \$uri =404;/);
});

test("the image runs it before the brand shell", () => {
  const dockerfile = fs.readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
  expect(dockerfile).toContain("COPY docker/30-runtime-config.sh /docker-entrypoint.d/30-runtime-config.sh");
  expect(dockerfile).toMatch(/chmod 755 [^\n]*\/docker-entrypoint\.d\/30-runtime-config\.sh/);
});
