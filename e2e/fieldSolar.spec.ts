import { test, expect } from "./fixtures";
import { finishConstruction, grantWood, modelDrawCalls } from "./helpers";

test("a farm shows panels over its fields once the extension is finished and loses them when it is removed", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  const extended = { q: 6, r: -2 };
  const plain = { q: -6, r: 2 };
  await page.evaluate(
    ([a, b]) => {
      const hooks = window.__solarpunk!;
      hooks.unlockAll();
      hooks.addResources({ planks: 60, steel: 10 });
      hooks.addConstructionSite("Farm", a);
      hooks.addConstructionSite("Farm", b);
    },
    [extended, plain],
  );
  await finishConstruction(page);
  const isExtended = (coords: { q: number; r: number }) =>
    page.evaluate((c) => window.__solarpunk?.getModelExtended(c), coords);
  // the finished farms get their models after the next weekly tick
  await expect
    .poll(() => isExtended(extended), { timeout: 30_000 })
    .toBe(false);
  await expect.poll(() => isExtended(plain), { timeout: 30_000 }).toBe(false);
  const plainTriangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    extended,
  );

  const fieldsOf = (coords: { q: number; r: number }) =>
    page.evaluate((c) => window.__solarpunk?.getModelFields(c), coords);

  // the extension of one field is under construction: the farm looks as before
  await page.evaluate(
    (c) => window.__solarpunk?.startExtension(c, "FieldSolar", 2),
    extended,
  );
  expect(await isExtended(extended)).toBe(false);
  expect(await fieldsOf(extended)).toEqual([]);

  // exactly this field has a blueprint; the other farm has none
  const blueprintsOf = (coords: { q: number; r: number }) =>
    page.evaluate(
      (c) =>
        window.__solarpunk
          ?.getExtensionBlueprints(c)
          .map(({ extension, tile }) => ({ extension, tile })),
      coords,
    );
  expect(await blueprintsOf(extended)).toEqual([
    { extension: "FieldSolar", tile: 2 },
  ]);
  expect(await blueprintsOf(plain)).toEqual([]);

  // cancelled: the blueprint is gone at once; ordered again it is back
  await page.evaluate(
    (c) => window.__solarpunk?.cancelExtension(c, "FieldSolar"),
    extended,
  );
  expect(await blueprintsOf(extended)).toEqual([]);
  await page.evaluate(
    (c) => window.__solarpunk?.startExtension(c, "FieldSolar", 2),
    extended,
  );
  expect(await blueprintsOf(extended)).toEqual([
    { extension: "FieldSolar", tile: 2 },
  ]);

  // finished: the panels show up over that field only after the next weekly tick
  await finishConstruction(page);
  await expect.poll(() => fieldsOf(extended), { timeout: 30_000 }).toEqual([2]);
  // the finished panels replace the blueprint
  expect(await blueprintsOf(extended)).toEqual([]);
  expect(await isExtended(extended)).toBe(true);
  expect(await isExtended(plain)).toBe(false);
  expect(await fieldsOf(plain)).toEqual([]);
  expect(
    await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      extended,
    ),
  ).toBeGreaterThan(plainTriangles!);
  expect(
    await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      plain,
    ),
  ).toBe(plainTriangles);
  // two farms, one of them extended: still at most 3 draw calls per variant
  expect(await modelDrawCalls(page, "Farm")).toBeLessThanOrEqual(6);

  // removed: the panels disappear
  await page.evaluate(
    (c) => window.__solarpunk?.removeExtension(c, "FieldSolar"),
    extended,
  );
  await expect.poll(() => fieldsOf(extended), { timeout: 30_000 }).toEqual([]);
  expect(await isExtended(extended)).toBe(false);
  expect(errors).toEqual([]);
});
