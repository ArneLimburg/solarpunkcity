import { useState, type FC } from "react";
import { useTranslation } from "react-i18next";
import {
  getExtensionTypes,
  getHostSites,
  type PlacedBuilding,
} from "../../engine/board";
import {
  ExtensionDefinitions,
  GROUND_FLOOR_LIMIT,
  GROUND_FLOOR_RESIDENT,
  getExtensionCost,
  getExtensionRequiredResources,
  getFieldCount,
  isGroundFloorExtension,
  type ExtensionType,
} from "../../engine/extensions";
import type { Season } from "../../engine/calendar";
import { getLock } from "../../engine/achievements";
import {
  BuildingDefinition,
  BuildingTypes,
  buildingKey,
  type BuildingType,
} from "../../engine/gameDefinitions";
import { emptyResources } from "../../engine/resources";
import { getClasses, getPlaces } from "../../population/schools";
import { formatMissingNamed, statusKeys } from "./buildingDetails";
import {
  canStartExtension,
  cancelExtensions,
  getAchieved,
  getCancelExtensionsPreview,
  getExtensionReport,
  getFacilityReport,
  getFacilitySupermarketReport,
  getRemoveExtensionPreview,
  removeExtension,
  startExtension,
} from "../../game/game";
import { DemolishDialog } from "./DemolishDialog";
import { formatAmounts } from "./demolishText";
import { SupermarketSection } from "./SupermarketSection";

const EXTENSIONS = Object.keys(ExtensionDefinitions) as ExtensionType[];

// one entry of the section: what it costs and does, its progress and the button
const ExtensionEntry: FC<{
  host: PlacedBuilding;
  extension: ExtensionType;
  onChange: () => void;
}> = ({ host, extension, onChange }) => {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [confirming, setConfirming] = useState<"cancel" | "remove" | false>(
    false,
  );
  const type = host.building.type;
  // the fields of a farm are ordered one by one on the map; the entry offers
  // all free ones at once: cost and energy are those of all of them
  const isFields = extension === "FieldSolar";
  const fieldTotal = getFieldCount(type);
  const finishedFields = isFields ? (host.fields?.length ?? 0) : 0;
  const siteFields = isFields ? getHostSites(host, extension).length : 0;
  const freeFields = fieldTotal - finishedFields - siteFields;
  const fields = isFields ? freeFields : 1;
  const cost1 = getExtensionCost(extension, type)!;
  const wood = cost1.wood * fields;
  const planks = cost1.planks * fields;
  const concrete = cost1.concrete * fields;
  const steel = cost1.steel * fields;
  const labor = cost1.labor * fields;
  const maxBuilders = cost1.maxBuilders * (isFields ? siteFields : 1);
  const definition = ExtensionDefinitions[extension];
  const report = getExtensionReport(host, extension);
  const finished = host.extensions?.includes(extension) === true;
  const state = report ? "building" : finished ? "finished" : "none";
  // an extension is offered until it is ordered, fields while some are free
  const offered = isFields ? freeFields > 0 : state === "none";
  // a dialog for a state that has passed (the site is finished) closes by itself
  const dialogOpen =
    (confirming === "cancel" && report !== undefined) ||
    (confirming === "remove" && finished);
  // a ground-floor facility is named and described like the standalone building
  const facility = isGroundFloorExtension(extension)
    ? (extension as BuildingType)
    : undefined;
  // the extra floors of the school campus have their own name, effect and note
  const campus = extension === "ExtraFloors" && type === "LargeSchool";
  const name = facility
    ? t(buildingKey(facility, "name"))
    : campus
      ? t("extensions.ExtraFloors.campusName")
      : t(`extensions.${extension}.name`);
  const schoolTeachers = BuildingDefinition.LargeSchool.consumes.labor;
  const campusFactor = definition.capacityFactor?.LargeSchool ?? 1;
  const campusRoom = (teachers: number) =>
    getPlaces(getClasses(teachers)).toLocaleString(language);
  // an extension that replaces the energy storage shows the capacity before and after
  const storage = definition.energyStorage?.[type];
  const before = BuildingDefinition[type].energyStorage?.capacity ?? 0;
  const capacityFactor = definition.capacityFactor?.[type];
  // the change of the harvest in a season, scaled to the fields, e.g. "+10 %"
  const harvestChange = (season: Season) => {
    const percent = Math.round(
      ((definition.seasonalFoodFactor?.[season] ?? definition.foodFactor) - 1) *
        100 *
        ((offered ? fields : finishedFields) / fieldTotal),
    );
    return `${percent < 0 ? "−" : "+"}${Math.abs(percent)} %`;
  };
  const effect = facility
    ? t(buildingKey(facility, "description"))
    : storage
      ? t("extensions.storage", {
          from: before.toLocaleString(language),
          to: storage.capacity.toLocaleString(language),
        })
      : campus
        ? t("extensions.ExtraFloors.campusEffect", {
            classes: getClasses(schoolTeachers),
            classesAfter: getClasses(schoolTeachers * campusFactor),
            teachers: schoolTeachers,
            teachersAfter: schoolTeachers * campusFactor,
            children: campusRoom(schoolTeachers),
            childrenAfter: campusRoom(schoolTeachers * campusFactor),
          })
        : capacityFactor
          ? t("extensions.capacityEffect", {
              food: host.building.produces.food,
              workers: host.building.consumes.labor,
              energy: host.building.consumes.energy,
              water: host.building.consumes.water,
              foodAfter: host.building.produces.food * capacityFactor,
              workersAfter: host.building.consumes.labor * capacityFactor,
              energyAfter: host.building.consumes.energy * capacityFactor,
              waterAfter: host.building.consumes.water * capacityFactor,
            })
          : t("extensions.effect", {
              energy:
                definition.solarEnergy[type]! *
                (offered ? fields : finishedFields),
              summer: harvestChange("summer"),
              spring: harvestChange("spring"),
              winter: harvestChange("winter"),
            });
  const cost = formatAmounts(t, {
    ...emptyResources,
    wood,
    planks,
    concrete,
    steel,
  });
  // the material of the finished fields is lost on removal
  const lostCost = isFields
    ? formatAmounts(t, {
        ...emptyResources,
        planks: cost1.planks * finishedFields,
      })
    : cost;
  const achievedNow = new Set(getAchieved());
  // the resources still missing for the extension, named by what produces them
  const lockResources = facility
    ? getLock(facility, achievedNow, true)?.resources
    : campus
      ? getExtensionRequiredResources(extension, type)!.filter(
          (resource) => !achievedNow.has(resource),
        )
      : undefined;
  const lock =
    lockResources && lockResources.length > 0 ? lockResources : undefined;
  const facilityReport =
    finished && facility && getFacilityReport(host, extension);
  const facilityMissing = formatMissingNamed(
    facilityReport ? facilityReport.missing : undefined,
    t,
  );
  const reportMissing = formatMissingNamed(report?.missing, t);
  const supermarket =
    finished && facility === "Supermarket"
      ? getFacilitySupermarketReport(host)
      : undefined;
  const foodCapacity = facility
    ? (BuildingDefinition[facility].storage?.food ?? 0)
    : 0;
  // removing a ground-floor supermarket loses the food above the capacity left
  const preview =
    confirming === "cancel"
      ? getCancelExtensionsPreview(host, extension)
      : getRemoveExtensionPreview(host, extension);
  return (
    <div
      className="extension-entry"
      data-testid={`extension-${extension}`}
      data-state={state}
    >
      <div className="bold row" data-testid="extension-name-row">
        {facility && (
          <img
            className="small"
            src={BuildingTypes[facility].icon}
            alt=""
            aria-hidden="true"
          />
        )}
        <span data-testid="extension-name">{name}</span>
      </div>
      {isFields && (
        <div className="small-text" data-testid="extension-fields">
          {siteFields > 0
            ? t("extensions.fieldsBuilding", {
                finished: finishedFields,
                total: fieldTotal,
                building: siteFields,
              })
            : t("extensions.fields", {
                finished: finishedFields,
                total: fieldTotal,
              })}
        </div>
      )}
      {offered && (
        <div className="small-text" data-testid="extension-cost">
          {t("extensions.cost", { amounts: cost, labor })}
        </div>
      )}
      {(isFields ? finishedFields > 0 || offered : state !== "building") && (
        <div className="small-text" data-testid="extension-effect">
          {effect}
        </div>
      )}
      {isFields && (
        <div className="small-text" data-testid="extension-drought">
          {t("extensions.FieldSolar.drought")}
        </div>
      )}
      {offered && lock && (
        <div className="small-text" data-testid="extension-lock-reason">
          {t("lock.needs", {
            producers: lock
              .map((resource) => t(`lock.producer.${resource}`))
              .join(t("lock.and")),
          })}
        </div>
      )}
      {facilityReport && (
        <div data-testid="extension-facility-report">
          {BuildingDefinition[facility!].consumes.labor > 0 && (
            <div data-testid="extension-workers">
              {t("buildingInfo.workers", {
                workers: facilityReport.workers,
                max: BuildingDefinition[facility!].consumes.labor,
              })}
            </div>
          )}
          {facilityReport.status && (
            <div data-testid="extension-status">
              {facilityMissing && facilityReport.status === "missing-resources"
                ? t("buildingInfo.statusMissing", { amounts: facilityMissing })
                : t(statusKeys[facilityReport.status])}
            </div>
          )}
        </div>
      )}
      {supermarket && <SupermarketSection report={supermarket} />}
      {state === "finished" && foodCapacity > 0 && (
        <div className="small-text" data-testid="extension-food-capacity">
          {t("extensions.foodCapacity", { count: foodCapacity })}
        </div>
      )}
      {report && (
        <div data-testid="extension-construction">
          <div data-testid="extension-progress">
            {t("buildingInfo.percentComplete", { percent: report.percent })}
          </div>
          <div data-testid="extension-builders">
            {t("buildingInfo.buildersLastWeek", {
              builders: report.builders,
              max: maxBuilders,
            })}
          </div>
          {report.estimate === undefined ? (
            <div data-testid="extension-waiting">
              {report.status === "waitingForMaterials" && reportMissing
                ? t("buildingInfo.waitingForMaterialsMissing", {
                    amounts: reportMissing,
                  })
                : t(
                    report.status === "waitingForMaterials"
                      ? "buildingInfo.waitingForMaterials"
                      : "buildingInfo.waitingForBuilders",
                  )}
            </div>
          ) : (
            <div data-testid="extension-weeks">
              {t("buildingInfo.weeksLeft", { count: report.estimate })}
            </div>
          )}
        </div>
      )}
      {offered && (
        <button
          type="button"
          className="small"
          data-testid="extension-start"
          disabled={!canStartExtension(host, extension)}
          onClick={() => {
            startExtension(host, extension);
            onChange();
          }}
        >
          <i>construction</i>
          <span>{t("extensions.extend")}</span>
        </button>
      )}
      {report && (
        <button
          type="button"
          className="small border"
          data-testid="extension-cancel"
          onClick={() => setConfirming("cancel")}
        >
          <span>{t("extensions.cancel")}</span>
        </button>
      )}
      {finished && (
        <button
          type="button"
          className="small border"
          data-testid="extension-remove"
          onClick={() => setConfirming("remove")}
        >
          <span>{t("extensions.remove")}</span>
        </button>
      )}
      {dialogOpen && (
        <DemolishDialog
          name={name}
          preview={preview}
          site
          movers={0}
          title={t(
            confirming === "cancel"
              ? "extensions.cancelTitle"
              : "extensions.removeTitle",
            { name },
          )}
          note={
            confirming === "cancel"
              ? t("demolish.workLost")
              : storage
                ? `${t("extensions.materialLost", { amounts: cost })} ${t(
                    "extensions.energyLost",
                    { capacity: before.toLocaleString(language) },
                  )}`
                : campus
                  ? `${t("extensions.materialLost", { amounts: cost })} ${t(
                      "extensions.ExtraFloors.campusRemoveNote",
                      { children: campusRoom(schoolTeachers) },
                    )}`
                  : t("extensions.materialLost", { amounts: lostCost })
          }
          confirmLabel={t(
            confirming === "cancel"
              ? "extensions.confirmCancel"
              : "extensions.confirmRemove",
          )}
          cancelLabel={t("extensions.keep")}
          onConfirm={() => {
            if (confirming === "cancel") {
              cancelExtensions(host, extension);
            } else {
              removeExtension(host, extension);
            }
            setConfirming(false);
            onChange();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
};

// the extensions a finished farm or agro-industrial farm can get
export const ExtensionsSection: FC<{
  host: PlacedBuilding;
  onChange: () => void;
}> = ({ host, onChange }) => {
  const { t } = useTranslation();
  const fitting = EXTENSIONS.filter(
    (extension) =>
      getExtensionCost(extension, host.building.type) !== undefined,
  );
  if (fitting.length === 0) {
    return null;
  }
  const entries = (list: ExtensionType[]) =>
    list.map((extension) => (
      <ExtensionEntry
        key={extension}
        host={host}
        extension={extension}
        onChange={onChange}
      />
    ));
  const groundFloor = fitting.filter(isGroundFloorExtension);
  // the facilities ordered or finished are listed; the unused types are offered
  // only while the building has room for one more
  const chosen = getExtensionTypes(host).filter(isGroundFloorExtension);
  const limit = GROUND_FLOOR_LIMIT[host.building.type]!;
  const listed = [
    ...chosen,
    ...(chosen.length < limit
      ? groundFloor.filter((extension) => !chosen.includes(extension))
      : []),
  ];
  return (
    <div data-testid="info-extensions">
      <h6 className="no-margin small">{t("extensions.title")}</h6>
      {entries(
        fitting.filter((extension) => !isGroundFloorExtension(extension)),
      )}
      {groundFloor.length > 0 && (
        <div data-testid="extension-ground-floor">
          <div className="bold" data-testid="extension-ground-floor-title">
            {t("extensions.groundFloor")}
            {limit > 1 && (
              <span data-testid="extension-wings">
                {" "}
                {t("extensions.wings", { used: chosen.length, max: limit })}
              </span>
            )}
          </div>
          {limit === 1 && chosen.length === 0 && (
            <div className="small-text" data-testid="extension-places">
              {t("extensions.places", {
                full: host.building.resident,
                reduced: GROUND_FLOOR_RESIDENT,
              })}
            </div>
          )}
          {limit > 1 && chosen.length >= limit && (
            <div className="small-text" data-testid="extension-full">
              {t("extensions.full")}
            </div>
          )}
          {entries(listed)}
        </div>
      )}
    </div>
  );
};
