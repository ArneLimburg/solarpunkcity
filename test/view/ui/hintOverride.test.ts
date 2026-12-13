import { expect, test } from "vitest";
import {
  getHintOverride,
  setHintOverride,
} from "../../../src/view/ui/hintOverride";

test("the override is kept until it is cleared", () => {
  expect(getHintOverride()).toBeUndefined();
  const hint = {
    cause: { kind: "weakestFactor", factor: "food" },
    hint: "food",
    action: { kind: "detail", page: "food" },
  } as const;
  setHintOverride(hint);
  expect(getHintOverride()).toBe(hint);
  setHintOverride(undefined);
  expect(getHintOverride()).toBeUndefined();
});
