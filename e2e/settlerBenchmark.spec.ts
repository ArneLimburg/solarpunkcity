import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";

// Crowd benchmark of the settler renderer.
//
// Opt-in: every frame of the normal map takes 0.6-1.4 s under software rendering, so the
// ~1,500 animation frames of this benchmark exceed the timeout of a normal CI run. The
// test is skipped unless SETTLER_BENCHMARK=1 is set.
//
// Reproduce: `SETTLER_BENCHMARK=1 npm run test:e2e -- e2e/settlerBenchmark.spec.ts`
// (add SETTLER_BENCHMARK_STRICT=1 for the frame-time assertion). It measures the same
// map, camera and 800x600 viewport (Chromium with software rendering, see
// playwright.config.ts) with 0 and with 1,000 moving settlers, drops the population
// to 10 and 0 and lets it regrow to 1,000 in the same session. After 10 warm-up
// frames it records 40 frames per phase and prints the median and the 95th
// percentile of the frame times and the draw calls per frame.
// With SETTLER_BENCHMARK_STRICT=1 the p95 of 1,000 settlers may exceed the p95 of
// 0 settlers by at most 5 ms (reference setup: a quiet machine; shared CI runners
// are too noisy for a frame-time assertion).

const WARM_UP_FRAMES = 10;
const MEASURED_FRAMES = 40;
const MAX_P95_INCREASE_MS = 5;

type Measurement = {
  median: number;
  p95: number;
  drawCalls: number; // of the map pass
  frameDrawCalls: number; // of the busiest whole frame (map and preview)
  figures: number;
  bicycles: number;
};

// the p95 of the phase with the preview may exceed the one without by this much
const MAX_PREVIEW_P95_INCREASE_MS = 8;

// `target`: all settlers get a new destination (the building there) right after
// the settlers are shown, and the route searches fall into the measured frames
async function measure(
  page: Page,
  count: number,
  target?: { q: number; r: number },
): Promise<Measurement> {
  return page.evaluate(
    async ({ count, target, warmUp, frames }) => {
      const hooks = window.__solarpunk!;
      hooks.showSettlers(count);
      hooks.sendSettlers(target);
      const nextFrame = () =>
        new Promise<number>((resolve) => requestAnimationFrame(resolve));
      for (let i = 0; i < warmUp; i++) {
        await nextFrame();
      }
      const times: number[] = [];
      let frameDrawCalls = 0; // the most of one whole frame, with all its passes
      let last = await nextFrame();
      for (let i = 0; i < frames; i++) {
        const now = await nextFrame();
        times.push(now - last);
        last = now;
        frameDrawCalls = Math.max(
          frameDrawCalls,
          hooks.getFrameStats().drawCalls,
        );
      }
      times.sort((a, b) => a - b);
      const stats = hooks.getSettlerStats();
      return {
        median: times[Math.floor(times.length / 2)],
        p95: times[Math.floor(times.length * 0.95)],
        drawCalls: stats.drawCalls,
        frameDrawCalls,
        figures: stats.count,
        bicycles: stats.bicycles,
      };
    },
    {
      count,
      target,
      warmUp: target ? 0 : WARM_UP_FRAMES,
      frames: MEASURED_FRAMES,
    },
  );
}

test("1,000 moving settlers cost at most three draw calls and no stale figures remain", async ({
  page,
}, testInfo) => {
  test.skip(
    !process.env.SETTLER_BENCHMARK,
    "opt-in: run with SETTLER_BENCHMARK=1",
  );
  test.setTimeout(300_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);

  const baseline = await measure(page, 0);
  const crowd = await measure(page, 1000);
  // normal movement towards a workplace, and 1,000 new destinations at once
  const redirected = await measure(page, 1000, { q: 0, r: 0 });
  const walking = await measure(page, 1000, { q: 0, r: 0 });
  // every settler on a bicycle: no more draw calls than on foot
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    hooks.showSettlers(1000);
    for (const { id } of hooks.getSettlers()) {
      hooks.setSettlerCycling(id, true);
    }
  });
  const cycling = await measure(page, 1000, { q: 0, r: 0 });
  await page.evaluate(() => window.__solarpunk!.sendSettlers(undefined));
  const dropped = await measure(page, 10);
  const empty = await measure(page, 0);
  const regrown = await measure(page, 1000);

  // the profile of a real settler with its live preview stays open while the
  // crowd of generated settlers walks
  await page.evaluate(() => window.__solarpunk!.showSettlers(undefined));
  const [real] = await page.evaluate(() => window.__solarpunk!.getSettlers());
  await expect
    .poll(
      async () => {
        const box = (await page.locator("main canvas").boundingBox())!;
        const position = await page.evaluate(
          (id) => window.__solarpunk!.settlerToScreen(id, "head"),
          real.id,
        );
        if (position) {
          await page.mouse.click(box.x + position.x, box.y + position.y);
        }
        return (
          await page.evaluate(() => window.__solarpunk!.getPreviewStats())
        ).views;
      },
      { timeout: 120_000, intervals: [300] },
    )
    .toBe(1);
  const withPreview = await measure(page, 1000);

  const report = {
    baseline,
    crowd,
    redirected,
    walking,
    cycling,
    dropped,
    empty,
    regrown,
    "1,000 settlers with the profile and preview open": withPreview,
  };
  console.log(`settler benchmark ${JSON.stringify(report, null, 2)}`);
  await testInfo.attach("settler-benchmark.json", {
    body: JSON.stringify(report, null, 2),
    contentType: "application/json",
  });

  expect(baseline.figures).toBe(0);
  expect(crowd.figures).toBe(1000);
  expect(dropped.figures).toBe(10);
  expect(empty.figures).toBe(0);
  expect(regrown.figures).toBe(1000);
  // body, head and the accessories (hair caps and bicycles)
  expect(crowd.drawCalls - baseline.drawCalls).toBeLessThanOrEqual(3);
  expect(redirected.drawCalls - baseline.drawCalls).toBeLessThanOrEqual(3);
  expect(walking.drawCalls - baseline.drawCalls).toBeLessThanOrEqual(3);
  expect(regrown.drawCalls - baseline.drawCalls).toBeLessThanOrEqual(3);
  // with the bicycles of all 1,000 settlers: still the same three draw calls
  expect(crowd.bicycles).toBe(0);
  expect(cycling.bicycles).toBe(1000);
  expect(cycling.drawCalls - baseline.drawCalls).toBeLessThanOrEqual(3);
  expect(empty.drawCalls).toBe(baseline.drawCalls);
  expect(withPreview.figures).toBe(1000);
  // a preview frame adds at most as many draw calls as the map renders
  expect(withPreview.frameDrawCalls).toBeLessThanOrEqual(
    2 * withPreview.drawCalls,
  );

  if (process.env.SETTLER_BENCHMARK_STRICT) {
    expect(crowd.p95 - baseline.p95).toBeLessThanOrEqual(MAX_P95_INCREASE_MS);
    expect(regrown.p95 - baseline.p95).toBeLessThanOrEqual(MAX_P95_INCREASE_MS);
    expect(redirected.p95 - baseline.p95).toBeLessThanOrEqual(
      MAX_P95_INCREASE_MS,
    );
    expect(withPreview.p95 - crowd.p95).toBeLessThanOrEqual(
      MAX_PREVIEW_P95_INCREASE_MS,
    );
  }

  // the real roster is shown again afterwards
  await page.evaluate(() => window.__solarpunk!.showSettlers(undefined));
  expect(
    await page.evaluate(() => window.__solarpunk!.getSettlerStats().count),
  ).toBe(2);
});
