import { test, expect } from "./fixtures";
import { grantWood, selectBuilding } from "./helpers";

test.use({ locale: "de-DE" });

test("the UI follows a German browser language", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("de");
  await selectBuilding(page, "Residential", "Wooden house");
  await expect(
    page.getByRole("button", { name: "Platzierung abbrechen" }),
  ).toBeVisible();
});
