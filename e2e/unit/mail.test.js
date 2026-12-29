// Run with `npm run test:unit`. Outside auth-smoke/ so that Playwright does not pick it up.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { afterEach, test } from "node:test";
import {
  extractConfirmLink,
  extractResetLink,
  mailSettings,
  newestMail,
  waitForConfirmLink,
  waitForResetLink,
} from "../auth-smoke/helpers/mail.js";

const CLIENT = "https://client.example";
const TO = "reset@mail.example";
const SINCE = new Date("2026-01-02T10:00:00.700Z");
const link = (token) => `${CLIENT}/account/reset-password?userId=1&token=${token}`;
const html = (token) => `<a href="${CLIENT}/">Home</a><a href="${link(token).replaceAll("&", "&amp;")}">Reset</a>`;

const IMAP_ENV = {
  E2E_MAIL_MODE: "imap",
  E2E_IMAP_HOST: "imap.example",
  E2E_IMAP_PORT: "993",
  E2E_IMAP_USER: "user",
  E2E_IMAP_PASSWORD: "not-a-real-password",
};
const settings = { mode: "imap", imap: { host: "imap.example", port: 993, user: "user", pass: "not-a-real-password" } };

afterEach(() => {
  for (const name of [...Object.keys(IMAP_ENV), "SMTP_SINK_URL"]) delete process.env[name];
});

const mail = (uid, receivedDate, { to = TO, body = html(`t${uid}`), bodyStructure } = {}) => ({
  uid,
  body,
  envelope: { to: [{ address: to }] },
  internalDate: new Date(receivedDate),
  bodyStructure: bodyStructure ?? {
    type: "multipart/alternative",
    childNodes: [
      { part: "1", type: "text/plain" },
      { part: "2", type: "text/html" },
    ],
  },
});

/** An in-memory stand-in for ImapFlow. `inboxes` is what each successive search sees; the last one repeats. */
function fakeImap(inboxes, overrides = {}) {
  const calls = { searches: [], downloads: [], deleted: [], loggedOut: 0 };
  let inbox = [];
  const client = {
    on() {},
    async connect() {},
    async mailboxOpen(path) {
      assert.equal(path, "INBOX");
    },
    async noop() {},
    async search(query, options) {
      assert.deepEqual(options, { uid: true });
      inbox = inboxes[Math.min(calls.searches.length, inboxes.length - 1)];
      calls.searches.push(query);
      return inbox.map((m) => m.uid);
    },
    async fetchAll(uids, _query, options) {
      assert.deepEqual(options, { uid: true });
      return inbox.filter((m) => uids.includes(m.uid));
    },
    async download(uid, part, options) {
      assert.deepEqual(options, { uid: true });
      calls.downloads.push([uid, part]);
      return { content: Readable.from([Buffer.from(inbox.find((m) => String(m.uid) === uid).body)]) };
    },
    async messageDelete(uid, options) {
      assert.deepEqual(options, { uid: true });
      calls.deleted.push(uid);
      return true;
    },
    async logout() {
      calls.loggedOut += 1;
    },
    ...overrides,
  };
  return { calls, createClient: () => client };
}

const waitImap = (createClient, timeoutMs = 1000) =>
  waitForResetLink({ settings, to: TO, since: SINCE, clientUrl: CLIENT, timeoutMs, intervalMs: 1, createClient });

test("extractResetLink returns the decoded reset link of this client", () => {
  assert.equal(extractResetLink(html("abc%2B1"), CLIENT), link("abc%2B1"));
  assert.equal(extractResetLink(`<a HREF='${link("x")}'>x</a>`, CLIENT), link("x"));
});

test("extractResetLink rejects a link to another host and does not print it", () => {
  const foreign = html("secret").replaceAll(CLIENT, "https://other.example");
  assert.throws(
    () => extractResetLink(foreign, CLIENT),
    (error) => /has no link to/.test(error.message) && !error.message.includes("secret")
  );
});

test("newestMail takes the newest mail to the recipient at or after the timestamp", () => {
  const at = (id, receivedDate, to = TO) => ({ id, receivedDate, to: [to] });
  const mails = [
    at("stale", "2026-01-02T10:00:00.699Z"),
    at("first", "2026-01-02T10:00:00.700Z"),
    at("newest", "2026-01-02T10:00:09Z", TO.toUpperCase()),
    at("middle", "2026-01-02T10:00:05Z"),
    at("other", "2026-01-02T10:00:20Z", "other@mail.example"),
  ];
  assert.equal(newestMail(mails, TO, SINCE).id, "newest");
  assert.equal(newestMail(mails.slice(0, 2), TO, SINCE).id, "first");
  assert.equal(newestMail(mails.slice(0, 1), TO, SINCE), undefined);
});

test("imap: polls past stale and foreign mail, returns the newest link and deletes only that mail", async () => {
  const old = [mail(1, "2026-01-02T09:59:59Z"), mail(2, "2026-01-02T10:00:30Z", { to: "other@mail.example" })];
  const { calls, createClient } = fakeImap([
    [],
    old,
    [...old, mail(4, "2026-01-02T10:00:08Z"), mail(3, "2026-01-02T10:00:04Z")],
  ]);
  assert.equal(await waitImap(createClient), link("t4"));
  assert.equal(calls.searches.length, 3);
  assert.equal(calls.searches[0].to, TO);
  assert.ok(calls.searches[0].since < SINCE);
  assert.deepEqual(calls.downloads, [["4", "2"]]);
  assert.deepEqual(calls.deleted, ["4"]);
  assert.equal(calls.loggedOut, 1);
});

test("imap: accepts a mail stamped in the same second as the request, and a mail with a single part", async () => {
  const single = mail(7, "2026-01-02T10:00:00Z", { bodyStructure: { type: "text/html" } });
  const { calls, createClient } = fakeImap([[single]]);
  assert.equal(await waitImap(createClient), link("t7"));
  assert.deepEqual(calls.downloads, [["7", "1"]]);
});

test("imap: times out without touching old mail, and logs out", async () => {
  const { calls, createClient } = fakeImap([[mail(1, "2026-01-02T09:00:00Z")]]);
  await assert.rejects(waitImap(createClient, 20), /no mail reached the IMAP inbox/);
  assert.deepEqual(calls.deleted, []);
  assert.equal(calls.loggedOut, 1);
});

test("imap: a failed clean-up does not lose the link", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const { createClient } = fakeImap([[mail(1, "2026-01-02T10:00:05Z")]], { messageDelete: async () => false });
  assert.equal(await waitImap(createClient), link("t1"));
  assert.equal(warn.mock.callCount(), 1);
});

test("imap: a sign-in error names the variables and hides the original error", async () => {
  const { createClient } = fakeImap([[]], {
    async connect() {
      throw Object.assign(new Error("LOGIN user not-a-real-password"), { authenticationFailed: true });
    },
  });
  await assert.rejects(waitImap(createClient), (error) => {
    assert.match(error.message, /E2E_IMAP_USER and E2E_IMAP_PASSWORD/);
    assert.ok(!error.message.includes("not-a-real-password"));
    return true;
  });
});

test("mailSettings: sink is the default, imap needs its own variables only", () => {
  assert.throws(() => mailSettings(), /SMTP_SINK_URL/);
  process.env.SMTP_SINK_URL = "http://127.0.0.1:5080";
  assert.deepEqual(mailSettings(), { mode: "sink", sinkUrl: "http://127.0.0.1:5080" });
  delete process.env.SMTP_SINK_URL;

  process.env.E2E_MAIL_MODE = "imap";
  assert.throws(() => mailSettings(), /E2E_IMAP_HOST, E2E_IMAP_PORT, E2E_IMAP_USER, E2E_IMAP_PASSWORD/);
  Object.assign(process.env, IMAP_ENV);
  assert.deepEqual(mailSettings(), settings);
  process.env.E2E_IMAP_PORT = "imaps";
  assert.throws(() => mailSettings(), /E2E_IMAP_PORT/);

  process.env.E2E_MAIL_MODE = "pop3";
  assert.throws(() => mailSettings(), /sink or imap/);
});

test("sink: still reads the newest mail through the smtp4dev API", async (t) => {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    if (request.url === "/api/Messages/b/html") return response.end(html("sink"));
    const at = (id, receivedDate) => ({ id, to: [TO], receivedDate });
    const results = [at("a", "2026-01-02T10:00:01Z"), at("b", "2026-01-02T10:00:02Z"), at("c", "2026-01-02T09:00:00Z")];
    return response.end(JSON.stringify({ results }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const sinkUrl = `http://127.0.0.1:${server.address().port}`;
  const found = await waitForResetLink({ settings: { mode: "sink", sinkUrl }, to: TO, since: SINCE, clientUrl: CLIENT });
  assert.equal(found, link("sink"));
  assert.deepEqual(requests, [
    `/api/Messages?searchTerms=${encodeURIComponent(TO)}&pageSize=50`,
    "/api/Messages/b/html",
  ]);
});

const NEW_USER = "new-user@example.com";
const confirmLink = (code) => `${CLIENT}/account/confirm-email?userId=1&code=${code}`;
const confirmHtml = (code) =>
  `<a href="${CLIENT}/">Home</a><a href="${confirmLink(code).replaceAll("&", "&amp;")}">Confirm</a>`;
const foreignHtml = (code) => confirmHtml(code).replaceAll(CLIENT, "https://other.example.com");
const rejectsForeignLink = (error) => /has no link to/.test(error.message) && !error.message.includes("secret");

/** What waitForConfirmLink makes of `mails` ([{ id, receivedDate, body, to? }]) in each mode. */
const confirmVia = {
  async sink(t, mails, timeoutMs = 1000) {
    const server = createServer((request, response) => {
      const opened = mails.find(({ id }) => request.url === `/api/Messages/${id}/html`);
      if (opened) return response.end(opened.body);
      assert.equal(request.url, `/api/Messages?searchTerms=${encodeURIComponent(NEW_USER)}&pageSize=50`);
      const results = mails.map(({ id, receivedDate, to = NEW_USER }) => ({ id, receivedDate, to: [to] }));
      return response.end(JSON.stringify({ results }));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());
    const sink = { mode: "sink", sinkUrl: `http://127.0.0.1:${server.address().port}` };
    return waitForConfirmLink({ settings: sink, to: NEW_USER, since: SINCE, clientUrl: CLIENT, timeoutMs, intervalMs: 1 });
  },
  async imap(_t, mails, timeoutMs = 1000) {
    const inbox = mails.map(({ id, receivedDate, body, to = NEW_USER }) => mail(id, receivedDate, { to, body }));
    const { createClient } = fakeImap([inbox]);
    const request = { to: NEW_USER, since: SINCE, clientUrl: CLIENT, timeoutMs, intervalMs: 1, createClient };
    return waitForConfirmLink({ settings, ...request });
  },
};

test("extractConfirmLink returns the decoded confirmation link of this client", () => {
  assert.equal(extractConfirmLink(confirmHtml("abc-_1"), CLIENT), confirmLink("abc-_1"));
});

test("extractConfirmLink accepts single quotes and an upper-case attribute", () => {
  assert.equal(extractConfirmLink(`<a HREF='${confirmLink("x")}'>x</a>`, CLIENT), confirmLink("x"));
});

test("extractConfirmLink skips an e-mail change link, whose path only starts the same", () => {
  const change = `<a href="${CLIENT}/account/confirm-email-change?userId=1&amp;code=change">Change</a>`;
  assert.equal(extractConfirmLink(change + confirmHtml("signup"), CLIENT), confirmLink("signup"));
  assert.throws(() => extractConfirmLink(change, CLIENT), /has no link to/);
});

test("extractConfirmLink rejects a foreign host, also one that starts like the client's, and does not print it", () => {
  assert.throws(() => extractConfirmLink(foreignHtml("secret"), CLIENT), rejectsForeignLink);
  const lookalike = confirmHtml("secret").replaceAll(CLIENT, `${CLIENT}.example.com`);
  assert.throws(() => extractConfirmLink(lookalike, CLIENT), rejectsForeignLink);
});

for (const [mode, confirm] of Object.entries(confirmVia)) {
  test(`${mode}: waitForConfirmLink finds the link in the newest mail to the recipient`, async (t) => {
    const found = await confirm(t, [
      { id: 1, receivedDate: "2026-01-02T10:00:02Z", body: confirmHtml("older") },
      { id: 2, receivedDate: "2026-01-02T10:00:05Z", body: confirmHtml("newest") },
      { id: 3, receivedDate: "2026-01-02T10:00:09Z", body: confirmHtml("other"), to: "other@example.com" },
    ]);
    assert.equal(found, confirmLink("newest"));
  });

  test(`${mode}: waitForConfirmLink decodes &amp; in the link`, async (t) => {
    const body = `<a href="${CLIENT}/account/confirm-email?userId=1&amp;code=abc">Confirm</a>`;
    const found = await confirm(t, [{ id: 1, receivedDate: "2026-01-02T10:00:05Z", body }]);
    assert.equal(found, `${CLIENT}/account/confirm-email?userId=1&code=abc`);
  });

  test(`${mode}: waitForConfirmLink fails within the timeout when only old or foreign mail is there`, async (t) => {
    const mails = [
      { id: 1, receivedDate: "2026-01-02T09:00:00Z", body: confirmHtml("stale") },
      { id: 2, receivedDate: "2026-01-02T10:00:05Z", body: confirmHtml("other"), to: "other@example.com" },
    ];
    const started = Date.now();
    await assert.rejects(confirm(t, mails, 50), /no mail reached the (SMTP sink|IMAP inbox) within 0\.05 s/);
    assert.ok(Date.now() - started < 1000);
  });

  test(`${mode}: waitForConfirmLink rejects a link to another host and does not print it`, async (t) => {
    const mails = [{ id: 1, receivedDate: "2026-01-02T10:00:05Z", body: foreignHtml("secret") }];
    await assert.rejects(confirm(t, mails), rejectsForeignLink);
  });
}
