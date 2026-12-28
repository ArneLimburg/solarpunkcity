import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { installClockWithNativeFrames } from "./helpers";

const NEIGHBORS = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

// no week is calculated, so nobody works or visits a garden and nobody starves;
// the camp is the home of both settlers
async function start(page: Page) {
  await installClockWithNativeFrames(page);
  // walkOn runs the faked clock forward in small steps; without this the
  // weekly interval (1 s) would fire after a few rounds and give the settlers
  // a job
  await page.addInitScript(() => {
    const original = window.setInterval.bind(window);
    window.setInterval = ((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) =>
      original(
        handler,
        timeout === 1000 ? 2_147_483_647 : timeout,
        ...args,
      )) as typeof window.setInterval;
  });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
}

// taps the settlers until a profile opens (they keep walking)
// (`idle`: only settlers without a job, a working settler takes no trips home)
async function openProfile(page: Page, idle = false) {
  const canvas = (await page.locator("main canvas").boundingBox())!;
  await expect
    .poll(
      async () => {
        const positions = await page.evaluate((onlyIdle) => {
          const hooks = window.__solarpunk!;
          return hooks
            .getSettlers()
            .filter(
              (s) => !onlyIdle || hooks.getSettlerActivity(s.id) !== "Working",
            )
            .map((s) => hooks.settlerToScreen(s.id, "body"));
        }, idle);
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
}

// the clock is paused: a check inside walkOn must not wait long in real time
const QUICK = { timeout: 300 };

// lets the settlers walk on in small steps until the check passes; with
// `until` each round stops as soon as the selected settler does that activity
const walkOn = (page: Page, check: () => Promise<void>, until?: string) =>
  expect(async () => {
    await page.evaluate((target) => {
      const hooks = window.__solarpunk!;
      for (let i = 0; i < 200; i++) {
        hooks.advanceSettlers(0.25);
        const { id } = hooks.getSettlerMarker();
        if (target && hooks.getSettlerActivity(id!) === target) {
          return;
        }
      }
    }, until);
    // the profile refreshes on a (faked) interval of 200 ms
    await page.clock.runFor(200);
    await check();
  }).toPass({ timeout: 150_000, intervals: [100] });

test("a resident walks home and stays there for a while", async ({ page }) => {
  test.setTimeout(240_000);
  await start(page);
  await openProfile(page, true);
  const activity = page.getByTestId("settler-activity");
  // the faked clock runs weeks while the settlers walk on: a settler that got a
  // job works for a long time, so select a settler without a job instead
  await walkOn(
    page,
    async () => {
      if ((await activity.innerText()) === "Working") {
        await openProfile(page, true);
      }
      await expect(activity).toHaveText("Going home", QUICK);
    },
    "Going home",
  );
  await walkOn(
    page,
    () => expect(activity).toHaveText("At home", QUICK),
    "At home",
  );
  await expect(page.getByTestId("settler-home-link")).toHaveText(
    "Settlers' camp",
  );
  await expect(page.getByTestId("settler-home-unreachable")).toHaveCount(0);
});

test("a resident whose home is enclosed cannot reach it, keeps it and the notice goes with the wall", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  await page.evaluate((tiles) => {
    for (const tile of tiles) {
      window.__solarpunk!.addWoodStorage(tile);
    }
  }, NEIGHBORS);
  await openProfile(page, true);
  const notice = page.getByTestId("settler-home-unreachable");
  // an enclosed settler plans anew only when the board changes and then picks
  // a trip home with a chance of 25 %: change the board far from the camp
  // before every round instead of waiting for luck
  // (a different tile each round, so the board really changes every time)
  let round = 0;
  await walkOn(page, async () => {
    const far = { q: 4 + (round % 3), r: -2 - Math.floor(round / 3) };
    round++;
    await page.evaluate((tile) => {
      window.__solarpunk!.addWoodStorage(tile);
      window.__solarpunk!.addForest(tile);
    }, far);
    await page.evaluate(() => window.__solarpunk!.advanceSettlers(0.25));
    await expect(notice).toHaveText(/Cannot reach home/, QUICK);
  });
  await expect(page.getByTestId("settler-home-link")).toHaveText(
    "Settlers' camp",
  );
  // the camp still lists both residents
  await expect(page.getByTestId("status-population")).toContainText("2");

  // opening one side of the wall clears the notice in the open profile
  await page.evaluate((tile) => window.__solarpunk!.addForest(tile), {
    q: 1,
    r: 0,
  });
  await walkOn(page, () => expect(notice).toHaveCount(0, QUICK));
  await expect(page.getByTestId("settler-home-link")).toHaveText(
    "Settlers' camp",
  );
});
