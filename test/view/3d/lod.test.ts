import { expect, test } from "vitest";
import { LOD_FAR, LOD_NEAR, isFarLevel } from "../../../src/view/3d/lod";

test("the far level starts at 60 units and ends below 55", () => {
  expect(LOD_FAR).toBe(60);
  expect(LOD_NEAR).toBe(55);
  expect(isFarLevel(false, 59.9)).toBe(false);
  expect(isFarLevel(false, 60)).toBe(true);
  expect(isFarLevel(true, 55)).toBe(true);
  expect(isFarLevel(true, 54.9)).toBe(false);
  expect(isFarLevel(false, 57)).toBe(false);
});
