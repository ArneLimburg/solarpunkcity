import { expect, test } from "vitest";
import type { RailReport } from "../../../src/engine/orders";
import { getRailLines } from "../../../src/view/ui/railFormat";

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
  expect(lines[3].params).toEqual({ amount: 60 });
  expect(lines.some(({ error }) => error)).toBe(false);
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
