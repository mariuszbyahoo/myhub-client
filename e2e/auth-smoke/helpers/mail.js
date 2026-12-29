// Reads the account mails (password reset, sign-up confirmation) of the target stack, either from its smtp4dev sink
// (KAN-228) or from a real test mailbox over IMAP (KAN-258). The mails hold live links, so nothing here puts a mail body
// or a link into an error message.
import { ImapFlow } from "imapflow";
import { requireEnv } from "./env.js";

const POLL_INTERVAL_MS = { sink: 1000, imap: 2000 };
const TIMEOUT_MS = { sink: 30_000, imap: 60_000 };
const DAY_MS = 24 * 60 * 60 * 1000;

/** Where to read mail from, as set by E2E_MAIL_MODE (default: sink) and the variables of that mode. */
export function mailSettings() {
  const mode = process.env.E2E_MAIL_MODE?.trim() || "sink";
  if (mode === "sink") {
    const [sinkUrl] = requireEnv("SMTP_SINK_URL");
    return { mode, sinkUrl };
  }
  if (mode === "imap") {
    const [host, rawPort, user, pass] = requireEnv(
      "E2E_IMAP_HOST",
      "E2E_IMAP_PORT",
      "E2E_IMAP_USER",
      "E2E_IMAP_PASSWORD"
    );
    const port = Number(rawPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("E2E_IMAP_PORT must be a port number");
    return { mode, imap: { host, port, user, pass } };
  }
  throw new Error("E2E_MAIL_MODE must be sink or imap");
}

/** The newest of `mails` ({ to: string[], receivedDate }) sent to `to` at or after `since`. */
export function newestMail(mails, to, since) {
  return mails
    .filter((m) => m.to.some((a) => a.toLowerCase() === to.toLowerCase()) && new Date(m.receivedDate) >= since)
    .sort((a, b) => new Date(b.receivedDate) - new Date(a.receivedDate))[0];
}

/** The link in the HTML of a mail to the screen of the client at `path`; the "?" keeps longer paths from matching. */
function extractLink(html, clientUrl, path) {
  const links = [...html.matchAll(/href=(["'])(.*?)\1/gi)].map(([, , href]) => href.replaceAll("&amp;", "&"));
  const link = links.find((href) => href.startsWith(`${clientUrl}${path}?`));
  if (!link) throw new Error(`the mail has no link to ${clientUrl}${path}; is the API in Auth:UiMode=Spa?`);
  return link;
}

/** The link to the client's reset screen in the HTML of a mail. */
export function extractResetLink(html, clientUrl) {
  return extractLink(html, clientUrl, "/account/reset-password");
}

/** The link to the client's sign-up confirmation screen in the HTML of a mail. */
export function extractConfirmLink(html, clientUrl) {
  return extractLink(html, clientUrl, "/account/confirm-email");
}

/** Calls `find` until it returns something; undefined once the time is up. */
async function poll(find, timeoutMs, intervalMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = await find();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return undefined;
}

async function getSink(sinkUrl, path) {
  const response = await fetch(new URL(path, sinkUrl));
  if (!response.ok) throw new Error(`SMTP sink answered ${response.status}; check SMTP_SINK_URL and the SSH tunnel`);
  return response;
}

/** The sink stamps mails with its own clock. */
async function linkFromSink({ sinkUrl }, { to, since, clientUrl, timeoutMs, intervalMs, extract }) {
  const query = `searchTerms=${encodeURIComponent(to)}&pageSize=50`;
  const find = async () => {
    const { results } = await (await getSink(sinkUrl, `/api/Messages?${query}`)).json();
    return newestMail(results, to, since);
  };
  const mail = await poll(find, timeoutMs, intervalMs);
  if (!mail) throw new Error(`no mail reached the SMTP sink within ${timeoutMs / 1000} s`);
  return extract(await (await getSink(sinkUrl, `/api/Messages/${mail.id}/html`)).text(), clientUrl);
}

function createImapClient({ host, port, user, pass }) {
  // TLS always: implicit on 993, otherwise STARTTLS is required, never optional.
  const tls = port === 993 ? { secure: true } : { secure: false, doSTARTTLS: true };
  // logger: false, because the log would hold the mail.
  return new ImapFlow({ host, port, ...tls, auth: { user, pass }, logger: false, connectionTimeout: 15_000 });
}

function findHtmlPart(node) {
  if (node?.type?.toLowerCase() === "text/html") return node.part ?? "1"; // a mail with a single part has no number
  for (const child of node?.childNodes ?? []) {
    const part = findHtmlPart(child);
    if (part) return part;
  }
  return undefined;
}

async function readHtml(client, { uid, bodyStructure }) {
  const part = findHtmlPart(bodyStructure);
  if (!part) throw new Error("the mail has no HTML part");
  // download() undoes the transfer encoding and the charset.
  const { content } = await client.download(String(uid), part, { uid: true });
  if (!content) throw new Error("the IMAP server did not return the mail's HTML part");
  const chunks = [];
  for await (const chunk of content) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function linkFromImap({ imap }, { to, since, clientUrl, timeoutMs, intervalMs, createClient, extract }) {
  const client = createClient(imap);
  client.on("error", () => {}); // a dropped connection also rejects the pending command, which is what gets reported
  try {
    await client.connect();
  } catch (error) {
    // Not the original error: it can carry the server's answer and the command sent.
    const hint = error.authenticationFailed ? "E2E_IMAP_USER and E2E_IMAP_PASSWORD" : "E2E_IMAP_HOST and E2E_IMAP_PORT";
    throw new Error(`cannot sign in to the IMAP server; check ${hint}`);
  }
  try {
    await client.mailboxOpen("INBOX");
    // IMAP stamps mails in whole seconds, so a mail that arrives at once can look older than `since`.
    const sinceSecond = new Date(Math.floor(since.getTime() / 1000) * 1000);
    const find = async () => {
      await client.noop(); // lets the server announce new mail
      // SINCE compares dates only, in the server's time zone: a day of margin here, the exact check in newestMail().
      const uids = await client.search({ to, since: new Date(sinceSecond.getTime() - DAY_MS) }, { uid: true });
      if (!uids) throw new Error("the IMAP search failed");
      if (!uids.length) return undefined;
      const messages = await client.fetchAll(
        uids,
        { uid: true, envelope: true, internalDate: true, bodyStructure: true },
        { uid: true }
      );
      const mails = messages.map(({ uid, envelope, internalDate, bodyStructure }) => ({
        uid,
        bodyStructure,
        to: (envelope?.to ?? []).map((a) => a.address ?? ""),
        receivedDate: internalDate,
      }));
      return newestMail(mails, to, sinceSecond);
    };
    const mail = await poll(find, timeoutMs, intervalMs);
    if (!mail) throw new Error(`no mail reached the IMAP inbox within ${timeoutMs / 1000} s; check its spam folder too`);
    const link = extract(await readHtml(client, mail), clientUrl);
    // Only a clean-up: the timestamp already keeps the next run from picking this mail up.
    const deleted = await client.messageDelete(String(mail.uid), { uid: true }).catch(() => false);
    if (!deleted) console.warn("the mail could not be deleted from the IMAP inbox");
    return link;
  } finally {
    await client.logout().catch(() => {});
  }
}

async function waitForLink(
  extract,
  {
    settings,
    to,
    since,
    clientUrl,
    timeoutMs = TIMEOUT_MS[settings.mode],
    intervalMs = POLL_INTERVAL_MS[settings.mode],
    createClient = createImapClient,
  }
) {
  const request = { to, since, clientUrl, timeoutMs, intervalMs, createClient, extract };
  return settings.mode === "imap" ? linkFromImap(settings, request) : linkFromSink(settings, request);
}

/**
 * The password-reset link mailed to `to` at or after `since`. It must lead to the SPA screen of the client under test.
 * Options: { settings, to, since, clientUrl, timeoutMs, intervalMs, createClient }. `settings` comes from
 * mailSettings(); `createClient` and `intervalMs` are there for the unit test.
 */
export async function waitForResetLink(options) {
  return waitForLink(extractResetLink, options);
}

/** The sign-up confirmation link mailed to `to` at or after `since`. Same options and rules as waitForResetLink(). */
export async function waitForConfirmLink(options) {
  return waitForLink(extractConfirmLink, options);
}
