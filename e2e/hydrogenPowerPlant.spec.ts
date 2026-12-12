import { expect, test } from "./fixtures";
import { modelDrawCalls } from "./helpers";

test("a hydrogen power plant renders its model and a second one adds no draw calls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const first = { q: 3, r: -4 };
  // next to the first one, so both are on the same level of detail
  const second = { q: 3, r: -3 };
  expect(await modelDrawCalls(page, "HydrogenPowerPlant")).toBe(0);
  await page.evaluate(
    (c) => window.__solarpunk?.addHydrogenPowerPlant(c),
    first,
  );
  expect(
    await page.evaluate((c) => window.__solarpunk?.getBuildingType(c), first),
  ).toBe("HydrogenPowerPlant");
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(1000);
  const one = await modelDrawCalls(page, "HydrogenPowerPlant");
  expect(one).toBeGreaterThan(0);
  expect(one).toBeLessThanOrEqual(3);
  await page.evaluate(
    (c) => window.__solarpunk?.addHydrogenPowerPlant(c),
    second,
  );
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  expect(await modelDrawCalls(page, "HydrogenPowerPlant")).toBe(one);
  expect(errors).toEqual([]);
});
