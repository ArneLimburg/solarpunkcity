import { expect, test } from "vitest";
import type { RailNetwork } from "../../src/engine/railNetwork";
import { CARGO_BIKE, getDelivery } from "../../src/engine/transport";
import {
  chooseTrainRoute,
  getSharedTrips,
  getStartableTrains,
  getTrainCount,
  getTrainDelivery,
  TRAIN,
} from "../../src/engine/trains";

function network(tiles: number, stations: number): RailNetwork {
  return {
    tiles: Array.from({ length: tiles }, (_, i) => ({
      tile: { q: i, r: 0 },
      distance: i,
      station: i < stations,
    })),
  };
}

const NEXT_TO_STATIONS = {
  stepsToStation: 2,
  trackTiles: 20,
  stepsFromStation: 3,
};

test("a train has a separate capacity for goods and passengers", () => {
  expect(TRAIN.goods).toBe(100);
  expect(TRAIN.passengers).toBe(0);
});

test("one train per 12 tiles, at least one, none without two stations", () => {
  expect(getTrainCount(network(13, 2))).toBe(1);
  expect(getTrainCount(network(24, 3))).toBe(2);
  expect(getTrainCount(network(30, 2))).toBe(2);
  expect(getTrainCount(network(5, 2))).toBe(1);
  expect(getTrainCount(network(1, 0))).toBe(0);
  expect(getTrainCount(network(10, 1))).toBe(0);
});

test("a train starts only with energy", () => {
  expect(getStartableTrains(3, 2.5)).toBe(2);
  expect(getStartableTrains(1, 5)).toBe(1);
  expect(getStartableTrains(2, 0)).toBe(0);
});

test("100 units over 20 tiles arrive after 1 week and bind a driver for 2", () => {
  const delivery = getTrainDelivery(NEXT_TO_STATIONS, 100);
  expect(delivery.weeks).toBe(1);
  expect(delivery.driverWeeks).toBe(2);
  expect(delivery.trips).toBe(1);
  expect(delivery.workerWeeksPerUnit).toBeCloseTo(0.02);
});

test("the times of the parts are added before they are rounded up", () => {
  // 8 steps on foot = 1 week at both ends, 10 tiles = 0.5 weeks: 2.5 -> 3
  const delivery = getTrainDelivery(
    { stepsToStation: 8, trackTiles: 10, stepsFromStation: 8 },
    100,
  );
  expect(delivery.weeks).toBe(3);
  // 2 x 4 steps by bike over 16 per week = 0.5 + 0.5 and 10 tiles: 1.5 -> 2
  const byBike = getTrainDelivery(
    { stepsToStation: 5, trackTiles: 10, stepsFromStation: 11 },
    100,
    CARGO_BIKE,
  );
  expect(byBike.weeks).toBe(Math.ceil(5 / 16 + 0.5 + 11 / 16));
});

test("deliveries between the same stations share a train until it is full", () => {
  const deliveries = [
    { from: "a", to: "b", units: 60 },
    { from: "a", to: "b", units: 40 },
    { from: "b", to: "a", units: 10 },
  ];
  expect(getSharedTrips(deliveries).get("a>b")).toBe(1);
  expect(getSharedTrips(deliveries).get("b>a")).toBe(1);
  expect(
    getSharedTrips([
      { from: "a", to: "b", units: 60 },
      { from: "a", to: "b", units: 60 },
    ]).get("a>b"),
  ).toBe(2);
  expect(getTrainDelivery(NEXT_TO_STATIONS, 120).trips).toBe(2);
});

test("without energy the goods go on foot or by bike", () => {
  const direct = getDelivery(100);
  expect(chooseTrainRoute([NEXT_TO_STATIONS], 100, direct, 1)).toBe(
    NEXT_TO_STATIONS,
  );
  expect(chooseTrainRoute([NEXT_TO_STATIONS], 100, direct, 0)).toBeUndefined();
});

test("a small delivery over a short distance does not take the train", () => {
  const route = { stepsToStation: 10, trackTiles: 2, stepsFromStation: 10 };
  expect(chooseTrainRoute([route], 2, getDelivery(6), 1)).toBeUndefined();
  expect(chooseTrainRoute([route], 2, getDelivery(4), 1)).toBeUndefined();
});

test("the cheapest route wins, a route without a way on foot takes the train", () => {
  const far = { stepsToStation: 4, trackTiles: 40, stepsFromStation: 4 };
  const near = { stepsToStation: 4, trackTiles: 20, stepsFromStation: 4 };
  expect(chooseTrainRoute([far, near], 100, getDelivery(200), 1)).toBe(near);
  expect(chooseTrainRoute([far], 100, undefined, 1)).toBe(far);
});
