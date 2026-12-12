import { useState, type FC } from "react";
import { useTranslation } from "react-i18next";
import { formatShortDate } from "./calendar";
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
import { getStatistics } from "./statisticsStore";
import { getPlacedBuilding, type HexCoordinates } from "./board";
import { FactorList } from "./FactorList";
import {
  SITE_STATUSES,
  countSitesByStatus,
  type EcologyReport,
  type FoodReport,
  type HistoryPoint,
  type SiteReport,
} from "./statistics";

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

const amount = (value: number) => String(Math.round(value * 100) / 100);

const FOOD_STAGES = ["Child", "Adult", "Retired"] as const;
const STAGE_KEYS = {
  Child: "children",
  Adult: "adults",
  Retired: "retirees",
} as const;

// the recorded food of one week: stock, production, demand, consumed, unmet, lost
const FoodSection: FC<{ report: FoodReport }> = ({ report }) => {
  const { t } = useTranslation();
  const row = (key: string, label: string, value: number, detail = "") => (
    <tr key={key} data-testid={`food-${key}`} data-value={value}>
      <td>{label}</td>
      <td className="right-align">{amount(value)}</td>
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
        {row("opening", t("statistics.food.opening"), report.opening)}
        {row("closing", t("statistics.food.closing"), report.closing)}
        {head("production")}
        {report.production.map(({ type, amount: produced }) =>
          row(`production-${type}`, t(`building.${type}.name`), produced),
        )}
        {head("demand")}
        {FOOD_STAGES.map((stage) => {
          const { headcount, rate, demand } = report.demand[stage];
          return row(
            `demand-${stage}`,
            t(`statistics.food.${STAGE_KEYS[stage]}`),
            demand,
            `${headcount} × ${amount(rate)}`,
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
        {row("unmet", t("statistics.food.unmetDemand"), report.unmet)}
        {head("lost")}
        {row("lost", t("statistics.food.lostFood"), report.lost)}
      </tbody>
    </table>
  );
};

// the construction sites of one week grouped by status; a site that is still
// on the map selects itself, a gone one has no map action
const ConstructionSection: FC<{
  sites: SiteReport[];
  onSelectSite: (center: HexCoordinates) => void;
}> = ({ sites, onSelectSite }) => {
  const { t } = useTranslation();
  const counts = countSitesByStatus(sites);
  return (
    <div data-testid="statistics-construction">
      {SITE_STATUSES.filter((status) => counts[status] > 0).map((status) => (
        <div key={status} data-testid={`sites-${status}`}>
          <div className="small-text bold">
            {t(`statistics.construction.${status}`, {
              count: counts[status],
            })}
          </div>
          {sites
            .filter((site) => site.status === status)
            .map((site) => {
              const onMap =
                getPlacedBuilding(site.center)?.sequence === site.id;
              const label = t("statistics.construction.site", {
                type: t(`building.${site.type}.name`),
                id: site.id,
                percent: site.percent,
                builders: site.builders,
              });
              return (
                <button
                  key={site.id}
                  type="button"
                  className="small border no-margin"
                  disabled={!onMap}
                  title={onMap ? label : t("statistics.construction.gone")}
                  data-testid="statistics-site"
                  data-site-id={site.id}
                  onClick={() => onSelectSite(site.center)}
                >
                  {label}
                </button>
              );
            })}
        </div>
      ))}
      {sites.length === 0 && (
        <div className="small-text">{t("statistics.construction.none")}</div>
      )}
    </div>
  );
};

const points = (value: number) => {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0
    ? "±0"
    : `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}`;
};

// the recorded ecology of one week: start → end and where the change came from
const EcologySection: FC<{ report: EcologyReport }> = ({ report }) => {
  const { t } = useTranslation();
  const percent = (value: number) => `${Math.round(value * 10) / 10} %`;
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
                    ecology: ecologyPerTile,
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

// The statistics view: history charts of population and satisfaction and the
// population by age. Reads the statistics store; `week` makes it update with
// every weekly tick.
export const StatisticsView: FC<{
  week: number;
  onClose: () => void;
  onSelectSite: (center: HexCoordinates) => void;
}> = ({ week, onClose, onSelectSite }) => {
  const { t } = useTranslation();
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
    satisfactionReports,
  } = getStatistics();
  const history = visibleHistory(full, all);
  const found = foodReports.findIndex((report) => report.week === selected);
  const index = found >= 0 ? found : foodReports.length - 1;
  const report = foodReports[index] as FoodReport | undefined;
  const ecology = ecologyReports.find((r) => r.week === report?.week);
  const satisfactionWeek = satisfactionReports.find(
    (r) => r.week === report?.week,
  );
  const step = (offset: number) =>
    setSelected(foodReports[index + offset].week);
  return (
    <div
      id="statistics-view"
      className="hud-glass hud-panel statistics-view"
      data-hud
      data-week={week}
      data-testid="statistics-view"
    >
      <div className="row no-wrap panel-header">
        <h6 className="max no-margin">{t("statistics.title")}</h6>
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
      <h6 className="small no-margin">{t("statistics.food.title")}</h6>
      {report && <FoodSection report={report} />}
      <h6 className="small no-margin">{t("statistics.construction.title")}</h6>
      <ConstructionSection
        sites={
          siteReports.find((sites) => sites.week === report?.week)?.sites ?? []
        }
        onSelectSite={onSelectSite}
      />
      <h6 className="small no-margin">{t("statistics.ecology.title")}</h6>
      {ecology && <EcologySection report={ecology} />}
      <h6 className="small no-margin">{t("statistics.satisfactionTitle")}</h6>
      {satisfactionWeek && (
        <div data-testid="statistics-satisfaction-week">
          <div className="row no-wrap">
            <span className="max small-text">{t("satisfaction.note")}</span>
            <b data-testid="statistics-satisfaction-total">
              {Math.round(satisfactionWeek.satisfaction)} %
            </b>
          </div>
          <FactorList factors={satisfactionWeek.factors} />
        </div>
      )}
      <h6 className="small no-margin">{t("statistics.section")}</h6>
      <div className="row no-wrap statistics-toggle">
        <button
          type="button"
          className={all ? "border small" : "small"}
          aria-pressed={!all}
          data-testid="statistics-recent"
          onClick={() => setAll(false)}
        >
          {t("statistics.recent")}
        </button>
        <button
          type="button"
          className={all ? "small" : "border small"}
          aria-pressed={all}
          data-testid="statistics-all"
          onClick={() => setAll(true)}
        >
          {t("statistics.all")}
        </button>
      </div>
      <LineChart kind="population" history={history} onTooltip={setTooltip} />
      <LineChart kind="satisfaction" history={history} onTooltip={setTooltip} />
      <h6 className="small no-margin">{t("statistics.age")}</h6>
      <AgePyramid bands={ageBands} onTooltip={setTooltip} />
      <div className="small-text" data-testid="statistics-stages">
        {t("statistics.stages", {
          children: lifeStageCounts.Child,
          adults: lifeStageCounts.Adult,
          retirees: lifeStageCounts.Retired,
        })}
      </div>
      <div
        className="small-text statistics-tooltip"
        role="status"
        data-testid="statistics-tooltip"
      >
        {tooltip}
      </div>
      <table className="visually-hidden" data-testid="statistics-table">
        <caption>{t("statistics.section")}</caption>
        <thead>
          <tr>
            <th>{t("statistics.date")}</th>
            <th>{t("statistics.population")}</th>
            <th>{t("statistics.satisfaction")}</th>
          </tr>
        </thead>
        <tbody>
          {history.map((point) => (
            <tr key={point.week}>
              <td>{formatShortDate(point.week)}</td>
              <td>{point.population}</td>
              <td>{Math.round(point.satisfaction)}</td>
            </tr>
          ))}
        </tbody>
        <tbody>
          {ageBands.map((count, band) => (
            <tr key={band}>
              <td>{ageRange(band)}</td>
              <td>{count}</td>
              <td />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
