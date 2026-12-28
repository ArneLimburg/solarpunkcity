import { test, expect } from "./fixtures";
import { installClockWithNativeFrames } from "./helpers";

test("worn edges are drawn as trail instances in three meshes", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const stats = () => page.evaluate(() => window.__solarpunk!.getTrailStats());
  expect(await stats()).toEqual({
    narrow: 0,
    wide: 0,
    bikePath: 0,
    meshes: 3,
  });

  // 3 walks make a narrow trail, 12 a wide one, 30 a bike path
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.addTrailEdges(Array(3).fill("0,0|1,0"));
    hooks.addTrailEdges(Array(12).fill("0,0|0,1"));
    hooks.addTrailEdges(Array(12).fill("1,0|0,1"));
    hooks.addTrailEdges(Array(30).fill("0,0|-1,1"));
  });
  // the instances follow within a second; the clock is paused, so let it pass
  await page.clock.fastForward(2000);
  await expect
    .poll(stats, { timeout: 10_000 })
    .toEqual({ narrow: 1, wide: 2, bikePath: 1, meshes: 3 });
});

test("where a narrow, a wide trail and a bike path meet, the higher level lies on top", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.addTrailEdges(Array(3).fill("0,0|1,0"));
    hooks.addTrailEdges(Array(12).fill("0,0|0,1"));
    hooks.addTrailEdges(Array(30).fill("1,0|0,1"));
  });
  await page.clock.fastForward(2000);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getTrailStats()), {
      timeout: 10_000,
    })
    .toEqual({ narrow: 1, wide: 1, bikePath: 1, meshes: 3 });
  await expect(async () => {
    const { narrow, wide, bikePath } = await page.evaluate(() =>
      window.__solarpunk!.getTrailLayers(),
    );
    expect(wide.y).toBeGreaterThan(narrow.y);
    expect(bikePath.y).toBeGreaterThan(wide.y);
    expect(wide.zOffsetUnits).toBeLessThan(narrow.zOffsetUnits);
    expect(bikePath.zOffsetUnits).toBeLessThan(wide.zOffsetUnits);
  }).toPass({ timeout: 10_000 });
});
