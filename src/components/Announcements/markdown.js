import React from "react";

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// A DELIBERATELY SMALL MARKDOWN RENDERER FOR ANNOUNCEMENT BODIES.
//
// WHY NOT A LIBRARY: this app has no markdown renderer as a dependency (checked package.json — there is
// `dompurify`, and `quill`/`react-quill` for the rich-text editors, but nothing that parses markdown).
// KAN-56 says to use a sanitising renderer that is already a dependency and, if none exists, to SAY SO
// rather than add one silently. So this is the "say so" branch, written to the smallest useful subset.
//
// WHY IT IS SAFE BY CONSTRUCTION: it emits REACT NODES, never an HTML string. There is no
// dangerouslySetInnerHTML anywhere in this file, and there must never be one. React escapes text
// children, so `<script>alert(1)</script>` in a body renders as those literal characters — raw HTML is
// not "stripped", it is simply never interpreted as markup in the first place. That is a stronger
// guarantee than sanitising a generated HTML string, and it is why DOMPurify is not used here: there is
// no HTML for it to clean.
//
// Admin-authored is NOT trusted input. A seeded body arrives from a file in the image, but an
// admin-authored one arrives from a form, and an instance owner is not necessarily the only person who
// will ever reach that form. The one place a string could still become executable is a link target, so
// hrefs go through an explicit scheme allow-list (safeHref).
//
// SUPPORTED: #/##/### headings, - and * bullets, 1. ordered lists, ``` fenced code, blank-line
// paragraphs, and inline `code`, **bold**, *italic* / _italic_, [text](url).
// UNSUPPORTED, on purpose: raw HTML, images, tables, block quotes, reference links. Release notes and
// maintenance warnings do not need them, and every construct omitted is one that cannot go wrong.
//
// WRAP-PROOF (KAN-93): a body hard-wrapped at any column must render as flowing prose. Inside a
// paragraph or a list item, a lone newline is a SPACE — only a blank line starts a new paragraph, and
// only a deliberate marker (two trailing spaces, or a trailing backslash) makes a <br>. See
// joinSoftWrapped, and the lazy continuation in parseBlocks that keeps a wrapped bullet one bullet.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Link schemes an announcement body may target. Everything else is rendered as inert text. */
const SAFE_SCHEMES = ["http:", "https:", "mailto:"];

/**
 * The href allow-list. `javascript:`, `data:` and `vbscript:` targets are the one way a string in a
 * markdown body could still execute, so an unrecognised scheme returns null and the caller renders the
 * link as plain text instead of as an anchor.
 *
 * Relative targets ("/library", "#section") are allowed: they cannot carry a scheme, and an announcement
 * pointing at a page of this app is a legitimate thing to write.
 */
export function safeHref(href) {
  if (typeof href !== "string") return null;
  const raw = href.trim();
  if (raw === "") return null;
  // A control character or space embedded in the scheme (a tab or newline spliced into
  // "javascript:") is the classic allow-list bypass: browsers strip those bytes before resolving the
  // URL, so the check has to REFUSE the value rather than try to normalise it. Written as char codes
  // rather than as a regex over an escaped range, so this source file carries no control bytes of its
  // own. Runs on the already-trimmed value, so it only fires on INNER whitespace.
  if (Array.from(raw).some((ch) => ch.charCodeAt(0) <= 0x20 || ch.charCodeAt(0) === 0x7f)) return null;
  if (raw.startsWith("/") || raw.startsWith("#") || raw.startsWith("?")) return raw;
  // A bare "example.com/x" has no scheme and no leading slash — treat it as relative-ish and refuse,
  // rather than guessing https and inventing a destination the author did not write.
  try {
    const url = new URL(raw, "https://announcement.invalid");
    if (!SAFE_SCHEMES.includes(url.protocol)) return null;
    // Reject a value that only became absolute because of the base (i.e. it had no scheme of its own).
    return /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

// Inline patterns, tried by EARLIEST match position. `code` is listed first so that a backtick span
// wins ties and its contents are never re-parsed for emphasis — `**not bold**` inside code must stay
// literal. `strong` precedes `em` so "**x**" is bold rather than italic-wrapping-a-star.
const INLINE_RULES = [
  { type: "code", re: /`([^`]+)`/ },
  { type: "link", re: /\[([^\]]*)\]\(([^)\s]+)\)/ },
  { type: "strong", re: /\*\*([^*]+)\*\*/ },
  { type: "em", re: /\*([^*]+)\*/ },
  { type: "em", re: /_([^_]+)_/ },
];

/**
 * One line of inline markdown -> React nodes. Pure and recursive: it finds the earliest construct,
 * emits the text before it, emits the construct, then continues on the remainder.
 */
export function renderInline(text, keyPrefix = "i") {
  const out = [];
  let rest = typeof text === "string" ? text : "";
  let n = 0;

  while (rest.length > 0) {
    let best = null;
    for (const rule of INLINE_RULES) {
      const m = rule.re.exec(rest);
      if (m && (best === null || m.index < best.match.index)) best = { rule, match: m };
    }
    if (!best) break;

    const { rule, match } = best;
    if (match.index > 0) out.push(rest.slice(0, match.index));
    const key = `${keyPrefix}-${n++}`;

    if (rule.type === "code") {
      out.push(<code key={key}>{match[1]}</code>);
    } else if (rule.type === "link") {
      const href = safeHref(match[2]);
      const label = match[1] === "" ? match[2] : match[1];
      out.push(
        href ? (
          // rel is not optional: an announcement can legitimately link out, and target=_blank without
          // noopener hands the opened page a handle back to this one.
          <a key={key} href={href} target="_blank" rel="noopener noreferrer">
            {renderInline(label, key)}
          </a>
        ) : (
          // Refused scheme: show the author's text so the information is not lost, but as inert text.
          <span key={key}>{label}</span>
        )
      );
    } else if (rule.type === "strong") {
      out.push(<strong key={key}>{renderInline(match[1], key)}</strong>);
    } else {
      out.push(<em key={key}>{renderInline(match[1], key)}</em>);
    }

    rest = rest.slice(match.index + match[0].length);
  }

  if (rest.length > 0) out.push(rest);
  return out;
}

const UL_MARKER = /^\s*[-*]\s+/;
const OL_MARKER = /^\s*\d+\.\s+/;
const HEADING = /^(#{1,3})\s+(.*)$/;
const FENCE = /^\s*```/;

/**
 * A deliberate line break, written either of the two standard markdown ways: two-or-more trailing
 * spaces, or a trailing backslash. These are the ONLY newlines that survive joinSoftWrapped.
 */
const HARD_BREAK = /(?: {2,}|\\)$/;

/**
 * Does this line open a block of its own? A lazy list continuation may absorb ordinary wrapped prose,
 * but it must never swallow the next bullet, a heading, a code fence, or a blank line.
 */
function startsBlock(line) {
  return (
    line.trim() === "" ||
    UL_MARKER.test(line) ||
    OL_MARKER.test(line) ||
    HEADING.test(line) ||
    FENCE.test(line)
  );
}

/**
 * Join soft-wrapped source lines into the text that actually renders.
 *
 * A body hard-wrapped at ~80 columns must read as flowing prose, so a lone newline inside a paragraph
 * or a list item is a SPACE, not a line break. That is CommonMark's rule; treating every "\n" as a
 * <br> is GFM's optional `breaks` behaviour, and it is what this renderer used to do (KAN-93).
 *
 * The result encodes the surviving deliberate breaks as "\n", which is the invariant the renderer
 * relies on: after this function, every newline left in the string is one the author asked for.
 */
export function joinSoftWrapped(lines) {
  const displayLines = [];
  let current = null; // null = no display line open yet

  for (const raw of lines) {
    const source = String(raw ?? "");
    const hardBreak = HARD_BREAK.test(source);
    // Strip the break marker, then the trailing whitespace it may have hidden behind.
    const text = source.replace(HARD_BREAK, "").replace(/\s+$/, "");

    if (current === null) {
      current = text;
    } else {
      // A continuation line's own indentation is source layout, not content: "  and the rest" under a
      // bullet has to join as " and the rest", not as "  and the rest".
      const continuation = text.replace(/^\s+/, "");
      current = current === "" ? continuation : `${current} ${continuation}`;
    }

    if (hardBreak) {
      displayLines.push(current);
      current = null;
    }
  }
  if (current !== null) displayLines.push(current);
  return displayLines.join("\n");
}

/**
 * Split a body into block descriptors. Kept separate from rendering so the block grammar is testable
 * without React. Returns [{ type, ... }] with type in heading | ul | ol | code | p.
 *
 * `p.text` and each entry of `ul`/`ol` `items` are already soft-wrap-joined, so they contain a "\n"
 * only where the author asked for a break.
 */
export function parseBlocks(markdown) {
  const lines = String(markdown ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  const flushParagraph = (buffer) => {
    if (buffer.length > 0) blocks.push({ type: "p", text: joinSoftWrapped(buffer) });
    buffer.length = 0;
  };
  const paragraph = [];

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === "") {
      flushParagraph(paragraph);
      i += 1;
      continue;
    }

    // Fenced code — taken verbatim, never inline-parsed and never soft-wrap-joined.
    if (FENCE.test(line)) {
      flushParagraph(paragraph);
      const body = [];
      i += 1;
      while (i < lines.length && !FENCE.test(lines[i])) {
        body.push(lines[i]);
        i += 1;
      }
      i += 1; // consume the closing fence (or run off the end, which closes it implicitly)
      blocks.push({ type: "code", text: body.join("\n") });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph(paragraph);
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2].trim() });
      i += 1;
      continue;
    }

    // Lists. A wrapped bullet is ONE bullet: a following line that does not open a block of its own is
    // a lazy continuation of the current item, indented or not. Before KAN-93 the run stopped at the
    // first non-bullet line, so an unindented continuation both escaped its <li> and split the list in
    // two — which is exactly what the prod screenshot showed.
    const marker = UL_MARKER.test(line) ? UL_MARKER : OL_MARKER.test(line) ? OL_MARKER : null;
    if (marker) {
      flushParagraph(paragraph);
      const items = [];
      let item = null;
      while (i < lines.length) {
        if (marker.test(lines[i])) {
          if (item) items.push(joinSoftWrapped(item));
          item = [lines[i].replace(marker, "")];
          i += 1;
          continue;
        }
        if (item && !startsBlock(lines[i])) {
          item.push(lines[i]);
          i += 1;
          continue;
        }
        break;
      }
      if (item) items.push(joinSoftWrapped(item));
      blocks.push({ type: marker === UL_MARKER ? "ul" : "ol", items });
      continue;
    }

    paragraph.push(line);
    i += 1;
  }
  flushParagraph(paragraph);
  return blocks;
}

/**
 * One soft-wrap-joined string -> React nodes, rendering the newlines that survived joinSoftWrapped as
 * the deliberate breaks they now are. Shared by paragraphs and list items so the two cannot drift.
 */
function renderText(text, key) {
  return String(text)
    .split("\n")
    .map((line, n) => (
      <React.Fragment key={`${key}-${n}`}>
        {n > 0 && <br />}
        {renderInline(line, `${key}-${n}`)}
      </React.Fragment>
    ));
}

/**
 * Markdown body -> React nodes. THE only entry point components should use.
 *
 * Never returns an HTML string and never touches dangerouslySetInnerHTML — see the header note.
 */
export function renderMarkdown(markdown) {
  return parseBlocks(markdown).map((block, index) => {
    const key = `b${index}`;
    switch (block.type) {
      case "heading": {
        // Announcement bodies live inside a dialog that already owns the h2 title, so the body's own
        // "#" starts at h3 rather than competing with it.
        const Tag = `h${Math.min(block.level + 2, 6)}`;
        return <Tag key={key}>{renderInline(block.text, key)}</Tag>;
      }
      case "ul":
        return (
          <ul key={key}>
            {block.items.map((item, n) => (
              <li key={`${key}-${n}`}>{renderText(item, `${key}-${n}`)}</li>
            ))}
          </ul>
        );
      case "ol":
        return (
          <ol key={key}>
            {block.items.map((item, n) => (
              <li key={`${key}-${n}`}>{renderText(item, `${key}-${n}`)}</li>
            ))}
          </ol>
        );
      case "code":
        return (
          <pre key={key}>
            <code>{block.text}</code>
          </pre>
        );
      default:
        return <p key={key}>{renderText(block.text, key)}</p>;
    }
  });
}

export default renderMarkdown;
