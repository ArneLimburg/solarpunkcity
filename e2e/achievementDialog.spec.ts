import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

// the dialogs are only shown for achievements the settlement reaches itself
test.use({ unlockAll: false });

async function setup(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
}

const addSolarField = (page: Page) =>
  page.evaluate(() => {
    window.__solarpunk?.addSolarField({ q: 3, r: -4 });
    window.__solarpunk?.finishConstruction();
  });

// builds a sawmill on the tile and finishes it
async function buildSawmill(page: Page, tile: { q: number; r: number }) {
  await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
  // a click can be lost while a closing dialog still covers the map: try again
  await expect(async () => {
    if ((await buildingAt(page, tile)) === "Sawmill") return;
    // clears a blueprint left over from the last try, which would be toggled off
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Materials", "Sawmill");
    const { x, y } = await tilePosition(page, tile);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect
      .poll(() => buildingAt(page, tile), { timeout: 8000 })
      .toBe("Sawmill");
  }).toPass({ timeout: 90000 });
  await finishConstruction(page);
}

const dialog = (page: Page) => page.getByRole("dialog");
const ok = (page: Page) => page.getByRole("button", { name: "OK" });
const date = (page: Page) => page.getByTestId("hud-date-text");

test("the first power plant opens a dialog that pauses the game", async ({
  page,
}) => {
  await setup(page);
  await addSolarField(page);
  await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
  await expect(dialog(page)).toContainText("Achievement unlocked");
  await expect(dialog(page)).toContainText("Power plant");
  await expect(dialog(page)).toHaveAccessibleName(
    /Achievement unlocked\s*Power plant/,
  );
  await expect(dialog(page)).toContainText(
    "Your settlement can now produce energy.",
  );
  await expect(dialog(page).getByRole("listitem")).toHaveText([
    "MaterialsSawmill",
    "EnergyPylon",
    "CultureOpen-air stage",
  ]);
  await expect(ok(page)).toBeFocused();
  // the date stands still while the dialog is open
  const before = await date(page).textContent();
  await page.waitForTimeout(2500);
  await expect(date(page)).toHaveText(before!);
  await ok(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(date(page)).not.toHaveText(before!);
});

test("100 residents make a settlement, announced without a list of buildings", async ({
  page,
}) => {
  await setup(page);
  const size = page.getByTestId("hud-city-size");
  await expect(size).toHaveText("Camp");
  await page.evaluate(() => {
    window.__solarpunk?.addResources({ food: 100000 });
    window.__solarpunk?.setPopulation(100);
  });
  await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
  await expect(dialog(page)).toContainText("Achievement unlocked");
  await expect(dialog(page)).toContainText("Settlement");
  await expect(dialog(page)).toContainText(
    "Your camp has grown into a settlement that is now home to 100 residents.",
  );
  await expect(dialog(page).getByRole("listitem")).toHaveCount(0);
  await expect(dialog(page)).not.toContainText("Now available");
  await expect(dialog(page)).not.toContainText("More buildings will follow");
  const before = await date(page).textContent();
  await page.waitForTimeout(2500);
  await expect(date(page)).toHaveText(before!);
  await ok(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(size).toHaveText("Settlement");
  await page.getByTestId("hud-population-button").click();
  await expect(page.getByTestId("row-City size")).toContainText("Settlement");
  await page.getByTestId("satisfaction-badge").click();
  await expect(page.getByTestId("city-size-population")).toHaveText(
    "Settlement",
  );
});

test("Escape closes the dialog", async ({ page }) => {
  await setup(page);
  await addSolarField(page);
  await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
});

test("the first sawmill lists the newly available buildings, a second one shows no dialog", async ({
  page,
}) => {
  await setup(page);
  await addSolarField(page);
  await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
  await ok(page).click();
  await openCategory(page, "Culture");
  await expect(
    page.getByRole("button", { name: "Retro arcade", exact: true }),
  ).toHaveAttribute("aria-disabled", "true");
  await buildSawmill(page, { q: 0, r: 0 });
  await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
  await expect(dialog(page)).toContainText("Achievement unlocked");
  await expect(dialog(page)).toContainText("Sawmill");
  await expect(dialog(page)).toContainText(
    "Your settlement can now produce planks.",
  );
  // one entry per category: its name in bold, below it the new buildings
  await expect(dialog(page).getByRole("listitem")).toHaveText([
    "SuppliesFarm, Waterworks",
    "ResidentialApartment building",
    "MaterialsQuarry, Iron mine",
    "EnergyBattery storage",
    "CultureRetro arcade, Cinema, Club, Music school, Theater, Concert hall",
    "Education & socialSchool, School campus, Care center, Daycare",
    "MobilityBike workshop, Bridge, Cargo bike depot",
  ]);
  await ok(page).click();
  await expect(dialog(page)).toHaveCount(0);
  // the Culture category now offers the retro arcade
  await openCategory(page, "Culture");
  await expect(
    page.getByRole("button", { name: "Retro arcade", exact: true }),
  ).toHaveAttribute("aria-disabled", "false");
  await buildSawmill(page, { q: 0, r: 3 });
  const before = await date(page).textContent();
  await expect(date(page)).not.toHaveText(before!, { timeout: 30000 });
  await expect(dialog(page)).toHaveCount(0);
});

for (const locale of ["en-US", "de-DE"]) {
  test.describe(`on a phone (390 × 844) in ${locale}`, () => {
    test.use({ locale, viewport: { width: 390, height: 844 } });

    test("the dialog of the first sawmill shows all entries and OK without scrolling", async ({
      page,
    }) => {
      await setup(page);
      await addSolarField(page);
      await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
      await ok(page).click();
      // without the menu, whose labels differ by language
      await page.evaluate(() => {
        window.__solarpunk?.addResources({ wood: 100 });
        window.__solarpunk?.addConstructionSite("Sawmill", { q: 0, r: 0 });
        window.__solarpunk?.finishConstruction();
      });
      await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
      await expect(dialog(page).getByRole("listitem")).toHaveCount(7);
      await expect(async () => {
        const fits = await dialog(page).evaluate(
          (element) => element.scrollHeight <= element.clientHeight,
        );
        expect(fits).toBe(true);
        const frame = (await dialog(page).boundingBox())!;
        const button = (await ok(page).boundingBox())!;
        expect(frame.y).toBeGreaterThanOrEqual(0);
        expect(frame.y + frame.height).toBeLessThanOrEqual(844);
        expect(button.y + button.height).toBeLessThanOrEqual(
          frame.y + frame.height,
        );
      }).toPass();
    });
  });
}

test.describe("on a phone in German", () => {
  test.use({ locale: "de-DE" });

  // the title (both lines) lies completely inside the dialog
  async function expectTitleInside(page: Page) {
    const frame = (await dialog(page).boundingBox())!;
    for (const selector of [".achievement-kicker", ".achievement-heading"]) {
      const title = (await dialog(page).locator(selector).boundingBox())!;
      expect(title.x).toBeGreaterThanOrEqual(frame.x);
      expect(title.x + title.width).toBeLessThanOrEqual(frame.x + frame.width);
    }
  }

  test("the title of a city size and of the power plant stays inside the dialog", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await setup(page);
    // repeat the setup until the dialog shows: a slow tick may drop the residents
    await expect(async () => {
      await page.evaluate(() => {
        window.__solarpunk?.addResources({ food: 100000 });
        window.__solarpunk?.setPopulation(100);
      });
      await expect(dialog(page)).toBeVisible({ timeout: 10_000 });
    }).toPass({ timeout: 60_000 });
    await expect(dialog(page)).toContainText("Erfolg freigeschaltet");
    await expect(dialog(page)).toContainText(
      "Aus deinem Camp ist eine Siedlung geworden, in der jetzt 100 Einwohner leben.",
    );
    await expectTitleInside(page);
    await ok(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await addSolarField(page);
    await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
    await expect(dialog(page)).toContainText("Kraftwerk");
    await expectTitleInside(page);
  });

  test("in landscape the power plant dialog opens at the top with OK focused", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    await setup(page);
    await addSolarField(page);
    await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
    await expect(ok(page)).toBeFocused();
    const title = (await dialog(page)
      .locator(".achievement-kicker")
      .boundingBox())!;
    expect(title.y).toBeGreaterThanOrEqual(0);
    expect(title.y + title.height).toBeLessThanOrEqual(360);
  });
});
