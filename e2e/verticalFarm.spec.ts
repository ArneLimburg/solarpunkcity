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

test.describe("vertical farm before its resources", () => {
  test.use({ unlockAll: false });

  test("the menu locks it and names the producers of what is missing", async ({
    page,
  }) => {
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await expect(async () => {
      await openCategory(page, "Supplies");
      await expect(
        page.getByTestId("build-lock-reason-VerticalFarm"),
      ).toContainText("steelworks", { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    for (const producer of ["a well", "a concrete plant", "a power plant"]) {
      await expect(
        page.getByTestId("build-lock-reason-VerticalFarm"),
      ).toContainText(producer);
    }
  });
});

test("a vertical farm is built through the menu and its panel shows the last week", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ concrete: 600, steel: 300 });
    hooks.setCameraTarget(c);
  }, center);

  await selectBuilding(page, "Supplies", "Vertical farm");
  await expect(page.getByTestId("building-details")).toContainText(
    "only uses what the missing food needs",
  );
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
    ).toBe("VerticalFarm");
  }).toPass({ timeout: 30_000 });

  await finishConstruction(page);
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, center);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info(page)).toContainText("Vertical farm", { timeout: 5_000 });
    await expect(info(page).getByTestId("info-workers")).toHaveText(
      /^Workers \d+ \/ 20$/,
      { timeout: 5_000 },
    );
    await expect(info(page).getByTestId("info-farm-food")).toHaveText(
      /^Food [\d.]+ \/ 300$/,
      { timeout: 5_000 },
    );
    await expect(info(page).getByTestId("info-farm-energy")).toHaveText(
      /^Electricity [\d.]+ \/ 300$/,
      { timeout: 5_000 },
    );
    await expect(info(page).getByTestId("info-farm-water")).toHaveText(
      /^Water [\d.]+ \/ 20$/,
      { timeout: 5_000 },
    );
  }).toPass({ timeout: 120_000 });
  // the panel does not scroll sideways on a phone
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(async () => {
    expect(
      await info(page).evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
  }).toPass({ timeout: 10_000 });
});

test("a vertical farm shows its blueprint, then the model, and every tile opens its panel", async ({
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
    hooks.addResources({ concrete: 600, steel: 300 });
    hooks.setCameraTarget(c);
    hooks.addConstructionSite("VerticalFarm", c);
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
  expect(triangles).toBeLessThanOrEqual(7000);

  // tapping any of the seven tiles opens the panel of the vertical farm
  for (const tile of tiles) {
    await expect(async () => {
      await page.keyboard.press("Escape");
      const { x, y } = await tilePosition(page, tile);
      await page.mouse.move(x, y);
      await page.mouse.click(x, y);
      await expect(info(page)).toContainText("Vertical farm", {
        timeout: 5_000,
      });
      await expect(info(page).getByTestId("info-center")).toHaveText("0, -2", {
        timeout: 5_000,
      });
    }).toPass({ timeout: 60_000 });
  }
  expect(errors).toEqual([]);
});
