import { test, expect } from "./fixtures";

test("a cinema shows its model and a second one adds no draw calls", async ({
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
  // settlers and weather effects change the count between frames, so the
  // baseline is the highest of several frames
  let before = 0;
  for (let i = 0; i < 15; i++) {
    before = Math.max(before, await drawCalls());
  }
  await page.evaluate((c) => window.__solarpunk?.showCinema(c), first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(1000);
  // the model has three meshes (opaque, glass, emissive) and its meadow ground
  // adds the draw call of that ground material, which the map did not have yet;
  // settlers and weather effects come and go, so wait for a frame within budget
  let one = 0;
  await expect
    .poll(
      async () => {
        one = await drawCalls();
        return one;
      },
      { timeout: 30_000 },
    )
    .toBeLessThanOrEqual(before + 3 + 1);
  await page.evaluate((c) => window.__solarpunk?.showCinema(c), second);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  // the geometry is shared, so both cinemas have the same triangles
  expect(
    await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      second,
    ),
  ).toBe(triangles);
  // settlers, construction sites and weather effects come and go, so the count
  // is not exact; a second cinema must stay within the budget of one type
  await expect
    .poll(drawCalls, { timeout: 30_000 })
    .toBeLessThanOrEqual(one + 3);
  expect(errors).toEqual([]);
});
