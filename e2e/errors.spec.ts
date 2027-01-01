import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";

const open = async (page: Page) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
};

const weekCount = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getStatistics().history.length);

test("a failing settler step keeps frames and weeks going and shows one notice", async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => window.__solarpunk!.failStep("settlers", true));
  await expect(page.getByTestId("error-notice")).toHaveCount(1, {
    timeout: 15000,
  });
  await expect(page.getByTestId("error-notice-message")).toContainText(
    "settlers",
  );
  const frames = await page.evaluate(() => window.__solarpunk!.getFrameCount());
  const weeks = await weekCount(page);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getFrameCount()))
    .toBeGreaterThan(frames + 5);
  await expect
    .poll(() => weekCount(page), { timeout: 15000 })
    .toBeGreaterThan(weeks);
  await expect(page.getByTestId("error-notice")).toHaveCount(1);
  await page.getByTestId("error-notice-copy").click();
  await page.getByTestId("error-notice-close").click();
  await expect(page.getByTestId("error-notice")).toHaveCount(0);
  // a second, different error shows no second notice
  await page.evaluate(() => window.__solarpunk!.failStep("trails", true));
  const later = await page.evaluate(() => window.__solarpunk!.getFrameCount());
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getFrameCount()))
    .toBeGreaterThan(later + 5);
  await expect(page.getByTestId("error-notice")).toHaveCount(0);
});

test("a failing weekly tick does not stop the next tick", async ({ page }) => {
  await open(page);
  await expect
    .poll(() => weekCount(page), { timeout: 15000 })
    .toBeGreaterThan(1);
  await page.evaluate(() => window.__solarpunk!.failStep("tick", true));
  await expect(page.getByTestId("error-notice")).toHaveCount(1, {
    timeout: 15000,
  });
  const weeks = await weekCount(page);
  await page.evaluate(() => window.__solarpunk!.failStep("tick", false));
  await expect
    .poll(() => weekCount(page), { timeout: 15000 })
    .toBeGreaterThan(weeks);
});
