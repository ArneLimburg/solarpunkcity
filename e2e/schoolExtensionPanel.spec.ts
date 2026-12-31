import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction, tilePosition } from "./helpers";

// center of the seven tiles, between the side panels
const center = { q: 0, r: -2 };

const info = (page: Page) => page.getByTestId("building-info");

async function openPanel(page: Page) {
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

async function setUp(page: Page, steel: number) {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(
    ([c, steel]) => {
      const hooks = window.__solarpunk!;
      if (steel > 0) {
        hooks.unlockAll();
      }
      hooks.setWeatherOverride({ sun: 1, wind: 1 });
      hooks.addResources({
        planks: 2000,
        steel,
        concrete: 5000,
        labor: 100000,
      });
      hooks.setCameraTarget(c);
      hooks.addConstructionSite("LargeSchool", c);
      hooks.showSettlers(0);
    },
    [center, steel] as const,
  );
  await finishConstruction(page);
  await openPanel(page);
}

const fitsPhone = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("the two floors ordered through the panel of a school campus raise the teachers to 60", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await setUp(page, 2000);
  const entry = info(page).getByTestId("extension-ExtraFloors");
  await expect(entry.getByTestId("extension-name")).toHaveText("2 more floors");
  await expect(entry.getByTestId("extension-cost")).toBeVisible();
  await expect(entry.getByTestId("extension-effect")).toHaveText(
    "Classes 10 → 30, teachers up to 20 → 60, children up to 350 → 1,050",
  );
  await expect(info(page).getByTestId("info-school-teachers")).toContainText(
    "/ 20",
  );
  expect(await fitsPhone(page)).toBe(true);
  await entry.getByTestId("extension-start").click();
  await expect(entry).toHaveAttribute("data-state", "building");
  await finishConstruction(page);
  await expect(entry).toHaveAttribute("data-state", "finished", {
    timeout: 30_000,
  });
  await expect(info(page).getByTestId("info-school-teachers")).toContainText(
    "/ 60",
    { timeout: 30_000 },
  );
  // removing warns that children without a place go back to the waitlist
  await entry.getByTestId("extension-remove").click();
  await expect(page.getByTestId("demolish-dialog")).toContainText(
    "The campus then has room for at most 350 children; the others go back to the waitlist.",
  );
  expect(await fitsPhone(page)).toBe(true);
});

test.describe("without the achieved resources", () => {
  // the fixture would unlock every resource after the navigation
  test.use({ unlockAll: false });

  test("without steel the extension of a school campus names it as missing and cannot be started", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await setUp(page, 0);
    const entry = info(page).getByTestId("extension-ExtraFloors");
    await expect(entry.getByTestId("extension-lock-reason")).toContainText(
      "steelworks",
    );
    await expect(entry.getByTestId("extension-start")).toBeDisabled();
    expect(await fitsPhone(page)).toBe(true);
  });
});
