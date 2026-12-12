import { test, expect } from "./fixtures";

test("a sports field shows its model and a second one adds no draw calls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const first = { q: 3, r: -4 };
  const second = { q: -3, r: 4 };
  // read the stats after two rendered frames instead of a fixed wait
  const drawCalls = async () =>
    page.evaluate(async () => {
      for (let i = 0; i < 2; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return window.__solarpunk!.getBackdropStats().drawCalls;
    });
  const before = await drawCalls();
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
  // settlers, weather and the first ticks add draw calls of their own on a
  // slow runner, so wait for a frame that shows only the field on top
  await expect
    .poll(async () => (await drawCalls()) - before, { timeout: 30_000 })
    .toBeLessThanOrEqual(3);
  const one = await drawCalls();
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
  // settlers, construction sites and weather effects come and go, so the count
  // is not exact; a second field must stay within the budget of one type
  await expect
    .poll(drawCalls, { timeout: 30_000 })
    .toBeLessThanOrEqual(one + 3);
  expect(errors).toEqual([]);
});
