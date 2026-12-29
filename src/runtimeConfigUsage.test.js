import fs from "fs";
import path from "path";

// The five identity values are read in src/runtimeConfig.js only; a direct process.env read elsewhere would ignore the
// run-time config and silently use the baked value.
const SRC = __dirname;
const NAMES = "REACT_APP_(API_ADDRESS|CLIENT_ID|REDIRECT_URI|STATE_COOKIE_NAME|CODE_VERIFIER_COOKIE_NAME)";
const isTest = (rel) => /\.test\.[jt]sx?$/.test(rel) || rel.split("/").includes("__tests__");

// src/account/ is kept byte-identical with a sibling client, so it cannot import runtimeConfig.js. Its
// apiOrigin() reads window.__APP_CONFIG__.apiAddress itself and names REACT_APP_API_ADDRESS only as the baked fallback
// (accountRuntimeApiAddress.test.js). It may name that one value and none of the other four.
const ACCOUNT_MODULE = "account/";
const ACCOUNT_NAMES = "REACT_APP_(CLIENT_ID|REDIRECT_URI|STATE_COOKIE_NAME|CODE_VERIFIER_COOKIE_NAME)";

function sourceFiles(dir = SRC, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) out.push(path.relative(SRC, full).split(path.sep).join("/"));
  }
  return out;
}

const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");

test("no non-test source outside runtimeConfig.js reads the five values from process.env", () => {
  const direct = new RegExp(`process\\.env\\s*(\\.\\s*${NAMES}\\b|\\[\\s*["'\`]${NAMES})`);
  const offenders = sourceFiles().filter((rel) => !isTest(rel) && rel !== "runtimeConfig.js" && direct.test(read(rel)));
  expect(offenders).toEqual([]);
});

test("outside runtimeConfig.js, only the carried account module names them at all", () => {
  const named = new RegExp(`\\b${NAMES}\\b`);
  const offenders = sourceFiles().filter(
    (rel) => !isTest(rel) && rel !== "runtimeConfig.js" && !rel.startsWith(ACCOUNT_MODULE) && named.test(read(rel))
  );
  expect(offenders).toEqual([]);
});

test("the carried account module names only REACT_APP_API_ADDRESS", () => {
  const named = new RegExp(`\\b${ACCOUNT_NAMES}\\b`);
  const files = sourceFiles().filter((rel) => !isTest(rel) && rel.startsWith(ACCOUNT_MODULE));
  expect(files.length).toBeGreaterThan(0);
  expect(files.filter((rel) => named.test(read(rel)))).toEqual([]);
});

test("the guard itself finds a direct read", () => {
  const direct = new RegExp(`process\\.env\\s*(\\.\\s*${NAMES}\\b|\\[\\s*["'\`]${NAMES})`);
  // eslint-disable-next-line no-template-curly-in-string
  expect(direct.test("`https://${process.env.REACT_APP_API_ADDRESS}/x`")).toBe(true);
  expect(direct.test('process.env["REACT_APP_CLIENT_ID"]')).toBe(true);
  expect(direct.test("runtimeConfig.apiAddress")).toBe(false);
});
