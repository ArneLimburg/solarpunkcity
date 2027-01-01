import { useRef, useEffect, forwardRef, useImperativeHandle } from "react";
import {
  Color3,
  DynamicTexture,
  Mesh,
  Matrix,
  MeshBuilder,
  StandardMaterial,
  Vector3,
  type Observer,
  type PointerInfo,
  type Scene,
} from "@babylonjs/core";
import {
  EXPANSION_STEP,
  expandBoard,
  getBoardBounds,
  getBoardVersion,
  getConstructionSites,
  getExpansions,
  getExtensionSites,
  getPlacedBuilding,
  getPlacedBuildings,
  type HexCoordinates,
  type Orientation,
} from "../../engine/board";
import { getStandState } from "../../engine/forestStands";
import { getCarrierTrips } from "../../engine/orders";
import type { BuildingType } from "../../engine/gameDefinitions";
import {
  createCornerRenderer,
  type CornerRenderer,
} from "../3d/CornerRenderer";
import { createFarmRenderer, type FarmRenderer } from "../3d/FarmRenderer";
import { guardStep } from "../errorGuard";
import {
  createWoodStorageRenderer,
  type WoodStorageRenderer,
} from "../3d/WoodStorageRenderer";
import {
  createWindTurbineRenderer,
  type WindTurbineRenderer,
} from "../3d/WindTurbineRenderer";
import {
  APARTMENT_ROTOR_RPM,
  getApartmentHubPosition,
  type ApartmentFacility,
} from "../3d/apartment";
import type { HighRiseFacility } from "../3d/highRise";
import {
  WOODEN_HOUSE_ROTOR_RPM,
  getWoodenHouseHubPosition,
} from "../3d/woodenHouse";
import { ROTOR_RPM, getHubPosition } from "../3d/windTurbine";
import { LARGE_ROTOR_RPM, getLargeHubPosition } from "../3d/largeWindTurbine";
import {
  OFFSHORE_ROTOR_RPM,
  getOffshoreHubPosition,
} from "../3d/offshoreWindTurbine";
import { createMountainRenderer } from "../3d/MountainRenderer";
import {
  createBoulderRenderer,
  type BoulderRenderer,
} from "../3d/BoulderRenderer";
import { createForest, type ForestRenderer } from "../3d/ForestRenderer";
import {
  createConstructionRenderer,
  type ConstructionRenderer,
  type ConstructionSite,
} from "../3d/ConstructionRenderer";
import {
  createExtensionSiteRenderer,
  type ExtensionSiteRenderer,
} from "../3d/ExtensionSiteRenderer";
import { getExtensionBlueprints } from "../3d/extensionBlueprints";
import {
  createBarrierRenderer,
  type BarrierRenderer,
} from "../3d/BarrierRenderer";
import type { ProgressLabel } from "../3d/progressLabels";
import { getBarrierPlacements } from "../3d/barriers";
import {
  HEX_SIZE,
  TILE_TOP,
  hexToPixel,
  tileKey,
} from "../../engine/hexGeometry";
import { pickTower } from "../3d/towerPick";
import {
  createGroundMaterials,
  createTileRenderer,
  getForestTiles,
  getRiverTiles,
  toPlainFloor,
  type GroundMaterials,
  type TileRenderer,
} from "../3d/TileRenderer";
import {
  createLeaveHandler,
  createPointerHandler,
  createPreview,
  createRing,
  isPrimaryTap,
} from "../3d/SelectionRing";
import { createHologram } from "../3d/Hologram";
import { createSeaRenderer } from "../3d/SeaRenderer";
import {
  createSettlerRenderer,
  type FigureSource,
  type SettlerRenderer,
} from "../3d/SettlerRenderer";
import { createTrailRenderer } from "../3d/TrailRenderer";
import { createCableRenderer, type CableRenderer } from "../3d/CableRenderer";
import { createTrackRenderer, type TrackRenderer } from "../3d/TrackRenderer";
import { getTrackShapes } from "../3d/track";
import { createTrainRenderer, type TrainRenderer } from "../3d/TrainRenderer";
import { getGoodsStations } from "../3d/trainRun";
import { getGroundCables, getPreviewCables } from "../3d/cables";
import {
  getPreviewSeaCables,
  getSeaCablePoints,
  getSeaCables,
} from "../3d/seaCables";
import { getNetworkTints } from "../3d/networkTint";
import {
  getNetworkWithTile,
  type NetworkSummary,
} from "../../engine/railNetwork";
import { createNetworkTintRenderer } from "../3d/NetworkTintRenderer";
import { getPreviewNetworks } from "../../engine/powerNetwork";
import {
  createPowerSignRenderer,
  type PowerSignRenderer,
} from "../3d/PowerSignRenderer";
import {
  createHighlightRenderer,
  type HighlightRenderer,
} from "../3d/HighlightRenderer";
import { attachSettlerPreview } from "../3d/SettlerPreviewRenderer";
import { createRoster, syncRoster } from "../../population/residents";
import { chooseFigures } from "../../population/figureChoice";
import {
  chooseFigureResidents,
  getConstructionReport,
  getDepotSourceCenters,
  getStationReachCenters,
  getFigureLists,
  getHomeTiles,
  getPopulation,
  getSiteReport,
} from "../../game/game";
import type { Activity } from "../walking/walkers";
import type { WorkSlot } from "../../engine/tasks";
import { setupScene } from "../3d/sceneSetup";
import { createDevHooks } from "../devHooks";
import { placeBuilding, type PlacedModel } from "../3d/placeBuilding";
import { getStadiumSkin } from "../3d/stadiumModel";
import {
  SLICE_MS,
  getLoadingPercent,
  runInSlices,
  type LoadingStep,
} from "../loading";

const ignore = () => {};

// lets the browser paint between two slices of loading; a message comes at
// once and, unlike a timer or a frame, also in a tab in the background (its
// text lets the e2e tests hold the loading back)
const PAUSE_MESSAGE = "loading-pause";
const pause = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(PAUSE_MESSAGE);
  });

// with reduced motion the red marks do not pulse (live: read at every frame)
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// the trail instances are rebuilt at most this often
const TRAIL_UPDATE_MS = 1000;

type Progress = ProgressLabel[];

export const Map = forwardRef<
  {
    addBuilding: (
      coords: HexCoordinates,
      type: BuildingType,
      underConstruction?: boolean,
      orientation?: Orientation,
    ) => void;
    // fills the blueprint of the construction site at the center
    setProgress: (center: HexCoordinates, percent: number) => void;
    // shows the blueprints of the extensions under construction as they are now
    syncExtensions: () => void;
    // moves the camera to the tile if it is out of view
    focusTile: (center: HexCoordinates) => void;
    getSettlerActivity: (id: number) => Activity | undefined;
    getSettlerOccupation: (id: number) => string | undefined;
    // the settlers walk to the places that the week staffed; the lists of the
    // week (work, school, leisure, bikes) are made for the residents who have
    // a figure only
    assignWeek: (slots: WorkSlot[]) => void;
    // the settlers learn the homes of the residents who have a figure
    refreshHomes: () => void;
    isSettlerHomeUnreachable: (id: number) => boolean | undefined;
    // shows a live view of the settler in the canvas; returns the function that
    // removes it again (throws if the preview cannot be set up)
    attachSettlerPreview: (canvas: HTMLCanvasElement, id: number) => () => void;
  },
  {
    onSelected: (
      coordinates: HexCoordinates,
      orientation?: Orientation,
    ) => void;
    // a click or tap on a place where the selected building must not stand
    onBlocked: (coordinates: HexCoordinates, orientation?: Orientation) => void;
    previewType?: BuildingType;
    // rises when the residents or their homes change: the figures are chosen
    // again (see `getPopulationVersion`)
    populationVersion: number;
    // the current week: the age of the residents gives their appearance
    week: number;
    // a tap on a settler outside the build mode
    onSettlerSelected: (id: number) => void;
    selectedSettler?: number;
    // the selected construction site and how far it is
    progress?: Progress;
    // the centers of the buildings whose footprint is marked red
    highlighted?: HexCoordinates[];
    // the centers of the buildings that get a "no power connection" sign
    powerSigns?: HexCoordinates[];
    // the rail network with the tile under the ring while "Track" is selected
    onTrackPreview?: (network: NetworkSummary | undefined) => void;
    // how far the loading of the city is (0 to 100), never falling
    onLoadProgress: (percent: number) => void;
    // the first picture of the complete city has been drawn
    onLoaded: () => void;
  }
>(
  (
    {
      onLoadProgress,
      onLoaded,
      onSelected,
      onBlocked,
      previewType,
      populationVersion,
      week,
      onSettlerSelected,
      selectedSettler,
      progress,
      highlighted,
      powerSigns,
      onTrackPreview,
    },
    ref,
  ) => {
    const onLoadProgressRef = useRef(onLoadProgress);
    onLoadProgressRef.current = onLoadProgress;
    const onLoadedRef = useRef(onLoaded);
    onLoadedRef.current = onLoaded;
    const onTrackPreviewRef = useRef(onTrackPreview);
    onTrackPreviewRef.current = onTrackPreview;
    const onSettlerSelectedRef = useRef(onSettlerSelected);
    onSettlerSelectedRef.current = onSettlerSelected;
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    // the model currently shown on a tile ("q,r")
    const modelsRef = useRef<Record<string, PlacedModel>>({});
    // the blueprint of each construction site by center tile ("q,r")
    const sitesRef = useRef<Record<string, ConstructionSite>>({});
    const constructionRef = useRef<ConstructionRenderer | null>(null);
    // the blueprints of the extensions under construction
    const extensionSitesRef = useRef<ExtensionSiteRenderer | null>(null);
    // the barrier boards in front of the facilities under construction
    const barriersRef = useRef<BarrierRenderer | null>(null);
    const forestRef = useRef<ForestRenderer | null>(null);
    const farmsRef = useRef<FarmRenderer | null>(null);
    const woodStorageRef = useRef<WoodStorageRenderer | null>(null);
    const windTurbinesRef = useRef<WindTurbineRenderer | null>(null);
    const largeWindTurbinesRef = useRef<WindTurbineRenderer | null>(null);
    const offshoreWindTurbinesRef = useRef<WindTurbineRenderer | null>(null);
    const apartmentRotorsRef = useRef<WindTurbineRenderer | null>(null);
    const woodenHouseRotorsRef = useRef<WindTurbineRenderer | null>(null);
    const cornersRef = useRef<CornerRenderer | null>(null);
    const bouldersRef = useRef<BoulderRenderer | null>(null);
    const settlersRef = useRef<SettlerRenderer | null>(null);
    const highlightRef = useRef<HighlightRenderer | null>(null);
    const powerSignsRef = useRef<PowerSignRenderer | null>(null);
    const cableRendererRef = useRef<CableRenderer | null>(null);
    const trackRendererRef = useRef<TrackRenderer | null>(null);
    const trainRendererRef = useRef<TrainRenderer | null>(null);
    const seaCableRendererRef = useRef<CableRenderer | null>(null);
    const sceneRef = useRef<Scene | null>(null);
    const weekRef = useRef(week);
    weekRef.current = week;
    // what a change of the residents does: nothing before the scene exists and
    // while generated settlers are shown (DEV benchmarks), otherwise it shows
    // the figures the game chooses
    const applyResidentsRef = useRef<(week: number) => void>(ignore);
    // the progress label above a construction site
    const showProgressRef =
      useRef<(progress: Progress | undefined) => void>(ignore);
    const progressRef = useRef(progress);
    progressRef.current = progress;
    const focusRef = useRef<(center: HexCoordinates) => void>(ignore);
    // the forest, the tiles and the models follow the week (used by loading)
    const showWeekRef = useRef<(week: number) => void>(ignore);
    // draws the tiles the board has gained (ground, corners, forest)
    const syncBoardRef = useRef<() => void>(ignore);

    // the tile renderer and the ground materials
    const tilesRef = useRef<TileRenderer | null>(null);
    const materialsRef = useRef<GroundMaterials | null>(null);
    // mirrors the prop so that the stable pointer handler can read it
    const previewTypeRef = useRef(previewType);
    previewTypeRef.current = previewType;

    // the field of every stadium shows the event of the week, a farm shows
    // the panels over its fields with a finished extension, an apartment
    // building the front of its finished ground-floor facility
    // the blueprints of the panels over a field and of the large basin follow
    // the extension sites and their progress
    const syncExtensions = () => {
      extensionSitesRef.current!.sync(
        getExtensionBlueprints(
          getExtensionSites(),
          (site) => getSiteReport(site).percent,
          HEX_SIZE,
        ),
      );
      barriersRef.current!.sync(getBarrierPlacements(getExtensionSites()));
    };

    const showSkins = (current: number) => {
      for (const [key, model] of Object.entries(modelsRef.current)) {
        model.setSkin?.(getStadiumSkin(current));
        const [q, r] = key.split(",").map(Number);
        if (model.setFields) {
          // the panels over every field with a finished solar extension
          model.setFields(getPlacedBuilding({ q, r })?.fields ?? []);
        }
        if (model.setExtended) {
          const host = getPlacedBuilding({ q, r });
          // the large basin of the pumped storage, the 20 floors of a
          // vertical farm
          const extension =
            host?.building.type === "PumpedStorage"
              ? "LargeBasin"
              : "ExtraFloors";
          model.setExtended(host?.extensions?.includes(extension) ?? false);
          model.setScaffold?.(
            getExtensionSites().some(
              (site) => site.host === host && site.extension === "ExtraFloors",
            ),
          );
        }
        const placed =
          (model.setFacility || model.setFronts) && getPlacedBuilding({ q, r });
        if (placed?.building.type === "AppartmentBuilding") {
          model.setFacility!(
            placed.facilities?.[0]?.building.type as
              | ApartmentFacility
              | undefined,
          );
        }
        if (
          placed?.building.type === "HighRise" ||
          placed?.building.type === "Skyscraper" ||
          placed?.building.type === "ResidentialTower"
        ) {
          model.setFronts!(
            (placed.facilities ?? []).map((facility) => ({
              facility: facility.building.type as HighRiseFacility,
              tile: facility.tile!,
            })),
          );
        }
      }
      syncExtensions();
    };

    const place = (
      coords: HexCoordinates,
      type: BuildingType,
      underConstruction?: boolean,
      orientation?: Orientation,
    ) => {
      placeBuilding(
        coords,
        type,
        {
          forest: forestRef.current!,
          farms: farmsRef.current!,
          woodStorage: woodStorageRef.current!,
          windTurbines: windTurbinesRef.current!,
          largeWindTurbines: largeWindTurbinesRef.current!,
          offshoreWindTurbines: offshoreWindTurbinesRef.current!,
          apartmentRotors: apartmentRotorsRef.current!,
          woodenHouseRotors: woodenHouseRotorsRef.current!,
          tiles: tilesRef.current!,
          materials: materialsRef.current!,
          boulders: bouldersRef.current!,
          corners: cornersRef.current!,
          models: modelsRef.current,
          construction: constructionRef.current!,
          sites: sitesRef.current,
        },
        underConstruction,
        orientation,
      );
      showSkins(weekRef.current);
      // the tracks follow the finished track tiles: a new or removed tile
      // changes the shape of its neighbors at once
      trackRendererRef.current!.setTracks(getTrackShapes());
      trainRendererRef.current!.sync(getGoodsStations());
      // the cables follow the finished pylons (rebuilt only when they change)
      cableRendererRef.current!.setPylons(
        getPlacedBuildings()
          .filter(({ building }) => building.type === "Pylon")
          .map(({ center }) => center),
      );
      seaCableRendererRef.current!.setCables(
        getSeaCables(
          getPlacedBuildings()
            .filter(({ building }) => building.type === "OffshoreWindTurbine")
            .map(({ center }) => center),
          getPlacedBuildings()
            .filter(({ building }) => building.type === "Pylon")
            .map(({ center }) => center),
        ),
      );
      // settlers whose way is blocked now pick another one
      settlersRef.current!.boardChanged();
    };

    useEffect(() => {
      applyResidentsRef.current(week);
    }, [populationVersion, week]);

    useImperativeHandle(ref, () => ({
      addBuilding: place,
      setProgress: (center, percent) =>
        sitesRef.current[tileKey(center)]?.setProgress(percent),
      syncExtensions,
      focusTile: (center) => focusRef.current(center),
      getSettlerActivity: (id) => settlersRef.current!.getActivity(id),
      getSettlerOccupation: (id) => settlersRef.current!.getOccupation(id),
      assignWeek: (slots) => {
        // the deliveries by train of the new week
        trainRendererRef.current!.sync(getGoodsStations());
        const settlers = settlersRef.current!;
        const lists = getFigureLists(settlers.getFigureIds());
        // the residents with bike reach cycle, the others walk
        settlers.assignBikes(lists.bikes);
        // the residents with a seat in a train take it to their destination
        settlers.assignRiders(lists.riders);
        settlers.assignWork(
          slots,
          lists.workerIds,
          lists.assignments,
          lists.places,
          lists.workplaces,
          getCarrierTrips(),
        );
      },
      refreshHomes: () => {
        // the scene does not exist if the browser has no WebGL
        const settlers = settlersRef.current;
        settlers?.assignHomes(getHomeTiles(settlers.getFigureIds()));
      },
      isSettlerHomeUnreachable: (id) =>
        settlersRef.current!.isHomeUnreachable(id),
      attachSettlerPreview: (previewCanvas, id) =>
        attachSettlerPreview(
          sceneRef.current!,
          settlersRef.current!,
          previewCanvas,
          id,
        ),
    }));

    useEffect(() => {
      const canvas = canvasRef.current!;
      const { engine, scene, camera, dispose, startRendering } =
        setupScene(canvas);
      sceneRef.current = scene;
      // the cleanup cancels a running load (StrictMode mounts twice)
      let cancelled = false;
      // moves the camera to the tile unless the tile is in view
      const isInView = (x: number, z: number) => {
        const width = engine.getRenderWidth();
        const height = engine.getRenderHeight();
        const projected = Vector3.Project(
          new Vector3(x, 0, z),
          Matrix.IdentityReadOnly,
          scene.getTransformMatrix(),
          camera.viewport.toGlobal(width, height),
        );
        return (
          projected.z >= 0 &&
          projected.z <= 1 &&
          projected.x >= 0 &&
          projected.x <= width &&
          projected.y >= 0 &&
          projected.y <= height
        );
      };
      focusRef.current = (center) => {
        const { x, z } = hexToPixel(center.q, center.r);
        if (!isInView(x, z)) {
          camera.setTarget(new Vector3(x, 0, z));
        }
      };

      const materials = createGroundMaterials(scene);
      materialsRef.current = materials;
      const backdrop = createSeaRenderer(scene, 0);
      const tiles = createTileRenderer(scene, materials);
      tilesRef.current = tiles;
      tiles.setGrounds(getRiverTiles(tiles.tiles), materials.water);
      const mountains = createMountainRenderer(scene, 0);
      const boulders = createBoulderRenderer(scene);
      bouldersRef.current = boulders;
      const corners = createCornerRenderer(
        scene,
        materials,
        tiles.tiles,
        // snow tiles keep their own ground, so the corners between them turn white too
        // (plain floor corners keep the base green instead of the monthly floor tint)
        (coords) => tiles.getGround(coords)!,
      );
      cornersRef.current = corners;
      forestRef.current = createForest(
        scene,
        getForestTiles(tiles.tiles),
        HEX_SIZE,
        (tile) => hexToPixel(tile.q, tile.r),
        (looks) => {
          tiles.setFloorLooks(looks);
          // tiles may have moved between the plain and the snow floor
          corners.update(looks.map((look) => look.coords));
        },
      );
      let edgeExtension = 0;
      syncBoardRef.current = () => {
        const added = tiles.addNewTiles();
        if (added.length > 0) {
          cornersRef.current!.addTiles(added);
          forestRef.current!.addTiles(added);
        }
        // mountains and sea follow the longer edges
        if (getExpansions() !== edgeExtension / EXPANSION_STEP) {
          edgeExtension = getExpansions() * EXPANSION_STEP;
          mountains.setEdgeExtension(edgeExtension);
          backdrop.setEdgeExtension(edgeExtension);
          // the sea cables follow the new shoreline
          seaCableRendererRef.current?.refresh();
          // the new mountain tiles get boulders
          boulders.addTiles();
        }
      };
      farmsRef.current = createFarmRenderer(scene, HEX_SIZE);
      woodStorageRef.current = createWoodStorageRenderer(scene, HEX_SIZE);
      windTurbinesRef.current = createWindTurbineRenderer(
        scene,
        farmsRef.current,
        HEX_SIZE,
        () => performance.now() / 1000,
        {
          type: "WindTurbine",
          rpm: ROTOR_RPM,
          hub: getHubPosition(HEX_SIZE),
        },
      );
      largeWindTurbinesRef.current = createWindTurbineRenderer(
        scene,
        farmsRef.current,
        HEX_SIZE,
        () => performance.now() / 1000,
        {
          type: "LargeWindTurbine",
          rpm: LARGE_ROTOR_RPM,
          hub: getLargeHubPosition(HEX_SIZE),
        },
      );
      offshoreWindTurbinesRef.current = createWindTurbineRenderer(
        scene,
        farmsRef.current,
        HEX_SIZE,
        () => performance.now() / 1000,
        {
          type: "OffshoreWindTurbine",
          rpm: OFFSHORE_ROTOR_RPM,
          hub: getOffshoreHubPosition(HEX_SIZE),
        },
      );
      apartmentRotorsRef.current = createWindTurbineRenderer(
        scene,
        farmsRef.current,
        HEX_SIZE,
        () => performance.now() / 1000,
        {
          type: "AppartmentBuilding",
          rpm: APARTMENT_ROTOR_RPM,
          hub: getApartmentHubPosition(HEX_SIZE),
        },
      );
      woodenHouseRotorsRef.current = createWindTurbineRenderer(
        scene,
        farmsRef.current,
        HEX_SIZE,
        () => performance.now() / 1000,
        {
          type: "WoodenHouse",
          rpm: WOODEN_HOUSE_ROTOR_RPM,
          hub: getWoodenHouseHubPosition(HEX_SIZE),
        },
      );
      constructionRef.current = createConstructionRenderer(
        scene,
        farmsRef.current,
        woodStorageRef.current,
      );
      // hidden while the host is shown with its far model
      extensionSitesRef.current = createExtensionSiteRenderer(
        scene,
        constructionRef.current,
        (host) => modelsRef.current[host]?.lod,
      );
      barriersRef.current = createBarrierRenderer(
        scene,
        (host) => modelsRef.current[host]?.lod,
      );
      const settlers = createSettlerRenderer(
        scene,
        Math.floor(Math.random() * 2 ** 32),
      );
      settlersRef.current = settlers;
      settlers.setView({
        getTarget: () => ({ x: camera.target.x, z: camera.target.z }),
        isInView,
      });
      // the worn trails: rebuilt when their version changes, at most once a second
      const cableRenderer = createCableRenderer(scene);
      const trailRenderer = createTrailRenderer(scene);
      let shownTrails = -1;
      let trailsShownAt = -Infinity;
      const trailObserver = scene.onBeforeRenderObservable.add(() =>
        guardStep("trails", () => {
          const now = performance.now();
          if (
            now - trailsShownAt >= TRAIL_UPDATE_MS &&
            settlers.getTrailVersion() !== shownTrails
          ) {
            shownTrails = settlers.getTrailVersion();
            trailsShownAt = now;
            trailRenderer.setTrails(settlers.getTrails());
          }
        }),
      );
      cableRendererRef.current = cableRenderer;
      const trackRenderer = createTrackRenderer(scene, HEX_SIZE);
      trackRendererRef.current = trackRenderer;
      // the trains run on the tracks, the nearest ones to the camera are shown
      const trainRenderer = createTrainRenderer(scene);
      trainRendererRef.current = trainRenderer;
      scene.onBeforeRenderObservable.add(() =>
        guardStep("trains", () => {
          // the figures that wait for a train or ride in one get trains
          trainRenderer.setPassengers(
            settlersRef.current!.getRides().map(({ from }) => from),
          );
          trainRenderer.update(scene.getEngine().getDeltaTime() / 1000, {
            x: camera.target.x,
            z: camera.target.z,
          });
        }),
      );
      const seaCableRenderer = createCableRenderer(scene, false, (cable) =>
        getSeaCablePoints(cable, edgeExtension),
      );
      seaCableRendererRef.current = seaCableRenderer;
      // the red marks of the highlighted buildings
      const highlight = createHighlightRenderer(
        scene,
        () => reducedMotion.matches,
        () => performance.now(),
      );
      highlightRef.current = highlight;
      // the marks of the buildings that a cargo bike depot under the ring
      // would reach, redone when the board, the selection or the tile changes
      const depotReach = createHighlightRenderer(
        scene,
        () => reducedMotion.matches,
        () => performance.now(),
      );
      let reachKey = "";
      // the signs above areas without a power connection
      const powerSigns = createPowerSignRenderer(scene, () => camera.radius);
      powerSignsRef.current = powerSigns;
      const selectSettler = (id: number | undefined) => {
        if (id !== undefined) {
          onSettlerSelectedRef.current(id);
        }
        return id !== undefined;
      };
      // the figures come from the game: it chooses them from the homes
      const gameFigures: FigureSource = {
        count: getPopulation,
        choose: chooseFigureResidents,
        lists: getFigureLists,
      };
      settlers.setFigureSource(gameFigures);
      const follow = (currentWeek: number) => settlers.resync(currentWeek);

      // the percentage above the selected construction site
      // one plane with its own texture per label, created when needed
      const labelPlanes: {
        mesh: Mesh;
        texture: DynamicTexture;
        text?: string;
      }[] = [];
      const createLabelPlane = () => {
        const texture = new DynamicTexture(
          "progress-label",
          { width: 256, height: 128 },
          scene,
          false,
        );
        texture.hasAlpha = true;
        const material = new StandardMaterial("progress-label", scene);
        material.diffuseTexture = texture;
        material.emissiveColor = Color3.White();
        material.disableLighting = true;
        const mesh = MeshBuilder.CreatePlane(
          "progress-label",
          { width: 1.2, height: 0.6 },
          scene,
        );
        mesh.material = material;
        mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
        mesh.isPickable = false;
        mesh.setEnabled(false);
        return { mesh, texture, text: undefined };
      };
      let labelShown: { text: string; x: number; z: number }[] = [];
      showProgressRef.current = (progress) => {
        const labels = progress ?? [];
        labelShown = labels.map(({ percent, x, z }) => ({
          text: `${percent}%`,
          x,
          z,
        }));
        while (labelPlanes.length < labels.length) {
          labelPlanes.push(createLabelPlane());
        }
        labelPlanes.forEach((plane, index) => {
          const label = labels[index];
          plane.mesh.setEnabled(label !== undefined);
          if (!label) {
            return;
          }
          plane.mesh.position.set(label.x, label.y, label.z);
          const text = `${label.percent}%`;
          if (plane.text === text) {
            return;
          }
          plane.text = text;
          // rounded rectangle on a transparent texture, text with a shadow
          const context =
            plane.texture.getContext() as CanvasRenderingContext2D;
          context.clearRect(0, 0, 256, 128);
          context.fillStyle = "rgba(46, 125, 50, 0.55)";
          context.beginPath();
          context.roundRect(8, 24, 240, 80, 24);
          context.fill();
          context.font = "bold 64px sans-serif";
          context.textAlign = "center";
          context.textBaseline = "middle";
          context.shadowColor = "rgba(0, 0, 0, 0.6)";
          context.shadowBlur = 6;
          context.fillStyle = "#ffffff";
          context.fillText(text, 128, 66);
          context.shadowColor = "transparent";
          plane.texture.update();
        });
      };
      showProgressRef.current(progressRef.current);

      const ring = createRing(scene);
      const preview = createPreview(() => previewTypeRef.current);
      const groundHandler = createPointerHandler(
        scene,
        ring,
        onSelected,
        preview.getSize,
        preview.isBlocked,
        // outside the build mode the tower models are tappable up to their top
        () => {
          if (previewTypeRef.current) {
            return undefined;
          }
          const ray = scene.createPickingRay(
            scene.pointerX,
            scene.pointerY,
            Matrix.Identity(),
            scene.activeCamera,
          );
          const towers = getPlacedBuildings()
            .filter(({ building }) => building.type === "Skyscraper")
            .map(({ center }) => {
              const { x, z } = hexToPixel(center.q, center.r);
              return { x, y: TILE_TOP, z };
            });
          const index = pickTower(ray.origin, ray.direction, towers);
          return towers[index];
        },
        onBlocked,
      );
      const pointerObserver: Observer<PointerInfo> =
        scene.onPointerObservable.add((pointerInfo) => {
          // outside the build mode a tap on a figure selects the settler instead
          // of the tile below; the figures are not part of the ground picking
          if (
            !previewTypeRef.current &&
            isPrimaryTap(pointerInfo) &&
            selectSettler(settlers.pick(scene.pointerX, scene.pointerY))
          ) {
            return;
          }
          groundHandler(pointerInfo);
        });
      const hologram = createHologram(
        scene,
        farmsRef.current!,
        woodStorageRef.current!,
      );
      // while the pylon is selected: the power networks tinted and the cables
      // that a pylon under the ring would create (redone when the board, the
      // selection or the tile changes)
      const networkTint = createNetworkTintRenderer(scene);
      const cablePreview = createCableRenderer(scene, true);
      const seaCablePreview = createCableRenderer(scene, true, (cable) =>
        getSeaCablePoints(cable, edgeExtension, true),
      );
      // the board version of the tint shown now (-1: no tint)
      let tintVersion = -1;
      // while "Track" is selected: the stations of the network with the tile
      // under the ring are marked (key of the board version and the tile)
      const stationMarks = createNetworkTintRenderer(scene);
      // and the homes and buildings within 8 steps of those stations
      const stationReach = createHighlightRenderer(
        scene,
        () => reducedMotion.matches,
        () => performance.now(),
      );
      let trackKey = "";
      const hologramObserver = scene.onBeforeRenderObservable.add(() =>
        guardStep("previews", () => {
          const trackTile =
            previewTypeRef.current === "Track" ? ring.tile : undefined;
          const nextTrackKey = trackTile
            ? `${getBoardVersion()}/${tileKey(trackTile)}`
            : "";
          if (nextTrackKey !== trackKey) {
            trackKey = nextTrackKey;
            const network = trackTile
              ? getNetworkWithTile(trackTile)
              : undefined;
            stationMarks.setTiles(
              (network?.stationTiles ?? []).map(({ q, r }) => ({
                q,
                r,
                color: 0,
              })),
            );
            stationReach.setCenters(
              network ? getStationReachCenters(network.stationTiles) : [],
            );
            onTrackPreviewRef.current?.(network);
          }
          hologram.update(
            previewTypeRef.current,
            ring.tile,
            ring.orientation ?? undefined,
          );
          const reachTile =
            previewTypeRef.current === "CargoBikeDepot" ? ring.tile : undefined;
          const nextReachKey = reachTile
            ? `${getBoardVersion()}/${tileKey(reachTile)}`
            : "";
          if (nextReachKey !== reachKey) {
            reachKey = nextReachKey;
            depotReach.setCenters(
              reachTile ? getDepotSourceCenters(reachTile) : [],
            );
          }
          const planningTurbine =
            previewTypeRef.current === "OffshoreWindTurbine";
          const planningPylon = previewTypeRef.current === "Pylon";
          const planning = planningPylon || planningTurbine;
          const version = planning ? getBoardVersion() : -1;
          if (version !== tintVersion) {
            tintVersion = version;
            networkTint.setTiles(
              planning ? getNetworkTints(getPreviewNetworks().networks) : [],
            );
          }
          const pylons = [...getPlacedBuildings(), ...getConstructionSites()]
            .filter(({ building }) => building.type === "Pylon")
            .map(({ center }) => center);
          cablePreview.setCables(
            planningPylon && ring.tile
              ? getPreviewCables(pylons, ring.tile)
              : [],
            planningPylon && ring.tile ? getGroundCables([ring.tile]) : [],
          );
          // the sea cables that a new turbine or pylon would get
          seaCablePreview.setCables(
            planning && ring.tile
              ? getPreviewSeaCables(
                  getPlacedBuildings()
                    .filter(
                      ({ building }) => building.type === "OffshoreWindTurbine",
                    )
                    .map(({ center }) => center),
                  pylons,
                  ring.tile,
                  planningTurbine ? "turbine" : "pylon",
                )
              : [],
          );
        }),
      );
      const hideOnLeave = createLeaveHandler(ring);
      canvas.addEventListener("pointerleave", hideOnLeave);

      // DEV only; e2e runs against the dev server, so a plain `if` would leave
      // its else branch uncovered; set when loading is done
      const publishHooks = () =>
        [import.meta.env.DEV].filter(Boolean).forEach(() => {
          window.__solarpunk = createDevHooks({
            engine,
            scene,
            camera,
            canvas,
            ring,
            expandBoard: () => {
              expandBoard();
              syncBoardRef.current();
              return getBoardBounds();
            },
            // snow tiles still count as forest floor
            getTileMaterial: (coords) => toPlainFloor(tiles.getGround(coords)),
            getTileInstanceStats: tiles.getInstanceStats,
            getMountainStats: mountains.getStats,
            models: modelsRef.current,
            sites: sitesRef.current,
            getBlueprints: (host) => extensionSitesRef.current!.getSites(host),
            getBarriers: () => barriersRef.current!.getBarriers(),
            syncExtensions,
            getTreeCount: (coords) => forestRef.current!.getTreeCount(coords),
            getSaplingCount: (coords) =>
              forestRef.current!.getSaplingCount(coords),
            getForestSeason: (coords) => forestRef.current!.getSeason(coords),
            getForestSectors: () => forestRef.current!.getSectors(),
            getCornerMaterial: (coords, corner) =>
              toPlainFloor(
                cornersRef.current!.getMaterialName({ tile: coords, corner }),
              ),
            showBuilding: (
              coords,
              type,
              underConstruction = false,
              orientation,
            ) => place(coords, type, underConstruction, orientation),
            getProgressLabels: () => labelShown,
            getProgressLabelAlpha: (x, y) =>
              labelPlanes[0].texture.getContext().getImageData(x, y, 1, 1)
                .data[3],
            getRotorMatrix: (coords) =>
              windTurbinesRef.current!.getRotorMatrix(coords) ??
              largeWindTurbinesRef.current!.getRotorMatrix(coords) ??
              offshoreWindTurbinesRef.current!.getRotorMatrix(coords) ??
              apartmentRotorsRef.current!.getRotorMatrix(coords) ??
              woodenHouseRotorsRef.current!.getRotorMatrix(coords),
            settlers,
            getTrailStats: trailRenderer.getStats,
            getTrailLayers: trailRenderer.getLayers,
            getHighlightStats: highlight.getStats,
            getPowerSignStats: powerSigns.getStats,
            getCableStats: cableRenderer.getStats,
            getTrackStats: trackRenderer.getStats,
            setTrainWagons: trainRenderer.setWagons,
            getTrainStats: trainRenderer.getStats,
            getNetworkTintStats: networkTint.getStats,
            getStationMarkStats: stationMarks.getStats,
            getStationReachStats: stationReach.getStats,
            getCablePreviewStats: cablePreview.getStats,
            getSeaCableStats: seaCableRenderer.getStats,
            getSeaCablePreviewStats: seaCablePreview.getStats,
            backdrop,
            selectSettler: (id) => onSettlerSelectedRef.current(id),
            // shows generated residents instead of the roster; undefined goes back
            showSettlers: (count) => {
              applyResidentsRef.current = count === undefined ? follow : ignore;
              if (count === undefined) {
                settlers.setFigureSource(gameFigures);
                follow(weekRef.current);
                return;
              }
              // generated residents, all at the origin: the choice has no homes
              const generated = syncRoster(createRoster(1), count);
              settlers.setFigureSource({
                count: () => generated.length,
                choose: (shown, selectedId, camera) => {
                  const ids = chooseFigures(
                    [{ x: 0, z: 0, ids: generated.map(({ id }) => id) }],
                    selectedId === undefined
                      ? undefined
                      : { id: selectedId, x: 0, z: 0 },
                    shown,
                    camera,
                  );
                  return generated.filter(({ id }) => ids.has(id));
                },
              });
              settlers.resync(weekRef.current);
            },
          });
        });

      // draws the board as it is: the settlers' camp if it still stands, the
      // finished buildings, the construction sites with their progress, cleared
      // land and bridges (forest and river were drawn above) in slices, so that
      // the loading screen can show its progress; then the look of the week and
      // the residents, and the first picture of the complete city
      const load = async () => {
        let rendering = false;
        try {
          const report = (loading: LoadingStep) =>
            onLoadProgressRef.current(getLoadingPercent(loading));
          report({ step: "scene" });
          await pause();
          const sites = new Set(getConstructionSites());
          const toPlace = [...getPlacedBuildings(), ...sites].filter(
            ({ facilityOf, building: { type } }) =>
              !facilityOf && type !== "Forest" && type !== "River",
          );
          await runInSlices(
            toPlace,
            (placed) => {
              place(
                placed.center,
                placed.building.type,
                sites.has(placed),
                placed.orientation,
              );
              if (sites.has(placed)) {
                sitesRef.current[tileKey(placed.center)]?.setProgress(
                  getConstructionReport(placed.center)!.percent,
                );
              }
            },
            {
              budget: SLICE_MS,
              now: () => performance.now(),
              pause,
              onSlice: (placed) =>
                report({ step: "buildings", placed, total: toPlace.length }),
              isCancelled: () => cancelled,
            },
          );
          if (cancelled) {
            return;
          }
          report({ step: "buildings", placed: 0, total: 0 });
          applyResidentsRef.current = follow;
          follow(weekRef.current);
          showWeekRef.current(weekRef.current);
          report({ step: "residents" });
          await pause();
          if (cancelled) {
            return;
          }
          // the first picture of the complete city is drawn at once, not with
          // the next animation frame (a tab in the background gets none); the
          // loading screen goes away after it. `scene.isReady()` is no sign
          // for it: the SVG texture of the power signs stays unready
          engine.beginFrame();
          scene.render();
          engine.endFrame();
          rendering = true;
          startRendering();
          report({ step: "drawn" });
        } finally {
          // also after an error (which is not swallowed): the screen goes away
          if (!cancelled) {
            if (!rendering) {
              startRendering();
            }
            publishHooks();
            onLoadedRef.current();
          }
        }
      };
      void load();

      return () => {
        cancelled = true;
        canvas.removeEventListener("pointerleave", hideOnLeave);
        delete window.__solarpunk;
        scene.onPointerObservable.remove(pointerObserver);
        scene.onBeforeRenderObservable.remove(hologramObserver);
        scene.onBeforeRenderObservable.remove(trailObserver);
        dispose();
      };
    }, []);

    // after every weekly tick the forest shows its mature trees and saplings
    // (and once more when loading has placed all buildings)
    const showWeek = (current: number) => {
      syncBoardRef.current();
      // every tile follows the month of its season group; only changed tiles are touched
      forestRef.current!.setWeek(current);
      for (const tile of tilesRef.current!.tiles) {
        const placed = getPlacedBuilding(tile)!;
        const stands =
          placed.building.type === "Forest"
            ? getStandState(placed, current)
            : { mature: 0, saplings: 0 };
        forestRef.current!.setStands(tile, stands.mature, stands.saplings);
      }
      showSkins(current);
    };
    showWeekRef.current = showWeek;
    // runs after the scene exists (effects run in order)
    useEffect(() => {
      showWeekRef.current(week);
    }, [week]);
    useEffect(() => {
      settlersRef.current!.select(selectedSettler);
    }, [selectedSettler]);
    useEffect(() => {
      showProgressRef.current(progress);
    }, [progress]);
    useEffect(() => {
      highlightRef.current!.setCenters(highlighted ?? []);
    }, [highlighted]);
    useEffect(() => {
      powerSignsRef.current!.setCenters(powerSigns ?? []);
    }, [powerSigns]);

    return <canvas ref={canvasRef} />;
  },
);
