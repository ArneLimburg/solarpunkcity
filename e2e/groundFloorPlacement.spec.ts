import { test, expect } from "./fixtures";
import {
  buildingAt,
  buildingLabel,
  categoryLabel,
  finishConstruction,
  grantWood,
  keepFed,
  selectBuilding,
  tilePosition,
} from "./helpers";

const highRise = { q: 2, r: -1 };
// the wing with the tile index 5 is the tile south-east of the center
const wing = { q: highRise.q, r: highRise.r + 1 };

test("a supermarket tapped onto an outer tile of a high-rise is ordered for this wing", async ({
  page,
}) => {
  test.slow();
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await keepFed(page);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ planks: 200, concrete: 200, steel: 50 });
    hooks.addConstructionSite("HighRise", c);
    hooks.showSettlers(0);
  }, highRise);
  await finishConstruction(page);
  await selectBuilding(
    page,
    categoryLabel("SUPPLIES"),
    buildingLabel("Supermarket"),
  );
  const orders = () =>
    page.evaluate((c) => window.__solarpunk!.getFacilityOrders(c), highRise);
  await expect(async () => {
    if ((await orders()).length === 0) {
      const { x, y } = await tilePosition(page, wing);
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.click(x, y);
    }
    expect(await orders()).toEqual([{ facility: "Supermarket", tile: 5 }]);
  }).toPass({ timeout: 30_000 });
  expect(await buildingAt(page, highRise)).toBe("HighRise");
  expect(await buildingAt(page, wing)).toBe("HighRise");
});
