import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  installClockWithNativeFrames,
  seedRandom,
} from "./helpers";

const view = (page: Page) => page.getByTestId("statistics-view");
const badge = (page: Page) => page.getByTestId("satisfaction-badge");
const chip = (page: Page) => page.getByTestId("highlight-chip");
const stats = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getHighlightStats());
// a camera target far from the given site: on the other side of the board
const farFrom = (site: { q: number; r: number }) =>
  site.q > 0 ? { q: -14, r: 7 } : { q: 14, r: -7 };

// more sites than the two settlers can build: the later ones wait for builders
const SITES = [
  { q: 3, r: 0 },
  { q: 4, r: 0 },
  { q: 5, r: 0 },
  { q: -3, r: 4 },
  { q: -4, r: 4 },
  { q: -5, r: 4 },
];

async function start(page: Page, reducedMotion = false) {
  await page.setViewportSize({ width: 1280, height: 720 });
  if (reducedMotion) {
    await page.emulateMedia({ reducedMotion: "reduce" });
  }
  await installClockWithNativeFrames(page);
  await page.clock.pauseAt(Date.now() + 1000);
  await seedRandom(page, 2);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
}

// the centers of the sites that wait for builders in the last recorded week,
// in placement order
const waitingCenters = (page: Page) =>
  page.evaluate(() => {
    const { siteReports } = window.__solarpunk!.getStatistics();
    return siteReports[siteReports.length - 1].sites
      .filter((site) => site.status === "waitingForBuilders")
      .sort((a, b) => a.id - b.id)
      .map((site) => site.center);
  });

// places the sites and runs weekly ticks until the sites are in the report
async function placeSites(page: Page) {
  await page.evaluate((spots) => {
    window.__solarpunk!.addResources({ wood: 100 });
    for (const spot of spots) {
      window.__solarpunk!.addConstructionSite("OrganicHomestead", spot);
    }
  }, SITES);
  await expect(async () => {
    await page.clock.runFor(1000);
    expect((await waitingCenters(page)).length).toBeGreaterThanOrEqual(2);
  }).toPass({ timeout: 30_000 });
}

// opens the construction page and marks the sites that wait for builders
async function showWaiting(page: Page) {
  await badge(page).click();
  await view(page).getByTestId("detail-construction").click();
  await expect(view(page)).toHaveAttribute("data-page", "construction");
  await view(page).getByTestId("show-waitingForBuilders").click();
  await expect(view(page)).toHaveCount(0);
}

// the frame that applies a new camera target can take a few seconds
const isInView = (page: Page, center: { q: number; r: number }) =>
  page.evaluate((c) => window.__solarpunk!.tileToScreen(c) !== null, center);

test.describe("marking buildings on the map", () => {
  test.beforeEach(async ({ page }) => start(page));

  test("the construction page counts the sites per status instead of listing them", async ({
    page,
  }) => {
    await placeSites(page);
    const waiting = (await waitingCenters(page)).length;
    await badge(page).click();
    await view(page).getByTestId("detail-construction").click();
    await expect(view(page).getByTestId("statistics-site")).toHaveCount(0);
    const row = view(page).getByTestId("sites-waitingForBuilders");
    await expect(row).toHaveAttribute("data-count", String(waiting));
    await expect(row).toContainText(`Waiting for builders (${waiting})`);
    await expect(view(page).getByTestId("show-waitingForBuilders")).toHaveText(
      "Show on map",
    );
    // working sites are only counted
    await expect(view(page).getByTestId("show-working")).toHaveCount(0);
  });

  test("show on map marks the waiting sites, the arrows move the camera, ✕ ends the marking", async ({
    page,
  }) => {
    await placeSites(page);
    const centers = await waitingCenters(page);
    await page.evaluate(
      (c) => window.__solarpunk!.setCameraTarget(c),
      farFrom(centers[0]),
    );
    await expect
      .poll(() => isInView(page, centers[0]), { timeout: 30_000 })
      .toBe(false);

    await showWaiting(page);
    await expect(chip(page)).toBeVisible();
    await expect(page.getByTestId("highlight-counter")).toHaveText(
      `1/${centers.length}`,
    );
    await expect(page.getByTestId("highlight-reason")).toHaveText(
      "Waiting for builders",
    );
    // the marks: one mesh, one instance per footprint tile (all size 1)
    await expect.poll(async () => (await stats(page)).centers).toEqual(centers);
    expect(await stats(page)).toMatchObject({
      tiles: centers.length,
      meshes: 1,
    });
    // the camera moves to the first site; nothing is selected
    await expect
      .poll(() => isInView(page, centers[0]), { timeout: 30_000 })
      .toBe(true);
    await expect(page.getByTestId("building-info")).toHaveCount(0);

    // the arrows: next moves to the second site, previous wraps to the last
    await page.evaluate(
      (c) => window.__solarpunk!.setCameraTarget(c),
      farFrom(centers[1]),
    );
    await expect
      .poll(() => isInView(page, centers[1]), { timeout: 30_000 })
      .toBe(false);
    await page.getByTestId("highlight-next").click();
    await expect(page.getByTestId("highlight-counter")).toHaveText(
      `2/${centers.length}`,
    );
    await expect
      .poll(() => isInView(page, centers[1]), { timeout: 30_000 })
      .toBe(true);
    await page.getByTestId("highlight-previous").click();
    await page.getByTestId("highlight-previous").click();
    await expect(page.getByTestId("highlight-counter")).toHaveText(
      `${centers.length}/${centers.length}`,
    );

    // ✕ ends the marking
    await page.getByTestId("highlight-close").click();
    await expect(chip(page)).toHaveCount(0);
    await expect.poll(async () => (await stats(page)).centers).toEqual([]);
    expect(await stats(page)).toMatchObject({ tiles: 0, meshes: 0 });
  });

  test("the yellow hint of the construction tile leads to the free labor", async ({
    page,
  }) => {
    await placeSites(page);
    await badge(page).click();
    const action = view(page).getByTestId("hint-action-construction");
    await expect(action).toHaveAttribute("data-action", "detail");
    await expect(view(page).getByTestId("cause-construction")).toContainText(
      "no free labor",
    );
    await action.click();
    await expect(view(page)).toHaveAttribute("data-page", "satisfaction");
  });

  test("sites without planks are counted per material, marked on the map and named by the tile", async ({
    page,
  }) => {
    // no planks in the stock: both sites wait for planks
    await page.evaluate((spots) => {
      window.__solarpunk!.addConstructionSite("AppartmentBuilding", spots[0]);
      window.__solarpunk!.addConstructionSite("AppartmentBuilding", spots[1]);
    }, SITES);
    const missing = () =>
      page.evaluate(() => {
        const { siteReports } = window.__solarpunk!.getStatistics();
        return siteReports[siteReports.length - 1].sites
          .filter((site) => site.missing === "planks")
          .sort((a, b) => a.id - b.id)
          .map((site) => site.center);
      });
    await expect(async () => {
      await page.clock.runFor(1000);
      expect((await missing()).length).toBe(2);
    }).toPass({ timeout: 30_000 });
    const centers = await missing();

    // the tile names the material and, without a sawmill, the build menu
    await badge(page).click();
    await expect(view(page).getByTestId("cause-construction")).toHaveText(
      "2 sites wait for planks",
    );
    await expect(view(page).getByTestId("hint-text-construction")).toHaveText(
      "Build a Sawmill",
    );
    await expect(
      view(page).getByTestId("hint-action-construction"),
    ).toHaveAttribute("data-action", "build");

    // the detail page splits the waiting sites by material
    await view(page).getByTestId("detail-construction").click();
    const row = view(page).getByTestId("sites-waitingForMaterials-planks");
    await expect(row).toHaveAttribute("data-count", "2");
    await expect(row).toContainText("2 wait for planks");
    await view(page).getByTestId("show-waitingForMaterials-planks").click();
    await expect(view(page)).toHaveCount(0);
    await expect(page.getByTestId("highlight-counter")).toHaveText("1/2");
    await expect.poll(async () => (await stats(page)).centers).toEqual(centers);
  });

  test("the hint of the construction tile marks its waiting sites", async ({
    page,
  }) => {
    await placeSites(page);
    const centers = await waitingCenters(page);
    await badge(page).click();
    await view(page).getByTestId("detail-construction").click();
    await view(page).getByTestId("show-waitingForBuilders").click();
    await expect(page.getByTestId("highlight-counter")).toHaveText(
      `1/${centers.length}`,
    );
  });

  test("opening the statistics again ends the marking", async ({ page }) => {
    await placeSites(page);
    await showWaiting(page);
    await expect(chip(page)).toBeVisible();
    await badge(page).click();
    await expect(view(page)).toBeVisible();
    await expect(chip(page)).toHaveCount(0);
    await expect.poll(async () => (await stats(page)).centers).toEqual([]);
  });

  test("the marking stays while the player opens an inspector", async ({
    page,
  }) => {
    await placeSites(page);
    await showWaiting(page);
    const [first] = await waitingCenters(page);
    await expect(chip(page)).toBeVisible();
    // a tap on a marked tile opens its inspector as usual
    await expect(async () => {
      await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), first);
      const position = await page.evaluate(
        (c) => window.__solarpunk!.tileToScreen(c),
        first,
      );
      expect(position).not.toBeNull();
      const box = (await page.locator("main canvas").boundingBox())!;
      await page.mouse.click(box.x + position!.x, box.y + position!.y);
      await expect(page.getByTestId("building-info")).toBeVisible({
        timeout: 2000,
      });
    }).toPass({ timeout: 30_000 });
    await expect(chip(page)).toBeVisible();
    expect((await stats(page)).centers.length).toBeGreaterThan(0);
  });

  test("a tick that resolves all sites shows Done and then removes the marking", async ({
    page,
  }) => {
    await placeSites(page);
    await showWaiting(page);
    await expect(chip(page)).toBeVisible();
    await finishConstruction(page);
    // the next tick has no sites left
    await expect(async () => {
      await page.clock.runFor(1000);
      await expect(chip(page)).toHaveAttribute("data-done", "true", {
        timeout: 1000,
      });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByTestId("highlight-reason")).toHaveText("Done ✓");
    expect((await stats(page)).tiles).toBe(0);
    // after 3 seconds chip and marks disappear
    await page.clock.runFor(3000);
    await expect(chip(page)).toHaveCount(0);
  });

  test("the opacity pulses between 35 % and 60 %", async ({ page }) => {
    await placeSites(page);
    await showWaiting(page);
    const seen = new Set<number>();
    await expect(async () => {
      await page.clock.runFor(700);
      const { alpha } = await stats(page);
      expect(alpha).toBeGreaterThanOrEqual(0.35 - 1e-6);
      expect(alpha).toBeLessThanOrEqual(0.6 + 1e-6);
      seen.add(Math.round(alpha * 1000));
      expect(seen.size).toBeGreaterThan(2);
    }).toPass({ timeout: 60_000 });
  });
});

test.describe("with reduced motion", () => {
  test.beforeEach(async ({ page }) => start(page, true));

  test("the opacity of the marks is static", async ({ page }) => {
    await placeSites(page);
    await showWaiting(page);
    await expect(chip(page)).toBeVisible();
    const seen = new Set<number>();
    for (let step = 0; step < 4; step++) {
      await page.clock.runFor(700);
      // a frame renders after the step
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(resolve)),
      );
      seen.add(Math.round((await stats(page)).alpha * 1000));
    }
    expect(seen.size).toBe(1);
  });
});
