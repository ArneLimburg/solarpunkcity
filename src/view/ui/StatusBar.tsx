import { useEffect, useState, type FC, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { GameState } from "../../game/game";
import {
  formatLongDate,
  formatSessionTime,
  formatShortDate,
} from "../../engine/calendar";
import {
  formatBalance,
  formatChange,
  formatConstructionSites,
  formatEnergy,
  formatFactor,
  formatFood,
  formatFreeRow,
  formatPlanks,
  formatPopulation,
  formatStock,
  formatStoredEnergy,
  formatWater,
  formatWood,
  formatWorkersButton,
  getFurtherStocks,
  getWarnings,
  isLaborShort,
  WEATHER_ICONS,
} from "./hudFormat";
import { resourceIcons } from "./resourceIcons";

// content of a HUD button: name is the English identifier (test id), label the
// accessible text; a warning keeps an icon in addition to the error color
const Entry: FC<{
  name: string;
  label: string;
  icon: string;
  value: string;
  error?: boolean;
}> = ({ name, label, icon, value, error }) => (
  <span
    className={`hud-entry${error ? " hud-entry-error" : ""}`}
    title={label}
    aria-label={label}
    data-testid={`status-${name}`}
  >
    <i aria-hidden="true">{icon}</i>
    <span className="hud-value">{value}</span>
    {error && <i aria-hidden="true">warning</i>}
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

type Dropdown =
  | "workers"
  | "population"
  | "food"
  | "wood"
  | "planks"
  | "stone"
  | "concrete"
  | "ore"
  | "hydrogen"
  | "steel"
  | "water"
  | "energy"
  | "more"
  | "date";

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
  area: "work" | "pop" | "res";
  circle?: boolean;
  onToggle: (id: Dropdown) => void;
  children: ReactNode;
}> = ({ id, open, error, label, area, circle, onToggle, children }) => (
  <div className={`hud-dropdown hud-item-${area}`} data-hud>
    <button
      className={`border small ${circle ? "hud-population" : ""} ${error ? "error" : ""}`}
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
  const { t, i18n } = useTranslation();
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
  const warnings = getWarnings(state);
  const { previousWeek } = state;
  const locale = i18n.language;
  // rows of a resource dropdown: stock, optional balance and the change
  const stockRows = (
    name:
      | "food"
      | "wood"
      | "planks"
      | "stone"
      | "concrete"
      | "ore"
      | "hydrogen"
      | "steel",
    balance?: number,
  ) => {
    const change = formatChange(
      state.resources[name],
      previousWeek?.resources[name],
    );
    return (
      <>
        <Row
          name="Stock"
          label={t("status.stock")}
          value={`${Math.floor(state.resources[name])} / ${Math.floor(
            state.capacity[name],
          )}`}
        />
        {balance !== undefined && (
          <Row
            name="Balance"
            label={t("status.balance")}
            value={formatBalance(balance, t, locale)}
            error={balance < 0}
          />
        )}
        {change !== undefined && (
          <Row name="Change" label={t("status.change")} value={change} />
        )}
      </>
    );
  };
  const populationChange = formatChange(
    state.population,
    previousWeek?.population,
  );
  return (
    <div
      className="hud-glass hud"
      data-testid="hud"
      data-hud
      style={{ pointerEvents: "auto" }}
    >
      <div className="hud-res">
        <DropdownButton
          id="food"
          open={open === "food"}
          error={warnings.includes("negativeFood")}
          area="res"
          label={
            <Entry
              name="food"
              label={t("status.food")}
              icon={resourceIcons.food}
              value={formatFood(state)}
              error={warnings.includes("negativeFood")}
            />
          }
          onToggle={toggle}
        >
          {stockRows("food", state.foodBalance)}
        </DropdownButton>
        <DropdownButton
          id="wood"
          open={open === "wood"}
          error={warnings.includes("noWoodStorage")}
          area="res"
          label={
            <Entry
              name="wood"
              label={t("status.wood")}
              icon={resourceIcons.wood}
              value={formatWood(state)}
              error={warnings.includes("noWoodStorage")}
            />
          }
          onToggle={toggle}
        >
          {stockRows("wood")}
          {warnings.includes("noWoodStorage") && (
            <div className="error-text small-text">
              {t("status.warning.noWoodStorage")}
            </div>
          )}
        </DropdownButton>
        {state.capacity.planks > 0 && (
          <DropdownButton
            id="planks"
            open={open === "planks"}
            error={false}
            area="res"
            label={
              <Entry
                name="planks"
                label={t("status.planks")}
                icon={resourceIcons.planks}
                value={formatPlanks(state)}
              />
            }
            onToggle={toggle}
          >
            {stockRows("planks")}
          </DropdownButton>
        )}
        {(["stone", "concrete", "ore", "hydrogen", "steel"] as const).map(
          (name) =>
            state.achieved.includes(name) && (
              <DropdownButton
                key={name}
                id={name}
                open={open === name}
                error={false}
                area="res"
                label={
                  <Entry
                    name={name}
                    label={t(`status.${name}`)}
                    icon={resourceIcons[name]}
                    value={formatStock(state, name)}
                  />
                }
                onToggle={toggle}
              >
                {stockRows(name)}
              </DropdownButton>
            ),
        )}
        {state.achieved.includes("water") && (
          <DropdownButton
            id="water"
            open={open === "water"}
            error={false}
            area="res"
            label={
              <Entry
                name="water"
                label={t("status.water")}
                icon={resourceIcons.water}
                value={formatWater(state)}
              />
            }
            onToggle={toggle}
          >
            <h6 className="no-margin small">{t("status.lastWeek")}</h6>
            <Row
              name="Produced"
              label={t("status.produced")}
              value={String(Math.floor(state.waterProduced))}
            />
            <Row
              name="Used"
              label={t("status.used")}
              value={String(Math.floor(state.waterUsed))}
            />
          </DropdownButton>
        )}
        {(state.energyProduced > 0 ||
          state.buildingsWithoutEnergy > 0 ||
          state.energyCapacity > 0) && (
          <DropdownButton
            id="energy"
            open={open === "energy"}
            error={warnings.includes("withoutEnergy")}
            area="res"
            label={
              <>
                <Entry
                  name="energy"
                  label={t("status.energy")}
                  icon={resourceIcons.energy}
                  value={formatEnergy(state)}
                  error={warnings.includes("withoutEnergy")}
                />
                {state.energyCapacity > 0 && (
                  <Entry
                    name="stored-energy"
                    label={t("status.storedEnergy")}
                    icon="battery_charging_full"
                    value={formatStoredEnergy(state)}
                  />
                )}
              </>
            }
            onToggle={toggle}
          >
            <h6 className="no-margin small">{t("status.lastWeek")}</h6>
            <Row
              name="Produced"
              label={t("status.produced")}
              value={String(Math.floor(state.energyProduced))}
            />
            <Row
              name="Used"
              label={t("status.used")}
              value={String(Math.floor(state.energyUsed))}
            />
            {state.energyCapacity > 0 && (
              <Row
                name="Stored energy"
                label={t("status.storedEnergy")}
                value={formatStoredEnergy(state)}
              />
            )}
            <Row
              name="Without energy"
              label={t("status.withoutEnergy")}
              value={String(state.buildingsWithoutEnergy)}
              error={warnings.includes("withoutEnergy")}
            />
          </DropdownButton>
        )}
        <DropdownButton
          id="more"
          open={open === "more"}
          error={state.sitesWaitingForWood > 0}
          label={t("status.more")}
          area="res"
          onToggle={toggle}
        >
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
          area="res"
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
              <span className="hud-value" data-testid="hud-date-text">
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
      <DropdownButton
        id="population"
        open={open === "population"}
        error={false}
        area="pop"
        circle
        label={
          <Entry
            name="population"
            label={t("status.population")}
            icon="groups"
            value={formatPopulation(state)}
          />
        }
        onToggle={toggle}
      >
        <Row
          name="Residents"
          label={t("status.residents")}
          value={String(Math.floor(state.population))}
        />
        <Row
          name="Housing"
          label={t("status.housing")}
          value={String(Math.floor(state.housing))}
        />
        <Row
          name="Possible growth"
          label={t("status.possibleGrowth")}
          value={`+${state.possibleGrowth}`}
        />
        {populationChange !== undefined && (
          <Row
            name="Change"
            label={t("status.change")}
            value={populationChange}
          />
        )}
      </DropdownButton>
      <div className="hud-work">
        <DropdownButton
          id="workers"
          open={open === "workers"}
          error={isLaborShort(state)}
          area="work"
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
      </div>
    </div>
  );
};
