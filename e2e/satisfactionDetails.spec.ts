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
      "Maintenance",
      "Production",
      "Forestry",
      "Education",
      "Transport",
      "At home with children",
      "Free",
    ],
    overloaded: /^Overloaded: \d+ \(of them parents: \d+\)$/,
    withoutAccess: /^Without leisure: \d+$/,
    partialAccess: /^Partly with leisure: \d+$/,
    groceriesHint: "Build a supermarket near the homes",
    offerHeader: "Leisure offer",
    columns: ["Residents", "Served", "Partly", "Without", "Used / capacity"],
    theaterCause: "Most missing: Theater (1)",
    theaterHint: "Theater lacks actors",
    theaterReason: "Theater not fully staffed",
  },
  "de-DE": {
    section: "Alltag",
    free: "Freie Arbeit letzte Woche",
    areas: [
      "Nahrungsproduktion",
      "Bau",
      "Wartung",
      "Produktion",
      "Forstwirtschaft",
      "Bildung",
      "Transport",
      "Zu Hause bei den Kindern",
      "Frei",
    ],
    overloaded: /^Überlastet: \d+ \(davon Eltern: \d+\)$/,
    withoutAccess: /^Ohne Freizeit: \d+$/,
    partialAccess: /^Teilweise mit Freizeit: \d+$/,
    groceriesHint: "Einen Supermarkt in der Nähe der Wohnhäuser bauen",
    offerHeader: "Freizeitangebot",
    columns: [
      "Bewohner",
      "Versorgt",
      "Teilweise",
      "Ohne",
      "Genutzt / Kapazität",
    ],
    theaterCause: "Am meisten fehlt: Theater (1)",
    theaterHint: "Theater hat zu wenige Schauspieler",
    theaterReason: "Theater nicht voll besetzt",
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
      await expect(rows).toHaveCount(text.areas.length);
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

    test("the daily life section has a table per leisure offer", async ({
      page,
    }) => {
      const table = view(page).getByTestId("daily-life-offers");
      const headers = table.getByRole("columnheader");
      await expect(headers).toHaveCount(6);
      await expect(headers.first()).toHaveText(text.offerHeader);
      for (const [i, column] of text.columns.entries()) {
        await expect(headers.nth(i + 1)).toHaveText(column);
      }
      // every resident of 3 and older has a hobby: at least one offer is listed
      const rows = table.locator("[data-testid^='daily-life-offer-']");
      await expect(rows.first()).toBeVisible();
      await expect(rows.first().getByRole("cell")).toHaveCount(6);
      await expect(rows.first().getByRole("cell").nth(5)).toHaveText(
        /^[\d.]+ \/ [\d.]+$/,
      );
    });

    test("the theater hint marks the theaters that are not fully staffed", async ({
      page,
    }) => {
      const theater = { q: 7, r: -3 };
      await page.evaluate((c) => window.__solarpunk!.addTheater(c), theater);
      await page.evaluate(() =>
        window.__solarpunk!.setOverviewHint({
          cause: { kind: "missingOffer", offer: "Theater", count: 1 },
          hint: "theaterActors",
          values: { offer: "Theater", count: 1 },
          action: {
            kind: "highlight",
            query: { kind: "leisureSites", offer: "Theater", gap: "unstaffed" },
          },
        }),
      );
      await expect(async () => {
        await page.clock.runFor(1000);
        if (await view(page).isVisible()) {
          await view(page).getByTestId("statistics-close").click();
        }
        await page.getByTestId("satisfaction-badge").click();
        await expect(view(page).getByTestId("cause-satisfaction")).toHaveText(
          text.theaterCause,
          { timeout: 1000 },
        );
      }).toPass({ timeout: 30_000 });
      await expect(view(page).getByTestId("hint-text-satisfaction")).toHaveText(
        text.theaterHint,
      );
      await view(page).getByTestId("hint-action-satisfaction").click();
      await expect(page.getByTestId("highlight-reason")).toHaveText(
        text.theaterReason,
      );
      await expect
        .poll(async () => {
          await page.clock.runFor(1000);
          return page.evaluate(
            () => window.__solarpunk!.getHighlightStats().centers,
          );
        })
        .toEqual([theater]);
    });

    test("only the factors below 50 show a hint", async ({ page }) => {
      // beforeEach leaves the state after the first tick: groceries are below
      // 50 and show a hint. The settlers' camp gathers wood into its yard with
      // one of the two adults, so they work half of the week and have 0.5 empty
      // time without leisure: daily life scores exactly 50, which is not below
      // 50 and shows no hint (the actions are tested below)
      await expect(
        view(page).getByTestId("factor-hint-groceries"),
      ).toBeVisible();
      await expect(
        view(page).locator("[data-testid^='factor-hint-text-']"),
      ).toHaveCount(1);
      await expect(view(page).getByTestId("factor-hint-dailyLife")).toHaveCount(
        0,
      );
      await expect(view(page).getByTestId("factor-hint-food")).toHaveCount(0);
    });

    test("the detail action opens the detail page of the hint", async ({
      page,
    }) => {
      // sixty residents eat more than the city grows: the food factor drops
      // below 50 and its hint opens the food page
      await page.evaluate(() => window.__solarpunk!.setPopulation(60));
      const action = view(page).getByTestId("factor-hint-action-food");
      await expect(async () => {
        await page.clock.runFor(1000);
        // reopen the statistics to read the state after the tick
        if (await view(page).isVisible()) {
          await view(page).getByTestId("statistics-close").click();
        }
        await page.getByTestId("satisfaction-badge").click();
        await view(page).getByTestId("detail-satisfaction").click();
        await expect(action).toHaveAttribute("data-action", "detail", {
          timeout: 1000,
        });
      }).toPass({ timeout: 30_000 });
      await action.click();
      await expect(view(page).getByTestId("statistics-food")).toBeVisible();
      await expect(
        view(page).getByTestId("statistics-satisfaction-week"),
      ).toHaveCount(0);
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
