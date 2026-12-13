import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  installClockWithNativeFrames,
  seedRandom,
} from "./helpers";

const view = (page: Page) => page.getByTestId("statistics-view");
const button = (page: Page) => page.getByTestId("satisfaction-badge");
const historyLength = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getStatistics().history.length);

// nothing runs by itself: a weekly tick must not add history points
async function start(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await installClockWithNativeFrames(page);
  await page.clock.pauseAt(Date.now() + 1000);
  await seedRandom(page, 2);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
}

// opens the statistics and goes to the detail page of a tile
async function openPage(
  page: Page,
  id: "population" | "satisfaction" | "food" | "construction",
) {
  await button(page).click();
  await view(page).getByTestId(`overview-${id}`).click();
  await expect(view(page)).toHaveAttribute("data-page", id);
}

// clicks the settler where it is until its profile opens (it keeps walking)
async function selectSettler(page: Page) {
  const id = (await page.evaluate(() => window.__solarpunk!.getSettlers()))[0]
    .id;
  await expect
    .poll(
      async () => {
        await page.evaluate((settlerId) => {
          const canvas =
            document.querySelector<HTMLCanvasElement>("main canvas")!;
          const position = window.__solarpunk!.settlerToScreen(
            settlerId,
            "body",
          );
          if (!position) {
            return;
          }
          const box = canvas.getBoundingClientRect();
          const x = box.x + position.x;
          const y = box.y + position.y;
          const init = {
            bubbles: true,
            clientX: x,
            clientY: y,
            button: 0,
            pointerId: 1,
            pointerType: "mouse",
            isPrimary: true,
          };
          canvas.dispatchEvent(new PointerEvent("pointermove", init));
          canvas.dispatchEvent(
            new PointerEvent("pointerdown", { ...init, buttons: 1 }),
          );
          canvas.dispatchEvent(new PointerEvent("pointerup", init));
        }, id);
        return page.getByTestId("settler-profile").count();
      },
      { timeout: 150_000, intervals: [300] },
    )
    .toBe(1);
}

test.describe("at 1280 x 720", () => {
  test.beforeEach(async ({ page }) =>
    start(page, { width: 1280, height: 720 }),
  );

  test("opening, closing and resizing add no history points and keep selection and camera", async ({
    page,
  }) => {
    // the live preview of the profile renders slowly on CI runners
    test.setTimeout(240_000);
    await selectSettler(page);
    const before = await historyLength(page);
    const camera = () =>
      page.evaluate(() => window.__solarpunk!.getPreviewStats().mainCamera);
    const cameraBefore = await camera();

    await button(page).click();
    await expect(view(page)).toBeVisible();
    await expect(button(page)).toHaveAttribute("aria-expanded", "true");
    await page.setViewportSize({ width: 900, height: 600 });
    await page.setViewportSize({ width: 1280, height: 720 });
    // the second click closes it
    await button(page).click();
    await expect(view(page)).toHaveCount(0);
    await button(page).click();
    await expect(view(page)).toBeVisible();
    await page.getByTestId("statistics-close").click();
    await expect(view(page)).toHaveCount(0);
    // reopening starts on the overview, also after a detail page
    await button(page).click();
    await view(page).getByTestId("overview-satisfaction").click();
    await expect(view(page)).toHaveAttribute("data-page", "satisfaction");
    await button(page).click();
    await expect(view(page)).toHaveCount(0);
    await button(page).click();
    await expect(view(page)).toHaveAttribute("data-page", "overview");
    await button(page).click();
    await expect(view(page)).toHaveCount(0);

    expect(await historyLength(page)).toBe(before);
    await expect(page.getByTestId("settler-profile")).toHaveCount(1);
    expect(await camera()).toEqual(cameraBefore);
  });

  test("age bars sum to the population and show range and count on a tap", async ({
    page,
  }) => {
    await openPage(page, "population");
    const bars = view(page).getByTestId("statistics-bar");
    expect(await bars.count()).toBeGreaterThan(0);
    const counts = await bars.evaluateAll((items) =>
      items.map((item) => Number(item.getAttribute("data-count"))),
    );
    const population = await page.evaluate(() => {
      const { history } = window.__solarpunk!.getStatistics();
      return history[history.length - 1].population;
    });
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(population);
    // the youngest band is at the bottom, the first bar of the list
    await bars.first().click();
    await expect(page.getByTestId("statistics-tooltip")).toContainText(
      `Age 0–4: ${counts[0]} residents`,
    );
    await expect(page.getByTestId("statistics-stages")).toContainText(
      "Children:",
    );
  });

  test("the food section shows the latest week and stepping back keeps the recorded values", async ({
    page,
  }) => {
    const reports = () =>
      page.evaluate(() => window.__solarpunk!.getStatistics().foodReports);
    // two completed weeks: the clock is paused, so each run is one tick
    await page.clock.runFor(1000);
    await page.clock.runFor(1000);
    await expect.poll(async () => (await reports()).length).toBe(2);
    await openPage(page, "food");
    const value = (key: string) =>
      view(page)
        .getByTestId(`food-${key}`)
        .evaluate((row) => Number(row.getAttribute("data-value")));

    const [first, second] = await reports();
    await expect(view(page).getByTestId("statistics-week")).toHaveAttribute(
      "data-week",
      String(second.week),
    );
    expect(await value("opening")).toBeCloseTo(second.opening, 2);
    expect(await value("closing")).toBeCloseTo(second.closing, 2);
    expect(await value("consumed")).toBeCloseTo(second.consumed.total, 2);
    expect(await value("unmet")).toBeCloseTo(second.unmet, 2);
    expect(await value("lost")).toBeCloseTo(second.lost, 2);

    await view(page).getByTestId("statistics-week-previous").click();
    await expect(view(page).getByTestId("statistics-week")).toHaveAttribute(
      "data-week",
      String(first.week),
    );
    expect(await value("opening")).toBeCloseTo(first.opening, 2);
    expect(await value("closing")).toBeCloseTo(first.closing, 2);

    // another tick passes: the selected week keeps its recorded values
    await page.clock.runFor(1000);
    await expect.poll(async () => (await reports()).length).toBe(3);
    await expect(view(page).getByTestId("statistics-week")).toHaveAttribute(
      "data-week",
      String(first.week),
    );
    expect(await value("closing")).toBeCloseTo(first.closing, 2);
    await expect(
      view(page).getByTestId("statistics-week-previous"),
    ).toBeDisabled();
    await view(page).getByTestId("statistics-week-next").click();
    await view(page).getByTestId("statistics-week-next").click();
    await expect(view(page).getByTestId("statistics-week-next")).toBeDisabled();
  });

  test("clicking the second of two sites of one type selects it and shows it", async ({
    page,
  }) => {
    const first = { q: 3, r: 0 };
    const second = { q: -3, r: 4 };
    const far = { q: 14, r: -7 };
    await page.evaluate(
      ([a, b]) => {
        window.__solarpunk!.addResources({ wood: 100 });
        window.__solarpunk!.addConstructionSite("OrganicHomestead", a);
        window.__solarpunk!.addConstructionSite("OrganicHomestead", b);
      },
      [first, second],
    );
    await page.clock.runFor(1000);
    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__solarpunk!.getStatistics().siteReports.length,
          ),
        { timeout: 30_000 },
      )
      .toBe(1);
    const { sites } = await page.evaluate(
      () => window.__solarpunk!.getStatistics().siteReports[0],
    );
    expect(sites).toHaveLength(2);
    expect(sites[0].type).toBe(sites[1].type);
    expect(sites[0].id).not.toBe(sites[1].id);
    // the camera looks elsewhere, so the second site is out of view
    await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), far);
    // the clock is paused: a short step renders the frame that updates the camera
    await expect
      .poll(
        () => page.evaluate((c) => window.__solarpunk!.tileToScreen(c), second),
        { timeout: 30_000 },
      )
      .toBeNull();

    await openPage(page, "construction");
    await expect(view(page).getByTestId("statistics-site")).toHaveCount(2);
    await view(page).locator(`[data-site-id="${sites[1].id}"]`).click();
    await expect(view(page)).toHaveCount(0);
    await expect(page.getByTestId("building-info")).toHaveAttribute(
      "data-center",
      `${second.q},${second.r}`,
    );
    // the frame that applies the new camera target can take a few seconds
    await expect
      .poll(
        () => page.evaluate((c) => window.__solarpunk!.tileToScreen(c), second),
        { timeout: 30_000 },
      )
      .not.toBeNull();
  });

  test("clicking a site that is already in view selects it and keeps the camera", async ({
    page,
  }) => {
    const spot = { q: 1, r: 0 };
    await page.evaluate((c) => {
      window.__solarpunk!.addResources({ wood: 100 });
      window.__solarpunk!.setCameraTarget(c);
      window.__solarpunk!.addConstructionSite("OrganicHomestead", c);
    }, spot);
    // a slow runner may need more than one step until the tick is recorded
    await expect(async () => {
      await page.clock.runFor(1000);
      expect(
        await page.evaluate(
          () => window.__solarpunk!.getStatistics().siteReports.length,
        ),
      ).toBeGreaterThanOrEqual(1);
    }).toPass({ timeout: 30_000 });
    await expect
      .poll(
        () => page.evaluate((c) => window.__solarpunk!.tileToScreen(c), spot),
        { timeout: 30_000 },
      )
      .not.toBeNull();

    await openPage(page, "construction");
    await view(page).getByTestId("statistics-site").first().click();
    await expect(view(page)).toHaveCount(0);
    await expect(page.getByTestId("building-info")).toHaveAttribute(
      "data-center",
      `${spot.q},${spot.r}`,
    );
    expect(
      await page.evaluate((c) => window.__solarpunk!.tileToScreen(c), spot),
    ).not.toBeNull();
  });

  test("a site that was replaced is listed without a map action", async ({
    page,
  }) => {
    const spot = { q: 3, r: 0 };
    await page.evaluate((c) => {
      window.__solarpunk!.addResources({ wood: 100 });
      window.__solarpunk!.addConstructionSite("OrganicHomestead", c);
    }, spot);
    // a slow runner may need more than one step until the tick is recorded
    await expect(async () => {
      await page.clock.runFor(1000);
      expect(
        await page.evaluate(
          () => window.__solarpunk!.getStatistics().siteReports.length,
        ),
      ).toBeGreaterThanOrEqual(1);
    }).toPass({ timeout: 30_000 });
    // the finished building is demolished: the land holds something else now
    await finishConstruction(page);
    await page.evaluate((c) => window.__solarpunk!.demolishBuilding(c), spot);
    await expect.poll(() => buildingAt(page, spot)).toBe("ClearedLand");

    await openPage(page, "construction");
    const site = view(page).getByTestId("statistics-site");
    await expect(site).toHaveCount(1);
    await expect(site).toBeDisabled();
    await expect(site).toHaveAttribute("title", "No longer on the map");
  });

  test("the ecology and satisfaction sections show the recorded values of the selected week", async ({
    page,
  }) => {
    const recorded = () =>
      page.evaluate(() => {
        const { ecologyReports, satisfactionReports } =
          window.__solarpunk!.getStatistics();
        return { ecologyReports, satisfactionReports };
      });
    // building on a forest tile gives the ecology a source with a change
    await page.evaluate(() => {
      for (const coords of [
        { q: 3, r: -4 },
        { q: 4, r: -4 },
        { q: 5, r: -4 },
        { q: 4, r: -5 },
        { q: 5, r: -5 },
        { q: 3, r: -5 },
      ]) {
        window.__solarpunk!.addWoodStorage(coords);
      }
    });
    // one tick: the cleared tiles are the sources of that week; the clock is
    // paused, so the report does not change while the page is open
    // (repeat the tick until a report with sources exists, a lost tick is not
    // a failure)
    await expect(async () => {
      await page.clock.runFor(1000);
      const { ecologyReports } = await recorded();
      expect(ecologyReports.length).toBeGreaterThan(0);
      expect(
        ecologyReports[ecologyReports.length - 1].sources.length,
      ).toBeGreaterThan(0);
    }).toPass({ timeout: 30_000 });
    await openPage(page, "satisfaction");
    const closing = () =>
      view(page)
        .getByTestId("statistics-ecology")
        .evaluate((section) => Number(section.getAttribute("data-closing")));
    const total = view(page).getByTestId("statistics-satisfaction-total");
    const { ecologyReports } = await recorded();
    const latest = ecologyReports[ecologyReports.length - 1];

    expect(await closing()).toBeCloseTo(latest.closing, 6);
    await expect
      .poll(async () => total.innerText())
      .toBe(
        `${Math.round(await page.evaluate(() => window.__solarpunk!.getSatisfaction()))} %`,
      );
    await expect(
      view(page).getByTestId("satisfaction-factor-ecology"),
    ).toBeVisible();
    await expect(
      view(page).locator("[data-testid^='ecology-source-']"),
    ).toHaveCount(latest.sources.length);
    // the week selector belongs to the food and construction pages only
    await expect(
      view(page).getByTestId("statistics-week-selector"),
    ).toHaveCount(0);
  });

  test("the overview shows nine tiles with a status and leads to the detail pages", async ({
    page,
  }) => {
    await button(page).click();
    const ids = [
      "population",
      "satisfaction",
      "food",
      "housing",
      "labor",
      "energy",
      "construction",
      "education",
      "leisure",
    ];
    await expect(view(page).getByTestId("statistics-overview")).toBeVisible();
    await expect(view(page).locator("[data-testid^='overview-']")).toHaveCount(
      9,
    );
    for (const id of ids) {
      await expect(view(page).getByTestId(`overview-${id}`)).toHaveAttribute(
        "data-status",
        /^(neutral|green|yellow|red)$/,
      );
    }
    // the tiles with a detail page are buttons, the others are not
    for (const id of ["population", "satisfaction", "food", "construction"]) {
      await expect(
        view(page).locator(`button[data-testid='overview-${id}']`),
      ).toHaveCount(1);
    }
    for (const id of ["housing", "labor", "energy", "education", "leisure"]) {
      await expect(
        view(page).locator(`button[data-testid='overview-${id}']`),
      ).toHaveCount(0);
    }

    // more residents than homes turn the housing tile red once a week passed
    await page.evaluate(() => window.__solarpunk!.setPopulation(40));
    await expect(async () => {
      await page.clock.runFor(1000);
      await expect(view(page).getByTestId("overview-housing")).toHaveAttribute(
        "data-status",
        "red",
        { timeout: 1000 },
      );
    }).toPass({ timeout: 30_000 });
    await expect(view(page).getByTestId("overview-housing")).toContainText(
      "Critical",
    );

    // every detail page opens, shows its content and goes back to the overview
    const pages: [string, string][] = [
      ["population", "statistics-stages"],
      ["satisfaction", "statistics-satisfaction-total"],
      ["food", "statistics-week-selector"],
      ["construction", "statistics-week-selector"],
    ];
    for (const [id, content] of pages) {
      await view(page).getByTestId(`overview-${id}`).click();
      await expect(view(page)).toHaveAttribute("data-page", id);
      await expect(view(page).getByTestId(content)).toBeVisible();
      await view(page).getByTestId("statistics-back").click();
      await expect(view(page)).toHaveAttribute("data-page", "overview");
    }

    // closing and opening again starts on the overview
    await view(page).getByTestId("overview-food").click();
    await page.getByTestId("statistics-close").click();
    await button(page).click();
    await expect(view(page)).toHaveAttribute("data-page", "overview");
  });

  test("keyboard focus on a history point shows date and value", async ({
    page,
  }) => {
    await openPage(page, "population");
    const point = view(page).getByTestId("statistics-point-population").first();
    await point.focus();
    await expect(page.getByTestId("statistics-tooltip")).toHaveText(
      /^1 Jan 2030: \d+ residents$/,
    );
    await view(page).getByTestId("statistics-back").click();
    await view(page).getByTestId("overview-satisfaction").click();
    await view(page)
      .getByTestId("statistics-point-satisfaction")
      .first()
      .focus();
    await expect(page.getByTestId("statistics-tooltip")).toHaveText(
      /^1 Jan 2030: satisfaction \d+ %$/,
    );
    await view(page).getByTestId("statistics-all").click();
    await expect(view(page).getByTestId("statistics-all")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(view(page).getByTestId("statistics-table")).toContainText(
      "1 Jan 2030",
    );
    // back to the recent weeks
    await view(page).getByTestId("statistics-recent").click();
    await expect(view(page).getByTestId("statistics-recent")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(view(page).getByTestId("statistics-all")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

test.describe("at 375 x 812", () => {
  test.beforeEach(async ({ page }) => start(page, { width: 375, height: 812 }));

  test("the view fits horizontally and the close button is reachable", async ({
    page,
  }) => {
    await button(page).click();
    const box = (await view(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    const scroll = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(scroll).toBeLessThanOrEqual(375);
    await page.getByTestId("statistics-close").click();
    await expect(view(page)).toHaveCount(0);
  });
});
