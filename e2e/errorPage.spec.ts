import { readFile } from "node:fs/promises";
import { test, expect } from "./fixtures";

const SAVE_KEY = "solarpunkcity.save";

test("an error in rendering shows the error page; the export is the unchanged save", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  expect(await page.evaluate(() => window.__solarpunk!.saveGame())).toBe(true);
  const before = await page.evaluate(
    (key) => localStorage.getItem(key),
    SAVE_KEY,
  );
  expect(before).not.toBeNull();

  await page.evaluate(() => window.__solarpunk!.failRender(true));
  await expect(page.getByTestId("error-page")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("error-page-text")).toBeVisible();
  await expect(page.getByTestId("error-page-details")).toContainText(
    "Test error in render",
  );
  await page.getByTestId("error-page-copy").click();

  // the page never writes the save
  expect(
    await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY),
  ).toBe(before);

  const download = page.waitForEvent("download");
  await page.getByTestId("error-page-export").click();
  const path = await (await download).path();
  expect(await readFile(path, "utf8")).toBe(before);

  // "New city" asks first
  await page.getByTestId("error-page-new").click();
  await page.getByTestId("error-page-new-cancel").click();
  await expect(page.getByTestId("error-page-new")).toBeVisible();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY),
  ).toBe(before);
  await page.getByTestId("error-page-new").click();
  await expect(page.getByTestId("error-page-confirm-text")).toBeVisible();

  // confirming removes the save and starts a new city
  await page.getByTestId("error-page-new-confirm").click();
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("error-page")).toHaveCount(0);
});

test("without a save the error page has no export button", async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((key) => localStorage.removeItem(key), SAVE_KEY);
  await page.evaluate(() => window.__solarpunk!.failRender(true));
  await expect(page.getByTestId("error-page")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("error-page-export")).toHaveCount(0);
  // reload starts the game again
  await page.getByTestId("error-page-reload").click();
  await page.waitForFunction(() => window.__solarpunk !== undefined);
});

test.describe("without WebGL", () => {
  // the game never starts, so there is no `window.__solarpunk` to wait for
  test.use({ unlockAll: false });

  test("the error page says that the browser has no 3D graphics", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await page.goto("./");
    await expect(page.getByTestId("error-page-webgl")).toBeVisible();
    await expect(page.getByTestId("error-page-webgl")).toContainText("3D");
  });
});
