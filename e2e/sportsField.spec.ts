import { test, expect } from "./fixtures";
import { modelDrawCalls } from "./helpers";

test("a sports field shows its model and a second one adds no draw calls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const first = { q: 3, r: -4 };
  const second = { q: -3, r: 4 };
  expect(await modelDrawCalls(page, "SportsField")).toBe(0);
  await page.evaluate((c) => window.__solarpunk?.showSportsField(c), first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(7000);
  const one = await modelDrawCalls(page, "SportsField");
  expect(one).toBeGreaterThan(0);
  expect(one).toBeLessThanOrEqual(3);
  await page.evaluate((c) => window.__solarpunk?.showSportsField(c), second);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  // the geometry is shared, so both fields have the same triangles
  expect(
    await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      second,
    ),
  ).toBe(triangles);
  expect(await modelDrawCalls(page, "SportsField")).toBe(one);
  expect(errors).toEqual([]);
});
