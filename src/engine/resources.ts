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
export function hasEnoughResources(
  available: Resources,
  cost: Resources,
): boolean {
  return (
    available.food >= cost.food &&
    available.water >= cost.water &&
    available.labor >= cost.labor &&
    available.wood >= cost.wood &&
    available.planks >= cost.planks &&
    available.stone >= cost.stone &&
    available.rubble >= cost.rubble &&
    available.scrap >= cost.scrap &&
    available.ore >= cost.ore &&
    available.steel >= cost.steel &&
    available.glass >= cost.glass &&
    available.concrete >= cost.concrete &&
    available.hydrogen >= cost.hydrogen &&
    available.electronics >= cost.electronics &&
    available.energy >= cost.energy
  );
}
