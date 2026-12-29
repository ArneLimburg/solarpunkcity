import { test, expect } from "./fixtures";
import { finishConstruction, grantWood, modelDrawCalls } from "./helpers";

test("a pumped storage plant shows the large basin once the extension is finished and loses it when it is removed", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  // the middle of the three mountain rows, left of the valley of the river;
  // the second plant stays plain
  const extended = { q: 12, r: -32 };
  const plain = { q: 9, r: -32 };
  await page.evaluate(
    ([a, b]) => {
      const hooks = window.__solarpunk!;
      hooks.unlockAll();
      hooks.addResources({ planks: 300, concrete: 5000, steel: 500 });
      hooks.addConstructionSite("PumpedStorage", a);
      hooks.addConstructionSite("PumpedStorage", b);
    },
    [extended, plain],
  );
  await finishConstruction(page);
  const isExtended = (coords: { q: number; r: number }) =>
    page.evaluate((c) => window.__solarpunk?.getModelExtended(c), coords);
  const triangles = (coords: { q: number; r: number }) =>
    page.evaluate((c) => window.__solarpunk?.getModelTriangleCount(c), coords);
  // the finished plants get their models after the next weekly tick
  await expect
    .poll(() => isExtended(extended), { timeout: 30_000 })
    .toBe(false);
  await expect.poll(() => isExtended(plain), { timeout: 30_000 }).toBe(false);
  const plainTriangles = await triangles(extended);

  // the extension is under construction: the plant looks as before
  expect(
    await page.evaluate(
      (c) => window.__solarpunk?.startExtension(c, "LargeBasin"),
      extended,
    ),
  ).toBe(true);
  expect(await isExtended(extended)).toBe(false);

  // finished: the extended model shows up after the next weekly tick
  await finishConstruction(page);
  await expect.poll(() => isExtended(extended), { timeout: 30_000 }).toBe(true);
  expect(await isExtended(plain)).toBe(false);
  expect(await triangles(extended)).not.toBe(plainTriangles);
  expect(await triangles(plain)).toBe(plainTriangles);
  // two plants, one of them extended: at most 3 draw calls per variant
  expect(await modelDrawCalls(page, "PumpedStorage")).toBeLessThanOrEqual(6);

  // removed: the plant looks as before
  await page.evaluate(
    (c) => window.__solarpunk?.removeExtension(c, "LargeBasin"),
    extended,
  );
  await expect
    .poll(() => isExtended(extended), { timeout: 30_000 })
    .toBe(false);
  expect(await triangles(extended)).toBe(plainTriangles);
  expect(errors).toEqual([]);
});
