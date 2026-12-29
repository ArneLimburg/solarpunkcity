import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { installClockWithNativeFrames, seedRandom } from "./helpers";

const view = (page: Page) => page.getByTestId("statistics-view");
const badge = (page: Page) => page.getByTestId("satisfaction-badge");

const sizes = [
  { width: 1280, height: 720 },
  { width: 375, height: 812 },
];

type Hint = Parameters<
  NonNullable<Window["__solarpunk"]>["setOverviewHint"]
>[0];

const hint = (
  action: NonNullable<Hint>["action"],
  text: NonNullable<Hint>["hint"],
  factor: Extract<
    NonNullable<Hint>["cause"],
    { kind: "weakestFactor" }
  >["factor"],
): Hint => ({ cause: { kind: "weakestFactor", factor }, hint: text, action });

// forces the hint of the satisfaction tile and opens the overview
async function openWithHint(page: Page, forced: Hint) {
  await page.evaluate((h) => window.__solarpunk!.setOverviewHint(h), forced);
  await badge(page).click();
  await expect(view(page)).toHaveAttribute("data-page", "overview");
}

for (const size of sizes) {
  test.describe(`at ${size.width} x ${size.height}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize(size);
      await installClockWithNativeFrames(page);
      await page.clock.pauseAt(Date.now() + 1000);
      await seedRandom(page, 2);
      await page.goto("./");
      await page.waitForFunction(() => window.__solarpunk !== undefined);
      await expect(page.getByTestId("status-population")).toContainText("2");
    });

    test("the tile shows cause, hint and an action button next to the detail button", async ({
      page,
    }) => {
      await openWithHint(
        page,
        hint({ kind: "detail", page: "food" }, "food", "food"),
      );
      const tile = view(page).getByTestId("overview-satisfaction");
      await expect(tile).toHaveAttribute("data-status", "red");
      await expect(view(page).getByTestId("cause-satisfaction")).toHaveText(
        "Weakest factor: Food",
      );
      await expect(view(page).getByTestId("hint-text-satisfaction")).toHaveText(
        "Produce more food",
      );
      // two separate buttons, none nested in the other
      await expect(
        tile.locator("button button, button [data-testid^='hint-action']"),
      ).toHaveCount(0);
      await expect(view(page).getByTestId("detail-satisfaction")).toHaveCount(
        1,
      );
    });

    test("the detail action opens a detail page", async ({ page }) => {
      await openWithHint(
        page,
        hint({ kind: "detail", page: "food" }, "food", "food"),
      );
      await view(page).getByTestId("hint-action-satisfaction").click();
      await expect(view(page)).toHaveAttribute("data-page", "food");
    });

    test("the build action closes the statistics and opens the build menu in the category", async ({
      page,
    }) => {
      await openWithHint(
        page,
        hint({ kind: "build", category: "EDUCATION" }, "school", "school"),
      );
      await expect(view(page).getByTestId("cause-satisfaction")).toHaveText(
        "Weakest factor: School",
      );
      await view(page).getByTestId("hint-action-satisfaction").click();
      await expect(view(page)).toHaveCount(0);
      await expect(page.getByTestId("build-panel")).toBeVisible();
      await expect(
        page.getByRole("button", {
          name: "Education & social",
          exact: true,
        }),
      ).toHaveAttribute("aria-expanded", "true");
    });

    test("the site action closes the statistics and selects the site", async ({
      page,
    }) => {
      const spot = { q: 1, r: 0 };
      await page.evaluate((c) => {
        window.__solarpunk!.addResources({ wood: 100 });
        window.__solarpunk!.addConstructionSite("OrganicHomestead", c);
      }, spot);
      await openWithHint(
        page,
        hint({ kind: "site", center: spot }, "moreResidents", "dailyLife"),
      );
      await view(page).getByTestId("hint-action-satisfaction").click();
      await expect(view(page)).toHaveCount(0);
      await expect(page.getByTestId("building-info")).toHaveAttribute(
        "data-center",
        `${spot.q},${spot.r}`,
      );
    });
  });
}
