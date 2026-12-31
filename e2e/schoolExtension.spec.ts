import { test, expect } from "./fixtures";
import { finishConstruction, grantWood, modelDrawCalls } from "./helpers";

test("a school campus shows a scaffold while the extension is built, three floors once it is finished and the old model when it is removed", async ({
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
      hooks.addResources({
        planks: 2000,
        steel: 2000,
        concrete: 5000,
        labor: 100000,
      });
      hooks.addConstructionSite("LargeSchool", a);
      hooks.addConstructionSite("LargeSchool", b);
    },
    [extended, plain],
  );
  await finishConstruction(page);
  const state = (coords: { q: number; r: number }) =>
    page.evaluate(
      (c) => ({
        extended: window.__solarpunk?.getModelExtended(c),
        scaffold: window.__solarpunk?.getModelScaffold(c),
        triangles: window.__solarpunk?.getModelTriangleCount(c),
      }),
      coords,
    );
  await expect
    .poll(async () => (await state(extended)).extended, { timeout: 30_000 })
    .toBe(false);
  await expect
    .poll(async () => (await state(plain)).extended, { timeout: 30_000 })
    .toBe(false);
  const before = await state(extended);
  expect(before.scaffold).toBe(false);

  // under construction: the scaffolding stands in front of the buildings
  await page.evaluate(
    (c) => window.__solarpunk?.startExtension(c, "ExtraFloors"),
    extended,
  );
  await expect
    .poll(async () => (await state(extended)).scaffold, { timeout: 30_000 })
    .toBe(true);
  expect((await state(extended)).extended).toBe(false);

  // finished: the model of three floors replaces the scaffolding
  await finishConstruction(page);
  await expect
    .poll(async () => (await state(extended)).extended, { timeout: 30_000 })
    .toBe(true);
  const after = await state(extended);
  expect(after.scaffold).toBe(false);
  expect(after.triangles).not.toBe(before.triangles);
  expect(after.triangles).toBeLessThanOrEqual(7000);
  expect(await state(plain)).toEqual({
    extended: false,
    scaffold: false,
    triangles: before.triangles,
  });
  expect(await modelDrawCalls(page, "LargeSchool")).toBeLessThanOrEqual(6);

  // removed: the old model is back
  await page.evaluate(
    (c) => window.__solarpunk?.removeExtension(c, "ExtraFloors"),
    extended,
  );
  await expect
    .poll(async () => (await state(extended)).extended, { timeout: 30_000 })
    .toBe(false);
  expect((await state(extended)).triangles).toBe(before.triangles);
  expect(errors).toEqual([]);
});
