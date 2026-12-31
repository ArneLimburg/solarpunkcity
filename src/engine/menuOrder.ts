import {
  BuildMenuCategories,
  BuildingTypes,
  type BuildingCategory,
  type BuildingType,
} from "./gameDefinitions";

// the fixed order of the building types of each build menu category, by stage of development;
// the build menu and the achievement dialog list them in this order
export const MENU_ORDER: Partial<Record<BuildingCategory, BuildingType[]>> = {
  SUPPLIES: [
    "OrganicHomestead",
    "Farm",
    "AgroIndustrial",
    "VerticalFarm",
    "Supermarket",
    "Well",
    "Waterworks",
  ],
  RESIDENTIAL: [
    "WoodenHouse",
    "AppartmentBuilding",
    "ResidentialTower",
    "HighRise",
    "Skyscraper",
  ],
  MATERIALS: [
    "Woodcutter",
    "WoodStorage",
    "Sawmill",
    "Quarry",
    "ConcretePlant",
    "Mine",
    "Steelworks",
    "RecyclingYard",
  ],
  ENERGY: [
    "SolarField",
    "WindTurbine",
    "HydroPowerPlant",
    "LargeWindTurbine",
    "OffshoreWindTurbine",
    "GeothermalPowerPlant",
    "Pylon",
    "BatteryStorage",
    "PumpedStorage",
    "Electrolyzer",
    "HydrogenStorage",
    "HydrogenPowerPlant",
  ],
  CULTURE: [
    "OpenAirStage",
    "RetroArcade",
    "Cinema",
    "Club",
    "MusicSchool",
    "Theater",
    "ConcertHall",
  ],
  SPORTS: ["CommunityGarden", "Playground", "SportsField", "Stadium"],
  EDUCATION: ["School", "LargeSchool", "CareCenter", "Daycare"],
  MOBILITY: ["BikeWorkshop", "Bridge", "CargoBikeDepot", "Track", "RailBridge"],
};

// the building types of a category in the fixed order, types missing in it at the end
export function getCategoryOrder(
  category: BuildingCategory,
  order: Partial<Record<BuildingCategory, BuildingType[]>> = MENU_ORDER,
): BuildingType[] {
  const listed = order[category] ?? [];
  const rank = (type: BuildingType): number => {
    const index = listed.indexOf(type);
    return index < 0 ? listed.length : index;
  };
  return (Object.keys(BuildingTypes) as BuildingType[])
    .filter((type) => BuildingTypes[type].category === category)
    .sort((a, b) => rank(a) - rank(b));
}

// the types grouped by build menu category, in menu order, each group in the fixed order;
// categories without a type are left out
export function groupByCategory(
  types: BuildingType[],
): { category: BuildingCategory; types: BuildingType[] }[] {
  const wanted = new Set(types);
  return BuildMenuCategories.map(({ name }) => ({
    category: name,
    types: getCategoryOrder(name).filter((type) => wanted.has(type)),
  })).filter(({ types: group }) => group.length > 0);
}

// the types in the order of the achievement dialog: category by category, each in the fixed order
export function sortByMenuOrder(types: BuildingType[]): BuildingType[] {
  const wanted = new Set(types);
  return BuildMenuCategories.flatMap(({ name }) =>
    getCategoryOrder(name).filter((type) => wanted.has(type)),
  );
}
