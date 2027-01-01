export type Resources = {
  food: number;
  water: number;
  labor: number;
  wood: number;
  planks: number;
  // limestone, gravel and sand together; 1 = 1 t
  stone: number;
  // crushed concrete and scrap of demolished buildings; 1 = 1 t
  rubble: number;
  scrap: number;
  ore: number;
  steel: number;
  glass: number;
  // 1 = 1 m3
  concrete: number;
  hydrogen: number;
  electronics: number;
  // weekly flow like labor, never stockpiled; 1 energy = 1 MWh per week
  // (about 6 kW continuous)
  energy: number;
};
export const emptyResources: Resources = {
  food: 0,
  water: 0,
  labor: 0,
  wood: 0,
  planks: 0,
  stone: 0,
  rubble: 0,
  scrap: 0,
  ore: 0,
  steel: 0,
  glass: 0,
  concrete: 0,
  hydrogen: 0,
  electronics: 0,
  energy: 0,
};
export function addResources(
  resourcesA: Resources,
  resourcesB: Resources,
): Resources {
  return {
    food: resourcesA.food + resourcesB.food,
    water: resourcesA.water + resourcesB.water,
    labor: resourcesA.labor + resourcesB.labor,
    wood: resourcesA.wood + resourcesB.wood,
    planks: resourcesA.planks + resourcesB.planks,
    stone: resourcesA.stone + resourcesB.stone,
    rubble: resourcesA.rubble + resourcesB.rubble,
    scrap: resourcesA.scrap + resourcesB.scrap,
    ore: resourcesA.ore + resourcesB.ore,
    steel: resourcesA.steel + resourcesB.steel,
    glass: resourcesA.glass + resourcesB.glass,
    concrete: resourcesA.concrete + resourcesB.concrete,
    hydrogen: resourcesA.hydrogen + resourcesB.hydrogen,
    electronics: resourcesA.electronics + resourcesB.electronics,
    energy: resourcesA.energy + resourcesB.energy,
  };
}
export function subtractResources(
  resourcesA: Resources,
  resourcesB: Resources,
): Resources {
  return {
    food: resourcesA.food - resourcesB.food,
    water: resourcesA.water - resourcesB.water,
    labor: resourcesA.labor - resourcesB.labor,
    wood: resourcesA.wood - resourcesB.wood,
    planks: resourcesA.planks - resourcesB.planks,
    stone: resourcesA.stone - resourcesB.stone,
    rubble: resourcesA.rubble - resourcesB.rubble,
    scrap: resourcesA.scrap - resourcesB.scrap,
    ore: resourcesA.ore - resourcesB.ore,
    steel: resourcesA.steel - resourcesB.steel,
    glass: resourcesA.glass - resourcesB.glass,
    concrete: resourcesA.concrete - resourcesB.concrete,
    hydrogen: resourcesA.hydrogen - resourcesB.hydrogen,
    electronics: resourcesA.electronics - resourcesB.electronics,
    energy: resourcesA.energy - resourcesB.energy,
  };
}
/** Amounts closer to 0 than this are floating point rounding errors. */
export const RESOURCE_EPSILON = 1e-9;

/** Sets every amount that is closer to 0 than `RESOURCE_EPSILON` to exactly 0. */
export function snapResources(resources: Resources): Resources {
  const snapped = { ...resources };
  for (const key of Object.keys(snapped) as (keyof Resources)[]) {
    if (Math.abs(snapped[key]) < RESOURCE_EPSILON) {
      snapped[key] = 0;
    }
  }
  return snapped;
}

export function hasEnoughResources(
  available: Resources,
  cost: Resources,
): boolean {
  const e = RESOURCE_EPSILON;
  return (
    available.food + e >= cost.food &&
    available.water + e >= cost.water &&
    available.labor + e >= cost.labor &&
    available.wood + e >= cost.wood &&
    available.planks + e >= cost.planks &&
    available.stone + e >= cost.stone &&
    available.rubble + e >= cost.rubble &&
    available.scrap + e >= cost.scrap &&
    available.ore + e >= cost.ore &&
    available.steel + e >= cost.steel &&
    available.glass + e >= cost.glass &&
    available.concrete + e >= cost.concrete &&
    available.hydrogen + e >= cost.hydrogen &&
    available.electronics + e >= cost.electronics &&
    available.energy + e >= cost.energy
  );
}
