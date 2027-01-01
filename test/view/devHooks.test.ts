import { expect, test, vi } from "vitest";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import type { ArcRotateCamera, Engine, Scene } from "@babylonjs/core";

const project = vi.hoisted(() => vi.fn());

vi.mock("@babylonjs/core", () => {
  class Vector3 {
    static Project = project;
    x: number;
    y: number;
    z: number;
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
  }
  return {
    Vector3,
    Matrix: { IdentityReadOnly: {} },
    MaterialPluginBase: class {},
  };
});

import {
  GRID_RADIUS,
  getPlacedBuilding,
  getRiverCourse,
} from "../../src/engine/board";
import { getArrears, getYearlyNeed } from "../../src/engine/maintenance";
import { build, getResidents, getState } from "../../src/game/game";
import { createDevHooks } from "../../src/view/devHooks";

const templates = new Map<string, { name: string }>();
// the instances of one template share one source mesh
const instance = (source: string, enabled: boolean) => {
  if (!templates.has(source)) templates.set(source, { name: source });
  return { sourceMesh: templates.get(source), isEnabled: () => enabled };
};

const sendByTrain = vi.fn(() => true);

function setup() {
  const showBuilding = vi.fn();
  const syncExtensions = vi.fn();
  const showSettlers = vi.fn();
  const selectSettler = vi.fn();
  const assignWork = vi.fn();
  const advance = vi.fn();
  const addTrailEdges = vi.fn();
  const toGlobal = vi.fn(() => "viewport");
  const setTarget = vi.fn();
  const mainCamera = {
    viewport: { toGlobal },
    setTarget,
    alpha: 1,
    beta: 2,
    radius: 3,
    target: { x: 4, y: 5, z: 6 },
    layerMask: 0xffffffff,
  } as unknown as ArcRotateCamera;
  const extent = (minX: number, maxX: number) => ({
    getBoundingInfo: () => ({
      boundingBox: { minimumWorld: { x: minX }, maximumWorld: { x: maxX } },
    }),
  });
  const backdrop = {
    meshes: [
      { name: "sea", isPickable: false, ...extent(-80, 70) },
      { name: "beach", isPickable: false, ...extent(-60, 90) },
    ] as never[],
    setVisible: vi.fn(),
    setEdgeExtension: vi.fn(),
  };
  const frame = {
    drawCalls: 0,
    beforeRender: () => {},
    afterRender: () => {},
    beginFrame: () => {},
    endFrame: () => {},
  };
  const originalRegisterView = vi.fn();
  const engine = {
    getRenderWidth: () => 200,
    getRenderHeight: () => 100,
    registerView: originalRegisterView,
    views: [{}, {}] as unknown[] | undefined,
    onBeginFrameObservable: {
      add: (callback: () => void) => {
        frame.beginFrame = callback;
      },
    },
    onEndFrameObservable: {
      add: (callback: () => void) => {
        frame.endFrame = callback;
      },
    },
    _drawCalls: {
      get current() {
        return frame.drawCalls;
      },
    },
  };
  const cameras: {
    name: string;
    layerMask: number;
    getTarget: () => unknown;
  }[] = [];
  const hooks = createDevHooks({
    engine: engine as unknown as Engine,
    scene: {
      cameras,
      onBeforeRenderObservable: {
        observers: [1, 2],
        add: (callback: () => void) => {
          frame.beforeRender = callback;
        },
      },
      onAfterRenderObservable: {
        observers: [3],
        add: (callback: () => void) => {
          frame.afterRender = callback;
        },
      },
      getTransformMatrix: () => "matrix",
      meshes: [
        instance("Well", true),
        instance("Well", true),
        instance("WellGlass", true),
        instance("WellFar", true),
        instance("WellGlow", false),
        instance("Mine", true),
        instance("MineStageGlow", true),
        // a second template with the same name: the geometry was built again
        {
          sourceMesh: { name: "Cinema" },
          isEnabled: () => true,
        },
        {
          sourceMesh: { name: "Cinema" },
          isEnabled: () => true,
        },
        { name: "ground", isEnabled: () => true },
      ],
    } as unknown as Scene,
    settlers: {
      sync: vi.fn(),
      setFigureSource: vi.fn(),
      resync: vi.fn(),
      getFigureIds: () => [],
      setView: vi.fn(),
      boardChanged: vi.fn(),
      getPose: vi.fn(),
      getSettlers: () =>
        [
          { id: 1, x: 0, z: 0, appearance: { scale: 1 } },
          { id: 2, x: 1, z: 1, appearance: { scale: 0.5 } },
        ] as never,
      pick: vi.fn(),
      select: vi.fn(),
      getMarker: () => ({ id: 2, visible: true }),
      getActivity: () => "Idle",
      getOccupation: () => "No current job",
      startHike: () => true,
      assignWork,
      assignBikes: vi.fn(),
      assignRiders: vi.fn(),
      getRides: () => [],
      sendByTrain: sendByTrain,
      getRide: () => "waiting",
      assignHomes: vi.fn(),
      getPlace: vi.fn(),
      isHomeUnreachable: vi.fn(),
      advance,
      getRoute: () => ({ visible: false, tiles: [] }),
      setEdgeListener: vi.fn(),
      getTrails: () => [{ edge: "0,0|1,0", wear: 4, level: "narrow" }],
      getTrailVersion: () => 2,
      addTrailEdges,
      getTriangleCount: () => 164,
      getMeshCount: () => 3,
      setCycling: () => true,
      getBicycleCount: () => 1,
    },
    showSettlers,
    selectSettler,
    getTrailStats: () => ({ narrow: 1, wide: 2, bikePath: 3, meshes: 3 }),
    getTrailLayers: () => ({
      narrow: { y: 1, zOffset: 0, zOffsetUnits: -4 },
      wide: { y: 2, zOffset: 0, zOffsetUnits: -8 },
      bikePath: { y: 3, zOffset: 0, zOffsetUnits: -12 },
    }),
    getHighlightStats: () => ({
      centers: [{ q: 1, r: 2 }],
      tiles: 1,
      alpha: 0.5,
      meshes: 1,
    }),
    getCableStats: () => ({ cables: 2, groundCables: 0, meshes: 1 }),
    getTrackStats: () => ({
      tiles: 2,
      meshes: 1,
      shapes: 2,
      maxTriangles: 300,
      triangles: 600,
    }),
    setTrainWagons: vi.fn(),
    getTrainStats: () => ({
      known: 1,
      shown: 1,
      meshes: 2,
      maxTriangles: 900,
      trains: [],
    }),
    getNetworkTintStats: () => ({ tiles: 3, colors: [0, 1], meshes: 1 }),
    getStationMarkStats: () => ({ tiles: 2, colors: [0], meshes: 1 }),
    getStationReachStats: () => ({ centers: [], tiles: 0, meshes: 0 }),
    getCablePreviewStats: () => ({ cables: 1, groundCables: 0, meshes: 1 }),
    getSeaCableStats: () => ({ cables: 3, groundCables: 0, meshes: 1 }),
    getSeaCablePreviewStats: () => ({ cables: 4, groundCables: 0, meshes: 1 }),
    getPowerSignStats: () => ({ centers: [], size: 1, meshes: 0 }),
    backdrop,
    camera: mainCamera,
    canvas: { clientWidth: 100, clientHeight: 50 } as HTMLCanvasElement,
    ring: {
      tile: { q: 1, r: 1 },
      orientation: null,
      tiles: [{ q: 1, r: 1 }],
      blocked: true,
      show: vi.fn(),
      hide: vi.fn(),
    },
    expandBoard: () => ({ qMin: -35, qMax: 35, sMin: -35, sMax: 35 }),
    getTileMaterial: (coords) => (coords.q === 0 ? "meadow" : undefined),
    getTileInstanceStats: () => ({ instances: 7, finiteMatrices: 7 }),
    getMountainStats: () => ({
      meshes: 1,
      triangles: 5,
      pickable: false,
      inView: true,
      minX: -1,
      maxX: 1,
    }),
    models: {
      "0,0": {
        triangles: 42,
        skin: "stage",
        extended: true,
        scaffold: false,
        facility: "Club",
        fronts: [{ facility: "Club", tile: 1 }],
        fields: [2, 4],
        lod: "far",
      },
    },
    sites: { "1,0": { getFill: () => 0.5 } },
    getBlueprints: (host) =>
      host === "6,6"
        ? [
            {
              extension: "FieldSolar",
              tile: 2,
              fill: 0.25,
              enabled: true,
              center: { x: 1, z: 2 },
            },
          ]
        : [],
    getBarriers: () => [
      {
        key: "2,2/Club/1",
        host: "2,2",
        extension: "Club",
        tile: 1,
        x: 1,
        z: 2,
        angle: 0,
        enabled: true,
      },
    ],
    syncExtensions,
    getTreeCount: () => 3,
    getSaplingCount: () => 1,
    getForestSeason: () => ({
      group: 2,
      month: 0,
      deciduousVisible: false,
      snow: true,
    }),
    getForestSectors: () => [
      { key: "0_0", distance: 12, trees: true, canopies: false },
    ],
    getCornerMaterial: (_coords, corner) =>
      corner === 2 ? "meadow" : undefined,
    showBuilding,
    getProgressLabels: () => [{ text: "40%", x: 0, z: 0 }],
    getProgressLabelAlpha: () => 0,
    getRotorMatrix: (coords) => (coords.q === 4 ? [1] : undefined),
  });
  return {
    hooks,
    mainCamera,
    toGlobal,
    setTarget,
    showBuilding,
    syncExtensions,
    showSettlers,
    selectSettler,
    assignWork,
    addTrailEdges,
    advance,
    frame,
    backdrop,
    engine,
    cameras,
    originalRegisterView,
  };
}

test("advanceSettlers moves the settler simulation forward", () => {
  const { hooks, advance } = setup();
  hooks.advanceSettlers(5);
  expect(advance).toHaveBeenCalledWith(5);
});

test("the frame stats count the passes and draw calls of the whole frame", () => {
  const { hooks, frame } = setup();
  frame.beginFrame();
  frame.afterRender();
  frame.afterRender();
  frame.drawCalls = 30;
  frame.endFrame();
  expect(hooks.getFrameStats()).toEqual({ passes: 2, drawCalls: 30 });
  expect(hooks.getFrameCount()).toBe(1);
});

test("the preview stats report views, cameras, target, main camera and layers", () => {
  const { hooks, engine, cameras } = setup();
  expect(hooks.getPreviewStats()).toEqual({
    views: 2,
    cameras: 0,
    observers: 3,
    target: undefined,
    mainCamera: { alpha: 1, beta: 2, radius: 3, target: { x: 4, y: 5, z: 6 } },
    markerOnPreview: false,
    markerOnMain: true,
    routeOnPreview: false,
    routeOnMain: true,
  });
  engine.views = undefined;
  cameras.push(
    { name: "other", layerMask: 0, getTarget: () => undefined },
    {
      name: "settlerPreviewCamera",
      layerMask: 0x0fffffff,
      getTarget: () => ({ x: 1, y: 2, z: 3 }),
    },
  );
  expect(hooks.getPreviewStats()).toMatchObject({
    views: 0,
    cameras: 1,
    target: { x: 1, y: 2, z: 3 },
    markerOnPreview: false,
    routeOnPreview: true,
  });
});

test("failPreviews makes registering a view throw until it is switched off", () => {
  const { hooks, engine, originalRegisterView } = setup();
  hooks.failPreviews(true);
  expect(() => engine.registerView({} as never, {} as never)).toThrow(
    "preview failed on purpose",
  );
  hooks.failPreviews(false);
  expect(engine.registerView).toBe(originalRegisterView);
});

test("sendSettlers sends everybody to the building at the tile, or nowhere", () => {
  const { hooks, assignWork, addTrailEdges } = setup();
  hooks.sendSettlers({ q: 0, r: 0 });
  expect(assignWork).toHaveBeenLastCalledWith([
    { key: "0,0", tiles: [{ q: 0, r: 0 }], workers: Infinity },
  ]);
  hooks.sendSettlers(undefined);
  expect(assignWork).toHaveBeenLastCalledWith([]);
  expect(hooks.getSettlerRoute()).toEqual({ visible: false, tiles: [] });
  expect(hooks.getTrails()).toEqual([
    { edge: "0,0|1,0", wear: 4, level: "narrow" },
  ]);
  expect(hooks.getTrailVersion()).toBe(2);
  hooks.addTrailEdges(["0,0|1,0"]);
  expect(addTrailEdges).toHaveBeenCalledWith(["0,0|1,0"]);
  expect(hooks.getTrailStats()).toEqual({
    narrow: 1,
    wide: 2,
    bikePath: 3,
    meshes: 3,
  });
  expect(hooks.getTrailLayers().wide).toEqual({
    y: 2,
    zOffset: 0,
    zOffsetUnits: -8,
  });
  expect(hooks.getHighlightStats()).toEqual({
    centers: [{ q: 1, r: 2 }],
    tiles: 1,
    alpha: 0.5,
    meshes: 1,
  });
});

test("the backdrop hooks report the meshes and switch them", () => {
  const { hooks, frame, backdrop } = setup();
  frame.drawCalls = 5;
  frame.beforeRender();
  frame.drawCalls = 9;
  frame.afterRender();
  expect(hooks.getBackdropStats()).toEqual({
    meshes: ["sea", "beach"],
    pickable: 0,
    drawCalls: 4,
    minX: -80,
    maxX: 90,
  });
  hooks.setBackdropVisible(false);
  expect(backdrop.setVisible).toHaveBeenCalledWith(false);
});

test("the camera hooks report the target and pan it", () => {
  const { hooks, setTarget } = setup();
  expect(hooks.getCameraTarget()).toEqual({ x: 4, z: 6 });
  hooks.panCameraTo(10, 20);
  expect(setTarget).toHaveBeenCalledTimes(1);
});

test("getModelDrawCalls counts the enabled template meshes of one type", () => {
  const { hooks } = setup();
  expect(hooks.getModelDrawCalls("Well")).toBe(2);
  expect(hooks.getModelDrawCalls("Mine")).toBe(2);
  expect(hooks.getModelDrawCalls("Club")).toBe(0);
  // two different source meshes with the same name are two draw calls
  expect(hooks.getModelDrawCalls("Cinema")).toBe(2);
});

test("the settler hooks report figures, triangles and the last frame's draw calls", () => {
  const { hooks, frame, showSettlers, selectSettler } = setup();
  frame.drawCalls = 100; // the counter keeps running across frames
  frame.beforeRender();
  frame.drawCalls = 111;
  frame.afterRender();
  frame.drawCalls = 0;
  expect(hooks.getSettlers()).toHaveLength(2);
  expect(hooks.getSettlerStats()).toEqual({
    count: 2,
    trianglesPerFigure: 164,
    meshes: 3,
    bicycles: 1,
    drawCalls: 11,
  });
  expect(hooks.setSettlerCycling(1, true)).toBe(true);
  expect(hooks.sendByTrain(1, { q: 0, r: 0 }, { q: 5, r: 0 })).toBe(true);
  expect(sendByTrain).toHaveBeenCalledWith(1, {
    from: { q: 0, r: 0 },
    to: { q: 5, r: 0 },
  });
  expect(hooks.getSettlerRide(1)).toBe("waiting");
  hooks.showSettlers(5);
  expect(showSettlers).toHaveBeenCalledWith(5);
  hooks.selectSettler(7);
  expect(selectSettler).toHaveBeenCalledWith(7);
});

test("getConstructionReport reports sites only", () => {
  const { hooks } = setup();
  build("OrganicHomestead", { q: -7, r: 7 });
  expect(hooks.getConstructionReport({ q: -7, r: 7 })?.percent).toBe(0);
  expect(hooks.getConstructionReport({ q: 5, r: 5 })).toBeUndefined();
});

test("finishConstruction shows the models of the finished sites", () => {
  const { hooks, showBuilding } = setup();
  build("OrganicHomestead", { q: 7, r: 7 });
  hooks.finishConstruction();
  expect(showBuilding).toHaveBeenCalledWith({ q: 7, r: 7 }, "OrganicHomestead");
});

test("addWoodStorage builds a finished wood storage and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addWoodStorage({ q: 8, r: 8 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 8, r: 8 }, "WoodStorage");
  expect(hooks.getBuildingType({ q: 8, r: 8 })).toBe("WoodStorage");
  expect(hooks.isUnderConstruction({ q: 8, r: 8 })).toBe(false);
});

test("addConstructionSite builds a site and shows its blueprint", () => {
  const { hooks, showBuilding } = setup();
  hooks.addConstructionSite("OrganicHomestead", { q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith(
    { q: 9, r: 9 },
    "OrganicHomestead",
    true,
  );
  expect(hooks.isUnderConstruction({ q: 9, r: 9 })).toBe(true);
});

test("addConstructionSite passes the orientation of a triangle on", () => {
  const { hooks, showBuilding } = setup();
  hooks.addConstructionSite("ResidentialTower", { q: 9, r: 9 }, "up");
  expect(showBuilding).toHaveBeenCalledWith(
    { q: 9, r: 9 },
    "ResidentialTower",
    true,
    "up",
  );
  expect(hooks.isUnderConstruction({ q: 9, r: 9 })).toBe(true);
});

test("addResidentialTower places a finished tower in the orientation and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addResidentialTower({ q: 9, r: 9 }, "up");
  expect(showBuilding).toHaveBeenCalledWith(
    { q: 9, r: 9 },
    "ResidentialTower",
    false,
    "up",
  );
  expect(hooks.getBuildingType({ q: 9, r: 9 })).toBe("ResidentialTower");
  expect(hooks.isUnderConstruction({ q: 9, r: 9 })).toBe(false);
});

test("setCameraTarget points the camera at the tile", () => {
  const { hooks, setTarget } = setup();
  hooks.setCameraTarget({ q: 0, r: 0 });
  expect(setTarget).toHaveBeenCalledTimes(1);
});

test("setCameraRadius sets the distance of the camera", () => {
  const { hooks, mainCamera } = setup();
  hooks.setCameraRadius(90);
  expect(mainCamera.radius).toBe(90);
});

test("addForest replaces a building by forest and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addWoodStorage({ q: 8, r: 8 });
  hooks.addForest({ q: 8, r: 8 });
  expect(showBuilding).toHaveBeenLastCalledWith({ q: 8, r: 8 }, "Forest");
  expect(hooks.getBuildingType({ q: 8, r: 8 })).toBe("Forest");
});

test("addHydroPowerPlant builds the plant on a river tile and shows it", () => {
  const { hooks, showBuilding } = setup();
  const tile = getRiverCourse(GRID_RADIUS)[3];
  hooks.addHydroPowerPlant(tile);
  expect(showBuilding).toHaveBeenCalledWith(tile, "HydroPowerPlant");
  expect(hooks.getBuildingType(tile)).toBe("HydroPowerPlant");
});

test("addSolarField builds the field and shows it", () => {
  const { hooks, showBuilding } = setup();
  const tile = { q: 3, r: 3 };
  hooks.addSolarField(tile);
  expect(showBuilding).toHaveBeenCalledWith(tile, "SolarField");
  expect(hooks.getBuildingType(tile)).toBe("SolarField");
});

test("addWindTurbine builds the turbine and shows it, the rotor matrix is passed on", () => {
  const { hooks, showBuilding } = setup();
  const tile = { q: 4, r: 4 };
  hooks.addWindTurbine(tile);
  expect(showBuilding).toHaveBeenCalledWith(tile, "WindTurbine");
  expect(hooks.getBuildingType(tile)).toBe("WindTurbine");
  expect(hooks.getRotorMatrix(tile)).toEqual([1]);
  expect(hooks.getRotorMatrix({ q: 0, r: 0 })).toBeUndefined();
});

test("showLargeWindTurbine shows the large wind turbine model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showLargeWindTurbine({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "LargeWindTurbine");
});

test("showPlayground shows the playground model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showPlayground({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "Playground");
});

test("showRetroArcade shows the retro arcade model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showRetroArcade({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "RetroArcade");
});

test("addTheater places a finished theater", () => {
  const { hooks, showBuilding } = setup();
  const coords = { q: 20, r: -5 };
  hooks.addTheater(coords);
  expect(showBuilding).toHaveBeenCalledWith(coords, "Theater");
  expect(hooks.getBuildingType(coords)).toBe("Theater");
  expect(hooks.isUnderConstruction(coords)).toBe(false);
});

test("addMusicSchool places a finished music school", () => {
  const { hooks, showBuilding } = setup();
  const coords = { q: 20, r: -7 };
  hooks.addMusicSchool(coords);
  expect(showBuilding).toHaveBeenCalledWith(coords, "MusicSchool");
  expect(hooks.getBuildingType(coords)).toBe("MusicSchool");
  expect(hooks.isUnderConstruction(coords)).toBe(false);
});

test("addCinema places a finished cinema", () => {
  const { hooks, showBuilding } = setup();
  const coords = { q: 20, r: -6 };
  hooks.addCinema(coords);
  expect(showBuilding).toHaveBeenCalledWith(coords, "Cinema");
  expect(hooks.getBuildingType(coords)).toBe("Cinema");
  expect(hooks.isUnderConstruction(coords)).toBe(false);
});

test("addOpenAirStage and addConcertHall place finished venues", () => {
  const { hooks, showBuilding } = setup();
  const stage = { q: 20, r: -6 };
  hooks.addOpenAirStage(stage);
  expect(showBuilding).toHaveBeenCalledWith(stage, "OpenAirStage");
  expect(hooks.getBuildingType(stage)).toBe("OpenAirStage");
  expect(hooks.isUnderConstruction(stage)).toBe(false);
  const hall = { q: -20, r: 6 };
  hooks.addConcertHall(hall);
  expect(showBuilding).toHaveBeenCalledWith(hall, "ConcertHall");
  expect(hooks.getBuildingType(hall)).toBe("ConcertHall");
  expect(hooks.isUnderConstruction(hall)).toBe(false);
});

test("addClub places a finished club", () => {
  const { hooks, showBuilding } = setup();
  const coords = { q: 0, r: -12 };
  hooks.addClub(coords);
  expect(showBuilding).toHaveBeenCalledWith(coords, "Club");
  expect(hooks.getBuildingType(coords)).toBe("Club");
  expect(hooks.isUnderConstruction(coords)).toBe(false);
});

test("addStadium places a finished stadium", () => {
  const { hooks, showBuilding } = setup();
  const coords = { q: 0, r: 12 };
  hooks.unlockAll(); // the stadium needs an audience
  hooks.addStadium(coords);
  expect(showBuilding).toHaveBeenCalledWith(coords, "Stadium");
  expect(hooks.getBuildingType(coords)).toBe("Stadium");
  expect(hooks.isUnderConstruction(coords)).toBe(false);
});

test("saveGame writes the game to the browser storage", () => {
  const setItem = vi.fn();
  vi.stubGlobal("window", { localStorage: { setItem } });
  try {
    const { hooks } = setup();
    expect(hooks.saveGame()).toBe(true);
    expect(setItem).toHaveBeenCalledWith(
      "solarpunkcity.save",
      expect.stringContaining('"version":3'),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

test("showTheater shows the theater model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showTheater({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "Theater");
});

test("showClub shows the club model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showClub({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "Club");
});

test("showConcertHall shows the concert hall model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showConcertHall({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "ConcertHall");
});

test("showSportsField shows the sports field model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showSportsField({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "SportsField");
});

test("showPumpedStorage shows the pumped storage model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showPumpedStorage({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "PumpedStorage");
});

test("showGeothermalPowerPlant shows the geothermal power plant model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showGeothermalPowerPlant({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith(
    { q: 9, r: 9 },
    "GeothermalPowerPlant",
  );
});

test("showOpenAirStage shows the open-air stage model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showOpenAirStage({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "OpenAirStage");
});

test("showCinema shows the cinema model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showCinema({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "Cinema");
});

test("showStadium shows the stadium model only", () => {
  const { hooks, showBuilding } = setup();
  hooks.showStadium({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "Stadium");
});

test("addCommunityGarden places a finished garden and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addCommunityGarden({ q: 9, r: 9 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 9, r: 9 }, "CommunityGarden");
  expect(hooks.getBuildingType({ q: 9, r: 9 })).toBe("CommunityGarden");
  expect(hooks.isUnderConstruction({ q: 9, r: 9 })).toBe(false);
});

test("addRetroArcade places a finished retro arcade", () => {
  const { hooks, showBuilding } = setup();
  const coords = { q: 8, r: -7 };
  hooks.addRetroArcade(coords);
  expect(showBuilding).toHaveBeenCalledWith(coords, "RetroArcade");
  expect(hooks.getBuildingType(coords)).toBe("RetroArcade");
  expect(hooks.isUnderConstruction(coords)).toBe(false);
});

test("addSportsField places a finished sports field", () => {
  const { hooks, showBuilding } = setup();
  const coords = { q: 20, r: -5 };
  hooks.addSportsField(coords);
  expect(showBuilding).toHaveBeenCalledWith(coords, "SportsField");
  expect(hooks.getBuildingType(coords)).toBe("SportsField");
  expect(hooks.isUnderConstruction(coords)).toBe(false);
});

test("setHobby gives a resident a hobby", () => {
  const { hooks } = setup();
  const [first] = hooks.getSettlers();
  hooks.setHobby(first.id, "Arcade gaming");
  hooks.setHobby(-1, "Arcade gaming"); // unknown IDs are ignored
});

test("addPlayground places a finished playground, demolishBuilding removes it", () => {
  const { hooks, showBuilding } = setup();
  const coords = { q: 9, r: -9 };
  hooks.addPlayground(coords);
  expect(showBuilding).toHaveBeenCalledWith(coords, "Playground");
  expect(hooks.getBuildingType(coords)).toBe("Playground");
  expect(hooks.isUnderConstruction(coords)).toBe(false);
  hooks.demolishBuilding(coords);
  expect(showBuilding).toHaveBeenCalledWith(coords, "ClearedLand");
  expect(hooks.getBuildingType(coords)).toBe("ClearedLand");
});

test("demolishBuilding changes nothing where nothing can be demolished", () => {
  const { hooks, showBuilding } = setup();
  const coords = { q: 9, r: -8 };
  hooks.demolishBuilding(coords); // a forest tile
  hooks.demolishBuilding({ q: 0, r: 0 }); // the settlers' camp
  expect(showBuilding).not.toHaveBeenCalledWith(coords, "ClearedLand");
  expect(hooks.getBuildingType(coords)).toBe("Forest");
});

test("getLeisureAssignments lists the sites of the last tick", () => {
  const { hooks } = setup();
  expect(hooks.getLeisureAssignments()).toEqual([]);
});

test("getBikeResidents lists the residents with bike reach", () => {
  const { hooks } = setup();
  expect(hooks.getBikeResidents()).toEqual([]);
});

test("addSchool places a finished school and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addSchool({ q: 8, r: 8 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 8, r: 8 }, "School");
  expect(hooks.getBuildingType({ q: 8, r: 8 })).toBe("School");
  expect(hooks.isUnderConstruction({ q: 8, r: 8 })).toBe(false);
});

test("addLargeSchool places a finished large school and shows it", () => {
  const { hooks, showBuilding } = setup();
  const center = { q: -15, r: 10 };
  hooks.addLargeSchool(center);
  expect(showBuilding).toHaveBeenCalledWith(center, "LargeSchool");
  expect(hooks.getBuildingType(center)).toBe("LargeSchool");
  expect(hooks.isUnderConstruction(center)).toBe(false);
});

test("getStandState reports the stands of a forest tile only", () => {
  const { hooks } = setup();
  expect(hooks.getStandState({ q: 5, r: 5 })).toEqual({
    mature: 3,
    saplings: 0,
    timers: [],
  });
  hooks.addWoodcutter({ q: 6, r: 6 });
  expect(hooks.getStandState({ q: 6, r: 6 })).toBeUndefined();
});

test("cutStands cuts mature stands of a forest tile now", () => {
  const { hooks } = setup();
  expect(hooks.cutStands({ q: 5, r: 5 }, 2)).toBe(2);
  expect(hooks.getStandState({ q: 5, r: 5 })?.mature).toBe(1);
});

test("addWoodcutter places a finished woodcutter and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addWoodcutter({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "Woodcutter");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("Woodcutter");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addPylon places a finished pylon and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addPylon({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "Pylon");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("Pylon");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
  expect(hooks.getCableStats()).toEqual({
    cables: 2,
    groundCables: 0,
    meshes: 1,
  });
  expect(hooks.getNetworkTintStats()).toEqual({
    tiles: 3,
    colors: [0, 1],
    meshes: 1,
  });
  expect(hooks.getStationMarkStats()).toEqual({
    tiles: 2,
    colors: [0],
    meshes: 1,
  });
  expect(hooks.getStationReachStats()).toEqual({
    centers: [],
    tiles: 0,
    meshes: 0,
  });
  expect(hooks.getCablePreviewStats()).toEqual({
    cables: 1,
    groundCables: 0,
    meshes: 1,
  });
  expect(hooks.getPowerSignStats()).toEqual({
    centers: [],
    size: 1,
    meshes: 0,
  });
});

test("addOffshoreWindTurbine places a finished turbine at sea and shows it", () => {
  const { hooks, showBuilding } = setup();
  const tile = { q: 0, r: 41 };
  hooks.addOffshoreWindTurbine(tile);
  expect(showBuilding).toHaveBeenCalledWith(tile, "OffshoreWindTurbine");
  expect(hooks.getBuildingType(tile)).toBe("OffshoreWindTurbine");
  expect(hooks.isUnderConstruction(tile)).toBe(false);
  expect(hooks.getSeaCableStats()).toEqual({
    cables: 3,
    groundCables: 0,
    meshes: 1,
  });
  expect(hooks.getSeaCablePreviewStats()).toEqual({
    cables: 4,
    groundCables: 0,
    meshes: 1,
  });
});

test("addWell places a finished well and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addWell({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "Well");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("Well");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("neglectBuilding sets the arrears to yearly needs and ignores empty tiles", () => {
  const { hooks } = setup();
  hooks.addWell({ q: 6, r: 6 });
  hooks.neglectBuilding({ q: 6, r: 6 }, 3);
  expect(getArrears(getPlacedBuilding({ q: 6, r: 6 })!)).toBeCloseTo(
    3 * getYearlyNeed(getPlacedBuilding({ q: 6, r: 6 })!),
  );
  hooks.neglectBuilding({ q: 500, r: 500 }, 3);
  expect(getPlacedBuilding({ q: 500, r: 500 })).toBeUndefined();
});

test("addCareCenter places a finished care center and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addCareCenter({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "CareCenter");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("CareCenter");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addDaycare places a finished daycare and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addDaycare({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "Daycare");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("Daycare");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addBridge places a finished bridge on a river tile and shows it", () => {
  const { hooks, showBuilding } = setup();
  const tile = getRiverCourse(GRID_RADIUS).find(({ r }) => r === 0)!;
  hooks.addBridge(tile);
  expect(showBuilding).toHaveBeenCalledWith(tile, "Bridge");
  expect(hooks.getBuildingType(tile)).toBe("Bridge");
  expect(hooks.isUnderConstruction(tile)).toBe(false);
});

test("addTrack places a finished track, a rail bridge on a river tile, and shows its shape", () => {
  const { hooks, showBuilding } = setup();
  // a river tile that no other test builds on
  const river = getRiverCourse(GRID_RADIUS).find(({ r }) => r === 1)!;
  const bank = { q: river.q - 1, r: 1 };
  hooks.addTrack(bank);
  expect(showBuilding).toHaveBeenCalledWith(bank, "Track");
  expect(hooks.getTrackShape(bank)).toMatchObject({ mask: 0, bridge: false });
  hooks.addTrack(river);
  expect(showBuilding).toHaveBeenCalledWith(river, "RailBridge");
  expect(hooks.getTrackShape(river)).toMatchObject({ mask: 8, bridge: true });
  expect(hooks.getTrackShape(bank)).toMatchObject({ mask: 1 });
  expect(hooks.getTrackShape({ q: 0, r: -3 })).toBeUndefined();
  expect(hooks.getTrackStats().meshes).toBe(1);
  // the trains come from the renderer
  hooks.setTrainWagons("mixed");
  expect(hooks.getTrainStats().shown).toBe(1);
});

test("startExtension starts an extension on a finished farm only", () => {
  const { hooks, syncExtensions } = setup();
  hooks.unlockAll();
  expect(hooks.startExtension({ q: 6, r: 6 }, "FieldSolar")).toBe(false);
  build("Farm", { q: 6, r: 6 });
  hooks.finishConstruction();
  // the field efficiency of the farm at the tile is that of the city here
  expect(hooks.getFieldEfficiency({ q: 6, r: 6 })).toBe(
    hooks.getFieldEfficiency(),
  );
  expect(hooks.startExtension({ q: 6, r: 6 }, "FieldSolar")).toBe(true);
  expect(hooks.startExtension({ q: 6, r: 6 }, "FieldSolar")).toBe(false);
  // the blueprints follow the sites
  expect(syncExtensions).toHaveBeenCalledTimes(3);
  expect(hooks.getExtensionBlueprints({ q: 6, r: 6 })).toEqual([
    expect.objectContaining({ extension: "FieldSolar", tile: 2, fill: 0.25 }),
  ]);
  expect(hooks.getExtensionBlueprints({ q: 0, r: 0 })).toEqual([]);
});

test("getBarriers lists the barrier boards from the renderer", () => {
  const { hooks } = setup();
  expect(hooks.getBarriers()).toEqual([
    expect.objectContaining({ host: "2,2", extension: "Club", tile: 1 }),
  ]);
});

test("getFieldOrders lists the fields under construction", () => {
  const { hooks } = setup();
  hooks.unlockAll();
  const at = { q: -9, r: 6 };
  expect(hooks.getFieldOrders(at)).toEqual([]);
  build("Farm", at);
  hooks.finishConstruction();
  hooks.startExtension(at, "FieldSolar", 3);
  hooks.startExtension(at, "FieldSolar", 1);
  expect(hooks.getFieldOrders(at)).toEqual([3, 1]);
});

test("getFacilityOrders lists the facilities ordered for a house", () => {
  const { hooks } = setup();
  hooks.unlockAll();
  const at = { q: -9, r: 6 };
  build("HighRise", at);
  hooks.finishConstruction();
  expect(hooks.getFacilityOrders(at)).toEqual([]);
  hooks.startExtension(at, "Supermarket", 4);
  hooks.startExtension(at, "Club");
  expect(hooks.getFacilityOrders(at)).toEqual([
    { facility: "Supermarket", tile: 4 },
    { facility: "Club", tile: 0 },
  ]);
});

test("cancelExtension and removeExtension work on extensions of a farm", () => {
  const { hooks, syncExtensions } = setup();
  hooks.unlockAll();
  const at = { q: -4, r: -4 };
  expect(hooks.cancelExtension(at, "FieldSolar")).toBe(false);
  expect(syncExtensions).toHaveBeenCalledTimes(1);
  expect(hooks.removeExtension(at, "FieldSolar")).toBe(false);
  build("Farm", at);
  hooks.finishConstruction();
  expect(hooks.startExtension(at, "FieldSolar")).toBe(true);
  expect(hooks.cancelExtension({ q: 7, r: 7 }, "FieldSolar")).toBe(false);
  expect(hooks.cancelExtension(at, "FieldSolar")).toBe(true);
  expect(hooks.startExtension(at, "FieldSolar")).toBe(true);
  hooks.finishConstruction();
  expect(hooks.removeExtension(at, "FieldSolar")).toBe(true);
  expect(hooks.removeExtension(at, "FieldSolar")).toBe(false);
});

test("addConcretePlant places a finished concrete plant and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addConcretePlant({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "ConcretePlant");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("ConcretePlant");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addQuarry places a finished quarry and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addQuarry({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "Quarry");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("Quarry");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addRecyclingYard places a finished recycling yard and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addRecyclingYard({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "RecyclingYard");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("RecyclingYard");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addBikeWorkshop places a finished bike workshop and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addBikeWorkshop({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "BikeWorkshop");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("BikeWorkshop");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addCargoBikeDepot places a finished depot and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addCargoBikeDepot({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "CargoBikeDepot");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("CargoBikeDepot");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addSupermarket places a finished supermarket and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addSupermarket({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "Supermarket");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("Supermarket");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addMine places a finished mine and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addMine({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "Mine");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("Mine");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addWaterworks places a finished waterworks and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addWaterworks({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "Waterworks");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("Waterworks");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addHydrogenPowerPlant places a finished plant and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addHydrogenPowerPlant({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith(
    { q: 6, r: 6 },
    "HydrogenPowerPlant",
  );
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("HydrogenPowerPlant");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addHydrogenStorage places a finished hydrogen storage and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addHydrogenStorage({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "HydrogenStorage");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("HydrogenStorage");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addElectrolyzer places a finished electrolyzer and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addElectrolyzer({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "Electrolyzer");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("Electrolyzer");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addSteelworks places a finished steelworks and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addSteelworks({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "Steelworks");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("Steelworks");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("addBatteryStorage places a finished battery storage and shows it", () => {
  const { hooks, showBuilding } = setup();
  hooks.addBatteryStorage({ q: 6, r: 6 });
  expect(showBuilding).toHaveBeenCalledWith({ q: 6, r: 6 }, "BatteryStorage");
  expect(hooks.getBuildingType({ q: 6, r: 6 })).toBe("BatteryStorage");
  expect(hooks.isUnderConstruction({ q: 6, r: 6 })).toBe(false);
});

test("getResources returns the current stock", () => {
  const { hooks } = setup();
  expect(hooks.getResources()).toEqual(getState().resources);
});

test("getFoodProducers returns the food producers of the state", () => {
  const { hooks } = setup();
  expect(hooks.getFoodProducers()).toEqual(getState().foodProducers);
});

test("getSatisfaction returns the city satisfaction", () => {
  const { hooks } = setup();
  expect(hooks.getSatisfaction()).toBe(getState().satisfaction);
});

test("getResidentIds returns the IDs of the roster", () => {
  const { hooks } = setup();
  expect(hooks.getResidentIds()).toEqual(getResidents().map(({ id }) => id));
});

test("getHudState returns the values the top HUD shows", () => {
  const { hooks } = setup();
  const state = getState();
  expect(hooks.getHudState()).toEqual({
    week: state.week,
    foodBalance: state.foodBalance,
    energyProduced: state.energyProduced,
    energyUsed: state.energyUsed,
    previousWeek: state.previousWeek,
  });
});

test("getWeather returns the weather of the current week", () => {
  const { hooks } = setup();
  const weather = hooks.getWeather();
  expect(weather).toEqual(getState().weather);
  expect(weather.type).toBeTypeOf("string");
});

test("tileToScreen scales projected positions to the canvas size", () => {
  const { hooks, toGlobal } = setup();
  project.mockReturnValue({ x: 100, y: 50, z: 0.5 });
  expect(hooks.tileToScreen({ q: 0, r: 0 })).toEqual({ x: 50, y: 25 });
  expect(project).toHaveBeenCalledWith(
    expect.objectContaining({ y: 0.1 }),
    {},
    "matrix",
    "viewport",
  );
  expect(toGlobal).toHaveBeenCalledWith(200, 100);
});

test("settlerToScreen projects the head or the body and the marker is reported", () => {
  const { hooks } = setup();
  project.mockReturnValue({ x: 100, y: 50, z: 0.5 });
  expect(hooks.settlerToScreen(2, "head")).toEqual({ x: 50, y: 25 });
  expect(project).toHaveBeenLastCalledWith(
    // the figure of a child is smaller
    expect.objectContaining({ x: 1, y: 0.1 + 0.24 * 0.5, z: 1 }),
    {},
    "matrix",
    "viewport",
  );
  hooks.settlerToScreen(1, "body");
  expect(project).toHaveBeenLastCalledWith(
    expect.objectContaining({ x: 0, y: 0.1 + 0.1, z: 0 }),
    {},
    "matrix",
    "viewport",
  );
  expect(hooks.getSettlerMarker()).toEqual({ id: 2, visible: true });
  expect(hooks.getSettlerActivity(2)).toBe("Idle");
  expect(hooks.getSettlerOccupation(2)).toBe("No current job");
});

test("heightToScreen projects a point above the tile center", () => {
  const { hooks } = setup();
  project.mockReturnValue({ x: 100, y: 50, z: 0.5 });
  expect(hooks.heightToScreen({ q: 0, r: 0 }, 14)).toEqual({ x: 50, y: 25 });
  expect(project).toHaveBeenCalledWith(
    expect.objectContaining({ y: 14.1 }),
    {},
    "matrix",
    "viewport",
  );
});

test("tileToScreen returns null for tiles outside the view", () => {
  const { hooks } = setup();
  for (const point of [
    { x: 1, y: 1, z: -1 },
    { x: 1, y: 1, z: 2 },
    { x: -1, y: 1, z: 0.5 },
    { x: 201, y: 1, z: 0.5 },
    { x: 1, y: -1, z: 0.5 },
    { x: 1, y: 101, z: 0.5 },
  ]) {
    project.mockReturnValue(point);
    expect(hooks.tileToScreen({ q: 0, r: 0 })).toBeNull();
  }
});

test("the hooks expose ring, models, trees, material and buildings", () => {
  const { hooks } = setup();
  expect(hooks.getRingTile()).toEqual({ q: 1, r: 1 });
  const tiles = hooks.getRingTiles();
  expect(tiles).toEqual([{ q: 1, r: 1 }]);
  expect(tiles).not.toBe(hooks.getRingTiles());
  expect(hooks.isRingBlocked()).toBe(true);
  expect(hooks.getRingOrientation()).toBeNull();
  const before = BuildingDefinition.WoodenHouse.size;
  hooks.setBuildingSize("WoodenHouse", 3);
  expect(BuildingDefinition.WoodenHouse.size).toBe(3);
  hooks.setBuildingSize("WoodenHouse", before);
  expect(hooks.getTileMaterial({ q: 0, r: 0 })).toBe("meadow");
  expect(hooks.expandBoard().qMax).toBe(35);
  expect(hooks.getBoardBounds()).toEqual({
    qMin: -30,
    qMax: 30,
    sMin: -30,
    sMax: 30,
  });
  expect(hooks.getTileInstanceStats()).toEqual({
    instances: 7,
    finiteMatrices: 7,
  });
  expect(hooks.getMountainStats().triangles).toBe(5);
  expect(hooks.getModelCount({ q: 0, r: 0 })).toBe(1);
  expect(hooks.getModelCount({ q: 1, r: 0 })).toBe(0);
  expect(hooks.getModelTriangleCount({ q: 0, r: 0 })).toBe(42);
  expect(hooks.getModelTriangleCount({ q: 1, r: 0 })).toBe(0);
  expect(hooks.getModelSkin({ q: 0, r: 0 })).toBe("stage");
  expect(hooks.getModelSkin({ q: 1, r: 0 })).toBeUndefined();
  expect(hooks.getModelLod({ q: 0, r: 0 })).toBe("far");
  expect(hooks.getModelLod({ q: 1, r: 0 })).toBeUndefined();
  expect(hooks.getModelExtended({ q: 0, r: 0 })).toBe(true);
  expect(hooks.getModelExtended({ q: 1, r: 0 })).toBeUndefined();
  expect(hooks.getModelScaffold({ q: 0, r: 0 })).toBe(false);
  expect(hooks.getModelScaffold({ q: 1, r: 0 })).toBeUndefined();
  expect(hooks.getModelFacility({ q: 0, r: 0 })).toBe("Club");
  expect(hooks.getModelFacility({ q: 1, r: 0 })).toBeUndefined();
  expect(hooks.getModelFronts({ q: 0, r: 0 })).toEqual([
    { facility: "Club", tile: 1 },
  ]);
  expect(hooks.getModelFronts({ q: 1, r: 0 })).toBeUndefined();
  expect(hooks.getModelFields({ q: 0, r: 0 })).toEqual([2, 4]);
  expect(hooks.getModelFields({ q: 1, r: 0 })).toBeUndefined();
  expect(hooks.getSiteFill({ q: 1, r: 0 })).toBe(0.5);
  expect(hooks.getSiteFill({ q: 0, r: 0 })).toBeUndefined();
  expect(hooks.getTreeCount({ q: 0, r: 0 })).toBe(3);
  expect(hooks.getSaplingCount({ q: 0, r: 0 })).toBe(1);
  expect(hooks.getForestSeason({ q: 0, r: 0 })).toEqual({
    group: 2,
    month: 0,
    deciduousVisible: false,
    snow: true,
  });
  expect(hooks.getForestSectors()).toEqual([
    { key: "0_0", distance: 12, trees: true, canopies: false },
  ]);
  expect(hooks.getCornerMaterial({ q: 0, r: 0 }, 2)).toBe("meadow");
  expect(hooks.getCornerMaterial({ q: 0, r: 0 }, 0)).toBeUndefined();
  expect(hooks.getBuildingType({ q: 5, r: 5 })).toBe("Forest");
  expect(hooks.isUnderConstruction({ q: 5, r: 5 })).toBe(false);
  expect(typeof hooks.addResources).toBe("function");
  expect(build).toBeDefined();
});
