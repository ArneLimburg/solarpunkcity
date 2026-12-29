import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction, tilePosition } from "./helpers";

// westernmost tile of the triangle, between the side panels
const center = { q: 0, r: -2 };
const THREE = ["Club", "Cinema", "RetroArcade"];

const info = (page: Page) => page.getByTestId("building-info");
const entry = (page: Page, facility: string) =>
  info(page).getByTestId(`extension-${facility}`);
const unused = (page: Page) =>
  info(page).locator('[data-testid^="extension-"][data-state="none"]');

// finished residential tower; the figures are hidden so that none takes a click
async function setUp(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.setWeatherOverride({ sun: 1, wind: 1 });
    hooks.addResources({ concrete: 600, steel: 120, planks: 400 });
    hooks.setCameraTarget(c);
    hooks.addResidentialTower(c, "down");
    hooks.showSettlers(0);
  }, center);
}

async function select(page: Page) {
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

test("with three facilities none is offered and the panel says the ground floor is full; after a removal the unused types appear again", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await setUp(page);
  await page.evaluate(
    ([c, facilities]) => {
      for (const facility of facilities) {
        window.__solarpunk!.startExtension(c, facility as "Club");
      }
    },
    [center, THREE] as const,
  );
  await finishConstruction(page);
  await select(page);
  const section = info(page).getByTestId("extension-ground-floor");
  for (const facility of THREE) {
    await expect(entry(page, facility)).toHaveAttribute(
      "data-state",
      "finished",
      { timeout: 60_000 },
    );
  }
  await expect(section.getByTestId("extension-wings")).toHaveText("3 / 3");
  await expect(section.getByTestId("extension-full")).toBeVisible();
  await expect(unused(page)).toHaveCount(0);

  await entry(page, "Club").getByTestId("extension-remove").click();
  const dialog = page.getByTestId("demolish-dialog");
  await dialog.getByTestId("demolish-confirm").click();
  await expect(dialog).toHaveCount(0);
  await expect(section.getByTestId("extension-wings")).toHaveText("2 / 3");
  await expect(section.getByTestId("extension-full")).toHaveCount(0);
  await expect(entry(page, "Club")).toHaveAttribute("data-state", "none");
  // the types that are not used yet are offered again
  await expect(unused(page)).toHaveCount(4);
});

test("the panel of a residential tower does not scroll sideways on a phone and reaches the last entry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await setUp(page);
  await select(page);
  const last = entry(page, "Cinema").getByTestId("extension-start");
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeVisible();
  const overflow = await info(page).evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
