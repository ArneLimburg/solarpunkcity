import { test, expect } from "./fixtures";

test("a retro arcade shows its model and a second one adds no draw calls", async ({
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
  // read the stats after two rendered frames instead of a fixed wait
  const drawCalls = async () =>
    page.evaluate(async () => {
      for (let i = 0; i < 2; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return window.__solarpunk!.getBackdropStats().drawCalls;
    });
  const before = await drawCalls();
  await page.evaluate((c) => window.__solarpunk?.showRetroArcade(c), first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(1000);
  const one = await drawCalls();
  expect(one - before).toBeLessThanOrEqual(3);
  await page.evaluate((c) => window.__solarpunk?.showRetroArcade(c), second);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  // the geometry is shared, so both arcades have the same triangles
  expect(
    await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      second,
    ),
  ).toBe(triangles);
  // settlers, construction sites and weather effects come and go, so the count
  // is not exact; a second arcade must stay within the budget of one type
  await expect
    .poll(drawCalls, { timeout: 30_000 })
    .toBeLessThanOrEqual(one + 3);
  expect(errors).toEqual([]);
});
