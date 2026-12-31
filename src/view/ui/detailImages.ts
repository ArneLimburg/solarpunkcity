import type { BuildingType } from "../../engine/gameDefinitions";

// detail illustrations (320 x 200) of the build details and the inspector;
// types without an entry show no image
const DETAIL_IMAGES: Partial<Record<BuildingType, string>> = {
  OrganicHomestead: "details/organic-homestead.png",
  Farm: "details/farm.png",
  AgroIndustrial: "details/agro-industrial-farm.png",
  WoodenHouse: "details/wooden-house.png",
  AppartmentBuilding: "details/apartment-building.png",
  WoodStorage: "details/wood-storage.png",
  Supermarket: "details/supermarket.png",
  Sawmill: "details/sawmill.png",
  SolarField: "details/solar-field.png",
  WindTurbine: "details/wind-turbine.png",
  HydroPowerPlant: "details/hydro-power-plant.png",
  CommunityGarden: "details/community-garden.png",
  Pylon: "details/pylon.svg",
  Track: "details/track.svg",
  SettlersCamp: "details/settlers-camp.png",
  Forest: "details/forest.png",
  River: "details/river.png",
};

export function getDetailImage(type: BuildingType): string | undefined {
  return DETAIL_IMAGES[type];
}
