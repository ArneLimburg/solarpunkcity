import { afterEach, expect, test, vi } from "vitest";
import {
  SAVE_KEY,
  readSave,
  removeSave,
  tryWriteSave,
  writeSave,
} from "../../src/view/saveStorage";

function stubStorage(storage: Partial<Storage>) {
  vi.stubGlobal("window", { localStorage: storage });
}

const blocked = () => {
  throw new DOMException("blocked", "SecurityError");
};

afterEach(() => {
  vi.unstubAllGlobals();
});

test("the key is solarpunkcity.save", () => {
  expect(SAVE_KEY).toBe("solarpunkcity.save");
});

test("readSave returns the stored text", () => {
  const getItem = vi.fn().mockReturnValue("text");
  stubStorage({ getItem });
  expect(readSave()).toEqual({ status: "found", text: "text" });
  expect(getItem).toHaveBeenCalledWith(SAVE_KEY);
});

test("readSave reports an empty storage", () => {
  stubStorage({ getItem: () => null });
  expect(readSave()).toEqual({ status: "empty" });
});

test("readSave reports blocked storage as a failure", () => {
  stubStorage({ getItem: blocked });
  expect(readSave()).toEqual({ status: "failed" });
});

test("writeSave stores the text", () => {
  const setItem = vi.fn();
  stubStorage({ setItem });
  expect(writeSave("text")).toBe(true);
  expect(setItem).toHaveBeenCalledWith(SAVE_KEY, "text");
});

test("writeSave reports blocked and full storage as a failure", () => {
  stubStorage({ setItem: blocked });
  expect(writeSave("text")).toBe(false);
  stubStorage({
    setItem: () => {
      throw new DOMException("full", "QuotaExceededError");
    },
  });
  expect(writeSave("text")).toBe(false);
});

test("tryWriteSave names the reason of a failure", () => {
  stubStorage({ setItem: blocked });
  expect(tryWriteSave("text")).toEqual({ ok: false, reason: "blocked" });
});

test("removeSave removes the key", () => {
  const removeItem = vi.fn();
  stubStorage({ removeItem });
  expect(removeSave()).toBe(true);
  expect(removeItem).toHaveBeenCalledWith(SAVE_KEY);
});

test("removeSave reports blocked storage as a failure", () => {
  stubStorage({ removeItem: blocked });
  expect(removeSave()).toBe(false);
});
