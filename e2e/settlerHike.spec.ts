import { test, expect } from "./fixtures";
import { keepFed } from "./helpers";

test("a settler on a hike shows Hiking, returns into the settlement area and walks locally again", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  // some settlers carry goods or work now: take one without a task (roaming)
  const roaming =
    /^(Walking|Gardening|Observing a butterfly|Idle|Going home|At home)$/;
  let first!: { id: number };
  // a settler can get a task between the pick and the hike, and a route search
  // may fail while the board is busy: pick a roaming settler, select it and send
  // it hiking again until the profile shows the hike
  await expect(async () => {
    const found = await page.evaluate(() => {
      const hook = window.__solarpunk!;
      return hook
        .getSettlers()
        .map(({ id }) => ({ id, activity: hook.getSettlerActivity(id) }));
    });
    const settler = found.find(({ activity }) => roaming.test(activity ?? ""));
    expect(settler).toBeDefined();
    first = settler!;
    await page.evaluate(
      (id) => window.__solarpunk!.selectSettler(id),
      first.id,
    );
    expect(
      await page.evaluate((id) => window.__solarpunk!.startHike(id), first.id),
    ).toBe(true);
    // the game state first: a failed route search ends the hike at once
    await expect
      .poll(
        () =>
          page.evaluate(
            (id) => window.__solarpunk!.getSettlerActivity(id),
            first.id,
          ),
        { timeout: 2_000, intervals: [100] },
      )
      .toBe("Hiking");
    await expect(page.getByTestId("settler-activity")).toHaveText("Hiking", {
      timeout: 5_000,
    });
  }).toPass({ timeout: 90_000 });

  // the hike is over when the settler is back in the settlement area (the camp
  // is the only building: at most 3 tiles away) and no longer hikes
  const activityOf = () =>
    page.evaluate((id) => window.__solarpunk!.getSettlerActivity(id), first.id);
  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.__solarpunk!.advanceSettlers(10));
        return activityOf();
      },
      { timeout: 120_000, intervals: [200] },
    )
    .not.toBe("Hiking");
  // the hike ends at the edge of the settlement area: the settler may still
  // stand a step outside for a moment, so wait until it walks inside
  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.__solarpunk!.advanceSettlers(10));
        const tile = await page.evaluate(
          (id) =>
            window
              .__solarpunk!.getSettlers()
              .find((settler) => settler.id === id)!.tile,
          first.id,
        );
        return Math.max(
          Math.abs(tile.q),
          Math.abs(tile.r),
          Math.abs(tile.q + tile.r),
        );
      },
      { timeout: 30_000, intervals: [200] },
    )
    .toBeLessThanOrEqual(3);
  expect(await activityOf()).not.toBe("Hiking");
  await expect(page.getByTestId("settler-activity")).toHaveText(
    // back home the settler may also have taken a job
    /^(Walking|Gardening|Observing a butterfly|Idle|Going home|At home|Working)$/,
    { timeout: 15_000 }, // the profile follows the game with a small delay
  );
  expect(errors).toEqual([]);
});
