import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  keepFed,
  selectBuilding,
  tilePosition,
} from "./helpers";

const depot = { q: -1, r: 0 };
const cutter = { q: 1, r: 0 };
const storage = { q: -8, r: 3 };

test("the menu offers the cargo bike depot under Mobility and its panel shows a bike in use", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  await page.evaluate(() => {
    window.__solarpunk!.addWoodStorage({ q: -8, r: 3 });
    window.__solarpunk!.addResources({ wood: 20, planks: 20 });
    window.__solarpunk!.showSettlers(0);
  });
  await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), depot);
  // a click can miss while the scene is still settling: select and click again
  await expect(async () => {
    if ((await buildingAt(page, depot)) === "CargoBikeDepot") return;
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Mobility", "Cargo bike depot");
    const { x, y } = await tilePosition(page, depot);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect
      .poll(() => buildingAt(page, depot), { timeout: 8000 })
      .toBe("CargoBikeDepot");
  }).toPass({ timeout: 60_000 });
  await page.keyboard.press("Escape");
  await finishConstruction(page);
  await page.evaluate((c) => window.__solarpunk!.addWoodcutter(c), cutter);

  // the panel of the depot, opened by a click on its tile
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, depot);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(page.getByTestId("building-info")).toHaveAttribute(
      "data-center",
      `${depot.q},${depot.r}`,
      { timeout: 2_000 },
    );
  }).toPass({ timeout: 40_000 });
  const bikes = page.getByTestId("info-depot-bikes");
  await expect(bikes).toHaveText("Bikes on the way: 0 / 4");
  await expect(page.getByTestId("info-depot-delivered")).toContainText(
    "Delivered last week",
  );
  // a full yard far from the storage: the next carrier takes a bike
  await expect
    .poll(
      async () => {
        await page.evaluate(
          ([c]) => window.__solarpunk!.setYardWood(c, 10),
          [cutter],
        );
        return bikes.textContent();
      },
      { timeout: 60_000 },
    )
    .toMatch(/^Bikes on the way: [1-4] \/ 4$/);
  expect(await buildingAt(page, storage)).toBe("WoodStorage");
  expect(errors).toEqual([]);
});
