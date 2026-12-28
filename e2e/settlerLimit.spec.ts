import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { keepFed, seedRandom } from "./helpers";

const getSettlers = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlers());

test("with 1,200 residents 1,000 figures are shown, a resident without one can be selected", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await seedRandom(page, 2);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
  await keepFed(page);
  await page.evaluate(() => window.__solarpunk!.addResidents(1198));
  // the roster grows with the next weekly tick
  await expect
    .poll(async () => (await getSettlers(page)).length, { timeout: 120_000 })
    .toBe(1000);
  await expect(page.getByTestId("status-population")).toContainText("1200");

  // a resident without a figure (the IDs of the roster are consecutive)
  const shown = new Set((await getSettlers(page)).map(({ id }) => id));
  const lonely = Array.from({ length: 1200 }, (_, i) => i + 1).find(
    (id) => !shown.has(id),
  )!;
  await page.evaluate((id) => window.__solarpunk!.selectSettler(id), lonely);
  await expect(page.getByTestId("settler-profile")).toBeVisible();
  // the resident gets a figure at once, with the marker and the preview
  await expect
    .poll(async () => (await getSettlers(page)).some((s) => s.id === lonely))
    .toBe(true);
  expect((await getSettlers(page)).length).toBe(1000);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getSettlerMarker()))
    .toEqual({ id: lonely, visible: true });
  await expect(page.getByTestId("settler-preview")).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(() => window.__solarpunk!.getPreviewStats().views),
    )
    .toBeGreaterThan(0);
});
