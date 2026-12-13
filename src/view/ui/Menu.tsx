import type { FC } from "react";
import { useTranslation } from "react-i18next";
import { chipClassName, unaffordableCosts } from "./buildingDetails";
import {
  BuildMenuCategories,
  BuildingDefinition,
  BuildingTypes,
  buildingKey,
  categoryKey,
  isInBuildMenu,
  type BuildingCategory,
  type BuildingType,
} from "../../engine/gameDefinitions";
import { resourceIcons } from "./resourceIcons";
import { getLock, type Resource } from "../../engine/achievements";
import type { Resources } from "../../engine/resources";

// the Cancel placement button, it clears the blueprint
export const CancelButton: FC<{ desktop: boolean; onCancel: () => void }> = ({
  desktop,
  onCancel,
}) => {
  const { t } = useTranslation();
  return (
    <button className="border hud-glass hud-cancel" data-hud onClick={onCancel}>
      <i aria-hidden="true">close</i>
      <span>
        {desktop ? "" : "✕ "}
        {t("menu.cancelPlacement")}
      </span>
    </button>
  );
};

// the Build button at the top left (phones); it shows the selection while collapsed
export const BuildButton: FC<{
  open: boolean;
  selected: BuildingType | undefined;
  onToggle: () => void;
}> = ({ open, selected, onToggle }) => {
  const { t } = useTranslation();
  return (
    <button
      className="border hud-glass hud-build"
      aria-expanded={open}
      aria-controls="build-panel"
      data-hud
      onClick={onToggle}
    >
      <i aria-hidden="true">construction</i>
      <span>
        {!open && selected
          ? t("menu.buildSelected", { name: t(buildingKey(selected, "label")) })
          : t("menu.build")}
      </span>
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
  return (
    <div className="hud-list">
      {(Object.keys(BuildingTypes) as BuildingType[])
        .filter(
          (type) =>
            BuildingTypes[type].category === category && isInBuildMenu(type),
        )
        .map((type) => {
          // the construction material: planks or wood
          const { wood, planks } = BuildingDefinition[type].cost;
          const material = planks > 0 ? "planks" : "wood";
          const lockReason = getLock(type, new Set(achieved), audience);
          return (
            <button
              key={type}
              className={`border hud-row ${selected === type ? "fill" : ""}`}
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
              <span className="max">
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
                  <span>{planks > 0 ? planks : wood}</span>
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
        {selected && <CancelButton desktop onCancel={onCancel} />}
      </nav>
    </div>
  );
};

// phones: the list of categories, the open one shows its buildings (accordion)
export const BuildMenu: FC<MenuProps> = ({
  category,
  selected,
  resources,
  achieved,
  audience,
  onCategory,
  onSelect,
}) => {
  const { t } = useTranslation();
  return (
    <section
      id="build-panel"
      className="hud-glass hud-panel"
      data-testid="build-panel"
      data-hud
    >
      {BuildMenuCategories.map(({ name, icon }) => (
        <div key={name}>
          <button
            className={`border hud-row ${category === name ? "fill" : ""}`}
            aria-expanded={category === name}
            onClick={() => onCategory(category === name ? undefined : name)}
          >
            <img className="small" src={icon} alt="" aria-hidden="true" />
            <span className="max">{t(categoryKey(name))}</span>
          </button>
          {category === name && (
            <BuildingRows
              category={name}
              selected={selected}
              resources={resources}
              achieved={achieved}
              audience={audience}
              onSelect={onSelect}
            />
          )}
        </div>
      ))}
    </section>
  );
};
