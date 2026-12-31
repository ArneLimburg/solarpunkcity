import type { FC } from "react";
import { useTranslation } from "react-i18next";
import {
  chipClassName,
  formatEcology,
  nonZeroResources,
  planksPerBuilderWeek,
  unaffordableCosts,
  woodPerBuilderWeek,
} from "./buildingDetails";
import {
  BuildingDefinition,
  BuildingTypes,
  buildingKey,
  LARGE_WIND_TURBINE_MIN_DISTANCE,
  type BuildingType,
} from "../../engine/gameDefinitions";
import {
  EXTENSION_OF_BUILDING,
  ExtensionDefinitions,
  isGroundFloorExtension,
} from "../../engine/extensions";
import { formatAmounts } from "./demolishText";
import {
  HIGH_RISE_BASE_DEMAND,
  RESIDENTIAL_TOWER_BASE_DEMAND,
  RESIDENT_DEMAND,
} from "../../engine/homeEnergy";
import { DetailImage } from "./DetailImage";
import { PanelHeader } from "./PanelHeader";
import { emptyResources, type Resources } from "../../engine/resources";
import { resourceIcons } from "./resourceIcons";

const Chip: FC<{
  name: string; // identifier (test id)
  label?: string; // shown text, defaults to name
  icon: string;
  value: string;
  error?: boolean;
}> = ({ name, label = name, icon, value, error }) => (
  <span
    className={chipClassName(error)}
    title={label}
    aria-label={label}
    data-testid={`detail-${name}`}
  >
    <i>{icon}</i>
    <span>{value}</span>
  </span>
);

const noErrors: Set<keyof Resources> = new Set();

const Section: FC<{
  title: string;
  resources: Resources;
  testId: string;
  errors?: Set<keyof Resources>;
  materialSuffix?: string; // for wood and planks
}> = ({ title, resources, testId, errors = noErrors, materialSuffix }) => {
  const entries = nonZeroResources(resources);
  if (entries.length === 0) return null;
  return (
    <div data-testid={testId}>
      <div className="small-text">{title}</div>
      <div className="row wrap">
        {entries.map(([name, value]) => (
          <Chip
            key={name}
            name={name}
            icon={resourceIcons[name]}
            value={
              (name === "wood" || name === "planks") && materialSuffix
                ? `${value} ${materialSuffix}`
                : String(value)
            }
            error={errors.has(name)}
          />
        ))}
      </div>
    </div>
  );
};

export const BuildingDetailsPanel: FC<{
  type: BuildingType;
  resources: Resources;
  onHide: () => void;
}> = ({ type, resources, onHide }) => {
  const { t } = useTranslation();
  const building = BuildingDefinition[type];
  const fieldCost = ExtensionDefinitions.FieldSolar.fits.Farm!;
  // the cost of the facility in the ground floor of a house
  const extension = EXTENSION_OF_BUILDING[type];
  const groundFloorCost =
    extension && isGroundFloorExtension(extension)
      ? ExtensionDefinitions[extension].fits.HighRise
      : undefined;
  return (
    <article
      className="hud-glass hud-panel hud-details"
      data-testid="building-details"
      role="button"
      aria-label={t("buildingDetails.hide")}
      onClick={onHide}
      style={{ position: "relative", cursor: "pointer" }}
    >
      <PanelHeader
        icon={BuildingTypes[type].icon}
        name={t(buildingKey(type, "name"))}
        ecology={formatEcology(
          Math.round(building.ecology * building.size * 100) / 100,
        )}
      />
      <DetailImage type={type} name={t(buildingKey(type, "name"))} />
      <p className="no-margin">{t(buildingKey(type, "description"))}</p>
      <div className="row wrap">
        <Chip
          name="size"
          label={t("buildingDetails.size")}
          icon="hexagon"
          value={t("buildingDetails.tiles", { count: building.size })}
        />
        <Chip
          name="residents"
          label={t("buildingDetails.residents")}
          icon="groups"
          value={String(building.resident)}
        />
        <Chip
          name="ecology"
          label={t("buildingDetails.ecology")}
          icon="eco"
          value={formatEcology(building.ecology)}
        />
      </div>
      {type === "HydroPowerPlant" && (
        <div className="small-text" data-testid="details-river-only">
          {t("buildingDetails.riverOnly")}
        </div>
      )}
      {type === "Mine" && (
        <div className="small-text" data-testid="details-mine-site">
          {t("buildingDetails.mineSite")}
        </div>
      )}
      {type === "Quarry" && (
        <div className="small-text" data-testid="details-quarry-site">
          {t("buildingDetails.quarrySite")}
        </div>
      )}
      {type === "Bridge" && (
        <div className="small-text" data-testid="details-bridge-site">
          {t("buildingDetails.bridgeSite")}
        </div>
      )}
      {type === "LargeWindTurbine" && (
        <div className="small-text" data-testid="details-turbine-distance">
          {t("buildingDetails.turbineDistance", {
            distance: LARGE_WIND_TURBINE_MIN_DISTANCE,
          })}
        </div>
      )}
      {type === "LargeWindTurbine" && (
        <div className="small-text" data-testid="details-turbine-noise">
          {t("buildingDetails.turbineNoise")}
        </div>
      )}
      {type === "SolarField" && (
        <div className="small-text" data-testid="details-farm-field">
          {t("buildingDetails.onFarmField", {
            planks: fieldCost.planks,
            labor: fieldCost.labor,
            energy: ExtensionDefinitions.FieldSolar.solarEnergy.Farm,
          })}
        </div>
      )}
      {groundFloorCost && (
        <div className="small-text" data-testid="details-ground-floor">
          {t("buildingDetails.inGroundFloor", {
            amounts: formatAmounts(t, {
              ...emptyResources,
              wood: groundFloorCost.wood,
              planks: groundFloorCost.planks,
              concrete: groundFloorCost.concrete,
            }),
            labor: groundFloorCost.labor,
          })}
        </div>
      )}
      {type === "Electrolyzer" && (
        <div className="small-text" data-testid="details-surplus-only">
          {t("buildingDetails.surplusOnly")}
        </div>
      )}
      {(type === "HighRise" ||
        type === "Skyscraper" ||
        type === "ResidentialTower") && (
        <div className="small-text" data-testid="details-home-demand">
          {t("buildingDetails.homeDemand", {
            base:
              (type === "HighRise" || type === "Skyscraper"
                ? HIGH_RISE_BASE_DEMAND
                : RESIDENTIAL_TOWER_BASE_DEMAND) / 1000,
            perResident: RESIDENT_DEMAND / 1000,
          })}
        </div>
      )}
      <Section
        title={t("buildingDetails.cost")}
        resources={building.cost}
        testId="details-cost"
        errors={unaffordableCosts(type, resources)}
        materialSuffix={
          building.cost.labor > 0
            ? t("buildingDetails.duringConstruction")
            : undefined
        }
      />
      {building.maxBuilders > 0 && (
        <div className="small-text" data-testid="details-builders">
          {t("buildingDetails.buildersPerWeek", {
            count: building.maxBuilders,
          })}
        </div>
      )}
      {building.cost.wood > 0 && building.cost.labor > 0 && (
        <div className="small-text" data-testid="details-wood-per-builder">
          {t("buildingDetails.woodPerBuilderWeek", {
            value: woodPerBuilderWeek(type).toFixed(1),
          })}
        </div>
      )}
      {building.cost.planks > 0 && building.cost.labor > 0 && (
        <div className="small-text" data-testid="details-planks-per-builder">
          {t("buildingDetails.planksPerBuilderWeek", {
            value: planksPerBuilderWeek(type).toFixed(1),
          })}
        </div>
      )}
      <Section
        title={t("buildingDetails.storage")}
        resources={building.storage ?? emptyResources}
        testId="details-storage"
      />
      <Section
        title={t("buildingDetails.producesPerWeek")}
        resources={building.produces}
        testId="details-produces"
      />
      <Section
        title={t("buildingDetails.consumesPerWeek")}
        resources={building.consumes}
        testId="details-consumes"
      />
    </article>
  );
};
