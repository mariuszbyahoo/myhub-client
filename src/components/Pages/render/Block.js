import { sectionRegistry } from "./sectionRegistry";
import { blockClasses } from "./blockClasses";

// One section in its wrapper: the anchor id and the style options are classes on it, whatever the section draws.
// The API's _SectionHost.cshtml does the same. Columns render their blocks through this too (a cycle with the registry
// that only matters at render time).
export default function Block({ section, slug }) {
  const Component = section && section.type && sectionRegistry[section.type];
  if (!Component) {
    console.warn(`SectionRenderer: no component for section type "${section && section.type}"`);
    return null;
  }
  return (
    <div className={blockClasses(section)} id={section.anchorId || undefined}>
      <Component section={section} slug={slug} />
    </div>
  );
}
