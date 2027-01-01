import { expect, test } from "vitest";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import { getRailNetworks } from "../../src/engine/railNetwork";
import { getTrips } from "../../src/engine/orders";
import * as game from "../../src/game/game";
import { getGoodsStations } from "../../src/view/3d/trainRun";

// the setup of the e2e test "a delivery by train makes a train move": a track
// of 16 tiles west of the camp, a sawmill site at its end, solar fields for
// the energy of the train
test("a wood delivery over a long track starts at a station of the track", () => {
  game.unlockAll();
  for (let q = -17; q <= -2; q++) {
    game.grantResources({
      steel: BuildingDefinition.Track.cost.steel,
      planks: BuildingDefinition.Track.cost.planks,
    });
    game.build("Track", { q, r: 0 });
  }
  for (const q of [3, 4, 5]) {
    game.build("SolarField", { q, r: -4 });
  }
  game.finishConstruction();
  game.build("Sawmill", { q: -19, r: 0 });
  game.addResidents(10);
  for (let week = 0; week < 40 && getGoodsStations().length === 0; week++) {
    game.setYardWood({ q: 0, r: 0 }, 10);
    const { wood } = game.getState().resources;
    if (wood > 0) {
      game.grantResources({ wood: -wood });
    }
    game.calculateWeek();
  }
  expect(getTrips().some(({ train }) => train)).toBe(true);
  const [start] = getGoodsStations();
  expect(start).toBeDefined();
  const stations = getRailNetworks().flatMap(({ tiles }) =>
    tiles.filter(({ station }) => station).map(({ tile }) => tile),
  );
  expect(stations).toContainEqual(start);
});
