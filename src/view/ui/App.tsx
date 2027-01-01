import "beercss/dist/cdn/beer.min.css";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FC,
} from "react";
import { hasEnergyReport } from "../../engine/homeEnergy";
import { getConstructionLabel, getExtensionLabels } from "../3d/progressLabels";
import { Map } from "./Map";
import { BuildBar, PhoneBuild } from "./Menu";
import {
  getBuildingFootprint,
  getConstructionSites,
  getExtensionSites,
  getPlacedFootprint,
  getPlacedBuilding,
  type HexCoordinates,
  type Orientation,
  type PlacedBuilding,
} from "../../engine/board";
import {
  BuildingDefinition,
  type BuildingCategory,
  type BuildingType,
} from "../../engine/gameDefinitions";
import {
  build,
  calculateWeek,
  canBuild,
  canDemolish,
  demolish,
  getAchieved,
  isAudienceReached,
  getDemolitionPreview,
  getBuildingReport,
  getForestReport,
  getDepotReportAt,
  getNextDeliveryTo,
  getPlantSupplyAt,
  getYardReport,
  getSchoolReport,
  getSupermarketReport,
  getConstructionReport,
  getSiteReport,
  getExtensionTarget,
  getFieldEfficiency,
  getFamilyOf,
  getHome,
  getHomeRailReach,
  getLongestWayToWork,
  getPassengerReportAt,
  getWorkOf,
  getBuildingNetwork,
  isConnectedToLand,
  getHomeEnergyReport,
  getNeighborhoodReport,
  getNoisePenaltyOfHome,
  getOccupants,
  getPlacementObstacle,
  getPopulationVersion,
  getResident,
  getResidentSchoolStatus,
  getCareStatus,
  getCareReport,
  getDaycareReport,
  getDaycareStatus,
  getState,
  getEnergyStorage,
  getPowerSignCenters,
  getStoredWood,
  getWorkNoisePenaltyAt,
  getWorkSlots,
  takeAnnouncements,
  takeCompletedBuildings,
  type Announcement,
  type PlacementObstacle,
} from "../../game/game";
import { tileKey } from "../../engine/hexGeometry";
import type { Resources } from "../../engine/resources";
import { PlacementDialog } from "./PlacementDialog";
import { getStatistics, recordStatistics } from "../../stats/statisticsStore";
import { SAVE_VERSION } from "../../stats/savedGame";
import {
  guardStep,
  subscribeErrors,
  throwIfRenderFailing,
  type ReportedError,
} from "../errorGuard";
import {
  evaluateHighlight,
  followHighlight,
  stepIndex,
  type HighlightQuery,
  type HighlightReason,
} from "../../stats/highlight";
import { HighlightChip } from "./HighlightChip";
import { AchievementDialog } from "./AchievementDialog";
import type { Activity } from "../walking/walkers";
import type { WorkSlot } from "../../engine/tasks";
import { BuildingDetailsPanel } from "./BuildingDetailsPanel";
import { BuildingInfo } from "./BuildingInfo";
import { RailSection } from "./RailSection";
import { getRailReportAt } from "../../engine/orders";
import type { NetworkSummary } from "../../engine/railNetwork";
import { SettlerProfile } from "./SettlerProfile";
import { SatisfactionBadge } from "./SatisfactionBadge";
import { StatisticsView } from "./StatisticsView";
import { StatusBar } from "./StatusBar";
import { createSave } from "../../stats/savedGame";
import { deliverFile, downloadFile, getExportContent } from "../cityExport";
import { LoadingScreen } from "./LoadingScreen";
import {
  ExportNotice,
  OtherWindowDialog,
  OldVersionNotice,
  SaveDialog,
  SaveNotice,
  ErrorNotice,
  type UnreadableSave,
} from "./SaveDialog";
import { closeNotice } from "../oldVersions";
import { isSaveWeek, saveCity } from "../autosave";
import {
  OWNER_KEY,
  WINDOW_ID,
  isOwner,
  readSave,
  removeSave,
} from "../saveStorage";

const desktopQuery = "(min-width: 600px) and (min-height: 500px)";

// how long "Done ✓" stays after the last marked building is resolved
const DONE_MS = 3000;

// a blocked tap this soon after a placement on its footprint is the second tap
// of a double click
const DOUBLE_TAP_MS = 1000;

type Marking = {
  query: HighlightQuery;
  centers: HexCoordinates[];
  reason: HighlightReason;
  resource?: keyof Resources;
  index: number;
};

// true on desktop: the build menu is a bottom bar, otherwise a menu at the top left
const useDesktop = () =>
  useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(desktopQuery);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(desktopQuery).matches,
  );

// what the residents of a finished home reach by train and their longest way
// to work; undefined for other buildings and if the rails play no role
function getHomeRail(placed: PlacedBuilding) {
  if (placed.building.resident === 0 || getConstructionReport(placed.center)) {
    return undefined;
  }
  const occupants = getOccupants(placed);
  const reach = getHomeRailReach(placed, occupants);
  const longest = getLongestWayToWork(occupants.map(({ id }) => id));
  const rail = reach.schools + reach.leisure + reach.shops + reach.riders > 0;
  return rail || longest?.way.means === "train"
    ? { reach, residents: occupants.length, longest }
    : undefined;
}

export const App: FC<{
  // the city of a save was restored (otherwise a new city starts)
  savedCity?: boolean;
  unreadableSave?: UnreadableSave;
  // the version of the folder this old version runs in, until its notice is closed
  oldVersion?: number;
}> = ({ savedCity = false, unreadableSave, oldVersion }) => {
  const [state, setState] = useState(getState);
  // the loading screen covers the game until the first picture is drawn; the
  // percentage never moves backwards
  const [loading, setLoading] = useState(true);
  const [loadingPercent, setLoadingPercent] = useState(0);
  const showLoadingPercent = useCallback(
    (percent: number) => setLoadingPercent((last) => Math.max(last, percent)),
    [],
  );
  const finishLoading = useCallback(() => setLoading(false), []);
  const [oldNotice, setOldNotice] = useState(oldVersion !== undefined);
  const [statisticsOpen, setStatisticsOpen] = useState(false);
  // the marked buildings; `index` is the one the camera was moved to last
  const [marking, setMarking] = useState<Marking | undefined>();
  // the signs of the areas without a power connection, after every weekly tick
  const powerSigns = useMemo(getPowerSignCenters, [state.week]);
  // wall clock start of this run, for the session time
  const [sessionStart] = useState(() => Date.now());

  const mapRef = useRef<{
    addBuilding: (
      coords: HexCoordinates,
      type: BuildingType,
      underConstruction?: boolean,
      orientation?: Orientation,
    ) => void;
    setProgress: (center: HexCoordinates, percent: number) => void;
    syncExtensions: () => void;
    focusTile: (center: HexCoordinates) => void;
    getSettlerActivity: (id: number) => Activity | undefined;
    getSettlerOccupation: (id: number) => string | undefined;
    assignWeek: (slots: WorkSlot[]) => void;
    refreshHomes: () => void;
    isSettlerHomeUnreachable: (id: number) => boolean | undefined;
    attachSettlerPreview: (canvas: HTMLCanvasElement, id: number) => () => void;
  } | null>(null);

  // achievements waiting to be announced; the first one is shown, the game
  // is paused meanwhile
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  // a save that does not fit this version: the game waits for a new city
  const saveDialogOpen = unreadableSave !== undefined;
  // another window owns the save: this one stops until "Continue here"
  const [otherWindow, setOtherWindow] = useState(false);
  const paused =
    loading || announcements.length > 0 || saveDialogOpen || otherWindow;
  const closeAnnouncement = useCallback(
    () => setAnnouncements((list) => list.slice(1)),
    [],
  );

  throwIfRenderFailing();
  // saving is off while the unreadable save waits for the player's decision
  // and after the new city was chosen (the page unload must not write the old
  // city back)
  const savingRef = useRef(unreadableSave === undefined);
  // the notice that saving failed appears once per session
  const saveNoticeShownRef = useRef(false);
  const [saveFailure, setSaveFailure] = useState<string | undefined>();
  // the first unexpected error of the session (later ones show no second notice)
  const [errorNotice, setErrorNotice] = useState<ReportedError | undefined>();
  const noticeShownRef = useRef(false);
  useEffect(
    () =>
      subscribeErrors((error) => {
        if (!noticeShownRef.current) {
          noticeShownRef.current = true;
          setErrorNotice(error);
        }
      }),
    [],
  );
  const save = useCallback(() => {
    if (!savingRef.current) return;
    if (!isOwner()) {
      savingRef.current = false;
      setOtherWindow(true);
      return;
    }
    const result = saveCity();
    if (!result.ok && !saveNoticeShownRef.current) {
      saveNoticeShownRef.current = true;
      setSaveFailure(result.reason);
    }
  }, []);
  const [exportFailure, setExportFailure] = useState<string | undefined>();
  // hands the city over as a file; share is called in the click itself
  const exportCity = useCallback(() => {
    const content = getExportContent(createSave, readSave);
    if (!content.ok) {
      setExportFailure(content.reason);
      return;
    }
    setExportFailure(undefined);
    const file = new File([content.text], content.name, {
      type: "text/plain",
    });
    void deliverFile(file, {
      navigator,
      isTouch: window.matchMedia("(pointer: coarse)").matches,
      download: downloadFile,
    });
  }, []);
  const startNewCity = useCallback(() => {
    savingRef.current = false;
    removeSave();
    window.location.reload();
  }, []);
  // the storage event comes from the other windows when one claims the save
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === OWNER_KEY && event.newValue !== WINDOW_ID) {
        savingRef.current = false;
        setOtherWindow(true);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", save);
    };
  }, [save]);

  // the founding state is week 0 of the statistics; a restored game brings its
  // history along
  useEffect(() => {
    if (getStatistics().history.length === 0) {
      recordStatistics(getState());
    }
  }, []);

  useEffect(() => {
    if (paused) return;
    const interval = setInterval(() => {
      // an error in the week does not stop the following ticks
      guardStep("tick", () => {
        const week = calculateWeek();
        recordStatistics(week);
        setState(week);
        if (isSaveWeek(week.week)) {
          save();
        }
        const reached = takeAnnouncements();
        if (reached.length > 0) {
          setAnnouncements((list) => [...list, ...reached]);
        }
      });
      guardStep("map", () => {
        // the settlers walk to the places that this week staffed (the residents
        // with bike reach cycle, the others walk)
        mapRef.current?.assignWeek(getWorkSlots());
        // the model of a finished building replaces its construction site
        for (const { coords, type, orientation } of takeCompletedBuildings()) {
          mapRef.current?.addBuilding(coords, type, false, orientation);
        }
        // the remaining sites fill up with their progress
        for (const { center } of getConstructionSites()) {
          mapRef.current?.setProgress(
            center,
            getConstructionReport(center)!.percent,
          );
        }
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [paused, save]);

  // after every weekly tick the query is evaluated again: marks and counter
  // follow, the camera stays
  useEffect(() => {
    setMarking((current) => {
      if (!current) {
        return current;
      }
      const { centers } = evaluateHighlight(state, current.query);
      return {
        ...current,
        centers,
        index: followHighlight(
          current.centers[current.index],
          current.index,
          centers,
        ),
      };
    });
  }, [state]);
  // an empty set shows "Done" for 3 seconds, then the marking ends
  const done = marking !== undefined && marking.centers.length === 0;
  useEffect(() => {
    if (!done) {
      return;
    }
    const timeout = setTimeout(() => setMarking(undefined), DONE_MS);
    return () => clearTimeout(timeout);
  }, [done]);

  // the settlers walk home from time to time: they learn about every change
  // of the housing (weekly ticks and placements both change the state)
  useEffect(() => {
    mapRef.current?.refreshHomes();
  }, [state]);

  const [selectedBuildingType, setSelectedBuildingType] = useState<
    BuildingType | undefined
  >();
  // mirrors the state so that the stable map listener can read it
  const selectedBuildingTypeRef = useRef<BuildingType | undefined>(undefined);
  // the dialog that names why the selected building cannot stand on a tapped tile
  const [blockedTap, setBlockedTap] = useState<
    { type: BuildingType; obstacle: PlacementObstacle } | undefined
  >();
  // the footprint and time of the last placement: the second tap of a double
  // click on it is no blocked tap
  const lastPlacementRef = useRef<{ tiles: Set<string>; time: number }>({
    tiles: new Set(),
    time: 0,
  });
  const [detailsHidden, setDetailsHidden] = useState(false);
  const hideDetails = useCallback(() => setDetailsHidden(true), []);
  // center of the placed building whose last week is shown
  const [infoCenter, setInfoCenter] = useState<HexCoordinates | undefined>();
  const infoCenterRef = useRef<HexCoordinates | undefined>(undefined);
  const showInfo = useCallback((center: HexCoordinates | undefined) => {
    infoCenterRef.current = center;
    setInfoCenter(center);
  }, []);
  // the selected settler (resident ID)
  const [settlerId, setSettlerId] = useState<number | undefined>();
  const desktop = useDesktop();
  // phones: the categories are open; the open category is shared by both layouts
  const [buildOpen, setBuildOpen] = useState(false);
  // the rail network with the tile under the ring while "Track" is selected
  const [nextNetwork, setNextNetwork] = useState<NetworkSummary | undefined>();
  const [category, setCategory] = useState<BuildingCategory | undefined>();
  const phoneMenuOpenRef = useRef(false);
  useEffect(() => {
    phoneMenuOpenRef.current = !desktop && buildOpen;
  }, [desktop, buildOpen]);
  // opening the categories closes the other panels
  const togglePhoneMenu = useCallback(() => {
    if (!buildOpen) {
      setSettlerId(undefined);
      setStatisticsOpen(false);
    }
    setBuildOpen(!buildOpen);
  }, [buildOpen]);
  const selectSettler = useCallback(
    (id: number) => {
      setSettlerId(id);
      showInfo(undefined);
    },
    [showInfo],
  );
  // a settler tapped on the map; with open categories the tap only closes them
  const selectSettlerOnMap = useCallback(
    (id: number) => {
      if (phoneMenuOpenRef.current) {
        setBuildOpen(false);
        setCategory(undefined);
        return;
      }
      selectSettler(id);
    },
    [selectSettler],
  );
  const closeSettler = useCallback(() => setSettlerId(undefined), []);
  // the profile's home link: switches back to the info panel of the building
  const openHome = useCallback(
    (center: HexCoordinates) => {
      setSettlerId(undefined);
      showInfo(center);
    },
    [showInfo],
  );
  const getSettlerActivity = useCallback(
    (id: number) => mapRef.current!.getSettlerActivity(id),
    [],
  );
  const isHomeUnreachable = useCallback(
    (id: number) => mapRef.current!.isSettlerHomeUnreachable(id),
    [],
  );
  const getSettlerOccupation = useCallback(
    (id: number) => mapRef.current!.getSettlerOccupation(id),
    [],
  );
  const attachSettlerPreview = useCallback(
    (canvas: HTMLCanvasElement, id: number) =>
      mapRef.current!.attachSettlerPreview(canvas, id),
    [],
  );
  const selectBuildingType = useCallback(
    (type: BuildingType | undefined) => {
      selectedBuildingTypeRef.current = type;
      setSelectedBuildingType(type);
      if (type) {
        setDetailsHidden(false);
        setSettlerId(undefined);
      }
      showInfo(undefined);
    },
    [showInfo],
  );
  const mapSelectionListener = useCallback(
    (coords: HexCoordinates, orientation?: Orientation) => {
      // a tap on the map closes the categories and the list, nothing else
      if (phoneMenuOpenRef.current) {
        setBuildOpen(false);
        setCategory(undefined);
        return;
      }
      const type = selectedBuildingTypeRef.current;
      if (type) {
        if (canBuild(type, coords, orientation)) {
          build(type, coords, orientation);
          lastPlacementRef.current = {
            tiles: new Set(
              getBuildingFootprint(
                BuildingDefinition[type].size,
                coords,
                orientation,
              ).map(tileKey),
            ),
            time: Date.now(),
          };
          setState(getState());
          // the panels of a field are an extension: the farm stays on the map
          if (!getExtensionTarget(type, coords)) {
            // buildings without construction work are finished immediately
            mapRef.current?.addBuilding(
              coords,
              type,
              BuildingDefinition[type].cost.labor > 0,
              orientation,
            );
          }
          // the building stays selected for the next copy
        }
        return;
      }
      const placed = getPlacedBuilding(coords);
      const current = infoCenterRef.current;
      const isSame =
        placed &&
        current &&
        placed.center.q === current.q &&
        placed.center.r === current.r;
      const opens = placed && placed.building.type !== "Forest" && !isSame;
      showInfo(opens ? placed.center : undefined);
      if (opens) {
        setSettlerId(undefined); // one panel at a time
      }
    },
    [showInfo],
  );
  // a tap on a place with a red ring names the reason, except for the tap that
  // only closes the phone menu and the second tap of a double click that has
  // just placed the building
  const mapBlockedListener = useCallback(
    (coords: HexCoordinates, orientation?: Orientation) => {
      const type = selectedBuildingTypeRef.current;
      const last = lastPlacementRef.current;
      if (
        !type ||
        phoneMenuOpenRef.current ||
        (Date.now() - last.time < DOUBLE_TAP_MS &&
          last.tiles.has(tileKey(coords)))
      ) {
        return;
      }
      const obstacle = getPlacementObstacle(type, coords, orientation);
      if (obstacle) {
        setBlockedTap({ type, obstacle });
      }
    },
    [],
  );
  // a selected building closes the menu or the list but keeps the blueprint
  const chooseBuildingType = useCallback(
    (type: BuildingType | undefined) => {
      selectBuildingType(type);
      if (type) {
        setBuildOpen(false);
        setCategory(undefined);
      }
    },
    [selectBuildingType],
  );
  const cancelPlacement = useCallback(
    () => selectBuildingType(undefined),
    [selectBuildingType],
  );
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setBuildOpen(false);
        setCategory(undefined);
        selectBuildingType(undefined);
        setSettlerId(undefined);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectBuildingType]);
  const closeInfo = useCallback(() => showInfo(undefined), [showInfo]);
  // from the statistics: closes them, opens the inspector of the site and shows
  // it on the map
  const selectSite = useCallback(
    (center: HexCoordinates) => {
      setStatisticsOpen(false);
      selectBuildingType(undefined);
      setSettlerId(undefined);
      showInfo(center);
      mapRef.current?.focusTile(center);
    },
    [selectBuildingType, showInfo],
  );
  // from the statistics: closes them and marks the buildings of the query on
  // the map; the camera moves to the first one without selecting it
  const startHighlight = useCallback((query: HighlightQuery) => {
    setStatisticsOpen(false);
    const { centers, reason, resource } = evaluateHighlight(getState(), query);
    setMarking({ query, centers, reason, resource, index: 0 });
    if (centers.length > 0) {
      mapRef.current?.focusTile(centers[0]);
    }
  }, []);
  const stepHighlight = useCallback(
    (step: 1 | -1) => {
      if (!marking) {
        return;
      }
      const index = stepIndex(marking.index, marking.centers.length, step);
      setMarking({ ...marking, index });
      mapRef.current?.focusTile(marking.centers[index]);
    },
    [marking],
  );
  // from the statistics: closes them and opens the build menu in a category
  const openBuildMenu = useCallback((menuCategory: BuildingCategory) => {
    setStatisticsOpen(false);
    setBuildOpen(true);
    setCategory(menuCategory);
  }, []);
  const infoPlaced = infoCenter && getPlacedBuilding(infoCenter);
  // the footprint becomes cleared land (or river), the inspector closes
  const demolishBuilding = (placed: PlacedBuilding) => {
    const footprint = getPlacedFootprint(placed);
    const left =
      placed.building.type === "HydroPowerPlant" ? "River" : "ClearedLand";
    if (demolish(placed)) {
      // the blueprint of a construction site is disposed with the tile
      for (const tile of footprint) {
        mapRef.current?.addBuilding(tile, left);
      }
      setState(getState());
    }
    closeInfo();
  };
  const refreshState = () => setState(getState());
  const construction = infoPlaced && getConstructionReport(infoPlaced.center);
  // a construction site shows one label, a building that is being extended
  // one per extension site
  const progressLabels = !infoPlaced
    ? undefined
    : construction
      ? [getConstructionLabel(infoPlaced.center, construction.percent)]
      : getExtensionLabels(
          infoPlaced,
          getExtensionSites(),
          (site) => getSiteReport(site).percent,
        );
  // a resident who left the population has no profile and no marker
  const settler = settlerId === undefined ? undefined : getResident(settlerId);
  return (
    <>
      {loading && <LoadingScreen percent={loadingPercent} saved={savedCity} />}
      <main className="no-padding py-1" inert={loading}>
        <Map
          ref={mapRef}
          onLoadProgress={showLoadingPercent}
          onLoaded={finishLoading}
          onSelected={mapSelectionListener}
          onBlocked={mapBlockedListener}
          previewType={selectedBuildingType}
          populationVersion={getPopulationVersion()}
          week={state.week}
          onSettlerSelected={selectSettlerOnMap}
          selectedSettler={settler?.id}
          highlighted={marking?.centers}
          powerSigns={powerSigns}
          onTrackPreview={setNextNetwork}
          progress={progressLabels}
        />
      </main>
      {blockedTap && (
        <PlacementDialog
          type={blockedTap.type}
          obstacle={blockedTap.obstacle}
          onClose={() => setBlockedTap(undefined)}
        />
      )}
      <div className="hud-root" inert={loading}>
        <div className="hud-top">
          <StatusBar
            state={state}
            sessionStart={sessionStart}
            phone={!desktop}
          />
        </div>
        <SatisfactionBadge
          state={state}
          open={statisticsOpen}
          onToggle={() => {
            if (!statisticsOpen) {
              setMarking(undefined); // opening the statistics ends the marking
            }
            setStatisticsOpen(!statisticsOpen);
          }}
        />
        {marking && (
          <HighlightChip
            reason={marking.reason}
            resource={marking.resource}
            index={marking.index}
            count={marking.centers.length}
            onStep={stepHighlight}
            onClose={() => setMarking(undefined)}
          />
        )}
        {!desktop && (
          <PhoneBuild
            open={buildOpen}
            hidden={infoPlaced !== undefined}
            category={category}
            selected={selectedBuildingType}
            resources={state.resources}
            achieved={getAchieved()}
            audience={isAudienceReached()}
            onToggle={togglePhoneMenu}
            onCancel={cancelPlacement}
            onCategory={setCategory}
            onSelect={chooseBuildingType}
          />
        )}
        {statisticsOpen && (
          <StatisticsView
            week={state.week}
            state={state}
            onClose={() => setStatisticsOpen(false)}
            onSelectSite={selectSite}
            onHighlight={startHighlight}
            onOpenBuildMenu={openBuildMenu}
            onNewCity={startNewCity}
            onExportCity={exportCity}
          />
        )}
        <div className="hud-areas">
          <div className="hud-left">
            {selectedBuildingType && !detailsHidden && (
              <BuildingDetailsPanel
                type={selectedBuildingType}
                resources={state.resources}
                onHide={hideDetails}
              />
            )}
            {selectedBuildingType === "Track" && nextNetwork && (
              <article className="hud-glass hud-panel">
                <RailSection
                  summary={nextNetwork}
                  testId="rail-preview"
                  titleKey="buildingInfo.railNextNetwork"
                />
              </article>
            )}
          </div>
          <div className={settler ? "hud-right hud-right-top" : "hud-right"}>
            {settler && (
              <SettlerProfile
                resident={settler}
                week={state.week}
                schoolStatus={getResidentSchoolStatus(settler.id)}
                care={getCareStatus(settler.id)}
                daycare={getDaycareStatus(settler.id)}
                home={getHome(settler.id)}
                work={getWorkOf(settler.id)}
                family={getFamilyOf(settler.id)}
                onSelectResident={selectSettler}
                getActivity={getSettlerActivity}
                getOccupation={getSettlerOccupation}
                isHomeUnreachable={isHomeUnreachable}
                attachPreview={attachSettlerPreview}
                onOpenHome={openHome}
                onClose={closeSettler}
              />
            )}
            {infoPlaced && (
              <BuildingInfo
                building={infoPlaced.building}
                center={infoPlaced.center}
                report={getBuildingReport(infoPlaced.center)}
                occupants={getOccupants(infoPlaced)}
                construction={construction}
                energy={
                  hasEnergyReport(infoPlaced.building)
                    ? getHomeEnergyReport(infoPlaced.center)
                    : undefined
                }
                network={
                  infoPlaced.building.produces.energy > 0 ||
                  infoPlaced.building.consumes.energy > 0 ||
                  infoPlaced.building.energyStorage ||
                  hasEnergyReport(infoPlaced.building)
                    ? getBuildingNetwork(infoPlaced.center)
                    : undefined
                }
                neighborhood={
                  infoPlaced.building.resident > 0 && !construction
                    ? getNeighborhoodReport(infoPlaced)
                    : undefined
                }
                noisePenalty={getNoisePenaltyOfHome(infoPlaced)}
                workNoisePenalty={getWorkNoisePenaltyAt(infoPlaced.center)}
                school={getSchoolReport(infoPlaced.center)}
                supermarket={getSupermarketReport(infoPlaced.center)}
                care={getCareReport(infoPlaced.center)}
                daycare={getDaycareReport(infoPlaced.center)}
                forest={getForestReport(infoPlaced.center)}
                connected={isConnectedToLand(infoPlaced.center)}
                wind={state.weather.wind}
                week={state.week}
                storedWood={getStoredWood(infoPlaced.center)}
                stocks={{
                  resources: state.resources,
                  capacity: state.capacity,
                }}
                yard={getYardReport(infoPlaced.center)}
                delivery={getNextDeliveryTo(infoPlaced.center)}
                plantSupply={getPlantSupplyAt(infoPlaced.center)}
                depot={getDepotReportAt(infoPlaced.center)}
                rail={getRailReportAt(infoPlaced.center)}
                passengers={getPassengerReportAt(infoPlaced.center)}
                homeRail={getHomeRail(infoPlaced)}
                storedEnergy={
                  getEnergyStorage().storages.find(
                    ({ placed }) => placed === infoPlaced,
                  )?.stored
                }
                fieldEfficiency={getFieldEfficiency(infoPlaced)}
                demolition={
                  canDemolish(infoPlaced)
                    ? getDemolitionPreview(infoPlaced)
                    : undefined
                }
                onDemolish={() => demolishBuilding(infoPlaced)}
                placed={infoPlaced}
                extending={!construction && progressLabels!.length > 0}
                onExtensionChange={() => {
                  refreshState();
                  mapRef.current?.syncExtensions();
                }}
                onSelectResident={selectSettler}
                onClose={closeInfo}
              />
            )}
          </div>
        </div>
        {desktop && (
          <BuildBar
            category={category}
            selected={selectedBuildingType}
            resources={state.resources}
            achieved={getAchieved()}
            audience={isAudienceReached()}
            onCategory={setCategory}
            onSelect={chooseBuildingType}
            onCancel={cancelPlacement}
          />
        )}
      </div>
      {otherWindow && (
        <OtherWindowDialog onContinue={() => window.location.reload()} />
      )}
      {!loading && saveDialogOpen && (
        <SaveDialog save={unreadableSave!} onNewCity={startNewCity} />
      )}
      {!loading && oldNotice && (
        <OldVersionNotice
          onClose={() => {
            closeNotice(oldVersion!);
            setOldNotice(false);
          }}
        />
      )}
      {exportFailure !== undefined && (
        <ExportNotice
          reason={exportFailure}
          onClose={() => setExportFailure(undefined)}
        />
      )}
      {saveFailure !== undefined && (
        <SaveNotice
          reason={saveFailure}
          onClose={() => setSaveFailure(undefined)}
        />
      )}
      {errorNotice && (
        <ErrorNotice
          error={errorNotice}
          details={`${errorNotice.message}\n${errorNotice.stack}\nWeek: ${state.week}\nPopulation: ${state.population}\nVersion: ${SAVE_VERSION}`}
          onClose={() => setErrorNotice(undefined)}
        />
      )}
      {announcements.length > 0 && (
        <AchievementDialog
          key={
            "size" in announcements[0]
              ? announcements[0].size
              : announcements[0].resource
          }
          announcement={announcements[0]}
          onClose={closeAnnouncement}
        />
      )}
    </>
  );
};
