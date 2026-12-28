import { expect, test } from "vitest";
import type { PlacedBuilding } from "../../src/engine/board";
import type { PowerNetworks } from "../../src/engine/powerNetwork";
import { getPowerSigns } from "../../src/engine/powerSigns";

const fake = (
  sequence: number,
  energy = 0,
  extensions: PlacedBuilding["extensions"] = [],
  type = "Sawmill",
) =>
  ({
    sequence,
    extensions,
    building: { type, produces: { energy } },
  }) as unknown as PlacedBuilding;

const networksOf = (...networks: PlacedBuilding[][]): PowerNetworks => ({
  networks,
  networkOf: new Map(),
});

const never = () => false;

test("one sign per area, above its oldest building without energy", () => {
  const [a, b, c] = [fake(5), fake(2), fake(9)];
  const other = fake(1);
  expect(
    getPowerSigns({
      networks: networksOf([a, b, c], [other]),
      unpowered: new Set([a, b, c, other]),
      isSupplyingNow: never,
      energyAchieved: true,
    }),
  ).toEqual([b, other]);
});

test("a network where everything has energy gets no sign", () => {
  const a = fake(1);
  expect(
    getPowerSigns({
      networks: networksOf([a]),
      unpowered: new Set(),
      isSupplyingNow: never,
      energyAchieved: true,
    }),
  ).toEqual([]);
});

test("a network with a plant, panels, charged storage or export gets none", () => {
  const sawmill = fake(2);
  const sources = [
    fake(1, 5),
    fake(1, 0, ["FieldSolar"], "Farm"),
    fake(1, 0, [], "BatteryStorage"),
  ];
  for (const source of sources) {
    expect(
      getPowerSigns({
        networks: networksOf([sawmill, source]),
        unpowered: new Set([sawmill]),
        isSupplyingNow: (placed) => placed.building.type === "BatteryStorage",
        energyAchieved: true,
      }),
    ).toEqual([]);
  }
  // without the charge the battery is no source
  expect(
    getPowerSigns({
      networks: networksOf([sawmill, sources[2]]),
      unpowered: new Set([sawmill]),
      isSupplyingNow: never,
      energyAchieved: true,
    }),
  ).toEqual([sawmill]);
});

test("there are no signs before the first power plant", () => {
  const a = fake(1);
  expect(
    getPowerSigns({
      networks: networksOf([a]),
      unpowered: new Set([a]),
      isSupplyingNow: never,
      energyAchieved: false,
    }),
  ).toEqual([]);
});
