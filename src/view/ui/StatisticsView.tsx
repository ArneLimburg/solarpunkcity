import { useState, type FC, type ReactNode } from "react";
import { formatFactor } from "./hudFormat";
import { useTranslation } from "react-i18next";
import { formatShortDate } from "../../engine/calendar";
import {
  CHART_BOX,
  ageRange,
  ageTooltip,
  barLengths,
  chartPoints,
  historyTooltip,
  linePath,
  niceMax,
  visibleHistory,
} from "./chartMath";
import { getStatistics } from "../../stats/statisticsStore";
import { getPlacedBuildings, type HexCoordinates } from "../../engine/board";
import { getCityCondition } from "../../engine/maintenance";
import {
  getSchoolGap,
  type HighlightQuery,
  type SchoolGap,
  type WaitingStatus,
} from "../../stats/highlight";
import { FactorList } from "./FactorList";
import { NewCityDialog } from "./SaveDialog";
import { getHintOverride } from "./hintOverride";
import { getNetworkListingOfWeek, type GameState } from "../../game/game";
import {
  buildingKey,
  type BuildingCategory,
} from "../../engine/gameDefinitions";
import type { SiteMaterial } from "../../engine/productionTick";
import { emptyResources } from "../../engine/resources";
import { formatAmount, formatSigned, type Rounding } from "./numberFormat";
import {
  getEducationSummary,
  getDailyLifeReport,
  getFactorHints,
  getOverviewTiles,
  type DailyLifeReport,
  type HintAction,
  type OverviewTile,
} from "../../stats/overview";
import {
  STATUS_ICONS,
  getHintTexts,
  getOfferName,
  getTileChange,
  getTileValue,
  hasDetail,
  type DetailTile,
} from "./overviewFormat";
import {
  SITE_STATUSES,
  countSitesByStatus,
  type EcologyReport,
  type FoodReport,
  type HistoryPoint,
  type SiteReport,
} from "../../stats/statistics";

const BAR_ROW = 18;
const BAR_LABEL = 52;
const BAR_VALUE = 40;

type Tooltip = (text: string) => void;

const LineChart: FC<{
  kind: "population" | "satisfaction";
  history: HistoryPoint[];
  onTooltip: Tooltip;
}> = ({ kind, history, onTooltip }) => {
  const { t } = useTranslation();
  const select = (point: HistoryPoint) => point[kind];
  const yMax =
    kind === "satisfaction"
      ? 100
      : niceMax(Math.max(0, ...history.map(select)));
  const points = chartPoints(history, select, yMax);
  const { width, height, left, right, bottom } = CHART_BOX;
  const base = height - bottom;
  return (
    <figure className="statistics-chart no-margin">
      <figcaption className="small-text">{t(`statistics.${kind}`)}</figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={t(`statistics.${kind}`)}
        data-testid={`statistics-chart-${kind}`}
      >
        <line
          className="axis"
          x1={left}
          x2={width - right}
          y1={base}
          y2={base}
        />
        <line
          className="axis"
          x1={left}
          x2={left}
          y1={CHART_BOX.top}
          y2={base}
        />
        <text x={left - 4} y={CHART_BOX.top + 4} textAnchor="end">
          {yMax}
        </text>
        <text x={left - 4} y={base} textAnchor="end">
          0
        </text>
        {history.length > 0 && (
          <>
            <text x={left} y={height - 6}>
              {formatShortDate(history[0].week)}
            </text>
            <text x={width - right} y={height - 6} textAnchor="end">
              {formatShortDate(history[history.length - 1].week)}
            </text>
          </>
        )}
        <path className={`line line-${kind}`} d={linePath(points)} />
        {points.map((point) => {
          const text = historyTooltip(t, kind, point);
          const show = () => onTooltip(text);
          return (
            <circle
              key={point.week}
              className="point"
              cx={point.x}
              cy={point.y}
              r={4}
              tabIndex={0}
              role="img"
              aria-label={text}
              data-testid={`statistics-point-${kind}`}
              onFocus={show}
              onMouseEnter={show}
              onClick={show}
            />
          );
        })}
      </svg>
    </figure>
  );
};

const AgePyramid: FC<{ bands: number[]; onTooltip: Tooltip }> = ({
  bands,
  onTooltip,
}) => {
  const { t } = useTranslation();
  const width = CHART_BOX.width;
  const lengths = barLengths(bands, width - BAR_LABEL - BAR_VALUE);
  const height = Math.max(1, bands.length) * BAR_ROW;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="group"
      aria-label={t("statistics.age")}
      data-testid="statistics-age"
    >
      {bands.map((count, band) => {
        // the youngest band is at the bottom
        const y = (bands.length - 1 - band) * BAR_ROW;
        const text = ageTooltip(t, band, count);
        const show = () => onTooltip(text);
        return (
          <g key={band}>
            <text x={BAR_LABEL - 6} y={y + 13} textAnchor="end">
              {ageRange(band)}
            </text>
            <rect
              className="bar"
              x={BAR_LABEL}
              y={y + 2}
              width={Math.max(lengths[band], 1)}
              height={BAR_ROW - 4}
              tabIndex={0}
              role="img"
              aria-label={text}
              data-testid="statistics-bar"
              data-count={count}
              onFocus={show}
              onMouseEnter={show}
              onClick={show}
            />
            <text x={BAR_LABEL + Math.max(lengths[band], 1) + 4} y={y + 13}>
              {count}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

const FOOD_STAGES = ["Child", "Adult", "Retired"] as const;
const STAGE_KEYS = {
  Child: "children",
  Adult: "adults",
  Retired: "retirees",
} as const;

// the recorded food of one week: stock, production, demand, consumed, unmet, lost
const FoodSection: FC<{ report: FoodReport }> = ({ report }) => {
  const { t, i18n } = useTranslation();
  const row = (
    key: string,
    label: string,
    value: number,
    detail = "",
    rounding: Rounding = "round",
  ) => (
    <tr key={key} data-testid={`food-${key}`} data-value={value}>
      <td>{label}</td>
      <td className="right-align">
        {formatAmount(value, rounding, i18n.language)}
      </td>
      <td className="small-text">{detail}</td>
    </tr>
  );
  const head = (key: string) => (
    <tr>
      <th colSpan={3}>{t(`statistics.food.${key}`)}</th>
    </tr>
  );
  const { byStage } = report.consumed;
  return (
    <table className="small-text no-margin" data-testid="statistics-food">
      <tbody>
        {head("stock")}
        {row(
          "opening",
          t("statistics.food.opening"),
          report.opening,
          "",
          "floor",
        )}
        {row(
          "closing",
          t("statistics.food.closing"),
          report.closing,
          "",
          "floor",
        )}
        {head("production")}
        {report.production.map(({ type, amount: produced }) =>
          row(`production-${type}`, t(`building.${type}.name`), produced),
        )}
        {head("demand")}
        {FOOD_STAGES.map((stage) => {
          const { headcount, demand } = report.demand[stage];
          return row(
            `demand-${stage}`,
            t(`statistics.food.${STAGE_KEYS[stage]}`),
            demand,
            t("statistics.food.people", { count: headcount }),
          );
        })}
        {head("consumed")}
        {row("consumed", t("statistics.food.total"), report.consumed.total)}
        {byStage &&
          FOOD_STAGES.map((stage) =>
            row(
              `consumed-${stage}`,
              t(`statistics.food.${STAGE_KEYS[stage]}`),
              byStage[stage],
            ),
          )}
        {head("unmet")}
        {row(
          "unmet",
          t("statistics.food.unmetDemand"),
          report.unmet,
          "",
          "ceil",
        )}
        {head("lost")}
        {row("lost", t("statistics.food.lostFood"), report.lost)}
      </tbody>
    </table>
  );
};

// the construction sites of one week: the number per status; the waiting ones
// can be marked on the map
const ConstructionSection: FC<{
  sites: SiteReport[];
  onHighlight: (query: HighlightQuery) => void;
}> = ({ sites, onHighlight }) => {
  const { t } = useTranslation();
  const counts = countSitesByStatus(sites);
  // the sites waiting for materials by the material they miss
  const byMaterial = new Map<SiteMaterial, number>();
  for (const { status, missing } of sites) {
    if (status === "waitingForMaterials" && missing) {
      byMaterial.set(missing, (byMaterial.get(missing) ?? 0) + 1);
    }
  }
  const rows: {
    key: string;
    count: number;
    text: string;
    query?: HighlightQuery;
  }[] = SITE_STATUSES.filter(
    (status): status is "working" | WaitingStatus =>
      status !== "finished" && status !== "waitingForMaterials",
  )
    .filter((status) => counts[status] > 0)
    .map((status) => ({
      key: status,
      count: counts[status],
      text: t(`statistics.construction.${status}`, { count: counts[status] }),
      ...(status !== "working" && {
        query: { kind: "constructionSites", status } as const,
      }),
    }));
  const materialRows = (Object.keys(emptyResources) as SiteMaterial[]).flatMap(
    (material) => {
      const count = byMaterial.get(material);
      return count
        ? [
            {
              key: `waitingForMaterials-${material}`,
              count,
              text: t("statistics.construction.waitingForMaterial", {
                count,
                material: t(`demolish.resources.${material}`),
              }),
              query: {
                kind: "constructionSites",
                status: "waitingForMaterials",
                material,
              } as const,
            },
          ]
        : [];
    },
  );
  return (
    <div data-testid="statistics-construction">
      {[...rows, ...materialRows].map(({ key, count, text, query }) => (
        <div
          key={key}
          className="row no-wrap"
          data-testid={`sites-${key}`}
          data-count={count}
        >
          <span className="max small-text bold">{text}</span>
          {query && (
            <button
              type="button"
              className="small border no-margin"
              data-testid={`show-${key}`}
              onClick={() => onHighlight(query)}
            >
              {t("statistics.overview.action.highlight")}
            </button>
          )}
        </div>
      ))}
      {sites
        .filter(({ extension }) => extension)
        .map(({ id, type, extension, percent }) => (
          <div
            key={id}
            className="small-text"
            data-testid={`site-extension-${id}`}
          >
            {t("statistics.construction.extension", {
              extension: t(`extensions.${extension}.name`),
              building: t(buildingKey(type, "name")),
              percent,
            })}
          </div>
        ))}
      {sites.length === 0 && (
        <div className="small-text">{t("statistics.construction.none")}</div>
      )}
    </div>
  );
};

// the average condition of the city and the buildings below 100 %
const ConditionSection: FC<{
  onHighlight: (query: HighlightQuery) => void;
}> = ({ onHighlight }) => {
  const { t } = useTranslation();
  const { average, neglected } = getCityCondition(getPlacedBuildings());
  return (
    <div data-testid="statistics-condition">
      <div className="row no-wrap">
        <span className="max small-text">
          {t("statistics.construction.condition")}
        </span>
        <b data-testid="condition-average">{Math.round(average)} %</b>
      </div>
      <div className="row no-wrap">
        <span className="max small-text">
          {t("statistics.construction.neglected")}
        </span>
        <b data-testid="condition-neglected">{neglected}</b>
        {neglected > 0 && (
          <button
            type="button"
            className="small border no-margin"
            data-testid="show-neglected"
            onClick={() => onHighlight({ kind: "neglected" })}
          >
            {t("statistics.overview.action.highlight")}
          </button>
        )}
      </div>
    </div>
  );
};

const ENERGY_SOURCES = [
  "solar",
  "wind",
  "hydrogen",
  "pumpedStorage",
  "other",
] as const;

// the energy of the last week: generation per source, weather, use, storages
// as a sum and the buildings without energy (no lists; the map marks them)
const EnergySection: FC<{
  state: GameState;
  onHighlight: (query: HighlightQuery) => void;
}> = ({ state, onHighlight }) => {
  const { t, i18n } = useTranslation();
  const amount = (value: number, rounding: Rounding = "round") =>
    formatAmount(value, rounding, i18n.language);
  const report = state.energyReport;
  const storages = report?.storages ?? [];
  const empty = storages.filter((storage) => storage.stored <= 0).length;
  const listing = getNetworkListingOfWeek();
  const row = (
    key: string,
    label: string,
    value: string,
    button?: ReactNode,
  ) => (
    <div className="row no-wrap" key={key} data-testid={`energy-${key}`}>
      <span className="max small-text">{label}</span>
      <b data-testid={`energy-${key}-value`}>{value}</b>
      {button}
    </div>
  );
  return (
    <div data-testid="statistics-energy">
      <h6 className="small no-margin">{t("statistics.energy.generation")}</h6>
      {ENERGY_SOURCES.filter(
        (source) => (report?.sources[source] ?? 0) > 0,
      ).map((source) =>
        row(
          source,
          t(`statistics.energy.${source}`),
          amount(report!.sources[source]),
        ),
      )}
      {row("produced", t("status.produced"), amount(state.energyProduced))}
      {report &&
        row(
          "weather",
          t("statistics.energy.weather"),
          t("statistics.energy.weatherValue", {
            type: t(`weather.${report.weather.type}`),
            sun: formatFactor(report.weather.sun),
            wind: formatFactor(report.weather.wind),
          }),
        )}
      {row("used", t("statistics.energy.used"), amount(state.energyUsed))}
      {row(
        "storages",
        t("statistics.energy.storages"),
        storages.length === 0
          ? t("statistics.energy.noStorages")
          : t("statistics.energy.storagesValue", {
              stored: amount(state.energyStored, "floor"),
              capacity: amount(state.energyCapacity, "floor"),
              count: storages.length,
            }),
        empty > 0 && (
          <button
            type="button"
            className="small border no-margin"
            data-testid="show-emptyStorages"
            data-count={empty}
            onClick={() => onHighlight({ kind: "emptyStorages" })}
          >
            {t("statistics.overview.action.highlight")}
          </button>
        ),
      )}
      {row(
        "withoutEnergy",
        t("statistics.energy.withoutEnergy"),
        String(state.buildingsWithoutEnergy),
        state.buildingsWithoutEnergy > 0 && (
          <button
            type="button"
            className="small border no-margin"
            data-testid="show-withoutEnergy"
            onClick={() => onHighlight({ kind: "withoutEnergy" })}
          >
            {t("statistics.overview.action.highlight")}
          </button>
        ),
      )}
      {listing.visible && (
        <div data-testid="energy-networks">
          <h6 className="small no-margin">{t("statistics.energy.networks")}</h6>
          {listing.networks.map((network, index) => (
            <div
              className="row no-wrap"
              key={network.oldest}
              data-testid={`energy-network-${index}`}
              data-missing={network.missing}
            >
              <span className="max small-text">
                {network.missing > 0 || network.unpowered > 0
                  ? t("statistics.energy.networkDetails", {
                      missing: amount(network.missing, "ceil"),
                      count: network.unpowered,
                    })
                  : ""}
              </span>
              <b>
                {t("statistics.energy.networkValue", {
                  used: amount(network.used),
                  produced: amount(network.produced),
                })}
              </b>
            </div>
          ))}
          {listing.notConnected > 0 && (
            <div
              className="small-text"
              data-testid="energy-network-not-connected"
            >
              {t("statistics.energy.networkNotConnected", {
                count: listing.notConnected,
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const points = (value: number) => formatSigned(value, undefined, "±0");

// the recorded ecology of one week: start → end and where the change came from
const EcologySection: FC<{ report: EcologyReport }> = ({ report }) => {
  const { t } = useTranslation();
  const percent = (value: number) => `${formatAmount(value)} %`;
  return (
    <div data-testid="statistics-ecology" data-closing={report.closing}>
      <div className="row no-wrap">
        <span className="max" data-testid="ecology-range">
          {t("statistics.ecology.range", {
            opening: percent(report.opening),
            closing: percent(report.closing),
          })}
        </span>
        <b data-testid="ecology-change">{points(report.change)}</b>
      </div>
      <table className="small-text no-margin">
        <tbody>
          {report.sources.map(
            ({ kind, type, tiles, ecologyPerTile, points: value }) => (
              <tr
                key={`${kind}-${type}`}
                data-testid={`ecology-source-${kind}${type ? `-${type}` : ""}`}
                data-points={value}
              >
                <td>
                  {t(`statistics.ecology.${kind}`, {
                    name: type ? t(`building.${type}.name`) : "",
                  })}
                </td>
                <td className="small-text">
                  {t("statistics.ecology.tiles", {
                    tiles,
                    ecology: formatSigned(ecologyPerTile),
                  })}
                </td>
                <td className="right-align">{points(value)}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
};

// the daily life of the last week: free labor, workforce split and the
// residents who are overloaded or lack leisure
const DailyLifeSection: FC<{ report: DailyLifeReport }> = ({ report }) => {
  const { t } = useTranslation();
  return (
    <div data-testid="statistics-daily-life">
      <h6 className="small no-margin">
        {t("statistics.overview.dailyLife.title")}
      </h6>
      <div className="row no-wrap">
        <span className="max small-text">
          {t("statistics.overview.dailyLife.free")}
        </span>
        <b data-testid="daily-life-free-share">
          {report.freeShare === null
            ? t("statistics.overview.dailyLife.freeNone")
            : `${Math.floor(report.freeShare)} %`}
        </b>
      </div>
      <ul className="satisfaction-factors">
        {report.workforce.map(({ area, count, share }) => (
          <li key={area} data-testid={`daily-life-workforce-${area}`}>
            <div className="row no-wrap small-text">
              <span className="max">
                {t(`statistics.overview.area.${area}`)}
              </span>
              <span>
                {t("statistics.overview.dailyLife.workforce", {
                  count,
                  share: Math.round(share),
                })}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <div className="small-text" data-testid="daily-life-overloaded">
        {t("statistics.overview.dailyLife.overloaded", {
          count: report.overloaded,
          parents: report.overloadedParents,
        })}
      </div>
      <div className="small-text" data-testid="daily-life-without-access">
        {t("statistics.overview.dailyLife.withoutAccess", {
          count: report.withoutAccess,
        })}
      </div>
      <div className="small-text" data-testid="daily-life-partial-access">
        {t("statistics.overview.dailyLife.partialAccess", {
          count: report.partialAccess,
        })}
      </div>
      <div className="table-scroll">
        <table
          className="small-text no-margin"
          data-testid="daily-life-offers"
          aria-label={t("statistics.overview.leisure.title")}
        >
          <thead>
            <tr>
              <th>{t("statistics.overview.leisure.title")}</th>
              <th className="right-align">
                {t("statistics.overview.leisure.residents")}
              </th>
              <th className="right-align">
                {t("statistics.overview.leisure.served")}
              </th>
              <th className="right-align">
                {t("statistics.overview.leisure.partly")}
              </th>
              <th className="right-align">
                {t("statistics.overview.leisure.without")}
              </th>
              <th className="right-align">
                {t("statistics.overview.leisure.used")}
              </th>
            </tr>
          </thead>
          <tbody>
            {report.offers.map((offer) => (
              <tr
                key={offer.offer}
                data-testid={`daily-life-offer-${offer.offer}`}
              >
                <td>{getOfferName(t, offer.offer)}</td>
                <td className="right-align">{offer.eligible}</td>
                <td className="right-align">{offer.served}</td>
                <td className="right-align">{offer.partly}</td>
                <td className="right-align">{offer.without}</td>
                <td className="right-align">
                  {formatAmount(offer.used)} / {formatAmount(offer.capacity)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const OverviewGrid: FC<{
  tiles: OverviewTile[];
  onOpen: (id: DetailTile) => void;
  onAction: (action: HintAction) => void;
}> = ({ tiles, onOpen, onAction }) => {
  const { t } = useTranslation();
  return (
    <div className="overview-grid" data-testid="statistics-overview">
      {tiles.map((tile) => {
        const change = getTileChange(tile);
        const texts = tile.hint && getHintTexts(t, tile.hint);
        const content = (
          <>
            <span className="overview-name small-text">
              {t(`statistics.overview.tiles.${tile.id}`)}
            </span>
            <b className="overview-value" data-testid={`value-${tile.id}`}>
              {getTileValue(t, tile)}
            </b>
            {tile.id === "population" && (
              <span className="small-text" data-testid="city-size-population">
                {t(`citySize.${tile.citySize}`)}
              </span>
            )}
            {change !== undefined && (
              <span
                className="small-text"
                title={t("statistics.overview.change")}
                data-testid={`change-${tile.id}`}
              >
                {change}
              </span>
            )}
            <span className="overview-status small-text">
              <i aria-hidden="true">{STATUS_ICONS[tile.status]}</i>
              {t(`statistics.overview.status.${tile.status}`)}
            </span>
          </>
        );
        return (
          <div
            key={tile.id}
            className={`overview-tile overview-${tile.status}`}
            data-testid={`overview-${tile.id}`}
            data-status={tile.status}
          >
            {hasDetail(tile.id) ? (
              <button
                type="button"
                className="overview-detail"
                data-testid={`detail-${tile.id}`}
                onClick={() => onOpen(tile.id as DetailTile)}
              >
                {content}
              </button>
            ) : (
              <div className="overview-detail">{content}</div>
            )}
            {tile.hint && texts && (
              <div className="overview-hint" data-testid={`hint-${tile.id}`}>
                <span className="small-text" data-testid={`cause-${tile.id}`}>
                  {texts.cause}
                </span>
                {texts.hint && (
                  <span
                    className="small-text"
                    data-testid={`hint-text-${tile.id}`}
                  >
                    {texts.hint}
                  </span>
                )}
                {tile.hint.action && (
                  <button
                    type="button"
                    className="small border"
                    data-testid={`hint-action-${tile.id}`}
                    data-action={tile.hint.action.kind}
                    onClick={() => onAction(tile.hint!.action!)}
                  >
                    {texts.action}
                  </button>
                )}
                {tile.hint.extra && (
                  <button
                    type="button"
                    className="small border"
                    data-testid={`hint-extra-${tile.id}`}
                    data-action={tile.hint.extra.kind}
                    onClick={() => onAction(tile.hint!.extra!)}
                  >
                    {texts.extra}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

// the recent / all toggle of the history charts
const RangeToggle: FC<{ all: boolean; onChange: (all: boolean) => void }> = ({
  all,
  onChange,
}) => {
  const { t } = useTranslation();
  return (
    <div className="row no-wrap statistics-toggle">
      <button
        type="button"
        className={all ? "border small" : "small"}
        aria-pressed={!all}
        data-testid="statistics-recent"
        onClick={() => onChange(false)}
      >
        {t("statistics.recent")}
      </button>
      <button
        type="button"
        className={all ? "small" : "border small"}
        aria-pressed={all}
        data-testid="statistics-all"
        onClick={() => onChange(true)}
      >
        {t("statistics.all")}
      </button>
    </div>
  );
};

// the sums of the schools and the children without a place; the schools and
// homes behind a gap can be marked on the map
const EducationSection: FC<{
  state: GameState;
  onHighlight: (query: HighlightQuery) => void;
}> = ({ state, onHighlight }) => {
  const { t } = useTranslation();
  const sums = getEducationSummary(state);
  const rows: [string, string][] = [
    ["schools", String(sums.schools)],
    ["teachers", `${sums.teachers} / ${sums.maxTeachers}`],
    ["places", `${sums.used} / ${sums.places}`],
    ["waiting", String(sums.waiting)],
    ["withoutSchool", String(sums.withoutSchool)],
  ];
  const gapCount = (gap: SchoolGap) =>
    state.schools.filter((school) => getSchoolGap(school) === gap).length;
  const buttons: { id: string; count: number; query: HighlightQuery }[] = [
    {
      id: "tooFewTeachers",
      count: gapCount("tooFewTeachers"),
      query: { kind: "schools", gap: "tooFewTeachers" },
    },
    {
      id: "full",
      count: gapCount("full"),
      query: { kind: "schools", gap: "full" },
    },
    {
      id: "homesWithoutSchool",
      count: state.schoolGaps.homes.length,
      query: { kind: "homesWithoutSchool" },
    },
  ];
  return (
    <div data-testid="statistics-education">
      {rows.map(([id, value]) => (
        <div
          key={id}
          className="row no-wrap"
          data-testid={`education-${id}`}
          data-value={value}
        >
          <span className="max small-text">
            {t(`statistics.education.${id}`)}
          </span>
          <b>{value}</b>
        </div>
      ))}
      {buttons
        .filter(({ count }) => count > 0)
        .map(({ id, query }) => (
          <div key={id} className="row no-wrap">
            <span className="max small-text">
              {t(`statistics.education.show.${id}`)}
            </span>
            <button
              type="button"
              className="small border no-margin"
              data-testid={`show-${id}`}
              onClick={() => onHighlight(query)}
            >
              {t("statistics.overview.action.highlight")}
            </button>
          </div>
        ))}
    </div>
  );
};

// The statistics view: an overview of colored tiles and the detail pages of
// population, satisfaction, food and construction. Reads the statistics store;
// `week` makes it update with every weekly tick.
export const StatisticsView: FC<{
  week: number;
  state: GameState;
  onClose: () => void;
  onSelectSite: (center: HexCoordinates) => void;
  onHighlight: (query: HighlightQuery) => void;
  onOpenBuildMenu: (category: BuildingCategory) => void;
  onNewCity: () => void;
  onExportCity: () => void;
}> = ({
  week,
  state,
  onClose,
  onSelectSite,
  onHighlight,
  onOpenBuildMenu,
  onNewCity,
  onExportCity,
}) => {
  const { t } = useTranslation();
  const [confirmingNewCity, setConfirmingNewCity] = useState(false);
  const [page, setPage] = useState<DetailTile | undefined>();
  const [all, setAll] = useState(false);
  const [tooltip, setTooltip] = useState("");
  // the selected week; undefined follows the latest completed week
  const [selected, setSelected] = useState<number | undefined>();
  const {
    history: full,
    ageBands,
    lifeStageCounts,
    foodReports,
    siteReports,
    ecologyReports,
  } = getStatistics();
  const history = visibleHistory(full, all);
  const found = foodReports.findIndex((report) => report.week === selected);
  const index = found >= 0 ? found : foodReports.length - 1;
  const report = foodReports[index] as FoodReport | undefined;
  const ecology = ecologyReports[ecologyReports.length - 1] as
    | EcologyReport
    | undefined;
  const step = (offset: number) =>
    setSelected(foodReports[index + offset].week);
  const previousSatisfaction = full[full.length - 2]?.satisfaction;
  const hintOverride = getHintOverride();
  const tiles = getOverviewTiles(state, previousSatisfaction).map((tile) =>
    hintOverride && tile.id === "satisfaction"
      ? { ...tile, status: "red" as const, hint: hintOverride }
      : tile,
  );
  const runAction = (action: HintAction) => {
    if (action.kind === "detail") {
      setPage(action.page);
    } else if (action.kind === "site") {
      onSelectSite(action.center);
    } else if (action.kind === "highlight") {
      onHighlight(action.query);
    } else {
      onOpenBuildMenu(action.category);
    }
  };
  const foodHint = tiles.find((tile) => tile.id === "food")?.hint;
  const foodTexts = foodHint && getHintTexts(t, foodHint);
  const dailyLife = getDailyLifeReport(state);
  const tooltipLine = (
    <div
      className="small-text statistics-tooltip"
      role="status"
      data-testid="statistics-tooltip"
    >
      {tooltip}
    </div>
  );
  return (
    <div
      id="statistics-view"
      className="hud-glass hud-panel statistics-view"
      data-hud
      data-week={week}
      data-page={page ?? "overview"}
      data-testid="statistics-view"
    >
      <div className="row no-wrap panel-header">
        {page && (
          <button
            type="button"
            className="transparent small"
            data-testid="statistics-back"
            onClick={() => setPage(undefined)}
          >
            {t("statistics.overview.back")}
          </button>
        )}
        <h6 className="max no-margin">
          {page
            ? t(`statistics.overview.tiles.${page}`)
            : t("statistics.title")}
        </h6>
        <button
          type="button"
          className="transparent circle small"
          aria-label={t("statistics.close")}
          data-testid="statistics-close"
          onClick={onClose}
        >
          <i aria-hidden="true">close</i>
        </button>
      </div>
      {page === undefined && (
        <OverviewGrid tiles={tiles} onOpen={setPage} onAction={runAction} />
      )}
      {page === undefined && (
        <nav className="right-align">
          <button
            type="button"
            className="border small"
            data-testid="export-city"
            onClick={onExportCity}
          >
            {t("save.exportButton")}
          </button>
          <button
            type="button"
            className="border small"
            data-testid="new-city"
            onClick={() => setConfirmingNewCity(true)}
          >
            {t("save.newCityButton")}
          </button>
        </nav>
      )}
      {confirmingNewCity && (
        <NewCityDialog
          week={state.week}
          population={state.population}
          onConfirm={onNewCity}
          onCancel={() => setConfirmingNewCity(false)}
        />
      )}
      {(page === "food" || page === "construction") && (
        <div className="row no-wrap" data-testid="statistics-week-selector">
          <button
            type="button"
            className="transparent circle small"
            aria-label={t("statistics.previousWeek")}
            disabled={index <= 0}
            data-testid="statistics-week-previous"
            onClick={() => step(-1)}
          >
            <i aria-hidden="true">chevron_left</i>
          </button>
          <div
            className="max center-align"
            role="status"
            data-testid="statistics-week"
            data-week={report?.week}
          >
            {report
              ? t("statistics.week", {
                  week: report.week,
                  date: formatShortDate(report.week),
                })
              : t("statistics.noWeek")}
          </div>
          <button
            type="button"
            className="transparent circle small"
            aria-label={t("statistics.nextWeek")}
            disabled={index >= foodReports.length - 1}
            data-testid="statistics-week-next"
            onClick={() => step(1)}
          >
            <i aria-hidden="true">chevron_right</i>
          </button>
        </div>
      )}
      {page === "food" && foodHint && foodTexts && (
        <div className="overview-hint" data-testid="food-cause-line">
          <span className="small-text" data-testid="food-cause">
            {foodTexts.cause}
          </span>
          <span className="small-text">{foodTexts.hint}</span>
          {foodHint.action && (
            <button
              type="button"
              className="small border"
              data-testid="food-cause-action"
              data-action={foodHint.action.kind}
              onClick={() => runAction(foodHint.action!)}
            >
              {foodTexts.action}
            </button>
          )}
        </div>
      )}
      {page === "food" && report && <FoodSection report={report} />}
      {page === "energy" && (
        <EnergySection state={state} onHighlight={onHighlight} />
      )}
      {page === "construction" && (
        <ConstructionSection
          sites={
            siteReports.find((sites) => sites.week === report?.week)?.sites ??
            []
          }
          onHighlight={onHighlight}
        />
      )}
      {page === "construction" && (
        <ConditionSection onHighlight={onHighlight} />
      )}
      {page === "education" && (
        <EducationSection state={state} onHighlight={onHighlight} />
      )}
      {page === "satisfaction" && (
        <>
          <div data-testid="statistics-satisfaction-week">
            <div className="row no-wrap">
              <span className="max small-text">{t("satisfaction.note")}</span>
              <b data-testid="statistics-satisfaction-total">
                {Math.round(state.satisfaction)} %
              </b>
            </div>
            <FactorList
              factors={state.satisfactionFactors}
              hints={getFactorHints(state)}
              onAction={runAction}
            />
          </div>
          {dailyLife && <DailyLifeSection report={dailyLife} />}
          <h6 className="small no-margin">{t("statistics.ecology.title")}</h6>
          {ecology && <EcologySection report={ecology} />}
        </>
      )}
      {(page === "population" || page === "satisfaction") && (
        <>
          <h6 className="small no-margin">{t("statistics.section")}</h6>
          <RangeToggle all={all} onChange={setAll} />
          <LineChart kind={page} history={history} onTooltip={setTooltip} />
        </>
      )}
      {page === "population" && (
        <>
          <div className="small-text" data-testid="statistics-changes">
            {t("statistics.changes", state.populationChanges)}
          </div>
          <h6 className="small no-margin">{t("statistics.age")}</h6>
          <AgePyramid bands={ageBands} onTooltip={setTooltip} />
          <div className="small-text" data-testid="statistics-stages">
            {t("statistics.stages", {
              children: lifeStageCounts.Child,
              adults: lifeStageCounts.Adult,
              retirees: lifeStageCounts.Retired,
            })}
          </div>
        </>
      )}
      {(page === "population" || page === "satisfaction") && (
        <>
          {tooltipLine}
          <table className="visually-hidden" data-testid="statistics-table">
            <caption>{t("statistics.section")}</caption>
            <thead>
              <tr>
                <th>{t("statistics.date")}</th>
                <th>{t(`statistics.${page}`)}</th>
              </tr>
            </thead>
            <tbody>
              {history.map((point) => (
                <tr key={point.week}>
                  <td>{formatShortDate(point.week)}</td>
                  <td>{Math.round(point[page])}</td>
                </tr>
              ))}
            </tbody>
            {page === "population" && (
              <tbody>
                {ageBands.map((count, band) => (
                  <tr key={band}>
                    <td>{ageRange(band)}</td>
                    <td>{count}</td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </>
      )}
    </div>
  );
};
