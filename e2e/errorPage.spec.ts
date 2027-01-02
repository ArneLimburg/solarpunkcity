import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";

const SAVE_KEY = "solarpunkcity.save";

// the page vetoes the next reload, so that it (and its coverage) stays alive;
// returns the number of prompts so far
async function vetoReload(page: Page) {
  await page.evaluate(() => {
    window.addEventListener("beforeunload", (event) => {
      event.preventDefault();
      event.returnValue = "";
    });
  });
  let prompts = 0;
  page.on("dialog", (dialog) => {
    prompts += 1;
    void dialog.dismiss();
  });
  return () => prompts;
}

test("an error in rendering shows the error page; the export is the unchanged save", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  expect(await page.evaluate(() => window.__solarpunk!.saveGame())).toBe(true);

  await page.evaluate(() => window.__solarpunk!.failRender(true));
  await expect(page.getByTestId("error-page")).toBeVisible({ timeout: 15000 });
  // read only now: the failing tick may still have autosaved; once the page
  // shows, App is unmounted and nothing else writes
  const before = await page.evaluate(
    (key) => localStorage.getItem(key),
    SAVE_KEY,
  );
  expect(before).not.toBeNull();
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

  // confirming removes the save and reloads (vetoed here, so that the
  // coverage of this page is not lost with the reload)
  const prompts = await vetoReload(page);
  await page.getByTestId("error-page-new-confirm").click();
  await expect.poll(prompts).toBe(1);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY),
  ).toBeNull();
});

test("without a save the error page has no export button", async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((key) => {
    localStorage.removeItem(key);
    // the failing tick may autosave before it throws: keep the save missing
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k !== key) setItem.call(this, k, v);
    };
  }, SAVE_KEY);
  await page.evaluate(() => window.__solarpunk!.failRender(true));
  await expect(page.getByTestId("error-page")).toBeVisible({ timeout: 15000 });
  expect(
    await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY),
  ).toBeNull();
  await expect(page.getByTestId("error-page-export")).toHaveCount(0);
  // the reload button reloads the page (vetoed, to keep the coverage)
  const prompts = await vetoReload(page);
  await page.getByTestId("error-page-reload").click();
  await expect.poll(prompts).toBe(1);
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
