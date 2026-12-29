import { useEffect, useRef, type FC } from "react";
import { useTranslation } from "react-i18next";
import type { BuildingType } from "../../engine/gameDefinitions";
import type { PlacementObstacle } from "../../game/game";
import { placementReason, placementTitle } from "./placementText";

// modal note that names why the selected building cannot be placed on the
// tapped tile; the game keeps running
export const PlacementDialog: FC<{
  type: BuildingType;
  obstacle: PlacementObstacle;
  onClose: () => void;
}> = ({ type, obstacle, onClose }) => {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const okButton = useRef<HTMLButtonElement>(null);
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
      data-testid="placement-dialog"
      aria-labelledby="placement-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // keys and clicks stay in the dialog and do not reach the map
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <h5 id="placement-title">{placementTitle(t, type)}</h5>
      <p data-testid="placement-reason">{placementReason(t, type, obstacle)}</p>
      <nav className="right-align">
        <button
          ref={okButton}
          type="button"
          data-testid="placement-ok"
          onClick={onClose}
        >
          {t("placement.ok")}
        </button>
      </nav>
    </dialog>
  );
};
