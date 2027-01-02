import { expect, it } from "vitest";
import { entrantsText, singersText } from "./crowd";
import { tooFew } from "./singers";

it("sier fra når ikke alle får synge", () => {
  expect(singersText(12, 24)).toBe("12 av 24 synger denne. De andre får neste salme.");
  expect(singersText(12, 13)).toBe("12 av 13 synger denne. Den siste får neste salme.");
  expect(singersText(9, 9)).toBe("Alle 9 synger");
  expect(entrantsText(16, 8)).toBe("16 er med. 8 får være publikum denne gangen.");
  expect(entrantsText(16, 1)).toBe("16 er med. Én får være publikum denne gangen.");
  expect(entrantsText(5, 0)).toBe("5 er med");
});

it("ber om at noen velges når én er nok", () => {
  expect(tooFew("duel")).toBe("velgEn");
  expect(tooFew("singAlong")).toBe("velgEn");
  expect(tooFew("passTheMic")).toBe("forFaa");
});
