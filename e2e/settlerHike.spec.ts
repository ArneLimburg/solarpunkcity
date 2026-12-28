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
  let attempt = 0;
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
    // a settler that already hikes (an earlier attempt) is as good as a new one
    const candidates = found.filter(({ activity }) =>
      /^(Hiking|Walking|Gardening|Observing a butterfly|Idle|Going home|At home)$/.test(
        activity ?? "",
      ),
    );
    expect(candidates, JSON.stringify(found)).not.toHaveLength(0);
    // another settler each attempt: one may be stuck where no route is found
    const settler = candidates[attempt++ % candidates.length];
    first = settler;
    await page.evaluate(
      (id) => window.__solarpunk!.selectSettler(id),
      first.id,
    );
    if (settler.activity !== "Hiking") {
      expect(
        await page.evaluate(
          (id) => window.__solarpunk!.startHike(id),
          first.id,
        ),
      ).toBe(true);
    }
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
  // the weekly tick may give the settler a job right after the hike (then it
  // walks to work and is no longer roaming): the area check applies only to a
  // settler that walks locally again, read in one step with its activity
  // the last steps of the way back may still be outside the area: wait for the
  // settler to arrive (or to get a task) instead of reading the tile once
  const readAfter = () =>
    page.evaluate((id) => {
      const hook = window.__solarpunk!;
      const { tile } = hook.getSettlers().find((settler) => settler.id === id)!;
      return {
        activity: hook.getSettlerActivity(id),
        distance: Math.max(
          Math.abs(tile.q),
          Math.abs(tile.r),
          Math.abs(tile.q + tile.r),
        ),
      };
    }, first.id);
  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.__solarpunk!.advanceSettlers(10));
        const { activity, distance } = await readAfter();
        return !roaming.test(activity ?? "") || distance <= 3;
      },
      { timeout: 60_000, intervals: [200] },
    )
    .toBe(true);
  const after = await readAfter();
  if (roaming.test(after.activity ?? "")) {
    await expect(page.getByTestId("settler-activity")).not.toHaveText(
      "Hiking",
      { timeout: 15_000 }, // the profile follows the game with a small delay
    );
  }
  expect(errors).toEqual([]);
});
