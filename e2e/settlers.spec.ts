import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  grantWood,
  keepFed,
  seedRandom,
  selectBuilding,
  tilePosition,
} from "./helpers";

const getSettlers = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlers());

const hexDistance = (
  a: { q: number; r: number },
  b: { q: number; r: number },
) =>
  Math.max(
    Math.abs(a.q - b.q),
    Math.abs(a.r - b.r),
    Math.abs(a.q + a.r - b.q - b.r),
  );

async function start(page: Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
}

test("a fresh game shows two settlers near the camp that walk, turn and pause", async ({
  page,
}) => {
  // slow CI renders few frames and the settlers' time per frame is capped
  test.setTimeout(180_000);
  // Pauses are random (a chance per reached tile) and the walk only advances
  // with the frames, which are slow on CI runners. With this seed a settler
  // pauses within its first tile, so the test does not depend on luck.
  await seedRandom(page, 2);
  await start(page);
  const first = await getSettlers(page);
  expect(first).toHaveLength(2);
  for (const settler of first) {
    expect(hexDistance(settler.tile, { q: 0, r: 0 })).toBeLessThanOrEqual(3);
  }
  expect(first[0].phase).not.toBe(first[1].phase);
  expect(`${first[0].x},${first[0].z}`).not.toBe(`${first[1].x},${first[1].z}`);

  // they walk (positions change), turn (headings change) and pause now and then;
  // the time is advanced explicitly in small steps, so the test does not depend
  // on the frame rate of the runner or on how far the first routes are
  const seen = { moved: false, turned: false, paused: false };
  await expect
    .poll(
      async () => {
        const steps = await page.evaluate(() => {
          const result = [];
          for (let i = 0; i < 40; i++) {
            window.__solarpunk!.advanceSettlers(0.25);
            result.push(window.__solarpunk!.getSettlers());
          }
          return result;
        });
        for (const now of steps) {
          now.forEach((settler, i) => {
            const before = first[i];
            if (!before || before.id !== settler.id) return;
            seen.moved ||= settler.x !== before.x || settler.z !== before.z;
            seen.turned ||= settler.heading !== before.heading;
          });
          seen.paused ||= now.some((settler) => settler.pausing);
        }
        return seen.moved && seen.turned && seen.paused;
      },
      { timeout: 140_000, intervals: [250] },
    )
    .toBe(true);
});

test("a figure is cheap: few triangles and three draw calls at most", async ({
  page,
}) => {
  await start(page);
  const stats = await page.evaluate(() =>
    window.__solarpunk!.getSettlerStats(),
  );
  expect(stats.count).toBe(2);
  expect(stats.trianglesPerFigure).toBeGreaterThan(0);
  expect(stats.trianglesPerFigure).toBeLessThanOrEqual(250);
  // body, head and the accessories (hair caps and bicycles)
  expect(stats.meshes).toBe(3);
  expect(stats.bicycles).toBe(0);
});

test("a cycling settler gets one bicycle, which disappears again", async ({
  page,
}) => {
  await start(page);
  const [first] = await getSettlers(page);
  const stats = () =>
    page.evaluate(() => window.__solarpunk!.getSettlerStats().bicycles);
  expect(await stats()).toBe(0);
  // set and read in one synchronous step: a walker may get off the bicycle
  // between two calls (arrival), which is not what this test checks
  const set = await page.evaluate((id) => {
    const ok = window.__solarpunk!.setSettlerCycling(id, true);
    const cycling = window
      .__solarpunk!.getSettlers()
      .filter((s) => s.cycling).length;
    return { ok, cycling };
  }, first.id);
  expect(set).toEqual({ ok: true, cycling: 1 });
  // the walker may get off at its next route, so set the flag again on each try
  await expect
    .poll(() =>
      page.evaluate((id) => {
        window.__solarpunk!.setSettlerCycling(id, true);
        return window.__solarpunk!.getSettlerStats().bicycles;
      }, first.id),
    )
    .toBe(1);
  await page.evaluate(
    (id) => window.__solarpunk!.setSettlerCycling(id, false),
    first.id,
  );
  await expect.poll(stats).toBe(0);
  expect(
    await page.evaluate(() => window.__solarpunk!.setSettlerCycling(-1, true)),
  ).toBe(false);
});

test("generated settlers cost at most three draw calls and the roster comes back", async ({
  page,
}) => {
  await start(page);
  const frames = (count: number) =>
    page.evaluate(
      (n) =>
        new Promise<void>((resolve) => {
          let left = n;
          const tick = () =>
            --left <= 0 ? resolve() : requestAnimationFrame(tick);
          requestAnimationFrame(tick);
        }),
      count,
    );
  const stats = () =>
    page.evaluate(() => window.__solarpunk!.getSettlerStats());

  await frames(2);
  const roster = await stats();
  expect(roster.count).toBe(2);

  await page.evaluate(() => window.__solarpunk!.showSettlers(0));
  await frames(2);
  const baseline = await stats();
  expect(baseline.count).toBe(0);

  await page.evaluate(() => window.__solarpunk!.showSettlers(10));
  await frames(2);
  // at least one game tick passes: it must not replace the generated settlers
  await page.waitForTimeout(1500);
  const crowd = await stats();
  expect(crowd.count).toBe(10);
  // the forest changes its look in the weekly tick, which moves draw calls too:
  // compare the crowd with the empty map within a few frames and try again
  await expect(async () => {
    await page.evaluate(() => window.__solarpunk!.showSettlers(0));
    await frames(2);
    const empty = await stats();
    await page.evaluate(() => window.__solarpunk!.showSettlers(10));
    await frames(2);
    const full = await stats();
    expect(full.count).toBe(10);
    expect(full.drawCalls - empty.drawCalls).toBeLessThanOrEqual(3);
  }).toPass({ timeout: 30_000 });

  // a weekly tick (1 s) hands the roster over again but must not replace the crowd
  await page.waitForTimeout(2500);
  expect((await stats()).count).toBe(10);

  await page.evaluate(() => window.__solarpunk!.showSettlers(undefined));
  // the real roster is back; the game runs in real time, so it may have
  // changed since the start (a death, a birth): it is no longer the crowd
  await expect
    .poll(async () => {
      const { count } = await stats();
      return count > 0 && count < 10 && Math.abs(count - roster.count) <= 1;
    })
    .toBe(true);
});

test("figures do not take part in picking: hovering and building work beneath them", async ({
  page,
}) => {
  // several software-rendered mouse moves, slow on the CI runners
  test.slow();
  await start(page);
  await grantWood(page);
  // famine would send the settler away instead of letting them walk off
  await keepFed(page);
  // not on the camp: the camp gathers wood and its worker stands there, where
  // the site would then take over the work. Only a roaming settler that walks
  // (no task, no visit, no pause) leaves the tile on its own: pick one that is
  // in this state instead of hoping that a walk happens in time.
  // build on the tile of the settler: it is no longer walkable, nobody stays
  await selectBuilding(page, "Farming", "Organic homestead");
  // the details panel could cover the tile; clicking it hides it
  await page.getByTestId("building-details").click();
  await expect(page.getByTestId("building-details")).toHaveCount(0);
  // a figure that stands still (pause) is on its tile when the mouse arrives
  let settler = (await getSettlers(page))[0];
  const builtTiles = new Set<string>();
  // each attempt builds a homestead and waits for the walk-off
  test.setTimeout(300_000);
  await expect(async () => {
    // a pausing figure stands on its tile; whether it works there afterwards
    // is checked by the walk-off poll below, which retries with another tile
    // advance the figures in small steps until one of them pauses: slow
    // runners render few frames, so waiting in real time may take very long
    await expect
      .poll(
        () =>
          page.evaluate(
            ([built]) => {
              window.__solarpunk!.advanceSettlers(0.25);
              return window
                .__solarpunk!.getSettlers()
                .filter(
                  ({ tile, pausing }) =>
                    (tile.q !== 0 || tile.r !== 0) &&
                    pausing &&
                    !built.includes(`${tile.q},${tile.r}`),
                ).length;
            },
            [[...builtTiles]] as const,
          ),
        { timeout: 20_000, intervals: [50] },
      )
      .toBeGreaterThan(0);
    const candidates = (await getSettlers(page)).filter(
      ({ tile, pausing }) =>
        (tile.q !== 0 || tile.r !== 0) &&
        pausing &&
        !builtTiles.has(`${tile.q},${tile.r}`),
    );
    expect(candidates.length).toBeGreaterThan(0);
    settler = candidates[0];
    const { x, y } = await tilePosition(page, settler.tile);
    await page.mouse.move(x, y, { steps: 5 });
    await expect
      .poll(() => page.evaluate(() => window.__solarpunk?.getRingTile()), {
        timeout: 5_000,
      })
      .toEqual(settler.tile);
    // the figure still stands on the tile right before the click
    const now = await page.evaluate((id) => {
      const current = window
        .__solarpunk!.getSettlers()
        .find((s) => s.id === id);
      return current?.tile;
    }, settler.id);
    expect(now).toEqual(settler.tile);
    await page.mouse.click(x, y);
    await expect
      .poll(() => buildingAt(page, settler.tile), { timeout: 5_000 })
      .toBe("OrganicHomestead");
    builtTiles.add(`${settler.tile.q},${settler.tile.r}`);
    // the figure walks off, unless it became a builder of its own site: then
    // try again with another figure and tile
    await expect
      .poll(
        async () =>
          // advance the time explicitly: slow runners render few frames, and
          // the walk only advances with the frames
          (
            await page.evaluate(() => {
              for (let i = 0; i < 10; i++)
                window.__solarpunk!.advanceSettlers(0.5);
              return window.__solarpunk!.getSettlers();
            })
          ).some(
            ({ id, tile }) =>
              id === settler.id &&
              tile.q === settler.tile.q &&
              tile.r === settler.tile.r,
          ),
        { timeout: 15_000 },
      )
      .toBe(false);
  }).toPass({ timeout: 240_000, intervals: [250] });
  // the settler walked off and was not removed; the weekly ticks may have
  // added residents meanwhile, so the total number is not fixed
  expect((await getSettlers(page)).map(({ id }) => id)).toContain(settler.id);
});
