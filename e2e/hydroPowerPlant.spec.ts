import { test, expect } from "./fixtures";
import { GRID_RADIUS, getRiverCourse } from "../src/engine/board";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

test("the menu offers the hydro power plant under Energy with its details", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await openCategory(page, "Energy");
  await expect(page.getByTestId("build-cost-HydroPowerPlant")).toHaveText(
    /20$/,
  );
  await selectBuilding(page, "Energy", "Hydro power plant");
  const details = page.getByTestId("building-details");
  const cost = details.getByTestId("details-cost");
  await expect(cost.getByTestId("detail-planks")).toContainText("20");
  await expect(cost.getByTestId("detail-concrete")).toContainText("60");
  await expect(cost.getByTestId("detail-wood")).toHaveCount(0);
  await expect(details.getByTestId("details-river-only")).toHaveText(
    "Can only be built on the river",
  );
  await expect(
    details.getByTestId("details-produces").getByTestId("detail-energy"),
  ).toHaveText(/10$/);
  // not buildable on a forest tile
  const forest = { q: -2, r: -2 };
  const { x, y } = await tilePosition(page, forest);
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.click(x, y);
  await page.waitForTimeout(500);
  expect(await buildingAt(page, forest)).toBe("Forest");
});

test("the HUD shows used / produced energy and the error style without power", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  const energy = page.getByTestId("status-energy");
  await expect(energy).toHaveCount(0);
  await selectBuilding(page, "Production", "Sawmill");
  const origin = { q: 0, r: 0 };
  const { x, y } = await tilePosition(page, origin);
  // a click can miss while the map moves on a slow runner, so click again until it builds
  await expect(async () => {
    if ((await buildingAt(page, origin)) !== "Sawmill") {
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.click(x, y);
    }
    expect(await buildingAt(page, origin)).toBe("Sawmill");
  }).toPass({ timeout: 30000 });
  await finishConstruction(page);
  const sawmillDetails = page.getByTestId("detail-energy");
  await expect(sawmillDetails.first()).toHaveText(/2$/);
  await expect(energy).toHaveText(/0warning$/);
  await expect(energy).toHaveClass(/error/);
  // a power plant next to the sawmill: energy only reaches connected buildings
  await page.evaluate(() => {
    window.__solarpunk?.setWeatherOverride({ sun: 1, wind: 1 });
    window.__solarpunk?.addSolarField({ q: 1, r: 0 });
  });
  await finishConstruction(page);
  // without the warning the entry may only be in the list behind the arrow
  await page.getByTestId("hud-more-button").click();
  const listed = page.getByTestId("hud-list-energy");
  await expect(listed).toContainText("2 / ");
  await expect(listed).not.toHaveClass(/error/);
});

test("the HUD energy is an error with a surplus in one network and a building without energy in another", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => {
    window.__solarpunk?.setWeatherOverride({ sun: 1, wind: 1 });
    // two separate networks, far apart
    window.__solarpunk?.addSolarField({ q: -4, r: 0 });
    window.__solarpunk?.addWaterworks({ q: 3, r: 0 });
  });
  await finishConstruction(page);
  // the weekly tick (1 s, slow on a loaded runner) has to report the situation first
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const s = window.__solarpunk?.getHudState();
          return s ? s.energyProduced - s.energyUsed : 0;
        }),
      { timeout: 30000 },
    )
    .toBeGreaterThan(0);
  const energy = page.getByTestId("status-energy");
  await expect(energy).toHaveClass(/error/, { timeout: 30000 });
  await expect(energy).toContainText("warning");
});

test("a hydro power plant shows its model and keeps the river water", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const course = getRiverCourse(GRID_RADIUS);
  // a bent and a straight part of the river
  const tiles = [course[4], course[10]];
  for (const tile of tiles) {
    expect(
      await page.evaluate((c) => window.__solarpunk?.getTileMaterial(c), tile),
    ).toBe("water");
    await page.evaluate((c) => window.__solarpunk?.addHydroPowerPlant(c), tile);
    expect(
      await page.evaluate((c) => window.__solarpunk?.getBuildingType(c), tile),
    ).toBe("HydroPowerPlant");
    expect(
      await page.evaluate((c) => window.__solarpunk?.getTileMaterial(c), tile),
    ).toBe("water");
    expect(
      await page.evaluate((c) => window.__solarpunk?.getModelCount(c), tile),
    ).toBe(1);
    const triangles = await page.evaluate(
      (c) => window.__solarpunk?.getModelTriangleCount(c),
      tile,
    );
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThan(1000);
  }
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});
