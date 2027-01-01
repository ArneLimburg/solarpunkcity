import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  installClockWithNativeFrames,
  keepFed,
  selectBuilding,
  tilePosition,
} from "./helpers";

const origin = { q: 0, r: 0 };
// the 800x600 viewport has the panels at the bottom left, keep the tiles above
const farm = { q: 0, r: -3 }; // center of the 7 tile farm
const farmEdge = { q: 1, r: -3 };
// between the 320 px wide panels at the left and the right of the 800x600 viewport
const house = { q: -1, r: 0 };
// below the HUD, whose resource row wraps and covers the upper tiles
const forest = { q: -2, r: 1 };

const info = (page: Page) => page.getByTestId("building-info");

// the work as the panel shows it: nearest whole number, "<1" below 0.5
const wholeWork = (work: number) =>
  work < 1e-9
    ? "0"
    : Math.round(work) === 0
      ? "<1"
      : Math.round(work).toLocaleString("en");

async function click(page: Page, coords: { q: number; r: number }) {
  const { x, y } = await tilePosition(page, coords);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
}

async function place(
  page: Page,
  category: string,
  type: string,
  label: string,
  coords: { q: number; r: number },
  size = 1,
) {
  await selectBuilding(page, category, label);
  const { x, y } = await tilePosition(page, coords);
  await page.mouse.move(x, y, { steps: 5 });
  // the click builds on the hovered footprint, so wait until the ring covers it
  await expect
    .poll(
      () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
      { timeout: 30_000 },
    )
    .toBe(size);
  await page.mouse.click(x, y);
  // software rendering can delay the click handling for seconds
  await expect
    .poll(
      () =>
        page.evaluate((c) => window.__solarpunk?.getBuildingType(c), coords),
      { timeout: 30_000 },
    )
    .toBe(type);
  // the type stays selected after placing, Escape ends the build mode
  await page.keyboard.press("Escape");
  await expect(info(page)).toHaveCount(0);
}

async function setup(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page); // the wood storages raise the cap of the wood
  await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
  await place(
    page,
    "Supplies",
    "OrganicHomestead",
    "Organic homestead",
    origin,
  );
  await place(page, "Supplies", "Farm", "Farm", farm, 7);
  await place(
    page,
    "Residential",
    "AppartmentBuilding",
    "Apartment building",
    house,
  );
}

test("opens, updates, switches and closes the building info", async ({
  page,
}) => {
  // software rendering makes every pointer move slow, a loaded CI shard needs minutes
  test.setTimeout(360_000);
  await setup(page);

  // placing did not open the panel; the site of the house has no data yet
  await click(page, house);
  await expect(info(page)).toContainText("Apartment building");
  await expect(info(page).getByTestId("info-center")).toHaveText("-1, 0");
  await expect(info(page).getByTestId("info-no-data")).toHaveCount(0);
  await expect(info(page).getByTestId("info-progress")).toHaveText(
    /^\d+% complete$/,
  );
  await expect(info(page).getByTestId("info-remaining-work")).toContainText(
    "worker-weeks",
  );
  await expect(info(page).getByTestId("info-builders")).toContainText("/ 6");
  await expect(info(page).getByTestId("info-residents")).toHaveCount(0);
  // the map label shows the same value; compare both in one read, because the
  // percentage can change between two reads when the settlers are slow
  await expect
    .poll(
      async () => {
        const text = await info(page)
          .getByTestId("info-progress")
          .textContent();
        const label = await page.evaluate(
          () => window.__solarpunk?.getProgressLabels()[0]?.text,
        );
        return label === `${text?.replace(/ complete$/, "")}`;
      },
      { timeout: 30_000 },
    )
    .toBe(true);

  // the house needs planks that do not exist, so nobody builds it
  await expect(info(page).getByTestId("info-waiting")).toHaveText(
    "Waiting for builders",
  );
  await expect(info(page).getByTestId("info-progress")).toHaveText(
    "0% complete",
  );

  // after the construction and the next tick the last week is shown
  await finishConstruction(page);
  // the tick runs in real time and software rendering can delay it for seconds
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk?.getProgressLabels()), {
      timeout: 30_000,
    })
    .toEqual([]);
  await expect(info(page).getByTestId("info-last-week")).toBeVisible();
  await expect(info(page).getByTestId("info-no-data")).toHaveCount(0);
  await expect(info(page).getByTestId("info-residents-count")).toHaveText(
    "0 / 15",
  );
  await expect(info(page).getByTestId("info-no-residents")).toBeVisible();

  // the farm is more efficient, so the homestead is not needed
  // software rendering can delay or swallow a click, so click again until the panel shows it
  await expect(async () => {
    await click(page, origin);
    await expect(info(page)).toContainText("Organic homestead", {
      timeout: 5_000,
    });
  }).toPass({ timeout: 60_000 });
  await expect(info(page).getByTestId("info-center")).toHaveText("0, 0");
  await expect(info(page).getByTestId("info-ecology")).toHaveText(/\+1$/);
  await expect(info(page).getByTestId("info-workers")).toHaveText(
    "Workers 0 / 2",
  );
  // the status is the one of the last tick, which can still lack workers right after the
  // construction, so wait for a tick that covers the demand with the farm; a full food
  // stock keeps the target at the demand, so that the few workers suffice for the farm
  await keepFed(page);
  await expect(info(page).getByTestId("info-status")).toHaveText("Not needed", {
    timeout: 30_000,
  });
  // the efficiency depends on weather and season; compare the panel with the
  // value of the game in one read, because a tick can change it between two reads
  await expect
    .poll(
      async () => {
        const text = await info(page)
          .getByTestId("info-field-efficiency")
          .textContent();
        const percent = await page.evaluate(() =>
          window.__solarpunk?.getFieldEfficiency(),
        );
        return text === `Field efficiency ${percent}%`;
      },
      { timeout: 30_000 },
    )
    .toBe(true);

  // any footprint tile selects the farm; the panel shows its center
  await click(page, farmEdge);
  await expect(info(page)).toContainText("Farm");
  await expect(info(page).getByTestId("info-center")).toHaveText("0, -3");
  await expect(info(page).getByTestId("info-ecology")).toHaveText(/\+1$/);
  await expect(info(page).getByTestId("info-workers")).toHaveText(
    /Workers \d+ \/ 4/,
  );
  await expect(
    info(page).getByTestId("info-produced").getByTestId("info-food"),
  ).toBeVisible();

  // switching to the apartment building; a settler in front of the tile can take
  // the click, so it is repeated until the info shows the building (a click on
  // the selected building would close it, hence the check before each click)
  await expect(async () => {
    if (
      !(
        await info(page)
          .innerText()
          .catch(() => "")
      ).includes("Appartment")
    ) {
      await page.keyboard.press("Escape");
      await click(page, house);
    }
    await expect(info(page)).toContainText("Apartment building", {
      timeout: 5_000,
    });
  }).toPass({ timeout: 60_000 });

  // the same building again closes it
  await click(page, house);
  await expect(info(page)).toHaveCount(0);

  // forest never opens it and closes it
  await click(page, forest);
  await expect(info(page)).toHaveCount(0);
  await click(page, origin);
  await expect(info(page)).toBeVisible();
  await click(page, forest);
  await expect(info(page)).toHaveCount(0);

  // Escape closes it
  await click(page, origin);
  await expect(info(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(info(page)).toHaveCount(0);

  // selecting a building type closes it and builds instead of selecting
  await click(page, origin);
  await expect(info(page)).toBeVisible();
  await selectBuilding(page, "Supplies", "Organic homestead");
  await expect(info(page)).toHaveCount(0);
  await click(page, forest);
  await expect(info(page)).toHaveCount(0);
});

test("the building info is a bottom panel on narrow screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await click(page, origin);
  await expect(info(page)).toContainText("Settlers' camp");
  const box = (await info(page).boundingBox())!;
  expect(box.y + box.height).toBeGreaterThan(812 - 20);
  // a panel with a resident list and an image may use up to 75 % of the viewport
  expect(box.height).toBeLessThanOrEqual(812 * 0.75 + 1);
});

test("the close button closes the building info on the right", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await click(page, origin);
  await expect(info(page)).toContainText("Settlers' camp");
  const box = (await info(page).boundingBox())!;
  expect(box.x + box.width / 2).toBeGreaterThan(400);
  await page.getByRole("button", { name: "Close building info" }).click();
  await expect(info(page)).toHaveCount(0);
});

for (const size of [
  { width: 800, height: 600 },
  { width: 375, height: 812 },
]) {
  test(`building, profile and home link are connected at ${size.width} x ${size.height}`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(size);
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await click(page, origin);
    await expect(info(page).getByTestId("info-residents-count")).toHaveText(
      "2 / 2",
    );
    const links = info(page).getByTestId("info-resident-list").locator("a");
    await expect(links).toHaveCount(2);
    const name = (await links.first().textContent())!;

    // a name opens the profile instead of the building
    await links.first().click();
    await expect(page.getByTestId("settler-name")).toHaveText(name);
    await expect(info(page)).toHaveCount(0);
    await expect(page.getByTestId("settler-home-link")).toHaveText(
      "Settlers' camp",
    );

    // the home link switches back
    // (the link is re-rendered all the time, which keeps a real click from
    // landing under software rendering, so dispatch the click event)
    await expect(async () => {
      // an earlier dispatch may have taken effect after its check ran
      if ((await page.getByTestId("settler-profile").count()) > 0) {
        await page
          .getByTestId("settler-home-link")
          .dispatchEvent("click", undefined, { timeout: 10_000 });
      }
      await expect(page.getByTestId("settler-profile")).toHaveCount(0, {
        timeout: 5_000,
      });
    }).toPass({ timeout: 150_000 });
    await expect(info(page).getByTestId("info-center")).toHaveText("0, 0");
  });
}

test("the profile shows a settler without a home as unhoused", async ({
  page,
}) => {
  test.setTimeout(240_000);
  // no week is calculated: with the camp replaced by a site nothing produces
  // food, and hunger would let the settlers leave before one is tapped; the
  // frozen time also keeps the settlers standing still for the taps
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
  // building over the camp leaves the settlers without a home
  await selectBuilding(page, "Materials", "Sawmill");
  const { x, y } = await tilePosition(page, origin);
  await page.mouse.move(x, y, { steps: 5 });
  await expect
    .poll(
      () => page.evaluate(() => window.__solarpunk?.getRingTiles().length),
      {
        timeout: 30_000,
      },
    )
    .toBe(1);
  await page.mouse.click(x, y);
  // software rendering can delay the click handling for seconds
  await expect
    .poll(
      () =>
        page.evaluate((c) => window.__solarpunk?.getBuildingType(c), origin),
      { timeout: 30_000 },
    )
    .toBe("Sawmill");
  await page.keyboard.press("Escape");

  // tap a settler until the profile opens (they keep walking)
  const canvas = (await page.locator("main canvas").boundingBox())!;
  await expect
    .poll(
      async () => {
        // any settler will do; the roster can change, so read it every time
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
          if ((await page.getByTestId("settler-profile").count()) === 1) {
            break;
          }
        }
        return page.getByTestId("settler-profile").count();
      },
      { timeout: 120_000, intervals: [300] },
    )
    .toBe(1);
  await expect(page.getByTestId("settler-home")).toContainText("Unhoused");
  await expect(page.getByTestId("settler-home-link")).toHaveCount(0);
});

test("the site panel shows the schedule and the label has a transparent background", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await setup(page);
  await click(page, house);
  const read = () =>
    page.evaluate(() =>
      window.__solarpunk?.getConstructionReport({ q: -1, r: 0 }),
    );
  // the weekly tick can change the values between two reads, so retry both
  await expect(async () => {
    const report = (await read())!;
    await expect(info(page).getByTestId("info-progress")).toHaveText(
      `${report.percent}% complete`,
      { timeout: 1000 },
    );
    await expect(info(page).getByTestId("info-remaining-work")).toContainText(
      `${wholeWork(report.remainingWork)} worker-weeks`,
      { timeout: 1000 },
    );
    await expect(info(page).getByTestId("info-builders")).toContainText(
      `${report.builders} /`,
      { timeout: 1000 },
    );
    await expect(info(page).getByTestId("info-original-plan")).toContainText(
      `${report.originalPlan} week`,
      { timeout: 1000 },
    );
    expect(await read()).toEqual(report);
  }).toPass({ timeout: 30_000 });

  // with free labor but no planks the house waits for materials
  await keepFed(page);
  await expect(async () => {
    // a weekly tick can change the population again: set it on every attempt
    await page.evaluate(() => window.__solarpunk?.setPopulation(40));
    expect((await read())?.status).toBe("waitingForMaterials");
    await expect(info(page).getByTestId("info-waiting")).toHaveText(
      /^Waiting for materials(: \d+(\.\d)? (wood|planks) missing)?$/,
      { timeout: 1000 },
    );
    expect((await read())?.status).toBe("waitingForMaterials");
  }).toPass({ timeout: 60_000 });

  // the label keeps the percentage; its corners are transparent
  await expect
    .poll(
      () =>
        page.evaluate(() => window.__solarpunk?.getProgressLabels()[0]?.text),
      { timeout: 30_000 },
    )
    .toMatch(/^\d+%$/);
  const alpha = (x: number, y: number) =>
    page.evaluate(
      ([px, py]) => window.__solarpunk?.getProgressLabelAlpha(px, py),
      [x, y],
    );
  for (const [x, y] of [
    [0, 0],
    [255, 0],
    [0, 127],
    [255, 127],
  ]) {
    expect(await alpha(x, y)).toBe(0);
  }
  const inside = (await alpha(20, 64))!;
  expect(inside).toBeGreaterThan(0);
  expect(inside).toBeLessThan(255);

  // the open inspector switches to the finished building
  await finishConstruction(page);
  await expect(info(page).getByTestId("info-construction")).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(info(page).getByTestId("info-last-week")).toBeVisible({
    timeout: 30_000,
  });
});

test("the info shows the wood stock and the weeks left of a construction", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await place(page, "Materials", "WoodStorage", "Log yard", forest);
  // the stock is only shown for a finished storage, so do not wait for settlers
  await finishConstruction(page);
  await expect(async () => {
    // a click on the selected building would close it
    if ((await info(page).count()) === 0) await click(page, forest);
    await expect(info(page).getByTestId("info-wood-stock")).toContainText(
      "Wood stock",
      { timeout: 2000 },
    );
  }).toPass({ timeout: 60_000 });
  await page.keyboard.press("Escape");

  // the settlers work on the sawmill, so the estimate appears
  await place(page, "Materials", "Sawmill", "Sawmill", farm);
  await click(page, farm);
  await expect(info(page).getByTestId("info-weeks")).toContainText("left", {
    timeout: 60_000,
  });
});

test("the info panel reflects a housing change", async ({ page }) => {
  test.setTimeout(300_000);
  // no week is calculated: with the camp replaced by a site nothing produces
  // food, and hunger would shrink the population while the test is slow
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await page.evaluate(() => window.__solarpunk?.addResources({ wood: 100 }));
  // farther from the camp than the shared house tile: the settlers standing
  // there would take the click and open their profile instead of the info
  const home = { q: -2, r: 1 };
  await place(
    page,
    "Residential",
    "AppartmentBuilding",
    "Apartment building",
    home,
  );
  await finishConstruction(page);
  // hide the figures (the rules are unaffected): a settler in front of the
  // tile would take the click on slow runners
  await page.evaluate(() => window.__solarpunk?.showSettlers(0));
  const count = info(page).getByTestId("info-residents-count");
  const profile = page.getByTestId("settler-profile");
  // the first click may be swallowed while the site turns into the model
  let attempt = 0;
  const expectCount = (text: string) =>
    expect(async () => {
      // a settler that was hit by an earlier click hides the info
      if ((await profile.count()) > 0) {
        await page
          .getByRole("button", { name: "Close settler profile" })
          .click();
      }
      // leave a build mode that is still active: it would take the click
      await page.keyboard.press("Escape");
      await expect
        .poll(
          () =>
            page.evaluate((c) => window.__solarpunk?.getBuildingType(c), home),
          { timeout: 3_000 },
        )
        .toBe("AppartmentBuilding");
      // a settler in front of the tile takes the click: aim elsewhere
      const { x, y } = await tilePosition(page, home);
      const dy = [0, 12, -12, 20, -20, 6][attempt++ % 6];
      // hover first (the pointer handler selects on the tile it hovers)
      await page.mouse.move(x - 3, y + dy, { steps: 3 });
      await page.mouse.move(x, y + dy, { steps: 5 });
      await page.mouse.click(x, y + dy);
      await expect(count).toHaveText(text, { timeout: 5_000 });
    }).toPass({ timeout: 120_000 });
  await expectCount("0 / 15");
  await page.keyboard.press("Escape");

  // building over the camp moves both settlers into the apartment building
  await place(
    page,
    "Supplies",
    "OrganicHomestead",
    "Organic homestead",
    origin,
  );
  await expectCount("2 / 15");
  const links = info(page).getByTestId("info-resident-list").locator("a");
  await expect(links).toHaveCount(2);

  // the profile links to the apartment building
  await links.first().click();
  await expect(page.getByTestId("settler-home-link")).toHaveText(
    "Apartment building",
  );
});

test("the home panel shows the neighborhood of the last week", async ({
  page,
}) => {
  test.setTimeout(180_000); // software rendering makes every pointer move slow
  await setup(page);
  const neighborhood = info(page).getByTestId("info-neighborhood");

  // a construction site shows no neighborhood
  await click(page, house);
  await expect(info(page).getByTestId("info-progress")).toBeVisible();
  await expect(neighborhood).toHaveCount(0);

  await finishConstruction(page);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk?.getProgressLabels()), {
      timeout: 30_000,
    })
    .toEqual([]);
  // the homestead next to the house is the nearest food source
  await expect(async () => {
    await click(page, house);
    await expect(neighborhood).toBeVisible({ timeout: 2_000 });
    await expect(neighborhood.getByTestId("info-neighborhood-food")).toHaveText(
      /✓.*Organic homestead · 2 steps 🚶$/,
      { timeout: 2_000 },
    );
  }).toPass({ timeout: 120_000 });

  // a staffed bike workshop nearby gives the residents bike reach; enough
  // fed residents make sure that labor is left to staff it
  await keepFed(page);
  await page.evaluate(() => window.__solarpunk?.setPopulation(40));
  await page.evaluate(() =>
    window.__solarpunk?.addBikeWorkshop({ q: -2, r: 0 }),
  );
  await expect(async () => {
    await click(page, house);
    await expect(neighborhood).toBeVisible({ timeout: 2_000 });
    await expect(
      neighborhood.getByTestId("info-neighborhood-food-mode"),
    ).toHaveText("🚲", { timeout: 2_000 });
  }).toPass({ timeout: 120_000 });

  // small children in the home show how many of them have a daycare place
  await page.evaluate(() => {
    for (const { id } of window.__solarpunk!.getSettlers()) {
      window.__solarpunk!.setResidentAge(id, 3);
    }
  });
  await expect(async () => {
    await click(page, house);
    await expect(
      neighborhood.getByTestId("info-neighborhood-daycare"),
    ).toContainText("small children have a daycare place", { timeout: 2_000 });
  }).toPass({ timeout: 120_000 });
});
