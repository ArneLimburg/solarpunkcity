import { test, expect } from "./fixtures";

test("two schools show the same model within the budget", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const first = { q: 3, r: -4 };
  const second = { q: -3, r: 4 };
  const drawCalls = async () => {
    await page.waitForTimeout(300);
    return page.evaluate(
      () => window.__solarpunk!.getBackdropStats().drawCalls,
    );
  };
  const before = await drawCalls();
  await page.evaluate((c) => window.__solarpunk?.addSchool(c), first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getBuildingType(c), first),
  ).toBe("School");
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
  await page.evaluate((c) => window.__solarpunk?.addSchool(c), second);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  // the second school reuses the geometry of the first
  expect(
    await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      second,
    ),
  ).toBe(triangles);
  // settlers, construction sites and weather effects come and go, so the count
  // is not exact; a second school must stay within the budget of one type
  await expect
    .poll(drawCalls, { timeout: 30_000 })
    .toBeLessThanOrEqual(one + 3);
  expect(errors).toEqual([]);
});
