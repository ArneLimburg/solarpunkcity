import {
  Color3,
  Mesh,
  type InstancedMesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { buildGeometry } from "./farmGeometry";
import { getApartmentLayout, getApartmentRotorLayout } from "./apartment";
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
import { getWellLayout } from "./well";
import { getBridgeLayout } from "./bridge";
import { getConcretePlantLayout } from "./concretePlant";
import { getMineLayout } from "./mine";
import { getQuarryLayout } from "./quarry";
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
import { getLargeSchoolLayout } from "./largeSchool";
import { getSportsFieldLayout } from "./sportsField";
import { getPumpedStorageLayout } from "./pumpedStorage";
import { getGeothermalPowerPlantLayout } from "./geothermalPowerPlant";
import { getHighRiseLayout } from "./highRise";
import { getOpenAirStageLayout } from "./openAirStage";
import { getStadiumLayout, type StadiumSkin } from "./stadiumModel";
import { getWoodenHouseLayout, getWoodenHouseRotorLayout } from "./woodenHouse";
import { getWindTurbineLayout, getWindTurbineRotorLayout } from "./windTurbine";
import {
  getLargeWindTurbineLayout,
  getLargeWindTurbineRotorLayout,
} from "./largeWindTurbine";
import { getSupermarketLayout } from "./supermarket";
import { getSettlersCampLayout } from "./settlersCamp";
import { TILE_TOP } from "../../engine/hexGeometry";
import { getFarParts } from "./farModel";
import { isFarLevel } from "./lod";
import { PREVIEW_CAMERA_NAME } from "./settlerPreview";
import {
  EMISSIVE_COLORS,
  GLASS_ALPHA,
  getFarmLayout,
  isFarmType,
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
  | "Well"
  | "Bridge"
  | "ConcretePlant"
  | "Mine"
  | "Quarry"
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
  | "OpenAirStage"
  | "Stadium"
  | "WindTurbine"
  | "LargeWindTurbine";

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
    type === "Well" ||
    type === "Bridge" ||
    type === "ConcretePlant" ||
    type === "Mine" ||
    type === "Quarry" ||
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
    type === "OpenAirStage" ||
    type === "Stadium" ||
    type === "WindTurbine" ||
    type === "LargeWindTurbine"
  );
}

// the types with a turning rotor and the layout of the rotor at angle 0
const ROTOR_LAYOUTS: Partial<
  Record<ModelType, (hexSize: number) => FarmPart[]>
> = {
  WindTurbine: getWindTurbineRotorLayout,
  LargeWindTurbine: getLargeWindTurbineRotorLayout,
  AppartmentBuilding: getApartmentRotorLayout,
  WoodenHouse: getWoodenHouseRotorLayout,
};

export function getLayout(
  type: ModelType,
  hexSize: number,
  skin: StadiumSkin,
): FarmPart[] {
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
  if (type === "Well") {
    return getWellLayout(hexSize);
  }
  if (type === "Bridge") {
    return getBridgeLayout(hexSize);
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
    return getLargeSchoolLayout(hexSize);
  }
  if (type === "SportsField") {
    return getSportsFieldLayout(hexSize);
  }
  if (type === "PumpedStorage") {
    return getPumpedStorageLayout(hexSize);
  }
  if (type === "GeothermalPowerPlant") {
    return getGeothermalPowerPlantLayout(hexSize);
  }
  if (type === "HighRise") {
    return getHighRiseLayout(hexSize);
  }
  if (type === "OpenAirStage") {
    return getOpenAirStageLayout(hexSize);
  }
  if (type === "Stadium") {
    return getStadiumLayout(hexSize, skin);
  }
  if (type === "WindTurbine") {
    return getWindTurbineLayout(hexSize);
  }
  if (type === "LargeWindTurbine") {
    return getLargeWindTurbineLayout(hexSize);
  }
  return type === "SettlersCamp"
    ? getSettlersCampLayout(hexSize)
    : getApartmentLayout(hexSize);
}

export type FarmModel = {
  dispose: () => void;
  // the triangles of the visible skin
  triangles: number;
  // stadiums only: the skin shown on the field and how to switch it
  skin?: StadiumSkin;
  setSkin?: (skin: StadiumSkin) => void;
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
    skin?: StadiumSkin,
    isActive?: () => boolean,
  ) => LodHandle & { isFar: () => boolean };
  // shows a farm model on the given center tile, turned around Y by rotation
  create: (
    type: ModelType,
    center: { x: number; z: number },
    rotation?: number,
  ) => FarmModel;
  // the template meshes of a type (shared geometry, not shown themselves)
  getMeshes: (type: ModelType) => Mesh[];
  // the triangles of all template meshes of a type
  getTriangles: (type: ModelType) => number;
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

  // the stage skin of the stadium is a template of its own
  const getTemplate = (type: ModelType, skin: StadiumSkin = "pitch") => {
    const key = skin === "stage" ? `${type}Stage` : type;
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
    if (rotorLayout) {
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
  const getFarMesh = (type: ModelType, skin: StadiumSkin) => {
    const key = skin === "stage" ? `${type}StageFar` : `${type}Far`;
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
    getMeshes: (type) => getTemplate(type).meshes,
    getTriangles: (type) => getTemplate(type).triangles,
    create: (type, center, rotation = 0) => {
      const template = getTemplate(type);
      const instances = createInstances(template, center, rotation);
      if (type !== "Stadium") {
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
      // both skins of the field are instance groups; only that of the week's
      // event is shown
      const stage = getTemplate(type, "stage");
      const groups: Record<StadiumSkin, InstancedMesh[]> = {
        pitch: instances,
        stage: createInstances(stage, center, rotation),
      };
      const triangles = { pitch: template.triangles, stage: stage.triangles };
      let skin: StadiumSkin = "pitch";
      const levels: Record<StadiumSkin, ReturnType<typeof addLod>> = {
        pitch: addLod(
          type,
          center,
          rotation,
          groups.pitch,
          "pitch",
          () => skin === "pitch",
        ),
        stage: addLod(
          type,
          center,
          rotation,
          groups.stage,
          "stage",
          () => skin === "stage",
        ),
      };
      const setSkin = (next: StadiumSkin) => {
        skin = next;
        levels.pitch.refresh();
        levels.stage.refresh();
      };
      return {
        dispose: () => {
          levels.pitch.dispose();
          levels.stage.dispose();
          [...groups.pitch, ...groups.stage].forEach((instance) =>
            instance.dispose(),
          );
        },
        get triangles() {
          return triangles[skin];
        },
        get skin() {
          return skin;
        },
        get lod() {
          return levels.pitch.isFar() ? "far" : "full";
        },
        setSkin,
      };
    },
  };
}
