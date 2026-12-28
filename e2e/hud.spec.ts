import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { GRID_RADIUS, getRiverCourse } from "../src/engine/board";
import {
  buildingAt,
  finishConstruction,
  grantWood,
  openDropdown,
  selectBuilding,
  tilePosition,
} from "./helpers";

const hudState = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getHudState());

// left edges of the entries that exist from the start: they must not move
const entryPositions = (page: Page) =>
  Promise.all(
    ["population", "workers", "food", "wood"].map(
      async (id) =>
        (await page.getByTestId(`hud-${id}-button`).boundingBox())!.x,
    ),
  );

async function start(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("hud")).toBeVisible();
}

test("the entries do not move across weekly ticks and when a warning appears", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await start(page);
  // the missing wood storage is already a warning
  await expect(page.getByTestId("status-wood")).toContainText("warning");
  const positions = await entryPositions(page);
  const { week } = await hudState(page);
  await expect
    .poll(async () => (await hudState(page)).week, { timeout: 30000 })
    .toBeGreaterThanOrEqual(week + 2);
  expect(await entryPositions(page)).toEqual(positions);
  // the wood storage removes that warning
  await grantWood(page);
  await expect(page.getByTestId("status-wood")).not.toContainText("warning", {
    timeout: 30000,
  });
  expect(await entryPositions(page)).toEqual(positions);
  // a sawmill without energy adds the energy entry with a warning
  const origin = { q: 0, r: 0 };
  await expect(async () => {
    if ((await buildingAt(page, origin)) === "Sawmill") return;
    // the weekly ticks of a slow runner use up the wood meanwhile
    await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
    // clears a blueprint left over from the last try, which would be toggled off
    await page.keyboard.press("Escape");
    await selectBuilding(page, "Production", "Sawmill");
    const { x, y } = await tilePosition(page, origin);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect
      .poll(() => buildingAt(page, origin), { timeout: 8000 })
      .toBe("Sawmill");
  }).toPass({ timeout: 90000 });
  await finishConstruction(page);
  await expect(page.getByTestId("status-energy")).toContainText("warning");
  expect(await entryPositions(page)).toEqual(positions);
});

test("the dropdowns show the values of the game", async ({ page }) => {
  await start(page);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk!.addResources({ food: 50 }));

  const food = await openDropdown(page, "food");
  await expect(async () => {
    const resources = await page.evaluate(() =>
      window.__solarpunk!.getResources(),
    );
    await expect(food.getByTestId("row-Stock")).toContainText(
      `${Math.floor(resources.food)} /`,
      { timeout: 5_000 },
    );
  }).toPass();
  await expect(food.getByTestId("row-Balance")).toContainText("/ wk");
  await page.keyboard.press("Escape");
  await expect(food).toHaveCount(0);

  const wood = await openDropdown(page, "wood");
  await expect(async () => {
    const resources = await page.evaluate(() =>
      window.__solarpunk!.getResources(),
    );
    await expect(wood.getByTestId("row-Stock")).toContainText(
      `${Math.floor(resources.wood)} /`,
      { timeout: 5_000 },
    );
  }).toPass();
  await page.keyboard.press("Escape");

  // energy: produced and used of the last week
  const river = getRiverCourse(GRID_RADIUS)[10];
  await page.evaluate((c) => window.__solarpunk!.addHydroPowerPlant(c), river);
  await finishConstruction(page);
  const energy = await openDropdown(page, "energy");
  await expect(async () => {
    const { energyProduced, energyUsed } = await hudState(page);
    expect(energyProduced).toBeGreaterThan(0);
    await expect(energy.getByTestId("row-Produced")).toContainText(
      String(Math.floor(energyProduced)),
      { timeout: 5_000 },
    );
    await expect(energy.getByTestId("row-Used")).toContainText(
      String(Math.floor(energyUsed)),
      { timeout: 5_000 },
    );
  }).toPass();
  await page.keyboard.press("Escape");

  // after two completed weeks the change since the previous week is shown
  await expect
    .poll(async () => (await hudState(page)).previousWeek !== undefined, {
      timeout: 30000,
    })
    .toBe(true);
  const food2 = await openDropdown(page, "food");
  await expect(food2.getByTestId("row-Change")).toContainText(/▲|▼|±0/);
});

const phoneSizes = [
  { width: 320, height: 640 },
  { width: 360, height: 740 },
  { width: 412, height: 915 },
  { width: 740, height: 360 },
];

// The stocks are capped by the storage capacity at every weekly tick, so the row is
// measured in one synchronous step with the numbers written into the entries:
// three digits everywhere, `food` digits for the food. Everything the HUD can show
// is unlocked by the fixture.
async function expectSlimRow(page: Page, food: string) {
  const row = await page.evaluate((foodDigits) => {
    const hud = document.querySelector("[data-testid=hud]")!;
    for (const value of Array.from(hud.querySelectorAll(".hud-value"))) {
      value.textContent = "123";
    }
    document.querySelector(
      "[data-testid=status-food] .hud-value",
    )!.textContent = foodDigits;
    const box = hud.getBoundingClientRect();
    const badge = document
      .querySelector("[data-testid=satisfaction-badge]")!
      .getBoundingClientRect();
    const buttons = Array.from(
      hud.querySelectorAll(":scope > .hud-dropdown > button"),
    );
    return {
      height: box.height,
      gap: badge.left - box.right,
      count: buttons.length,
      // every button lies in the row and shows all of its content
      inside: buttons.every((button) => {
        const rect = button.getBoundingClientRect();
        return (
          rect.top >= box.top - 1 &&
          rect.bottom <= box.bottom + 1 &&
          rect.right <= box.right + 1 &&
          button.scrollWidth <= button.clientWidth + 1
        );
      }),
    };
  }, food);
  expect(row.height).toBeLessThanOrEqual(48);
  expect(row.gap).toBeGreaterThanOrEqual(0);
  expect(row.count).toBeGreaterThan(4);
  expect(row.inside).toBe(true);
}

test.describe("on a desktop", () => {
  test.use({ locale: "de-DE" });

  test("all entries and the date are in one slim row at 1280 x 800", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    // a finished sawmill adds the planks entry (capacity) and the energy entry (it
    // has no energy), so that all 13 entries exist
    await grantWood(page);
    await page.evaluate(() => {
      window.__solarpunk!.addResources({ wood: 100 });
      window.__solarpunk!.addConstructionSite("Sawmill", { q: 0, r: 0 });
    });
    await expect
      .poll(() => buildingAt(page, { q: 0, r: 0 }), { timeout: 15000 })
      .toBe("Sawmill");
    // the entries follow the state of the next weekly tick: finish again until they show
    await expect(async () => {
      await finishConstruction(page);
      await expect(page.getByTestId("status-planks")).toBeVisible({
        timeout: 2000,
      });
      await expect(page.getByTestId("status-energy")).toBeVisible({
        timeout: 2000,
      });
    }).toPass({ timeout: 60000 });
    await expectSlimRow(page, "123");
    // nothing is hidden: the row holds every entry, the date is at its right end
    await expect(
      page.locator("[data-testid=hud] [data-testid^=status-]"),
    ).toHaveCount(13);
    await expect(page.getByTestId("hud-more-button")).toHaveCount(0);
    const row = await page.evaluate(() => {
      const hud = document
        .querySelector("[data-testid=hud]")!
        .getBoundingClientRect();
      const date = document
        .querySelector("[data-testid=hud-date-button]")!
        .getBoundingClientRect();
      const last = Array.from(
        document.querySelectorAll("[data-testid=hud] [data-testid^=status-]"),
      )
        .pop()!
        .getBoundingClientRect();
      return {
        dateRight: hud.right - date.right,
        afterEntries: date.left - last.right,
        chip: document.querySelector("[data-testid=hud-date-chip]") !== null,
      };
    });
    expect(row.dateRight).toBeLessThanOrEqual(16);
    expect(row.afterEntries).toBeGreaterThanOrEqual(0);
    expect(row.chip).toBe(false);
  });

  for (const size of [
    { width: 600, height: 800 },
    { width: 800, height: 600 },
  ]) {
    test(`the row does not wrap and the list holds the hidden entries at ${size.width} x ${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await start(page);
      await expectSlimRow(page, "123");
      const more = page.getByTestId("hud-more-button");
      await expect(more).toBeVisible();
      const shown = await page
        .locator("[data-testid=hud] [data-testid^=status-]")
        .evaluateAll((entries) =>
          entries.map((entry) => entry.getAttribute("data-testid")!.slice(7)),
        );
      await more.click();
      const listed = await page
        .locator("[data-testid^=hud-list-]")
        .evaluateAll((rows) =>
          rows.map((row) => row.getAttribute("data-testid")!.slice(9)),
        );
      expect(listed.length).toBeGreaterThan(shown.length);
      for (const id of shown) expect(listed).toContain(id);
      // the badge is not covered by the row or its panel
      const badge = (await page
        .getByTestId("satisfaction-badge")
        .boundingBox())!;
      const panel = (await page.getByTestId("hud-more").boundingBox())!;
      expect(panel.x + panel.width).toBeLessThanOrEqual(size.width);
      expect(panel.x).toBeGreaterThanOrEqual(0);
      const hud = (await page.getByTestId("hud").boundingBox())!;
      expect(hud.x + hud.width).toBeLessThanOrEqual(badge.x);
    });
  }
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true });

  test.describe("in German", () => {
    test.use({ locale: "de-DE" });

    for (const size of phoneSizes) {
      test(`the HUD is one slim row at ${size.width} x ${size.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        await start(page);
        await expectSlimRow(page, "123");
      });
    }

    test("the date chip shows only the date, the statistics tile shows the size", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await start(page);
      await page.evaluate(() => {
        window.__solarpunk!.addResources({ food: 100000 });
        window.__solarpunk!.setPopulation(100);
      });
      await expect(page.getByTestId("hud-city-size")).toHaveCount(0);
      await expect(page.getByTestId("hud-date-chip")).not.toContainText(
        "Siedlung",
      );
      await page.getByTestId("satisfaction-badge").click();
      const tile = page.getByTestId("overview-population");
      const size = page.getByTestId("city-size-population");
      await expect(size).toHaveText("Siedlung", { timeout: 15000 });
      const tileBox = (await tile.boundingBox())!;
      const sizeBox = (await size.boundingBox())!;
      expect(sizeBox.x).toBeGreaterThanOrEqual(tileBox.x);
      expect(sizeBox.x + sizeBox.width).toBeLessThanOrEqual(
        tileBox.x + tileBox.width,
      );
    });

    test("a food stock of four digits fits at 360 px", async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await start(page);
      await expectSlimRow(page, "1234");
    });
  });

  test("the HUD, badge, date chip and Build button cover at most 20 % of a landscape phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    await start(page);
    const boxes = await Promise.all(
      [
        page.getByTestId("hud"),
        page.getByTestId("satisfaction"),
        page.getByTestId("hud-date-chip"),
        page.locator(".hud-fab-main"),
      ].map(async (locator) => (await locator.boundingBox())!),
    );
    const area = boxes.reduce((sum, box) => sum + box.width * box.height, 0);
    expect(area).toBeLessThanOrEqual(0.2 * 740 * 360);
  });

  test("a building without energy shows the energy entry in red", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await start(page);
    await expect(page.getByTestId("hud-energy-button")).toHaveCount(0);
    await page.evaluate(() =>
      window.__solarpunk!.addWaterworks({ q: 1, r: 0 }),
    );
    await finishConstruction(page);
    const energy = page.getByTestId("hud-energy-button");
    await expect(energy).toBeVisible();
    await expect(energy).toHaveClass(/error/);
    await expect(page.getByTestId("status-energy")).toContainText("warning");
    // the row has four entries: the warning replaced the last one without a warning
    await expect(page.locator("[data-testid=hud] button")).toHaveCount(5);
  });

  test("the row shows four entries in portrait and more in landscape", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await start(page);
    const entries = page.locator(
      "[data-testid=hud] > .hud-dropdown:not(:last-child)",
    );
    await expect(entries).toHaveCount(4);
    await page.setViewportSize({ width: 740, height: 360 });
    await expect(async () => {
      expect(await entries.count()).toBeGreaterThan(4);
    }).toPass({ timeout: 30_000 });
    // under load the resize event may arrive before the new size is
    // readable, so the size is set again until the row has followed
    await expect(async () => {
      await page.setViewportSize({ width: 360, height: 740 });
      await expect(entries).toHaveCount(4, { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
  });

  test("the badge is as wide as it is high", async ({ page }) => {
    for (const size of [phoneSizes[1], { width: 1280, height: 720 }]) {
      await page.setViewportSize(size);
      await start(page);
      const box = (await page.getByTestId("satisfaction-badge").boundingBox())!;
      expect(box.width).toBeCloseTo(box.height, 0);
    }
  });

  test("every entry of the list opens its dropdown by tap and by keyboard", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await start(page);
    // a power plant keeps the energy entry
    const river = getRiverCourse(GRID_RADIUS)[10];
    await page.evaluate(
      (c) => window.__solarpunk!.addHydroPowerPlant(c),
      river,
    );
    await finishConstruction(page);
    const more = page.getByTestId("hud-more-button");
    await expect(page.getByTestId("hud-list-construction")).toHaveCount(0);
    await expect
      .poll(
        async () => {
          await page.keyboard.press("Escape");
          await more.click();
          return page.getByTestId("hud-list-energy").count();
        },
        { timeout: 30_000 },
      )
      .toBe(1);
    const ids = await page
      .locator("[data-testid^=hud-list-]")
      .evaluateAll((rows) =>
        rows.map((row) => row.getAttribute("data-testid")!.slice(9)),
      );
    expect(ids.length).toBeGreaterThan(8);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("hud-more")).toHaveCount(0);
    for (const [index, id] of ids.entries()) {
      const row = page.getByTestId(`hud-list-${id}`);
      // by tap
      await more.click();
      // the list scrolls when it is longer than the screen
      await row.scrollIntoViewIfNeeded();
      const box = (await row.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByTestId(`hud-${id}`)).toBeVisible();
      await expect(page.getByTestId("hud-more")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId(`hud-${id}`)).toHaveCount(0);
      // by keyboard, from the other end of the list
      await more.click();
      await page.getByTestId(`hud-list-${ids[ids.length - 1 - index]}`).focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByTestId(`hud-${ids[ids.length - 1 - index]}`),
      ).toBeVisible();
      await page.keyboard.press("Escape");
    }
  });

  test("the date chip opens upwards and the dropdowns stay inside the screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await start(page);
    await page.getByTestId("hud-date-button").click();
    const panel = (await page.getByTestId("hud-date").boundingBox())!;
    const chip = (await page.getByTestId("hud-date-chip").boundingBox())!;
    expect(panel.y + panel.height).toBeLessThanOrEqual(chip.y);
    expect(panel.y).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(320);
    await page.keyboard.press("Escape");
    await page.getByTestId("hud-population-button").click();
    const population = (await page
      .getByTestId("hud-population")
      .boundingBox())!;
    expect(population.x).toBeGreaterThanOrEqual(0);
    expect(population.x + population.width).toBeLessThanOrEqual(320);
  });
});
