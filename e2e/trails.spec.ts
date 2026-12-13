import { test, expect } from "./fixtures";
import { installClockWithNativeFrames } from "./helpers";

test("an edge that settlers keep using wears into a narrow trail", async ({
  page,
}) => {
  test.setTimeout(240_000);
  // no week is calculated: the settlers only walk where this test sends them
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");

  // two workplaces on both sides of the camp: the settlers walk to and fro
  await page.evaluate(() => {
    window.__solarpunk!.addWoodStorage({ q: 2, r: 0 });
    window.__solarpunk!.addWoodStorage({ q: -2, r: 0 });
  });
  expect(await page.evaluate(() => window.__solarpunk!.getTrails())).toEqual(
    [],
  );

  await expect(async () => {
    await page.evaluate(() => {
      const hooks = window.__solarpunk!;
      for (const q of [2, -2]) {
        hooks.sendSettlers({ q, r: 0 });
        hooks.advanceSettlers(20);
      }
    });
    const trails = await page.evaluate(() => window.__solarpunk!.getTrails());
    expect(trails.some(({ level }) => level === "narrow")).toBe(true);
  }).toPass({ timeout: 150_000, intervals: [100] });

  const trail = (
    await page.evaluate(() => window.__solarpunk!.getTrails())
  ).find(({ level }) => level === "narrow")!;
  expect(trail.edge).toMatch(/^-?\d+,-?\d+\|-?\d+,-?\d+$/);
  expect(trail.wear).toBeGreaterThanOrEqual(3);
  expect(
    await page.evaluate(() => window.__solarpunk!.getTrailVersion()),
  ).toBeGreaterThan(0);
});
