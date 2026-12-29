import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

// center of the seven tiles, below the HUD and between the side panels
const center = { q: 0, r: -2 };

const info = (page: Page) => page.getByTestId("building-info");

async function prepare(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ concrete: 2500, steel: 800 });
    hooks.setCameraTarget(c);
  }, center);
  await selectBuilding(page, "Residential", "Skyscraper");
  await expect(page.getByTestId("details-home-demand")).toBeVisible();
  await page.getByRole("button", { name: "Hide building details" }).click();
}

const isBuilt = async (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate((c) => window.__solarpunk?.getBuildingType(c), center),
      { timeout: 5_000 },
    )
    .toBe("Skyscraper");

test.describe("skyscraper before concrete and steel", () => {
  test.use({ unlockAll: false });

  test("the menu locks it with the concrete plant and the steelworks as reason", async ({
    page,
  }) => {
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await expect(async () => {
      await openCategory(page, "Residential");
      await expect(
        page.getByTestId("build-lock-reason-Skyscraper"),
      ).toContainText("steelworks", { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    await expect(
      page.getByTestId("build-lock-reason-Skyscraper"),
    ).toContainText("concrete plant");
  });
});

test("a skyscraper is built through the menu by mouse", async ({ page }) => {
  test.setTimeout(120_000);
  await prepare(page);
  await expect(async () => {
    const { x, y } = await tilePosition(page, center);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await isBuilt(page);
  }).toPass({ timeout: 60_000 });
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("a skyscraper is built through the menu by touch", async ({ page }) => {
    test.setTimeout(120_000);
    await prepare(page);
    await expect(async () => {
      await page.waitForTimeout(500);
      const { x, y } = await tilePosition(page, center);
      await page.touchscreen.tap(x, y);
      await isBuilt(page);
    }).toPass({ timeout: 90_000 });
  });
});

test("the panel of a finished skyscraper shows its 1,000 places and its electricity and fits a phone", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ concrete: 2500, steel: 800 });
    hooks.setCameraTarget(c);
    hooks.addConstructionSite("Skyscraper", c);
    hooks.showSettlers(0);
  }, center);
  await finishConstruction(page);
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), center);
    const { x, y } = await tilePosition(page, center);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info(page)).toContainText("Skyscraper", { timeout: 5_000 });
    await expect(info(page).getByTestId("info-residents-count")).toHaveText(
      /^\d+ \/ 1,?000$/,
      { timeout: 5_000 },
    );
    await expect(info(page).getByTestId("info-electricity")).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 120_000 });
  const overflow = await info(page).evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
