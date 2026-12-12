import { test, expect } from "./fixtures";
import { modelDrawCalls } from "./helpers";

test("a concert hall shows its model and a second one adds no draw calls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // some tiles add a draw call of their own (scenery next to them), this one
  // does not, so the delta is that of the model
  const first = { q: 0, r: 3 };
  const second = { q: -3, r: 4 };
  expect(await modelDrawCalls(page, "ConcertHall")).toBe(0);
  await page.evaluate((c) => window.__solarpunk?.showConcertHall(c), first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(1000);
  const one = await modelDrawCalls(page, "ConcertHall");
  expect(one).toBeGreaterThan(0);
  expect(one).toBeLessThanOrEqual(3);
  await page.evaluate((c) => window.__solarpunk?.showConcertHall(c), second);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  // the geometry is shared, so both halls have the same triangles
  expect(
    await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      second,
    ),
  ).toBe(triangles);
  expect(await modelDrawCalls(page, "ConcertHall")).toBe(one);
  expect(errors).toEqual([]);
});
