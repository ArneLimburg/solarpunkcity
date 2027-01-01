import earcut from "earcut";
import type { BoardBounds, HexCoordinates, Orientation } from "./engine/board";
import type { ConstructionReport, FoodProducer } from "./game/game";
import type { BuildingType } from "./engine/gameDefinitions";
import type { ExtensionType } from "./engine/extensions";
import type { Resources } from "./engine/resources";
import type { Activity } from "./view/walking/walkers";
import type { Statistics } from "./stats/statisticsStore";
import type { Weather } from "./engine/weather";
import type { OverviewHint } from "./stats/overview";

type earcutType = typeof earcut;

declare global {
  interface Window {
    earcut: earcutType;
    // only available in dev mode, used by the e2e tests
    __solarpunk?: {
      tileToScreen(coords: HexCoordinates): { x: number; y: number } | null;
      heightToScreen(
        coords: HexCoordinates,
        height: number,
      ): { x: number; y: number } | null;
      getBuildingType(coords: HexCoordinates): BuildingType | undefined;
      isUnderConstruction(coords: HexCoordinates): boolean;
      // progress, plan and estimate of a construction site, undefined otherwise
      getConstructionReport(
        coords: HexCoordinates,
      ): ConstructionReport | undefined;
      getRingTile(): HexCoordinates | null;
      getRingTiles(): HexCoordinates[];
      getRingOrientation(): Orientation | null;
      isRingBlocked(): boolean;
      setBuildingSize(type: BuildingType, size: number): void;
      // grows the board by one step at once (ignoring the trigger and
      // MAX_EXPANSIONS), draws the new tiles and returns the new bounds
      expandBoard(): BoardBounds;
      getBoardBounds(): BoardBounds;
      getTileMaterial(coords: HexCoordinates): string | undefined;
      // thin instances of all tile layers and how many of their matrices are finite
      getTileInstanceStats(): { instances: number; finiteMatrices: number };
      getMountainStats(): {
        meshes: number;
        triangles: number;
        pickable: boolean;
        inView: boolean;
        minX: number;
        maxX: number;
      };
      getModelCount(coords: HexCoordinates): number;
      getModelTriangleCount(coords: HexCoordinates): number;
      // the skin of the field of a stadium; undefined on other models
      getModelSkin(coords: HexCoordinates): "pitch" | "stage" | undefined;
      // whether a farm shows panels over any field; undefined on other models
      // (a vertical farm: with 20 floors)
      getModelExtended(coords: HexCoordinates): boolean | undefined;
      // the indexes of the fields over which a farm shows panels; undefined on
      // other models
      getModelFields(coords: HexCoordinates): number[] | undefined;
      // whether a vertical farm shows the scaffold of its extension
      getModelScaffold(coords: HexCoordinates): boolean | undefined;
      // the facility an apartment building shows on its ground floor
      getModelFacility(coords: HexCoordinates): BuildingType | undefined;
      // the facilities whose front a high-rise, skyscraper or residential
      // tower shows, with the tile index (0 to 5, a tower 0 to 2) of their wing
      getModelFronts(
        coords: HexCoordinates,
      ): { facility: BuildingType; tile: number }[] | undefined;
      // the level of detail of the model of a tile (far from the camera: far)
      getModelLod(coords: HexCoordinates): "full" | "far" | undefined;
      // the distance of the camera to its target
      setCameraRadius(radius: number): void;
      // visible mature trees and saplings of a forest tile
      getTreeCount(coords: HexCoordinates): number;
      getSaplingCount(coords: HexCoordinates): number;
      // the season group (0-3) and the applied month (0 = January) of a forest
      // tile, whether its deciduous crowns are visible and whether its floor
      // shows snow
      getForestSeason(coords: HexCoordinates): {
        group: number;
        month: number | undefined;
        deciduousVisible: boolean;
        snow: boolean;
      };
      // the sectors of the forest: the camera distance at the last frame and whether the
      // sector shows its trees or its canopies
      getForestSectors(): {
        key: string;
        distance: number | undefined;
        trees: boolean;
        canopies: boolean;
      }[];
      // the share (0 to 1) of the blueprint of a construction site that shows
      // the finished model, undefined without a blueprint
      getSiteFill(coords: HexCoordinates): number | undefined;
      // the blueprints of the extensions under construction of the building at
      // the coordinates: the panels over a field (tile = field index) or what
      // the large basin adds; fill 0 to 1, enabled false while the far model
      // is shown, center on the map
      getExtensionBlueprints(coords: HexCoordinates): {
        extension: ExtensionType;
        tile: number;
        fill: number;
        enabled: boolean;
        center: { x: number; z: number };
      }[];
      // the barrier boards in front of the ground-floor facilities under
      // construction: host ("q,r"), extension, wing, the point on the outer
      // face of the wing and the turn of "outwards"; enabled false while the
      // far model of the house is shown
      getBarriers(): {
        host: string;
        extension: string;
        tile: number;
        x: number;
        z: number;
        angle: number;
        enabled: boolean;
      }[];
      // material name of the fill at corner 0..5 of a tile, undefined without fill
      getCornerMaterial(
        coords: HexCoordinates,
        corner: number,
      ): string | undefined;
      // the labels of the selected construction site or extensions: text and
      // world position, empty while they are hidden
      getProgressLabels(): { text: string; x: number; z: number }[];
      // alpha (0 to 255) of a pixel of the first label texture (256 x 128)
      getProgressLabelAlpha(x: number, y: number): number;
      // the figures of the settlers (tile: where each one is standing)
      getSettlers(): {
        id: number;
        x: number;
        z: number;
        tile: HexCoordinates;
        heading: number;
        phase: number;
        walking: boolean;
        pausing: boolean;
        cycling: boolean;
        // scale and hair cap (retirees only) of the figure
        appearance: { scale: number; hair?: "silver" | "white" };
      }[];
      // canvas position of the head or body of a settler, null outside the view
      settlerToScreen(
        id: number,
        part: "head" | "body",
      ): { x: number; y: number } | null;
      // the selection marker: whose, and whether it is shown
      getSettlerMarker(): { id: number | undefined; visible: boolean };
      // what the settler does now (the activity of the profile), undefined for an unknown ID
      getSettlerActivity(id: number): Activity | undefined;
      // the occupation of the settler (as the profile shows it), undefined for an unknown ID
      getSettlerOccupation(id: number): string | undefined;
      // sends a roaming settler on a hike; false if it has a task or visit
      startHike(id: number): boolean;
      // lets a settler ride a bicycle (or not); false for an unknown ID
      setSettlerCycling(id: number, cycling: boolean): boolean;
      // sends a settler to wait for a train at a station and ride to another
      // one (a picture); false for an unknown ID
      sendByTrain(
        id: number,
        from: HexCoordinates,
        to: HexCoordinates,
      ): boolean;
      // "waiting" for a train at a station, "riding" (not drawn), or
      // undefined without a ride or for an unknown ID
      getSettlerRide(id: number): "waiting" | "riding" | undefined;
      getSettlerStats(): {
        count: number;
        trianglesPerFigure: number;
        meshes: number;
        bicycles: number; // drawn bicycles
        drawCalls: number; // of the last frame, all meshes
      };
      // passes (scene renders) and draw calls of the whole last frame
      getFrameStats(): { passes: number; drawCalls: number };
      // the named step ("settlers", "trains", "trails", "previews", "tick") throws while on
      failStep(name: string, failing: boolean): void;
      failRender(failing: boolean): void;
      // frames that the engine has finished
      getFrameCount(): number;
      // the settler preview: registered views, preview cameras, observers of the
      // scene, the preview camera's target, the state of the main camera and
      // which camera draws the marker and the route line
      getPreviewStats(): {
        views: number;
        cameras: number;
        observers: number;
        target: { x: number; y: number; z: number } | undefined;
        mainCamera: {
          alpha: number;
          beta: number;
          radius: number;
          maxZ: number;
          target: { x: number; y: number; z: number };
        };
        markerOnPreview: boolean;
        markerOnMain: boolean;
        routeOnPreview: boolean;
        routeOnMain: boolean;
      };
      // makes setting up a preview fail (or work again)
      failPreviews(fail: boolean): void;
      // the sea and beach meshes (names, how many are pickable); draw calls of the last frame
      getBackdropStats(): {
        meshes: string[];
        pickable: number;
        drawCalls: number;
        // west and east end of the sea and the beach
        minX: number;
        maxX: number;
      };
      // the camera target after the clamp (scene coordinates)
      getCameraTarget(): { x: number; z: number };
      // moves the camera target to scene coordinates (the render loop clamps it)
      panCameraTo(x: number, z: number): void;
      // the draw calls of the full model of a building type: its template meshes
      // with an enabled instance (independent of the rest of the scene)
      getModelDrawCalls(type: string): number;
      setBackdropVisible(visible: boolean): void;
      // shows generated residents instead of the real ones (benchmark);
      // undefined goes back to the real ones
      showSettlers(count: number | undefined): void;
      // opens the profile of the resident (with or without a figure)
      selectSettler(id: number): void;
      // sends all settlers to the building at the tile (undefined: no task)
      sendSettlers(coords: HexCoordinates | undefined): void;
      // moves the settlers forward by the given seconds, independent of frames
      advanceSettlers(seconds: number): void;
      // the route line of the selected settler: shown, remaining tiles
      getSettlerRoute(): { visible: boolean; tiles: HexCoordinates[] };
      // the wear trails of the edges (edge key, wear, level) and their change counter
      getTrails(): {
        edge: string;
        wear: number;
        level: "none" | "narrow" | "wide" | "bikePath";
      }[];
      getTrailVersion(): number;
      // wears the edges (keys "q,r|q,r") as if settlers had walked them
      addTrailEdges(edges: string[]): void;
      // the instances of the narrow, wide and bike path meshes and their draw calls
      getTrailStats(): {
        narrow: number;
        wide: number;
        bikePath: number;
        meshes: number;
      };
      // the height (mesh y) and depth bias (zOffset, zOffsetUnits) of the mesh of each level
      getTrailLayers(): Record<
        "narrow" | "wide" | "bikePath",
        { y: number; zOffset: number; zOffsetUnits: number }
      >;
      // the red marks of the highlighted buildings: their centers (placement
      // order), the marked tiles, the current opacity and the mesh draw calls
      getHighlightStats(): {
        centers: HexCoordinates[];
        tiles: number;
        alpha: number;
        meshes: number;
      };
      addResources(resources: Partial<Resources>): void;
      // places a finished wood storage (free) without any checks
      addWoodStorage(coords: HexCoordinates): void;
      // builds a construction site of the type as the build menu does
      // (orientation: size 3 buildings only)
      addConstructionSite(
        type: BuildingType,
        coords: HexCoordinates,
        orientation?: "up" | "down",
      ): void;
      // places a finished residential tower on the triangle with the given
      // westernmost tile without any checks
      addResidentialTower(
        coords: HexCoordinates,
        orientation: "up" | "down",
      ): void;
      // points the main camera at a tile
      setCameraTarget(coords: HexCoordinates): void;
      // replaces the building on a tile by forest without any checks
      addForest(coords: HexCoordinates): void;
      // shows the model of a hydro power plant on a river tile without any checks
      addHydroPowerPlant(coords: HexCoordinates): void;
      addSolarField(coords: HexCoordinates): void;
      // places a finished wind turbine (free) without any checks
      addWindTurbine(coords: HexCoordinates): void;
      // the current rotor matrix (16 values) of the finished wind turbine on a
      // tile; undefined without one, also on a construction site
      getRotorMatrix(coords: HexCoordinates): number[] | undefined;
      // shows the large wind turbine model on a tile; the game state stays as it was
      showLargeWindTurbine(coords: HexCoordinates): void;
      // the weather of the current week
      getWeather(): Weather;
      // the field efficiency in percent that the building info shows (of the
      // farm at the tile, if given)
      getFieldEfficiency(coords?: HexCoordinates): number;
      // the current resource stock
      getResources(): Resources;
      // the finished food producers with their status of the last week
      getFoodProducers(): FoodProducer[];
      // the recorded weekly history and age statistics
      getStatistics(): Statistics;
      // the city satisfaction in percent (0-100)
      getSatisfaction(): number;
      // the IDs of the residents of the roster
      getResidentIds(): number[];
      // the game state of the top HUD: the energy of the last week, the food
      // balance, the week and the stocks of the week before
      getHudState(): {
        week: number;
        foodBalance: number;
        energyProduced: number;
        energyUsed: number;
        previousWeek: { resources: Resources; population: number } | undefined;
      };
      // the stands of a forest tile: mature stands, saplings and the weeks
      // until each growing stand is mature; undefined on other tiles
      getStandState(coords: HexCoordinates):
        | {
            mature: number;
            saplings: number;
            timers: number[];
          }
        | undefined;
      // cuts up to `count` mature stands of a forest tile now (as a woodcutter
      // does); returns how many were cut
      cutStands(coords: HexCoordinates, count: number): number;
      // places a finished woodcutter without any checks
      addWoodcutter(coords: HexCoordinates): void;
      // false: no free worker starts a trip of goods any more
      setCarriersAvailable(available: boolean): void;
      // sets the wood in the yard of a woodcutter or camp
      setYardWood(coords: HexCoordinates, wood: number): void;
      // places a finished bike workshop without any checks
      addBikeWorkshop(coords: HexCoordinates): void;
      // places a finished cargo bike depot without any checks
      addCargoBikeDepot(coords: HexCoordinates): void;
      // places a finished mine without any checks
      addMine(coords: HexCoordinates): void;
      // places a finished battery storage without any checks
      addBatteryStorage(coords: HexCoordinates): void;
      // places a finished hydrogen power plant without any checks
      addHydrogenPowerPlant(coords: HexCoordinates): void;
      // places a finished waterworks without any checks
      addWaterworks(coords: HexCoordinates): void;
      // places a finished electrolyzer without any checks
      addElectrolyzer(coords: HexCoordinates): void;
      // places a finished hydrogen storage without any checks
      addHydrogenStorage(coords: HexCoordinates): void;
      // places a finished steelworks without any checks
      addSteelworks(coords: HexCoordinates): void;
      // places a finished well without any checks
      addWell(coords: HexCoordinates): void;
      // places a finished care center without any checks
      addCareCenter(coords: HexCoordinates): void;
      // places a finished daycare without any checks
      addDaycare(coords: HexCoordinates): void;
      // sets the maintenance arrears of the building to the given yearly needs
      neglectBuilding(coords: HexCoordinates, years: number): void;
      // places a finished pylon without any checks
      addPylon(coords: HexCoordinates): void;
      // the cables drawn between the finished pylons and the cable meshes
      // (draw calls)
      getCableStats(): {
        cables: number;
        groundCables: number;
        meshes: number;
      };
      // the tracks: tiles, draw calls (one mesh for all), shapes built so
      // far, triangles of the largest tile and of all tiles
      getTrackStats(): {
        tiles: number;
        meshes: number;
        shapes: number;
        maxTriangles: number;
        triangles: number;
      };
      // the shape of the finished track on a tile: the neighbors it connects
      // to (bit i: direction i of the rail network), station, rail bridge
      getTrackShape(
        coords: HexCoordinates,
      ): { mask: number; station: boolean; bridge: boolean } | undefined;
      // places a finished track (a rail bridge on a river tile), the
      // materials are granted
      addTrack(coords: HexCoordinates): void;
      // fixes the wagons of all trains (with their load) for tests;
      // undefined: by what travels on the network
      setTrainWagons(kind: "freight" | "passenger" | "mixed" | undefined): void;
      // the trains: simulated and drawn ones, the draw calls (meshes), the most
      // triangles of one train and the drawn trains (`loaded`: the freight
      // wagons carry logs, `moving`: moved in the last frame, `standing`: at a
      // station)
      getTrainStats(): {
        known: number;
        shown: number;
        meshes: number;
        maxTriangles: number;
        trains: {
          id: string;
          kind: "freight" | "passenger" | "mixed";
          loaded: boolean;
          x: number;
          z: number;
          moving: boolean;
          standing: boolean;
        }[];
      };
      // the tint of the power networks while the pylon is selected: tinted
      // tiles, the color indices used and the mesh draw calls
      getNetworkTintStats(): {
        tiles: number;
        colors: number[];
        meshes: number;
      };
      // the marks of the future stations while "Track" is selected
      getStationMarkStats(): {
        tiles: number;
        colors: number[];
        meshes: number;
      };
      // the buildings within walking reach of the future stations while "Track"
      // is selected (red marks, as `getHighlightStats`)
      getStationReachStats(): {
        centers: HexCoordinates[];
        tiles: number;
        meshes: number;
      };
      // the cables that a pylon on the tile under the ring would create
      getCablePreviewStats(): {
        cables: number;
        groundCables: number;
        meshes: number;
      };
      // places a finished offshore wind turbine without any checks except the site
      addOffshoreWindTurbine(coords: HexCoordinates): void;
      // the sea cables drawn between finished turbines and pylons, and the sea
      // cables that a turbine or pylon under the ring would create
      getSeaCableStats(): {
        cables: number;
        groundCables: number;
        meshes: number;
      };
      getSeaCablePreviewStats(): {
        cables: number;
        groundCables: number;
        meshes: number;
      };
      // the "no power connection" signs: the centers of the buildings below
      // them, the sprite size and the draw calls
      getPowerSignStats(): {
        centers: HexCoordinates[];
        size: number;
        meshes: number;
      };
      // places a finished bridge on a river tile with land on both banks
      addBridge(coords: HexCoordinates): void;
      // places a finished concrete plant without any checks
      addConcretePlant(coords: HexCoordinates): void;
      // places a finished quarry without any checks
      addQuarry(coords: HexCoordinates): void;
      // places a finished recycling yard without any checks
      addRecyclingYard(coords: HexCoordinates): void;
      // places a finished community garden without any checks
      addCommunityGarden(coords: HexCoordinates): void;
      // places a finished playground without any checks
      addPlayground(coords: HexCoordinates): void;
      // places a finished retro arcade without any checks
      addRetroArcade(coords: HexCoordinates): void;
      // places a finished sports field (seven tiles around the center) without
      // any checks
      addSportsField(coords: HexCoordinates): void;
      // places a finished cinema without any checks
      addCinema(coords: HexCoordinates): void;
      // places a finished open-air stage without any checks
      addOpenAirStage(coords: HexCoordinates): void;
      // places a finished concert hall without any checks
      addConcertHall(coords: HexCoordinates): void;
      // places a finished club without any checks
      addClub(coords: HexCoordinates): void;
      // places a finished stadium without any checks
      addStadium(coords: HexCoordinates): void;
      // places a finished theater without any checks
      addTheater(coords: HexCoordinates): void;
      // places a finished music school without any checks
      addMusicSchool(coords: HexCoordinates): void;
      // demolishes the finished building on a tile (as the inspector does)
      demolishBuilding(coords: HexCoordinates): void;
      // the site (center) the leisure rules assigned to each resident, as
      // [resident ID, center] pairs
      getLeisureAssignments(): [number, HexCoordinates][];
      // the IDs of the residents with bike reach (last weekly tick)
      getBikeResidents(): number[];
      // shows the playground model on a tile; the game state stays as it was
      showPlayground(coords: HexCoordinates): void;
      // shows the retro arcade model on a tile; the game state stays as it was
      showRetroArcade(coords: HexCoordinates): void;
      showTheater(coords: HexCoordinates): void;
      showClub(coords: HexCoordinates): void;
      showConcertHall(coords: HexCoordinates): void;
      // shows the sports field model on a tile; the game state stays as it was
      showSportsField(coords: HexCoordinates): void;
      // shows the pumped storage plant model on a tile; the game state stays
      // as it was
      showPumpedStorage(coords: HexCoordinates): void;
      showGeothermalPowerPlant(coords: HexCoordinates): void;
      // shows the open-air stage model on a tile; the game state stays as it was
      showOpenAirStage(coords: HexCoordinates): void;
      // shows the cinema model on a tile; the game state stays as it was
      showCinema(coords: HexCoordinates): void;
      // shows the stadium model on a tile; the game state stays as it was
      showStadium(coords: HexCoordinates): void;
      // places a finished school without any checks
      addSchool(coords: HexCoordinates): void;
      // places a finished supermarket without any checks
      addSupermarket(coords: HexCoordinates): void;
      // places a finished large school without any checks
      addLargeSchool(coords: HexCoordinates): void;
      // achieves all resources, so that every building type is unlocked
      unlockAll(): void;
      // writes the whole game to the browser storage; false if it failed
      saveGame(): boolean;
      // the resident turns 120 with the next weekly tick and dies then
      expireResident(id: number): void;
      // moves the given number of new residents in at once
      addResidents(count: number): void;
      // the resident is the given age in the current week; the figure shows it
      // with the next weekly tick
      setResidentAge(id: number, age: number): void;
      // gives a resident the hobby (the leisure rules read it at the next tick)
      setHobby(id: number, hobby: string): void;
      // sets the parent links of a resident
      setParents(childId: number, parentIds: number[]): void;
      // sets the population at once; the residents move into the homes
      setPopulation(population: number): void;
      // the hint that the satisfaction tile of the statistics shows (red);
      // undefined restores the hint of the rules
      setOverviewHint(hint: OverviewHint | undefined): void;
      // fixes the sun and wind factors of every week
      setWeatherOverride(factors: { sun: number; wind: number }): void;
      // starts an extension on the finished building at the coordinates;
      // false if there is none or it cannot be started; field solar covers the
      // given field index, without one all free fields
      startExtension(
        coords: HexCoordinates,
        extension: ExtensionType,
        field?: number,
      ): boolean;
      // the indexes of the fields of the building at the coordinates whose solar
      // panels are ordered (under construction), in the order of the orders
      getFieldOrders(coords: HexCoordinates): number[];
      // the ground-floor facilities ordered (under construction) for the house
      // at the coordinates, with the tile index of their wing
      getFacilityOrders(
        coords: HexCoordinates,
      ): { facility: BuildingType; tile: number }[];
      // cancels the extension under construction (all its fields) on the
      // building at the coordinates (material comes back); false if there is none
      cancelExtension(
        coords: HexCoordinates,
        extension: ExtensionType,
      ): boolean;
      // removes a finished extension of the building at the coordinates;
      // false if it has none
      removeExtension(
        coords: HexCoordinates,
        extension: ExtensionType,
      ): boolean;
      // finishes all construction sites at once
      finishConstruction(): void;
    };
  }
}
