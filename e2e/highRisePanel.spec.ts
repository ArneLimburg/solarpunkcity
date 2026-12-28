import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction, tilePosition } from "./helpers";

// center of the seven tiles, between the side panels
const center = { q: 0, r: -2 };
const FACILITIES = [
  "Supermarket",
  "RetroArcade",
  "MusicSchool",
  "Club",
  "BikeWorkshop",
  "Cinema",
];

const info = (page: Page) => page.getByTestId("building-info");
const entry = (page: Page, facility: string) =>
  info(page).getByTestId(`extension-${facility}`);

// finished high-rise; the figures are hidden so that none takes a click
async function setUp(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.setWeatherOverride({ sun: 1, wind: 1 });
    hooks.addResources({ concrete: 600, steel: 120, planks: 400 });
    hooks.setCameraTarget(c);
    hooks.addConstructionSite("HighRise", c);
    hooks.showSettlers(0);
  }, center);
  await finishConstruction(page);
}

async function select(page: Page) {
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), center);
    const { x, y } = await tilePosition(page, center);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info(page)).toHaveAttribute(
      "data-center",
      `${center.q},${center.r}`,
      { timeout: 1_000 },
    );
  }).toPass({ timeout: 20_000 });
}

test("two facilities built through the panel show 2 / 6 and are no longer offered", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await setUp(page);
  await select(page);
  const section = info(page).getByTestId("extension-ground-floor");
  await expect(section.getByTestId("extension-wings")).toHaveText("0 / 6");
  for (const facility of FACILITIES) {
    await expect(entry(page, facility)).toHaveAttribute("data-state", "none");
  }
  await entry(page, "Club").getByTestId("extension-start").click();
  await entry(page, "Cinema").getByTestId("extension-start").click();
  await expect(section.getByTestId("extension-wings")).toHaveText("2 / 6");
  await finishConstruction(page);
  for (const facility of ["Club", "Cinema"]) {
    await expect(entry(page, facility)).toHaveAttribute(
      "data-state",
      "finished",
      { timeout: 30_000 },
    );
    await expect(
      entry(page, facility).getByTestId("extension-start"),
    ).toHaveCount(0);
  }
  await expect(section.getByTestId("extension-wings")).toHaveText("2 / 6");
  // the four unused types are still offered
  await expect(
    info(page).locator('[data-testid^="extension-"][data-state="none"]'),
  ).toHaveCount(4);
});

test("with all six facilities none is offered and a removed type appears again", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await setUp(page);
  await page.evaluate(
    ([c, all]) => {
      for (const facility of all) {
        window.__solarpunk!.startExtension(c, facility as "Club");
      }
    },
    [center, FACILITIES] as const,
  );
  await finishConstruction(page);
  await select(page);
  const section = info(page).getByTestId("extension-ground-floor");
  for (const facility of FACILITIES) {
    await expect(entry(page, facility)).toHaveAttribute(
      "data-state",
      "finished",
      { timeout: 60_000 },
    );
  }
  await expect(section.getByTestId("extension-wings")).toHaveText("6 / 6");
  await expect(
    info(page).locator('[data-testid^="extension-"][data-state="none"]'),
  ).toHaveCount(0);

  await entry(page, "Club").getByTestId("extension-remove").click();
  const dialog = page.getByTestId("demolish-dialog");
  await dialog.getByTestId("demolish-confirm").click();
  await expect(dialog).toHaveCount(0);
  await expect(section.getByTestId("extension-wings")).toHaveText("5 / 6");
  await expect(entry(page, "Club")).toHaveAttribute("data-state", "none");
});

test("the panel with six facilities does not scroll sideways on a phone and reaches the last one", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await setUp(page);
  await select(page);
  const last = entry(page, "Cinema").getByTestId("extension-start");
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeVisible();
  const overflow = await info(page).evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
