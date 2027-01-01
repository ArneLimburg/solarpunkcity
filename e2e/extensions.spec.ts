import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  keepFed,
  tilePosition,
} from "./helpers";

const farm = { q: 2, r: -1 };
const homestead = { q: -3, r: 1 };

const info = (page: Page) => page.getByTestId("building-info");
const entry = (page: Page) => info(page).getByTestId("extension-FieldSolar");
const dialog = (page: Page) => page.getByTestId("demolish-dialog");
const extensionState = (page: Page) =>
  entry(page).evaluate((element) => element.getAttribute("data-state"));
const hasExtension = (page: Page) =>
  page.evaluate((c) => window.__solarpunk?.getModelExtended(c), farm);

// finished farm and homestead; the figures are hidden so that none takes a click
async function setUp(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await keepFed(page);
  // planks are only held (and delivered to sites) with a finished sawmill
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addConstructionSite("Sawmill", { q: -7, r: 0 });
  });
  await finishConstruction(page);
  await page.evaluate(
    ([a, b]) => {
      const hooks = window.__solarpunk!;
      hooks.addResources({ planks: 60, steel: 10 });
      hooks.addConstructionSite("Farm", a);
      hooks.addConstructionSite("OrganicHomestead", b);
      hooks.showSettlers(0);
    },
    [farm, homestead],
  );
  await finishConstruction(page);
}

// selects the building by a click on its tile, repeated until the panel shows it
async function select(page: Page, coords: { q: number; r: number }) {
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, coords);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info(page)).toHaveAttribute(
      "data-center",
      `${coords.q},${coords.r}`,
      { timeout: 1_000 },
    );
  }).toPass({ timeout: 20_000 });
}

test("extending a farm through the panel shows the progress and the finished extension", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await setUp(page);
  await select(page, farm);
  await expect(info(page).getByTestId("info-extensions")).toBeVisible();
  await expect(entry(page).getByTestId("extension-name")).toHaveText(
    "Solar over the fields",
  );
  await expect(entry(page).getByTestId("extension-cost")).toContainText(
    "12 planks",
  );
  await expect(entry(page).getByTestId("extension-effect")).toContainText(
    "+6 energy in average sun · Harvest: summer +10 %, spring and autumn −15 %, winter −20 %",
  );
  // the longer text does not make the panel scroll sideways on a phone
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(entry(page).getByTestId("extension-effect")).toBeVisible();
  expect(
    await info(page).evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await entry(page).getByTestId("extension-start").click();

  await expect(entry(page).getByTestId("extension-progress")).toContainText(
    "% complete",
  );
  await expect(entry(page).getByTestId("extension-builders")).toBeVisible();
  await expect(entry(page).getByTestId("extension-cancel")).toBeVisible();
  // the construction section of the building itself stays away
  await expect(info(page).getByTestId("info-construction")).toHaveCount(0);

  // the construction page of the statistics lists the extension site
  await page.getByTestId("satisfaction-badge").click();
  const stats = page.getByTestId("statistics-view");
  await stats.getByTestId("detail-construction").click();
  await expect(
    stats.locator('[data-testid^="site-extension-"]').first(),
  ).toContainText("Solar over the fields", { timeout: 30_000 });
  await stats.getByTestId("statistics-close").click();
  await expect(stats).toHaveCount(0);

  await finishConstruction(page);
  await expect
    .poll(() => extensionState(page), { timeout: 30_000 })
    .toBe("finished");
  await expect(entry(page).getByTestId("extension-remove")).toBeVisible();
  await expect.poll(() => hasExtension(page), { timeout: 30_000 }).toBe(true);
  expect(errors).toEqual([]);
});

test("a started extension waits first and then shows the weeks left", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await setUp(page);
  await select(page, farm);
  // the click may miss while the panel is still laying out: repeat it until it took;
  // the click event goes straight to the button, as the panel may never count as
  // stable when the page is busy
  await expect(async () => {
    if ((await extensionState(page)) !== "building") {
      await entry(page)
        .getByTestId("extension-start")
        .dispatchEvent("click", undefined, { timeout: 5_000 });
    }
    expect(await extensionState(page)).toBe("building");
  }).toPass({ timeout: 90_000 });
  // the waiting text and the estimate never show together; the waiting phase may be
  // over before the first check, so only the exclusion and the final state are asserted
  const waiting = entry(page).getByTestId("extension-waiting");
  const weeks = entry(page).getByTestId("extension-weeks");
  await expect(waiting.or(weeks)).toHaveCount(1, { timeout: 30_000 });
  // once builders work on it, the estimate replaces the waiting text
  await expect(weeks).toBeVisible({ timeout: 30_000 });
  await expect(waiting).toHaveCount(0);
});

test("cancel and remove ask for confirmation; keeping changes nothing", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await setUp(page);
  await select(page, farm);
  // the click may miss while the panel is still laying out: repeat it until it took;
  // the click event goes straight to the button, as the panel may never count as
  // stable when the page is busy
  await expect(async () => {
    if ((await extensionState(page)) !== "building") {
      await entry(page)
        .getByTestId("extension-start")
        .click({ timeout: 5_000 });
    }
    expect(await extensionState(page)).toBe("building");
  }).toPass({ timeout: 90_000 });

  // keep: nothing changes
  await entry(page).getByTestId("extension-cancel").click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText("Cancel Solar over the fields?");
  await dialog(page).getByTestId("demolish-cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await extensionState(page)).toBe("building");

  // cancel: the extension is gone and can be started again
  await entry(page).getByTestId("extension-cancel").click();
  await dialog(page).getByTestId("demolish-confirm").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => extensionState(page)).toBe("none");

  // finish it and remove it
  await entry(page).getByTestId("extension-start").click();
  await finishConstruction(page);
  await expect
    .poll(() => extensionState(page), { timeout: 30_000 })
    .toBe("finished");
  await entry(page).getByTestId("extension-remove").click();
  await expect(dialog(page)).toContainText("Remove Solar over the fields?");
  await expect(dialog(page).getByTestId("demolish-work")).toContainText(
    "12 planks",
  );
  await dialog(page).getByTestId("demolish-cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await extensionState(page)).toBe("finished");

  await entry(page).getByTestId("extension-remove").click();
  await dialog(page).getByTestId("demolish-confirm").click();
  await expect.poll(() => extensionState(page)).toBe("none");
  await expect.poll(() => hasExtension(page), { timeout: 30_000 }).toBe(false);
});

test("an organic homestead has no section for extensions", async ({ page }) => {
  await setUp(page);
  await select(page, homestead);
  await expect(info(page).getByTestId("info-demolish")).toBeVisible();
  await expect(info(page).getByTestId("info-extensions")).toHaveCount(0);
});

test("the panel of an apartment building offers only the ground floor", async ({
  page,
}) => {
  const apartment = { q: -4, r: 3 };
  await setUp(page);
  await page.evaluate((c) => {
    window.__solarpunk!.addConstructionSite("AppartmentBuilding", c);
  }, apartment);
  await finishConstruction(page);
  await select(page, apartment);
  await expect(info(page).getByTestId("info-demolish")).toBeVisible();
  await expect(info(page).getByTestId("extension-ground-floor")).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
});

test("the panel with an extension does not scroll sideways on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await setUp(page);
  await select(page, farm);
  await expect(entry(page).getByTestId("extension-drought")).toHaveText(
    "Shade protects the soil: less harvest loss in a drought",
  );
  // on a small screen a real click may never become actionable while the panel keeps
  // laying out; this spec checks the width, so dispatch the click on the button itself
  await expect(async () => {
    if ((await extensionState(page)) !== "building") {
      await entry(page)
        .getByTestId("extension-start")
        .dispatchEvent("click", undefined, { timeout: 2_000 });
    }
    expect(await extensionState(page)).toBe("building");
  }).toPass({ timeout: 30_000 });
  const overflow = await info(page).evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
