import Block from "./Block";
import "./sections.css";

// Renders an ordered Section[] (the `sections` from GET /pages/{slug}/doc). Each section's `type` string
// discriminator selects a component from the registry. An unknown type renders NOTHING + console.warn —
// never crashes — mirroring the SSR _SectionHost, which skips block types it doesn't know
// (forward-compatible: an older client gracefully ignores a newer section type).
export default function SectionRenderer({ sections, slug }) {
  if (!Array.isArray(sections)) return null;
  return <>{sections.map((section, i) => <Block key={i} section={section} slug={slug} />)}</>;
}
