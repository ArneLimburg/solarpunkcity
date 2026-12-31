import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { installClockWithNativeFrames, seedRandom } from "./helpers";

// A railway between the camp, where the settlement works, and homes 12 tiles
// away: residents with a job at the other end of the line ride the train, which
// the profile card shows. The weeks run by hand (the clock is paused).

const nextWeek = (page: Page) => page.clock.runFor(1000);

test("on a phone a resident with a job at the other end of a line shows the way by train", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await seedRandom(page, 2);
  await installClockWithNativeFrames(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    for (let q = -6; q <= 20; q++) {
      hooks.addTrack({ q, r: 1 });
    }
    for (const [q, r] of [
      [17, -2],
      [18, -2],
      [19, -2],
      [16, -1],
      [17, -1],
      [18, -1],
      [19, -1],
    ]) {
      hooks.addSolarField({ q, r });
    }
    // homes at the far end of the line, a few steps from a station; the
    // supermarket at the other end is their nearest job, 10 tiles away
    hooks.addSupermarket({ q: 2, r: 0 });
    for (const [q, r] of [
      [12, 0],
      [13, 0],
      [14, 0],
      [12, -1],
      [13, -1],
      [14, -1],
    ]) {
      hooks.addConstructionSite("WoodenHouse", { q, r });
    }
    hooks.finishConstruction();
    hooks.setPopulation(30);
    // the two settlers of the camp are too young to work, so the jobs go to
    // residents of the far homes
    hooks.setResidentAge(1, 4);
    hooks.setResidentAge(2, 4);
  });

  // a week at a time until a resident rides to the supermarket
  let rider: number | undefined;
  await expect(async () => {
    await page.evaluate(() =>
      window.__solarpunk!.addResources({ food: 1000, wood: 100 }),
    );
    await nextWeek(page);
    const ids = await page.evaluate(() =>
      window.__solarpunk!.getSettlers().map(({ id }) => id),
    );
    for (const id of ids) {
      await page.evaluate((i) => window.__solarpunk!.selectSettler(i), id);
      await page.clock.runFor(200);
      const texts = await page.getByTestId("settler-work").allTextContents();
      if (texts.some((text) => /by train/.test(text))) {
        rider = id;
        return;
      }
    }
    expect(rider).toBeDefined();
  }).toPass({ timeout: 120_000 });
  await expect(page.getByTestId("settler-work")).toContainText("Supermarket");
  await expect(page.getByTestId("settler-work")).toContainText("steps");
  await expect(page.getByTestId("settler-work")).toContainText("by train");
  // the panel of their home shows what the residents reach by train and the
  // longest way to work
  await page.getByTestId("settler-home-link").click();
  await expect(page.getByTestId("info-home-rail")).toBeVisible();
  await expect(page.getByTestId("info-home-rail-reach")).toContainText("shops");
  await expect(page.getByTestId("info-home-rail-riders")).toContainText(
    "Residents with a seat",
  );
  await expect(page.getByTestId("info-home-rail-longest")).toContainText(
    "Supermarket",
  );
  await expect(page.getByTestId("info-home-rail-longest")).toContainText(
    "by train",
  );
  expect(errors).toEqual([]);
});
