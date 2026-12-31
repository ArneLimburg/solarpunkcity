import { useEffect, useRef, useState, type FC } from "react";
import { useTranslation } from "react-i18next";
import type { HexCoordinates, PlacedBuilding } from "../../engine/board";
import { ageInWeek, formatShortTime } from "../../engine/calendar";
import { getActivityIcon } from "./activityIcons";
import { getHobbyKey } from "./hobbyName";
import { buildingKey, type BuildingType } from "../../engine/gameDefinitions";
import type { WayToWork } from "../../population/commute";
import {
  getChildOccupation,
  getLifeStage,
  getOccupationForStage,
} from "../../population/lifeStages";
import { DAYCARE_MAX_AGE } from "../../population/daycare";
import type { Resident } from "../../population/residents";
import type { SchoolStatus } from "../../population/schools";
import type { Activity } from "../walking/walkers";

const REFRESH_MS = 200;

export const SettlerProfile: FC<{
  resident: Resident;
  week: number; // the current in-game week
  schoolStatus: SchoolStatus | undefined;
  care: { needed: boolean; cared: boolean }; // of the last weekly tick
  // a child looked after in a daycare, a parent at home (last weekly tick)
  daycare: { lookedAfter: boolean; atHome: boolean };
  home: PlacedBuilding | undefined;
  work?: { type: BuildingType; way: WayToWork }; // the workplace of the week
  family: { parents: Resident[]; children: Resident[] };
  onSelectResident: (id: number) => void;
  getActivity: (id: number) => Activity | undefined;
  getOccupation: (id: number) => string | undefined;
  isHomeUnreachable: (id: number) => boolean | undefined;
  // shows the live view of the settler in the canvas, returns the function
  // that removes it again; throws if it cannot be set up
  attachPreview: (canvas: HTMLCanvasElement, id: number) => () => void;
  onOpenHome: (center: HexCoordinates) => void;
  onClose: () => void;
}> = ({
  resident,
  week,
  schoolStatus,
  care,
  daycare,
  home,
  work,
  family,
  onSelectResident,
  getActivity,
  getOccupation,
  isHomeUnreachable,
  attachPreview,
  onOpenHome,
  onClose,
}) => {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  // the preview lives as long as the profile shows this resident
  useEffect(() => {
    try {
      setPreviewFailed(false);
      return attachPreview(canvasRef.current!, resident.id);
    } catch (error) {
      console.error(error);
      setPreviewFailed(true);
    }
  }, [resident.id, attachPreview]);
  // activity and occupation change with the animation, not with the game state
  const [activity, setActivity] = useState(() => getActivity(resident.id));
  const [occupation, setOccupation] = useState(() =>
    getOccupation(resident.id),
  );
  const [unreachable, setUnreachable] = useState(
    () => isHomeUnreachable(resident.id) === true,
  );
  useEffect(() => {
    const update = () => {
      setActivity(getActivity(resident.id));
      setOccupation(getOccupation(resident.id));
      setUnreachable(isHomeUnreachable(resident.id) === true);
    };
    update();
    const interval = setInterval(update, REFRESH_MS);
    return () => clearInterval(interval);
  }, [resident.id, getActivity, getOccupation, isHomeUnreachable]);
  const age = ageInWeek(resident.birthDate, week);
  const stage = getLifeStage(age);
  const child = getChildOccupation(age, schoolStatus, resident.schoolWeeks);
  return (
    <article className="hud-glass hud-panel" data-testid="settler-profile">
      <canvas
        ref={canvasRef}
        data-testid="settler-preview"
        hidden={previewFailed}
        style={{
          display: previewFailed ? "none" : "block",
          position: "static",
          width: "100%",
          height: "auto",
          aspectRatio: "4 / 3",
          borderRadius: "0.5rem",
        }}
      />
      <div className="row no-wrap">
        <div className="max">
          <h6 className="no-margin" data-testid="settler-name">
            {resident.name}
          </h6>
          <div className="small-text" data-testid="settler-subline">
            {t("settler.subline", {
              age,
              stage: t(`lifeStage.${stage}`),
              date: formatShortTime(resident.birthDate),
            })}
          </div>
          <div style={{ fontWeight: "bold" }}>
            {activity && (
              <i
                aria-hidden="true"
                className="small"
                data-testid="settler-activity-icon"
              >
                {getActivityIcon(activity)}
              </i>
            )}{" "}
            <span data-testid="settler-activity">
              {activity && t(`activity.${activity}`)}
            </span>
          </div>
          <div className="small-text" data-testid="settler-occupation">
            {t("settler.occupation")}{" "}
            {stage === "Child"
              ? t(`occupation.${child.key}`, { grade: child.grade })
              : t(`occupation.${getOccupationForStage(stage, occupation)}`)}
          </div>
          <div className="small-text" data-testid="settler-hobby">
            {t("settler.hobby")} {t(getHobbyKey(resident.hobby, age))}
          </div>
          {care.needed && (
            <div className="small-text" data-testid="settler-care">
              {t("settler.needsCare")}{" "}
              {care.cared ? t("settler.cared") : t("settler.withoutCare")}
            </div>
          )}
          {age <= DAYCARE_MAX_AGE && (
            <div className="small-text" data-testid="settler-daycare">
              {t("settler.daycare")}{" "}
              {daycare.lookedAfter
                ? t("settler.inDaycare")
                : t("settler.childAtHome")}
            </div>
          )}
          {daycare.atHome && (
            <div className="small-text" data-testid="settler-parent-at-home">
              {t("settler.parentAtHome")}
            </div>
          )}
          <div className="small-text" data-testid="settler-home">
            {t("settler.home")}{" "}
            {home ? (
              <a
                href="#"
                data-testid="settler-home-link"
                onClick={(event) => {
                  event.preventDefault();
                  onOpenHome(home.center);
                }}
              >
                {t(buildingKey(home.building.type, "name"))}
              </a>
            ) : (
              t("settler.unhoused")
            )}
            {home && unreachable && (
              <span data-testid="settler-home-unreachable">
                {" "}
                <i aria-hidden="true" className="tiny">
                  wrong_location
                </i>{" "}
                {t("settler.cannotReachHome")}
              </span>
            )}
          </div>
          {work && (
            <div className="small-text" data-testid="settler-work">
              {t("settler.workplace")}{" "}
              {t("settler.workWay", {
                type: t(buildingKey(work.type, "name")),
                steps: work.way.steps,
                means: t(`settler.means.${work.way.means}`),
              })}
            </div>
          )}
          {(family.parents.length > 0 || family.children.length > 0) && (
            <div className="small-text" data-testid="settler-family">
              {t("settler.family")}
              {(
                [
                  ["parents", family.parents],
                  ["children", family.children],
                ] as const
              )
                .filter(([, members]) => members.length > 0)
                .map(([kind, members]) => (
                  <div key={kind} data-testid={`settler-${kind}`}>
                    {t(`settler.${kind}`)}{" "}
                    {members.map((member, i) => (
                      <span key={member.id}>
                        {i > 0 && ", "}
                        <a
                          href="#"
                          data-testid="settler-family-link"
                          onClick={(event) => {
                            event.preventDefault();
                            onSelectResident(member.id);
                          }}
                        >
                          {member.name}
                        </a>
                      </span>
                    ))}
                  </div>
                ))}
            </div>
          )}
        </div>
        <button
          className="circle transparent small"
          aria-label={t("settler.close")}
          onClick={onClose}
        >
          <i aria-hidden="true">close</i>
        </button>
      </div>
    </article>
  );
};
