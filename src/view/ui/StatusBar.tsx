import { useEffect, useState, type FC, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { GameState } from "../../game/game";
import {
  formatLongDate,
  formatSessionTime,
  formatShortDate,
} from "../../engine/calendar";
import {
  chooseEntries,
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
  getSlots,
  getWarnings,
  isLaborShort,
  WEATHER_ICONS,
  type HudEntry,
  type HudEntryId,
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
  | "construction"
  | "more"
  | "date";

// an entry of the phone row: `value` is the number in the row, `list` the text in the list
type PhoneEntry = HudEntry & {
  icon: string;
  value: string;
  list: string;
  content: ReactNode;
};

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
  bare?: boolean; // only the panel, for an entry that has no button in the row
  onToggle: (id: Dropdown) => void;
  children: ReactNode;
}> = ({ id, open, error, label, area, circle, bare, onToggle, children }) => (
  <div className={`hud-dropdown hud-item-${area}`} data-hud>
    {!bare && (
      <button
        className={`border small ${circle ? "hud-population" : ""} ${error ? "error" : ""}`}
        aria-expanded={open}
        aria-controls={`hud-${id}`}
        data-testid={`hud-${id}-button`}
        onClick={() => onToggle(id)}
      >
        {label}
      </button>
    )}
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

export const StatusBar: FC<{
  state: GameState;
  sessionStart: number;
  phone: boolean;
}> = ({ state, sessionStart, phone }) => {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState<Dropdown | undefined>();
  const [viewport, setViewport] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });
  useEffect(() => {
    const onResize = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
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
  const sitesRow = (
    <Row
      name="Construction sites"
      label={t("status.constructionSites")}
      icon="construction"
      value={formatConstructionSites(state, t)}
      error={state.sitesWaitingForWood > 0}
    />
  );
  const moreRows = (
    <>
      {sitesRow}
      {stocks.map((name) => (
        <Row
          key={name}
          name={name}
          icon={resourceIcons[name]}
          value={String(Math.floor(state.resources[name]))}
        />
      ))}
    </>
  );
  const lastWeekRows = (produced: number, used: number) => (
    <>
      <h6 className="no-margin small">{t("status.lastWeek")}</h6>
      <Row
        name="Produced"
        label={t("status.produced")}
        value={String(Math.floor(produced))}
      />
      <Row
        name="Used"
        label={t("status.used")}
        value={String(Math.floor(used))}
      />
    </>
  );
  const energyRows = (
    <>
      {lastWeekRows(state.energyProduced, state.energyUsed)}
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
    </>
  );
  const woodRows = (
    <>
      {stockRows("wood")}
      {warnings.includes("noWoodStorage") && (
        <div className="error-text small-text">
          {t("status.warning.noWoodStorage")}
        </div>
      )}
    </>
  );
  const populationRows = (
    <>
      <Row
        name="City size"
        label={t("status.citySize")}
        value={t(`citySize.${state.citySize}`)}
      />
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
    </>
  );
  const workersRows = (
    <>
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
    </>
  );
  const dateRows = (
    <>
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
    </>
  );
  const dateLabel = (
    <>
      <i
        role="img"
        aria-label={t(`weather.${state.weather.type}`)}
        data-testid="hud-weather-icon"
        style={{ width: "1.5rem", flex: "none" }}
      >
        {WEATHER_ICONS[state.weather.type]}
      </i>
      {!phone && (
        <span className="hud-value">
          <span data-testid="hud-city-size">
            {t(`citySize.${state.citySize}`)}
          </span>
          {" · "}
        </span>
      )}
      <span className="hud-value" data-testid="hud-date-text">
        {formatShortDate(state.week)}
      </span>
    </>
  );
  const dateButton = (
    <DropdownButton
      id="date"
      open={open === "date"}
      error={false}
      area="res"
      label={dateLabel}
      onToggle={toggle}
    >
      {dateRows}
    </DropdownButton>
  );
  if (phone) {
    // the entries in display order; `list` is the text of the list row
    const resourceEntries = (
      [
        ["food", formatFood(state), warnings.includes("negativeFood")],
        ["wood", formatWood(state), warnings.includes("noWoodStorage")],
        ...(state.capacity.planks > 0
          ? [["planks", formatPlanks(state), false] as const]
          : []),
        ...(["stone", "concrete", "ore", "hydrogen", "steel"] as const)
          .filter((name) => state.achieved.includes(name))
          .map((name) => [name, formatStock(state, name), false] as const),
      ] as const
    ).map(([name, list, warning]) => ({
      id: name,
      icon: resourceIcons[name],
      value: String(Math.floor(state.resources[name])),
      list,
      warning,
      content:
        name === "wood"
          ? woodRows
          : stockRows(name, name === "food" ? state.foodBalance : undefined),
    }));
    const entries: PhoneEntry[] = [
      {
        id: "population" as const,
        icon: "groups",
        value: String(Math.floor(state.population)),
        list: formatPopulation(state),
        warning: false,
        content: populationRows,
      },
      {
        id: "workers" as const,
        icon: resourceIcons.labor,
        value: String(Math.floor(state.resources.labor)),
        list: String(Math.floor(state.resources.labor)),
        warning: isLaborShort(state),
        content: workersRows,
      },
      ...resourceEntries,
      ...(state.achieved.includes("water")
        ? [
            {
              id: "water" as const,
              icon: resourceIcons.water,
              value: String(Math.floor(state.waterUsed)),
              list: formatWater(state),
              warning: false,
              content: lastWeekRows(state.waterProduced, state.waterUsed),
            },
          ]
        : []),
      ...(state.energyProduced > 0 ||
      state.buildingsWithoutEnergy > 0 ||
      state.energyCapacity > 0
        ? [
            {
              id: "energy" as const,
              icon: resourceIcons.energy,
              value: String(Math.floor(state.energyUsed)),
              list: formatEnergy(state),
              warning: warnings.includes("withoutEnergy"),
              content: energyRows,
            },
          ]
        : []),
      {
        id: "construction" as const,
        icon: "construction",
        value: String(state.constructionSites),
        list: formatConstructionSites(state, t),
        warning: state.sitesWaitingForWood > 0,
        content: sitesRow,
      },
    ];
    const { visible, arrowError } = chooseEntries(
      entries,
      getSlots(viewport.width, viewport.height),
    );
    const label = (id: HudEntryId) =>
      id === "construction" ? t("status.constructionSites") : t(`status.${id}`);
    // an entry that is not in the row opens its dropdown at the arrow
    const hidden = entries.find(
      (entry) => entry.id === open && !visible.includes(entry),
    );
    return (
      <>
        <div
          className="hud-glass hud hud-phone"
          data-testid="hud"
          data-hud
          style={{ pointerEvents: "auto" }}
        >
          {visible.map((entry) => (
            <DropdownButton
              key={entry.id}
              id={entry.id}
              open={open === entry.id}
              error={entry.warning}
              area="res"
              label={
                <Entry
                  name={entry.id}
                  label={label(entry.id)}
                  icon={entry.icon}
                  value={entry.value}
                  error={entry.warning}
                />
              }
              onToggle={toggle}
            >
              {entry.content}
            </DropdownButton>
          ))}
          {hidden && (
            <DropdownButton
              id={hidden.id}
              open
              bare
              error={false}
              area="res"
              label={null}
              onToggle={toggle}
            >
              {hidden.content}
            </DropdownButton>
          )}
          <DropdownButton
            id="more"
            open={open === "more"}
            error={arrowError}
            area="res"
            label={
              <i aria-hidden="true" title={t("status.more")}>
                {open === "more" ? "expand_less" : "expand_more"}
              </i>
            }
            onToggle={toggle}
          >
            <div className="hud-list no-margin">
              {entries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`hud-row transparent${entry.warning ? " error-text" : ""}`}
                  data-testid={`hud-list-${entry.id}`}
                  onClick={() => setOpen(entry.id)}
                >
                  <i aria-hidden="true">
                    {entry.warning ? "warning" : entry.icon}
                  </i>
                  <span className="max">{label(entry.id)}</span>
                  <span>{entry.list}</span>
                </button>
              ))}
            </div>
            {moreRows}
          </DropdownButton>
        </div>
        <div
          className="hud-glass hud-date-chip"
          data-hud
          data-testid="hud-date-chip"
        >
          {dateButton}
        </div>
      </>
    );
  }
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
          {woodRows}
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
            {lastWeekRows(state.waterProduced, state.waterUsed)}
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
            {energyRows}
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
          {moreRows}
        </DropdownButton>
        {dateButton}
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
        {populationRows}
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
          {workersRows}
        </DropdownButton>
      </div>
    </div>
  );
};
