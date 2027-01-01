import { expect, test } from "vitest";
import {
  getErrorDetails,
  getSaveHeader,
  isWebGlError,
} from "../../src/view/errorPage";

test("the header of a save gives week and population", () => {
  expect(getSaveHeader('{"week":5,"population":12}')).toEqual({
    week: 5,
    population: 12,
  });
  expect(getSaveHeader('{"week":"x"}')).toEqual({});
  expect(getSaveHeader("null")).toEqual({});
  expect(getSaveHeader("no json")).toEqual({});
  expect(getSaveHeader(undefined)).toEqual({});
});

test("a failing setupScene is recognized as a WebGL error", () => {
  expect(isWebGlError(new Error("WebGL not supported"))).toBe(true);
  expect(isWebGlError("webgl lost")).toBe(true);
  expect(isWebGlError(new Error("other"))).toBe(false);
});

test("the details hold message, stack, week, population and version", () => {
  const error = new Error("boom");
  const details = getErrorDetails(error, { week: 3, population: 9 }, 7);
  expect(details).toContain("boom");
  expect(details).toContain(error.stack!);
  expect(details).toContain("Week: 3\nPopulation: 9\nVersion: 7");
  expect(getErrorDetails("text", {}, 1)).toBe("text\n\nVersion: 1");
  const noStack = new Error("x");
  noStack.stack = undefined;
  expect(getErrorDetails(noStack, {}, 1)).toBe("x\n\nVersion: 1");
});
