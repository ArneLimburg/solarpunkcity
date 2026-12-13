import { useEffect, useRef, type FC } from "react";
import { useTranslation } from "react-i18next";
import type { Announcement } from "../../game/game";
import { BuildingTypes, buildingKey } from "../../engine/gameDefinitions";

// modal dialog that announces an achievement and the buildings it unlocked
export const AchievementDialog: FC<{
  announcement: Announcement;
  onClose: () => void;
}> = ({ announcement, onClose }) => {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const okButton = useRef<HTMLButtonElement>(null);
  const { resource, building, unlocked } = announcement;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    okButton.current!.focus();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="active"
      aria-labelledby="achievement-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h5 id="achievement-title" className="row">
        <img
          className="small"
          src={BuildingTypes[building].icon}
          alt=""
          aria-hidden="true"
        />
        <span>
          {t("achievement.title", {
            name: t(`achievement.name.${resource}`),
          })}
        </span>
      </h5>
      <p>{t(`achievement.text.${resource}`)}</p>
      <p>
        <strong>{t("achievement.available")}</strong>
      </p>
      <ul className="list">
        {unlocked.map((type) => (
          <li key={type} className="row">
            <img
              className="small"
              src={BuildingTypes[type].icon}
              alt=""
              aria-hidden="true"
            />
            <span>{t(buildingKey(type, "label"))}</span>
          </li>
        ))}
      </ul>
      {/* shown by the stylesheet while the list above is empty */}
      <p className="achievement-more">{t("achievement.more")}</p>
      <nav className="right-align">
        <button ref={okButton} onClick={onClose}>
          {t("achievement.ok")}
        </button>
      </nav>
    </dialog>
  );
};
