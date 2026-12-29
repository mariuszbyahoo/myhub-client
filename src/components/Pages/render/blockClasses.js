// The wrapper classes of a section's appearance options. The API's PageHtml.BlockClasses has the same table.
export function blockClasses(section) {
  const c = ["pt-block"];
  if (section?.anchorId) c.push("pt-anchor");
  const st = section?.appearance || {};
  if (["card", "band", "accentCard"].includes(st.background)) c.push(`pt-bg-${st.background === "accentCard" ? "accent" : st.background}`);
  if (st.padding === "compact" || st.padding === "spacious") c.push(`pt-pad-${st.padding}`);
  if (st.align === "left" || st.align === "center") c.push(`pt-align-${st.align}`);
  if (st.width === "narrow" || st.width === "wide") c.push(`pt-w-${st.width}`);
  return c.join(" ");
}

/** CSS grid template of a ratio preset ("3:2" -> "minmax(0,3fr) minmax(0,2fr)"). Anything else is one column. */
export const COLUMN_RATIOS = { "1:1": 2, "3:2": 2, "2:3": 2, "1:1:1": 3 };
export const columnsTemplate = (ratio) =>
  Object.prototype.hasOwnProperty.call(COLUMN_RATIOS, ratio) ? ratio.split(":").map((n) => `minmax(0,${Number(n)}fr)`).join(" ") : "minmax(0,1fr)";
