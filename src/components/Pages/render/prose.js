import { Fragment } from "react";
import { resolveLink } from "../../../linkRules";
import DocLink from "./DocLink";

// The safe markup of author texts: **bold**, ==highlight==, [label](url), "- " and "1. " lists, blank line = new
// paragraph. Elements are built around text nodes, so nothing an author types becomes a tag. The API's PageHtml.cs
// has the same three expressions.
const TOKEN = /\*\*([^\n]+?)\*\*|==([^\n]+?)==|\[([^\]\n]+)\]\(([^)\s]+)\)/g;
const BULLET = /^- +(.+)$/;
const NUMBERED = /^([0-9]{1,3})\. +(.+)$/;

export function Inline({ text }) {
  const source = text || "";
  const out = [];
  let at = 0;
  for (const m of source.matchAll(TOKEN)) {
    out.push(source.slice(at, m.index));
    at = m.index + m[0].length;
    const link = m[4] && resolveLink(m[4]);
    if (m[1]) out.push(<strong>{m[1]}</strong>);
    else if (m[2]) out.push(<mark>{m[2]}</mark>);
    else if (link) out.push(<DocLink link={link}>{m[3]}</DocLink>);
    else out.push(m[0]); // not a link we would follow: shown as typed
  }
  out.push(source.slice(at));
  return <>{out.map((part, i) => <Fragment key={i}>{part}</Fragment>)}</>;
}

export function Prose({ text }) {
  const blocks = (text || "").replace(/\r\n/g, "\n").split(/\n\n+/).map((b) => b.trim()).filter(Boolean);
  return (
    <>
      {blocks.map((block, i) => {
        const lines = block.split("\n").map((l) => l.trim());
        if (lines.every((l) => BULLET.test(l))) {
          return <ul key={i}>{lines.map((l, j) => <li key={j}><Inline text={l.match(BULLET)[1]} /></li>)}</ul>;
        }
        if (lines.every((l) => NUMBERED.test(l))) {
          return (
            <ol key={i} start={Number(lines[0].match(NUMBERED)[1])}>
              {lines.map((l, j) => <li key={j}><Inline text={l.match(NUMBERED)[2]} /></li>)}
            </ol>
          );
        }
        return <p key={i}><Inline text={block} /></p>;
      })}
    </>
  );
}
