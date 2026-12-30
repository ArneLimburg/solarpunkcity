import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  installClockWithNativeFrames,
  tilePosition,
} from "./helpers";

const WELL = { q: 1, r: 0 };
const info = (page: Page) => page.getByTestId("building-info");
const view = (page: Page) => page.getByTestId("statistics-view");

// a well that has been neglected for five yearly needs
async function start(page: Page) {
  // no weekly tick: free workers would work off the arrears
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((well) => window.__solarpunk!.addWell(well), WELL);
  await finishConstruction(page);
  await neglect(page);
}

// free workers work off the arrears during the weekly ticks: neglect again
async function neglect(page: Page) {
  await page.evaluate(
    (well) => window.__solarpunk!.neglectBuilding(well, 5),
    WELL,
  );
}

// taps the well until its panel is open; a settler walking over the tile takes
// the tap, so every attempt taps another spot of the tile
async function openPanel(page: Page) {
  const spots = [
    [0, 0],
    [-12, 0],
    [12, 0],
    [0, -10],
    [0, 10],
  ];
  let attempt = 0;
  await expect(async () => {
    await page.keyboard.press("Escape");
    await neglect(page);
    const [dx, dy] = spots[attempt++ % spots.length];
    const tile = await tilePosition(page, WELL);
    await page.mouse.move(tile.x + dx, tile.y + dy, { steps: 5 });
    await page.mouse.click(tile.x + dx, tile.y + dy);
    await expect(info(page).getByTestId("info-condition")).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 90_000, intervals: [500, 1_000] });
}

test("a neglected building shows its condition and is marked on the map", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await start(page);
  await openPanel(page);
  await expect(info(page).getByTestId("info-condition")).toContainText(
    /Condition: \d+%/,
  );
  await expect(info(page).getByTestId("info-condition-missing")).toContainText(
    "Workers for maintenance are missing",
  );
  await page.keyboard.press("Escape");

  await neglect(page);
  await page.getByTestId("satisfaction-badge").click();
  await view(page).getByTestId("detail-construction").click();
  const section = view(page).getByTestId("statistics-condition");
  await expect(section.getByTestId("condition-neglected")).toHaveText("1");
  await expect(section.getByTestId("condition-average")).toContainText("%");
  await section.getByTestId("show-neglected").click();
  await expect
    .poll(() =>
      page.evaluate(() => window.__solarpunk!.getHighlightStats().centers),
    )
    .toEqual([WELL]);
});

test("the condition fits the panel on a phone", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 780 });
  await start(page);
  await openPanel(page);
  const panel = info(page);
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
});
