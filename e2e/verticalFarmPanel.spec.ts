import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction, tilePosition } from "./helpers";

// center of the seven tiles, between the side panels
const center = { q: 0, r: -2 };

const info = (page: Page) => page.getByTestId("building-info");

async function openPanel(page: Page) {
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), center);
    const { x, y } = await tilePosition(page, center);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info(page)).toHaveAttribute(
      "data-center",
      `${center.q},${center.r}`,
      { timeout: 1_000 },
    );
  }).toPass({ timeout: 20_000 });
}

test("the extra floors ordered through the panel of a vertical farm double the maximums", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.setWeatherOverride({ sun: 1, wind: 1 });
    hooks.addResources({
      planks: 2000,
      steel: 2000,
      concrete: 5000,
      labor: 100000,
    });
    hooks.setCameraTarget(c);
    hooks.addConstructionSite("VerticalFarm", c);
    hooks.showSettlers(0);
  }, center);
  await finishConstruction(page);
  await openPanel(page);
  const entry = info(page).getByTestId("extension-ExtraFloors");
  await expect(entry.getByTestId("extension-name")).toHaveText(
    "10 more floors",
  );
  await expect(entry.getByTestId("extension-cost")).toBeVisible();
  await expect(entry.getByTestId("extension-effect")).toContainText(
    "300 → 600",
  );
  // the panel fits the phone without scrolling sideways
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await entry.getByTestId("extension-start").click();
  await expect(entry).toHaveAttribute("data-state", "building");
  await finishConstruction(page);
  await expect(entry).toHaveAttribute("data-state", "finished", {
    timeout: 30_000,
  });
  await expect(info(page).getByTestId("info-farm-food")).toContainText(
    "/ 600",
    { timeout: 30_000 },
  );
});
