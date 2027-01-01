# Solar Punk City

City-building game focused on sustainability (see README.md for the vision).
Deployed to GitHub Pages at https://arnelimburg.github.io/solarpunkcity/ on every push to `main`.

## Stack

- React 19 + TypeScript (strict) + Vite 7
- Babylon.js 8 for the 3D hex map, BeerCSS for UI
- Prettier + ESLint (`npm run lint`), type check + bundle via `npm run build`
- Vitest for unit tests in `test/` (mirrors `src/`, e.g. `test/engine/resources.test.ts`); tests import
  `test`, `expect`, `vi` explicitly from `vitest`; `npm test` enforces 100 % coverage of
  `src/**/*.ts` (v8, no ignore comments)
- Playwright (`@playwright/test`, Chromium only) for e2e smoke tests in `e2e/`; specs import
  `test`/`expect` from `e2e/fixtures.ts`, which collects V8 coverage; `npm run test:e2e` enforces
  per file 100 % functions and 95 % statements, branches and lines of `src/**/*.tsx`
  (monocart-coverage-reports, report in `coverage/e2e/`); CI runs eight shards in parallel
  (`E2E_COVERAGE_SHARD=1`: raw coverage only, blob reporter) and the `build` job merges them

## Commands

- `npm ci` – install dependencies
- `npm run dev` – dev server (served under `/solarpunkcity/`)
- `npm run lint` – prettier check + eslint (CI runs this)
- `npm run prettier` – format all files
- `npm run build` – `tsc -b` + `vite build` (CI runs this)
- `npx playwright install chromium` – install the test browser (once)
- `npm test` – unit tests once with coverage (`vitest run --coverage`); fails below 100 %
  statements, branches, functions and lines of `src/**/*.ts` (`.tsx` is excluded)
- `npm run test:watch` – unit tests in watch mode
- `npm run test:e2e` – Playwright smoke tests (starts the dev server itself, CI runs this);
  fails if the e2e coverage of `src/**/*.tsx` is below the thresholds
- `npm run test:e2e:merge [dir]` – merges the raw e2e coverage of the shards (one subdirectory each
  in `coverage/e2e-raw` by default) into `coverage/e2e` and checks the same thresholds

Always run `npm run lint`, `npm run build` and `npm test` before considering a change done.

## Architecture

Folders of `src/` by layer (`test/` mirrors them; a new module goes into the folder of its layer):
`engine/` (rules that need no population: board, definitions, resources, weather, production tick),
`population/` (residents, schools, leisure, satisfaction, population tick; imports only engine),
`game/` (`game.ts`; engine and population), `stats/` (statistics; everything except view) and
`view/` (everything else: `walking/` walkers and visits, `3d/` renderers and model layouts,
`ui/` React components, formatting and i18n, plus `devHooks.ts`; may import every layer).
Layer order: engine ← population ← game ← stats ← view. `main.tsx` and `global.d.ts` stay in `src/`.

- `src/engine/resources.ts` – `Resources` type and add/subtract/compare helpers
- `src/engine/gameDefinitions.ts` – building categories, building types (icon + 3D model) and
  `BuildingDefinition` (cost, production, consumption, residents, recycling)
- `src/engine/board.ts` – hex board in axial coordinates (`q`, `r`), radius `GRID_RADIUS`,
  initially filled with forest
- `src/game/game.ts` – game rules: `canBuild`, `build`, demolition, resources and week; the weekly
  tick `calculateWeek` is a pipeline that runs the population and production phases in a fixed
  order (labor passes between them) and keeps their public getters as delegates
- `src/population/populationTick.ts` – population phases of the weekly tick (pure): roster, homes, deaths and
  graduation (`ageResidents`), hunger or growth with births (`feedResidents`), schools
  (`staffSchools`) and leisure access; owns the population state, no dependency on `game.ts`
- `src/engine/productionTick.ts` – production phases of the weekly tick (pure): energy, food,
  construction, delivery of wood and planks, sawmills and woodcutters; owns the building,
  construction and energy reports of the last tick, no dependency on `game.ts` or
  `populationTick.ts`
- `src/stats/statisticsStore.ts` – statistics as an observer of the tick (pure): `App.tsx` records the
  state after every tick (`recordStatistics`), `getStatistics()` returns history, age bands and
  life stage counts; `game.ts` knows nothing about it. Helpers in `src/stats/statistics.ts`
- `src/stats/savedGame.ts` – the whole game as one string and back (pure): `createSave()` and
  `restoreSave(text)`, which returns a result (restored, or unreadable with the week and population
  of the header if known; the running game stays unchanged) instead of throwing. A save is JSON
  `{ version, week, population, savedAt, game }` with `SAVE_VERSION` (starts at 1); every layer
  exports and restores its own state (`exportBoard`, `exportOrders`, `exportProduction`,
  `exportPopulation`, `exportGame`, `exportStatistics` and their `restore*`), `savedGame.ts` puts the
  parts together; typed columns are base64 (`saveData.ts`), hobbies and qualifications are saved by
  name. Rule: state that the next weekly tick reads belongs into the save (a new module-level
  variable that the tick reads before it writes it needs an entry in its export/restore pair);
  `SAVE_VERSION` rises only for breaking changes (no sensible default, or data removed, renamed or
  changed in type or meaning; commit a new `test/stats/saveStructure/version-<n>.json` and a first
  sample); a compatible change keeps it: data that an older save lacks gets a default when it is
  restored, the structure file is updated and one more sample `test/stats/saves/version-<n>-<k>.json`
  is committed (older samples stay; the test restores every sample of the current version and runs
  4 weeks; missing structure files and samples are written by the tests); when in doubt prefer the
  default. The current game does not convert saves of a lower version: `src/view/oldVersions.ts`
  (pure) decides at the start (`main.tsx`): a lower version `n` leads to the old version of the game
  deployed under `/solarpunkcity/v<n>/` (service worker scope or `manifest.webmanifest` of the
  folder says it is available; offline a dialog with "Try again"; not deployed: the dialog of the
  unreadable save); in a folder (`BASE_PATH=/solarpunkcity/v<n>/ npm run build`, folder from
  `location.pathname`) only a save of its own version runs, otherwise the page returns to
  `/solarpunkcity/`; a closable notice tells that the city runs in an old version. The service
  worker of the current version excludes `<base>v<n>/` from its navigation fallback and does not
  call `cleanupOutdatedCaches`. The line `export const SAVE_VERSION = <n>;` keeps its form (the
  deployment reads it). Not saved: dev hook cheats, announcements not shown
  yet, positions of the figures, trails, camera. `test/stats/savedGame.test.ts` runs a city, saves,
  restores into fresh modules and compares every following week
- `src/view/loading.ts`, `src/view/ui/LoadingScreen.tsx` – loading screen (green `#336b2e`, name, progress bar,
  one text line; static markup of the same look inside `#root` of `index.html` until React takes over):
  pure `getLoadingPercent` (scene 20 %, buildings 20–90 % in proportion, residents 95 %, drawn 100 %) and
  `runInSlices` (slices of `SLICE_MS`, pause between them, cancellable). `Map.tsx` places the buildings
  in slices (pause = message of a `MessageChannel`, no `requestAnimationFrame`), draws the first picture
  itself (`setupScene` returns `startRendering`; the render loop starts only then), sets
  `window.__solarpunk` and calls `onLoaded` last; `App.tsx` pauses the weekly tick and keeps the HUD
  `inert` while `loading`, dialogs at the start come after it
- `test/weekCharacterization.test.ts` – snapshot of 100 weeks with seeded randomness; a refactoring
  must leave it unchanged, a rule change regenerates it in the same commit
- `src/engine/achievements.ts` – achieved resources and the unlock rule of building types (pure:
  `isUnlocked`, `getLockReason`); tracked by `game.ts`, `canBuild` rejects locked types
- `src/engine/menuOrder.ts` – fixed order of the building types per menu category (`MENU_ORDER`,
  `getCategoryOrder`, `sortByMenuOrder`); `getMenuRows` in `achievements.ts` lists unlocked rows
  first, then locked ones; `Menu.tsx` fixes the order while a list is open
- `src/engine/stocks.ts` – wood and planks per building (pure): `PlacedBuilding.stock` of finished storages,
  `addToStocks` (producer first, then placement order), `takeFromStocks` (nearest first),
  `relocateStock`, `trimStocks`; the game state holds the sum, what fits nowhere is a remainder
- `src/engine/stepDistance.ts`, `src/engine/transport.ts` – network distance in steps between buildings
  (shared by `population/reach.ts`, bounded, and transport, unbounded) and transport of goods (pure,
  not used yet): `getDelivery` (free up to 4 steps; on foot 8 steps/week, 2 units and 1 worker per
  trip), `getDeliveryBetween`, `getBestSource` (fewest worker-weeks per unit, shortest time, older
  building); the means of transport are the table `TRANSPORTS`
- `src/engine/railNetwork.ts` – rail networks (pure, cached per board version): finished `Track` and
  `RailBridge` tiles (a `Track` built on a river tile becomes a `RailBridge`, resolved in `game.ts`,
  no walking route) that touch form one network; stations on every 6th tile counted from the
  oldest tile and on every end (`getRailNetworks`, `getStations`, `isStation`)
- `src/engine/staffingOrder.ts` – the adjustable order in which building types get the workers that are
  left (pure): `DEFAULT_STAFFING_ORDER`, places (`getPlaceOf`), `moveUp`, `moveDown`, `moveToTop`,
  `isDefaultOrder`; `calculateDevelopment` walks through it and `game.ts` holds the state
- `src/engine/maintenance.ts` – maintenance of finished buildings (pure): 5 % of the construction labor per
  year (own and extensions) as `PlacedBuilding.maintenanceArrears`, worked off by free workers
  (`maintainBuildings`) directly before construction in `calculateDevelopment`; the condition
  (`getCondition`: 100 % up to one yearly need of arrears, then linear to 50 % at five;
  `getCityCondition` weighted by labor) is shown (panel, statistics, highlight `neglected`) and
  scales output, inputs and places (`getConditionFactor`, `scalePlaces`; storages, bike
  workshops, pylons and bridges are exempt) and the satisfaction of homes (`getConditionPenalty`)
- `src/population/railReach.ts`, `src/population/railAccess.ts` – rail reach of residents: pure rules
  (way over two stations, drivers, places, `assignSeats`) and the weekly `assignRail` (called by
  `staffRail` in `populationTick.ts` after the supermarkets); a seat adds `RAIL_FLAG` to the reach
  value (`withRail`, `getBaseReach`, `getAccessDistance` in `reach.ts`), so schools, leisure and
  food sources list places in rail reach after those on foot or by bike; seats are saved
- `src/engine/trains.ts` – freight trains (pure, not used by the orders yet): `getTrainCount` (one per 12
  tiles), `getStartableTrains` (energy), `getTrainDelivery` (three parts, times added then rounded
  up), `getSharedTrips`, `chooseTrainRoute` (fewest worker-weeks per unit, only if it beats direct)
- `src/view/3d/train.ts`, `src/view/3d/trainRun.ts`, `src/view/3d/TrainRenderer.ts` – trains on the map, a
  picture of the rail traffic (no effect on the rules): the model (pure: electric locomotive in timber
  and green with two wagons of the same length, an open freight wagon and a passenger wagon with
  windows, kinds freight, passenger and mixed; at most 1,000 triangles per train; `chooseWagons`: by
  goods and passengers on the network, with neither a mixed train without load), the helpers (pure:
  `getCarPlacements` puts the cars on the points of the body from `getTrainPoints`, `chooseTrains`: at
  most 20 on the map, those nearest to the camera, `getGoodsStations` reads `Trip.train`) and the
  renderer: the trains of every network with two stations are always simulated by `advanceTraffic`
  (`railTraffic.ts`) and drawn, all in one opaque and one glass mesh (at most 2 draw calls); the wagons
  follow what travels on the network but change only while a train stands at a station; a network
  with `missingEnergy` (`getRailReportAt`) is halted (drives to the next station and waits); `Map.tsx`
  calls `sync` after every tick and every board change and `setPassengers` every frame;
  `setTrainWagons`, `getTrainStats` in the dev hooks
- `src/view/3d/railLanes.ts` – lanes of double tracks (pure, cached per board version): trains drive on the right, 0.13 beside the center line; `getRailLanes` (a lane per ordered pair
  of neighbors, a turning loop of radius 0.45 at the end of a track, none for a single tile; lane
  `stop` = middle of the lane or loop), `getLanesOfTile`, `findLaneRoute` (shortest way along the
  lanes to the first lane on a station tile, never reversing)
- `src/view/3d/railTraffic.ts` – train traffic on the lanes (pure, module state, driven by
  `TrainRenderer.ts`): `advanceTraffic(seconds)` keeps `getTrainCount`
  trains per network, at `TRAIN_SPEED`, stopping `STATION_STOP` centered on the stopping point of every
  station lane it passes; destination = the station this train has not visited for the longest time;
  gap `TRAIN_GAP` 0.3; a branch tile and a turning loop hold one train, a branch is entered only with
  room for the whole train behind it; `WAIT_LIMIT` 30 s of waiting moves the train to a free stopping
  point; a changed board re-anchors the trains on their tiles; `haltNetwork`/`releaseNetwork`;
  `getTrafficTrains`, `getTrainPoints` read the state
- `src/view/3d/doubleTrack.ts`, `src/view/3d/track.ts`, `src/view/3d/TrackRenderer.ts` – the double track
  model (pure; all tracks of the map are one merged mesh built by `TrackRenderer.ts`, one draw call;
  `track.ts` keeps the center lines, rails and `getTrackShapes`): `getDoubleTrackLayout` lays rails, sleepers and green along the lanes
  of `railLanes.ts` (`getLaneShapes(mask)`: lane center lines by neighbor mask, two straight lanes
  without neighbors), a gravel area in the middle on tiles with four or more neighbors; stations
  (`getStationParts`) have a platform with a green roof on each outer side, one in the middle of the
  loop on an end tile, timber decks on a rail bridge; the deck and girders of a bridge cover both
  tracks; coarser rails keep every combination within 1,000 triangles, platforms, roofs and girders
  keep `MIN_CLEARANCE` (0.1) from every lane and stay inside the tile (`getClearance`,
  `getFootprint`). `getCarLayout(type, loaded)` in `train.ts` builds the freight wagon without load
- `src/view/walking/passengers.ts` – passengers on the trains, a picture (no effect on the rules, no
  additional figures): a figure of a resident with a seat (`Walker.rider`, from `getRailRiders` in the
  figure lists) takes the train in `planRoute` if the way over two stations is shorter than the way on
  foot (`planRail`, `RoutePoint.ride`); at the station it waits, boards the next train with passenger
  wagons that stands there, whichever way it goes (`TrainService`, set by `TrainRenderer.ts`), is not
  drawn while it rides and appears at the target station when that train stands there; without a train
  within `RIDE_WAIT` (30 s) it changes the station without one, a demolished track lets it continue on
  foot. `TrainRenderer.setPassengers` gets the stations where figures wait, so that the trains there
  get passenger wagons (`chooseTrainKind`: passenger and freight wagon with goods and passengers on the
  network, two passenger wagons without goods); `sendByTrain` and `getSettlerRide` in the dev hooks
- `src/engine/weather.ts` – weekly weather (pure): types, probabilities per season, seasonal curves,
  `getWeather(seed, week)` and the effective sun and wind factors
- `src/view/ui/App.tsx` – wires game tick (1 s interval), menu and map
- `src/view/ui/Map.tsx` – React component that wires the map modules below together and places models
- `src/engine/hexGeometry.ts` – `HEX_SIZE`, `hexToPixel`, `pixelToHex`, `tileKey`, `hexDistance`, hex
  corner polygon (pure: plain `{ x, z }` values, renderers build their own `Vector3`)
- `src/view/3d/groundColors.ts` – ground colors as RGB tuples, shared by `TileRenderer.ts` and the pure
  terrain modules
- `src/view/3d/TileRenderer.ts` – ground materials, hex tiles as thin instances (one base mesh per ground
  material), invisible pick plane
- `src/view/3d/SelectionRing.ts` – selection ring and pointer handler (hover, tap, touch rules)
- `src/view/3d/cameraPan.ts`, `src/view/3d/MapPointersInput.ts` – map gestures: pure math (pointer ray to the
  ground plane `TILE_TOP`, target shift that keeps the ground point under the pointer with a limit
  per event, twist angle, velocity and glide of 0.3 s) and the pointers input that replaces
  Babylon's default one in `sceneSetup.ts` (one finger or left button pans; right or middle
  button, Ctrl + left rotate and tilt; two fingers pinch, twist and tilt)
- `src/view/3d/sceneSetup.ts` – engine, scene, camera, light, skybox, background ground, render loop
- `src/view/devHooks.ts` – builds the DEV-only `window.__solarpunk` object used by e2e tests
- `src/view/3d/farms.ts`, `src/view/3d/apartment.ts`, `src/view/3d/farmGeometry.ts`, `src/view/3d/FarmRenderer.ts` – building
  models built from code (layout, geometry, instanced rendering)
- `src/view/3d/sawmill.ts` – layout of the sawmill model (pure parts, rendered by `FarmRenderer.ts`)
- `src/view/3d/batteryStorage.ts` – layout of the battery storage model (two rows of battery containers
  under a green roof with solar panels on timber posts, transformer, fence, pure parts rendered by
  `FarmRenderer.ts`)
- `src/view/3d/hydrogenPowerPlant.ts` – layout of the hydrogen power plant model (timber hall with green
  roof and solar panels, glass front with two rows of fuel cell cabinets, slim stack for the water
  vapor, pure parts rendered by `FarmRenderer.ts`)
- `src/view/3d/waterworks.ts` – layout of the waterworks model (timber pump house with green roof and solar
  panels, two round clarifier basins, intake pipe on the left side, gravel yard, pure parts
  rendered by `FarmRenderer.ts`)
- `src/view/3d/electrolyzer.ts` – layout of the electrolyzer model (flat timber hall with green roof and
  solar panels, two horizontal white hydrogen tanks, transformer, pure parts rendered by
  `FarmRenderer.ts`)
- `src/view/3d/hydrogenStorage.ts` – layout of the hydrogen storage model (two horizontal white pressure
  tanks on saddles, pipes, small timber control hut with green roof and solar panel, pure parts
  rendered by `FarmRenderer.ts`)
- `src/view/3d/steelworks.ts` – layout of the steelworks model (tall direct reduction shaft, timber arc
  furnace hall with green roof, solar panel and three electrodes, stack of steel slabs, pure parts
  rendered by `FarmRenderer.ts`)
- `src/view/3d/woodcutterModel.ts` – layout of the woodcutter model (open timber shelter, chopping block
  and a log stack, pure parts rendered by `FarmRenderer.ts`)
- `src/view/3d/bikeWorkshop.ts` – layout of the bike workshop model (timber workshop with green roof and
  two solar panels, open front with workbench and repair stand, roofed rack with four bikes, air
  pump post, pure parts rendered by `FarmRenderer.ts`)
- `src/view/3d/careCenter.ts` – layout of the care center model (small single-storey timber house with
  green roof and solar panels, glass door at the top of a wide ramp, sign with a heart, bench under a
  tree, roofed rack with two cargo bikes, pure parts rendered by `FarmRenderer.ts`; `addCareCenter`
  in the dev hooks)
- `src/view/3d/well.ts` – layout of the well model (round stone curb with a small timber and green roof,
  hand pump with a solar panel, water trough, pure parts rendered by `FarmRenderer.ts`)
- `src/view/3d/bridge.ts` – layout of the bridge model (slightly arched timber deck from bank to bank
  at walker height, railings on both sides, stone abutments; turned across the river by
  `getBridgeRotation`, pure parts rendered by `FarmRenderer.ts`; `addBridge` in the dev hooks)
- `src/view/3d/pylon.ts`, `src/view/3d/cables.ts`, `src/view/3d/CableRenderer.ts` – pylon model (slim timber mast
  with cross arm, insulators and a flower meadow, pure parts rendered by `FarmRenderer.ts`), the cables
  between finished pylons (pure: `getCables` leaves out a pair if a third pylon is closer to both,
  `getCableGeometry` merges the hanging tubes) and the renderer (one merged mesh, rebuilt by
  `Map.tsx` only when the finished pylons change; `addPylon`, `getCableStats` in the dev hooks); the
  ground cables (`getGroundCables`: one per finished conducting building touching a pylon, slanted
  from the cross arm into the ground, `groundCables` in the stats) are part of the same mesh
- `src/view/3d/networkTint.ts`, `src/view/3d/NetworkTintRenderer.ts` – while the pylon is selected the power
  networks (`getPreviewNetworks` in `powerNetwork.ts`, pylon construction sites count) are tinted, one
  color per network, colors repeat (pure `getNetworkTints`, one thin-instanced mesh with instance
  colors); the cables of a pylon under the ring come from `getPreviewCables` (`cables.ts`) and a second
  `CableRenderer` (`getNetworkTintStats`, `getCablePreviewStats` in the dev hooks); `Map.tsx` updates both
- `src/engine/powerSigns.ts`, `src/view/3d/PowerSignRenderer.ts` – signs for areas without a power
  connection: pure `getPowerSigns` (one building per network without power plant, charged storage
  and rooftop export, in which a building got no energy: the oldest; none before energy is achieved;
  `getPowerSignCenters` in `game.ts`) and the renderer (sprites of one sprite manager, always facing
  the camera, bigger when zoomed out, not pickable; `Map.tsx` updates it after every weekly tick,
  `getPowerSignStats` in the dev hooks)
- `src/view/3d/concretePlant.ts` – layout of the concrete plant model (timber hall with green roof and solar
  panels, long slanted electric rotary kiln, two silos, mixing tower, pure parts rendered by
  `FarmRenderer.ts`)
- `src/view/3d/mine.ts` – layout of the mine model (stepped reddish-brown open pit, conveyor belt with a
  head frame, heap of ore pellets, electric dump truck, pure parts rendered by `FarmRenderer.ts`)
- `src/view/3d/quarry.ts` – layout of the quarry model (stepped grey rock face, heaps of gravel and crushed
  stone, conveyor belt with a small shelter, electric excavator, pure parts rendered by
  `FarmRenderer.ts`)
- `src/view/3d/recyclingYard.ts` – layout of the recycling yard model (gravel yard, open timber hall with green
  roof and solar panels, electric crusher with a short conveyor belt, heaps of rubble and crushed stone,
  bay with rusty scrap, low timber walls; pure parts rendered by `FarmRenderer.ts`; `addRecyclingYard`
  in the dev hooks)
- `src/engine/forestStands.ts` – stands of a forest tile (pure): three stands per tile with the week of
  their cut, sapling and regrowth times, mature count and ecology; harvested by the woodcutter
  (`cutNearestStands`), cleared land regrows to forest in `board.ts` (`regrowClearedLand`)
- `src/engine/edgeNetwork.ts` – route search over the corners and edges of the hex tiles (pure, used by
  `walkers.ts` and `population/reach.ts`): corner and edge keys, walkable edges (land on one
  side, none inside a footprint),
  `findEdgeRoute`, `getNetworkDistances` and `addNetworkLink` (extension point for links); the
  graph is cached per board version. Bridges (`Bridge`, MOBILITY, hidden until the menu ticket,
  on a `River` tile with land on both banks, `isBridgeSite`, unlocked by planks) are not stored
  links: a finished bridge links its tile center to the corners on a land bank, derived from the
  board (a construction site adds none; a bridge tile is no land, demolition restores the river)
- `src/view/3d/barriers.ts`, `src/view/3d/BarrierRenderer.ts` – red-and-white barrier boards in front of
  the wing of a ground-floor facility under construction (picture only): pure `getBarrierLayout` (one
  shared model, 96 triangles) and `getBarrierPlacements` (from `getExtensionSites()`), the renderer
  shows them as instances, `Map.tsx` syncs them with the extension sites (`getBarriers` in the dev hooks)
- `src/view/3d/solarField.ts` – layout of the solar field model (three tilted panel rows on timber posts and
  an inverter box, pure parts, rendered by `FarmRenderer.ts`)
- `src/view/3d/communityGarden.ts` – layout of the community garden model (gravel path, four raised beds,
  flowers, rainwater barrel, pure parts rendered by `FarmRenderer.ts`) and its visitor spots
- `src/view/3d/playground.ts` – layout of the playground model (sand ground, slide, climbing frame,
  seesaw, roundabout, bench, tree, pure parts rendered by `FarmRenderer.ts`) and its visitor spots
- `src/view/3d/retroArcade.ts` – layout of the retro arcade model (timber building with green roof and solar
  panels, glass front, arcade cabinets, glowing "ARCADE" sign; the `glow` parts become a third,
  emissive mesh in `FarmRenderer.ts`) and its visitor spots
- `src/view/3d/concertHall.ts` – layout of the concert hall model (timber hall with arched glass windows,
  green roof with solar panels, entrance with canopy, pure parts rendered by `FarmRenderer.ts`) and
  its six visitor spots
- `src/view/3d/club.ts` – layout of the club model (dark timber building with green roof and solar panels,
  glass entrance, colorful emissive light strips, glowing "CLUB" sign; the `glow` parts become a
  third, emissive mesh in `FarmRenderer.ts`) and its six visitor spots
- `src/view/3d/musicSchool.ts` – layout of the music school model (small timber building with green roof
  and solar panels, glass front with a piano and music stands behind it, music note sign, forecourt
  with a bench, pure parts rendered by `FarmRenderer.ts`) and its four visitor spots
- `src/view/3d/school.ts` – layout of the school model (timber schoolhouse with green roof, solar panels,
  bell turret, windows, door and a schoolyard with tree, bench, swing and sandbox, pure parts
  rendered by `FarmRenderer.ts`)
- `src/view/3d/largeSchool.ts` – layout of the large school campus on seven tiles (main building and two
  wings with green roofs and solar panels, sports field with two goals, schoolyard; pure parts
  rendered by `FarmRenderer.ts`)
- `src/view/3d/sportsField.ts` – layout of the sports field on seven tiles (grass pitch with lines and two
  goals, running track, timber grandstand, changing hut with solar panels, trees; pure parts
  rendered by `FarmRenderer.ts`) and its eight visitor spots on the pitch
- `src/view/3d/pumpedStorage.ts` – layout of the pumped storage plant model on seven tiles (lower basin with
  water, timber powerhouse with green roof and solar panels, penstock climbing towards the mountain
  edge, pure parts rendered by `FarmRenderer.ts`)
- `src/view/3d/geothermalPowerPlant.ts` – layout of the geothermal power plant model on seven tiles (timber
  turbine hall with green roof and solar panels, two well heads with insulated pipes, row of dry
  coolers with fans, transformer, gravel yard with trees and shrubs; static, no rig, no steam;
  pure parts rendered by `FarmRenderer.ts`; `showGeothermalPowerPlant` in the dev hooks)
- `src/view/3d/highRise.ts` – layout of the high-rise model on seven tiles (green tower of 15 floors, 1.5 wide
  and 4.5 high, rising from a ground floor with one wing per outer tile; planted balconies, terraces,
  green roofs, paths, lawn, bike racks, rain garden; at most 4,000 triangles, the rest is for the
  fronts of the facilities; pure parts rendered by `FarmRenderer.ts`)
- `src/view/3d/skyscraper.ts` – layout of the skyscraper model on seven tiles (green tower of 50 floors,
  15 high, in three sections that narrow in two steps with planted terraces, planted balconies,
  solar panels on the upper facade, roof garden, on the ground floor of the high-rise
  (`getGroundFloorParts`); at most 4,000 triangles; pure parts rendered by `FarmRenderer.ts`)
- `src/view/3d/residentialTower.ts` – layout of the residential tower model on three tiles (slim concrete
  tower of 9 floors, 1.1 wide and 2.7 high, timber window frames, planted balconies, green roof with
  solar panels, one low wing per tile, paths, trees, bike racks; at most 1,800 triangles, the rest is for
  the fronts of the facilities; the origin is the corner shared by the three tiles and the model
  turns by half a circle for "up", `getResidentialTowerRotation`; pure parts rendered by
  `FarmRenderer.ts`, placed by `placeBuilding.ts`; `addResidentialTower` in the dev hooks;
  the fronts of the ground-floor facilities are the high-rise fronts scaled by 0.75, one
  wall-relative template per facility type (`getTowerFrontLayout`), instanced on the wing of
  `PlacedBuilding.tile` (`getTowerFrontPlacement`, `FarmModel.setFronts`, `getModelFronts` in the
  dev hooks); visitors stand in front of the wing (`getTowerVisitorSpots`, `VisitSite.spotSet`))
- `src/view/3d/verticalFarm.ts` – layout of the vertical farm model on seven tiles (glass block of 10
  floors, 3 high, one hex prism per tile in a timber frame, plant racks under pink-white `glowPink`
  light strips behind the glass, flat roof with solar panels and planting, green strip, entrance,
  loading gate with crates, water tank; static, pure parts rendered by `FarmRenderer.ts`)
- `src/view/3d/stadiumModel.ts` – layout of the stadium model on 19 tiles (arena with stands, roof with
  light strip, solar facade, forecourt, pure parts rendered by `FarmRenderer.ts`), the two skins of
  the field (`pitch` in match weeks, `stage` in concert weeks; one template each, instance groups
  switched by `Map.tsx` after every tick) and its visitor spots for players, musicians and audience
- `src/view/3d/lod.ts`, `src/view/3d/farModel.ts` – level of detail of the building models (pure): `LOD_FAR` /
  `LOD_NEAR` (shared with the forest), `isFarLevel`, and `getFarParts`, which derives the far model
  (one opaque mesh) from the layout parts; `FarmRenderer.ts` (`addLod`) switches the instances
- `src/view/3d/windTurbine.ts`, `src/view/3d/WindTurbineRenderer.ts` – wind turbine model (pure layout, wind
  direction, rotor angle and matrix) and its rotor as one thin-instanced mesh turning in real time
  (tower and rotor templates come from `FarmRenderer.ts`)
- `src/view/3d/largeWindTurbine.ts` – layout of the large wind turbine model (slim white tower tapering
  upwards on a round concrete foundation, nacelle, three long blades; hub height 3.9, rotor radius
  1.65, 18 rpm; pure parts rendered by `FarmRenderer.ts`, the rotor turned by
  `WindTurbineRenderer.ts` with its own `RotorOptions`; `showLargeWindTurbine` in the dev hooks)
- `src/view/3d/offshoreWindTurbine.ts`, `src/view/3d/seaCables.ts` – layout of the offshore wind turbine
  model (yellow foundation in the water, slim white tower, nacelle, three blades; hub height 5, rotor
  radius 2.8, 8 rpm; no ground tile at sea in `placeBuilding.ts`; rotor turned by
  `WindTurbineRenderer.ts`; `addOffshoreWindTurbine` in the dev hooks) and its sea cables (pure
  `getSeaCables`: turbine–turbine and turbine–pylon pairs within the reach of `powerNetwork.ts`, each
  once, without a pair that a closer third node connects; `getPreviewSeaCables`, `getSeaCablePoints`:
  below the water, on the land along the beach), drawn by two more `CableRenderer`s with their own
  points (`getSeaCableStats`, `getSeaCablePreviewStats`; the pylon and the turbine in the build menu
  show the preview and the network tint)
- `src/view/3d/woodStorage.ts`, `src/view/3d/WoodStorageRenderer.ts` – log yard model of the wood storage (pure
  log layout and geometry, instanced rendering)
- `src/view/3d/forest.ts`, `src/view/3d/ForestRenderer.ts` – procedural forest with thin instances
- `src/view/3d/forestFloor.ts` – pure pixel generator of the forest floor texture
- `src/population/residents.ts` – residents as data (pure): `Resident`, `Roster` with stable IDs, names and
  colors, hobbies and the hobby pool, `Qualification`
- `src/view/walking/walkability.ts` – where settlers may walk (pure): `isWalkable` (forest tiles only),
  settlement belt, hike area (destinations only; routes come from `edgeNetwork.ts`)
- `src/view/walking/walkers.ts` – the walking figures (pure): `Walker`, movement, jobs and activities, tasks,
  visits, random walks and hikes. Settlers walk along the hex edges: a route (`Walker.path`) is a
  straight leg to the start corner, the corners of `findEdgeRoute`, then a straight leg to the target
  (tile center or visitor spot). Every completed corner-to-corner edge is pushed as an edge key to
  `Walker.edges` (drained by `drainEdges`, passed on by `SettlerRenderer.setEdgeListener`; the legs
  into and out of a tile are not reported). A walker without a route (`blocked`) waits until the
  board changes; `getStandingTile` is the tile that contains its position
- Carriers (a picture of the trips of `orders.ts`, no effect on the rules): `getCarrierTrips()` lists
  the trips under way (stable `key`, material, receiver kind, footprints, `bike` for a depot's cargo
  bike, `loaded`); `SettlerRenderer.assignWork` (5th argument, passed by `Map.tsx`) binds one free
  resident to each trip with `assignTasks` (trips before workplaces), `startCarry` in `walkers.ts`
  (finishes the way to the next corner first; leg "out" with a crate, "back" without) gives the
  activity "Carries planks to the construction site" and the occupation "Carrier"; crates and cargo
  bikes are two more parts of the shared accessory mesh (`settlerAccessories.ts`, no extra draw call)
- `src/population/figureChoice.ts` – which residents get a figure (pure `chooseFigures`, starts from the
  homes, not from the residents): all up to `MAX_FIGURES` (1,000), above that the selected resident, up
  to `NEAR_SELECTED` (200) nearest to it, figures in view stay, the rest from the homes nearest to the
  camera target; `chooseFigureResidents` (`populationTick.ts`, `game.ts`) feeds it with the homes.
  `GameState` has no list of all residents: the view asks `getResident(id)`, `getOccupants(home)`,
  `getFamilyOf(id)` and the figures; `getFigureLists(ids)` makes the weekly lists for the map (work,
  school, leisure, homes, bikes) for the figures only; `getResidents()` is for tests and dev hooks.
  `src/view/walking/figureChoice.ts` has the trail areas around the figures (`getFigureAreas`)
- `src/population/ageProfile.ts` – age bands, life stages and toddlers in one pass (pure `getAgeProfile`);
  `GameState` carries them (`ageBands`, `lifeStageCounts`, `toddlers`), `statisticsStore.ts` records them
- `SettlerRenderer.ts` shows the residents it is given (`sync`) or those of its `FigureSource` (`resync`,
  once a second and on selection above `MAX_FIGURES`; `setView` gets the camera target and an in-view
  check from `Map.tsx`) and asks the source for the lists of new figures
- `src/view/3d/SettlerRenderer.ts` – holds the walkers and plays back what the rules decided (work slots,
  leisure assignments); their pawns as two thin-instance meshes (benchmark:
  `e2e/settlerBenchmark.spec.ts`)
- `src/view/walking/trails.ts` – wear trails (pure view state, `createTrails`): +1 wear per completed edge
  reported by the walkers, half-life 120 s of the walker clock, levels none/narrow/wide with
  hysteresis, a version that rises only when a level changes; owned and fed by `SettlerRenderer.ts`
  (`getTrails`, `getTrailVersion`, exposed by `devHooks.ts`)
- `src/view/3d/trailGeometry.ts`, `src/view/3d/TrailRenderer.ts` – worn trails on the map: pure geometry
  (`getTrailGeometry`: straight piece per edge without the tangent length at both ends, arc on the
  rounded corner of the shared tile where two edges meet, level of the lower edge, round cap at
  ends without an arc of their own level; `getTrailMesh` merges them, widths 0.08 / 0.18 / 0.25)
  and the renderer (one merged mesh per level, colors in `groundColors.ts`); `Map.tsx` rebuilds
  the meshes when the trails version changes, at most once per second
- `src/stats/highlight.ts`, `src/view/3d/HighlightRenderer.ts`, `src/view/3d/highlightPulse.ts`,
  `src/view/ui/HighlightChip.tsx` – "Show on map": a highlight query (`evaluateHighlight`, pure:
  centers in placement order and the reason) is evaluated against the state after every weekly
  tick; `App.tsx` holds the marking (chip with counter, arrows, ✕, "Done ✓" for 3 s), `Map.tsx`
  passes the centers to the renderer (one thin-instanced red rounded hex mesh, opacity pulsing
  35–60 % in the render loop, static with `prefers-reduced-motion`; `getHighlightStats` in the dev hooks)
- `src/view/walking/visits.ts` – visible leisure visits (pure): `VISIT_SPOTS` per building type (a new leisure
  building only adds a row), `assignVisits` gives a free spot only at the site the weekly leisure
  allocation assigned (`getLeisureAssignments()` in `game.ts`); timers and walking live in
  `walkers.ts` / `SettlerRenderer.ts`
- `src/population/lifeStages.ts` – life stages (`getLifeStage`: Child, Adult, Retired) and age-dependent
  mortality from 65 on (reproducible draw per resident ID and birthday, certain death at 120),
  used by `calculateWeek` (pure)
- `src/population/families.ts` – births in homes (`BIRTH_SHARE`, `findBirthHome`: oldest home with a free
  place and two adults) and the leaving units on hunger (`getLeavers`: retirees, adults, then
  whole families); `Resident.parentIds` stores the parent–child links (pure)
- `src/population/reach.ts` – the network reach (pure): `WALK_REACH` (8) and `BIKE_REACH` (16) in steps
  (edge lengths); `getReachDistance(home, center, radius)` is the shortest number of walkable edges
  between the outer boundaries of the home and the target footprint plus 2 (Infinity if unreachable),
  `getForestDistance` the same to the nearest forest tile; searches are bounded by `BIKE_REACH` and
  cached per home and network version. Leisure offers, local food, school catchment, nature
  watching, the bike workshop catchment and the bike reach all use it, none uses the hex distance
- `src/population/schools.ts` – school rules (pure): catchment (the child's reach: `BIKE_REACH` with bike reach, otherwise `WALK_REACH`), teachers and places,
  enrollments with waitlist (`updateEnrollments`), grades, qualifications and the school status;
  staffed and ticked by `populationTick.ts` (`staffSchools`, `ageResidents`); the `School` type and its
  `EDUCATION` category are `hidden` until the menu ticket
- `src/population/meals.ts` – who eats where (pure, not used by the weekly tick yet): `planMeals` gives
  every home, oldest first, its food from its camp and farms in reach, supermarkets in reach, the
  remainder, then any source with a route (steps 1 and 2 for all homes before step 3); returns food
  taken per source, demand per supermarket, unfed demand per home; `getMealLeavers` applies
  `getLeavers` (with its `only` set) to the residents of homes with unfed demand
- `src/population/leisure.ts` – leisure access (pure): offers per hobby measured over the edge network
  (`reach.ts`; community garden with capacity, nature watching by the nearest forest tile)
  and `updateLeisure`, evaluated once per weekly tick by `populationTick.ts`; `satisfaction.ts` turns it
  into the leisure factor and the 50 % cap (`leisureCap`) when nobody has access
- `src/population/mobility.ts` – bike reach (pure): age bounds, `getReach` per resident (`BIKE_REACH` or `WALK_REACH`)
  from the staffed bike workshops; used by `leisure.ts`, `groceries.ts` and `populationTick.ts`
  (the workshop is hidden from the build menu until the UI ticket)
- `src/population/stadium.ts` – stadium event schedule (pure): `getStadiumEvent` (even weeks match, odd weeks
  concert), capacity and the 2-week access window (`hasEventAccess`); applied in `leisure.ts`
- `src/view/ui/chartMath.ts`, `src/view/ui/StatisticsView.tsx` – statistics view (button left of the satisfaction
  badge): pure chart math (scales, paths, bar lengths, tooltip texts) and the SVG charts of the
  population/satisfaction history and the age bars, read from `statisticsStore.ts`
- `src/stats/overview.ts`, `src/view/ui/overviewFormat.ts` – the nine tiles of the statistics overview (value,
  trend, status) and their texts and status icons (pure); `StatisticsView.tsx` opens on the
  overview, four tiles lead to detail pages
- `src/view/ui/SettlerProfile.tsx` – card of the selected settler (name, age, activity); selection by
  resident ID lives in `App.tsx`, hit testing (`pick`) and the marker in `SettlerRenderer.ts`
  (only on taps outside build mode; the figures stay out of ground picking)
- `src/view/3d/bicycle.ts` – layout and geometry of the bicycle of a cycling settler (pure: two flat ring
  wheels, frame, handlebar and saddle in one dark flat-shaded mesh, ≤ 150 triangles, pawn lift and
  bob while cycling); `SettlerRenderer.ts` draws one per `Walker.cycling` as a thin-instanced mesh
  (`window.__solarpunk.setSettlerCycling` sets it for tests)
- `src/view/3d/settlerPreview.ts`, `src/view/3d/SettlerPreviewRenderer.ts` – live follow camera in the settler
  profile: pure camera math (position behind the figure, yaw smoothing, canvas size cap) and the
  Babylon part (second engine view of the same scene, rendered every second frame; the engine's
  `_renderViews` is wrapped while a preview exists so that the map still renders after it). The
  selection marker has its own layer (`MARKER_LAYER_MASK`) that the preview camera leaves out;
  `Map.tsx` exposes `attachSettlerPreview(canvas, id)`, `SettlerProfile.tsx` calls it in an effect
- `src/view/ui/Menu.tsx` – build menu: bottom category bar on desktop, upper-left menu on phones
- `public/` – icons, skybox; referenced by relative paths

Game state currently lives in module-level variables in `board.ts`, `game.ts`,
`populationTick.ts`, `productionTick.ts` and `statisticsStore.ts`.

The layer order engine ← population ← game ← stats ← view is enforced by ESLint
(`no-restricted-imports` per folder in `eslint.config.js`: a layer must not import a higher one;
`view/` and `main.tsx` may import everything) and `test/sourceLayout.test.ts` fails if `src/`
holds anything but `main.tsx`, `global.d.ts` and the five layer folders.

Layers: game engine (board,
definitions, resources, `game.ts`, `productionTick.ts`), population (`residents.ts`,
`populationTick.ts`, schools, leisure, families, walkability, walkers, visits), statistics
(`statisticsStore.ts`, `statistics.ts`) and view (renderers, model layouts, React). Rules decide,
the view only plays back: the weekly tick assigns work and leisure sites, the figures walk there.

## Conventions

- File names must not differ only in casing (enforced by ESLint).
- Lowercase modules in `src/` are pure: ESLint (`no-restricted-imports` in `eslint.config.js`)
  rejects imports of `@babylonjs/*`, `react`, `react-*` and of uppercase (rendering) modules;
  only `sceneSetup.ts`, `placeBuilding.ts`, `devHooks.ts` and `i18n.ts` are exempt.
- Hex math uses axial coordinates; a tile is on the board iff
  `-GRID_RADIUS <= r <= GRID_RADIUS`, `qMin <= q <= qMax` and `sMin <= s <= sMax` with
  `s = -q - r` (`isOnBoard`, bounds from `getBoardBounds()`; start bounds ±`GRID_RADIUS`, the
  board grows by `EXPANSION_STEP` per edge, see `board.ts`).
- The project language is English: code, comments, test names, commit messages, pull request
  descriptions, issues and documentation are all written in English.
- Use `type` imports (`verbatimModuleSyntax` is on).
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `chore:` …).
- Work on a branch and open a pull request against `main`; never push to `main` directly.
- 3D models are built from code; there are no `.glb` files, do not add any.
- Model budget:
  - at most 1,000 triangles per footprint tile (size 1: 1,000, size 7: 7,000, size 19: 19,000)
  - geometry is created once per building type and reused for every placement (instances or
    thin instances)
  - at most 3 draw calls per building type (e.g. opaque, transparent, one special material)
- Settler behavior (walks, hikes, visits, home trips, school, work, bikes, trails, number of
  figures) is tested in unit tests (`test/view/3d/SettlerRenderer.test.ts`, `test/view/walking/`),
  which need no browser. E2e tests about settlers cover only tapping, the camera preview, drawing
  and the profile card (`e2e/settlerProfile.spec.ts` opens it with `selectSettler`).
- A failing e2e test is answered by making the test more robust, also when the failure looks
  unrelated to the change (the specs share one random, real-time game): wait for the state the
  test needs (`expect.poll` / `toPass` on `window.__solarpunk` or the DOM) instead of fixed
  timeouts, set up the situation explicitly (e.g. pick a settler that is in the needed state)
  instead of relying on timing, weather or the walk of a figure, and do not loosen the assertion
  so far that it no longer checks the behavior. Check the fix with
  `npm run test:e2e -- <spec> --repeat-each=5`. Change the game code only if the test reveals a
  real bug.
- Codex reads the same instructions and skills: `AGENTS.md` is a symlink to `CLAUDE.md` and
  `.agents/skills` a symlink to `.claude/skills`. Edit the originals and keep the symlinks; keep
  skills free of tool names specific to one agent.

## Agent workflow

Tickets become pull requests and land on `main` without manual steps; the repository owner steps
in only when the agents give up or the owner reviews on their own.

1. `/grill-ticket` (local) specifies a ticket and creates the issue with label `ready`. A ticket
   that waits for others gets `planned` instead and GitHub "blocked by" relationships to them;
   when a pull request merged into `main` closes its last open blocker,
   `.github/workflows/promote-dependents.yaml` replaces `planned` with `ready`. To check a closed
   issue by hand: `gh workflow run promote-dependents.yaml -f issue=<n>`.
2. `.github/workflows/implement.yaml` (Sonnet) implements it on `agent/issue-<n>` and opens a
   pull request labeled `agent-pr`.
3. After each Build, `.github/workflows/agent-review.yaml` (Opus) reviews it. `review:changes`
   sends it back to step 2 (at most 3 times). `review:approved` enables auto-merge (rebase): the
   pull request lands on `main` once `build` and `agent-review` pass; if auto-merge cannot be
   enabled, the owner is asked to review. `review:max-rounds` requests a review from the owner.
   `agent-blocked` means an agent gave up and a human must take over.
   A comment on the pull request announces each run that addresses a review (agent or owner,
   step 4) as soon as it starts, and likewise each Opus review.
   A verdict on a commit that was replaced during the review is dropped (the new commit's build
   starts the next review); an approved pull request whose current commit lacks the approval is
   reviewed again like after a rebase (`review:rebase`), unless the owner requested changes.
   An implementation agent that stops without a commit and without a reason is started once more
   (label `agent-retry`) before it gets `agent-blocked`.
4. A "changes requested" review by the owner on an agent pull request starts `implement.yaml`
   again: it addresses that review (which wins over agent reviews) and pushes. The label
   `review:owner` keeps the Opus review out from then on; Agent Review requests the owner's
   review once the build passes. This does not count as a review round.
   In both cases a branch that is behind `main` is first rebased onto it by the agent, which
   also resolves conflicts; the workflow then force-pushes with lease. A ruleset allows force
   pushes only on `agent/**` branches (admins bypass it).
5. GitHub runs no `pull_request` or `pull_request_review` workflows while a pull request has
   merge conflicts, so `.github/workflows/agent-sync.yaml` starts `implement.yaml` itself (input
   `pr`) after every push to `main`, after every Build and every 30 minutes, in this order: for
   an open "changes requested" review of the owner on the current commit, for a pull request with
   the `agent-review` approval that is behind or conflicts with `main` (auto-merge waits for it),
   and for `review:changes` on a conflicting pull request; oldest pull request first within each
   group. Other pull requests stay behind `main` until they are approved or addressed. Owner
   change requests always start; approved pull requests land one after the other (only the oldest
   starts, and only while no approved pull request with auto-merge is up to date with `main`),
   regardless of capacity; `review:changes` pull requests start only while fewer than 2 Build or
   Agent Implement runs of agent pull requests are queued or running (`MAX_ACTIVE`). A new push
   to a pull request cancels its outdated build. A rebase without conflicts is done by a script and
   keeps the `agent-review` approval; conflicts are resolved by the agent, except those in
   `CLAUDE.md` (which agents must not touch there): git's union driver keeps both sides, and a
   pull request whose only conflicts are there is rebased by the script. A comment on the pull
   request announces the rebase as soon as it starts. After that, an approved pull request gets
   `review:rebase` and is reviewed again by Opus (not a new round), and one under owner review
   goes back to the owner once the build passes. A failed build of a pull
   request labeled `review:owner`, `review:rebase` or `review:approved` is sent back to
   `implement.yaml` without counting a round, and so is any build whose only failures are e2e
   tests or the e2e coverage (the job "Lint, build and unit tests" passed); after 3 failed builds
   in a row it gets `agent-blocked`. To start it by hand:
   `gh workflow run implement.yaml -f pr=<n>` (add `-f review=<id>` for an owner review).
6. Merging into `main` requires the commit status `agent-review` (ruleset). For `agent-pr` pull
   requests it is set by Agent Review (success on approval) or by an approving review of the owner
   (`.github/workflows/agent-review-gate.yaml`); a "changes requested" review of the owner sets it
   back to pending, so an enabled auto-merge waits; every new commit resets it to pending, except a
   rebase without conflicts. All other pull requests pass immediately.

Agents run as the GitHub App from `AGENT_APP_ID` / `AGENT_APP_PRIVATE_KEY` so their pushes,
pull requests and labels trigger the next workflow. They must not change files in `.github/` or
`.claude/`, and not `CLAUDE.md` while fixing an open pull request (claude-code-action resets these
files to `main` there); `implement.yaml` rejects such commits. `claude-code-action` is pinned to
a commit in the agent workflows, and `implement.yaml` sets `restrict_untrusted_prs: "false"`,
because the action cannot confirm the App's write access and would otherwise deny lint, build
and tests on pull request events.
