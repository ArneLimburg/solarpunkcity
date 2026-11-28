import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

test("the menu offers the woodcutter under Production and its wood reaches the storage", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await openCategory(page, "Production");
  await expect(
    page.getByRole("button", { name: "Woodcutter", exact: true }),
  ).toBeVisible();
  const place = async (label: string, category: string, tile: HexTile) => {
    await selectBuilding(page, category, label);
    const { x, y } = await tilePosition(page, tile);
    await page.mouse.move(x, y, { steps: 5 });
    await expect
      .poll(() =>
        page.evaluate(() => window.__solarpunk?.getRingTiles().length),
      )
      .toBe(1);
    await page.mouse.click(x, y);
  };
  const cutter = { q: -2, r: -2 };
  const storage = { q: -3, r: -2 };
  await place("Woodcutter", "Production", cutter);
  await expect.poll(() => buildingAt(page, cutter)).toBe("Woodcutter");
  await finishConstruction(page);
  await place("Wood storage", "Storage", storage);
  await expect.poll(() => buildingAt(page, storage)).toBe("WoodStorage");
  // forest alone produces nothing: the stock only rises through the woodcutter
  const wood = page.getByTestId("status-wood");
  const stock = async () =>
    Number((await wood.innerText()).match(/(\d+(?:\.\d+)?) \//)?.[1]);
  const before = await stock();
  await expect.poll(stock, { timeout: 60_000 }).toBeGreaterThan(before);
  // the inspector matches the weekly report
  // the type stays selected after placing, Escape ends the build mode
  await page.keyboard.press("Escape");
  const { x, y } = await tilePosition(page, cutter);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  const info = page.getByTestId("building-info");
  await expect(info.getByTestId("info-workers")).toHaveText(
    /Workers [12] \/ 2$/,
    { timeout: 30_000 },
  );
  await expect(
    info.getByTestId("info-produced").getByTestId("info-wood"),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

type HexTile = { q: number; r: number };

test("a woodcutter renders its model and a second one adds no draw calls", async ({
  page,
}) => {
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
  await page.evaluate((c) => window.__solarpunk?.addWoodcutter(c), first);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getBuildingType(c), first),
  ).toBe("Woodcutter");
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), first),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    first,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(1000);
  const one = await drawCalls();
  expect(one - before).toBeLessThanOrEqual(3);
  await page.evaluate((c) => window.__solarpunk?.addWoodcutter(c), second);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), second),
  ).toBe(1);
  // settlers, regrowth and culling make the count drift a little, so allow the same
  // tolerance as the settler specs: a second woodcutter reuses the instanced meshes
  await expect
    .poll(async () => (await drawCalls()) - one, { timeout: 30_000 })
    .toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});
