import { test, expect } from "./fixtures";

// Frame-time benchmark of the growing board.
//
// Opt-in: every frame of the normal map takes 0.6-1.4 s under software rendering, so the
// animation frames of this benchmark exceed the timeout of a normal CI run. The test is
// skipped unless BOARD_BENCHMARK=1 is set.
//
// Reproduce: `BOARD_BENCHMARK=1 npm run test:e2e -- e2e/boardBenchmark.spec.ts` (add
// BOARD_BENCHMARK_STRICT=1 for the frame-time assertion). It measures the same map, camera
// and 800x600 viewport at full zoom (distance 90) on the start board, after 10 and after 40
// growth steps. After 10 warm-up frames it records 40 frames per phase and prints the median and
// the 95th percentile of the frame times. With BOARD_BENCHMARK_STRICT=1 the p95 after 10
// (and 40) growth steps may exceed the p95 of the start board by at most 5 ms (reference setup: a
// quiet machine; shared CI runners are too noisy for a frame-time assertion).

const WARM_UP_FRAMES = 10;
const MEASURED_FRAMES = 40;
const MAX_P95_INCREASE_MS = 5;

test("forty growth steps raise the p95 frame time at full zoom by at most 5 ms", async ({
  page,
}, testInfo) => {
  test.skip(!process.env.BOARD_BENCHMARK, "opt-in: run with BOARD_BENCHMARK=1");
  test.setTimeout(300_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);

  const measure = () =>
    page.evaluate(
      async ({ warmUp, frames }) => {
        const nextFrame = () =>
          new Promise<number>((resolve) => requestAnimationFrame(resolve));
        for (let i = 0; i < warmUp; i++) {
          await nextFrame();
        }
        const times: number[] = [];
        let last = await nextFrame();
        for (let i = 0; i < frames; i++) {
          const now = await nextFrame();
          times.push(now - last);
          last = now;
        }
        times.sort((a, b) => a - b);
        return {
          median: times[Math.floor(times.length / 2)],
          p95: times[Math.floor(times.length * 0.95)],
        };
      },
      { warmUp: WARM_UP_FRAMES, frames: MEASURED_FRAMES },
    );

  await page.evaluate(() => {
    window.__solarpunk!.setCameraTarget({ q: 0, r: 0 });
    window.__solarpunk!.setCameraRadius(90);
  });
  const start = await measure();
  await page.evaluate(() => {
    for (let i = 0; i < 10; i++) window.__solarpunk!.expandBoard();
  });
  const grown = await measure();

  await page.evaluate(() => {
    for (let i = 0; i < 30; i++) window.__solarpunk!.expandBoard();
  });
  const full = await measure();

  const report = {
    "start board": start,
    "after 10 growth steps": grown,
    "after 40 growth steps": full,
  };
  console.log(`board benchmark ${JSON.stringify(report, null, 2)}`);
  await testInfo.attach("board-benchmark.json", {
    body: JSON.stringify(report, null, 2),
    contentType: "application/json",
  });

  if (process.env.BOARD_BENCHMARK_STRICT) {
    expect(grown.p95 - start.p95).toBeLessThanOrEqual(MAX_P95_INCREASE_MS);
    expect(full.p95 - start.p95).toBeLessThanOrEqual(MAX_P95_INCREASE_MS);
  }
});
