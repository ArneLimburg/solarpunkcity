import { useEffect, useState, type FC, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { GameState } from "./game";
import { chipClassName } from "./buildingDetails";
import { formatLongDate, formatSessionTime, formatShortDate } from "./calendar";
import {
  formatConstructionSites,
  formatEnergy,
  formatFactor,
  formatFood,
  formatFreeRow,
  formatPercent,
  formatPlanks,
  formatPopulation,
  formatSatisfactionDetail,
  formatWood,
  formatWorkersButton,
  getFurtherStocks,
  WEATHER_ICONS,
} from "./hudFormat";
import { resourceIcons } from "./resourceIcons";

// name is the English identifier (test id), label the shown text
const Entry: FC<{
  name: string;
  label: string;
  icon: string;
  value: string;
  error?: boolean;
}> = ({ name, label, icon, value, error }) => (
  <span
    className={chipClassName(error)}
    title={label}
    aria-label={label}
    data-testid={`status-${name}`}
  >
    <i aria-hidden="true">{icon}</i>
    <span>{value}</span>
  </span>
);

const Row: FC<{
  name: string;
  label?: string; // defaults to name
  value: string;
  detail?: string;
  icon?: string;
  error?: boolean;
}> = ({ name, label = name, value, detail, icon, error }) => (
  <div data-testid={`row-${name}`} className={error ? "error-text" : undefined}>
    <div className="row no-wrap">
      {icon && <i aria-hidden="true">{icon}</i>}
      <span className="max">{label}</span>
      <span>{value}</span>
    </div>
    {detail && <div className="small-text">{detail}</div>}
  </div>
);

type Dropdown = "workers" | "more" | "date";

// mounted only while the dropdown is open: reads the clock when it opens and
// refreshes every second
const SessionTime: FC<{ sessionStart: number }> = ({ sessionStart }) => {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  return (
    <Row
      name="Session time"
      label={t("status.sessionTime")}
      value={formatSessionTime(now - sessionStart)}
    />
  );
};

const DropdownButton: FC<{
  id: Dropdown;
  open: boolean;
  error: boolean;
  label: ReactNode;
  onToggle: (id: Dropdown) => void;
  children: ReactNode;
}> = ({ id, open, error, label, onToggle, children }) => (
  <div className="hud-dropdown" data-hud>
    <button
      className={`border small ${error ? "error" : ""}`}
      aria-expanded={open}
      aria-controls={`hud-${id}`}
      data-testid={`hud-${id}-button`}
      onClick={() => onToggle(id)}
    >
      {label}
    </button>
    {open && (
      <div
        id={`hud-${id}`}
        className="hud-glass hud-panel hud-dropdown-panel"
        data-testid={`hud-${id}`}
      >
        {children}
      </div>
    )}
  </div>
);

export const StatusBar: FC<{ state: GameState; sessionStart: number }> = ({
  state,
  sessionStart,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState<Dropdown | undefined>();
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(undefined);
    };
    // does not stop the event, so the map still handles it
    const onPointerDown = (event: PointerEvent) => {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest(".hud-dropdown")
      ) {
        setOpen(undefined);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);
  const toggle = (id: Dropdown) => setOpen(open === id ? undefined : id);
  const { workforce } = state;
  const stocks = getFurtherStocks(state.resources);
  return (
    <div
      className="hud-glass hud"
      data-testid="hud"
      data-hud
      style={{ pointerEvents: "auto" }}
    >
      <div className="row no-wrap center-align">
        <Entry
          name="population"
          label={t("status.population")}
          icon="groups"
          value={formatPopulation(state)}
        />
        <Entry
          name="food"
          label={t("status.food")}
          icon={resourceIcons.food}
          value={formatFood(state, t)}
          error={state.foodBalance < 0}
        />
        <Entry
          name="wood"
          label={t("status.wood")}
          icon={resourceIcons.wood}
          value={formatWood(state)}
          error={state.capacity.wood === 0}
        />
        {state.capacity.planks > 0 && (
          <Entry
            name="planks"
            label={t("status.planks")}
            icon={resourceIcons.planks}
            value={formatPlanks(state)}
          />
        )}
        {(state.energyProduced > 0 || state.buildingsWithoutEnergy > 0) && (
          <Entry
            name="energy"
            label={t("status.energy")}
            icon={resourceIcons.energy}
            value={formatEnergy(state)}
            error={state.buildingsWithoutEnergy > 0}
          />
        )}
      </div>
      <div className="row no-wrap center-align">
        <DropdownButton
          id="workers"
          open={open === "workers"}
          error={state.laborFactor < 100}
          label={formatWorkersButton(state, t)}
          onToggle={toggle}
        >
          <h6 className="no-margin small">{t("status.lastWeek")}</h6>
          {workforce ? (
            <>
              <Row
                name="Food production"
                label={t("status.foodProduction")}
                value={String(workforce.food)}
              />
              <Row
                name="Construction"
                label={t("status.construction")}
                value={String(workforce.construction)}
              />
              <Row
                name="Production"
                label={t("status.production")}
                value={String(workforce.production)}
              />
              <Row
                name="Forestry"
                label={t("status.forestry")}
                value={String(workforce.forestry)}
              />
              <Row
                name="Free"
                label={t("status.free")}
                value={formatFreeRow(state, workforce)}
              />
            </>
          ) : (
            <div>{t("status.noWeeklyReport")}</div>
          )}
        </DropdownButton>
        <DropdownButton
          id="more"
          open={open === "more"}
          error={state.sitesWaitingForWood > 0}
          label={t("status.more")}
          onToggle={toggle}
        >
          <Row
            name="Ecology"
            label={t("status.ecology")}
            icon="eco"
            value={formatPercent(state.ecology)}
          />
          <Row
            name="Satisfaction"
            label={t("status.satisfaction")}
            icon="sentiment_satisfied"
            value={formatPercent(state.satisfaction)}
            detail={formatSatisfactionDetail(state, t)}
          />
          <Row
            name="Construction sites"
            label={t("status.constructionSites")}
            icon="construction"
            value={formatConstructionSites(state, t)}
            error={state.sitesWaitingForWood > 0}
          />
          {stocks.map((name) => (
            <Row
              key={name}
              name={name}
              icon={resourceIcons[name]}
              value={String(Math.floor(state.resources[name]))}
            />
          ))}
        </DropdownButton>
        <DropdownButton
          id="date"
          open={open === "date"}
          error={false}
          label={
            <>
              <i
                role="img"
                aria-label={t(`weather.${state.weather.type}`)}
                data-testid="hud-weather-icon"
                style={{ width: "1.5rem", flex: "none" }}
              >
                {WEATHER_ICONS[state.weather.type]}
              </i>
              <span data-testid="hud-date-text">
                {formatShortDate(state.week)}
              </span>
            </>
          }
          onToggle={toggle}
        >
          <Row
            name="Date"
            label={t("status.date")}
            value={formatLongDate(state.week)}
          />
          <Row
            name="Week"
            label={t("status.week")}
            value={t("status.weekSinceFounding", { week: state.week })}
          />
          <SessionTime sessionStart={sessionStart} />
          <Row
            name="Weather"
            label={t("status.weather")}
            value={t(`weather.${state.weather.type}`)}
          />
          <Row
            name="Sun"
            label={t("status.sun")}
            value={formatFactor(state.weather.sun)}
          />
          <Row
            name="Wind"
            label={t("status.wind")}
            value={formatFactor(state.weather.wind)}
          />
        </DropdownButton>
      </div>
    </div>
  );
};
