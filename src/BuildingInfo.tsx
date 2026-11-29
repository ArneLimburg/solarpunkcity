import type { FC } from "react";
import { useTranslation } from "react-i18next";
import type { HexCoordinates } from "./board";
import { formatEcology, nonZeroResources } from "./buildingDetails";
import { BuildingTypes, type Building } from "./gameDefinitions";
import type {
  BuildingReport,
  BuildingStatus,
  ConstructionReport,
} from "./game";
import type { Resources } from "./resources";
import type { Resident } from "./settlers";
import { resourceIcons } from "./resourceIcons";

const statusKeys: Record<BuildingStatus, string> = {
  "not-needed": "buildingInfo.statusNotNeeded",
  "no-workers": "buildingInfo.statusNoWorkers",
  "missing-resources": "buildingInfo.statusMissingResources",
};

const Section: FC<{ title: string; resources: Resources; testId: string }> = ({
  title,
  resources,
  testId,
}) => {
  const entries = nonZeroResources(resources);
  if (entries.length === 0) return null;
  return (
    <div data-testid={testId}>
      <div className="small-text">{title}</div>
      <div className="row wrap">
        {entries.map(([name, value]) => (
          <span
            key={name}
            className="chip no-margin"
            title={name}
            aria-label={name}
            data-testid={`info-${name}`}
          >
            <i>{resourceIcons[name]}</i>
            <span>{String(value)}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

export const BuildingInfo: FC<{
  building: Building;
  center: HexCoordinates;
  report: BuildingReport | undefined;
  occupants: Resident[];
  construction: ConstructionReport | undefined; // construction sites only
  storedWood: number;
  fieldEfficiency: number; // percent
  onSelectResident: (id: number) => void;
  onClose: () => void;
}> = ({
  building,
  center,
  report,
  occupants,
  construction,
  storedWood,
  fieldEfficiency,
  onSelectResident,
  onClose,
}) => {
  const { t } = useTranslation();
  return (
    <article className="hud-glass hud-panel" data-testid="building-info">
      <div className="row no-wrap">
        <img
          className="small"
          src={BuildingTypes[building.type].icon}
          alt=""
          aria-hidden="true"
        />
        <div className="max">
          <h6 className="no-margin">{building.name}</h6>
          <div className="small-text" data-testid="info-center">
            {center.q}, {center.r}
          </div>
        </div>
        <span className="chip no-margin" data-testid="info-ecology">
          <i>eco</i>
          <span>
            {/* rounded against floating point noise such as 1.4000000000000001 */}
            {formatEcology(
              Math.round(building.ecology * building.size * 100) / 100,
            )}
          </span>
        </span>
        <button
          className="circle transparent small"
          aria-label={t("buildingInfo.close")}
          onClick={onClose}
        >
          <i aria-hidden="true">close</i>
        </button>
      </div>
      {construction && (
        <div data-testid="info-construction">
          <h6 className="no-margin small">{t("buildingInfo.construction")}</h6>
          <div data-testid="info-progress">
            {t("buildingInfo.percentComplete", {
              percent: construction.percent,
            })}
          </div>
          <div data-testid="info-remaining-work">
            {t("buildingInfo.remainingWork", {
              work: construction.remainingWork,
            })}
          </div>
          <div data-testid="info-builders">
            {t("buildingInfo.buildersLastWeek", {
              builders: construction.builders,
              max: building.maxBuilders,
            })}
          </div>
          {construction.weeks === undefined ? (
            <div data-testid="info-waiting">
              {t("buildingInfo.waitingForBuilders")}
            </div>
          ) : (
            <div data-testid="info-weeks">
              {t("buildingInfo.weeksLeft", { count: construction.weeks })}
            </div>
          )}
        </div>
      )}
      {!construction && building.resident > 0 && (
        <div data-testid="info-residents">
          <h6 className="no-margin small">{t("buildingInfo.residents")}</h6>
          <div data-testid="info-residents-count">
            {occupants.length} / {building.resident}
          </div>
          {occupants.length === 0 ? (
            <div data-testid="info-no-residents">
              {t("buildingInfo.noResidents")}
            </div>
          ) : (
            <ul className="no-margin" data-testid="info-resident-list">
              {occupants.map(({ id, name }) => (
                <li key={id}>
                  <a
                    href="#"
                    data-testid={`info-resident-${id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      onSelectResident(id);
                    }}
                  >
                    {name}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!construction && building.storage && building.storage.wood > 0 && (
        <div data-testid="info-wood-stock">
          {t("buildingInfo.woodStock", {
            stored: storedWood,
            capacity: building.storage.wood,
          })}
        </div>
      )}
      {!construction && building.produces.food > 0 && (
        <div data-testid="info-field-efficiency">
          {t("buildingInfo.fieldEfficiency", { percent: fieldEfficiency })}
        </div>
      )}
      {construction ? null : report ? (
        <div data-testid="info-last-week">
          <h6 className="no-margin small">{t("buildingInfo.lastWeek")}</h6>
          {building.consumes.labor > 0 && (
            <div data-testid="info-workers">
              {t("buildingInfo.workers", {
                workers: report.workers,
                max: building.consumes.labor,
              })}
            </div>
          )}
          <Section
            title={t("buildingInfo.produced")}
            resources={report.produced}
            testId="info-produced"
          />
          <Section
            title={t("buildingInfo.consumed")}
            resources={report.consumed}
            testId="info-consumed"
          />
          {report.status && (
            <div data-testid="info-status">{t(statusKeys[report.status])}</div>
          )}
        </div>
      ) : (
        <div data-testid="info-no-data">{t("buildingInfo.noData")}</div>
      )}
    </article>
  );
};
