import fs from "fs";
import path from "path";

// KAN-130 (B12b) — public/entry-notice.js. The script lives outside src/ (it is served as-is, no build step),
// so these tests read the SHIPPED file and run it in jsdom against a fixture of the KAN-136 contract fragment.
// React plays no part: the last block asserts nothing under src/ renders, fetches or names the notice.

const PUBLIC_DIR = path.join(__dirname, "..", "public");
const SCRIPT_FILE = "entry-notice.js";
const SCRIPT_SOURCE = fs.readFileSync(path.join(PUBLIC_DIR, SCRIPT_FILE), "utf8");

const fixture = ({ version = "3", declineUrl = "", withDecline = true } = {}) => `
  <div id="entry-notice" role="dialog" aria-modal="true" aria-labelledby="entry-notice-title"
       data-version="${version}" data-decline-url="${declineUrl}">
    <style>#entry-notice { background: var(--c-surface-0, Canvas); color: var(--c-text-1, CanvasText); }</style>
    <div class="entry-notice__panel">
      <h1 id="entry-notice-title">Welcome</h1>
      <p>Notice body text.</p>
      <button type="button" data-entry-notice="ack">Enter</button>
      ${withDecline ? '<button type="button" data-entry-notice="decline">Leave</button>' : ""}
    </div>
  </div>
  <script src="/entry-notice.js" defer></script>
  <div id="root"><a href="/films" id="behind-link">Films</a><button id="behind-button">Behind</button></div>
`;

const runScript = () => new Function(SCRIPT_SOURCE)();
const press = (key, init = {}) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement || document.body).dispatchEvent(event);
  return event;
};
const ackButton = () => document.querySelector('[data-entry-notice="ack"]');
const declineButton = () => document.querySelector('[data-entry-notice="decline"]');

let cookieWrites;
let listeners;
const realAddEventListener = window.addEventListener;

beforeEach(() => {
  cookieWrites = [];
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get: () => "",
    set: (value) => cookieWrites.push(value),
  });
  // Track window listeners the script adds so each test starts from a clean window.
  listeners = [];
  window.addEventListener = function (type, fn, options) {
    listeners.push([type, fn, options]);
    return realAddEventListener.call(this, type, fn, options);
  };
  document.documentElement.style.overflow = "";
});

afterEach(() => {
  listeners.forEach(([type, fn, options]) => window.removeEventListener(type, fn, options));
  window.addEventListener = realAddEventListener;
  delete document.cookie;
  document.body.innerHTML = "";
});

describe("with the notice present", () => {
  beforeEach(() => {
    document.body.innerHTML = fixture();
    runScript();
  });

  test("makes everything outside the overlay inert, locks scrolling and focuses the dialog", () => {
    expect(document.getElementById("root")).toHaveAttribute("inert");
    expect(document.getElementById("entry-notice")).not.toHaveAttribute("inert");
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.activeElement).toBe(document.getElementById("entry-notice"));
  });

  test("ack writes exactly the contract cookie, removes the overlay and the inert, restores scrolling", () => {
    ackButton().click();

    expect(cookieWrites).toEqual(["entry_notice_ack=3; Path=/; Max-Age=31536000; SameSite=Lax; Secure"]);
    expect(document.getElementById("entry-notice")).toBeNull();
    expect(document.getElementById("root")).not.toHaveAttribute("inert");
    expect(document.querySelector("[inert]")).toBeNull();
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.activeElement).toBe(document.body);
  });

  test("Escape does not dismiss", () => {
    const event = press("Escape");

    expect(event.defaultPrevented).toBe(true);
    expect(document.getElementById("entry-notice")).not.toBeNull();
    expect(document.getElementById("root")).toHaveAttribute("inert");
    expect(cookieWrites).toEqual([]);
  });

  test("Tab and Shift+Tab cycle within the dialog", () => {
    press("Tab");
    expect(document.activeElement).toBe(ackButton());
    press("Tab");
    expect(document.activeElement).toBe(declineButton());
    press("Tab");
    expect(document.activeElement).toBe(ackButton());
    press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(declineButton());
    press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(ackButton());
  });

  test("Tab from an element outside the dialog lands back inside it", () => {
    document.getElementById("behind-button").focus();
    press("Tab");
    expect(document.getElementById("entry-notice").contains(document.activeElement)).toBe(true);
  });

  test("content appended to <body> later is made inert too", async () => {
    const portal = document.createElement("div");
    document.body.appendChild(portal);
    await Promise.resolve();
    expect(portal).toHaveAttribute("inert");
  });
});

describe("decline", () => {
  const realLocation = window.location;
  let replace;

  beforeEach(() => {
    replace = jest.fn();
    delete window.location;
    window.location = { ...realLocation, replace };
  });

  afterEach(() => {
    window.location = realLocation;
  });

  test.each(["https://example.com/goodbye", "/goodbye"])("with a URL calls location.replace(%s)", (url) => {
    document.body.innerHTML = fixture({ declineUrl: url });
    runScript();

    declineButton().click();

    expect(replace).toHaveBeenCalledWith(url);
    expect(cookieWrites).toEqual([]);
  });

  test("with an empty URL removes the site content and leaves only the notice text", () => {
    document.body.innerHTML = fixture({ declineUrl: "" });
    runScript();

    declineButton().click();

    expect(replace).not.toHaveBeenCalled();
    expect(cookieWrites).toEqual([]);
    expect(document.getElementById("root")).toBeNull();
    expect(document.getElementById("behind-link")).toBeNull();
    const overlay = document.getElementById("entry-notice");
    expect(overlay).toHaveTextContent("Welcome");
    expect(overlay).toHaveTextContent("Notice body text.");
    expect(overlay.querySelector("button")).toBeNull();
    expect(Array.from(document.body.children)).toEqual([overlay]);
  });

  test("content appended after an empty-URL decline is removed", async () => {
    document.body.innerHTML = fixture({ declineUrl: "" });
    runScript();
    declineButton().click();

    const late = document.createElement("div");
    document.body.appendChild(late);
    await Promise.resolve();

    expect(late.isConnected).toBe(false);
  });

  test.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "//evil.example",
    "/\\evil.example",
    "http://example.com",
    "data:text/html,hi",
    " https://example.com",
  ])("refuses %s and falls back to the bare view", (url) => {
    document.body.innerHTML = fixture({ declineUrl: url.replace(/"/g, "&quot;") });
    runScript();

    declineButton().click();

    expect(replace).not.toHaveBeenCalled();
    expect(document.getElementById("root")).toBeNull();
    expect(document.getElementById("entry-notice")).toHaveTextContent("Notice body text.");
  });
});

test("a fragment without a decline button still works", () => {
  document.body.innerHTML = fixture({ withDecline: false });
  runScript();

  press("Tab");
  expect(document.activeElement).toBe(ackButton());
  press("Tab");
  expect(document.activeElement).toBe(ackButton());
});

test("with no #entry-notice the script touches nothing", () => {
  const behind = '<div id="root"><button id="behind-button">Behind</button></div>';
  document.body.innerHTML = behind;
  const addSpy = jest.spyOn(document, "addEventListener");

  runScript();
  press("Escape");

  expect(document.body.innerHTML).toBe(behind);
  expect(document.querySelector("[inert]")).toBeNull();
  expect(document.documentElement.style.overflow).toBe("");
  expect(listeners).toEqual([]);
  expect(addSpy).not.toHaveBeenCalled();
  expect(cookieWrites).toEqual([]);
  addSpy.mockRestore();
});

// "Max-Age" is the standard cookie attribute the contract mandates, not a name we chose — it is the one
// occurrence excluded from the scan.
test('no identifier, file name, class or cookie contains "age"', () => {
  expect(SCRIPT_FILE).not.toMatch(/age/i);
  expect(SCRIPT_SOURCE.replace(/Max-Age=/g, "")).not.toMatch(/age/i);
  document.body.innerHTML = fixture();
  runScript();
  const classes = Array.from(document.querySelectorAll("[class]")).map((el) => el.className);
  expect(classes.join(" ")).not.toMatch(/age/i);
  ackButton().click();
  const cookieName = cookieWrites[0].split("=")[0];
  expect(cookieName).toBe("entry_notice_ack");
  expect(cookieName).not.toMatch(/age/i);
});

describe("public/index.html", () => {
  const html = fs.readFileSync(path.join(PUBLIC_DIR, "index.html"), "utf8");
  const doc = new DOMParser().parseFromString(html, "text/html");

  test("carries the SSI include as the first child of <body>, before #root", () => {
    const first = Array.from(doc.body.childNodes).find((n) => !(n.nodeType === 3 && !n.textContent.trim()));
    expect(first.nodeType).toBe(Node.COMMENT_NODE);
    expect(first.data.trim()).toBe('# include virtual="/__entry-notice"');
  });

  test("does not load the script itself — the fragment brings its own script tag", () => {
    expect(html).not.toMatch(/entry-notice\.js/);
  });
});

test("no React code under src/ renders, fetches or names the notice", () => {
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(jsx?|tsx?)$/.test(entry.name) && full !== __filename) {
        if (/entry[-_ ]?notice/i.test(fs.readFileSync(full, "utf8"))) offenders.push(full);
      }
    }
  };
  walk(__dirname);
  expect(offenders).toEqual([]);
});
