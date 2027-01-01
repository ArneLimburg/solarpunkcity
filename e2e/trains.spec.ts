import { test, expect } from "./fixtures";

type Tile = { q: number; r: number };
type RideWindow = { rodeIds: Set<number> };

test("the dev hooks show a freight, a passenger and a mixed train in at most two draw calls", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // a straight track of eight tiles; its two ends are stations
  const tiles: Tile[] = Array.from({ length: 8 }, (_, i) => ({
    q: -6 + i,
    r: 6,
  }));
  await page.evaluate((list) => {
    const hooks = window.__solarpunk!;
    list.forEach((tile) => hooks.addTrack(tile));
    hooks.addTrain("freight", list[0], list[7]);
    hooks.addTrain("passenger", list[7], list[0]);
    hooks.addTrain("mixed", list[0], list[7]);
  }, tiles);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getTrainStats().shown))
    .toBe(3);
  const stats = await page.evaluate(() => window.__solarpunk!.getTrainStats());
  expect(stats.trains.map(({ kind }) => kind).sort()).toEqual([
    "freight",
    "mixed",
    "passenger",
  ]);
  // all trains together: one opaque and one glass mesh
  expect(stats.meshes).toBeGreaterThan(0);
  expect(stats.meshes).toBeLessThanOrEqual(2);
  expect(stats.maxTriangles).toBeGreaterThan(0);
  expect(stats.maxTriangles).toBeLessThanOrEqual(1000);
  // after the stop at the station every train runs at some point (a slow
  // renderer advances the trains in small steps, so compare each train's
  // position with the first one seen instead of the momentary `moving` flag)
  const first = new Map<string, { x: number; z: number }>();
  const seen = new Set<string>();
  await expect
    .poll(
      async () => {
        const trains = await page.evaluate(
          () => window.__solarpunk!.getTrainStats().trains,
        );
        for (const t of trains) {
          const start = first.get(t.id);
          if (!start) {
            first.set(t.id, { x: t.x, z: t.z });
          } else if (Math.hypot(t.x - start.x, t.z - start.z) > 0.2) {
            seen.add(t.kind);
          }
        }
        return seen.size;
      },
      { timeout: 90_000, intervals: [100] },
    )
    .toBe(3);
  expect(errors).toEqual([]);
});

test("a figure waits for a train, rides in a passenger train and appears at the target station", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const tiles: Tile[] = Array.from({ length: 8 }, (_, i) => ({
    q: -6 + i,
    r: 6,
  }));
  await page.evaluate((list) => {
    list.forEach((tile) => window.__solarpunk!.addTrack(tile));
  }, tiles);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getSettlers().length))
    .toBeGreaterThan(1);
  let [id, keeperId] = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map((s) => s.id),
  );
  expect(
    await page.evaluate(
      ([i, from, to]) =>
        window.__solarpunk!.sendByTrain(i as number, from as Tile, to as Tile),
      [id, tiles[0], tiles[7]] as const,
    ),
  ).toBe(true);
  // the figure waits at the first station, a passenger train takes it (one
  // draw call for the opaque cars, one for the glass) and it rides unseen
  const station = {
    x: Math.sqrt(3) * tiles[7].q + (Math.sqrt(3) / 2) * tiles[7].r,
    z: 1.5 * tiles[7].r,
  };
  // records every resident seen riding in any frame
  await page.evaluate(() => {
    const w = window as unknown as RideWindow;
    w.rodeIds = new Set();
    const watch = () => {
      for (const s of window.__solarpunk!.getSettlers()) {
        if (window.__solarpunk!.getSettlerRide(s.id) === "riding") {
          w.rodeIds.add(s.id);
        }
      }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  let rode = false;
  let passengerTrain = false;
  let arrival: { x: number; z: number } | undefined;
  await expect
    .poll(
      async () => {
        // a resident can leave the city (hunger) or lose its figure: then
        // another figure takes its place
        const ids = await page.evaluate(() =>
          window.__solarpunk!.getSettlers().map((s) => s.id),
        );
        if (!ids.includes(id)) {
          id = ids.find((i) => i !== keeperId) ?? id;
          rode = false;
        }
        if (!ids.includes(keeperId)) {
          keeperId = ids.find((i) => i !== id) ?? keeperId;
        }
        const state = await page.evaluate((i) => {
          const hooks = window.__solarpunk!;
          return {
            ride: hooks.getSettlerRide(i),
            stats: hooks.getTrainStats(),
            settler: hooks.getSettlers().find((s) => s.id === i),
          };
        }, id);
        passengerTrain ||= state.stats.trains.some(
          ({ kind, delivery }) => kind === "passenger" && delivery,
        );
        // the per-frame observer sees the short "riding" stage that a slow
        // runner misses between two polls
        rode ||= await page.evaluate(
          (i) => (window as unknown as RideWindow).rodeIds.has(i),
          id,
        );
        if (state.ride === undefined && rode && state.settler) {
          // measured in the same moment the ride ends, before the figure
          // walks on to its next task
          const { x, z } = state.settler;
          if (Math.hypot(x - station.x, z - station.z) < 2) {
            arrival = state.settler;
          } else {
            // the ride was interrupted (the weekly tick gave the figure a new
            // task), not finished: ride again
            rode = false;
            await page.evaluate(
              (i) => (window as unknown as RideWindow).rodeIds.delete(i),
              id,
            );
          }
        }
        expect(state.stats.meshes).toBeLessThanOrEqual(2);
        // a second figure keeps the run of the passenger train alive: a train
        // without passengers stops at its next station, which on a slow
        // renderer can be far from the first one
        await page.evaluate(
          ([i, from, to]) => {
            const hooks = window.__solarpunk!;
            if (hooks.getSettlerRide(i as number) === undefined) {
              hooks.sendByTrain(i as number, from as Tile, to as Tile);
            }
          },
          [keeperId, tiles[0], tiles[7]] as const,
        );
        if (state.ride === undefined && !rode) {
          // no train stood at the station within the waiting time (a slow
          // renderer): the figure changed the station without one, so send it
          // again
          await page.evaluate(
            ([i, from, to]) =>
              window.__solarpunk!.sendByTrain(
                i as number,
                from as Tile,
                to as Tile,
              ),
            [id, tiles[0], tiles[7]] as const,
          );
        }
        return state.ride === undefined && rode && arrival !== undefined;
      },
      { timeout: 240_000, intervals: [100] },
    )
    .toBe(true);
  expect(passengerTrain).toBe(true);
  // and it appears at the target station
  const settler = arrival!;
  expect(Math.hypot(settler.x - station.x, settler.z - station.z)).toBeLessThan(
    2,
  );
  expect(errors).toEqual([]);
});

test("a delivery by train makes a train move", async ({ page }) => {
  test.setTimeout(330_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // a track of 16 tiles west of the camp and a sawmill site at its end, too
  // far for a walk; three solar fields give the energy of the train
  await page.evaluate(() => {
    const hooks = window.__solarpunk!;
    for (let q = -17; q <= -2; q++) {
      hooks.addTrack({ q, r: 0 });
    }
    for (const q of [3, 4, 5]) {
      hooks.addSolarField({ q, r: -4 });
    }
    hooks.finishConstruction();
    // full sun every week, so that the energy of the train never depends on
    // the random weather
    hooks.setWeatherOverride({ sun: 1, wind: 1 });
    // several sites keep deliveries coming: a train whose run is over before
    // it left its first station stands still until the next delivery
    for (const r of [0, -1, 1]) {
      hooks.addConstructionSite("Sawmill", { q: -19 - (r === 1 ? 1 : 0), r });
    }
    hooks.addResidents(10);
    // the camp keeps its yard full, the granted wood is taken away so that
    // only the camp supplies the site
    const fill = () => {
      hooks.setYardWood({ q: 0, r: 0 }, 10);
      const { wood } = hooks.getResources();
      if (wood > 0) {
        hooks.addResources({ wood: -wood });
      }
    };
    fill();
    window.setInterval(fill, 200);
  });
  // the first delivery by train gets its train, which really changes its
  // place (compared with the first position seen, whatever the train does
  // in between)
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const w = window as unknown as {
            __first?: { x: number; z: number };
          };
          const train = window
            .__solarpunk!.getTrainStats()
            .trains.find(({ delivery }) => delivery);
          if (!train) {
            return false;
          }
          w.__first ??= { x: train.x, z: train.z };
          return Math.hypot(train.x - w.__first.x, train.z - w.__first.z) > 0.5;
        }),
      { timeout: 240_000, intervals: [200] },
    )
    .toBe(true);
  expect(errors).toEqual([]);
});
