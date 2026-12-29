import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction, tilePosition } from "./helpers";

// center of the seven tiles, between the side panels
const center = { q: 0, r: -2 };

const info = (page: Page) => page.getByTestId("building-info");
const entry = (page: Page, facility: string) =>
  info(page).getByTestId(`extension-${facility}`);

test("a facility ordered through the panel of a skyscraper changes the count", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.setWeatherOverride({ sun: 1, wind: 1 });
    hooks.addResources({ concrete: 2000, steel: 400, planks: 400 });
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
    await expect(info(page)).toHaveAttribute(
      "data-center",
      `${center.q},${center.r}`,
      { timeout: 1_000 },
    );
  }).toPass({ timeout: 20_000 });
  const section = info(page).getByTestId("extension-ground-floor");
  await expect(section.getByTestId("extension-wings")).toHaveText("0 / 6");
  await entry(page, "Club").getByTestId("extension-start").click();
  await expect(section.getByTestId("extension-wings")).toHaveText("1 / 6");
  await finishConstruction(page);
  await expect(entry(page, "Club")).toHaveAttribute("data-state", "finished", {
    timeout: 30_000,
  });
  await expect(section.getByTestId("extension-wings")).toHaveText("1 / 6");
});
