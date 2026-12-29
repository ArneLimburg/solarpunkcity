import { useEffect, useRef, useState, type FC } from "react";
import { useTranslation } from "react-i18next";
import {
  CHANGE_NOTICE_MS,
  hasAmounts,
  loseText,
  recoverText,
  yardHint,
} from "./demolishText";
import type { DemolitionPreview } from "../../game/game";

// modal confirmation of a demolition; the numbers follow the game, and a
// change asks the player again before the confirm button works
export const DemolishDialog: FC<{
  name: string;
  preview: DemolitionPreview;
  site?: boolean; // a construction site: changed numbers do not block the confirmation
  movers: number; // residents who must move
  title?: string; // replaces "Demolish {name}?"
  note?: string; // replaces the line about the lost work or the movers
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  name,
  preview,
  site = false,
  movers,
  title,
  note,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const key = JSON.stringify([preview.recovered, movers]);
  // the numbers that the player has seen for a while
  const [shownKey, setShownKey] = useState(key);
  // material keeps arriving at a site: the numbers update, the button stays usable
  const changed = !site && shownKey !== key;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    cancelButton.current!.focus();
    return () => element.close();
  }, []);
  useEffect(() => {
    if (!changed) return;
    const timer = setTimeout(() => setShownKey(key), CHANGE_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [changed, key]);
  return (
    <dialog
      ref={dialog}
      className="active"
      data-testid="demolish-dialog"
      aria-labelledby="demolish-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      // keys and clicks stay in the dialog and do not reach the map
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <h5 id="demolish-title">{title ?? t("demolish.title", { name })}</h5>
      <p data-testid="demolish-recovered">{recoverText(t, preview)}</p>
      {hasAmounts(preview.lost) && (
        <p data-testid="demolish-lost">{loseText(t, preview)}</p>
      )}
      {yardHint(t, preview) && (
        <p data-testid="demolish-yard">{yardHint(t, preview)}</p>
      )}
      {note !== undefined && <p data-testid="demolish-work">{note}</p>}
      {note === undefined && site && (
        <p data-testid="demolish-work">{t("demolish.workLost")}</p>
      )}
      {note === undefined && !site && (
        <p data-testid="demolish-movers">
          {t("demolish.movers", { count: movers })}
        </p>
      )}
      {changed && (
        <p className="error-text" role="alert" data-testid="demolish-changed">
          {t("demolish.changed")}
        </p>
      )}
      <nav className="right-align">
        <button
          ref={cancelButton}
          type="button"
          className="border"
          data-testid="demolish-cancel"
          onClick={onCancel}
        >
          {cancelLabel ?? t("demolish.cancel")}
        </button>
        <button
          type="button"
          className="error"
          data-testid="demolish-confirm"
          disabled={changed}
          onClick={onConfirm}
        >
          <i>delete</i>
          <span>{confirmLabel ?? t("demolish.confirm")}</span>
        </button>
      </nav>
    </dialog>
  );
};
