import { test, expect } from "./fixtures";

test("a club shows its model and a second one stays within 3 draw calls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const first = { q: 0, r: 3 };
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
  await page.evaluate((c) => window.__solarpunk?.showClub(c), first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(1000);
  // settlers and weather effects come and go, so wait for a stable reading
  await expect
    .poll(async () => (await drawCalls()) - before, { timeout: 30_000 })
    .toBeLessThanOrEqual(3);
  const one = await drawCalls();
  await page.evaluate((c) => window.__solarpunk?.showClub(c), second);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  // the geometry is shared, so both clubs have the same triangles
  expect(
    await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      second,
    ),
  ).toBe(triangles);
  // settlers, construction sites and weather effects come and go, so the count
  // is not exact; a second club must stay within the budget of one type
  await expect
    .poll(drawCalls, { timeout: 30_000 })
    .toBeLessThanOrEqual(one + 3);
  expect(errors).toEqual([]);
});
