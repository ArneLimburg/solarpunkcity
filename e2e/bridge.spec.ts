import { test, expect } from "./fixtures";
import { GRID_RADIUS, getRiverCourse } from "../src/engine/board";

test("a bridge shows its model on a river tile", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const tile = getRiverCourse(GRID_RADIUS).find(({ r }) => r === 0)!;
  await page.evaluate((c) => window.__solarpunk?.addBridge(c), tile);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getBuildingType(c), tile),
  ).toBe("Bridge");
  expect(
    await page.evaluate((c) => window.__solarpunk?.getTileMaterial(c), tile),
  ).toBe("water");
  await expect
    .poll(() =>
      page.evaluate((c) => window.__solarpunk?.getModelCount(c), tile),
    )
    .toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    tile,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(1000);
  expect(errors).toEqual([]);
});
