import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { installClockWithNativeFrames, seedRandom } from "./helpers";

const view = (page: Page) => page.getByTestId("statistics-view");

const texts = {
  "en-US": {
    section: "Daily life",
    free: "Free labor last week",
    areas: [
      "Food production",
      "Construction",
      "Production",
      "Forestry",
      "Education",
      "Free",
    ],
    overloaded: /^Overloaded: \d+ \(of them parents: \d+\)$/,
    withoutAccess: /^Without leisure: \d+$/,
    partialAccess: /^Partly with leisure: \d+$/,
    foodHint: "Produce more food",
    groceriesHint: "Build a supermarket near the homes",
  },
  "de-DE": {
    section: "Alltag",
    free: "Freie Arbeit letzte Woche",
    areas: [
      "Nahrungsproduktion",
      "Bau",
      "Produktion",
      "Forstwirtschaft",
      "Bildung",
      "Frei",
    ],
    overloaded: /^Überlastet: \d+ \(davon Eltern: \d+\)$/,
    withoutAccess: /^Ohne Freizeit: \d+$/,
    partialAccess: /^Teilweise mit Freizeit: \d+$/,
    foodHint: "Mehr Nahrung erzeugen",
    groceriesHint: "Einen Supermarkt in der Nähe der Wohnhäuser bauen",
  },
} as const;

for (const locale of ["en-US", "de-DE"] as const) {
  const text = texts[locale];
  test.describe(`satisfaction details in ${locale}`, () => {
    test.use({ locale });

    // one weekly tick, then the satisfaction page of the statistics
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await installClockWithNativeFrames(page);
      await page.clock.pauseAt(Date.now() + 1000);
      await seedRandom(page, 2);
      await page.goto("./");
      await page.waitForFunction(() => window.__solarpunk !== undefined);
      await expect(page.getByTestId("status-population")).toContainText("2");
      await expect(async () => {
        await page.clock.runFor(1000);
        await page.getByTestId("satisfaction-badge").click();
        await view(page).getByTestId("detail-satisfaction").click();
        await expect(
          view(page).getByTestId("statistics-daily-life"),
        ).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 30_000 });
    });

    test("the daily life section shows labor, workforce split and residents", async ({
      page,
    }) => {
      const section = view(page).getByTestId("statistics-daily-life");
      await expect(section.getByRole("heading")).toHaveText(text.section);
      await expect(section).toContainText(text.free);
      await expect(section.getByTestId("daily-life-free-share")).toHaveText(
        /^\d+ %$/,
      );
      const rows = section.locator("[data-testid^='daily-life-workforce-']");
      await expect(rows).toHaveCount(6);
      for (const [i, area] of text.areas.entries()) {
        await expect(rows.nth(i)).toContainText(area);
        await expect(rows.nth(i)).toContainText(/\d+ \(\d+ %\)/);
      }
      await expect(section.getByTestId("daily-life-overloaded")).toHaveText(
        text.overloaded,
      );
      await expect(section.getByTestId("daily-life-without-access")).toHaveText(
        text.withoutAccess,
      );
      await expect(section.getByTestId("daily-life-partial-access")).toHaveText(
        text.partialAccess,
      );
    });

    test("a factor below 50 shows its hint; the detail action opens the page", async ({
      page,
    }) => {
      // Without food the residents leave in the first tick and the demand of the
      // empty settlement is 0 afterwards (food factor back at 100), so the
      // statistics are opened before any tick and the first tick is observed.
      await page.goto("./");
      await page.waitForFunction(() => window.__solarpunk !== undefined);
      await expect(page.getByTestId("status-population")).toContainText("2");
      await page.getByTestId("satisfaction-badge").click();
      await view(page).getByTestId("detail-satisfaction").click();
      await expect(
        view(page).getByTestId("statistics-daily-life"),
      ).toBeVisible();
      await expect(view(page)).toHaveAttribute("data-week", "0");
      await page.clock.runFor(1000);
      await expect(view(page)).not.toHaveAttribute("data-week", "0");
      await expect(view(page).getByTestId("factor-hint-food")).toBeVisible();
      await expect(view(page).getByTestId("factor-hint-text-food")).toHaveText(
        text.foodHint,
      );
      const action = view(page).getByTestId("factor-hint-action-food");
      await expect(action).toHaveAttribute("data-action", "detail");
      await action.click();
      await expect(view(page)).toHaveAttribute("data-page", "food");
    });

    test("the build action closes the statistics and opens the build menu", async ({
      page,
    }) => {
      await expect(
        view(page).getByTestId("factor-hint-text-groceries"),
      ).toHaveText(text.groceriesHint);
      const action = view(page).getByTestId("factor-hint-action-groceries");
      await expect(action).toHaveAttribute("data-action", "build");
      await action.click();
      await expect(view(page)).toHaveCount(0);
      await expect(page.getByTestId("build-panel")).toBeVisible();
    });
  });
}
