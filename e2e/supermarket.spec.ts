import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  selectBuilding,
  expectStock,
  tilePosition,
} from "./helpers";

const origin = { q: 0, r: 0 };

async function setup(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
}

test("the details panel of the supermarket shows 100 food of storage", async ({
  page,
}) => {
  await setup(page);
  await selectBuilding(page, "Supplies", "Supermarket");
  const panel = page.getByTestId("building-details");
  await expect(panel).toContainText("Supermarket");
  await expect(panel).toContainText(
    "Keeps up to 100 food in stock as a reserve against bad harvests",
  );
  await expect(
    panel.getByTestId("details-storage").getByTestId("detail-food"),
  ).toHaveText(/100$/);
});

test("a supermarket is a market hall on grass within the model budget and adds food capacity", async ({
  page,
}) => {
  await setup(page);
  // the settlers camp stores 4 food
  await expectStock(page, "food", /\/ 4$/);
  await selectBuilding(page, "Supplies", "Supermarket");
  // a click can miss while the map moves on a slow runner, so click again until it builds
  await expect(async () => {
    if ((await buildingAt(page, origin)) !== "Supermarket") {
      const { x, y } = await tilePosition(page, origin);
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.click(x, y);
    }
    expect(await buildingAt(page, origin)).toBe("Supermarket");
  }).toPass({ timeout: 30000 });
  // bare soil and no model while it is built, no capacity yet
  expect(
    await page.evaluate((c) => window.__solarpunk?.getTileMaterial(c), origin),
  ).toBe("soil");
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), origin),
  ).toBe(0);
  // the supermarket replaced the camp on the origin tile
  await expectStock(page, "food", /\/ 0$/);
  await finishConstruction(page);
  // the forecourt is part of the model, the tile is meadow
  expect(
    await page.evaluate((c) => window.__solarpunk?.getTileMaterial(c), origin),
  ).toBe("meadow");
  await expect
    .poll(() =>
      page.evaluate((c) => window.__solarpunk?.getModelCount(c), origin),
    )
    .toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    origin,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(1000);
  await expectStock(page, "food", /\/ 100$/);
});
