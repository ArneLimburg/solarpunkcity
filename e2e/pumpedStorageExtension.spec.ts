import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  modelDrawCalls,
  tilePosition,
} from "./helpers";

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
  // the present model stays, the added parts show as a blueprint
  expect(await triangles(extended)).toBe(plainTriangles);
  const blueprints = (coords: { q: number; r: number }) =>
    page.evaluate(
      (c) => window.__solarpunk?.getExtensionBlueprints(c).length,
      coords,
    );
  expect(await blueprints(extended)).toBe(1);
  expect(await blueprints(plain)).toBe(0);

  // finished: the extended model shows up after the next weekly tick
  await finishConstruction(page);
  await expect.poll(() => isExtended(extended), { timeout: 30_000 }).toBe(true);
  expect(await blueprints(extended)).toBe(0);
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

test("the large basin is ordered through the panel, shows 8,500 and warns before the removal", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  const plant = { q: 12, r: -32 };
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ planks: 300, concrete: 5000, steel: 500 });
    hooks.addConstructionSite("PumpedStorage", c);
    hooks.showSettlers(0);
    hooks.setCameraTarget(c);
  }, plant);
  await finishConstruction(page);

  const info = page.getByTestId("building-info");
  const entry = info.getByTestId("extension-LargeBasin");
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, plant);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info).toHaveAttribute("data-center", `${plant.q},${plant.r}`, {
      timeout: 1_000,
    });
  }).toPass({ timeout: 20_000 });
  await expect(entry.getByTestId("extension-name")).toHaveText("Large basin");
  await expect(entry.getByTestId("extension-cost")).toContainText(
    "2000 concrete",
  );
  await expect(entry.getByTestId("extension-effect")).toContainText(
    "500 → 8,500",
  );
  const state = () =>
    entry.evaluate((element) => element.getAttribute("data-state"));
  await expect(async () => {
    if ((await state()) !== "building") {
      await entry
        .getByTestId("extension-start")
        .dispatchEvent("click", undefined, { timeout: 5_000 });
    }
    expect(await state()).toBe("building");
  }).toPass({ timeout: 30_000 });
  const overflow = await info.evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await finishConstruction(page);
  await expect.poll(state, { timeout: 30_000 }).toBe("finished");
  await expect(entry.getByTestId("extension-effect")).toContainText("8,500");

  await entry.getByTestId("extension-remove").dispatchEvent("click");
  await expect(page.getByTestId("demolish-work")).toContainText(
    "Stored energy above 500 is lost.",
  );
});
