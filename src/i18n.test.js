import i18n from "./i18n";

test("the English apartment number label is spelled correctly", () => {
  expect(i18n.getFixedT("en")("AppartmentNumber")).toBe("Apartment number");
});
