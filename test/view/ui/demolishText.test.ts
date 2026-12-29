import type { TFunction } from "i18next";
import { expect, test } from "vitest";
import {
  formatAmounts,
  hasAmounts,
  loseText,
  previewText,
  recoverText,
  yardHint,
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

test("the dialog texts with no, some and enough room for rubble and scrap", () => {
  const recycling = { ...emptyResources, rubble: 161, scrap: 90 };
  // no yard: nothing fits, the hint names the recycling yard
  const none = preview({ recycling, lost: recycling });
  expect(recoverText(t, none)).toBe("demolish.recoverNothing");
  expect(loseText(t, none)).toBe("demolish.lose(161 rubble, 90 scrap)");
  expect(yardHint(t, none)).toBe("demolish.noYard");
  // some room: part is recovered, part lost, no hint
  const capacity = { ...emptyResources, rubble: 2500, scrap: 300 };
  const some = preview({
    recycling,
    capacity,
    recovered: { ...emptyResources, rubble: 100, scrap: 90 },
    lost: { ...emptyResources, rubble: 61 },
  });
  expect(recoverText(t, some)).toBe("demolish.recover(100 rubble, 90 scrap)");
  expect(loseText(t, some)).toBe("demolish.lose(61 rubble)");
  expect(yardHint(t, some)).toBeUndefined();
  // enough room: all is recovered
  const enough = preview({ recycling, capacity, recovered: recycling });
  expect(recoverText(t, enough)).toBe("demolish.recover(161 rubble, 90 scrap)");
  expect(previewText(t, enough)).toBe("demolish.recover(161 rubble, 90 scrap)");
  expect(yardHint(t, enough)).toBeUndefined();
  // a building without concrete or steel gives nothing back to hint at
  expect(yardHint(t, preview({}))).toBeUndefined();
});

test("lost amounts are whole numbers, rounded up", () => {
  expect(
    loseText(t, preview({ lost: { ...emptyResources, wood: 12.2 } })),
  ).toBe("demolish.lose(13 wood)");
});
