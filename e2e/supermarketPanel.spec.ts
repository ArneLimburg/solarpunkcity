import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { keepFed, tilePosition } from "./helpers";

const supermarket = { q: 1, r: 0 };
const info = (page: Page) => page.getByTestId("building-info");

async function open(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  await page.evaluate(
    (coords) => window.__solarpunk?.addSupermarket(coords),
    supermarket,
  );
}

// taps the supermarket until its panel is open; a settler walking over the
// tile takes the tap, so every attempt taps another spot of the tile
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
    const [dx, dy] = spots[attempt++ % spots.length];
    const center = await tilePosition(page, supermarket);
    await page.mouse.move(center.x + dx, center.y + dy, { steps: 5 });
    await expect
      .poll(() => page.evaluate(() => window.__solarpunk?.getRingTile()), {
        timeout: 2_000,
      })
      .toEqual(supermarket);
    await page.mouse.click(center.x + dx, center.y + dy);
    await expect(info(page).getByTestId("info-supermarket")).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 90_000, intervals: [500, 1_000] });
}

test("the supermarket panel shows its customers and workers", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await open(page);
  // adults are free to work in the supermarket
  await expect(async () => {
    await page.evaluate(() => {
      const solar = window.__solarpunk!;
      solar.getSettlers().forEach(({ id }) => solar.setResidentAge(id, 30));
    });
    await openPanel(page);
    await expect(
      info(page).getByTestId("info-supermarket-customers"),
    ).toHaveText(/^[1-9]\d* of 1,500 residents$/, { timeout: 5_000 });
    await expect(info(page).getByTestId("info-supermarket-workers")).toHaveText(
      /^[1-9]\d* of [1-9]\d* workers$/,
      { timeout: 5_000 },
    );
  }).toPass({ timeout: 120_000, intervals: [1_000] });
  await expect(info(page).getByTestId("info-supermarket-unserved")).toHaveCount(
    0,
  );
});

test("without free workers the panel shows the residents that are not served", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await open(page);
  await openPanel(page);
  // children cannot work, so nobody staffs the supermarket
  await expect(async () => {
    await page.evaluate(() => {
      const solar = window.__solarpunk!;
      solar.getSettlers().forEach(({ id }) => solar.setResidentAge(id, 8));
    });
    await expect(
      info(page).getByTestId("info-supermarket-unserved"),
    ).toContainText(/not served: workers missing/, { timeout: 5_000 });
  }).toPass({ timeout: 120_000, intervals: [1_000] });
  await expect(info(page).getByTestId("info-supermarket-workers")).toHaveText(
    /^0 of [1-9]\d* workers$/,
  );
});
