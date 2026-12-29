import { useState, type FC } from "react";
import { useTranslation } from "react-i18next";
import { chipClassName, unaffordableCosts } from "./buildingDetails";
import {
  BuildMenuCategories,
  BuildingDefinition,
  BuildingTypes,
  buildingKey,
  categoryKey,
  type BuildingCategory,
  type BuildingType,
} from "../../engine/gameDefinitions";
import { resourceIcons } from "./resourceIcons";
import { getLock, getMenuRows, type Resource } from "../../engine/achievements";
import type { Resources } from "../../engine/resources";

// the Cancel placement button of the desktop bar, it clears the blueprint
export const CancelButton: FC<{ onCancel: () => void }> = ({ onCancel }) => {
  const { t } = useTranslation();
  return (
    <button className="border hud-glass hud-cancel" data-hud onClick={onCancel}>
      <i aria-hidden="true">close</i>
      <span>{t("menu.cancelPlacement")}</span>
    </button>
  );
};

// the buildings of one category
const BuildingRows: FC<{
  category: BuildingCategory;
  selected: BuildingType | undefined;
  resources: Resources;
  achieved: Resource[];
  audience: boolean;
  onSelect: (buildingType: BuildingType | undefined) => void;
}> = ({ category, selected, resources, achieved, audience, onSelect }) => {
  const { t } = useTranslation();
  // the order is fixed while the list is open: it is made when the list opens (mounts) or the
  // category changes; a building unlocked meanwhile moves up the next time
  const [order, setOrder] = useState(() => ({
    category,
    rows: getMenuRows(category, new Set(achieved), audience),
  }));
  let rows = order.rows;
  if (order.category !== category) {
    rows = getMenuRows(category, new Set(achieved), audience);
    setOrder({ category, rows });
  }
  return (
    <div className="building-list">
      {rows.map((type) => {
        // the construction material: planks or wood
        const { wood, planks, concrete } = BuildingDefinition[type].cost;
        const material =
          planks > 0
            ? "planks"
            : wood > 0 || concrete === 0
              ? "wood"
              : "concrete";
        const lockReason = getLock(type, new Set(achieved), audience);
        return (
          <button
            key={type}
            className={`building-row ${selected === type ? "selected" : ""}`}
            aria-label={t(buildingKey(type, "label"))}
            aria-pressed={selected === type}
            aria-disabled={lockReason !== undefined}
            data-locked={lockReason !== undefined}
            onClick={() => {
              if (lockReason === undefined) {
                onSelect(selected === type ? undefined : type);
              }
            }}
          >
            <img
              className="small"
              src={BuildingTypes[type].icon}
              alt=""
              aria-hidden="true"
            />
            <span className="building-row-text">
              <span className="hud-row-name">
                {t(buildingKey(type, "label"))}
              </span>
              {lockReason !== undefined && (
                <span
                  className="small-text hud-row-reason"
                  data-testid={`build-lock-reason-${type}`}
                >
                  {t("lock.needs", {
                    producers: [
                      ...lockReason.resources.map((resource) =>
                        t(`lock.producer.${resource}`),
                      ),
                      ...(lockReason.audience ? [t("lock.audience")] : []),
                    ].join(t("lock.and")),
                  })}
                </span>
              )}
            </span>
            {lockReason === undefined ? (
              <span
                className={chipClassName(
                  unaffordableCosts(type, resources).has(material),
                )}
                data-testid={`build-cost-${type}`}
              >
                <i aria-hidden="true">{resourceIcons[material]}</i>
                <span>{BuildingDefinition[type].cost[material]}</span>
              </span>
            ) : (
              <i aria-hidden="true" data-testid={`build-lock-${type}`}>
                lock
              </i>
            )}
          </button>
        );
      })}
    </div>
  );
};

type MenuProps = {
  // the category whose buildings are shown
  category: BuildingCategory | undefined;
  selected: BuildingType | undefined;
  resources: Resources;
  achieved: Resource[];
  audience: boolean; // the audience condition of the stadium is reached
  onCategory: (category: BuildingCategory | undefined) => void;
  onSelect: (buildingType: BuildingType | undefined) => void;
};

// desktop: the bar at the bottom edge with one button per category; the buildings of the open
// category are listed above its button
export const BuildBar: FC<MenuProps & { onCancel: () => void }> = ({
  category,
  selected,
  resources,
  achieved,
  audience,
  onCategory,
  onSelect,
  onCancel,
}) => {
  const { t } = useTranslation();
  return (
    <div className="hud-bottom">
      <nav className="hud-bar hud-glass" data-testid="build-bar" data-hud>
        {BuildMenuCategories.map(({ name, icon }) => (
          <div key={name} className="hud-bar-item">
            <button
              className={`border hud-category ${category === name ? "fill" : ""}`}
              aria-expanded={category === name}
              aria-controls="build-panel"
              onClick={() => onCategory(category === name ? undefined : name)}
            >
              <img className="small" src={icon} alt="" aria-hidden="true" />
              <span>{t(categoryKey(name))}</span>
            </button>
            {category === name && (
              <section
                id="build-panel"
                className="hud-glass hud-panel hud-bar-list"
                data-testid="build-panel"
                data-hud
              >
                <BuildingRows
                  category={name}
                  selected={selected}
                  resources={resources}
                  achieved={achieved}
                  audience={audience}
                  onSelect={onSelect}
                />
              </section>
            )}
          </div>
        ))}
        {selected && <CancelButton onCancel={onCancel} />}
      </nav>
    </div>
  );
};

// phones: a round Build button at the bottom right opens the categories as round buttons
// above it (portrait) or in two columns (landscape); the list of the marked category sits to
// their left. While a blueprint is selected the button is the red Cancel button.
export const PhoneBuild: FC<
  MenuProps & {
    open: boolean;
    hidden: boolean; // the inspector of the portrait layout takes the bottom
    onToggle: () => void;
    onCancel: () => void;
  }
> = ({
  open,
  hidden,
  category,
  selected,
  resources,
  achieved,
  audience,
  onToggle,
  onCancel,
  onCategory,
  onSelect,
}) => {
  const { t } = useTranslation();
  const cancelling = selected !== undefined && !open;
  return (
    <div className="hud-fab" data-hidden={hidden} data-hud>
      {open && category && (
        <section
          id="build-panel"
          className="hud-glass hud-panel hud-fab-list"
          data-testid="build-panel"
          data-hud
        >
          <BuildingRows
            category={category}
            selected={selected}
            resources={resources}
            achieved={achieved}
            audience={audience}
            onSelect={onSelect}
          />
        </section>
      )}
      <div className="hud-fab-column">
        {open && (
          <div className="hud-fab-categories">
            {BuildMenuCategories.map(({ name, icon }) => (
              <button
                key={name}
                className={`hud-fab-category ${category === name ? "marked" : ""}`}
                aria-label={t(categoryKey(name))}
                aria-expanded={category === name}
                aria-controls="build-panel"
                onClick={() => onCategory(category === name ? undefined : name)}
              >
                <img className="small" src={icon} alt="" aria-hidden="true" />
                {category === undefined && (
                  <span className="hud-fab-label" aria-hidden="true">
                    {t(categoryKey(name))}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <button
          className={`hud-fab-main ${cancelling ? "cancel" : ""}`}
          aria-label={cancelling ? t("menu.cancelPlacement") : t("menu.build")}
          aria-expanded={cancelling ? undefined : open}
          aria-controls={cancelling ? undefined : "build-panel"}
          onClick={cancelling ? onCancel : onToggle}
        >
          <i aria-hidden="true">
            {cancelling || open ? "close" : "construction"}
          </i>
          <span aria-hidden="true">
            {cancelling ? t("menu.cancel") : t("menu.build")}
          </span>
        </button>
      </div>
    </div>
  );
};
