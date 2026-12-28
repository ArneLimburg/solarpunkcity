import { expect, test } from "./fixtures";
import { modelDrawCalls } from "./helpers";

test("a recycling yard renders its model and a second one adds no draw calls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const first = { q: 3, r: -4 };
  const second = { q: -3, r: 4 };
  expect(await modelDrawCalls(page, "RecyclingYard")).toBe(0);
  await page.evaluate((c) => window.__solarpunk?.addRecyclingYard(c), first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getBuildingType(c), first),
  ).toBe("RecyclingYard");
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(1000);
  const one = await modelDrawCalls(page, "RecyclingYard");
  expect(one).toBeGreaterThan(0);
  expect(one).toBeLessThanOrEqual(3);
  await page.evaluate((c) => window.__solarpunk?.addRecyclingYard(c), second);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  expect(await modelDrawCalls(page, "RecyclingYard")).toBe(one);
  expect(errors).toEqual([]);
});
