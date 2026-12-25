import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction, keepFed } from "./helpers";

const view = (page: Page) => page.getByTestId("statistics-view");
const badge = (page: Page) => page.getByTestId("satisfaction-badge");
const home = { q: -1, r: 0 };
const school = { q: 1, r: 0 };

// a home with children of school age (everybody is a child, so there are no
// teachers); the ages are set again until the weekly tick has seen them
async function setUp(page: Page, withSchool: boolean) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  // the apartment is built from planks, which the stock only holds with a
  // finished sawmill (its storage)
  await page.evaluate((spot) => {
    window.__solarpunk!.addResources({ wood: 100 });
    window.__solarpunk!.addConstructionSite("Sawmill", { q: -7, r: 0 });
    window.__solarpunk!.finishConstruction();
    window.__solarpunk!.addResources({ planks: 20 });
    window.__solarpunk!.addConstructionSite("AppartmentBuilding", spot);
  }, home);
  await finishConstruction(page);
  if (withSchool) {
    await page.evaluate((c) => window.__solarpunk!.addSchool(c), school);
  }
  await page.evaluate(() => window.__solarpunk!.setPopulation(6));
}

async function openEducation(page: Page) {
  // idempotent: the badge toggles the view, so a retry must not close it
  if ((await view(page).count()) === 0) {
    await badge(page).click();
  }
  if ((await view(page).getAttribute("data-page")) !== "education") {
    await view(page).getByTestId("detail-education").click();
  }
  await expect(view(page)).toHaveAttribute("data-page", "education");
}

// makes every settler a child, so that the next tick finds them without a place
const makeChildren = (page: Page) =>
  page.evaluate(() => {
    for (const { id } of window.__solarpunk!.getSettlers()) {
      window.__solarpunk!.setResidentAge(id, 8);
    }
  });

test("the education page marks the homes of children without a school in reach", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await setUp(page, false);
  await expect(async () => {
    await makeChildren(page);
    await page.evaluate(() => window.__solarpunk!.setPopulation(6));
    await makeChildren(page);
    await openEducation(page);
    await expect(view(page).getByTestId("education-schools")).toHaveAttribute(
      "data-value",
      "0",
      { timeout: 3_000 },
    );
    await expect(view(page).getByTestId("show-homesWithoutSchool")).toBeVisible(
      { timeout: 3_000 },
    );
  }).toPass({ timeout: 90_000, intervals: [1_000] });
  await expect(view(page).getByTestId("show-tooFewTeachers")).toHaveCount(0);
  await expect(view(page).getByTestId("show-full")).toHaveCount(0);
  await view(page).getByTestId("show-homesWithoutSchool").click();
  await expect(page.getByTestId("highlight-reason")).toHaveText(
    "No school in reach",
  );
  // the residents move into the oldest home first (the start home at 0,0), so
  // the new apartment may stay empty and is not necessarily marked
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.__solarpunk!.getHighlightStats()))
          .centers.length,
    )
    .toBeGreaterThan(0);
});

test("the education page marks the schools without enough teachers", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await setUp(page, true);
  // the button is re-rendered by every tick and only exists while the tick
  // sees the shortage, so the whole sequence is retried, including the click
  await expect(async () => {
    await makeChildren(page);
    await openEducation(page);
    await expect(view(page).getByTestId("education-schools")).toHaveAttribute(
      "data-value",
      "1",
      { timeout: 3_000 },
    );
    await view(page)
      .getByTestId("show-tooFewTeachers")
      .click({ timeout: 3_000 });
    await expect(page.getByTestId("highlight-reason")).toHaveText(
      "Too few teachers",
      { timeout: 3_000 },
    );
  }).toPass({ timeout: 90_000, intervals: [1_000] });
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getHighlightStats()))
    .toMatchObject({ centers: [school] });
});
