import { expect, test } from "vitest";
import de from "../../../src/view/ui/locales/de.json";
import en from "../../../src/view/ui/locales/en.json";
import { getHobbyKey } from "../../../src/view/ui/hobbyName";
import { HOBBY_POOL } from "../../../src/population/residents";

test.each([0, 10, 16])(
  "nature watching at %i is playing in the forest",
  (age) => {
    expect(getHobbyKey("Nature watching", age)).toBe("hobby.forestPlay");
  },
);

test.each([17, 40])("nature watching at %i keeps its name", (age) => {
  expect(getHobbyKey("Nature watching", age)).toBe("hobby.Nature watching");
});

test("every other hobby keeps its key at any age", () => {
  for (const { hobby } of HOBBY_POOL) {
    if (hobby === "Nature watching") continue;
    for (const age of [0, 16, 17, 80]) {
      expect(getHobbyKey(hobby, age)).toBe(`hobby.${hobby}`);
    }
  }
});

test("both locales name every hobby and the forest play", () => {
  for (const locale of [de, en]) {
    for (const { hobby } of HOBBY_POOL) {
      expect(Object.keys(locale.hobby)).toContain(hobby);
    }
  }
  expect(de.hobby.forestPlay).toBe("Im Wald spielen");
  expect(en.hobby.forestPlay).toBe("Playing in the forest");
});
