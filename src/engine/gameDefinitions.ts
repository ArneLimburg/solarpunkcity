import type { Area } from "./areas";
import { emptyResources, type Resources } from "./resources";

export type BuildableCategory = {
  name: string;
  buildable: true;
  icon: string;
  hidden?: boolean; // the build menu does not list it
};
export type NotBuildableCategory = {
  name: string;
  buildable: false;
};
export const BuildingCategories = {
  SUPPLIES: {
    name: "SUPPLIES",
    buildable: true,
    icon: "farm/farm.svg",
  },
  RESIDENTIAL: {
    name: "RESIDENTIAL",
    buildable: true,
    icon: "residential/residential.svg",
  },
  MATERIALS: {
    name: "MATERIALS",
    buildable: true,
    icon: "production/production.svg",
  },
  ENERGY: {
    name: "ENERGY",
    buildable: true,
    icon: "energy/energy.svg",
  },
  CULTURE: {
    name: "CULTURE",
    buildable: true,
    icon: "leisure/theater.svg",
  },
  SPORTS: {
    name: "SPORTS",
    buildable: true,
    icon: "leisure/sports-field.svg",
  },
  EDUCATION: {
    name: "EDUCATION",
    buildable: true,
    icon: "education/education.svg",
  },
  MOBILITY: {
    name: "MOBILITY",
    buildable: true,
    icon: "mobility/mobility.svg",
  },
  FOREST: {
    name: "FOREST",
    buildable: false,
  },
  CAMP: {
    name: "CAMP",
    buildable: false,
  },
  CLEARED: {
    name: "CLEARED",
    buildable: false,
  },
  WATER: {
    name: "WATER",
    buildable: false,
  },
} as const satisfies Record<string, BuildableCategory | NotBuildableCategory>;
export type BuildingCategory = keyof typeof BuildingCategories;

// the categories the build menu lists, in menu order
export const BuildMenuCategories = (
  Object.values(BuildingCategories) as (
    | NamedCategory<BuildableCategory>
    | NamedCategory<NotBuildableCategory>
  )[]
).filter(
  (category): category is NamedCategory<BuildableCategory> =>
    category.buildable && !category.hidden,
);
type NamedCategory<Category> = Omit<Category, "name"> & {
  name: BuildingCategory;
};
export const BuildingTypes = {
  OrganicHomestead: {
    category: "SUPPLIES",
    icon: "farm/organic-homestead.svg",
  },
  Farm: {
    category: "SUPPLIES",
    icon: "farm/farm-medium.svg",
  },
  AgroIndustrial: {
    category: "SUPPLIES",
    icon: "farm/agro-industrial.svg",
  },
  VerticalFarm: {
    category: "SUPPLIES",
    icon: "farm/vertical-farm.svg",
  },
  AppartmentBuilding: {
    category: "RESIDENTIAL",
    icon: "residential/appartment-building.svg",
  },
  ResidentialTower: {
    category: "RESIDENTIAL",
    icon: "residential/residential-tower.svg",
  },
  HighRise: {
    category: "RESIDENTIAL",
    icon: "residential/high-rise.svg",
  },
  Skyscraper: {
    category: "RESIDENTIAL",
    icon: "residential/high-rise.svg",
  },
  WoodenHouse: {
    category: "RESIDENTIAL",
    icon: "residential/wooden-house.svg",
  },
  WoodStorage: {
    category: "MATERIALS",
    icon: "storage/wood-storage.svg",
  },
  Supermarket: {
    category: "SUPPLIES",
    icon: "storage/supermarket.svg",
  },
  Sawmill: {
    category: "MATERIALS",
    icon: "production/sawmill.svg",
  },
  Woodcutter: {
    category: "MATERIALS",
    icon: "production/woodcutter.svg",
  },
  Mine: {
    category: "MATERIALS",
    icon: "production/mine.svg",
  },
  Quarry: {
    category: "MATERIALS",
    icon: "production/quarry.svg",
  },
  ConcretePlant: {
    category: "MATERIALS",
    icon: "production/concrete-plant.svg",
  },
  RecyclingYard: {
    category: "MATERIALS",
    icon: "production/recycling-yard.svg",
  },
  Well: {
    category: "SUPPLIES",
    icon: "production/well.svg",
  },
  Waterworks: {
    category: "SUPPLIES",
    icon: "production/waterworks.svg",
  },
  Electrolyzer: {
    category: "ENERGY",
    icon: "production/electrolyzer.svg",
  },
  Steelworks: {
    category: "MATERIALS",
    icon: "production/steelworks.svg",
  },
  HydrogenStorage: {
    category: "ENERGY",
    icon: "storage/hydrogen-storage.svg",
  },
  HydroPowerPlant: {
    category: "ENERGY",
    icon: "energy/hydro-power-plant.svg",
  },
  WindTurbine: {
    category: "ENERGY",
    icon: "energy/wind-turbine.svg",
  },
  LargeWindTurbine: {
    category: "ENERGY",
    icon: "energy/large-wind-turbine.svg",
  },
  OffshoreWindTurbine: {
    category: "ENERGY",
    icon: "energy/large-wind-turbine.svg",
  },
  SolarField: {
    category: "ENERGY",
    icon: "energy/solar-field.svg",
  },
  GeothermalPowerPlant: {
    category: "ENERGY",
    icon: "energy/geothermal-power-plant.svg",
  },
  BatteryStorage: {
    category: "ENERGY",
    icon: "energy/battery-storage.svg",
  },
  PumpedStorage: {
    category: "ENERGY",
    icon: "energy/pumped-storage.svg",
  },
  HydrogenPowerPlant: {
    category: "ENERGY",
    icon: "energy/hydrogen-power-plant.svg",
  },
  CommunityGarden: {
    category: "SPORTS",
    icon: "leisure/community-garden.svg",
  },
  Playground: {
    category: "SPORTS",
    icon: "leisure/playground.svg",
  },
  RetroArcade: {
    category: "CULTURE",
    icon: "leisure/retro-arcade.svg",
  },
  Cinema: {
    category: "CULTURE",
    icon: "leisure/cinema.svg",
  },
  OpenAirStage: {
    category: "CULTURE",
    icon: "leisure/open-air-stage.svg",
  },
  ConcertHall: {
    category: "CULTURE",
    icon: "leisure/concert-hall.svg",
  },
  Club: {
    category: "CULTURE",
    icon: "leisure/club.svg",
  },
  Stadium: {
    category: "SPORTS",
    icon: "leisure/stadium.svg",
  },
  SportsField: {
    category: "SPORTS",
    icon: "leisure/sports-field.svg",
  },
  Theater: {
    category: "CULTURE",
    icon: "leisure/theater.svg",
  },
  MusicSchool: {
    category: "CULTURE",
    icon: "leisure/music-school.svg",
  },
  School: {
    category: "EDUCATION",
    icon: "education/school.svg",
  },
  LargeSchool: {
    category: "EDUCATION",
    icon: "education/large-school.svg",
  },
  Daycare: {
    category: "EDUCATION",
    icon: "education/daycare.svg",
  },
  CareCenter: {
    category: "EDUCATION",
    icon: "education/care-center.svg",
  },
  BikeWorkshop: {
    category: "MOBILITY",
    icon: "mobility/bike-workshop.svg",
  },
  Bridge: {
    category: "MOBILITY",
    icon: "mobility/bridge.svg",
  },
  CargoBikeDepot: {
    category: "MOBILITY",
    icon: "mobility/cargo-bike-depot.svg",
  },
  Track: {
    category: "MOBILITY",
    icon: "mobility/track.svg",
  },
  RailBridge: {
    category: "MOBILITY",
    icon: "mobility/bridge.svg", // placeholder: a track on a river tile
    hidden: true, // built as a Track on a river tile
  },
  Pylon: {
    category: "ENERGY",
    icon: "energy/pylon.svg",
  },
  Forest: {
    category: "FOREST",
    icon: "forest/forest.svg",
  },
  SettlersCamp: {
    category: "CAMP",
    icon: "camp/settlers-camp.svg",
  },
  ClearedLand: {
    category: "CLEARED",
    icon: "forest/forest.svg", // placeholder: it is not shown in any menu
    hidden: true, // not buildable from the menu
  },
  River: {
    category: "WATER",
    icon: "water/river.svg",
  },
} as const satisfies Record<
  string,
  { category: BuildingCategory; icon: string; hidden?: boolean }
>;
export type BuildingType = keyof typeof BuildingTypes;

// whether the build menu offers a type
export function isInBuildMenu(type: BuildingType): boolean {
  return !(BuildingTypes[type] as { hidden?: boolean }).hidden;
}

// translation keys of the texts of a building type or category; the UI
// resolves them with t()
export function categoryKey(category: BuildingCategory): string {
  return `category.${category}`;
}
export function buildingKey(
  type: BuildingType,
  text: "label" | "name" | "description",
): string {
  return `building.${type}.${text}`;
}
export type Building = {
  type: BuildingType;
  size: number;
  resident: number;
  ecology: number; // per tile, forest is the reference
  cost: Resources; // labor is the construction work in worker-weeks
  maxBuilders: number; // workers per construction site and week
  produces: Resources;
  consumes: Resources;
  // capacity the building adds; only wood, planks, stone, concrete, food and ore are capped
  storage?: Resources;
  // energy storage: it keeps surplus energy from one week to the next;
  // charge and discharge limits are per week, the efficiency applies on charging
  energyStorage?: {
    capacity: number;
    charge: number;
    discharge: number;
    efficiency: number;
  };
  recycling?: Resources;
  // the area the whole footprint must lie in (see areas.ts); missing means land
  area?: Area;
};
// minimum hex distance between two large wind turbines (about 190 m, three
// rotor diameters): they take the wind from each other
export const LARGE_WIND_TURBINE_MIN_DISTANCE = 6;
// minimum hex distance between two offshore wind turbines, construction sites
// included
export const OFFSHORE_WIND_TURBINE_MIN_DISTANCE = 4;
export const BuildingDefinition: Record<BuildingType, Building> = {
  OrganicHomestead: {
    type: "OrganicHomestead",
    size: 1,
    resident: 3,
    ecology: 0.5,
    cost: { ...emptyResources, wood: 4, labor: 32 }, // 40 cu m
    maxBuilders: 2,
    produces: { ...emptyResources, food: 3 },
    consumes: { ...emptyResources, labor: 2 },
    storage: { ...emptyResources, food: 6 }, // two weeks of the full harvest
  },
  Farm: {
    type: "Farm",
    size: 7,
    resident: 2,
    ecology: 0.2,
    cost: { ...emptyResources, planks: 12, labor: 156 },
    maxBuilders: 6,
    produces: { ...emptyResources, food: 20 },
    consumes: { ...emptyResources, labor: 4 },
    storage: { ...emptyResources, food: 40 },
  },
  AgroIndustrial: {
    type: "AgroIndustrial",
    size: 19,
    resident: 0,
    ecology: -5,
    cost: { ...emptyResources, planks: 40, concrete: 100, labor: 520 },
    maxBuilders: 10,
    produces: { ...emptyResources, food: 60 },
    consumes: { ...emptyResources, labor: 8, energy: 4 },
    storage: { ...emptyResources, food: 120 },
  },
  // food under LEDs, paid for with electricity: 1 energy per food, see
  // produceVerticalFarms; the harvest does not depend on weather or ecology
  VerticalFarm: {
    type: "VerticalFarm",
    size: 7,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, concrete: 400, steel: 200, labor: 3000 },
    maxBuilders: 40,
    produces: { ...emptyResources, food: 300 },
    // 1 water per 15 food: a closed water cycle keeps the demand small
    consumes: { ...emptyResources, labor: 20, energy: 300, water: 20 },
    storage: { ...emptyResources, food: 600 },
  },
  Forest: {
    type: "Forest",
    size: 1,
    resident: 0,
    ecology: 1,
    cost: { ...emptyResources }, // requires forestry
    maxBuilders: 0,
    produces: { ...emptyResources }, // woodcutters harvest it
    consumes: { ...emptyResources }, // later water
    recycling: { ...emptyResources, wood: 3 },
  },
  WoodStorage: {
    type: "WoodStorage",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources }, // finished immediately: no labor
    maxBuilders: 0,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    storage: { ...emptyResources, wood: 100 },
  },
  Supermarket: {
    type: "Supermarket",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, wood: 10, labor: 39 },
    maxBuilders: 3,
    produces: { ...emptyResources },
    // at most 15 workers, one per 100 customers (see staffSupermarkets)
    consumes: { ...emptyResources, labor: 15 },
    storage: { ...emptyResources, food: 100 },
    recycling: { ...emptyResources, wood: 5 },
  },
  Sawmill: {
    type: "Sawmill",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, wood: 15, labor: 52 },
    maxBuilders: 3,
    produces: { ...emptyResources, planks: 2 },
    consumes: { ...emptyResources, wood: 4, labor: 2, energy: 2 },
    storage: { ...emptyResources, planks: 20 },
    recycling: { ...emptyResources, wood: 7 },
  },
  Woodcutter: {
    type: "Woodcutter",
    size: 1,
    resident: 0,
    ecology: 0.3,
    cost: { ...emptyResources, wood: 3, labor: 8 },
    maxBuilders: 1,
    produces: { ...emptyResources }, // the output depends on the forest around
    consumes: { ...emptyResources, labor: 2 },
    recycling: { ...emptyResources, wood: 1 },
  },
  Mine: {
    type: "Mine",
    size: 1,
    area: "mountain",
    resident: 0,
    ecology: -4,
    cost: { ...emptyResources, planks: 30, labor: 300 },
    maxBuilders: 6,
    // iron ore pellets, 1 ore = 1 t; the deposit is never exhausted
    produces: { ...emptyResources, ore: 30 },
    consumes: { ...emptyResources, labor: 6, energy: 2 },
    storage: { ...emptyResources, ore: 100 },
  },
  Quarry: {
    type: "Quarry",
    size: 1,
    area: "mountain",
    resident: 0,
    ecology: -3,
    cost: { ...emptyResources, planks: 20, labor: 200 },
    maxBuilders: 4,
    produces: { ...emptyResources, stone: 50 },
    consumes: { ...emptyResources, labor: 4, energy: 1 },
    storage: { ...emptyResources, stone: 100 },
  },
  ConcretePlant: {
    type: "ConcretePlant",
    size: 1,
    resident: 0,
    // process CO2 of calcining limestone, about 5 t per week
    ecology: -4,
    cost: { ...emptyResources, planks: 40, labor: 400 },
    maxBuilders: 8,
    // 1 concrete = 1 m3: 2.3 stone, 0.35 energy and 0.2 water per m3
    produces: { ...emptyResources, concrete: 20 },
    consumes: {
      ...emptyResources,
      stone: 46,
      energy: 7,
      water: 4,
      labor: 6,
    },
    storage: { ...emptyResources, concrete: 100 },
  },
  // takes the rubble and the scrap of demolished buildings and crushes up to
  // 50 rubble to stone a week, see runRecyclingYards; it produces and consumes
  // nothing otherwise, so the stone is not in `produces`
  RecyclingYard: {
    type: "RecyclingYard",
    size: 1,
    resident: 0,
    ecology: -1,
    cost: { ...emptyResources, planks: 20, labor: 200 },
    maxBuilders: 4,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 4, energy: 2 },
    storage: { ...emptyResources, rubble: 2500, scrap: 300, stone: 100 },
  },
  Well: {
    type: "Well",
    size: 1,
    resident: 0,
    ecology: -0.5,
    cost: { ...emptyResources, wood: 10, labor: 40 },
    maxBuilders: 2,
    produces: { ...emptyResources, water: 20 },
    consumes: { ...emptyResources, labor: 1 },
    recycling: { ...emptyResources, wood: 5 },
  },
  Waterworks: {
    type: "Waterworks",
    size: 1,
    resident: 0,
    ecology: -1,
    cost: { ...emptyResources, planks: 30, labor: 300 },
    maxBuilders: 6,
    produces: { ...emptyResources, water: 200 },
    consumes: { ...emptyResources, labor: 4, energy: 0.1 },
    recycling: { ...emptyResources, wood: 7 },
  },
  // 1 hydrogen = 100 kg; it only gets the surplus energy of the week
  Electrolyzer: {
    type: "Electrolyzer",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 40, labor: 300 },
    maxBuilders: 6,
    produces: { ...emptyResources, hydrogen: 12 },
    consumes: { ...emptyResources, labor: 2, energy: 66, water: 10.8 },
    storage: { ...emptyResources, hydrogen: 50 },
  },
  // 1 steel = 1 t: 1.5 t ore, 55 kg hydrogen and 0.7 MWh per t
  Steelworks: {
    type: "Steelworks",
    size: 1,
    resident: 0,
    ecology: -3,
    cost: { ...emptyResources, planks: 60, labor: 600 },
    maxBuilders: 6,
    produces: { ...emptyResources, steel: 20 },
    consumes: {
      ...emptyResources,
      ore: 30,
      hydrogen: 11,
      energy: 14,
      labor: 8,
    },
    storage: { ...emptyResources, steel: 100 },
  },
  // pressure tanks: only capacity for the shared hydrogen stock
  HydrogenStorage: {
    type: "HydrogenStorage",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, steel: 30, planks: 20, labor: 200 },
    maxBuilders: 4,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    storage: { ...emptyResources, hydrogen: 300 },
  },
  HydroPowerPlant: {
    type: "HydroPowerPlant",
    size: 1,
    resident: 0,
    ecology: -10, // the weir blocks the whole width of the river
    // planks and concrete: a sawmill, a quarry, water and a concrete plant
    // come first
    cost: { ...emptyResources, planks: 20, concrete: 60, labor: 120 },
    maxBuilders: 4,
    produces: { ...emptyResources, energy: 10 },
    consumes: { ...emptyResources }, // fully automated
  },
  WindTurbine: {
    type: "WindTurbine",
    size: 1,
    resident: 0,
    ecology: -1, // bird strikes
    // wood, not planks: the simple starter that needs no sawmill
    cost: { ...emptyResources, wood: 10, labor: 80 },
    maxBuilders: 2,
    // 4 energy is about 24 kW continuous: a small turbine of about 100 kW
    // with a capacity factor of 20-30 %. Per 10 energy, hydro needs 20 planks,
    // 60 concrete, 120 labor, 1 river tile and changes the ecology by -11; wind needs
    // 25 wood, 200 labor, 2.5 tiles of land and changes it by about -5.
    produces: { ...emptyResources, energy: 4 },
    consumes: { ...emptyResources }, // fully automated
    recycling: { ...emptyResources, wood: 5 },
  },
  // about 1 MW: 50 energy at a capacity factor of 30 %, as much as about 12
  // small turbines, for half the labor per energy; no recycling, so it is
  // demolished but not built over
  LargeWindTurbine: {
    type: "LargeWindTurbine",
    size: 1,
    resident: 0,
    ecology: -3,
    cost: { ...emptyResources, steel: 40, concrete: 100, labor: 500 },
    maxBuilders: 10,
    produces: { ...emptyResources, energy: 50 },
    consumes: { ...emptyResources }, // fully automated
  },
  // 12.6 MW, the average offshore turbine installed in Germany in 2025: at a
  // load of 45 % that is 950 MWh per week, as much as 19 large turbines; it
  // stands at sea, uses no land and makes no noise for residents
  OffshoreWindTurbine: {
    type: "OffshoreWindTurbine",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, concrete: 400, steel: 400, labor: 4000 },
    maxBuilders: 100,
    produces: { ...emptyResources, energy: 950 },
    consumes: { ...emptyResources }, // fully automated
    area: "sea",
  },
  // about 1 MW: 150 energy per week at 90 % availability, independent of
  // weather and season (the output is net of its own pumps); no recycling, so
  // it is demolished but not built over
  GeothermalPowerPlant: {
    type: "GeothermalPowerPlant",
    size: 7,
    resident: 0,
    ecology: -1,
    cost: { ...emptyResources, steel: 100, concrete: 200, labor: 2000 },
    maxBuilders: 20,
    produces: { ...emptyResources, energy: 150 },
    consumes: { ...emptyResources },
  },
  SolarField: {
    type: "SolarField",
    size: 1,
    resident: 0,
    ecology: 0.5, // extensive meadow below the panels
    // wood is the timber mounting; the panels count as bought in (glass and
    // electronics have no producer yet)
    cost: { ...emptyResources, wood: 4, labor: 64 },
    maxBuilders: 2,
    // a tile has about 840 m2 (hex side about 18 m), which holds about
    // 85-125 kWp of ground-mounted panels; at about 1,000 kWh per kWp and
    // year that is about 2 MWh per week, i.e. 2 energy. Per 10 energy, hydro
    // needs 20 planks, 60 concrete, 1 river tile and changes the ecology by
    // -11; wind 2.5 tiles and
    // about -5; solar 5 tiles and about -2.5 (compared to forest), for 20 wood
    // and 320 labor.
    produces: { ...emptyResources, energy: 2 },
    consumes: { ...emptyResources }, // fully automated
    recycling: { ...emptyResources, wood: 2 },
  },
  BatteryStorage: {
    type: "BatteryStorage",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 20, labor: 200 },
    maxBuilders: 4,
    produces: { ...emptyResources },
    consumes: { ...emptyResources }, // fully automated
    energyStorage: { capacity: 40, charge: 40, discharge: 40, efficiency: 0.9 },
  },
  // fuel cells: 1 hydrogen (100 kg) gives 1.8 energy, at most 50 energy per
  // week; it only runs in a deficit week, see distributeEnergy
  HydrogenPowerPlant: {
    type: "HydrogenPowerPlant",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 40, steel: 15, labor: 300 },
    maxBuilders: 6,
    produces: { ...emptyResources, energy: 50 },
    consumes: { ...emptyResources, labor: 2, hydrogen: 50 / 1.8 },
  },
  PumpedStorage: {
    type: "PumpedStorage",
    size: 7,
    area: "mountain",
    resident: 0,
    ecology: -2,
    cost: {
      ...emptyResources,
      planks: 100,
      concrete: 400,
      steel: 40,
      labor: 2000,
    },
    maxBuilders: 20,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 2 },
    energyStorage: {
      capacity: 500,
      charge: 150,
      discharge: 150,
      efficiency: 0.78,
    },
  },
  CommunityGarden: {
    type: "CommunityGarden",
    size: 1,
    resident: 0,
    ecology: 0.5,
    cost: { ...emptyResources, wood: 4, labor: 12 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    recycling: { ...emptyResources, wood: 2 },
  },
  Playground: {
    type: "Playground",
    size: 1,
    resident: 0,
    ecology: 0.5,
    cost: { ...emptyResources, wood: 4, labor: 4 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    recycling: { ...emptyResources, wood: 2 },
  },
  RetroArcade: {
    type: "RetroArcade",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 8, labor: 8 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    recycling: { ...emptyResources, wood: 4 },
  },
  Cinema: {
    type: "Cinema",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 12, concrete: 20, labor: 24 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 1, energy: 1 }, // projectionist, projector
    recycling: { ...emptyResources, wood: 6 },
  },
  OpenAirStage: {
    type: "OpenAirStage",
    size: 7,
    resident: 0,
    ecology: 0.3,
    cost: { ...emptyResources, wood: 20, labor: 40 },
    maxBuilders: 4,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 4, energy: 2 }, // band and sound system
    recycling: { ...emptyResources, wood: 6 },
  },
  ConcertHall: {
    type: "ConcertHall",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 20, concrete: 40, labor: 40 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 4 }, // ensemble
    recycling: { ...emptyResources, wood: 5 },
  },
  Club: {
    type: "Club",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 12, labor: 24 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 1, energy: 2 }, // a DJ, sound and lights
    recycling: { ...emptyResources, wood: 6 },
  },
  Stadium: {
    type: "Stadium",
    size: 19,
    resident: 0,
    ecology: -0.5,
    cost: {
      ...emptyResources,
      planks: 60,
      concrete: 200,
      steel: 40,
      labor: 200,
    },
    maxBuilders: 10,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 22, energy: 4 }, // staff, floodlights
    recycling: { ...emptyResources, wood: 6 },
  },
  SportsField: {
    type: "SportsField",
    size: 7,
    resident: 0,
    ecology: 0.3,
    cost: { ...emptyResources, wood: 12, labor: 24 },
    maxBuilders: 4,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    recycling: { ...emptyResources, wood: 6 },
  },
  Theater: {
    type: "Theater",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 16, concrete: 30, labor: 32 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 2 }, // two actors
    recycling: { ...emptyResources, wood: 6 },
  },
  MusicSchool: {
    type: "MusicSchool",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 12, labor: 24 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 2 }, // two music teachers
    recycling: { ...emptyResources, wood: 6 },
  },
  School: {
    type: "School",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 12, labor: 48 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 2 }, // at most 2 teachers
    recycling: { ...emptyResources, wood: 6 },
  },
  LargeSchool: {
    type: "LargeSchool",
    size: 7,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 30, concrete: 60, labor: 120 },
    maxBuilders: 6,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 20 }, // at most 20 teachers
    recycling: { ...emptyResources, wood: 7 },
  },
  Daycare: {
    type: "Daycare",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 12, labor: 48 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    // at most 10 daycare workers, one per 8 children (see staffDaycares)
    consumes: { ...emptyResources, labor: 10 },
    recycling: { ...emptyResources, wood: 6 },
  },
  CareCenter: {
    type: "CareCenter",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 12, labor: 48 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    // at most 10 care workers, one per 5 residents (see staffCareCenters)
    consumes: { ...emptyResources, labor: 10 },
    recycling: { ...emptyResources, wood: 6 },
  },
  BikeWorkshop: {
    type: "BikeWorkshop",
    size: 1,
    resident: 0,
    ecology: 0.2,
    cost: { ...emptyResources, planks: 6, labor: 12 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources, labor: 1 }, // a mechanic
    recycling: { ...emptyResources, wood: 3 },
  },
  CargoBikeDepot: {
    type: "CargoBikeDepot",
    size: 1,
    resident: 0,
    ecology: 0.2,
    cost: { ...emptyResources, planks: 10, labor: 24 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources }, // no staff: each trip binds one rider
    recycling: { ...emptyResources, wood: 5 },
  },
  Bridge: {
    type: "Bridge",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, planks: 8, labor: 16 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    recycling: { ...emptyResources, planks: 4 },
  },
  Track: {
    type: "Track",
    size: 1,
    resident: 0,
    ecology: 0.5,
    cost: { ...emptyResources, steel: 2, planks: 1, labor: 8 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    recycling: { ...emptyResources, steel: 1 },
  },
  // a track on a straight river tile with land on both banks (placed by
  // building a Track there)
  RailBridge: {
    type: "RailBridge",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, steel: 6, planks: 8, labor: 24 },
    maxBuilders: 2,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    recycling: { ...emptyResources, steel: 3, planks: 4 },
  },
  Pylon: {
    type: "Pylon",
    size: 1,
    resident: 0,
    ecology: 0.3,
    cost: { ...emptyResources, wood: 4, labor: 4 },
    maxBuilders: 1,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    recycling: { ...emptyResources, wood: 2 },
  },
  ClearedLand: {
    type: "ClearedLand",
    size: 1,
    resident: 0,
    ecology: 0.3,
    cost: { ...emptyResources },
    maxBuilders: 0,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
    recycling: { ...emptyResources }, // no wood, but it can be built over
  },
  SettlersCamp: {
    type: "SettlersCamp",
    size: 1,
    resident: 2,
    ecology: 0,
    cost: { ...emptyResources },
    maxBuilders: 0,
    produces: { ...emptyResources, food: 2 },
    consumes: { ...emptyResources },
    storage: { ...emptyResources, food: 4 },
    recycling: { ...emptyResources },
  },
  River: {
    type: "River",
    size: 1,
    resident: 0,
    ecology: 1,
    cost: { ...emptyResources },
    maxBuilders: 0,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
  },
  AppartmentBuilding: {
    type: "AppartmentBuilding",
    size: 1,
    resident: 15,
    ecology: 0,
    cost: { ...emptyResources, planks: 6, labor: 240 },
    maxBuilders: 6,
    produces: emptyResources,
    consumes: { ...emptyResources }, // later water and energy
  },
  WoodenHouse: {
    type: "WoodenHouse",
    size: 1,
    resident: 5,
    ecology: 0.3,
    cost: { ...emptyResources, wood: 10, labor: 100 },
    maxBuilders: 4,
    produces: { ...emptyResources },
    consumes: { ...emptyResources }, // supplies itself with energy
    recycling: { ...emptyResources, wood: 5 },
  },
  // 300 residents at 35 m2: 10,500 m2, 15 floors of 700 m2; energy demand and
  // rooftop solar are in homeEnergy.ts
  HighRise: {
    type: "HighRise",
    size: 7,
    resident: 300,
    ecology: 0,
    cost: { ...emptyResources, concrete: 600, steel: 120, labor: 3000 },
    maxBuilders: 40,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
  },
  // 1,000 residents at 35 m2: 35,000 m2, 50 floors of 700 m2; energy rules
  // follow the high-rise (homeEnergy.ts)
  Skyscraper: {
    type: "Skyscraper",
    size: 7,
    resident: 1000,
    ecology: 0,
    cost: { ...emptyResources, concrete: 2500, steel: 800, labor: 12000 },
    maxBuilders: 200,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
  },
  // 90 residents at 35 m2: 3,150 m2, 9 floors of 350 m2; no steel needed
  ResidentialTower: {
    type: "ResidentialTower",
    size: 3,
    resident: 90,
    ecology: 0,
    cost: { ...emptyResources, concrete: 240, labor: 1200 },
    maxBuilders: 20,
    produces: { ...emptyResources },
    consumes: { ...emptyResources },
  },
};
