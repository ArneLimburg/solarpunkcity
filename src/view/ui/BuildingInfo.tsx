import { useState, type FC } from "react";
import { wholeUnits } from "./hudFormat";
import { clampPage, pageCount, pageSlice } from "./pagination";
import { useTranslation } from "react-i18next";
import {
  getPlacedResident,
  type HexCoordinates,
  type PlacedBuilding,
} from "../../engine/board";
import { getFarmMaximums } from "../../engine/productionTick";
import { ExtensionsSection } from "./ExtensionsSection";
import {
  chipClassName,
  formatEcology,
  formatEnergy,
  formatMissing,
  getFarmLimitKey,
  nonZeroResources,
  statusKeys,
} from "./buildingDetails";
import {
  BuildingTypes,
  buildingKey,
  type Building,
  type BuildingType,
} from "../../engine/gameDefinitions";
import { DemolishDialog } from "./DemolishDialog";
import { previewText } from "./demolishText";
import type {
  BuildingReport,
  DemolitionPreview,
  ConstructionReport,
  ForestReport,
  SchoolReport,
  YardReport,
} from "../../game/game";
import type {
  CareReport,
  DaycareReport,
  NeighborhoodReport,
  SupermarketReport,
} from "../../population/populationTick";
import { CareSection } from "./CareSection";
import { DaycareSection } from "./DaycareSection";
import { SupermarketSection } from "./SupermarketSection";
import { StaffingSection } from "./StaffingSection";
import type {
  DepotReport,
  NextDelivery,
  RailReport,
} from "../../engine/orders";
import { RailLines, RailSection } from "./RailSection";
import { getHomeRailLines, getPassengerLines } from "./railFormat";
import type { WayToWork } from "../../population/commute";
import type { PassengerReport } from "../../population/railAccess";
import { formatNextDelivery } from "./hudFormat";
import { formatAmount } from "./numberFormat";
import { FACTOR_ICONS } from "./satisfactionFormat";
import { OVERCROWDED_FROM } from "../../population/schools";

const LEISURE_ICON = "park";
import {
  getCondition,
  getConditionFactor,
  getConditionPenalty,
  needsUpkeep,
} from "../../engine/maintenance";
import type { WoodLimit } from "../../engine/woodcutter";
import type { HomeEnergyReport } from "../../engine/homeEnergy";
import type { EnergyReason } from "../../engine/networkEnergy";
import type { Resources } from "../../engine/resources";
import type { Resident } from "../../population/residents";
import { resourceIcons } from "./resourceIcons";
import { DetailImage } from "./DetailImage";
import { PanelHeader } from "./PanelHeader";

const limitKeys: Record<WoodLimit, string> = {
  workers: "buildingInfo.limitWorkers",
  "forest-area": "buildingInfo.limitForestArea",
  "mature-stands": "buildingInfo.limitMatureStands",
  storage: "buildingInfo.limitStorage",
};

const Section: FC<{ title: string; resources: Resources; testId: string }> = ({
  title,
  resources,
  testId,
}) => {
  const { i18n } = useTranslation();
  const entries = nonZeroResources(resources);
  if (entries.length === 0) return null;
  return (
    <div data-testid={testId}>
      <div className="small-text">{title}</div>
      <div className="row wrap">
        {entries.map(([name, value]) => (
          <span
            key={name}
            className="chip no-margin"
            title={name}
            aria-label={name}
            data-testid={`info-${name}`}
            data-value={value}
          >
            <i>{resourceIcons[name]}</i>
            <span>{formatAmount(value, "round", i18n.language)}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

const EnergyChip: FC<{
  label: string;
  value: number;
  testId: string;
  error?: boolean; // the amount is missing: rounded up
}> = ({ label, value, testId, error }) => {
  const { i18n } = useTranslation();
  return (
    <span
      className={chipClassName(error)}
      data-testid={testId}
      data-value={value}
    >
      <span>{label}</span>
      <i>{resourceIcons.energy}</i>
      <span>
        {formatEnergy(value, i18n.language, error ? "ceil" : "round")}
      </span>
    </span>
  );
};

// reserves PAGE_SIZE rows, so paging and weekly changes never resize the panel
const ResidentList: FC<{
  occupants: Resident[];
  emptyKey?: string;
  onSelectResident: (id: number) => void;
}> = ({
  occupants,
  emptyKey = "buildingInfo.noResidents",
  onSelectResident,
}) => {
  const { t } = useTranslation();
  const [requestedPage, setPage] = useState(1);
  // moves to the last page when residents leave
  const page = clampPage(requestedPage, occupants.length);
  const pages = pageCount(occupants.length);
  return (
    <>
      <div className="resident-list">
        {occupants.length === 0 ? (
          <div data-testid="info-no-residents">{t(emptyKey)}</div>
        ) : (
          <ul className="no-margin" data-testid="info-resident-list">
            {pageSlice(occupants, page).map(({ id, name }) => (
              <li key={id}>
                <a
                  href="#"
                  data-testid={`info-resident-${id}`}
                  onClick={(event) => {
                    event.preventDefault();
                    onSelectResident(id);
                  }}
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div
        className="resident-pager row small-text"
        data-testid="info-resident-pager"
        style={pages <= 1 ? { visibility: "hidden" } : undefined}
      >
        <button
          type="button"
          className="transparent circle small"
          data-testid="info-resident-prev"
          aria-label={t("buildingInfo.previousPage")}
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          ‹
        </button>
        <span data-testid="info-resident-page">
          {page} / {pages}
        </span>
        <button
          type="button"
          className="transparent circle small"
          data-testid="info-resident-next"
          aria-label={t("buildingInfo.nextPage")}
          disabled={page >= pages}
          onClick={() => setPage(page + 1)}
        >
          ›
        </button>
      </div>
    </>
  );
};

export const BuildingInfo: FC<{
  building: Building;
  center: HexCoordinates;
  report: BuildingReport | undefined;
  occupants: Resident[];
  construction: ConstructionReport | undefined; // construction sites only
  energy: HomeEnergyReport | undefined; // apartment buildings only
  // the power network of the last week; buildings that use or make energy
  network?: {
    used: number;
    produced: number;
    reason: EnergyReason | undefined;
  };
  neighborhood?: NeighborhoodReport; // finished homes only
  noisePenalty?: number; // points the residents lose to large wind turbines
  workNoisePenalty?: number; // points per worker lost to turbine noise
  school?: SchoolReport; // finished schools only
  supermarket?: SupermarketReport; // finished supermarkets only
  care?: CareReport; // finished care centers only
  daycare?: DaycareReport; // finished daycares only
  forest?: ForestReport; // finished woodcutters only
  connected?: boolean; // offshore wind turbines: a pylon at the coast
  wind?: number; // effective wind factor of the week
  week: number; // the week of the report: the season decides the maximums
  storedWood: number;
  stocks: { resources: Resources; capacity: Resources }; // of the city
  yard?: YardReport; // finished woodcutters, camps and sawmills
  delivery?: NextDelivery; // construction sites, sawmills and plants
  plantSupply?: { material: "ore" | "stone"; amount: number }; // plants
  depot?: DepotReport; // finished cargo bike depots
  rail?: RailReport; // finished tracks: the network
  passengers?: PassengerReport; // finished tracks: the trains of the last week
  // finished homes in rail reach: what the residents reach by train
  homeRail?: {
    reach: { schools: number; leisure: number; shops: number; riders: number };
    residents: number;
    longest?: { type: BuildingType; way: WayToWork };
  };
  storedEnergy?: number; // energy storages that took part in the last tick
  fieldEfficiency: number; // percent
  demolition: DemolitionPreview | undefined; // eligible buildings and construction sites
  onDemolish: () => void;
  placed: PlacedBuilding; // the building, which may hold extensions
  extending?: boolean; // an extension is being built
  onExtensionChange: () => void;
  onSelectResident: (id: number) => void;
  onClose: () => void;
}> = ({
  building,
  center,
  report,
  occupants,
  construction,
  energy,
  network,
  neighborhood,
  noisePenalty = 0,
  workNoisePenalty = 0,
  school,
  supermarket,
  care,
  daycare,
  forest,
  connected = false,
  wind = 1,
  week,
  storedWood,
  stocks,
  yard,
  delivery,
  plantSupply,
  depot,
  rail,
  passengers,
  homeRail,
  storedEnergy,
  fieldEfficiency,
  demolition,
  onDemolish,
  placed,
  extending = false,
  onExtensionChange,
  onSelectResident,
  onClose,
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  // whether the open dialog is for a construction site; a site that is finished
  // meanwhile closes it without demolishing anything
  const [confirming, setConfirming] = useState<"site" | "building" | false>(
    false,
  );
  const resourceName = (resource: keyof Resources) =>
    t(`demolish.resources.${resource}`);
  const missingText = formatMissing(report?.missing, resourceName, locale);
  const constructionMissing = formatMissing(
    construction?.missing,
    resourceName,
    locale,
  );
  const kind = construction ? "site" : "building";
  const dialogOpen = confirming === kind;
  return (
    <article
      className="hud-glass hud-panel"
      data-testid="building-info"
      data-center={`${center.q},${center.r}`}
    >
      <PanelHeader
        icon={BuildingTypes[building.type].icon}
        name={t(buildingKey(building.type, "name"))}
        subtitle={`${center.q}, ${center.r}`}
        ecology={formatEcology(building.ecology * building.size)}
        closeLabel={t("buildingInfo.close")}
        onClose={onClose}
      />
      {!construction && (
        <DetailImage
          type={building.type}
          name={t(buildingKey(building.type, "name"))}
        />
      )}
      {construction && (
        <div data-testid="info-construction">
          <h6 className="no-margin small">{t("buildingInfo.construction")}</h6>
          <div data-testid="info-progress">
            {t("buildingInfo.percentComplete", {
              percent: construction.percent,
            })}
          </div>
          <div
            data-testid="info-remaining-work"
            data-value={construction.remainingWork}
          >
            {t("buildingInfo.remainingWork", {
              work: formatAmount(construction.remainingWork, "round", locale),
            })}
          </div>
          <div data-testid="info-builders">
            {t("buildingInfo.buildersLastWeek", {
              builders: construction.builders,
              max: building.maxBuilders,
            })}
          </div>
          <div data-testid="info-original-plan">
            {t("buildingInfo.originalPlan", {
              count: construction.originalPlan,
            })}
          </div>
          {construction.estimate === undefined ? (
            <div data-testid="info-waiting">
              {construction.status === "waitingForMaterials" &&
              constructionMissing
                ? t("buildingInfo.waitingForMaterialsMissing", {
                    amounts: constructionMissing,
                  })
                : t(
                    construction.status === "waitingForMaterials"
                      ? "buildingInfo.waitingForMaterials"
                      : "buildingInfo.waitingForBuilders",
                  )}
            </div>
          ) : (
            <div data-testid="info-weeks">
              {t("buildingInfo.weeksLeft", { count: construction.estimate })}
            </div>
          )}
        </div>
      )}
      {!construction && building.resident > 0 && (
        <div data-testid="info-residents">
          <h6 className="no-margin small">{t("buildingInfo.residents")}</h6>
          <div data-testid="info-residents-count">
            {occupants.length} / {getPlacedResident(placed)}
          </div>
          <ResidentList
            key={`${center.q},${center.r}`}
            occupants={occupants}
            onSelectResident={onSelectResident}
          />
        </div>
      )}
      {!construction && needsUpkeep(placed) && (
        <div className="info-condition" data-testid="info-condition">
          <div className="small-text">
            {t("buildingInfo.condition", {
              percent: Math.round(getCondition(placed)),
            })}
          </div>
          {getCondition(placed) < 100 && (
            <div className="small-text" data-testid="info-condition-missing">
              {t("buildingInfo.conditionMissing")}
            </div>
          )}
          {getConditionFactor(placed) < 1 && (
            <div className="small-text" data-testid="info-condition-effect">
              {getConditionPenalty(placed) > 0 && occupants.length > 0
                ? t("buildingInfo.conditionEffectHome", {
                    points: Math.round(getConditionPenalty(placed)),
                  })
                : t("buildingInfo.conditionEffect", {
                    percent: Math.round(getConditionFactor(placed) * 100),
                  })}
            </div>
          )}
        </div>
      )}
      {!construction && occupants.length > 0 && noisePenalty > 0 && (
        <div className="small-text" data-testid="info-wind-noise">
          {t("buildingInfo.windNoise", { points: noisePenalty })}
        </div>
      )}
      {workNoisePenalty > 0 && (
        <div className="small-text" data-testid="info-work-noise">
          {t("buildingInfo.workNoise", { points: workNoisePenalty })}
        </div>
      )}
      {!construction && neighborhood && (
        <div className="info-neighborhood" data-testid="info-neighborhood">
          <h6 className="no-margin small">{t("buildingInfo.neighborhood")}</h6>
          <div data-testid="info-neighborhood-food">
            <i>{FACTOR_ICONS.groceries}</i>{" "}
            <span aria-hidden="true">{neighborhood.food ? "✓" : "✗"}</span>{" "}
            {neighborhood.food
              ? t("buildingInfo.neighborhoodFoodYes", {
                  source: t(buildingKey(neighborhood.food.type, "name")),
                  count: neighborhood.food.distance,
                })
              : t("buildingInfo.neighborhoodFoodNo")}
            {neighborhood.food && (
              <>
                {" "}
                <span data-testid="info-neighborhood-food-mode">
                  {neighborhood.food.bike ? "🚲" : "🚶"}
                </span>
              </>
            )}
          </div>
          {neighborhood.groceries.total > 0 && (
            <div data-testid="info-neighborhood-groceries">
              {t("buildingInfo.neighborhoodGroceries", neighborhood.groceries)}
              {neighborhood.groceries.unstaffed > 0 && (
                <div
                  className="error-text"
                  data-testid="info-neighborhood-groceries-unstaffed"
                >
                  <i>warning</i>{" "}
                  {t("buildingInfo.neighborhoodGroceriesUnstaffed", {
                    count: neighborhood.groceries.unstaffed,
                  })}
                </div>
              )}
            </div>
          )}
          {neighborhood.daycare.small > 0 && (
            <div data-testid="info-neighborhood-daycare">
              <i>child_care</i>{" "}
              {t("buildingInfo.neighborhoodDaycare", neighborhood.daycare)}
            </div>
          )}
          {neighborhood.care.needed > 0 && (
            <div data-testid="info-neighborhood-care">
              <i>{FACTOR_ICONS.care}</i>{" "}
              {t("buildingInfo.neighborhoodCare", neighborhood.care)}
            </div>
          )}
          {neighborhood.leisure.total > 0 && (
            <div data-testid="info-neighborhood-leisure">
              <i>{LEISURE_ICON}</i>{" "}
              {t("buildingInfo.neighborhoodLeisure", neighborhood.leisure)}{" "}
              <span data-testid="info-neighborhood-leisure-mode">
                {neighborhood.leisure.bike ? "🚲" : "🚶"}
              </span>
            </div>
          )}
          {neighborhood.school.total > 0 && (
            <div data-testid="info-neighborhood-school">
              <i>{FACTOR_ICONS.school}</i>{" "}
              {t("buildingInfo.neighborhoodSchool", neighborhood.school)}
            </div>
          )}
        </div>
      )}
      {!construction && school && (
        <div data-testid="info-school">
          <h6 className="no-margin small">{t("buildingInfo.school")}</h6>
          <div data-testid="info-school-teachers">
            {t("buildingInfo.teachers", {
              teachers: school.teachers,
              max: school.maxTeachers,
            })}
          </div>
          <div data-testid="info-school-places">
            {t("buildingInfo.places", {
              used: school.used,
              places: school.places,
            })}
          </div>
          <div data-testid="info-school-classes">
            {t("buildingInfo.classes", {
              count: school.classes,
              size: Math.round(school.classSize),
            })}
          </div>
          {school.classSize > OVERCROWDED_FROM && (
            <div data-testid="info-school-overcrowded">
              ⚠ {t("buildingInfo.classesOvercrowded")}
            </div>
          )}
          {school.byBike > 0 && (
            <div data-testid="info-school-bike">
              {t("buildingInfo.byBike", { count: school.byBike })}
            </div>
          )}
          {school.waiting > 0 && (
            <div data-testid="info-school-waiting">
              {t("buildingInfo.waitingChildren", { count: school.waiting })}
            </div>
          )}
          {school.grades.map(({ grade, count }) => (
            <div key={grade} data-testid={`info-school-grade-${grade}`}>
              {t("buildingInfo.grade", { grade, count })}
            </div>
          ))}
          <ResidentList
            key={`${center.q},${center.r}`}
            occupants={school.students}
            emptyKey="buildingInfo.noStudents"
            onSelectResident={onSelectResident}
          />
        </div>
      )}
      {!construction && supermarket && (
        <SupermarketSection report={supermarket} />
      )}
      {!construction && care && <CareSection report={care} />}
      {!construction && daycare && <DaycareSection report={daycare} />}
      {!construction && building.storage && building.storage.wood > 0 && (
        <div data-testid="info-wood-stock">
          {t("buildingInfo.woodStock", {
            stored: formatAmount(storedWood, "floor", locale),
            capacity: formatAmount(building.storage.wood, "floor", locale),
          })}
        </div>
      )}
      {!construction && yard && (
        // rows with nothing to say are left out, a phone panel has no room
        <div
          data-testid="info-yard"
          style={{ display: "flex", flexWrap: "wrap", columnGap: "0.75rem" }}
        >
          {Math.floor(yard.stored) > 0 && (
            <span data-testid="info-yard-stock">
              {t("buildingInfo.yardStorage", {
                stored: Math.floor(yard.stored),
                capacity: yard.capacity,
              })}
            </span>
          )}
          {yard.waitingForCarriers && (
            <span className="error-text" data-testid="info-waiting-carriers">
              {t("buildingInfo.waitingForCarriers")}
            </span>
          )}
          {delivery && (
            <span className="small-text" data-testid="info-delivery">
              {formatNextDelivery(delivery, t, locale)}
            </span>
          )}
        </div>
      )}
      {!construction && plantSupply && (
        <div data-testid="info-plant-supply">
          {t(`buildingInfo.plantSupply_${plantSupply.material}`, {
            amount: formatAmount(plantSupply.amount, "floor", locale),
          })}
        </div>
      )}
      {!construction && depot && (
        <div data-testid="info-depot">
          <div data-testid="info-depot-bikes">
            {t("buildingInfo.depotBikes", {
              away: depot.away,
              bikes: depot.bikes,
            })}
          </div>
          <div className="small-text" data-testid="info-depot-delivered">
            {t("buildingInfo.depotDelivered", {
              amount: formatAmount(depot.delivered, "round", locale),
            })}
          </div>
        </div>
      )}
      {!construction && rail && (
        <RailSection
          summary={rail}
          report={rail}
          extraLines={passengers ? getPassengerLines(passengers) : []}
          testId="info-rail"
          titleKey="buildingInfo.railNetwork"
        />
      )}
      {!construction && homeRail && (
        <RailLines
          lines={getHomeRailLines(
            homeRail.reach,
            homeRail.residents,
            homeRail.longest && {
              type: t(buildingKey(homeRail.longest.type, "name")),
              steps: homeRail.longest.way.steps,
              means: t(`settler.means.${homeRail.longest.way.means}`),
            },
          )}
          testId="info-home-rail"
          titleKey="buildingInfo.railHome"
        />
      )}
      {delivery && !(!construction && yard) && (
        <div className="small-text" data-testid="info-delivery">
          {formatNextDelivery(delivery, t, locale)}
        </div>
      )}
      {!construction && building.energyStorage && (
        <div data-testid="info-energy-storage">
          <h6 className="no-margin small">{t("buildingInfo.storage")}</h6>
          <div data-testid="info-storage-charge">
            {t("buildingInfo.storageCharge", {
              stored: formatAmount(storedEnergy ?? 0, "floor", locale),
              capacity: building.energyStorage.capacity,
            })}
          </div>
          <div data-testid="info-storage-limits">
            {t("buildingInfo.storageLimits", {
              charge: building.energyStorage.charge,
              discharge: building.energyStorage.discharge,
            })}
          </div>
          <div data-testid="info-storage-efficiency">
            {t("buildingInfo.storageEfficiency", {
              percent: Math.round(building.energyStorage.efficiency * 100),
            })}
          </div>
        </div>
      )}
      {!construction && network && (
        <div className="info-network" data-testid="info-network">
          <h6 className="no-margin small">{t("buildingInfo.network")}</h6>
          <div data-testid="info-network-used">
            {t("buildingInfo.networkUsed", {
              used: Math.round(network.used),
              produced: Math.round(network.produced),
            })}
          </div>
          {network.reason && (
            <div className="error-text" data-testid="info-no-energy-reason">
              <i>warning</i>{" "}
              {network.reason.kind === "notConnected"
                ? t("buildingInfo.reasonNotConnected")
                : t("buildingInfo.reasonShort", {
                    missing: Math.ceil(network.reason.missing),
                  })}
            </div>
          )}
        </div>
      )}
      {!construction && building.type === "OffshoreWindTurbine" && (
        <div data-testid="info-offshore">
          <div data-testid="info-offshore-output">
            {t("buildingInfo.offshoreOutput", {
              output: Math.round(building.produces.energy * wind),
              max: building.produces.energy,
            })}
          </div>
          <div data-testid="info-offshore-wind">
            {t("buildingInfo.offshoreWind", {
              percent: Math.round(wind * 100),
            })}
          </div>
          {connected ? (
            <div data-testid="info-offshore-connected">
              {t("buildingInfo.offshoreConnected")}
            </div>
          ) : (
            <div className="error-text" data-testid="info-offshore-hint">
              <i>warning</i> {t("buildingInfo.offshoreNotConnected")}
            </div>
          )}
        </div>
      )}
      {!construction && building.type === "HydrogenPowerPlant" && (
        <div data-testid="info-hydrogen-deficit-only">
          {t("buildingInfo.hydrogenDeficitOnly")}
        </div>
      )}
      {!construction && forest && (
        <div data-testid="info-forest">
          <h6 className="no-margin small">{t("buildingInfo.forest")}</h6>
          <div data-testid="info-forest-tiles">
            {t("buildingInfo.forestTiles", { count: forest.tiles })}
          </div>
          <div data-testid="info-forest-mature">
            {t("buildingInfo.matureStands", { count: forest.mature })}
          </div>
          <div data-testid="info-forest-saplings">
            {t("buildingInfo.saplings", { count: forest.saplings })}
          </div>
          <div data-testid="info-forest-harvested">
            {t("buildingInfo.harvestedLastWeek", { count: forest.harvested })}
          </div>
          {forest.limit && (
            <div data-testid="info-forest-limit">
              {t(limitKeys[forest.limit])}
            </div>
          )}
        </div>
      )}
      {!construction && building.produces.food > 0 && (
        <div data-testid="info-field-efficiency">
          {t("buildingInfo.fieldEfficiency", { percent: fieldEfficiency })}
        </div>
      )}
      {!construction && building.type === "RecyclingYard" && (
        <div data-testid="info-yard">
          <h6 className="no-margin small">{t("buildingInfo.yard")}</h6>
          {(["rubble", "scrap", "stone"] as const).map((name) => (
            <div key={name} data-testid={`info-yard-${name}`}>
              {t("buildingInfo.yardStock", {
                name: t(`status.${name}`),
                stored: formatAmount(stocks.resources[name], "floor", locale),
                capacity: formatAmount(stocks.capacity[name], "floor", locale),
              })}
            </div>
          ))}
          <div data-testid="info-yard-crushed">
            {t("buildingInfo.yardCrushed", {
              count: wholeUnits(report?.produced.stone),
            })}
          </div>
        </div>
      )}
      {!construction && building.type === "Steelworks" && (
        <div data-testid="info-scrap-steel">
          {t("buildingInfo.scrapSteel", {
            count: wholeUnits(report?.scrapSteel),
          })}
        </div>
      )}
      {construction ? null : report ? (
        <div data-testid="info-last-week">
          <h6 className="no-margin small">{t("buildingInfo.lastWeek")}</h6>
          {building.consumes.labor > 0 && (
            <div data-testid="info-workers">
              {t("buildingInfo.workers", {
                workers: report.workers,
                max:
                  building.type === "VerticalFarm"
                    ? getFarmMaximums(placed, week).workers
                    : building.consumes.labor,
              })}
            </div>
          )}
          {building.type === "VerticalFarm" ? (
            <div data-testid="info-vertical-farm">
              {(
                [
                  [
                    "food",
                    report.produced.food,
                    getFarmMaximums(placed, week).food,
                  ],
                  [
                    "energy",
                    report.consumed.energy,
                    getFarmMaximums(placed, week).energy,
                  ],
                  [
                    "water",
                    report.consumed.water,
                    getFarmMaximums(placed, week).water,
                  ],
                ] as const
              ).map(([name, used, max]) => (
                <div key={name} data-testid={`info-farm-${name}`}>
                  {t(`buildingInfo.farm.${name}`, {
                    used: formatAmount(used, "round", locale),
                    max: formatAmount(max, "round", locale),
                  })}
                </div>
              ))}
              {getFarmLimitKey(report) && (
                <div data-testid="info-farm-limit">
                  {t(getFarmLimitKey(report)!)}
                </div>
              )}
            </div>
          ) : (
            <>
              <Section
                title={t("buildingInfo.produced")}
                resources={report.produced}
                testId="info-produced"
              />
              <Section
                title={t("buildingInfo.consumed")}
                resources={report.consumed}
                testId="info-consumed"
              />
            </>
          )}
          {energy && (
            <div data-testid="info-electricity">
              <div className="small-text">{t("buildingInfo.electricity")}</div>
              <div className="row wrap">
                <EnergyChip
                  label={t("buildingInfo.electricityDemand")}
                  value={energy.demand}
                  testId="info-energy-demand"
                />
                <EnergyChip
                  label={t("buildingInfo.electricityRooftop")}
                  value={energy.rooftop}
                  testId="info-energy-rooftop"
                />
                <EnergyChip
                  label={t("buildingInfo.electricityGrid")}
                  value={energy.grid}
                  testId="info-energy-grid"
                />
                {energy.unmet > 0 && (
                  <EnergyChip
                    label={t("buildingInfo.electricityMissing")}
                    value={energy.unmet}
                    testId="info-energy-missing"
                    error
                  />
                )}
              </div>
              {energy.unmet > 0 && (
                <div className="error-text" data-testid="info-power-shortage">
                  <i>warning</i> {t("buildingInfo.powerShortage")}
                </div>
              )}
            </div>
          )}
          {report.status && (
            <div data-testid="info-status">
              {missingText && report.status === "missing-resources"
                ? t("buildingInfo.statusMissing", { amounts: missingText })
                : t(
                    school && report.status === "not-needed"
                      ? "buildingInfo.statusNoSchoolChildren"
                      : statusKeys[report.status],
                  )}
            </div>
          )}
        </div>
      ) : (
        <div data-testid="info-no-data">{t("buildingInfo.noData")}</div>
      )}
      {construction ? (
        <StaffingSection
          building={building}
          site
          onChange={onExtensionChange}
        />
      ) : (
        <>
          <StaffingSection building={building} onChange={onExtensionChange} />
          {extending && (
            <StaffingSection
              building={building}
              site
              onChange={onExtensionChange}
            />
          )}
        </>
      )}
      {!construction && (
        <ExtensionsSection host={placed} onChange={onExtensionChange} />
      )}
      {demolition && (
        <div className="demolish-action">
          <button
            type="button"
            className="error"
            data-testid="info-demolish"
            aria-describedby="info-demolish-hint"
            onClick={() => setConfirming(kind)}
          >
            <i>delete</i>
            <span>{t("demolish.button")}</span>
            {/* shown on hover and keyboard focus */}
            <div className="tooltip top" id="info-demolish-hint">
              {previewText(t, demolition)}
            </div>
          </button>
        </div>
      )}
      {demolition && dialogOpen && (
        <DemolishDialog
          name={t(buildingKey(building.type, "name"))}
          preview={demolition}
          site={kind === "site"}
          movers={occupants.length}
          onConfirm={() => {
            setConfirming(false);
            onDemolish();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </article>
  );
};
