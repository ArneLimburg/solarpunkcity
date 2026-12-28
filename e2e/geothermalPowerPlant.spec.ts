import { test, expect } from "./fixtures";

test("a geothermal power plant shows a model and a second one adds no draw calls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const first = { q: -3, r: 3 };
  const second = { q: 4, r: 3 };
  const maxDrawCalls = async () => {
    let most = 0;
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(100);
      most = Math.max(
        most,
        await page.evaluate(
          () => window.__solarpunk!.getFrameStats().drawCalls,
        ),
      );
    }
    return most;
  };
  await page.evaluate((c) => {
    window.__solarpunk!.setCameraTarget(c);
    window.__solarpunk!.showGeothermalPowerPlant(c);
  }, first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(7000);
  await expect.poll(maxDrawCalls).toBeGreaterThan(0);
  const withOne = await maxDrawCalls();
  await page.evaluate(
    (c) => window.__solarpunk!.showGeothermalPowerPlant(c),
    second,
  );
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  // transient draw calls (settlers, trails, weather) may exceed the first sample once
  await expect
    .poll(maxDrawCalls, { timeout: 30_000 })
    .toBeLessThanOrEqual(withOne);
  expect(errors).toEqual([]);
});
