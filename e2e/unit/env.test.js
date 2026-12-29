// Run with `npm run test:unit`. All values are invented.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import globalTeardown from "../globalTeardown.js";
import { registeredPattern } from "../helpers/cleanup.js";
import { cfg, requireEnv } from "../helpers/env.js";

const VALUES = {
  ADMIN_EMAIL: "admin@example.com",
  CREATOR_PASS: "invented-admin",
  CONSUMER_EMAIL: "consumer@example.com",
  CONSUMER_PASS: "invented-consumer",
  REGISTER_EMAIL_BASE: "invented.base",
  REGISTER_PASS: "Invented-register",
  PPP_BUYER_EMAIL: "buyer@example.com",
  PPP_BUYER_PASS: "invented-buyer",
  PPP_SUB_EMAIL: "subscriber@example.com",
  PPP_SUB_PASS: "invented-subscriber",
  PPP_SSH: "nobody@box.example.com",
  PPP_DB_USER: "invented-db-user",
  PPP_DB_NAME: "invented-db-name",
};
const READ = {
  ADMIN_EMAIL: () => cfg.admin.email,
  CREATOR_PASS: () => cfg.admin.pass,
  CONSUMER_EMAIL: () => cfg.consumer.email,
  CONSUMER_PASS: () => cfg.consumer.pass,
  REGISTER_EMAIL_BASE: () => cfg.registerBase,
  REGISTER_PASS: () => cfg.registerPass,
  PPP_BUYER_EMAIL: () => cfg.buyer.email,
  PPP_BUYER_PASS: () => cfg.buyer.pass,
  PPP_SUB_EMAIL: () => cfg.subscriber.email,
  PPP_SUB_PASS: () => cfg.subscriber.pass,
  PPP_SSH: () => cfg.ssh,
  PPP_DB_USER: () => cfg.dbUser,
  PPP_DB_NAME: () => cfg.dbName,
};
const NAMES = Object.keys(VALUES);

const original = { ...process.env };
beforeEach(() => Object.assign(process.env, VALUES));
afterEach(() => {
  for (const name of [...NAMES, "STRIPE_TEST_KEY", "PATH"]) {
    if (original[name] === undefined) delete process.env[name];
    else process.env[name] = original[name];
  }
});

// Names only in the failure text too: a restored literal must not end up in a test log.
function failure(read, name) {
  try {
    read();
  } catch (error) {
    return error.message;
  }
  return assert.fail(`${name} was read without being set`);
}
const assertNoValue = (message) => {
  for (const name of NAMES) assert.ok(!message.includes(VALUES[name]), `the message contains the value of ${name}`);
};

test("all variables set: requireEnv returns them in order, cfg reads each one", () => {
  assert.deepEqual(requireEnv(...NAMES), Object.values(VALUES));
  for (const name of NAMES) assert.equal(READ[name](), VALUES[name]);
});

for (const name of NAMES) {
  test(`one missing: ${name} has no fallback and the error names only it`, () => {
    delete process.env[name];
    const message = failure(READ[name], name);
    assert.match(message, new RegExp(`variables: ${name} \\(`));
    assertNoValue(message);
    for (const other of NAMES.filter((n) => n !== name)) assert.equal(READ[other](), VALUES[other]);
  });
}

test("one blank: whitespace counts as missing", () => {
  for (const blank of ["", " \t"]) {
    process.env.CONSUMER_PASS = blank;
    assert.match(failure(READ.CONSUMER_PASS, "CONSUMER_PASS"), /variables: CONSUMER_PASS \(/);
  }
});

test("several missing: the error names them all, and no value", () => {
  delete process.env.PPP_SSH;
  process.env.PPP_DB_USER = "";
  const message = failure(() => requireEnv(...NAMES), "PPP_SSH");
  assert.match(message, /variables: PPP_SSH, PPP_DB_USER \(/);
  assertNoValue(message);
});

test("requireEnv trims values and accepts no names", () => {
  process.env.PPP_DB_NAME = "  padded ";
  assert.deepEqual(requireEnv("PPP_DB_NAME"), ["padded"]);
  assert.deepEqual(requireEnv(), []);
});

test("public hosts and fixed ids need no variables", () => {
  for (const name of NAMES) delete process.env[name];
  assert.match(cfg.apiBase, /^https:\/\//);
  assert.match(cfg.buyer.id, /^[0-9a-f-]{36}$/);
});

test("registeredPattern matches the registered addresses only", () => {
  assert.equal(registeredPattern("invented.base"), "invented.base+%@gmail.com");
  assert.equal(registeredPattern("a_b"), "a\\_b+%@gmail.com"); // _ would match any character
  assert.equal(registeredPattern("%"), "\\%+%@gmail.com"); // % would match every user with a "+"
  assert.equal(registeredPattern("o'x\\"), "o''x\\\\+%@gmail.com");
});

// PATH points at an empty folder, so neither the Stripe CLI nor ssh can start.
async function teardownLog(t) {
  const empty = mkdtempSync(join(tmpdir(), "e2e-env-"));
  const lines = [];
  t.mock.method(console, "log", (line) => lines.push(line));
  process.env.PATH = empty;
  try {
    await globalTeardown();
  } finally {
    rmSync(empty, { recursive: true });
  }
  return lines.join("\n");
}

test("the teardown reports missing variables by name instead of failing the run", async (t) => {
  for (const name of NAMES) delete process.env[name];
  process.env.STRIPE_TEST_KEY = "invented-key";
  const log = await teardownLog(t);
  assert.match(log, /skipped for the buyer: missing environment variables: PPP_BUYER_EMAIL/);
  assert.match(log, /skipped for the subscriber: missing environment variables: PPP_SUB_EMAIL/);
  assert.match(log, /db cleanup skipped: missing environment variables: REGISTER_EMAIL_BASE/);
});

test("the teardown leaves Stripe alone without a key, and its log has no account e-mail", async (t) => {
  delete process.env.STRIPE_TEST_KEY;
  delete process.env.PPP_SSH;
  const log = await teardownLog(t);
  assert.match(log, /STRIPE_TEST_KEY unset/);
  assert.match(log, /db cleanup skipped: missing environment variables: PPP_SSH/);
  assertNoValue(log);
});
