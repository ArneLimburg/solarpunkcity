import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  openCategory,
  selectBuilding,
  expectStock,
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
    await selectBuilding(
      page,
      label === "Well" ? "Supplies" : "Materials",
      label,
    );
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
      await openCategory(page, "Supplies");
      await expect(
        page.getByRole("button", { name: "Well", exact: true }),
      ).toBeVisible({ timeout: 2000 });
      // a well needs only wood and labor
      await expect(page.getByTestId("build-lock-Well")).toHaveCount(0, {
        timeout: 2000,
      });
      await expect(
        page.getByTestId("build-lock-reason-Waterworks"),
      ).toContainText("sawmill", { timeout: 2000 });
      await openCategory(page, "Materials");
      await expect(page.getByTestId("build-lock-reason-Quarry")).toContainText(
        "sawmill",
        { timeout: 2000 },
      );
      await expect(
        page.getByTestId("build-lock-reason-ConcretePlant"),
      ).toContainText("quarry", { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    for (const name of ["water", "stone", "concrete"]) {
      await expect(page.getByTestId(`status-${name}`)).toHaveCount(0);
    }
  });
});

test("a well, a quarry and a concrete plant are built through the menu and the HUD shows water and stone", async ({
  page,
}) => {
  // three builds with retries and two HUD panels can take long under load
  test.setTimeout(360_000);
  await setup(page);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  const well = { q: 1, r: 0 };
  // the quarry stands in the first mountain row behind the edge
  const quarry = { q: 12, r: -31 };
  const plant = { q: 0, r: 1 };
  await buildAt(page, "Well", "Well", well);
  const lookAt = async (tile: { q: number; r: number }) => {
    await page.evaluate(
      (coords) => window.__solarpunk!.setCameraTarget(coords),
      tile,
    );
    await expect
      .poll(async () => {
        const target = await page.evaluate(() =>
          window.__solarpunk!.getCameraTarget(),
        );
        return Math.hypot(
          target.x - Math.sqrt(3) * (tile.q + tile.r / 2),
          target.z - 1.5 * tile.r,
        );
      })
      .toBeLessThan(1);
  };
  await lookAt(quarry);
  await buildAt(page, "Quarry", "Quarry", quarry);
  await lookAt(plant);
  await buildAt(page, "Concrete plant", "ConcretePlant", plant);
  await finishConstruction(page);
  await expectStock(page, "stone", /\/ 100$/);
  await expectStock(page, "concrete", /\/ 100$/);
  // the HUD buttons move with every tick, so the stability check of a real
  // click may never pass: dispatch the click events instead
  const clickHud = async (testId: string) =>
    page.getByTestId(testId).dispatchEvent("click");
  const stonePanel = page.getByTestId("hud-stone");
  await expect(async () => {
    if ((await stonePanel.count()) === 0) await clickHud("hud-stone-button");
    await expect(stonePanel).toContainText("Stock", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  // close the stone dropdown, its panel covers the water button
  await page.keyboard.press("Escape");
  await expect(stonePanel).toHaveCount(0);
  const waterPanel = page.getByTestId("hud-water");
  await expect(async () => {
    if ((await waterPanel.count()) === 0) {
      if ((await page.getByTestId("hud-water-button").count()) > 0)
        await clickHud("hud-water-button");
      else {
        if ((await page.getByTestId("hud-list-water").count()) === 0)
          await clickHud("hud-more-button");
        await clickHud("hud-list-water");
      }
    }
    await expect(waterPanel.getByTestId("row-Used")).toBeVisible({
      timeout: 1000,
    });
  }).toPass({ timeout: 60_000 });
});

test("the details panel lists water, stone and concrete", async ({ page }) => {
  await setup(page);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await selectBuilding(page, "Materials", "Concrete plant");
  const panel = page.getByTestId("building-details");
  await expect(
    panel.getByTestId("details-produces").getByTestId("detail-concrete"),
  ).toBeVisible();
  const consumes = panel.getByTestId("details-consumes");
  await expect(consumes.getByTestId("detail-stone")).toBeVisible();
  await expect(consumes.getByTestId("detail-water")).toBeVisible();
});
