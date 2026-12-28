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
  const roaming = /^(Walking|Gardening|Observing a butterfly|Idle)$/;
  let first!: { id: number };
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
  }).toPass({ timeout: 30_000 });

  // select the settler (it walks around, so read its position again for each click)
  const box = (await page.locator("canvas").boundingBox())!;
  let attempt = 0;
  await expect
    .poll(
      async () => {
        const part =
          attempt++ % 2 === 0 ? ("head" as const) : ("body" as const);
        const read = () =>
          page.evaluate(
            ({ id, part }) => window.__solarpunk!.settlerToScreen(id, part),
            { id: first.id, part },
          );
        const target = await read();
        if (target) {
          await page.mouse.move(box.x + target.x, box.y + target.y);
          const position = await read();
          if (position) {
            await page.mouse.click(box.x + position.x, box.y + position.y);
          }
        }
        return (
          await page.evaluate(() => window.__solarpunk!.getSettlerMarker())
        ).id;
      },
      { timeout: 60_000, intervals: [300] },
    )
    .toBe(first.id);

  // the settler has no task or visit, so it can be sent hiking
  // (a route search may fail while the board is busy, so send it again until
  // the profile shows the hike)
  await expect(async () => {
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
  const tile = await page.evaluate(
    (id) =>
      window.__solarpunk!.getSettlers().find((settler) => settler.id === id)!
        .tile,
    first.id,
  );
  expect(
    Math.max(Math.abs(tile.q), Math.abs(tile.r), Math.abs(tile.q + tile.r)),
  ).toBeLessThanOrEqual(3);
  await expect(page.getByTestId("settler-activity")).toHaveText(
    /^(Walking|Gardening|Observing a butterfly|Idle|Going home|At home)$/,
    { timeout: 15_000 }, // the profile follows the game with a small delay
  );
  expect(errors).toEqual([]);
});
