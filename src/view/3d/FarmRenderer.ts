import {
  Color3,
  Mesh,
  type InstancedMesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { buildGeometry } from "./farmGeometry";
import {
  APARTMENT_FACILITIES,
  getApartmentLayout,
  getApartmentRotorLayout,
  type ApartmentFacility,
} from "./apartment";
import { getHydroPowerPlantLayout } from "./hydroPowerPlant";
import { getSawmillLayout } from "./sawmill";
import { getBatteryStorageLayout } from "./batteryStorage";
import { getHydrogenPowerPlantLayout } from "./hydrogenPowerPlant";
import { getWaterworksLayout } from "./waterworks";
import { getElectrolyzerLayout } from "./electrolyzer";
import { getHydrogenStorageLayout } from "./hydrogenStorage";
import { getSteelworksLayout } from "./steelworks";
import { getWoodcutterLayout } from "./woodcutterModel";
import { getBikeWorkshopLayout } from "./bikeWorkshop";
import { getCargoBikeDepotLayout } from "./cargoBikeDepot";
import { getCareCenterLayout } from "./careCenter";
import { getDaycareLayout } from "./daycare";
import { getWellLayout } from "./well";
import { getBridgeLayout } from "./bridge";
import { getPylonLayout } from "./pylon";
import { getConcretePlantLayout } from "./concretePlant";
import { getMineLayout } from "./mine";
import { getQuarryLayout } from "./quarry";
import { getRecyclingYardLayout } from "./recyclingYard";
import { getSolarFieldLayout } from "./solarField";
import { getCommunityGardenLayout } from "./communityGarden";
import { getPlaygroundLayout } from "./playground";
import { getRetroArcadeLayout } from "./retroArcade";
import { getClubLayout } from "./club";
import { getTheaterLayout } from "./theater";
import { getMusicSchoolLayout } from "./musicSchool";
import { getConcertHallLayout } from "./concertHall";
import { getCinemaLayout } from "./cinema";
import { getSchoolLayout } from "./school";
import {
  EXTENDED_FLOORS as EXTENDED_SCHOOL_FLOORS,
  FLOORS as SCHOOL_FLOORS,
  getLargeSchoolLayout,
} from "./largeSchool";
import { getSportsFieldLayout } from "./sportsField";
import {
  getExtendedPumpedStorageLayout,
  getPumpedStorageLayout,
} from "./pumpedStorage";
import { getGeothermalPowerPlantLayout } from "./geothermalPowerPlant";
import {
  getHighRiseFrontLayout,
  getHighRiseLayout,
  HIGH_RISE_FACILITIES,
  type HighRiseFacility,
} from "./highRise";
import {
  getResidentialTowerLayout,
  getTowerFrontLayout,
  getTowerFrontPlacement,
} from "./residentialTower";
import { EXTENDED_FLOORS, FLOORS, getVerticalFarmLayout } from "./verticalFarm";
import { getSkyscraperLayout } from "./skyscraper";
import { getOpenAirStageLayout } from "./openAirStage";
import { getStadiumLayout, type StadiumSkin } from "./stadiumModel";
import { getWoodenHouseLayout, getWoodenHouseRotorLayout } from "./woodenHouse";
import { getWindTurbineLayout, getWindTurbineRotorLayout } from "./windTurbine";
import {
  getLargeWindTurbineLayout,
  getLargeWindTurbineRotorLayout,
} from "./largeWindTurbine";
import {
  getOffshoreWindTurbineLayout,
  getOffshoreWindTurbineRotorLayout,
} from "./offshoreWindTurbine";
import { getSupermarketLayout } from "./supermarket";
import { getSettlersCampLayout } from "./settlersCamp";
import { TILE_TOP } from "../../engine/hexGeometry";
import { getFarParts } from "./farModel";
import {
  FIELD_SOLAR_RING,
  getFieldCenters,
  getFieldPanelLayout,
} from "./fieldSolar";
import { isFarLevel } from "./lod";
import { PREVIEW_CAMERA_NAME } from "./settlerPreview";
import {
  EMISSIVE_COLORS,
  GLASS_ALPHA,
  getFarmLayout,
  isFarmType,
  rotateY,
  type FarmPart,
  type FarmType,
} from "./farms";

// building types whose model is built from code
export type ModelType =
  | FarmType
  | "AppartmentBuilding"
  | "WoodenHouse"
  | "SettlersCamp"
  | "Sawmill"
  | "BatteryStorage"
  | "HydrogenPowerPlant"
  | "Waterworks"
  | "Electrolyzer"
  | "HydrogenStorage"
  | "Steelworks"
  | "Woodcutter"
  | "BikeWorkshop"
  | "CargoBikeDepot"
  | "CareCenter"
  | "Daycare"
  | "Well"
  | "Bridge"
  | "Pylon"
  | "ConcretePlant"
  | "Mine"
  | "Quarry"
  | "RecyclingYard"
  | "Supermarket"
  | "HydroPowerPlant"
  | "SolarField"
  | "CommunityGarden"
  | "Playground"
  | "RetroArcade"
  | "Theater"
  | "MusicSchool"
  | "ConcertHall"
  | "Club"
  | "Cinema"
  | "School"
  | "LargeSchool"
  | "SportsField"
  | "PumpedStorage"
  | "GeothermalPowerPlant"
  | "HighRise"
  | "ResidentialTower"
  | "VerticalFarm"
  | "Skyscraper"
  | "OpenAirStage"
  | "Stadium"
  | "WindTurbine"
  | "LargeWindTurbine"
  | "OffshoreWindTurbine";

export function isModelType(type: string): type is ModelType {
  return (
    isFarmType(type as FarmType) ||
    type === "AppartmentBuilding" ||
    type === "WoodenHouse" ||
    type === "SettlersCamp" ||
    type === "Sawmill" ||
    type === "BatteryStorage" ||
    type === "HydrogenPowerPlant" ||
    type === "Waterworks" ||
    type === "Electrolyzer" ||
    type === "HydrogenStorage" ||
    type === "Steelworks" ||
    type === "Woodcutter" ||
    type === "BikeWorkshop" ||
    type === "CargoBikeDepot" ||
    type === "CareCenter" ||
    type === "Daycare" ||
    type === "Well" ||
    type === "Bridge" ||
    type === "Pylon" ||
    type === "ConcretePlant" ||
    type === "Mine" ||
    type === "Quarry" ||
    type === "RecyclingYard" ||
    type === "Supermarket" ||
    type === "HydroPowerPlant" ||
    type === "SolarField" ||
    type === "CommunityGarden" ||
    type === "Playground" ||
    type === "RetroArcade" ||
    type === "Theater" ||
    type === "MusicSchool" ||
    type === "ConcertHall" ||
    type === "Club" ||
    type === "Cinema" ||
    type === "School" ||
    type === "LargeSchool" ||
    type === "SportsField" ||
    type === "PumpedStorage" ||
    type === "GeothermalPowerPlant" ||
    type === "HighRise" ||
    type === "ResidentialTower" ||
    type === "VerticalFarm" ||
    type === "Skyscraper" ||
    type === "OpenAirStage" ||
    type === "Stadium" ||
    type === "WindTurbine" ||
    type === "LargeWindTurbine" ||
    type === "OffshoreWindTurbine"
  );
}

// the types with a turning rotor and the layout of the rotor at angle 0
const ROTOR_LAYOUTS: Partial<
  Record<ModelType, (hexSize: number) => FarmPart[]>
> = {
  WindTurbine: getWindTurbineRotorLayout,
  LargeWindTurbine: getLargeWindTurbineRotorLayout,
  OffshoreWindTurbine: getOffshoreWindTurbineRotorLayout,
  AppartmentBuilding: getApartmentRotorLayout,
  WoodenHouse: getWoodenHouseRotorLayout,
};

// the skins of a model: the field of the stadium, the panels over one field
// of a farm ("field", shared by all farm types), the extended pumped storage
// plant ("large"), the 20 floors of the vertical farm ("floors") and its
// scaffold while the extension is built; every skin except "pitch" is a
// template of its own
export type ModelSkin =
  | StadiumSkin
  | "field"
  | "large"
  | "floors"
  | "scaffold"
  | ApartmentFacility
  | HighRiseFacility;

const isFront = (skin: ModelSkin): skin is HighRiseFacility =>
  HIGH_RISE_FACILITIES.some((facility) => facility === skin);

// the skyscraper has the ground floor of the high-rise: its fronts are the
// templates of the high-rise (same geometry, no additional draw calls)
// and the panels over one field are the same for every farm type
const frontOwner = (type: ModelType, skin: ModelSkin): ModelType =>
  skin === "field"
    ? "Farm"
    : type === "Skyscraper" && isFront(skin)
      ? "HighRise"
      : type;

const skinKey = (type: ModelType, skin: ModelSkin) => {
  const owner = frontOwner(type, skin);
  return skin === "pitch"
    ? owner
    : `${owner}${skin[0].toUpperCase()}${skin.slice(1)}`;
};

export function getLayout(
  type: ModelType,
  hexSize: number,
  skin: ModelSkin,
): FarmPart[] {
  if (skin === "field") {
    return getFieldPanelLayout(hexSize);
  }
  if (isFarmType(type)) {
    return getFarmLayout(type, hexSize);
  }
  if (type === "Sawmill") {
    return getSawmillLayout(hexSize);
  }
  if (type === "BatteryStorage") {
    return getBatteryStorageLayout(hexSize);
  }
  if (type === "HydrogenPowerPlant") {
    return getHydrogenPowerPlantLayout(hexSize);
  }
  if (type === "Waterworks") {
    return getWaterworksLayout(hexSize);
  }
  if (type === "Electrolyzer") {
    return getElectrolyzerLayout(hexSize);
  }
  if (type === "HydrogenStorage") {
    return getHydrogenStorageLayout(hexSize);
  }
  if (type === "Steelworks") {
    return getSteelworksLayout(hexSize);
  }
  if (type === "Woodcutter") {
    return getWoodcutterLayout(hexSize);
  }
  if (type === "BikeWorkshop") {
    return getBikeWorkshopLayout(hexSize);
  }
  if (type === "CargoBikeDepot") {
    return getCargoBikeDepotLayout(hexSize);
  }
  if (type === "CareCenter") {
    return getCareCenterLayout(hexSize);
  }
  if (type === "Daycare") {
    return getDaycareLayout(hexSize);
  }
  if (type === "Well") {
    return getWellLayout(hexSize);
  }
  if (type === "Bridge") {
    return getBridgeLayout(hexSize);
  }
  if (type === "Pylon") {
    return getPylonLayout(hexSize);
  }
  if (type === "ConcretePlant") {
    return getConcretePlantLayout(hexSize);
  }
  if (type === "Mine") {
    return getMineLayout(hexSize);
  }
  if (type === "Quarry") {
    return getQuarryLayout(hexSize);
  }
  if (type === "RecyclingYard") {
    return getRecyclingYardLayout(hexSize);
  }
  if (type === "WoodenHouse") {
    return getWoodenHouseLayout(hexSize);
  }
  if (type === "Supermarket") {
    return getSupermarketLayout(hexSize);
  }
  if (type === "HydroPowerPlant") {
    return getHydroPowerPlantLayout(hexSize);
  }
  if (type === "SolarField") {
    return getSolarFieldLayout(hexSize);
  }
  if (type === "CommunityGarden") {
    return getCommunityGardenLayout(hexSize);
  }
  if (type === "Playground") {
    return getPlaygroundLayout(hexSize);
  }
  if (type === "RetroArcade") {
    return getRetroArcadeLayout(hexSize);
  }
  if (type === "Theater") {
    return getTheaterLayout(hexSize);
  }
  if (type === "MusicSchool") {
    return getMusicSchoolLayout(hexSize);
  }
  if (type === "ConcertHall") {
    return getConcertHallLayout(hexSize);
  }
  if (type === "Club") {
    return getClubLayout(hexSize);
  }
  if (type === "Cinema") {
    return getCinemaLayout(hexSize);
  }
  if (type === "School") {
    return getSchoolLayout(hexSize);
  }
  if (type === "LargeSchool") {
    return getLargeSchoolLayout(
      hexSize,
      skin === "floors" ? EXTENDED_SCHOOL_FLOORS : SCHOOL_FLOORS,
      skin === "scaffold",
    );
  }
  if (type === "SportsField") {
    return getSportsFieldLayout(hexSize);
  }
  if (type === "PumpedStorage") {
    return skin === "large"
      ? getExtendedPumpedStorageLayout(hexSize)
      : getPumpedStorageLayout(hexSize);
  }
  if (type === "GeothermalPowerPlant") {
    return getGeothermalPowerPlantLayout(hexSize);
  }
  if (type === "HighRise") {
    // a facility skin is the front of the facility on its wing, no model of its own
    const front = HIGH_RISE_FACILITIES.find((facility) => facility === skin);
    return front
      ? getHighRiseFrontLayout(hexSize, front)
      : getHighRiseLayout(hexSize);
  }
  if (type === "ResidentialTower") {
    // a facility skin is the front of the facility, built relative to its wall
    const front = HIGH_RISE_FACILITIES.find((facility) => facility === skin);
    return front
      ? getTowerFrontLayout(hexSize, front)
      : getResidentialTowerLayout(hexSize);
  }
  if (type === "VerticalFarm") {
    return getVerticalFarmLayout(
      hexSize,
      skin === "floors" ? EXTENDED_FLOORS : FLOORS,
      skin === "scaffold",
    );
  }
  if (type === "Skyscraper") {
    // a facility skin is the front on its wing, shared with the high-rise
    return isFront(skin)
      ? getHighRiseFrontLayout(hexSize, skin)
      : getSkyscraperLayout(hexSize);
  }
  if (type === "OpenAirStage") {
    return getOpenAirStageLayout(hexSize);
  }
  if (type === "Stadium") {
    return getStadiumLayout(hexSize, skin === "stage" ? "stage" : "pitch");
  }
  if (type === "WindTurbine") {
    return getWindTurbineLayout(hexSize);
  }
  if (type === "LargeWindTurbine") {
    return getLargeWindTurbineLayout(hexSize);
  }
  if (type === "OffshoreWindTurbine") {
    return getOffshoreWindTurbineLayout(hexSize);
  }
  if (type === "SettlersCamp") {
    return getSettlersCampLayout(hexSize);
  }
  return getApartmentLayout(
    hexSize,
    APARTMENT_FACILITIES.find((facility) => facility === skin),
  );
}

export type TowerFront = { facility: HighRiseFacility; tile: number };

export type FarmModel = {
  dispose: () => void;
  // the triangles of the visible skin
  triangles: number;
  // stadiums only: the skin shown on the field and how to switch it
  skin?: StadiumSkin;
  setSkin?: (skin: StadiumSkin) => void;
  // the stadium, the pumped storage plant and the vertical farm: whether the
  // extended variant is shown (a farm: whether any field shows panels)
  extended?: boolean;
  setExtended?: (extended: boolean) => void;
  // farms with fields only: the indexes of the fields that show panels
  fields?: readonly number[];
  setFields?: (fields: readonly number[]) => void;
  // vertical farms only: whether the scaffold of the extension is shown
  scaffold?: boolean;
  setScaffold?: (scaffold: boolean) => void;
  // high-rises only: the facilities whose front is shown on their wing
  facilities?: readonly HighRiseFacility[];
  setFacilities?: (facilities: readonly HighRiseFacility[]) => void;
  // residential towers only: the facilities whose front is shown on the wing
  // of their tile
  fronts?: readonly TowerFront[];
  setFronts?: (fronts: readonly TowerFront[]) => void;
  // the level of detail shown at the moment
  lod: "full" | "far";
};

// the instances of the full model of a type, switched by the distance
type Switchable = { setEnabled: (enabled: boolean) => void };
export type LodHandle = { dispose: () => void; refresh: () => void };

export type FarmRenderer = {
  // switches the instances of the full model for the far model of the type
  // when the camera is far from the center (isActive: whether the model is
  // shown at all, call refresh after it changed)
  addLod: (
    type: ModelType,
    center: { x: number; z: number },
    rotation: number,
    full: Switchable[],
    skin?: ModelSkin,
    isActive?: () => boolean,
  ) => LodHandle & { isFar: () => boolean };
  // shows a farm model on the given center tile, turned around Y by rotation
  create: (
    type: ModelType,
    center: { x: number; z: number },
    rotation?: number,
  ) => FarmModel;
  // the template meshes of a type (shared geometry, not shown themselves)
  getMeshes: (type: ModelType, skin?: ModelSkin) => Mesh[];
  // the triangles of all template meshes of a type
  getTriangles: (type: ModelType, skin?: ModelSkin) => number;
};

type Template = { meshes: Mesh[]; triangles: number };

function createMesh(
  name: string,
  geometry: ReturnType<typeof buildGeometry>,
  alpha: number,
  scene: Scene,
): Mesh {
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = geometry.positions;
  data.normals = geometry.normals;
  data.colors = geometry.colors;
  data.indices = geometry.indices;
  data.applyToMesh(mesh);
  const material = new StandardMaterial(`${name}Material`, scene);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  material.alpha = alpha;
  mesh.material = material;
  mesh.isPickable = false;
  // only the instances are shown
  mesh.isVisible = false;
  return mesh;
}

// Builds each farm type once (an opaque and a glass mesh, plus an
// emissive mesh for types with glowing parts) and shows it with instances that share the geometry.
export function createFarmRenderer(
  scene: Scene,
  hexSize: number,
): FarmRenderer {
  const templates: Record<string, Template> = {};

  const getTemplate = (type: ModelType, skin: ModelSkin = "pitch") => {
    const key = skinKey(type, skin);
    const existing = templates[key];
    if (existing) {
      return existing;
    }
    const parts = getLayout(type, hexSize, skin);
    const isGlow = (p: FarmPart) => EMISSIVE_COLORS.includes(p.color);
    const opaque = buildGeometry(
      parts.filter((p) => p.color !== "glass" && !isGlow(p)),
    );
    const glass = buildGeometry(parts.filter((p) => p.color === "glass"));
    const glow = buildGeometry(parts.filter(isGlow));
    const meshes = [createMesh(key, opaque, 1, scene)];
    if (glass.indices.length > 0) {
      meshes.push(createMesh(`${key}Glass`, glass, GLASS_ALPHA, scene));
    }
    if (glow.indices.length > 0) {
      // the emissive parts shine independent of the light; white emissive
      // lets the vertex colors set the (different) colors of the glow parts
      const sign = createMesh(`${key}Glow`, glow, 1, scene);
      const material = sign.material as StandardMaterial;
      material.emissiveColor = Color3.White();
      material.disableLighting = true;
      meshes.push(sign);
    }
    let triangles =
      (opaque.indices.length + glass.indices.length + glow.indices.length) / 3;
    const rotorLayout = ROTOR_LAYOUTS[type];
    // a facility skin of the apartment building shares the rotor of the plain one
    if (rotorLayout && skin === "pitch") {
      // the rotor is its own mesh (at angle 0, the last template): the
      // WindTurbineRenderer turns it, blueprints and holograms show it at rest
      const rotor = buildGeometry(rotorLayout(hexSize));
      meshes.push(createMesh(`${type}Rotor`, rotor, 1, scene));
      triangles += rotor.indices.length / 3;
    }
    return (templates[key] = { meshes, triangles });
  };

  const place = (
    mesh: Mesh,
    center: { x: number; z: number },
    rotation: number,
  ) => {
    const instance = mesh.createInstance(`${mesh.name}_instance`);
    instance.position.set(center.x, TILE_TOP, center.z);
    instance.rotation.y = rotation;
    instance.isPickable = false;
    return instance;
  };

  const createInstances = (
    template: Template,
    center: { x: number; z: number },
    rotation: number,
  ) => template.meshes.map((mesh) => place(mesh, center, rotation));

  // the far model of a type: one opaque mesh, built when first needed
  const farMeshes: Record<string, Mesh> = {};
  const getFarMesh = (type: ModelType, skin: ModelSkin) => {
    const key = `${skinKey(type, skin)}Far`;
    return (farMeshes[key] ??= createMesh(
      key,
      buildGeometry(getFarParts(getLayout(type, hexSize, skin), hexSize)),
      1,
      scene,
    ));
  };

  type LodEntry = {
    center: { x: number; z: number };
    far: boolean;
    apply: () => void;
  };
  const lods = new Set<LodEntry>();
  scene.onBeforeRenderObservable.add(() => {
    const camera = scene.activeCamera;
    // the preview of a settler looks from elsewhere
    if (!camera || camera.name === PREVIEW_CAMERA_NAME) {
      return;
    }
    const { x, y, z } = camera.position;
    for (const entry of lods) {
      const far = isFarLevel(
        entry.far,
        Math.hypot(x - entry.center.x, y - TILE_TOP, z - entry.center.z),
      );
      if (far !== entry.far) {
        entry.far = far;
        entry.apply();
      }
    }
  });

  const addLod: FarmRenderer["addLod"] = (
    type,
    center,
    rotation,
    full,
    skin = "pitch",
    isActive = () => true,
  ) => {
    let far: InstancedMesh | undefined;
    const entry: LodEntry = {
      center,
      far: false,
      apply: () => {
        if (entry.far && !far) {
          far = place(getFarMesh(type, skin), center, rotation);
        }
        const active = isActive();
        full.forEach((instance) => instance.setEnabled(active && !entry.far));
        far?.setEnabled(active && entry.far);
      },
    };
    lods.add(entry);
    entry.apply();
    return {
      isFar: () => entry.far,
      refresh: entry.apply,
      dispose: () => {
        lods.delete(entry);
        far?.dispose();
      },
    };
  };

  return {
    addLod,
    getMeshes: (type, skin) => getTemplate(type, skin).meshes,
    getTriangles: (type, skin) => getTemplate(type, skin).triangles,
    create: (type, center, rotation = 0) => {
      const template = getTemplate(type);
      const instances = createInstances(template, center, rotation);
      if (type === "HighRise" || type === "Skyscraper") {
        // the fronts are parts of their own: one template per facility type,
        // instanced when first shown and enabled while the facility exists
        const base = addLod(type, center, rotation, instances);
        let facilities: readonly HighRiseFacility[] = [];
        const fronts = new Map<
          HighRiseFacility,
          { instances: InstancedMesh[]; lod: ReturnType<typeof addLod> }
        >();
        return {
          dispose: () => {
            base.dispose();
            instances.forEach((instance) => instance.dispose());
            fronts.forEach((front) => {
              front.lod.dispose();
              front.instances.forEach((instance) => instance.dispose());
            });
          },
          get triangles() {
            return facilities.reduce(
              (sum, facility) => sum + getTemplate(type, facility).triangles,
              template.triangles,
            );
          },
          get lod() {
            return base.isFar() ? "far" : "full";
          },
          get facilities() {
            return facilities;
          },
          setFacilities: (next) => {
            facilities = HIGH_RISE_FACILITIES.filter((f) => next.includes(f));
            for (const facility of facilities) {
              if (!fronts.has(facility)) {
                const frontInstances = createInstances(
                  getTemplate(type, facility),
                  center,
                  rotation,
                );
                fronts.set(facility, {
                  instances: frontInstances,
                  lod: addLod(
                    type,
                    center,
                    rotation,
                    frontInstances,
                    facility,
                    () => facilities.includes(facility),
                  ),
                });
              }
            }
            fronts.forEach((front) => front.lod.refresh());
          },
        };
      }
      if (type === "ResidentialTower") {
        // the fronts are templates of their own, one per facility type, moved
        // to the wing of the tile of the facility
        const base = addLod(type, center, rotation, instances);
        let fronts: readonly TowerFront[] = [];
        const shown = new Map<
          number,
          {
            facility: HighRiseFacility;
            instances: InstancedMesh[];
            lod: ReturnType<typeof addLod>;
          }
        >();
        const remove = (tile: number) => {
          const front = shown.get(tile)!;
          front.lod.dispose();
          front.instances.forEach((instance) => instance.dispose());
          shown.delete(tile);
        };
        return {
          dispose: () => {
            base.dispose();
            instances.forEach((instance) => instance.dispose());
            [...shown.keys()].forEach(remove);
          },
          get triangles() {
            return fronts.reduce(
              (sum, { facility }) =>
                sum + getTemplate(type, facility).triangles,
              template.triangles,
            );
          },
          get lod() {
            return base.isFar() ? "far" : "full";
          },
          get fronts() {
            return fronts;
          },
          setFronts: (next) => {
            fronts = next;
            for (const tile of [...shown.keys()]) {
              if (!next.some((front) => front.tile === tile)) {
                remove(tile);
              }
            }
            for (const { facility, tile } of next) {
              if (shown.get(tile)?.facility === facility) {
                continue;
              }
              if (shown.has(tile)) {
                remove(tile);
              }
              const { x, z, angle } = getTowerFrontPlacement(tile);
              const moved = rotateY({ x, z }, rotation);
              const at = { x: center.x + moved.x, z: center.z + moved.z };
              const frontInstances = createInstances(
                getTemplate(type, facility),
                at,
                rotation + angle,
              );
              shown.set(tile, {
                facility,
                instances: frontInstances,
                lod: addLod(
                  type,
                  at,
                  rotation + angle,
                  frontInstances,
                  facility,
                ),
              });
            }
          },
        };
      }
      if (isFarmType(type) && FIELD_SOLAR_RING[type] !== undefined) {
        // the panels of one field are a template shared by all farms, placed
        // on every field that has them
        const base = addLod(type, center, rotation, instances);
        const centers = getFieldCenters(type, hexSize);
        // built when the first panels are shown
        const fieldTemplate = () => getTemplate(type, "field");
        let fields: readonly number[] = [];
        const shown = new Map<
          number,
          { instances: InstancedMesh[]; lod: ReturnType<typeof addLod> }
        >();
        const remove = (field: number) => {
          const panels = shown.get(field)!;
          panels.lod.dispose();
          panels.instances.forEach((instance) => instance.dispose());
          shown.delete(field);
        };
        return {
          dispose: () => {
            base.dispose();
            instances.forEach((instance) => instance.dispose());
            [...shown.keys()].forEach(remove);
          },
          get triangles() {
            return fields.length > 0
              ? template.triangles + fields.length * fieldTemplate().triangles
              : template.triangles;
          },
          get lod() {
            return base.isFar() ? "far" : "full";
          },
          get extended() {
            return fields.length > 0;
          },
          get fields() {
            return fields;
          },
          setFields: (next) => {
            fields = next;
            for (const field of [...shown.keys()]) {
              if (!next.includes(field)) {
                remove(field);
              }
            }
            for (const field of next) {
              if (shown.has(field)) {
                continue;
              }
              const moved = rotateY(centers[field], rotation);
              const at = { x: center.x + moved.x, z: center.z + moved.z };
              const panelInstances = createInstances(
                fieldTemplate(),
                at,
                rotation,
              );
              shown.set(field, {
                instances: panelInstances,
                lod: addLod(type, at, rotation, panelInstances, "field"),
              });
            }
          },
        };
      }
      // a second skin: the stage of the stadium
      const second: ModelSkin | undefined =
        type === "Stadium"
          ? "stage"
          : type === "PumpedStorage"
            ? "large"
            : type === "VerticalFarm" || type === "LargeSchool"
              ? "floors"
              : undefined;
      if (!second) {
        const lod = addLod(type, center, rotation, instances);
        return {
          dispose: () => {
            lod.dispose();
            instances.forEach((instance) => instance.dispose());
          },
          triangles: template.triangles,
          get lod() {
            return lod.isFar() ? "far" : "full";
          },
        };
      }
      // both skins are instance groups; only the current one is shown (the
      // stadium: the event of the week, a farm: with or without panels)
      let skin: ModelSkin = "pitch";
      const first = addLod(
        type,
        center,
        rotation,
        instances,
        "pitch",
        () => skin === "pitch",
      );
      // the other groups are made when they are first needed: a farm without
      // panels never builds the template
      const others = new Map<
        ModelSkin,
        {
          template: Template;
          instances: InstancedMesh[];
          level: ReturnType<typeof addLod>;
        }
      >();
      const ensureOther = (other: ModelSkin) => {
        if (!others.has(other)) {
          const otherTemplate = getTemplate(type, other);
          const otherInstances = createInstances(
            otherTemplate,
            center,
            rotation,
          );
          others.set(other, {
            template: otherTemplate,
            instances: otherInstances,
            level: addLod(
              type,
              center,
              rotation,
              otherInstances,
              other,
              () => skin === other,
            ),
          });
        }
      };
      const isStadium = type === "Stadium";
      // the campus works like the vertical farm: scaffold, then the floors
      const isVerticalFarm = type === "VerticalFarm" || type === "LargeSchool";
      if (isStadium) {
        ensureOther(second);
      }
      const setActive = (next: ModelSkin) => {
        skin = next;
        if (next !== "pitch") {
          ensureOther(next);
        }
        first.refresh();
        others.forEach(({ level }) => level.refresh());
      };
      // the vertical farm shows the scaffold while the extension is built
      // and the 20 floors once it is finished
      let extended = false;
      let scaffolded = false;
      const showVerticalFarm = () =>
        setActive(extended ? "floors" : scaffolded ? "scaffold" : "pitch");
      return {
        dispose: () => {
          first.dispose();
          others.forEach(({ level }) => level.dispose());
          [
            ...instances,
            ...[...others.values()].flatMap((other) => other.instances),
          ].forEach((instance) => instance.dispose());
        },
        get triangles() {
          return skin === "pitch"
            ? template.triangles
            : others.get(skin)!.template.triangles;
        },
        get skin() {
          return isStadium ? (skin as StadiumSkin) : undefined;
        },
        get extended() {
          return isStadium ? undefined : skin === second;
        },
        get scaffold() {
          return isVerticalFarm ? skin === "scaffold" : undefined;
        },
        get lod() {
          return first.isFar() ? "far" : "full";
        },
        setSkin: isStadium ? setActive : undefined,
        setExtended: isStadium
          ? undefined
          : isVerticalFarm
            ? (on: boolean) => {
                extended = on;
                showVerticalFarm();
              }
            : (on: boolean) => setActive(on ? second : "pitch"),
        setScaffold: isVerticalFarm
          ? (on: boolean) => {
              scaffolded = on;
              showVerticalFarm();
            }
          : undefined,
      };
    },
  };
}
