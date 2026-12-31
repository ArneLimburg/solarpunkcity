import { test, expect } from "./fixtures";
import { finishConstruction, grantWood, keepFed } from "./helpers";

test.use({ viewport: { width: 360, height: 640 } });

async function openSatisfactionPage(page: import("@playwright/test").Page) {
  await page.getByTestId("satisfaction-badge").click();
  const view = page.getByTestId("statistics-view");
  await view.getByTestId("detail-satisfaction").click();
  return view;
}

test("the satisfaction page shows no penalty for the way to work while the workplaces are near", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  const view = await openSatisfactionPage(page);
  await expect(view.getByTestId("satisfaction-factor-ecology")).toBeVisible();
  await expect(view.getByTestId("satisfaction-factor-commute")).toHaveCount(0);
  const scrollWidth = await page.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(scrollWidth).toBeLessThanOrEqual(360);
});

test("a worker with a far workplace loses points for the way to work", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  await grantWood(page);
  // woodcutters at the edge of the forest, far beyond the reach of the camp
  await page.evaluate(() => {
    for (const r of [-1, 0, 1]) {
      window.__solarpunk?.addWoodcutter({ q: 12, r });
    }
  });
  // the wood storages must be finished, or the woodcutters have no room
  await finishConstruction(page);
  const view = await openSatisfactionPage(page);
  const factor = view.getByTestId("satisfaction-factor-commute");
  await expect(factor).toContainText("Way to work", { timeout: 60_000 });
  await expect(factor).toContainText(/\d+ workers affected/);
  await expect(factor.getByTestId("satisfaction-contribution")).toHaveText(
    /^−\d+$/,
  );
  const scrollWidth = await page.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(scrollWidth).toBeLessThanOrEqual(360);
});
