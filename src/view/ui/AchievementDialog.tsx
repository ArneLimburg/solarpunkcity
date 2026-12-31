import { useEffect, useRef, type FC } from "react";
import { useTranslation } from "react-i18next";
import type { Announcement } from "../../game/game";
import { CITY_SIZES } from "../../engine/achievements";
import {
  BuildMenuCategories,
  BuildingCategories,
  BuildingTypes,
  buildingKey,
  categoryKey,
} from "../../engine/gameDefinitions";
import { groupByCategory } from "../../engine/menuOrder";

// modal dialog that announces an achievement and the buildings it unlocked
export const AchievementDialog: FC<{
  announcement: Announcement;
  onClose: () => void;
}> = ({ announcement, onClose }) => {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const okButton = useRef<HTMLButtonElement>(null);
  const isSize = "size" in announcement;
  const name = isSize ? announcement.size : announcement.resource;
  const icon = isSize
    ? BuildingCategories.RESIDENTIAL.icon
    : BuildingTypes[announcement.building].icon;
  const unlocked = isSize ? [] : announcement.unlocked;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    okButton.current!.focus({ preventScroll: true });
    element.scrollTop = 0;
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
        <img className="small" src={icon} alt="" aria-hidden="true" />
        <span className="achievement-heading">
          <small className="achievement-kicker">{t("achievement.title")}</small>
          <span>
            {t(isSize ? `citySize.${name}` : `achievement.name.${name}`)}
          </span>
        </span>
      </h5>
      {isSize ? (
        <>
          <p>
            {t(`achievement.sizeText.${name}`, {
              residents: CITY_SIZES.find(({ id }) => id === name)!.from,
            })}
          </p>
          {name === "settlement" && <p>{t("achievement.settlementParents")}</p>}
        </>
      ) : (
        <>
          <p>{t(`achievement.text.${name}`)}</p>
          <p>
            <strong>{t("achievement.available")}</strong>
          </p>
          <ul className="list">
            {groupByCategory(unlocked).map(({ category, types }) => (
              <li key={category} className="row achievement-category">
                <img
                  className="small"
                  src={
                    BuildMenuCategories.find(({ name }) => name === category)!
                      .icon
                  }
                  alt=""
                  aria-hidden="true"
                />
                <span className="achievement-buildings">
                  <strong>{t(categoryKey(category))}</strong>
                  <small>
                    {types
                      .map((type) => t(buildingKey(type, "label")))
                      .join(", ")}
                  </small>
                </span>
              </li>
            ))}
          </ul>
          {/* shown by the stylesheet while the list above is empty */}
          <p className="achievement-more">{t("achievement.more")}</p>
        </>
      )}
      <nav className="right-align">
        <button ref={okButton} onClick={onClose}>
          {t("achievement.ok")}
        </button>
      </nav>
    </dialog>
  );
};
