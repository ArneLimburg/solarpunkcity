import type { PlacedBuilding } from "./board";
import { getExtensionSolarEnergy } from "./extensions";
import type { PowerNetworks } from "./powerNetwork";

// what the decision needs from the last weekly tick
export type PowerSignInput = {
  networks: PowerNetworks;
  // the finished buildings that got no energy in the last week
  unpowered: ReadonlySet<PlacedBuilding>;
  // storages with charge and homes that feed rooftop energy into the grid
  isSupplyingNow: (placed: PlacedBuilding) => boolean;
  // whether the first power plant has been finished
  energyAchieved: boolean;
};

// whether a building is a source of energy by itself
function isSource(
  placed: PlacedBuilding,
  isSupplyingNow: (placed: PlacedBuilding) => boolean,
): boolean {
  return (
    placed.building.produces.energy > 0 ||
    getExtensionSolarEnergy(placed.extensions, placed.building.type) > 0 ||
    isSupplyingNow(placed)
  );
}

// whether no building of the network is a source of energy
export function hasNoSource(
  network: readonly PlacedBuilding[],
  isSupplyingNow: (placed: PlacedBuilding) => boolean,
): boolean {
  return !network.some((placed) => isSource(placed, isSupplyingNow));
}

// The buildings that carry a "no power connection" sign: one per network that
// has no power plant, no charged storage and no rooftop export, and in which
// a building got no energy; the oldest such building. A network with a plant
// that produces too little gets no sign. Before the first power plant there
// are none.
export function getPowerSigns({
  networks,
  unpowered,
  isSupplyingNow,
  energyAchieved,
}: PowerSignInput): PlacedBuilding[] {
  if (!energyAchieved) {
    return [];
  }
  const signs: PlacedBuilding[] = [];
  for (const network of networks.networks) {
    const without = network.filter((placed) => unpowered.has(placed));
    if (without.length === 0 || !hasNoSource(network, isSupplyingNow)) {
      continue;
    }
    signs.push(
      without.reduce((oldest, placed) =>
        placed.sequence < oldest.sequence ? placed : oldest,
      ),
    );
  }
  return signs;
}
