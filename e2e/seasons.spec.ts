import { test, expect } from "./fixtures";
import { installClockWithNativeFrames, keepFed } from "./helpers";

test("the forest is bare and snowy in winter and leafy again in April", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await keepFed(page);
  const season = () =>
    page.evaluate(() => window.__solarpunk!.getForestSeason());
  // the game starts on 1 January
  await expect
    .poll(season)
    .toEqual({ month: 0, deciduousVisible: false, snow: true });

  // 1 January 2030 plus 13 weeks is 2 April
  for (let week = 0; week < 13; week++) {
    await page.clock.runFor(1000);
  }
  await expect
    .poll(season)
    .toEqual({ month: 3, deciduousVisible: true, snow: false });
});
