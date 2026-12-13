import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { GRID_RADIUS, getRiverCourse } from "../src/engine/board";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  openDropdown,
  selectBuilding,
  tilePosition,
} from "./helpers";

const hudState = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getHudState());

const populationCenter = async (page: Page) => {
  const box = (await page.getByTestId("hud-population-button").boundingBox())!;
  return box.x + box.width / 2;
};

async function start(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("hud")).toBeVisible();
}

test("Population stays centered across weekly ticks and when a warning appears", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await start(page);
  // the missing wood storage is already a warning
  await expect(page.getByTestId("status-wood")).toContainText("warning");
  // the HUD settles once the first entries have rendered
  await expect
    .poll(async () => Math.abs((await populationCenter(page)) - 640), {
      timeout: 15000,
    })
    .toBeLessThan(1);
  const center = await populationCenter(page);
  const { week } = await hudState(page);
  await expect
    .poll(async () => (await hudState(page)).week, { timeout: 30000 })
    .toBeGreaterThanOrEqual(week + 2);
  expect(await populationCenter(page)).toBeCloseTo(center, 1);
  // the wood storage removes that warning
  await grantWood(page);
  await expect(page.getByTestId("status-wood")).not.toContainText("warning", {
    timeout: 30000,
  });
  expect(await populationCenter(page)).toBeCloseTo(center, 1);
  // a sawmill without energy adds the energy entry with a warning
  const origin = { q: 0, r: 0 };
  await expect(async () => {
    if ((await buildingAt(page, origin)) === "Sawmill") return;
    // the weekly ticks of a slow runner use up the wood meanwhile
    await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
    // clears a blueprint left over from the last try, which would be toggled off
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Production", "Sawmill");
    const { x, y } = await tilePosition(page, origin);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect
      .poll(() => buildingAt(page, origin), { timeout: 8000 })
      .toBe("Sawmill");
  }).toPass({ timeout: 90000 });
  await finishConstruction(page);
  await expect(page.getByTestId("status-energy")).toContainText("warning");
  expect(await populationCenter(page)).toBeCloseTo(center, 1);
});

test("the dropdowns show the values of the game", async ({ page }) => {
  await start(page);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk!.addResources({ food: 50 }));

  const food = await openDropdown(page, "food");
  await expect(async () => {
    const resources = await page.evaluate(() =>
      window.__solarpunk!.getResources(),
    );
    await expect(food.getByTestId("row-Stock")).toContainText(
      `${Math.floor(resources.food)} /`,
    );
  }).toPass();
  await expect(food.getByTestId("row-Balance")).toContainText("/ wk");
  await page.keyboard.press("Escape");
  await expect(food).toHaveCount(0);

  const wood = await openDropdown(page, "wood");
  await expect(async () => {
    const resources = await page.evaluate(() =>
      window.__solarpunk!.getResources(),
    );
    await expect(wood.getByTestId("row-Stock")).toContainText(
      `${Math.floor(resources.wood)} /`,
    );
  }).toPass();
  await page.keyboard.press("Escape");

  // energy: produced and used of the last week
  const river = getRiverCourse(GRID_RADIUS)[10];
  await page.evaluate((c) => window.__solarpunk!.addHydroPowerPlant(c), river);
  await finishConstruction(page);
  const energy = await openDropdown(page, "energy");
  await expect(async () => {
    const { energyProduced, energyUsed } = await hudState(page);
    expect(energyProduced).toBeGreaterThan(0);
    await expect(energy.getByTestId("row-Produced")).toContainText(
      String(Math.floor(energyProduced)),
    );
    await expect(energy.getByTestId("row-Used")).toContainText(
      String(Math.floor(energyUsed)),
    );
  }).toPass();
  await page.keyboard.press("Escape");

  // after two completed weeks the change since the previous week is shown
  await expect
    .poll(async () => (await hudState(page)).previousWeek !== undefined, {
      timeout: 30000,
    })
    .toBe(true);
  const food2 = await openDropdown(page, "food");
  await expect(food2.getByTestId("row-Change")).toContainText(/▲|▼|±0/);
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true });

  test("the HUD fits next to the satisfaction badge and every dropdown opens by tap and by keyboard", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await start(page);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    const hud = (await page.getByTestId("hud").boundingBox())!;
    const badge = (await page.getByTestId("satisfaction-badge").boundingBox())!;
    expect(hud.x + hud.width).toBeLessThanOrEqual(badge.x);
    // the badge sits in the corner and nothing is left of it but the HUD
    expect(badge.x + badge.width).toBeGreaterThan(375 - 16);
    await expect(page.getByTestId("statistics-button")).toHaveCount(0);
    for (const id of [
      "workers",
      "population",
      "food",
      "wood",
      "more",
      "date",
    ] as const) {
      const button = page.getByTestId(`hud-${id}-button`);
      // the HUD can shift between measuring and tapping: measure again on every try
      await expect(async () => {
        const box = (await button.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(375);
        await page.touchscreen.tap(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
        await expect(button).toHaveAttribute("aria-expanded", "true", {
          timeout: 2000,
        });
      }).toPass({ timeout: 20_000 });
      await expect(page.getByTestId(`hud-${id}`)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await button.focus();
      await page.keyboard.press("Enter");
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await expect(button).toHaveAttribute("aria-expanded", "false");
    }
  });
});
