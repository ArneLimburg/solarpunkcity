import { test, expect } from "./fixtures";
import { finishConstruction, grantWood, modelDrawCalls } from "./helpers";

test("a vertical farm shows a scaffold while the extension is built, 20 floors once it is finished and 10 again when it is removed", async ({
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
      hooks.addConstructionSite("VerticalFarm", a);
      hooks.addConstructionSite("VerticalFarm", b);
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
  // the finished farms get their models after the next weekly tick
  await expect
    .poll(async () => (await state(extended)).extended, { timeout: 30_000 })
    .toBe(false);
  await expect
    .poll(async () => (await state(plain)).extended, { timeout: 30_000 })
    .toBe(false);
  const before = await state(extended);
  expect(before.scaffold).toBe(false);

  // under construction: the scaffold stands on the roof
  await page.evaluate(
    (c) => window.__solarpunk?.startExtension(c, "ExtraFloors"),
    extended,
  );
  await expect
    .poll(async () => (await state(extended)).scaffold, { timeout: 30_000 })
    .toBe(true);
  expect((await state(extended)).extended).toBe(false);

  // finished: the model of 20 floors replaces the scaffold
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
  // an extended and a plain farm: at most 3 draw calls per variant
  expect(await modelDrawCalls(page, "VerticalFarm")).toBeLessThanOrEqual(6);

  // removed: the model changes back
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
