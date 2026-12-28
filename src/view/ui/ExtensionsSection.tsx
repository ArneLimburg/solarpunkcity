import { useState, type FC } from "react";
import { useTranslation } from "react-i18next";
import { getExtensionSites, type PlacedBuilding } from "../../engine/board";
import {
  ExtensionDefinitions,
  getExtensionCost,
  isGroundFloorExtension,
  type ExtensionType,
} from "../../engine/extensions";
import { emptyResources } from "../../engine/resources";
import {
  canStartExtension,
  cancelExtension,
  getCancelExtensionPreview,
  getExtensionReport,
  getRemoveExtensionPreview,
  removeExtension,
  startExtension,
} from "../../game/game";
import { DemolishDialog } from "./DemolishDialog";
import { formatAmounts } from "./demolishText";

const EXTENSIONS = Object.keys(ExtensionDefinitions) as ExtensionType[];

// one entry of the section: what it costs and does, its progress and the button
const ExtensionEntry: FC<{
  host: PlacedBuilding;
  extension: ExtensionType;
  onChange: () => void;
}> = ({ host, extension, onChange }) => {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState<"cancel" | "remove" | false>(
    false,
  );
  const type = host.building.type;
  const { planks, steel, labor, maxBuilders } = getExtensionCost(
    extension,
    type,
  )!;
  const definition = ExtensionDefinitions[extension];
  const report = getExtensionReport(host, extension);
  const finished = host.extensions?.includes(extension) === true;
  const state = report ? "building" : finished ? "finished" : "none";
  // a dialog for a state that has passed (the site is finished) closes by itself
  const dialogOpen =
    (confirming === "cancel" && state === "building") ||
    (confirming === "remove" && state === "finished");
  const name = t(`extensions.${extension}.name`);
  const effect = t("extensions.effect", {
    energy: definition.solarEnergy[type] ?? 0,
    percent: Math.round((1 - definition.foodFactor) * 100),
  });
  const cost = formatAmounts(t, { ...emptyResources, planks, steel });
  const site = getExtensionSites().find(
    (other) => other.host === host && other.extension === extension,
  );
  // removing a ground-floor supermarket loses the food above the capacity left
  const preview = site
    ? getCancelExtensionPreview(site)
    : getRemoveExtensionPreview(host, extension);
  return (
    <div
      className="extension-entry"
      data-testid={`extension-${extension}`}
      data-state={state}
    >
      <div className="bold" data-testid="extension-name">
        {name}
      </div>
      {state === "none" && (
        <div className="small-text" data-testid="extension-cost">
          {t("extensions.cost", { amounts: cost, labor })}
        </div>
      )}
      {state !== "building" && (
        <div className="small-text" data-testid="extension-effect">
          {effect}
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
              {t(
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
      {state === "none" && (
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
      {state === "building" && (
        <button
          type="button"
          className="small border"
          data-testid="extension-cancel"
          onClick={() => setConfirming("cancel")}
        >
          <span>{t("extensions.cancel")}</span>
        </button>
      )}
      {state === "finished" && (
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
              : t("extensions.materialLost", { amounts: cost })
          }
          confirmLabel={t(
            confirming === "cancel"
              ? "extensions.confirmCancel"
              : "extensions.confirmRemove",
          )}
          cancelLabel={t("extensions.keep")}
          onConfirm={() => {
            if (confirming === "cancel") {
              cancelExtension(site!);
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
      // the ground-floor facilities are not offered yet
      !isGroundFloorExtension(extension) &&
      getExtensionCost(extension, host.building.type) !== undefined,
  );
  if (fitting.length === 0) {
    return null;
  }
  return (
    <div data-testid="info-extensions">
      <h6 className="no-margin small">{t("extensions.title")}</h6>
      {fitting.map((extension) => (
        <ExtensionEntry
          key={extension}
          host={host}
          extension={extension}
          onChange={onChange}
        />
      ))}
    </div>
  );
};
