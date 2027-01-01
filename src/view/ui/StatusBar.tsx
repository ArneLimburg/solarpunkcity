import { useEffect, useState, type FC, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { GameState } from "../../game/game";
import type { TransportTotals } from "../../engine/orders";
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
  getFurtherStocks,
  getSlots,
  getTransportRows,
  getWaitingSites,
  getWarnings,
  isLaborShort,
  WEATHER_ICONS,
  type HudEntry,
  type HudEntryId,
} from "./hudFormat";
import { resourceIcons } from "./resourceIcons";
import { formatAmount } from "./numberFormat";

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
  | "rubble"
  | "scrap"
  | "ore"
  | "hydrogen"
  | "steel"
  | "water"
  | "energy"
  | "construction"
  | "more"
  | "date";

// room the date takes in the row on desktop, in px
const DATE_ROOM = 112;

// an entry of the row: `value` is the number in the row, `list` the text in the list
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
  label?: ReactNode;
  bare?: boolean; // only the panel, for an entry that has no button in the row
  onToggle: (id: Dropdown) => void;
  children: ReactNode;
}> = ({ id, open, error, label, bare, onToggle, children }) => (
  <div
    className={`hud-dropdown hud-dropdown-${id}${bare ? " hud-dropdown-bare" : ""}`}
    data-hud
  >
    {!bare && (
      <button
        className={`border small ${error ? "error" : ""}`}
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
      | "rubble"
      | "scrap"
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
      error={getWaitingSites(state).count > 0}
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
          value={formatAmount(state.resources[name], "floor", locale)}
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
  // goods on their way and in the yards; rows with 0 are hidden
  const transportRows = (material: keyof TransportTotals["onTheWay"]) =>
    getTransportRows(state.transport, material).map(({ id, amount }) => (
      <Row
        key={id}
        name={id === "onTheWay" ? "On the way" : "Waiting at producers"}
        label={t(
          id === "onTheWay" ? "status.onTheWay" : "status.waitingAtProducers",
        )}
        value={formatAmount(amount, "round", locale)}
      />
    ));
  const woodRows = (
    <>
      {stockRows("wood")}
      {transportRows("wood")}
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
            name="Maintenance"
            label={t("status.maintenance")}
            value={String(workforce.maintenance)}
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
            name="Transport"
            label={t("status.transport")}
            value={String(workforce.transport)}
          />
          {workforce.atHome > 0 && (
            <Row
              name="At home"
              label={t("status.atHome")}
              value={String(workforce.atHome)}
            />
          )}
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
      label={dateLabel}
      onToggle={toggle}
    >
      {dateRows}
    </DropdownButton>
  );
  {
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
        // rubble and scrap have a place to be kept once a recycling yard stands
        ...(["rubble", "scrap"] as const)
          .filter((name) => state.capacity[name] > 0)
          .map((name) => [name, formatStock(state, name), false] as const),
      ] as const
    ).map(([name, list, warning]) => ({
      id: name,
      icon: resourceIcons[name],
      value: String(Math.floor(state.resources[name])),
      list,
      warning,
      content:
        name === "wood" ? (
          woodRows
        ) : name === "planks" ||
          name === "stone" ||
          name === "concrete" ||
          name === "ore" ||
          name === "steel" ? (
          <>
            {stockRows(name)}
            {transportRows(name)}
          </>
        ) : (
          stockRows(name, name === "food" ? state.foodBalance : undefined)
        ),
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
        warning: getWaitingSites(state).count > 0,
        content: sitesRow,
      },
    ];
    // the date sits in the row on desktop and takes room there
    const { visible, arrowError } = chooseEntries(
      entries,
      getSlots(viewport.width, viewport.height, phone ? 0 : DATE_ROOM),
    );
    // the arrow only exists if the list holds more than the row
    const showArrow = visible.length < entries.length || stocks.length > 0;
    const label = (id: HudEntryId) =>
      id === "construction" ? t("status.constructionSites") : t(`status.${id}`);
    // an entry that is not in the row opens its dropdown at the arrow
    const hidden = entries.find(
      (entry) => entry.id === open && !visible.includes(entry),
    );
    return (
      <>
        <div
          className="hud-glass hud"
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
              onToggle={toggle}
            >
              {hidden.content}
            </DropdownButton>
          )}
          {!phone && dateButton}
          {showArrow && (
            <DropdownButton
              id="more"
              open={open === "more"}
              error={arrowError}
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
          )}
        </div>
        {phone && (
          <div
            className="hud-glass hud-date-chip"
            data-hud
            data-testid="hud-date-chip"
          >
            {dateButton}
          </div>
        )}
      </>
    );
  }
};
