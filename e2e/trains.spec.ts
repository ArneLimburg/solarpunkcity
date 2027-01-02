import { test, expect } from "./fixtures";

type Tile = { q: number; r: number };
type RideWindow = {
  rodeIds: Set<number>;
  sawPassengerTrain: boolean;
  // where a figure was in the first frame after its ride ended
  arrivals: Map<number, { x: number; z: number }>;
};

const line = (count: number, q: number): Tile[] =>
  Array.from({ length: count }, (_, i) => ({ q: q + i, r: 6 }));

test("a new line with two stations shows a moving train without any delivery", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // a straight track of eight tiles; its two ends are stations
  await page.evaluate(
    (list) => {
      list.forEach((tile) => window.__solarpunk!.addTrack(tile));
    },
    line(8, -6),
  );
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getTrainStats().shown))
    .toBe(1);
  // without goods and passengers: a mixed train without load, in at most two
  // draw calls
  const stats = await page.evaluate(() => window.__solarpunk!.getTrainStats());
  expect(stats.trains).toMatchObject([{ kind: "mixed", loaded: false }]);
  expect(stats.meshes).toBeGreaterThan(0);
  expect(stats.meshes).toBeLessThanOrEqual(2);
  expect(stats.maxTriangles).toBeGreaterThan(0);
  expect(stats.maxTriangles).toBeLessThanOrEqual(1000);
  // after the stop at the station it runs (compare with the first position
  // seen instead of the momentary `moving` flag)
  const first = { x: stats.trains[0].x, z: stats.trains[0].z };
  await expect
    .poll(
      async () => {
        const [train] = await page.evaluate(
          () => window.__solarpunk!.getTrainStats().trains,
        );
        return Math.hypot(train.x - first.x, train.z - first.z) > 0.5;
      },
      { timeout: 90_000, intervals: [100] },
    )
    .toBe(true);
  expect(errors).toEqual([]);
});

test("the dev hook fixes the wagons of the trains", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(
    (list) => {
      list.forEach((tile) => window.__solarpunk!.addTrack(tile));
    },
    line(8, -6),
  );
  for (const kind of ["freight", "passenger", "mixed"] as const) {
    await page.evaluate((k) => window.__solarpunk!.setTrainWagons(k), kind);
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.__solarpunk!.getTrainStats().trains.map((t) => t.kind),
        ),
      )
      .toEqual([kind]);
    const stats = await page.evaluate(() =>
      window.__solarpunk!.getTrainStats(),
    );
    expect(stats.meshes).toBeLessThanOrEqual(2);
    expect(stats.maxTriangles).toBeLessThanOrEqual(1000);
  }
});

test("on a line with two trains both move and never overlap", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // 24 tiles have two trains
  await page.evaluate(
    (list) => {
      list.forEach((tile) => window.__solarpunk!.addTrack(tile));
    },
    line(24, -26),
  );
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getTrainStats().shown))
    .toBe(2);
  const first = new Map<string, { x: number; z: number }>();
  const moved = new Set<string>();
  await expect
    .poll(
      async () => {
        const { trains, meshes } = await page.evaluate(() =>
          window.__solarpunk!.getTrainStats(),
        );
        expect(meshes).toBeLessThanOrEqual(2);
        // trains that pass on the two tracks are a lane apart (0.26)
        if (trains.length === 2) {
          const [a, b] = trains;
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.2);
        }
        for (const t of trains) {
          const start = first.get(t.id);
          if (!start) {
            first.set(t.id, { x: t.x, z: t.z });
          } else if (Math.hypot(t.x - start.x, t.z - start.z) > 1) {
            moved.add(t.id);
          }
        }
        return moved.size;
      },
      { timeout: 120_000, intervals: [100] },
    )
    .toBe(2);
  expect(errors).toEqual([]);
});

test("a figure waits for a train, rides in a passenger train and appears at the target station", async ({
  page,
}) => {
  // a loaded runner needs several attempts (an interrupted or missed ride is
  // sent again)
  test.setTimeout(900_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const tiles = line(8, -6);
  await page.evaluate((list) => {
    list.forEach((tile) => window.__solarpunk!.addTrack(tile));
  }, tiles);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getSettlers().length))
    .toBeGreaterThan(0);
  let [id] = await page.evaluate(() =>
    window.__solarpunk!.getSettlers().map((s) => s.id),
  );
  expect(
    await page.evaluate(
      ([i, from, to]) =>
        window.__solarpunk!.sendByTrain(i as number, from as Tile, to as Tile),
      [id, tiles[0], tiles[7]] as const,
    ),
  ).toBe(true);
  // the figure waits at the first station, a train with passenger wagons takes
  // it and it rides unseen
  const station = {
    x: Math.sqrt(3) * tiles[7].q + (Math.sqrt(3) / 2) * tiles[7].r,
    z: 1.5 * tiles[7].r,
  };
  // records every resident seen riding in any frame
  await page.evaluate(() => {
    const w = window as unknown as RideWindow;
    w.rodeIds = new Set();
    w.arrivals = new Map();
    w.sawPassengerTrain = false;
    const watch = () => {
      if (
        window
          .__solarpunk!.getTrainStats()
          .trains.some(({ kind }) => kind === "passenger" || kind === "mixed")
      ) {
        w.sawPassengerTrain = true;
      }
      for (const s of window.__solarpunk!.getSettlers()) {
        const ride = window.__solarpunk!.getSettlerRide(s.id);
        if (ride === "riding") {
          w.rodeIds.add(s.id);
          w.arrivals.delete(s.id);
        } else if (
          w.rodeIds.has(s.id) &&
          window.__solarpunk!.getSettlerRide(s.id) === undefined &&
          !w.arrivals.has(s.id)
        ) {
          w.arrivals.set(s.id, { x: s.x, z: s.z });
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
          id = ids[0] ?? id;
          rode = false;
        }
        const state = await page.evaluate((i) => {
          const hooks = window.__solarpunk!;
          return {
            ride: hooks.getSettlerRide(i),
            stats: hooks.getTrainStats(),
            settler: hooks.getSettlers().find((s) => s.id === i),
          };
        }, id);
        // a passenger train can exist only between two polls: the per-frame
        // observer keeps the sighting
        passengerTrain ||=
          state.stats.trains.some(
            ({ kind }) => kind === "passenger" || kind === "mixed",
          ) ||
          (await page.evaluate(
            () => (window as unknown as RideWindow).sawPassengerTrain,
          ));
        // the per-frame observer sees the short "riding" stage that a slow
        // runner misses between two polls
        rode ||= await page.evaluate(
          (i) => (window as unknown as RideWindow).rodeIds.has(i),
          id,
        );
        // the position in the first frame after the ride, taken by the
        // observer, before the figure walks on to its next task
        const ended = await page.evaluate(
          (i) => (window as unknown as RideWindow).arrivals.get(i),
          id,
        );
        if (state.ride === undefined && rode && ended) {
          if (Math.hypot(ended.x - station.x, ended.z - station.z) < 2) {
            arrival = ended;
          } else {
            // the ride was interrupted (the weekly tick gave the figure a new
            // task), not finished: ride again
            rode = false;
            await page.evaluate((i) => {
              const w = window as unknown as RideWindow;
              w.rodeIds.delete(i);
              w.arrivals.delete(i);
            }, id);
          }
        }
        expect(state.stats.meshes).toBeLessThanOrEqual(2);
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
      { timeout: 840_000, intervals: [100] },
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

test("a delivery by train gives the trains of the network their load", async ({
  page,
}) => {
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
    // several sites keep deliveries coming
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
  // the train runs without a delivery too; once goods travel on the
  // network its wagons carry them (it changes its wagons at a station)
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          window
            .__solarpunk!.getTrainStats()
            .trains.some(({ loaded }) => loaded),
        ),
      { timeout: 240_000, intervals: [200] },
    )
    .toBe(true);
  expect(errors).toEqual([]);
});
