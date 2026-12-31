import { afterEach, expect, test, vi } from "vitest";
import {
  SAVE_INTERVAL_WEEKS,
  isSaveWeek,
  saveCity,
} from "../../src/view/autosave";
import { SAVE_KEY } from "../../src/view/saveStorage";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("every 10th week is a save week, week 0 is not", () => {
  expect(SAVE_INTERVAL_WEEKS).toBe(10);
  expect(isSaveWeek(0)).toBe(false);
  expect(isSaveWeek(9)).toBe(false);
  expect(isSaveWeek(10)).toBe(true);
  expect(isSaveWeek(20)).toBe(true);
  expect(isSaveWeek(21)).toBe(false);
});

test("saveCity writes the city under the save key", () => {
  const setItem = vi.fn();
  vi.stubGlobal("window", { localStorage: { setItem } });
  expect(saveCity()).toEqual({ ok: true });
  expect(setItem).toHaveBeenCalledWith(SAVE_KEY, expect.stringContaining("{"));
});

test("saveCity returns the reason when the storage refuses", () => {
  vi.stubGlobal("window", {
    localStorage: {
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    },
  });
  expect(saveCity()).toEqual({ ok: false, reason: "full" });
});

test("saveCity returns the reason when the city cannot be serialized", () => {
  vi.stubGlobal("window", { localStorage: { setItem: vi.fn() } });
  vi.spyOn(JSON, "stringify").mockImplementationOnce(() => {
    throw new Error("cannot serialize");
  });
  expect(saveCity()).toEqual({ ok: false, reason: "cannot serialize" });
});
