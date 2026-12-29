// Generic ordered-list reorder primitive — knows nothing about what it orders (featured videos now;
// page sections in the future builder). Returns a NEW array with the item at `index` shifted by `delta`.
// A move past either end is a no-op that returns the SAME array reference, so callers can cheaply detect
// "nothing to do" (e.g. `if (next === list) return;`). Pair it with any persistence call that accepts an
// ordered set of ids — that contract is what generalises (arrows now, drag-and-drop later).
export function moveInArray(list, index, delta) {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
