import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  keepFed,
  tilePosition,
} from "./helpers";

const apartment = { q: -4, r: 3 };
const FACILITIES = [
  "Supermarket",
  "RetroArcade",
  "MusicSchool",
  "Club",
  "BikeWorkshop",
];

const info = (page: Page) => page.getByTestId("building-info");
const entry = (page: Page, facility: string) =>
  info(page).getByTestId(`extension-${facility}`);

// finished apartment building; the figures are hidden so that none takes a click
async function setUp(page: Page, unlock: boolean) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await keepFed(page);
  await page.evaluate(
    ([c, all]) => {
      const hooks = window.__solarpunk!;
      if (all) {
        hooks.unlockAll();
      }
      hooks.addConstructionSite("AppartmentBuilding", c);
      hooks.showSettlers(0);
    },
    [apartment, unlock] as const,
  );
  await finishConstruction(page);
}

// selects the building by a click on its tile, repeated until the panel shows it
async function select(page: Page) {
  await expect(async () => {
    await page.keyboard.press("Escape");
    // on a phone the tile may be off the screen
    await page.evaluate(
      (c) => window.__solarpunk!.setCameraTarget(c),
      apartment,
    );
    const { x, y } = await tilePosition(page, apartment);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info(page)).toHaveAttribute(
      "data-center",
      `${apartment.q},${apartment.r}`,
      { timeout: 2_000 },
    );
  }).toPass({ timeout: 40_000 });
}

test("a supermarket built through the panel shows progress, the finished facility and 12 places", async ({
  page,
}) => {
  await setUp(page, true);
  await select(page);
  const section = info(page).getByTestId("extension-ground-floor");
  await expect(section).toContainText("Ground floor");
  await expect(section.getByTestId("extension-places")).toContainText(
    "12 instead of 15",
  );
  await expect(info(page).getByTestId("info-residents-count")).toContainText(
    "/ 15",
  );
  for (const facility of FACILITIES) {
    await expect(entry(page, facility)).toBeVisible();
    await expect(
      entry(page, facility).getByTestId("extension-cost"),
    ).toContainText("labor");
  }
  await entry(page, "Supermarket").getByTestId("extension-start").click();

  const supermarket = entry(page, "Supermarket");
  await expect(supermarket.getByTestId("extension-progress")).toContainText(
    "% complete",
  );
  await expect(supermarket.getByTestId("extension-builders")).toBeVisible();
  await expect(supermarket.getByTestId("extension-cancel")).toBeVisible();
  // the site either waits for builders or materials, or shows the weeks left
  await expect(
    supermarket
      .getByTestId("extension-waiting")
      .or(supermarket.getByTestId("extension-weeks")),
  ).toBeVisible();
  // the other facilities are not offered while one is built
  await expect(entry(page, "Club")).toHaveCount(0);

  await finishConstruction(page);
  await expect(supermarket).toHaveAttribute("data-state", "finished", {
    timeout: 30_000,
  });
  await expect(
    supermarket.getByTestId("extension-food-capacity"),
  ).toContainText("100");
  await expect(supermarket.getByTestId("extension-remove")).toBeVisible();
  await expect(info(page).getByTestId("info-residents-count")).toContainText(
    "/ 12",
  );
  await expect(entry(page, "Club")).toHaveCount(0);
});

test("a finished club shows its workers", async ({ page }) => {
  await setUp(page, true);
  await select(page);
  await entry(page, "Club").getByTestId("extension-start").click();
  await finishConstruction(page);
  const club = entry(page, "Club");
  await expect(club).toHaveAttribute("data-state", "finished", {
    timeout: 30_000,
  });
  await expect(club.getByTestId("extension-workers")).toContainText("/ 1");
});

test.describe("before planks and energy", () => {
  // the fixture unlocks everything by default; the lock is tested here
  test.use({ unlockAll: false });

  test("a locked facility cannot be started and names the reason", async ({
    page,
  }) => {
    await setUp(page, false);
    await select(page);
    const club = entry(page, "Club");
    await expect(club.getByTestId("extension-start")).toBeDisabled();
    await expect(club.getByTestId("extension-lock-reason")).toContainText(
      "Needs",
    );
    expect(
      await page.evaluate(
        (c) => window.__solarpunk!.startExtension(c, "Club"),
        apartment,
      ),
    ).toBe(false);
    await expect(club).toHaveAttribute("data-state", "none");
  });
});

test("after removal the five facilities are offered again and the house has 15 places", async ({
  page,
}) => {
  await setUp(page, true);
  await select(page);
  await entry(page, "Supermarket").getByTestId("extension-start").click();
  await finishConstruction(page);
  const supermarket = entry(page, "Supermarket");
  await expect(supermarket).toHaveAttribute("data-state", "finished", {
    timeout: 30_000,
  });
  await supermarket.getByTestId("extension-remove").click();
  const dialog = page.getByTestId("demolish-dialog");
  await expect(dialog).toContainText("Remove Supermarket?");
  await dialog.getByTestId("demolish-confirm").click();
  await expect(dialog).toHaveCount(0);
  for (const facility of FACILITIES) {
    await expect(entry(page, facility)).toHaveAttribute("data-state", "none");
  }
  await expect(info(page).getByTestId("info-residents-count")).toContainText(
    "/ 15",
  );
});

test("the panel with the five facilities does not scroll sideways on a phone and reaches the last one", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await setUp(page, true);
  await select(page);
  const last = entry(page, "BikeWorkshop").getByTestId("extension-start");
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeVisible();
  const overflow = await info(page).evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
