import { expect, test } from "vitest";
import type { RailNetwork } from "../../src/engine/railNetwork";
import {
  assignSeats,
  canRide,
  getDrivers,
  getPassengerPlaces,
  getRailWay,
  type RailRequest,
} from "../../src/population/railReach";

function line(from: number, length: number, r = 0): RailNetwork {
  return {
    tiles: Array.from({ length }, (_, i) => ({
      tile: { q: from + i, r },
      distance: i,
      station: i % 6 === 0 || i === length - 1,
    })),
  };
}

test("a way of 40 steps is in reach, 41 is not", () => {
  const network = line(0, 13);
  // stations at 0, 6, 12: ride from 0 to 6 is 12 steps
  expect(
    getRailWay(
      network,
      [{ tile: { q: 0, r: 0 }, steps: 8 }],
      [{ tile: { q: 6, r: 0 }, steps: 8 }],
    ),
  ).toBe(28);
  const far = (steps: number) =>
    getRailWay(
      network,
      [{ tile: { q: 0, r: 0 }, steps: 8 }],
      [{ tile: { q: 12, r: 0 }, steps }],
    );
  // ride 24 + 8 + 8 = 40
  expect(far(8)).toBe(40);
  const shortWalk = getRailWay(
    network,
    [{ tile: { q: 0, r: 0 }, steps: 8 }],
    [{ tile: { q: 12, r: 0 }, steps: 9 }],
  );
  expect(shortWalk).toBe(Infinity);
  const over = getRailWay(
    network,
    [{ tile: { q: 0, r: 0 }, steps: 8 }],
    [{ tile: { q: 12, r: 0 }, steps: 8 }],
  );
  expect(over).toBe(40);
  const longer = line(0, 14); // station at 13: ride 26 + 8 + 7 = 41
  expect(
    getRailWay(
      longer,
      [{ tile: { q: 0, r: 0 }, steps: 8 }],
      [{ tile: { q: 13, r: 0 }, steps: 7 }],
    ),
  ).toBe(Infinity);
});

test("9 steps to the station are not in reach", () => {
  expect(
    getRailWay(
      line(0, 7),
      [{ tile: { q: 0, r: 0 }, steps: 9 }],
      [{ tile: { q: 6, r: 0 }, steps: 1 }],
    ),
  ).toBe(Infinity);
});

test("the same station twice and tiles that are no stations do not count", () => {
  const network = line(0, 7);
  expect(
    getRailWay(
      network,
      [{ tile: { q: 0, r: 0 }, steps: 1 }],
      [{ tile: { q: 0, r: 0 }, steps: 1 }],
    ),
  ).toBe(Infinity);
  expect(
    getRailWay(
      network,
      [{ tile: { q: 0, r: 0 }, steps: 1 }],
      [{ tile: { q: 3, r: 0 }, steps: 1 }],
    ),
  ).toBe(Infinity);
});

test("the best pair of stations has the shortest total way", () => {
  expect(
    getRailWay(
      line(0, 13),
      [
        { tile: { q: 0, r: 0 }, steps: 2 },
        { tile: { q: 6, r: 0 }, steps: 6 },
      ],
      [{ tile: { q: 12, r: 0 }, steps: 2 }],
    ),
  ).toBe(20);
});

test("two separate networks do not connect", () => {
  const a = line(0, 7);
  const b = line(0, 7, 5);
  expect(
    getRailWay(
      a,
      [{ tile: { q: 0, r: 0 }, steps: 1 }],
      [{ tile: { q: 6, r: 5 }, steps: 1 }],
    ),
  ).toBe(Infinity);
  expect(b.tiles).toHaveLength(7);
});

test("children ride from school age", () => {
  expect(canRide(5)).toBe(false);
  expect(canRide(6)).toBe(true);
  expect(canRide(80)).toBe(true);
});

test("150 requests and one train: 100 places in the right order", () => {
  const requests: RailRequest[] = [];
  for (let id = 0; id < 150; id++) {
    requests.push({
      residentId: id,
      group:
        id < 30 ? "shop" : id < 60 ? "leisure" : id < 90 ? "work" : "school",
      way: id % 30,
      age: 20 + (id % 7),
    });
  }
  const seated = assignSeats(requests, 100);
  expect(seated.size).toBe(100);
  // school (60 requests), work (30) and leisure (10 of 30) are served, no shop
  expect([...seated].filter((id) => id >= 90)).toHaveLength(60);
  expect([...seated].filter((id) => id >= 60 && id < 90)).toHaveLength(30);
  expect([...seated].filter((id) => id >= 30 && id < 60)).toHaveLength(10);
  expect([...seated].some((id) => id < 30)).toBe(false);
  // within leisure the shortest ways win (way = id % 30: ids 30..39)
  expect([...seated].filter((id) => id >= 30 && id < 40)).toHaveLength(10);
});

test("within a group the shorter way first, then the older resident", () => {
  const seated = assignSeats(
    [
      { residentId: 1, group: "work", way: 10, age: 30 },
      { residentId: 2, group: "work", way: 10, age: 50 },
      { residentId: 3, group: "work", way: 5, age: 20 },
    ],
    2,
  );
  expect([...seated].sort()).toEqual([2, 3]);
});

test("a resident takes one place for all requests, small children stay", () => {
  const seated = assignSeats(
    [
      { residentId: 1, group: "work", way: 1, age: 30 },
      { residentId: 1, group: "shop", way: 1, age: 30 },
      { residentId: 2, group: "leisure", way: 1, age: 30 },
      { residentId: 3, group: "school", way: 1, age: 3 },
    ],
    2,
  );
  expect([...seated].sort()).toEqual([1, 2]);
});

test("the next week a second train runs if the network has one", () => {
  expect(getDrivers(2, true, 0)).toBe(1);
  expect(getPassengerPlaces(2, 1, 5)).toBe(100);
  expect(getDrivers(2, true, 100)).toBe(2);
  expect(getPassengerPlaces(2, 2, 5)).toBe(200);
  expect(getDrivers(1, true, 500)).toBe(1);
});

test("without a driver a train offers no places", () => {
  expect(getDrivers(2, false, 300)).toBe(0);
  expect(getPassengerPlaces(2, 0, 5)).toBe(0);
});

test("without energy a network offers no places", () => {
  expect(getPassengerPlaces(2, 2, 0)).toBe(0);
});
