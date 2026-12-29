import { layoutVariant } from "../Config/branding";

// The library's tile collection, in the instance's LIBRARY layout variant (branding layout, KAN-125).
// Each variant is a different composition, not a restyle of the same one:
//   Grid    — today's auto-fill tile grid: a flat container of tiles.
//   List    — an ordered list; every video is one <li> row (poster left, text right).
//   Masonry — a multi-column flow of "bricks" whose posters alternate height, so rows never line up.
// An unknown variant renders Grid. `renderTile(video)` builds the tile; this only decides the frame.
const LibraryItems = ({ variant, items, renderTile }) => {
  const layout = layoutVariant("library", variant);

  if (layout === "List") {
    return (
      <ol className="mh-list">
        {items.map((v) => (
          <li className="mh-list-row" key={v.id}>{renderTile(v)}</li>
        ))}
      </ol>
    );
  }

  if (layout === "Masonry") {
    return (
      <div className="mh-masonry">
        {items.map((v) => (
          <div className="mh-masonry-brick" key={v.id}>{renderTile(v)}</div>
        ))}
      </div>
    );
  }

  return <div className="mh-grid">{items.map((v) => renderTile(v))}</div>;
};

export default LibraryItems;
