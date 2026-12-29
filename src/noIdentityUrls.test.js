import fs from "fs";
import path from "path";

// RR-CL-10: the API's server-rendered Identity pages are gone, so nothing under src/ may mention their URLs,
// tests included. The pattern is assembled so that this file does not match itself.
const IDENTITY_URL = new RegExp(["", "identity", ""].join("/"), "i");

const files = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : [p];
  });

test("no Identity page URL anywhere under src/", () => {
  expect(IDENTITY_URL.test(["https://api.example", "Identity", "Account"].join("/"))).toBe(true);
  const all = files(__dirname);
  expect(all).toContain(__filename);
  const offenders = all.filter((f) => IDENTITY_URL.test(fs.readFileSync(f, "utf8")));
  expect(offenders.map((f) => path.relative(__dirname, f))).toEqual([]);
});
