import { expect, test } from "vitest";
import type { RailReport } from "../../../src/engine/orders";
import type { PassengerReport } from "../../../src/population/railAccess";
import {
  getHomeRailLines,
  getPassengerLines,
  getRailLines,
} from "../../../src/view/ui/railFormat";

const summary = {
  length: 13,
  stations: 3,
  stationTiles: [],
  trains: 1,
};

test("the next tile shows length, stations and trains", () => {
  expect(
    getRailLines(summary).map(({ id, key, params }) => [id, key, params]),
  ).toEqual([
    ["length", "buildingInfo.railLength", { length: 13 }],
    ["stations", "buildingInfo.railStations", { stations: 3 }],
    ["trains", "buildingInfo.railTrains", { trains: 1 }],
  ]);
});

test("a finished track adds the trains on the way and the last week", () => {
  const report: RailReport = {
    ...summary,
    onTheWay: 1,
    delivered: 60,
    missingEnergy: false,
  };
  const lines = getRailLines(summary, report);
  expect(lines.map(({ id }) => id)).toEqual([
    "length",
    "stations",
    "trains",
    "delivered",
  ]);
  expect(lines[2]).toMatchObject({
    key: "buildingInfo.railTrainsOnTheWay",
    params: { away: 1, trains: 1 },
  });
  expect(lines[3].params).toEqual({ amount: "60" });
  expect(lines.some(({ error }) => error)).toBe(false);
});

const passengers: PassengerReport = {
  tiles: new Set(["0,0"]),
  trains: 1,
  places: 100,
  passengers: { school: 10, work: 60, leisure: 4, shop: 10 },
  unseated: 0,
  noDriver: false,
  noEnergy: false,
};

test("the passengers show the places used and the groups", () => {
  const lines = getPassengerLines(passengers);
  expect(lines.map(({ id, key, params }) => [id, key, params])).toEqual([
    ["passengers", "buildingInfo.railPassengers", { used: 84, places: 100 }],
    [
      "groups",
      "buildingInfo.railPassengerGroups",
      { school: 10, work: 60, leisure: 4, shop: 10 },
    ],
  ]);
  expect(lines.some(({ error }) => error)).toBe(false);
});

test("a full train lists the residents without a seat as errors", () => {
  const lines = getPassengerLines({
    ...passengers,
    passengers: { school: 20, work: 60, leisure: 10, shop: 10 },
    unseated: 12,
  });
  expect(lines[0]).toMatchObject({
    params: { used: 100, places: 100 },
    error: true,
    className: "error-text",
  });
  expect(lines[2]).toMatchObject({
    id: "unseated",
    key: "buildingInfo.railUnseated",
    params: { count: 12 },
    error: true,
  });
});

test("a train without a driver or without energy is an error line", () => {
  const noDriver = getPassengerLines({
    ...passengers,
    places: 0,
    unseated: 5,
    noDriver: true,
  });
  expect(noDriver[noDriver.length - 1]).toMatchObject({
    id: "noDriver",
    key: "buildingInfo.railNoDriver",
    error: true,
  });
  const noEnergy = getPassengerLines({
    ...passengers,
    places: 0,
    unseated: 5,
    noEnergy: true,
  });
  expect(noEnergy[noEnergy.length - 1]).toMatchObject({
    id: "noPower",
    key: "buildingInfo.railPassengerNoEnergy",
    error: true,
  });
});

test("a home shows what its residents reach and the longest way to work", () => {
  const reach = { schools: 1, leisure: 3, shops: 2, riders: 2 };
  expect(
    getHomeRailLines(reach, 4).map(({ id, key, params }) => [id, key, params]),
  ).toEqual([
    ["reach", "buildingInfo.railHomeReach", reach],
    ["riders", "buildingInfo.railHomeRiders", { riders: 2, residents: 4 }],
  ]);
  const longest = { type: "Mine", steps: 34, means: "by train" };
  expect(getHomeRailLines(reach, 4, longest)[2]).toMatchObject({
    id: "longest",
    key: "buildingInfo.railHomeLongest",
    params: longest,
  });
});

test("missing energy is an error line", () => {
  const lines = getRailLines(summary, {
    ...summary,
    onTheWay: 0,
    delivered: 0,
    missingEnergy: true,
  });
  expect(lines[lines.length - 1]).toMatchObject({
    id: "energy",
    key: "buildingInfo.railMissingEnergy",
    error: true,
    className: "error-text",
  });
});
