import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  stockText,
  selectBuilding,
  tilePosition,
} from "./helpers";

const origin = { q: 0, r: 0 };

async function setup(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
}

async function buildAtOrigin(page: Page, category: string, label: string) {
  const before = await buildingAt(page, origin);
  const built = async () => (await buildingAt(page, origin)) !== before;
  // a click can miss while the scene is still settling, and a single action can
  // take seconds on a loaded runner: select and click again with enough time
  await expect(async () => {
    if (await built()) return;
    // clears the selection of the last try, which selecting again would toggle off
    await page.keyboard.press("Escape");
    await selectBuilding(page, category, label);
    const { x, y } = await tilePosition(page, origin);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect.poll(built, { timeout: 8000 }).toBe(true);
  }).toPass({ timeout: 90_000 });
}

const planks = (page: Page) => page.getByTestId("status-planks");

test("planks are hidden in the HUD while there is no plank capacity", async ({
  page,
}) => {
  await setup(page);
  await expect(page.getByTestId("status-wood")).toBeVisible();
  await expect(planks(page)).toHaveCount(0);
});

test("a sawmill is an open saw shed on bare ground within the model budget", async ({
  page,
}) => {
  await setup(page);
  await buildAtOrigin(page, "Production", "Sawmill");
  await expect.poll(() => buildingAt(page, origin)).toBe("Sawmill");
  // bare soil and no model while it is built
  expect(
    await page.evaluate((c) => window.__solarpunk?.getTileMaterial(c), origin),
  ).toBe("soil");
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), origin),
  ).toBe(0);
  await finishConstruction(page);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getTileMaterial(c), origin),
  ).toBe("earth");
  await expect
    .poll(
      () => page.evaluate((c) => window.__solarpunk?.getModelCount(c), origin),
      { timeout: 20_000 },
    )
    .toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    origin,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(1000);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getTreeCount(c), origin),
  ).toBe(0);
});

test("the HUD shows planks after wood only with plank capacity and More does not list them", async ({
  page,
}) => {
  await setup(page);
  await buildAtOrigin(page, "Production", "Sawmill");
  await expect.poll(() => buildingAt(page, origin)).toBe("Sawmill");
  // finish again until the HUD shows the capacity: a slow runner may tick between
  await expect(async () => {
    await finishConstruction(page);
    await expect
      .poll(() => stockText(page, "planks"), { timeout: 3000 })
      .toMatch(/\/ 20$/);
  }).toPass({ timeout: 30_000 });
  // directly after the wood entry
  const names = await page
    .getByTestId("hud")
    .locator("[data-testid^='status-']")
    .evaluateAll((entries) =>
      entries.map((entry) => entry.getAttribute("data-testid")),
    );
  expect(names.indexOf("status-planks")).toBe(names.indexOf("status-wood") + 1);
  await page.evaluate(() => window.__solarpunk?.addResources({ planks: 5 }));
  await expect.poll(() => stockText(page, "planks")).toMatch(/\/ 20$/);
  // the list holds no stock rows of wood and planks, they have their own entries
  const hud = page.getByTestId("hud");
  await expect(hud.getByTestId("row-planks")).toHaveCount(0);
  await expect(hud.getByTestId("row-wood")).toHaveCount(0);
});
