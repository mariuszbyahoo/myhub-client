// KAN-166: compact counts for tiles and the video page — 950, 1.2k, 12k, 3.4M. One decimal below ten units,
// trailing ".0" dropped. Missing/invalid input reads as 0 (an older backend without the field).
const UNITS = [
  { value: 1e9, suffix: "B" },
  { value: 1e6, suffix: "M" },
  { value: 1e3, suffix: "k" },
];

function trim(n) {
  return n.toFixed(1).replace(/\.0$/, "");
}

export function formatCount(input) {
  const n = Math.max(0, Math.floor(Number(input) || 0));
  if (n < 1000) return String(n);
  for (let i = 0; i < UNITS.length; i += 1) {
    const { value, suffix } = UNITS[i];
    if (n < value) continue;
    const scaled = n / value;
    // Round first, so 999 950 reads "1M", not "1000k".
    const rounded = scaled < 10 ? Math.round(scaled * 10) / 10 : Math.round(scaled);
    if (rounded >= 1000 && i > 0) {
      const up = UNITS[i - 1];
      return `${trim(Math.round((n / up.value) * 10) / 10)}${up.suffix}`;
    }
    return `${rounded < 10 ? trim(rounded) : rounded}${suffix}`;
  }
  return String(n);
}
