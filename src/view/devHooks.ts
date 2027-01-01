// makes the Window.__solarpunk type known to the unit test project as well
import type {} from "../global";
import {
  Matrix,
  Vector3,
  type ArcRotateCamera,
  type Engine,
  type FreeCamera,
  type InstancedMesh,
  type Scene,
} from "@babylonjs/core";
import {
  getBoardBounds,
  getBuilding,
  getExtensionSites,
  getHostSites,
  getPlacedFootprint,
  getPlacedBuilding,
  isUnderConstruction,
  type HexCoordinates,
  type Orientation,
} from "../engine/board";
import {
  BuildingDefinition,
  type BuildingType,
} from "../engine/gameDefinitions";
import { isGroundFloorExtension } from "../engine/extensions";
import { getYearlyNeed } from "../engine/maintenance";
import { HIGH_RISE_FACILITIES } from "./3d/highRise";
import { getExtentX } from "./3d/meshExtent";
import { getTrackShapes } from "./3d/track";
import {
  addResidents,
  build,
  demolish,
  expireResident,
  finishConstruction,
  getResidents,
  getState,
  getFieldEfficiency,
  getLeisureAssignments,
  getBikeResidents,
  getConstructionReport,
  grantResources,
  setPopulation,
  setHobby,
  setParents,
  setResidentAge,
  setCarriersAvailable,
  setWeatherOverride,
  setYardWood,
  startExtension,
  cancelExtensions,
  removeExtension,
  toWorkSlot,
  unlockAll,
} from "../game/game";
import { getStatistics } from "../stats/statisticsStore";
import { createSave } from "../stats/savedGame";
import { writeSave } from "./saveStorage";
import { setHintOverride } from "./ui/hintOverride";
import { cutStands, getStandState } from "../engine/forestStands";
import { TILE_TOP, hexToPixel, tileKey } from "../engine/hexGeometry";
import type { Ring } from "./3d/SelectionRing";
import type { StadiumSkin } from "./3d/stadiumModel";
import type { SeaRenderer } from "./3d/SeaRenderer";
import {
  DEFAULT_LAYER_MASK,
  MARKER_LAYER_MASK,
  type SettlerRenderer,
} from "./3d/SettlerRenderer";
import { PREVIEW_CAMERA_NAME } from "./3d/settlerPreview";
import { setRenderFailing, setStepFailing } from "./errorGuard";

type DevHooks = NonNullable<Window["__solarpunk"]>;

type DevHookSources = {
  engine: Engine;
  scene: Scene;
  camera: ArcRotateCamera;
  canvas: HTMLCanvasElement;
  ring: Ring;
  // grows the board by one step and draws the new tiles
  expandBoard: DevHooks["expandBoard"];
  getTileMaterial: DevHooks["getTileMaterial"];
  getTileInstanceStats: DevHooks["getTileInstanceStats"];
  getMountainStats: DevHooks["getMountainStats"];
  // the model currently shown on a tile ("q,r")
  models: Record<
    string,
    {
      triangles: number;
      skin?: StadiumSkin;
      extended?: boolean;
      scaffold?: boolean;
      facility?: BuildingType;
      fronts?: readonly { facility: BuildingType; tile: number }[];
      fields?: readonly number[];
      lod?: "full" | "far";
    }
  >;
  // the blueprint shown on the center tile of a construction site ("q,r")
  sites: Record<string, { getFill: () => number }>;
  // the blueprints of the extensions under construction of a host ("q,r")
  getBlueprints: (
    host: string,
  ) => ReturnType<DevHooks["getExtensionBlueprints"]>;
  // the barrier boards in front of the facilities under construction
  getBarriers: () => ReturnType<DevHooks["getBarriers"]>;
  // shows the blueprints as the extension sites are now
  syncExtensions: () => void;
  getTreeCount: DevHooks["getTreeCount"];
  getSaplingCount: DevHooks["getSaplingCount"];
  getForestSeason: DevHooks["getForestSeason"];
  getForestSectors: DevHooks["getForestSectors"];
  getCornerMaterial: DevHooks["getCornerMaterial"];
  // shows the model of a finished building
  showBuilding: (
    coords: HexCoordinates,
    type: BuildingType,
    underConstruction?: boolean,
    orientation?: Orientation,
  ) => void;
  getProgressLabels: DevHooks["getProgressLabels"];
  getProgressLabelAlpha: DevHooks["getProgressLabelAlpha"];
  getRotorMatrix: DevHooks["getRotorMatrix"];
  settlers: SettlerRenderer;
  getTrailStats: DevHooks["getTrailStats"];
  getTrailLayers: DevHooks["getTrailLayers"];
  getHighlightStats: DevHooks["getHighlightStats"];
  getCableStats: DevHooks["getCableStats"];
  getTrackStats: DevHooks["getTrackStats"];
  setTrainWagons: DevHooks["setTrainWagons"];
  getTrainStats: DevHooks["getTrainStats"];
  getNetworkTintStats: DevHooks["getNetworkTintStats"];
  getStationMarkStats: DevHooks["getStationMarkStats"];
  getStationReachStats: DevHooks["getStationReachStats"];
  getCablePreviewStats: DevHooks["getCablePreviewStats"];
  getSeaCableStats: DevHooks["getSeaCableStats"];
  getSeaCablePreviewStats: DevHooks["getSeaCablePreviewStats"];
  getPowerSignStats: DevHooks["getPowerSignStats"];
  backdrop: SeaRenderer;
  // shows the given number of generated residents; undefined: the real ones
  showSettlers: (count: number | undefined) => void;
  // opens the profile of the resident, as a tap on the figure would
  selectSettler: (id: number) => void;
};

// the window.__solarpunk API used by the e2e tests
export function createDevHooks({
  engine,
  scene,
  camera,
  canvas,
  ring,
  expandBoard,
  getTileMaterial,
  getTileInstanceStats,
  getMountainStats,
  models,
  sites,
  getBlueprints,
  getBarriers,
  syncExtensions,
  getTreeCount,
  getSaplingCount,
  getForestSeason,
  getForestSectors,
  getCornerMaterial,
  showBuilding,
  getProgressLabels,
  getProgressLabelAlpha,
  getRotorMatrix,
  settlers,
  getTrailStats,
  getTrailLayers,
  getHighlightStats,
  getCableStats,
  getTrackStats,
  setTrainWagons,
  getTrainStats,
  getNetworkTintStats,
  getStationMarkStats,
  getStationReachStats,
  getCablePreviewStats,
  getSeaCableStats,
  getSeaCablePreviewStats,
  getPowerSignStats,
  backdrop,
  showSettlers,
  selectSettler,
}: DevHookSources): DevHooks {
  // the draw calls of the last frame (the engine's counter may keep running across frames)
  let drawCalls = 0;
  let before = 0;
  scene.onBeforeRenderObservable.add(() => {
    before = engine._drawCalls.current;
  });
  // the scene renders once per view: drawCalls is the last pass (the map)
  let passes = 0;
  scene.onAfterRenderObservable.add(() => {
    drawCalls = engine._drawCalls.current - before;
    passes++;
  });
  // the whole last frame, with all its passes
  let frame = { passes: 0, drawCalls: 0 };
  let frameStart = 0;
  engine.onBeginFrameObservable.add(() => {
    passes = 0;
    frameStart = engine._drawCalls.current;
  });
  let frames = 0;
  engine.onEndFrameObservable.add(() => {
    frame = { passes, drawCalls: engine._drawCalls.current - frameStart };
    frames++;
  });
  const registerView = engine.registerView;
  // canvas position of a scene point, null outside the view
  const toScreen = (world: Vector3) => {
    const width = engine.getRenderWidth();
    const height = engine.getRenderHeight();
    const projected = Vector3.Project(
      world,
      Matrix.IdentityReadOnly,
      scene.getTransformMatrix(),
      camera.viewport.toGlobal(width, height),
    );
    if (
      projected.z < 0 ||
      projected.z > 1 ||
      projected.x < 0 ||
      projected.x > width ||
      projected.y < 0 ||
      projected.y > height
    ) {
      return null;
    }
    return {
      x: (projected.x * canvas.clientWidth) / width,
      y: (projected.y * canvas.clientHeight) / height,
    };
  };
  return {
    getSettlers: settlers.getSettlers,
    getSettlerStats: () => ({
      count: settlers.getSettlers().length,
      trianglesPerFigure: settlers.getTriangleCount(),
      meshes: settlers.getMeshCount(),
      bicycles: settlers.getBicycleCount(),
      drawCalls,
    }),
    showSettlers,
    selectSettler,
    getFrameStats: () => frame,
    failStep: setStepFailing,
    failRender: setRenderFailing,
    getFrameCount: () => frames,
    getPreviewStats: () => {
      const preview = scene.cameras.filter(
        ({ name }) => name === PREVIEW_CAMERA_NAME,
      );
      const target = (preview[0] as FreeCamera | undefined)?.getTarget();
      return {
        views: engine.views?.length ?? 0,
        cameras: preview.length,
        observers:
          scene.onBeforeRenderObservable.observers.length +
          scene.onAfterRenderObservable.observers.length,
        target: target && { x: target.x, y: target.y, z: target.z },
        mainCamera: {
          alpha: camera.alpha,
          beta: camera.beta,
          radius: camera.radius,
          maxZ: camera.maxZ,
          target: {
            x: camera.target.x,
            y: camera.target.y,
            z: camera.target.z,
          },
        },
        // whether a camera draws the selection marker
        markerOnPreview:
          preview.length > 0 &&
          (preview[0].layerMask & MARKER_LAYER_MASK) !== 0,
        markerOnMain: (camera.layerMask & MARKER_LAYER_MASK) !== 0,
        // the route line is on the default layer: both cameras draw it
        routeOnPreview:
          preview.length > 0 &&
          (preview[0].layerMask & DEFAULT_LAYER_MASK) !== 0,
        routeOnMain: (camera.layerMask & DEFAULT_LAYER_MASK) !== 0,
      };
    },
    // makes registering a view fail (or work again)
    failPreviews: (fail) => {
      engine.registerView = fail
        ? () => {
            throw new Error("preview failed on purpose");
          }
        : registerView;
    },
    // all settlers walk to the building at the tile (benchmark); undefined
    // sends them back to their loops
    sendSettlers: (coords) => {
      const placed = coords && getPlacedBuilding(coords);
      settlers.assignWork(placed ? [toWorkSlot(placed, Infinity)] : []);
    },
    advanceSettlers: settlers.advance,
    getSettlerRoute: settlers.getRoute,
    getTrails: settlers.getTrails,
    getTrailVersion: settlers.getTrailVersion,
    addTrailEdges: settlers.addTrailEdges,
    getTrailStats,
    getTrailLayers,
    getHighlightStats,
    getCableStats,
    getTrackStats,
    setTrainWagons,
    getTrainStats,
    getTrackShape: (coords) =>
      getTrackShapes().find(
        ({ tile }) => tile.q === coords.q && tile.r === coords.r,
      ),
    addTrack: (coords) => {
      // the materials pay for the track, so the stock stays as it was
      unlockAll();
      const type =
        getBuilding(coords)?.type === "River" ? "RailBridge" : "Track";
      grantResources({
        steel: BuildingDefinition[type].cost.steel,
        planks: BuildingDefinition[type].cost.planks,
      });
      build("Track", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    getNetworkTintStats,
    getStationMarkStats,
    getStationReachStats,
    getCablePreviewStats,
    getSeaCableStats,
    getSeaCablePreviewStats,
    getPowerSignStats,
    getBackdropStats: () => ({
      meshes: backdrop.meshes.map((mesh) => mesh.name),
      pickable: backdrop.meshes.filter((mesh) => mesh.isPickable).length,
      drawCalls,
      minX: Math.min(...backdrop.meshes.map((mesh) => getExtentX(mesh).minX)),
      maxX: Math.max(...backdrop.meshes.map((mesh) => getExtentX(mesh).maxX)),
    }),
    getCameraTarget: () => ({ x: camera.target.x, z: camera.target.z }),
    panCameraTo: (x, z) => camera.setTarget(new Vector3(x, 0, z)),
    getModelDrawCalls: (type) => {
      // one draw call per template mesh (opaque, glass, glow, rotor; the stadium's stage
      // skin has its own) that has an enabled instance; the far model is a level of
      // detail of its own; templates are told apart by identity, so a geometry that is built
      // again for every placement counts again
      const names = [
        type,
        `${type}Stage`,
        `${type}Solar`,
        `${type}Large`,
        `${type}Floors`,
        `${type}Scaffold`,
        ...HIGH_RISE_FACILITIES.map((facility) => `${type}${facility}`),
      ].flatMap((name) => [
        name,
        `${name}Glass`,
        `${name}Glow`,
        `${name}Rotor`,
      ]);
      const templates = new Set(
        scene.meshes.flatMap((mesh) => {
          const source = (mesh as InstancedMesh).sourceMesh;
          return mesh.isEnabled() && source && names.includes(source.name)
            ? [source]
            : [];
        }),
      );
      return templates.size;
    },
    setBackdropVisible: backdrop.setVisible,
    getSettlerMarker: settlers.getMarker,
    getSettlerActivity: settlers.getActivity,
    getSettlerOccupation: settlers.getOccupation,
    startHike: settlers.startHike,
    setSettlerCycling: settlers.setCycling,
    sendByTrain: (id, from, to) => settlers.sendByTrain(id, { from, to }),
    getSettlerRide: settlers.getRide,
    // page position (relative to the canvas) of the body (height 0.1) or head
    // (height 0.24) of a settler
    settlerToScreen: (id, part) => {
      const settler = settlers.getSettlers().find((s) => s.id === id)!;
      return toScreen(
        new Vector3(
          settler.x,
          TILE_TOP + (part === "head" ? 0.24 : 0.1) * settler.appearance.scale,
          settler.z,
        ),
      );
    },
    tileToScreen: (coords) => {
      const { x, z } = hexToPixel(coords.q, coords.r);
      return toScreen(new Vector3(x, TILE_TOP, z));
    },
    // the point above a tile center, `height` over the ground
    heightToScreen: (coords, height) => {
      const { x, z } = hexToPixel(coords.q, coords.r);
      return toScreen(new Vector3(x, TILE_TOP + height, z));
    },
    getBuildingType: (coords) => getBuilding(coords)?.type,
    getStandState: (coords) => {
      const placed = getPlacedBuilding(coords);
      return placed?.building.type === "Forest"
        ? getStandState(placed, getState().week)
        : undefined;
    },
    cutStands: (coords, count) => {
      const placed = getPlacedBuilding(coords)!;
      return cutStands(placed, getState().week, count);
    },
    isUnderConstruction,
    getConstructionReport,
    getRingTile: () => ring.tile,
    getRingTiles: () => [...ring.tiles],
    getRingOrientation: () => ring.orientation,
    isRingBlocked: () => ring.blocked,
    // makes a type a three-tile building until the page is reloaded
    setBuildingSize: (type, size) => {
      BuildingDefinition[type].size = size;
    },
    expandBoard,
    getBoardBounds,
    getTileMaterial,
    getTileInstanceStats,
    getMountainStats,
    getModelCount: (coords) => (models[tileKey(coords)] ? 1 : 0),
    getModelTriangleCount: (coords) => models[tileKey(coords)]?.triangles ?? 0,
    getModelSkin: (coords) => models[tileKey(coords)]?.skin,
    getModelLod: (coords) => models[tileKey(coords)]?.lod,
    getModelExtended: (coords) => models[tileKey(coords)]?.extended,
    getModelFields: (coords) => {
      const fields = models[tileKey(coords)]?.fields;
      return fields && [...fields];
    },
    getModelScaffold: (coords) => models[tileKey(coords)]?.scaffold,
    getModelFacility: (coords) => models[tileKey(coords)]?.facility,
    getModelFronts: (coords) => {
      const fronts = models[tileKey(coords)]?.fronts;
      return fronts && fronts.map((front) => ({ ...front }));
    },
    setCameraRadius: (radius) => {
      camera.radius = radius;
    },
    getSiteFill: (coords) => sites[tileKey(coords)]?.getFill(),
    getExtensionBlueprints: (coords) => getBlueprints(tileKey(coords)),
    getBarriers: () => getBarriers(),
    getTreeCount,
    getSaplingCount,
    getForestSeason,
    getForestSectors,
    getCornerMaterial,
    getProgressLabels,
    getProgressLabelAlpha,
    addResources: grantResources,
    addWoodStorage: (coords) => {
      build("WoodStorage", coords);
      showBuilding(coords, "WoodStorage");
    },
    addConstructionSite: (type, coords, orientation) => {
      build(type, coords, orientation);
      if (orientation) {
        showBuilding(coords, type, true, orientation);
      } else {
        showBuilding(coords, type, true);
      }
    },
    addResidentialTower: (coords, orientation) => {
      // the concrete pays for the tower, so the stock stays as it was
      grantResources({
        concrete: BuildingDefinition.ResidentialTower.cost.concrete,
      });
      build("ResidentialTower", coords, orientation);
      finishConstruction().forEach(({ coords, type, orientation }) =>
        showBuilding(coords, type, false, orientation),
      );
    },
    setCameraTarget: (coords) => {
      const { x, z } = hexToPixel(coords.q, coords.r);
      camera.setTarget(new Vector3(x, 0, z));
    },
    addForest: (coords) => {
      build("Forest", coords);
      showBuilding(coords, "Forest");
    },
    addHydroPowerPlant: (coords) => {
      build("HydroPowerPlant", coords);
      showBuilding(coords, "HydroPowerPlant");
    },
    addSolarField: (coords) => {
      build("SolarField", coords);
      showBuilding(coords, "SolarField");
    },
    addWindTurbine: (coords) => {
      build("WindTurbine", coords);
      showBuilding(coords, "WindTurbine");
    },
    getRotorMatrix,
    showLargeWindTurbine: (coords) => showBuilding(coords, "LargeWindTurbine"),
    addCommunityGarden: (coords) => {
      // the wood pays for the garden, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.CommunityGarden.cost.wood });
      build("CommunityGarden", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addPlayground: (coords) => {
      // the wood pays for the playground, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.Playground.cost.wood });
      build("Playground", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addRetroArcade: (coords) => {
      // the planks pay for the arcade, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.RetroArcade.cost.planks });
      build("RetroArcade", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addSportsField: (coords) => {
      // the wood pays for the field, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.SportsField.cost.wood });
      build("SportsField", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addCinema: (coords) => {
      // the planks pay for the cinema, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.Cinema.cost.planks });
      build("Cinema", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addOpenAirStage: (coords) => {
      // the wood pays for the stage, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.OpenAirStage.cost.wood });
      build("OpenAirStage", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addConcertHall: (coords) => {
      // the planks pay for the concert hall, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.ConcertHall.cost.planks });
      build("ConcertHall", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addClub: (coords) => {
      // the planks pay for the club, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.Club.cost.planks });
      build("Club", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addStadium: (coords) => {
      // the materials pay for the stadium, so the stock stays as it was
      grantResources({
        planks: BuildingDefinition.Stadium.cost.planks,
        steel: BuildingDefinition.Stadium.cost.steel,
      });
      build("Stadium", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addTheater: (coords) => {
      // the planks pay for the theater, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.Theater.cost.planks });
      build("Theater", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addMusicSchool: (coords) => {
      // the planks pay for the music school, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.MusicSchool.cost.planks });
      build("MusicSchool", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    demolishBuilding: (coords) => {
      const placed = getPlacedBuilding(coords);
      if (placed && demolish(placed)) {
        for (const tile of getPlacedFootprint(placed)) {
          showBuilding(tile, "ClearedLand");
        }
      }
    },
    getLeisureAssignments: () => [...getLeisureAssignments()],
    getBikeResidents: () => [...getBikeResidents()],
    showPlayground: (coords) => showBuilding(coords, "Playground"),
    showRetroArcade: (coords) => showBuilding(coords, "RetroArcade"),
    showConcertHall: (coords) => showBuilding(coords, "ConcertHall"),
    showClub: (coords) => showBuilding(coords, "Club"),
    showSportsField: (coords) => showBuilding(coords, "SportsField"),
    showPumpedStorage: (coords) => showBuilding(coords, "PumpedStorage"),
    showGeothermalPowerPlant: (coords) =>
      showBuilding(coords, "GeothermalPowerPlant"),
    showTheater: (coords) => showBuilding(coords, "Theater"),
    showOpenAirStage: (coords) => showBuilding(coords, "OpenAirStage"),
    showCinema: (coords) => showBuilding(coords, "Cinema"),
    showStadium: (coords) => showBuilding(coords, "Stadium"),
    addSchool: (coords) => {
      // the planks pay for the school, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.School.cost.planks });
      build("School", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addLargeSchool: (coords) => {
      grantResources({ planks: BuildingDefinition.LargeSchool.cost.planks });
      build("LargeSchool", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    unlockAll,
    // writes the whole game to the browser storage (true if it is stored)
    saveGame: () => writeSave(createSave()),
    getWeather: () => getState().weather,
    getFieldEfficiency: (coords) =>
      getFieldEfficiency(coords && getPlacedBuilding(coords)),
    getResources: () => getState().resources,
    getFoodProducers: () => getState().foodProducers,
    getStatistics,
    getSatisfaction: () => getState().satisfaction,
    getResidentIds: () => getResidents().map(({ id }) => id),
    getHudState: () => {
      const { week, foodBalance, energyProduced, energyUsed, previousWeek } =
        getState();
      return { week, foodBalance, energyProduced, energyUsed, previousWeek };
    },
    expireResident,
    addResidents,
    setResidentAge,
    setHobby,
    setParents,
    setPopulation,
    setOverviewHint: setHintOverride,
    setWeatherOverride,
    setCarriersAvailable,
    setYardWood,
    addWoodcutter: (coords) => {
      // the wood pays for the woodcutter, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.Woodcutter.cost.wood });
      build("Woodcutter", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addSupermarket: (coords) => {
      // the wood pays for the supermarket, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.Supermarket.cost.wood });
      build("Supermarket", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addBikeWorkshop: (coords) => {
      // the wood pays for the workshop, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.BikeWorkshop.cost.wood });
      build("BikeWorkshop", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addCargoBikeDepot: (coords) => {
      // the wood pays for the depot, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.CargoBikeDepot.cost.wood });
      build("CargoBikeDepot", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addMine: (coords) => {
      // the planks pay for the mine, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.Mine.cost.planks });
      build("Mine", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addBatteryStorage: (coords) => {
      // the planks pay for the storage, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.BatteryStorage.cost.planks });
      build("BatteryStorage", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addHydrogenPowerPlant: (coords) => {
      // the materials pay for the plant, so the stock stays as it was
      grantResources({
        planks: BuildingDefinition.HydrogenPowerPlant.cost.planks,
        steel: BuildingDefinition.HydrogenPowerPlant.cost.steel,
      });
      build("HydrogenPowerPlant", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addWaterworks: (coords) => {
      // the planks pay for the waterworks, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.Waterworks.cost.planks });
      build("Waterworks", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addElectrolyzer: (coords) => {
      // the planks pay for the electrolyzer, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.Electrolyzer.cost.planks });
      build("Electrolyzer", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addHydrogenStorage: (coords) => {
      // the materials pay for the storage, so the stock stays as it was
      grantResources({
        planks: BuildingDefinition.HydrogenStorage.cost.planks,
        steel: BuildingDefinition.HydrogenStorage.cost.steel,
      });
      build("HydrogenStorage", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addSteelworks: (coords) => {
      // the planks pay for the steelworks, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.Steelworks.cost.planks });
      build("Steelworks", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addCareCenter: (coords) => {
      // the wood pays for the care center, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.CareCenter.cost.wood });
      build("CareCenter", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addDaycare: (coords) => {
      // the wood pays for the daycare, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.Daycare.cost.wood });
      build("Daycare", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addWell: (coords) => {
      // the wood pays for the well, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.Well.cost.wood });
      build("Well", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    neglectBuilding: (coords, years) => {
      const placed = getPlacedBuilding(coords);
      if (placed) {
        placed.maintenanceArrears = getYearlyNeed(placed) * years;
      }
    },
    addPylon: (coords) => {
      // the wood pays for the pylon, so the stock stays as it was
      grantResources({ wood: BuildingDefinition.Pylon.cost.wood });
      build("Pylon", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addOffshoreWindTurbine: (coords) => {
      // the materials pay for the turbine, so the stock stays as it was
      unlockAll();
      grantResources({
        concrete: BuildingDefinition.OffshoreWindTurbine.cost.concrete,
        steel: BuildingDefinition.OffshoreWindTurbine.cost.steel,
      });
      build("OffshoreWindTurbine", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addBridge: (coords) => {
      // the planks pay for the bridge, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.Bridge.cost.planks });
      build("Bridge", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addConcretePlant: (coords) => {
      // the planks pay for the plant, so the stock stays as it was
      grantResources({
        planks: BuildingDefinition.ConcretePlant.cost.planks,
      });
      build("ConcretePlant", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addQuarry: (coords) => {
      // the planks pay for the quarry, so the stock stays as it was
      grantResources({ planks: BuildingDefinition.Quarry.cost.planks });
      build("Quarry", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    addRecyclingYard: (coords) => {
      // the planks pay for the yard, so the stock stays as it was
      grantResources({
        planks: BuildingDefinition.RecyclingYard.cost.planks,
      });
      build("RecyclingYard", coords);
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      );
    },
    startExtension: (coords, extension, field) => {
      const placed = getPlacedBuilding(coords);
      const started =
        placed !== undefined && startExtension(placed, extension, field);
      syncExtensions();
      return started;
    },
    // every tile of the board has a placed building (forest at the start)
    getFieldOrders: (coords) =>
      getHostSites(getPlacedBuilding(coords)!, "FieldSolar").map(
        ({ tile }) => tile!,
      ),
    // the ground-floor facilities ordered for the house at the coordinates
    getFacilityOrders: (coords) => {
      const host = getPlacedBuilding(coords)!;
      return getExtensionSites()
        .filter(
          (site) =>
            site.host === host && isGroundFloorExtension(site.extension!),
        )
        .map(({ extension, tile }) => ({
          facility: extension as BuildingType,
          tile: tile!,
        }));
    },
    cancelExtension: (coords, extension) => {
      const placed = getPlacedBuilding(coords);
      const cancelled =
        placed !== undefined && cancelExtensions(placed, extension);
      syncExtensions();
      return cancelled;
    },
    removeExtension: (coords, extension) => {
      const placed = getPlacedBuilding(coords);
      return placed !== undefined && removeExtension(placed, extension);
    },
    finishConstruction: () =>
      finishConstruction().forEach(({ coords, type }) =>
        showBuilding(coords, type),
      ),
  };
}
