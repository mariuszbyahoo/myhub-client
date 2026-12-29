import fs from "fs";
import path from "path";
import { THEME_PRESETS } from "./presets";

// Button text must be readable on the button, in every preset (WCAG AA, 4.5:1). The page-section button is a
// link and the subscribe button a MUI text button, so the theme's rules for those compete with their own colour:
// the test resolves the real cascade from the CSS files.
const AA = 4.5;
const read = (file) => fs.readFileSync(path.join(__dirname, file), "utf8");
const CSS = read("./myhub.css") + read("../components/Pages/render/sections.css");

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const specificity = (selector) => {
  const classes = (selector.match(/\.[\w-]+|\[[^\]]+\]|:[a-z-]+/g) || []).length;
  const types = (selector.replace(/[.#:][\w-]+|\[[^\]]+\]/g, " ").match(/[a-z][\w-]*/gi) || []).length;
  return (selector.match(/#[\w-]+/g) || []).length * 10000 + classes * 100 + types;
};

/** The winning declaration of `property` for `el`, the way the browser picks it. */
function cascaded(el, property, hover) {
  let best = { weight: -1, value: "" };
  for (const rule of document.styleSheets[0].cssRules) {
    const value = rule.selectorText && rule.style.getPropertyValue(property);
    if (!value) continue;
    const important = rule.style.getPropertyPriority(property) === "important" ? 1e6 : 0;
    for (const selector of rule.selectorText.split(",").map((s) => s.trim())) {
      if (selector.includes("::") || (selector.includes(":hover") && !hover)) continue;
      if (!el.matches(selector.replace(/:hover/g, ""))) continue;
      const weight = important + specificity(selector);
      if (weight >= best.weight) best = { weight, value };
    }
  }
  return best.value;
}

const resolve = (value, vars) => {
  const m = value.trim().match(/^var\((--[\w-]+)(?:,\s*(.+))?\)$/);
  return m ? resolve(vars[m[1]] ?? m[2], vars) : value.trim();
};

/** The --pt-* / --mh-* variables that only an instance with its own palette defines. */
function customVars() {
  const vars = {};
  for (const rule of document.styleSheets[0].cssRules) {
    if (rule.selectorText !== "body.brand-myhub.brand-custom") continue;
    for (let i = 0; i < rule.style.length; i++) vars[rule.style[i]] = rule.style.getPropertyValue(rule.style[i]);
  }
  return vars;
}

beforeAll(() => {
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);
  document.body.innerHTML =
    '<section class="pt-section"><a class="pt-btn" href="/x">Go</a></section>' +
    '<div class="mh-subp-actions"><button type="submit" class="MuiButton-root MuiButton-text">Subscribe</button></div>';
});

const looks = [
  ["MyHub, no branding", THEME_PRESETS.MyHub, false],
  ...Object.entries(THEME_PRESETS).map(([name, tokens]) => [`${name}, branded`, tokens, true]),
];

const BUTTONS = { "page-section button": "a.pt-btn", "subscribe button": ".mh-subp-actions button" };

describe.each(Object.entries(BUTTONS))("%s", (_button, selector) => {
  test.each(looks)("%s", (_name, tokens, custom) => {
    document.body.className = `brand-myhub${custom ? " brand-custom" : ""}`;
    const vars = { ...tokens, ...(custom ? customVars() : {}) };
    const button = document.querySelector(selector);
    for (const hover of [false, true]) {
      const text = resolve(cascaded(button, "color", hover), vars);
      const fill = resolve(cascaded(button, "background", hover), vars);
      expect({ hover, text, fill, ok: contrast(text, fill) >= AA }).toEqual({ hover, text, fill, ok: true });
    }
  });
});

test.each(Object.entries(THEME_PRESETS))("gold button tokens: %s", (_name, t) => {
  for (const [text, fill] of [["--c-on-gold-label", "--c-gold"], ["--c-on-gold-label", "--c-gold-hover"], ["--c-on-gold", "--c-gold"]])
    expect({ text, fill, ok: contrast(t[text], t[fill]) >= AA }).toEqual({ text, fill, ok: true });
});
