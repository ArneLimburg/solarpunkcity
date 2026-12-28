// Orders for wood and planks (pure apart from the board it reads): the places
// that need material order it from the yards of the woodcutters and camps and
// from the stocks of the sawmills and storages. Sequence: construction sites and
// extensions (oldest first), sawmills, then wood storages (wood from the yards
// only). The source is the best one of #724 (`getBestSource`); every reachable
// delivery arrives in the same week, a destination without a route gets
// nothing. Material that belongs to no building (granted) can be used by every
// site and sawmill, wherever it is.
import { getPlacedBuildings, getSiteQueue, type PlacedBuilding } from "./board";
import type { Resources } from "./resources";
import { addToStocks, getStock, getStorages, takeFromStock } from "./stocks";
import { getBestSource } from "./transport";
import { hasYard } from "./woodcutter";

export type OrderMaterial = "wood" | "planks";

const EPSILON = 1e-9;

// planks if the building costs planks (no building costs both), otherwise wood
function getSiteMaterial(site: PlacedBuilding): OrderMaterial {
  return site.building.cost.planks > 0 ? "planks" : "wood";
}

// what a building can give: the wood of its yard and the stock of its storage
function getAvailable(placed: PlacedBuilding, material: OrderMaterial) {
  return (
    getStock(placed, material) + (material === "wood" ? (placed.yard ?? 0) : 0)
  );
}

function takeFrom(
  placed: PlacedBuilding,
  material: OrderMaterial,
  amount: number,
) {
  let rest = amount;
  if (material === "wood" && placed.yard) {
    const fromYard = Math.min(rest, placed.yard);
    placed.yard -= fromYard;
    rest -= fromYard;
  }
  takeFromStock(placed, material, rest);
}

// the free wood that a sawmill's supply can take
function getSawmillNeed(sawmill: PlacedBuilding): number {
  return sawmill.building.consumes.wood - (sawmill.sawmillWood ?? 0);
}

// the orders of a week are delivered from the yards and the stocks; returns
// the resources afterwards (what was taken from or put into the storages)
export function deliverOrders(
  resources: Resources,
  capacity: Resources,
): Resources {
  const state = { ...resources };
  const finished = getPlacedBuildings();
  const yards = finished.filter(hasYard);
  const storages = {
    wood: getStorages(finished, "wood"),
    planks: getStorages(finished, "planks"),
  };
  const sawmills = finished
    .filter(({ building }) => building.produces.planks > 0)
    .sort((a, b) => a.sequence - b.sequence);

  // fills `need` of the material for `destination`; `put` receives each part
  const order = (
    destination: PlacedBuilding,
    material: OrderMaterial,
    need: number,
    candidates: PlacedBuilding[],
    useRemainder: boolean,
    put: (amount: number) => void,
  ) => {
    let rest = need;
    while (rest > EPSILON) {
      const options = candidates.filter(
        (candidate) =>
          candidate !== destination && getAvailable(candidate, material) > 0,
      );
      const best = getBestSource(
        options.map(({ center }) => center),
        destination.center,
      );
      const source = options.find(({ center }) => center === best);
      if (source) {
        const amount = Math.min(rest, getAvailable(source, material));
        takeFrom(source, material, amount);
        if (storages[material].includes(source)) {
          state[material] -= amount;
        }
        put(amount);
        rest -= amount;
        continue;
      }
      if (useRemainder) {
        const stocked = storages[material].reduce(
          (sum, placed) => sum + getStock(placed, material),
          0,
        );
        const amount = Math.min(rest, Math.max(0, state[material] - stocked));
        state[material] -= amount;
        put(amount);
      }
      break;
    }
  };

  const supplies = (material: OrderMaterial) =>
    material === "wood" ? [...yards, ...storages.wood] : storages.planks;
  for (const site of getSiteQueue()) {
    const material = getSiteMaterial(site);
    order(
      site,
      material,
      Math.max(0, site.remainingWood! - site.siteWood!),
      supplies(material),
      true,
      (amount) => {
        site.siteWood = site.siteWood! + amount;
      },
    );
  }
  for (const sawmill of sawmills) {
    order(
      sawmill,
      "wood",
      Math.max(0, getSawmillNeed(sawmill)),
      supplies("wood"),
      true,
      (amount) => {
        sawmill.sawmillWood = (sawmill.sawmillWood ?? 0) + amount;
      },
    );
  }
  for (const storage of storages.wood) {
    const free = storage.building.storage!.wood - getStock(storage, "wood");
    const room = Math.max(0, capacity.wood - state.wood);
    order(storage, "wood", Math.min(free, room), yards, false, (amount) => {
      addToStocks([storage], "wood", amount);
      state.wood += amount;
    });
  }
  return state;
}
