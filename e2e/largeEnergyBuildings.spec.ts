import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

const buildings = [
  {
    type: "LargeWindTurbine",
    label: "Large wind turbine",
    tile: { q: -2, r: -2 },
  },
  {
    type: "GeothermalPowerPlant",
    label: "Geothermal power plant",
    tile: { q: 0, r: 0 },
  },
] as const;

test("a large wind turbine needs distance 6 to the next one", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => {
    window.__solarpunk?.unlockAll();
    window.__solarpunk?.addResources({ steel: 400, concrete: 800 });
  });
  await selectBuilding(page, "Energy", "Large wind turbine");
  await expect(
    page
      .getByTestId("building-details")
      .getByTestId("details-turbine-distance"),
  ).toHaveText("At least 6 tiles from the next large wind turbine");
  await page.keyboard.press("Escape");

  const clickTile = async (tile: { q: number; r: number }) => {
    await page.evaluate((c) => window.__solarpunk?.setCameraTarget(c), tile);
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Energy", "Large wind turbine");
    const { x, y } = await tilePosition(page, tile);
    await page.mouse.move(x + 2, y, { steps: 5 });
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
  };
  const first = { q: -2, r: -2 };
  const tooClose = { q: -2, r: 3 }; // distance 5
  const allowed = { q: -2, r: 4 }; // distance 6
  await expect(async () => {
    if ((await buildingAt(page, first)) === "LargeWindTurbine") return;
    await clickTile(first);
    await expect
      .poll(() => buildingAt(page, first), { timeout: 8000 })
      .toBe("LargeWindTurbine");
  }).toPass({ timeout: 90_000 });
  await clickTile(tooClose);
  await expect(async () => {
    if ((await buildingAt(page, allowed)) === "LargeWindTurbine") return;
    await clickTile(allowed);
    await expect
      .poll(() => buildingAt(page, allowed), { timeout: 8000 })
      .toBe("LargeWindTurbine");
  }).toPass({ timeout: 90_000 });
  expect(await buildingAt(page, tooClose)).not.toBe("LargeWindTurbine");
});

for (const { type, label, tile } of buildings) {
  test(`the ${label.toLowerCase()} is built through the menu and raises the energy produced`, async ({
    page,
  }) => {
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await page.evaluate(() => {
      window.__solarpunk?.unlockAll();
      window.__solarpunk?.addResources({ steel: 200, concrete: 400 });
    });
    await openCategory(page, "Energy");
    // the fixed order of the menu: large wind turbine after the small one,
    // geothermal power plant after the solar meadow
    const names = await page
      .getByRole("button")
      .filter({ hasText: /turbine|Solar meadow|Geothermal/ })
      .allInnerTexts();
    const order = names.map((name) => name.split("\n")[0]);
    const after = type === "LargeWindTurbine" ? "Wind turbine" : "Solar meadow";
    const afterIndex = order.findIndex((name) => name.startsWith(after));
    expect(afterIndex).toBeGreaterThanOrEqual(0);
    expect(order.findIndex((name) => name.startsWith(label))).toBeGreaterThan(
      afterIndex,
    );
    const before = (await page.evaluate(
      () => window.__solarpunk?.getHudState().energyProduced,
    )) as number;
    await page.evaluate((c) => window.__solarpunk?.setCameraTarget(c), tile);
    // a click can miss while the scene is still settling: select and click again
    await expect(async () => {
      if ((await buildingAt(page, tile)) === type) return;
      await page.keyboard.press("Escape");
      await selectBuilding(page, "Energy", label);
      const { x, y } = await tilePosition(page, tile);
      await page.mouse.move(x + 2, y, { steps: 5 });
      await page.mouse.move(x, y, { steps: 5 });
      // the click builds on the hovered footprint: wait until the ring shows
      await expect
        .poll(
          () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
          {
            timeout: 8000,
          },
        )
        .toBeGreaterThan(0);
      await page.mouse.click(x, y);
      await expect
        .poll(() => buildingAt(page, tile), { timeout: 8000 })
        .toBe(type);
    }).toPass({ timeout: 90_000 });
    await finishConstruction(page);
    await expect
      .poll(
        () =>
          page.evaluate(() => window.__solarpunk?.getHudState().energyProduced),
        { timeout: 30_000 },
      )
      .toBeGreaterThan(before);
  });
}
