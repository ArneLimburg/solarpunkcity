import { test, expect } from "./fixtures";
import { installClockWithNativeFrames } from "./helpers";

const sizes = [
  { width: 1280, height: 720 },
  { width: 375, height: 812 },
];

for (const size of sizes) {
  test.describe(`at ${size.width} x ${size.height}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize(size);
      // nothing runs by itself: a weekly tick must not change the numbers
      await installClockWithNativeFrames(page);
      await page.clock.pauseAt(Date.now() + 1000);
      await page.goto("./");
      await page.waitForFunction(() => window.__solarpunk !== undefined);
    });

    test("the badge shows the satisfaction and the matching icon", async ({
      page,
    }) => {
      const satisfaction = await page.evaluate(() =>
        window.__solarpunk!.getSatisfaction(),
      );
      const percent = Math.round(satisfaction);
      await expect(page.getByTestId("satisfaction-percent")).toHaveText(
        String(percent),
      );
      const icon =
        percent >= 60
          ? "sentiment_satisfied"
          : percent >= 40
            ? "sentiment_neutral"
            : "sentiment_dissatisfied";
      await expect(page.getByTestId("satisfaction-icon")).toHaveText(icon);
      // no previous completed week yet
      await expect(page.getByTestId("satisfaction-change")).toHaveText("");
      await expect(page.getByTestId("satisfaction-panel")).toHaveCount(0);
      await expect(page.getByTestId("statistics-button")).toHaveCount(0);
      await expect(page.getByTestId("satisfaction-badge")).toHaveAttribute(
        "aria-controls",
        "statistics-view",
      );
      await expect(page.getByTestId("satisfaction-badge")).toHaveAttribute(
        "aria-label",
        `Satisfaction ${percent} % – open statistics`,
      );
      await expect(page.getByTestId("satisfaction-badge")).toHaveAttribute(
        "title",
        `Satisfaction ${percent} % – open statistics`,
      );
    });

    test("the badge opens the statistics, the satisfaction tile lists the factors", async ({
      page,
    }) => {
      const badge = page.getByTestId("satisfaction-badge");
      const panel = page.getByTestId("statistics-view");
      await badge.click();
      await expect(badge).toHaveAttribute("aria-expanded", "true");
      await expect(panel).toBeVisible();
      await expect(panel).toHaveAttribute("data-page", "overview");
      await panel.getByTestId("detail-satisfaction").click();
      await expect(panel).toHaveAttribute("data-page", "satisfaction");
      const satisfaction = await page.evaluate(() =>
        window.__solarpunk!.getSatisfaction(),
      );
      const factors = panel.locator("[data-testid^='satisfaction-factor-']");
      expect(await factors.count()).toBeGreaterThan(0);
      const contributions = await factors.evaluateAll((items) =>
        items.map((item) => Number(item.getAttribute("data-contribution"))),
      );
      const sum = contributions.reduce((total, value) => total + value, 0);
      expect(Math.abs(50 + sum - satisfaction)).toBeLessThanOrEqual(1);
      await expect(
        panel.getByTestId("statistics-satisfaction-total"),
      ).toContainText(`${Math.round(satisfaction)}`);
      await expect(
        panel.getByTestId("satisfaction-factor-ecology"),
      ).toContainText("Ecology");

      // the second click on the badge closes it
      // (on a phone the panel covers the badge, so the click is dispatched)
      await badge.dispatchEvent("click");
      await expect(panel).toHaveCount(0);
      await expect(badge).toHaveAttribute("aria-expanded", "false");
    });

    test("badge and statistics fit the screen and keep the map out", async ({
      page,
    }) => {
      const badge = page.getByTestId("satisfaction-badge");
      await badge.click();
      const panel = page.getByTestId("statistics-view");
      await expect(panel).toBeVisible();
      for (const element of [badge, panel]) {
        const box = (await element.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(size.width);
        expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      // a click in the panel selects no tile
      const box = (await panel.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(panel).toBeVisible();
      expect(
        await page.evaluate(() => window.__solarpunk!.getRingTile()),
      ).toBeNull();
      // the status bar no longer shows satisfaction
      await expect(page.getByTestId("hud")).not.toContainText(/satisfaction/i);
      // the statistics may cover the HUD on small screens
      await page.getByTestId("statistics-close").click();
      await expect(panel).toHaveCount(0);
      await page.getByTestId("hud-population-button").click();
      await expect(page.getByTestId("hud-population")).not.toContainText(
        /satisfaction/i,
      );
    });
  });
}
