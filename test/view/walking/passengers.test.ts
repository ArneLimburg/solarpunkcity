import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";

let board: typeof import("../../../src/engine/board");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let passengers: typeof import("../../../src/view/walking/passengers");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  definitions = await import("../../../src/engine/gameDefinitions");
  passengers = await import("../../../src/view/walking/passengers");
});

const row = (count: number, r: number, from = -12): HexCoordinates[] =>
  Array.from({ length: count }, (_, i) => ({ q: from + i, r }));

function lay(tiles: HexCoordinates[]) {
  for (const tile of tiles) {
    board.placeBuilding(tile, definitions.BuildingDefinition.Track, 0);
  }
}

test("without two stations there is no plan", () => {
  expect(passengers.planRail({ q: 0, r: 0 }, [{ q: 5, r: 0 }])).toBeUndefined();
  // a single tile has one station
  lay([{ q: -12, r: 0 }]);
  expect(passengers.planRail({ q: 0, r: 0 }, [{ q: 5, r: 0 }])).toBeUndefined();
});

test("a plan takes the stations nearest to the start and to the destination", () => {
  const track = row(21, 0);
  lay(track);
  expect(passengers.planRail({ q: -11, r: 3 }, [{ q: 8, r: 2 }])).toMatchObject(
    { from: track[0] },
  );
  const plan = passengers.planRail({ q: 0, r: 3 }, [{ q: 20, r: 2 }])!;
  expect(plan.from).toEqual(track[12]);
  expect(plan.to).toEqual(track[20]);
});

test("the network with the shorter walks is chosen", () => {
  const far = row(8, 12);
  const near = row(8, 3);
  lay(far);
  lay(near);
  const plan = passengers.planRail({ q: -11, r: 4 }, [{ q: -6, r: 4 }])!;
  expect(plan.from.r).toBe(3);
  expect(plan.to.r).toBe(3);
});

test("a figure waits thirty seconds, boards a train that stands at its station and rides until it stands at the target", () => {
  lay(row(8, 0));
  const plan = { from: { q: -12, r: 0 }, to: { q: -5, r: 0 } };
  const state = { standing: undefined as string | undefined, arrived: false };
  passengers.setTrainService({
    standing: (station) => {
      expect(station).toEqual(plan.from);
      return state.standing;
    },
    arrived: (train, station) => {
      expect(train).toBe("a");
      expect(station).toEqual(plan.to);
      return state.arrived;
    },
  });
  // no train comes: it changes the station without one
  expect(passengers.RIDE_WAIT).toBe(30);
  const impatient = passengers.startRide(plan);
  expect(passengers.advanceRide(impatient, 29.9)).toBe("waiting");
  expect(passengers.advanceRide(impatient, 0.2)).toBe("done");
  // a train stands: it boards, the time of the ride starts again
  const ride = passengers.startRide(plan);
  expect(passengers.advanceRide(ride, 3)).toBe("waiting");
  state.standing = "a";
  expect(passengers.advanceRide(ride, 0.1)).toBe("riding");
  expect(ride).toMatchObject({ stage: "riding", train: "a", time: 0 });
  expect(passengers.advanceRide(ride, 5)).toBe("riding");
  state.arrived = true;
  expect(passengers.advanceRide(ride, 0.1)).toBe("done");
});

test("a ride ends after the limit, and without a train service at the arrival", () => {
  lay(row(8, 0));
  const plan = { from: { q: -12, r: 0 }, to: { q: -5, r: 0 } };
  passengers.setTrainService({
    standing: () => "a",
    arrived: () => false,
  });
  const ride = passengers.startRide(plan);
  expect(passengers.advanceRide(ride, 1)).toBe("riding");
  expect(passengers.advanceRide(ride, passengers.RIDE_LIMIT)).toBe("done");
  // the service is gone: the figure has arrived
  passengers.setTrainService(undefined);
  expect(passengers.advanceRide(ride, 1)).toBe("done");
});

test("a ride is broken when a station is gone", () => {
  const track = row(8, 0);
  lay(track);
  const ride = passengers.startRide({ from: track[0], to: track[7] });
  expect(passengers.advanceRide(ride, 1)).toBe("waiting");
  board.setBuilding(track[3], definitions.BuildingDefinition.Forest);
  expect(passengers.advanceRide(ride, 1)).toBe("broken");
});
