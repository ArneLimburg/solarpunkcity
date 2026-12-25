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
    // the order of the menu: large wind turbine after the small one,
    // geothermal power plant after the solar meadow
    const names = await page
      .getByRole("button")
      .filter({ hasText: /turbine|Solar meadow|Geothermal/ })
      .allInnerTexts();
    const order = names.map((name) => name.split("\n")[0]);
    const after = type === "LargeWindTurbine" ? "Wind turbine" : "Solar meadow";
    expect(order.findIndex((name) => name.startsWith(label))).toBe(
      order.findIndex((name) => name.startsWith(after)) + 1,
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
