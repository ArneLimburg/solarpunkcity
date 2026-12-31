import {
  getBuildingFootprint,
  type HexCoordinates,
  type Orientation,
} from "../../engine/board";
import {
  BuildingDefinition,
  type BuildingType,
} from "../../engine/gameDefinitions";
import { getArea } from "../../engine/areas";
import type { BoulderRenderer } from "./BoulderRenderer";
import type { CornerRenderer } from "./CornerRenderer";
import type {
  ConstructionRenderer,
  ConstructionSite,
} from "./ConstructionRenderer";
import {
  isModelType,
  type FarmRenderer,
  type TowerFront,
} from "./FarmRenderer";
import type { ForestRenderer } from "./ForestRenderer";
import { hexToPixel, tileKey } from "../../engine/hexGeometry";
import { getHydroPowerPlantRotation } from "./hydroPowerPlant";
import { getBridgeRotation } from "./bridge";
import type { ApartmentFacility } from "./apartment";
import type { HighRiseFacility } from "./highRise";
import { getResidentialTowerRotation } from "./residentialTower";
import type { StadiumSkin } from "./stadiumModel";
import type { WindTurbineRenderer } from "./WindTurbineRenderer";
import type { WoodStorageRenderer } from "./WoodStorageRenderer";
import type { GroundMaterials, TileRenderer } from "./TileRenderer";

// farmland below the four farms, compacted earth below the producing buildings
const FARMLAND_TYPES: readonly BuildingType[] = [
  "OrganicHomestead",
  "Farm",
  "AgroIndustrial",
  "VerticalFarm",
];
const EARTH_TYPES: readonly BuildingType[] = [
  "Sawmill",
  "Woodcutter",
  "Mine",
  "Quarry",
  "ConcretePlant",
  "RecyclingYard",
  "Well",
  "Waterworks",
  "Electrolyzer",
  "Steelworks",
];

// the corner shared by the three tiles of a triangle
function getCorner(footprint: HexCoordinates[]) {
  const points = footprint.map((t) => hexToPixel(t.q, t.r));
  return {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    z: points.reduce((sum, p) => sum + p.z, 0) / points.length,
  };
}

// the model shown on a tile
export type PlacedModel = {
  dispose: () => void;
  triangles: number;
  // stadiums only: the skin of the field and how to switch it
  skin?: StadiumSkin;
  setSkin?: (skin: StadiumSkin) => void;
  // the pumped storage plant, vertical farm and campus: whether the extended
  // variant is shown (a farm: whether any field shows panels)
  extended?: boolean;
  setExtended?: (extended: boolean) => void;
  // farms with fields only: the indexes of the fields that show panels
  fields?: readonly number[];
  setFields?: (fields: readonly number[]) => void;
  // vertical farms only: whether the scaffold of the extension is shown
  scaffold?: boolean;
  setScaffold?: (scaffold: boolean) => void;
  // apartment buildings only: the facility shown on the ground floor
  facility?: ApartmentFacility;
  setFacility?: (facility: ApartmentFacility | undefined) => void;
  // high-rises only: the facilities whose front is shown on their wing
  facilities?: readonly HighRiseFacility[];
  setFacilities?: (facilities: readonly HighRiseFacility[]) => void;
  // residential towers only: the facilities whose front is shown on the wing
  // of their tile
  fronts?: readonly TowerFront[];
  setFronts?: (fronts: readonly TowerFront[]) => void;
  // the level of detail shown; undefined for models without far model
  lod?: "full" | "far";
};

// replaces trees, models and ground on the footprint of a building; a
// construction site shows bare soil and the blueprint of the model
export function placeBuilding(
  coords: HexCoordinates,
  type: BuildingType,
  parts: {
    forest: ForestRenderer;
    farms: FarmRenderer;
    woodStorage: WoodStorageRenderer;
    windTurbines: WindTurbineRenderer;
    largeWindTurbines: WindTurbineRenderer;
    offshoreWindTurbines: WindTurbineRenderer;
    // the rooftop turbines of the apartment buildings
    apartmentRotors: WindTurbineRenderer;
    // the small turbines of the wooden houses
    woodenHouseRotors: WindTurbineRenderer;
    tiles: TileRenderer;
    materials: GroundMaterials;
    // the boulders of the mountain tiles
    boulders: BoulderRenderer;
    corners: CornerRenderer;
    models: Record<string, PlacedModel>;
    construction: ConstructionRenderer;
    // the blueprint shown on the center tile of a construction site
    sites: Record<string, ConstructionSite>;
  },
  underConstruction = false,
  orientation?: Orientation,
) {
  const {
    forest,
    farms,
    woodStorage,
    windTurbines,
    largeWindTurbines,
    offshoreWindTurbines,
    apartmentRotors,
    woodenHouseRotors,
    tiles,
    materials,
    boulders,
    corners,
    models,
    construction,
    sites,
  } = parts;
  const footprint = getBuildingFootprint(
    BuildingDefinition[type].size,
    coords,
    orientation,
  );
  // bare soil below construction sites, farmland below farms, gravel below
  // the wood storage, compacted earth below production buildings, grey rock
  // below finished buildings in the mountains, meadow below everything else
  // the river keeps its water below a hydro power plant, also on its site, and
  // returns when the plant is demolished
  const ground =
    type === "HydroPowerPlant" ||
    type === "River" ||
    type === "Bridge" ||
    type === "RailBridge"
      ? materials.water
      : underConstruction || type === "ClearedLand"
        ? materials.soil
        : BuildingDefinition[type].area === "mountain"
          ? materials.rock
          : FARMLAND_TYPES.includes(type)
            ? materials.farmland
            : type === "WoodStorage"
              ? materials.gravel
              : EARTH_TYPES.includes(type)
                ? materials.earth
                : materials.meadow;
  // the building replaces trees, previous models and ground on its whole footprint
  // (a building at sea stands in the water of the backdrop: no ground tile)
  const atSea = BuildingDefinition[type].area === "sea";
  for (const tile of footprint) {
    if (!atSea) {
      forest.clearTile(tile);
    }
    models[tileKey(tile)]?.dispose();
    delete models[tileKey(tile)];
    sites[tileKey(tile)]?.dispose();
    delete sites[tileKey(tile)];
  }
  // boulders give way to buildings and sites and return when the tile is emptied
  const mountain = footprint.filter((tile) => getArea(tile) === "mountain");
  if (mountain.length > 0) {
    boulders.setCovered(mountain, type !== "ClearedLand");
  }
  if (!atSea) {
    tiles.setGrounds(footprint, ground);
    corners.update(footprint);
  }
  const center =
    type === "ResidentialTower"
      ? getCorner(footprint)
      : hexToPixel(coords.q, coords.r);
  if (underConstruction) {
    // the blueprint fills with the finished model as the work proceeds
    if (type === "WoodStorage" || isModelType(type)) {
      sites[tileKey(coords)] = construction.create(
        type,
        center,
        type === "HydroPowerPlant"
          ? getHydroPowerPlantRotation(coords)
          : type === "Bridge"
            ? getBridgeRotation(coords)
            : type === "ResidentialTower"
              ? getResidentialTowerRotation(orientation)
              : 0,
      );
    }
  } else if (type === "ResidentialTower") {
    // the model stands on the corner shared by its three tiles
    models[tileKey(coords)] = farms.create(
      type,
      center,
      getResidentialTowerRotation(orientation),
    );
  } else if (type === "WoodStorage") {
    models[tileKey(coords)] = woodStorage.create(center);
  } else if (type === "HydroPowerPlant") {
    // the weir lies across the river
    models[tileKey(coords)] = farms.create(
      type,
      center,
      getHydroPowerPlantRotation(coords),
    );
  } else if (type === "Bridge") {
    // the deck lies across the river
    models[tileKey(coords)] = farms.create(
      type,
      center,
      getBridgeRotation(coords),
    );
  } else if (type === "WindTurbine") {
    // the rotor turns, see WindTurbineRenderer
    models[tileKey(coords)] = windTurbines.create(coords, center);
  } else if (type === "LargeWindTurbine") {
    // the rotor turns slower, see WindTurbineRenderer
    models[tileKey(coords)] = largeWindTurbines.create(coords, center);
  } else if (type === "OffshoreWindTurbine") {
    // the rotor turns slowest, see WindTurbineRenderer
    models[tileKey(coords)] = offshoreWindTurbines.create(coords, center);
  } else if (type === "AppartmentBuilding") {
    // the rooftop rotor turns, see WindTurbineRenderer
    models[tileKey(coords)] = apartmentRotors.create(coords, center);
  } else if (type === "WoodenHouse") {
    // the rotor of the small turbine turns, see WindTurbineRenderer
    models[tileKey(coords)] = woodenHouseRotors.create(coords, center);
  } else if (isModelType(type)) {
    // models are built from code at scale 1
    models[tileKey(coords)] = farms.create(type, center);
  }
}
