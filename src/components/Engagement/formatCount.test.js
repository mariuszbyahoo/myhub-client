import { formatCount } from "./formatCount";

test.each([
  [undefined, "0"],
  [null, "0"],
  [-5, "0"],
  [0, "0"],
  [999, "999"],
  [1000, "1k"],
  [1200, "1.2k"],
  [1250, "1.3k"],
  [12345, "12k"],
  [999499, "999k"],
  [999950, "1M"],
  [3400000, "3.4M"],
  [2500000000, "2.5B"],
])("formatCount(%p) -> %p", (input, expected) => {
  expect(formatCount(input)).toBe(expected);
});
