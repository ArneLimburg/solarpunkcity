import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import de from "../src/view/ui/locales/de.json" with { type: "json" };
import { tilePosition } from "./helpers";

test.use({ locale: "de-DE" });

const buildButton = (page: Page) =>
  page.getByRole("button", { name: new RegExp(`^${de.menu.build}`) });

async function start(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
  await expect(page.getByTestId("hud")).toBeVisible();
}

// the panel lies inside the viewport (the layout settles after fonts and images)
async function insideViewport(page: Page, panel: Locator) {
  const { width, height } = page.viewportSize()!;
  await expect(async () => {
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
  }).toPass({ timeout: 30_000 });
}

for (const viewport of [
  { width: 740, height: 360 },
  { width: 860, height: 412 },
]) {
  test(`a phone in landscape gets the phone layout at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await start(page, viewport.width, viewport.height);
    await expect(buildButton(page)).toBeVisible();
    await expect(page.getByTestId("build-bar")).toHaveCount(0);

    // the build menu with an open category
    await buildButton(page).click();
    const category = page.getByRole("button", {
      name: de.category.RESIDENTIAL,
      exact: true,
    });
    await category.click();
    const menu = page.getByTestId("build-panel");
    await expect(menu).toBeVisible();
    await insideViewport(page, menu);
    expect((await menu.boundingBox())!.width).toBe(320);

    // the building details
    await page
      .getByRole("button", { name: de.building.WoodenHouse.label, exact: true })
      .click();
    const details = page.getByTestId("building-details");
    await expect(details).toBeVisible();
    await insideViewport(page, details);
    await page.keyboard.press("Escape");

    // the inspector of the settlers' camp
    await expect(async () => {
      await page.keyboard.press("Escape");
      const { x, y } = await tilePosition(page, { q: 0, r: 0 });
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.click(x, y);
      await expect(page.getByTestId("building-info")).toBeVisible({
        timeout: 3_000,
      });
    }).toPass({ timeout: 60_000 });
    await insideViewport(page, page.getByTestId("building-info"));
    await page.keyboard.press("Escape");

    // the settler profile: tap a settler until it opens (they keep walking)
    const canvas = (await page.locator("main canvas").boundingBox())!;
    const profile = page.getByTestId("settler-profile");
    // the selection can end before the box is read: tap again until both hold
    await expect(async () => {
      if ((await profile.count()) === 0) {
        const positions = await page.evaluate(() =>
          window
            .__solarpunk!.getSettlers()
            .map((s) => window.__solarpunk!.settlerToScreen(s.id, "body")),
        );
        for (const at of positions) {
          if (at) {
            await page.mouse.move(canvas.x + at.x, canvas.y + at.y);
            await page.mouse.click(canvas.x + at.x, canvas.y + at.y);
          }
          if ((await profile.count()) === 1) {
            break;
          }
        }
      }
      const box = await profile.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    }).toPass({ timeout: 120_000, intervals: [300] });
    await page.keyboard.press("Escape");

    // the statistics fill the screen
    await page.getByTestId("satisfaction-badge").click();
    const view = page.getByTestId("statistics-view");
    await expect(view).toBeVisible();
    await insideViewport(page, view);
  });
}

test("the HUD of a phone in landscape and the date chip cover at most 20 % of the screen", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page, 740, 360);
  await page.evaluate(() =>
    window.__solarpunk?.addResources({
      wood: 100,
      planks: 100,
      food: 100,
      stone: 100,
      water: 100,
      concrete: 100,
      ore: 100,
      hydrogen: 100,
      steel: 100,
    }),
  );
  await expect(async () => {
    let area = 0;
    for (const id of ["hud", "satisfaction", "hud-date-chip"]) {
      const box = (await page.getByTestId(id).boundingBox())!;
      area += box.width * box.height;
    }
    const build = (await buildButton(page).boundingBox())!;
    area += build.width * build.height;
    expect(area / (740 * 360)).toBeLessThanOrEqual(0.2);
  }).toPass({ timeout: 30_000 });
});

test("rotating the phone switches the layout and keeps the blueprint", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page, 360, 740);
  await buildButton(page).click();
  await page
    .getByRole("button", { name: de.category.RESIDENTIAL, exact: true })
    .click();
  await page
    .getByRole("button", { name: de.building.WoodenHouse.label, exact: true })
    .click();
  await expect(page.getByTestId("building-details")).toBeVisible();

  await page.setViewportSize({ width: 740, height: 360 });
  await expect(page.getByTestId("build-bar")).toHaveCount(0);
  await expect(buildButton(page)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: de.menu.cancelPlacement }),
  ).toBeVisible();

  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByTestId("build-bar")).toHaveCount(0);
  await expect(buildButton(page)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: de.menu.cancelPlacement }),
  ).toBeVisible();

  // a desktop window switches to the bottom bar
  await page.setViewportSize({ width: 1280, height: 800 });
  // the layout switch waits for a React render of the busy page
  await expect(page.getByTestId("build-bar")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("building-details")).toBeVisible({
    timeout: 30_000,
  });
});
