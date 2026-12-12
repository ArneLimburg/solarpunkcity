import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

async function setup(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
}

async function buildAt(
  page: Page,
  label: string,
  type: string,
  coords: { q: number; r: number },
) {
  // a free tile reports "Forest", so compare with the wanted type
  const built = async () => (await buildingAt(page, coords)) === type;
  // a click can miss while the scene is still settling: select and click again
  await expect(async () => {
    if (await built()) return;
    // clears the selection of the last try, which selecting again would toggle off
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Production", label);
    const { x, y } = await tilePosition(page, coords);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect.poll(built, { timeout: 8000 }).toBe(true);
  }).toPass({ timeout: 90_000 });
}

test.describe("locked production buildings", () => {
  test.use({ unlockAll: false });

  test("show what they need and the HUD hides the new resources", async ({
    page,
  }) => {
    await setup(page);
    // a click can miss while the page is still settling: open until the list is
    // there and shows the lock reasons
    await expect(async () => {
      await openCategory(page, "Production");
      await expect(
        page.getByRole("button", { name: "Well", exact: true }),
      ).toBeVisible({ timeout: 2000 });
      // a well needs only wood and labor
      await expect(page.getByTestId("build-lock-Well")).toHaveCount(0, {
        timeout: 2000,
      });
      await expect(page.getByTestId("build-lock-reason-Quarry")).toContainText(
        "sawmill",
        { timeout: 2000 },
      );
      await expect(
        page.getByTestId("build-lock-reason-ConcretePlant"),
      ).toContainText("quarry", { timeout: 2000 });
      await expect(
        page.getByTestId("build-lock-reason-Waterworks"),
      ).toContainText("sawmill", { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    for (const name of ["water", "stone", "concrete"]) {
      await expect(page.getByTestId(`status-${name}`)).toHaveCount(0);
    }
  });
});

test("a well, a quarry and a concrete plant are built through the menu and the HUD shows water and stone", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  const well = { q: 1, r: 0 };
  const quarry = { q: -1, r: 0 };
  const plant = { q: 0, r: 1 };
  await buildAt(page, "Well", "Well", well);
  await buildAt(page, "Quarry", "Quarry", quarry);
  await buildAt(page, "Concrete plant", "ConcretePlant", plant);
  await finishConstruction(page);
  await expect(page.getByTestId("status-stone")).toHaveText(/\d+ \/ 100$/);
  await expect(page.getByTestId("status-concrete")).toHaveText(/\d+ \/ 100$/);
  await expect(page.getByTestId("status-water")).toHaveText(/\d+ \/ \d+$/);
  const stone = page.getByTestId("hud-stone-button");
  await stone.click();
  await expect(page.getByTestId("hud-stone")).toContainText("Stock");
  // close the stone dropdown, its panel covers the water button
  await stone.click();
  await expect(page.getByTestId("hud-stone")).toHaveCount(0);
  const water = page.getByTestId("hud-water-button");
  await water.click();
  await expect(
    page.getByTestId("hud-water").getByTestId("row-Used"),
  ).toBeVisible();
});

test("the details panel lists water, stone and concrete", async ({ page }) => {
  await setup(page);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await selectBuilding(page, "Production", "Concrete plant");
  const panel = page.getByTestId("building-details");
  await expect(
    panel.getByTestId("details-produces").getByTestId("detail-concrete"),
  ).toBeVisible();
  const consumes = panel.getByTestId("details-consumes");
  await expect(consumes.getByTestId("detail-stone")).toBeVisible();
  await expect(consumes.getByTestId("detail-water")).toBeVisible();
});
