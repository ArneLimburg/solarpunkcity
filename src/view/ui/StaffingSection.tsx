import { useEffect, useRef, useState, type FC } from "react";
import { useTranslation } from "react-i18next";
import type { Building, BuildingType } from "../../engine/gameDefinitions";
import {
  getStaffingPosition,
  isStaffingOrderChanged,
  moveStaffingDown,
  moveStaffingToTop,
  moveStaffingUp,
  resetStaffingOrder,
} from "../../game/game";
import { getPlaceNameKey, getStaffingKind } from "./staffingFormat";

const BUTTON_STYLE = { minWidth: "44px", minHeight: "44px" };

// asks before the whole order is reset
const ResetDialog: FC<{ onConfirm: () => void; onCancel: () => void }> = ({
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    cancelButton.current!.focus();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="active"
      data-testid="staffing-reset-dialog"
      aria-labelledby="staffing-reset-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <h5 id="staffing-reset-title">{t("staffing.resetTitle")}</h5>
      <nav className="right-align">
        <button
          ref={cancelButton}
          type="button"
          className="border"
          data-testid="staffing-reset-cancel"
          onClick={onCancel}
        >
          {t("staffing.cancel")}
        </button>
        <button
          type="button"
          data-testid="staffing-reset-confirm"
          onClick={onConfirm}
        >
          {t("staffing.confirm")}
        </button>
      </nav>
    </dialog>
  );
};

// "Workers first": the place of the building type (or of the construction
// sites) in the order in which the workers are shared out
export const StaffingSection: FC<{
  building: Building;
  site?: boolean; // a construction site or an extension
  onChange: () => void;
}> = ({ building, site = false, onChange }) => {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const staffing = getStaffingKind(building, site);
  const position =
    staffing.kind === "order" ? getStaffingPosition(staffing.type) : undefined;
  // nothing to show, or the type has no place in the order (no building of it)
  if (staffing.kind === "none" || (staffing.kind === "order" && !position)) {
    return null;
  }
  if (staffing.kind !== "order") {
    return (
      <div data-testid="info-staffing">
        <h6 className="no-margin small">{t("staffing.title")}</h6>
        <div data-testid="info-staffing-fixed">
          {t(staffing.kind === "always" ? "staffing.always" : "staffing.water")}
        </div>
      </div>
    );
  }
  const { type } = staffing;
  const { above, below, ...place } = position!; // checked above
  const neighbors = [
    above && t("staffing.after", { name: t(getPlaceNameKey(above)) }),
    below && t("staffing.before", { name: t(getPlaceNameKey(below)) }),
  ]
    .filter(Boolean)
    .join(", ");
  const move =
    (action: (type: BuildingType | "Construction") => void) => () => {
      action(type);
      onChange();
    };
  const atTop = above === undefined;
  const atEnd = below === undefined;
  return (
    <div data-testid="info-staffing">
      <h6 className="no-margin small">{t("staffing.title")}</h6>
      <div data-testid="info-staffing-place">
        {t("staffing.place", {
          position: place.position,
          count: place.count,
        })}
      </div>
      <div data-testid="info-staffing-neighbors">{neighbors}</div>
      <div className="row">
        <button
          type="button"
          className="transparent circle"
          style={BUTTON_STYLE}
          data-testid="staffing-top"
          aria-label={t("staffing.top")}
          title={t("staffing.top")}
          disabled={atTop}
          onClick={move(moveStaffingToTop)}
        >
          <i>vertical_align_top</i>
        </button>
        <button
          type="button"
          className="transparent circle"
          style={BUTTON_STYLE}
          data-testid="staffing-up"
          aria-label={t("staffing.up")}
          title={t("staffing.up")}
          disabled={atTop}
          onClick={move(moveStaffingUp)}
        >
          <i>arrow_upward</i>
        </button>
        <button
          type="button"
          className="transparent circle"
          style={BUTTON_STYLE}
          data-testid="staffing-down"
          aria-label={t("staffing.down")}
          title={t("staffing.down")}
          disabled={atEnd}
          onClick={move(moveStaffingDown)}
        >
          <i>arrow_downward</i>
        </button>
      </div>
      <div className="small-text">
        {t(site ? "staffing.noteSites" : "staffing.note")}
      </div>
      {isStaffingOrderChanged() && (
        <button
          type="button"
          className="transparent small"
          style={{ minHeight: "44px" }}
          data-testid="staffing-reset"
          onClick={() => setConfirming(true)}
        >
          {t("staffing.reset")}
        </button>
      )}
      {confirming && (
        <ResetDialog
          onConfirm={() => {
            setConfirming(false);
            resetStaffingOrder();
            onChange();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
};
