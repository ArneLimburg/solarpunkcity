import { expect, test } from "./fixtures";
import { modelDrawCalls } from "./helpers";

test("an electrolyzer renders its model and a second one adds no draw calls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const first = { q: 3, r: -4 };
  const second = { q: -3, r: 4 };
  expect(await modelDrawCalls(page, "Electrolyzer")).toBe(0);
  await page.evaluate((c) => window.__solarpunk?.addElectrolyzer(c), first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getBuildingType(c), first),
  ).toBe("Electrolyzer");
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(1000);
  const one = await modelDrawCalls(page, "Electrolyzer");
  expect(one).toBeGreaterThan(0);
  expect(one).toBeLessThanOrEqual(3);
  await page.evaluate((c) => window.__solarpunk?.addElectrolyzer(c), second);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  expect(await modelDrawCalls(page, "Electrolyzer")).toBe(one);
  expect(errors).toEqual([]);
});
