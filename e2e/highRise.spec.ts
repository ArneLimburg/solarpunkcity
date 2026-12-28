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
const tiles = [
  center,
  { q: 1, r: -2 },
  { q: -1, r: -2 },
  { q: 0, r: -1 },
  { q: 0, r: -3 },
  { q: 1, r: -3 },
  { q: -1, r: -1 },
];

const info = (page: Page) => page.getByTestId("building-info");

test.describe("high-rise before concrete and steel", () => {
  test.use({ unlockAll: false });

  test("the menu locks it with the concrete plant and the steelworks as reason", async ({
    page,
  }) => {
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await expect(async () => {
      await openCategory(page, "Residential");
      await expect(
        page.getByTestId("build-lock-reason-HighRise"),
      ).toContainText("steelworks", { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByTestId("build-lock-reason-HighRise")).toContainText(
      "concrete plant",
    );
  });
});

test("a high-rise is built through the menu and its panel shows residents and electricity", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ concrete: 600, steel: 120 });
    hooks.setCameraTarget(c);
  }, center);

  await selectBuilding(page, "Residential", "High-rise");
  await expect(page.getByTestId("details-home-demand")).toBeVisible();
  await page.getByRole("button", { name: "Hide building details" }).click();
  await expect(async () => {
    const { x, y } = await tilePosition(page, center);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    expect(
      await page.evaluate(
        (c) => window.__solarpunk?.getBuildingType(c),
        center,
      ),
    ).toBe("HighRise");
  }).toPass({ timeout: 30_000 });

  await finishConstruction(page);
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, center);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info(page)).toContainText("High-rise", { timeout: 5_000 });
    await expect(info(page).getByTestId("info-residents-count")).toHaveText(
      /^\d+ \/ 300$/,
      { timeout: 5_000 },
    );
    await expect(info(page).getByTestId("info-electricity")).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 120_000 });
});

test("a high-rise shows its blueprint, then the model, and every tile opens its panel", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ concrete: 600, steel: 120 });
    hooks.setCameraTarget(c);
    hooks.addConstructionSite("HighRise", c);
  }, center);

  // the site shows the blueprint and no finished model
  await expect
    .poll(
      () => page.evaluate((c) => window.__solarpunk?.getSiteFill(c), center),
      { timeout: 30_000 },
    )
    .toBeDefined();
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), center),
  ).toBe(0);

  // the finished model replaces the blueprint
  await finishConstruction(page);
  await expect
    .poll(() =>
      page.evaluate((c) => window.__solarpunk?.getSiteFill(c), center),
    )
    .toBeUndefined();
  await expect
    .poll(() =>
      page.evaluate((c) => window.__solarpunk?.getModelCount(c), center),
    )
    .toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    center,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(4000);

  // tapping any of the seven tiles opens the panel of the high-rise
  for (const tile of tiles) {
    await expect(async () => {
      await page.keyboard.press("Escape");
      const { x, y } = await tilePosition(page, tile);
      await page.mouse.move(x, y);
      await page.mouse.click(x, y);
      await expect(info(page)).toContainText("High-rise", { timeout: 5_000 });
      await expect(info(page).getByTestId("info-center")).toHaveText("0, -2", {
        timeout: 5_000,
      });
    }).toPass({ timeout: 60_000 });
  }
  expect(errors).toEqual([]);
});
