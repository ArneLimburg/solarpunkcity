import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { installClockWithNativeFrames, seedRandom } from "./helpers";

// The profile card shows what the rules decide. How the figures walk is tested
// by the unit tests; here the state is set up through the dev hooks, the card is
// opened with `selectSettler` (never by a tap) and the weeks run by hand.

const NEIGHBORS = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

const getSettlers = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlers());

// the clock is paused: one week is one explicit tick of one second, the profile
// refreshes on a (faked) interval of 200 ms
const nextWeek = (page: Page) => page.clock.runFor(1000);
const refreshProfile = (page: Page) => page.clock.runFor(200);

async function open(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
}

async function selectSettler(page: Page, id: number) {
  await page.evaluate((i) => window.__solarpunk!.selectSettler(i), id);
  await refreshProfile(page);
  await expect(page.getByTestId("settler-profile")).toBeVisible();
}

test("the profile of a child names the playing in the forest and shows that no school is reachable, an adult watches nature", async ({
  page,
}) => {
  await seedRandom(page, 2);
  await installClockWithNativeFrames(page);
  await open(page);
  await page.evaluate(() => window.__solarpunk!.addResources({ food: 1000 }));
  const [{ id }] = await getSettlers(page);
  await page.evaluate((i) => {
    window.__solarpunk!.setHobby(i, "Nature watching");
    window.__solarpunk!.setResidentAge(i, 8);
  }, id);
  await nextWeek(page);
  await selectSettler(page, id);
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    "Occupation: No reachable school",
  );
  await expect(page.getByTestId("settler-hobby")).toHaveText(
    "Hobby: Playing in the forest",
  );

  await page.evaluate((i) => window.__solarpunk!.setResidentAge(i, 30), id);
  await nextWeek(page);
  await expect(page.getByTestId("settler-hobby")).toHaveText(
    "Hobby: Nature watching",
  );
});

test("the profile of a builder shows the occupation and the way to the construction site", async ({
  page,
}) => {
  await seedRandom(page, 2);
  await installClockWithNativeFrames(page);
  await open(page);
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.addResources({ wood: 100, food: 1000 });
    hooks.addConstructionSite("Sawmill", { q: -2, r: -2 });
  });
  // the weekly tick staffs the site once the wood has arrived: run weeks by
  // hand until a resident walks to it
  const walking = (id: number) =>
    page.evaluate(
      (i) =>
        window.__solarpunk!.getSettlerActivity(i) ===
        "Walking to construction site",
      id,
    );
  const findBuilder = async () => {
    for (const { id } of await getSettlers(page)) {
      if (await walking(id)) {
        return id;
      }
    }
    return null;
  };
  let builder: number | null = null;
  await expect
    .poll(
      async () => {
        builder = await findBuilder();
        if (builder === null) {
          await nextWeek(page);
          await page.evaluate(() =>
            window.__solarpunk!.addResources({ food: 1000 }),
          );
        }
        return builder;
      },
      { timeout: 30_000 },
    )
    .not.toBeNull();
  await selectSettler(page, builder!);
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    "Occupation: Builder",
  );
  const activity = page.getByTestId("settler-activity");
  await expect(activity).toHaveText("Walking to construction site");
  // the figures move on only when the test advances them
  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.__solarpunk!.advanceSettlers(30));
        await refreshProfile(page);
        return activity.textContent();
      },
      { timeout: 30_000 },
    )
    .toBe("Building");
});

test("the profile of a carrier names the goods and the construction site", async ({
  page,
}) => {
  await seedRandom(page, 2);
  await installClockWithNativeFrames(page);
  await open(page);
  // a sawmill site too far for a free delivery, supplied by the yard of the
  // camp only (the granted wood is taken away)
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.addResidents(10);
    hooks.addConstructionSite("Sawmill", { q: -9, r: 0 });
  });
  const prepare = () =>
    page.evaluate(() => {
      const hooks = window.__solarpunk!;
      hooks.setYardWood({ q: 0, r: 0 }, 10);
      const { wood } = hooks.getResources();
      if (wood > 0) {
        hooks.addResources({ wood: -wood });
      }
      hooks.addResources({ food: 1000 });
    });
  const findCarrier = () =>
    page.evaluate(() => {
      const hooks = window.__solarpunk!;
      return (
        hooks
          .getSettlers()
          .find(({ id }) => hooks.getSettlerActivity(id)?.startsWith("Carries"))
          ?.id ?? null
      );
    });
  let carrier: number | null = null;
  await expect
    .poll(
      async () => {
        carrier = await findCarrier();
        if (carrier === null) {
          await prepare();
          await nextWeek(page);
        }
        return carrier;
      },
      { timeout: 60_000 },
    )
    .not.toBeNull();
  await selectSettler(page, carrier!);
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    "Occupation: Carrier",
  );
  await expect(page.getByTestId("settler-activity")).toHaveText(
    /^Carries (wood|planks) to the construction site$/,
  );
});

test("the profile of a settler whose home is enclosed says that it cannot be reached, until one side is open", async ({
  page,
}) => {
  await installClockWithNativeFrames(page);
  // no week is calculated at all, so nobody works or visits a garden; the
  // settlers' camp is the home of both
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
  await seedRandom(page, 2);
  await open(page);
  await page.evaluate((tiles) => {
    for (const tile of tiles) {
      window.__solarpunk!.addWoodStorage(tile);
    }
  }, NEIGHBORS);
  const ids = (await getSettlers(page)).map(({ id }) => id);
  const notice = page.getByTestId("settler-home-unreachable");
  // an enclosed settler plans anew only when the board changes and then picks
  // a trip home with a chance of 25 %: change the board far from the camp
  // before every round (a different tile each round). Every settler has its own
  // random numbers, so the rounds look at each of them in turn
  let round = 0;
  await expect(async () => {
    await selectSettler(page, ids[round % ids.length]);
    // several board changes per round, each followed by a walk long enough to
    // finish and plan anew
    const tiles = [0, 1, 2, 3].map((i) => {
      const n = round * 4 + i;
      return { q: 4 + (n % 3), r: -2 - (Math.floor(n / 3) % 3) };
    });
    round++;
    await page.evaluate((list) => {
      for (const tile of list) {
        window.__solarpunk!.addWoodStorage(tile);
        window.__solarpunk!.addForest(tile);
        for (let step = 0; step < 6; step++) {
          window.__solarpunk!.advanceSettlers(5);
        }
      }
    }, tiles);
    await refreshProfile(page);
    await expect(notice).toHaveText(/Cannot reach home/, { timeout: 500 });
  }).toPass({ timeout: 120_000, intervals: [50] });
  await expect(page.getByTestId("settler-home-link")).toHaveText(
    "Settlers' camp",
  );

  // opening one side of the wall clears the notice in the open profile
  await page.evaluate(() => window.__solarpunk!.addForest({ q: 1, r: 0 }));
  await expect(async () => {
    await page.evaluate(() => window.__solarpunk!.advanceSettlers(0.25));
    await refreshProfile(page);
    await expect(notice).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 30_000, intervals: [50] });
  await expect(page.getByTestId("settler-home-link")).toHaveText(
    "Settlers' camp",
  );
});

test("with more residents than figures only 1,000 figures are shown", async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => window.__solarpunk!.showSettlers(1200));
  await expect.poll(async () => (await getSettlers(page)).length).toBe(1000);
  // the second choice knows the figures and asks whether they are in view
  await page.evaluate(() => window.__solarpunk!.showSettlers(1200));
  expect(await getSettlers(page)).toHaveLength(1000);
  await page.evaluate(() => window.__solarpunk!.showSettlers(undefined));
});
