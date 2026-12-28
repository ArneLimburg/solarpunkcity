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
  // more residents than figures (some residents may leave with the weekly ticks)
  await expect
    .poll(
      async () =>
        +(
          (await page.getByTestId("status-population").textContent())?.replace(
            /\D/g,
            "",
          ) ?? 0
        ),
    )
    .toBeGreaterThan(1000);

  // a resident of the roster without a figure; one that has left in the
  // meantime is skipped by the next attempt
  let lonely = 0;
  await expect(async () => {
    const shown = new Set((await getSettlers(page)).map(({ id }) => id));
    const ids = await page.evaluate(() => window.__solarpunk!.getResidentIds());
    lonely = ids.filter((id) => !shown.has(id))[0];
    expect(lonely).toBeDefined();
    await page.evaluate((id) => window.__solarpunk!.selectSettler(id), lonely);
    // the resident gets a figure at once, with the marker and the preview
    expect((await getSettlers(page)).some((s) => s.id === lonely)).toBe(true);
    expect((await getSettlers(page)).length).toBe(1000);
    await expect(page.getByTestId("settler-profile")).toBeVisible({
      timeout: 3000,
    });
    expect(
      await page.evaluate(() => window.__solarpunk!.getSettlerMarker()),
    ).toEqual({ id: lonely, visible: true });
  }).toPass({ timeout: 90_000 });
  await expect(page.getByTestId("settler-preview")).toBeVisible();
  // the preview is set up after the card shows; a slow runner takes a while
  await expect
    .poll(
      async () =>
        page.evaluate(() => window.__solarpunk!.getPreviewStats().views),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);
});
