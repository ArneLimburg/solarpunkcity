import type { TFunction } from "i18next";
import { expect, test } from "vitest";
import {
  formatAmounts,
  hasAmounts,
  loseText,
  previewText,
  recoverText,
} from "../../../src/view/ui/demolishText";
import type { DemolitionPreview } from "../../../src/game/game";
import { emptyResources } from "../../../src/engine/resources";

// echoes the key and the amounts
const t = ((key: string, options?: object) =>
  options && "amounts" in options
    ? `${key}(${String(options.amounts)})`
    : key.replace("demolish.resources.", "")) as unknown as TFunction;

function preview(parts: Partial<DemolitionPreview>): DemolitionPreview {
  return {
    recycling: emptyResources,
    capacity: emptyResources,
    recovered: emptyResources,
    lost: emptyResources,
    blocked: false,
    toFree: emptyResources,
    ...parts,
  };
}

test("amounts list the non-zero resources", () => {
  expect(formatAmounts(t, { ...emptyResources, wood: 5, planks: 2 })).toBe(
    "5 wood, 2 planks",
  );
  expect(hasAmounts(emptyResources)).toBe(false);
  expect(hasAmounts({ ...emptyResources, wood: 1 })).toBe(true);
});

test("the preview names what is recovered and lost", () => {
  const wood = { ...emptyResources, wood: 5 };
  expect(recoverText(t, preview({ recovered: wood }))).toBe(
    "demolish.recover(5 wood)",
  );
  expect(recoverText(t, preview({}))).toBe("demolish.recoverNothing");
  expect(loseText(t, preview({ lost: wood }))).toBe("demolish.lose(5 wood)");
  expect(previewText(t, preview({ recovered: wood }))).toBe(
    "demolish.recover(5 wood)",
  );
  expect(previewText(t, preview({ recovered: wood, lost: wood }))).toBe(
    "demolish.recover(5 wood) demolish.lose(5 wood)",
  );
});

test("a blocked demolition names what to free", () => {
  expect(
    previewText(
      t,
      preview({ blocked: true, toFree: { ...emptyResources, wood: 12 } }),
    ),
  ).toBe("demolish.blocked(12 wood)");
});
