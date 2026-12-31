import { useEffect, useRef, type FC } from "react";
import { useTranslation } from "react-i18next";

// what is known about a save that does not fit this version of the game
export type UnreadableSave = { week?: number; population?: number };

// modal notice at the start: the saved city cannot be opened; the only way
// on is a new city, the old save stays until the button is pressed
export const SaveDialog: FC<{
  save: UnreadableSave;
  onNewCity: () => void;
}> = ({ save, onNewCity }) => {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    button.current!.focus();
    // no cleanup: the dialog stays until the page reloads
  }, []);
  return (
    <dialog
      ref={dialog}
      className="active save-dialog"
      data-testid="save-dialog"
      aria-labelledby="save-dialog-title"
      onCancel={(event) => event.preventDefault()}
    >
      <h5 id="save-dialog-title">{t("save.unreadableTitle")}</h5>
      <p>{t("save.unreadableText")}</p>
      {save.week !== undefined && (
        <p data-testid="save-dialog-week">
          {t("save.unreadableWeek", { week: save.week })}
        </p>
      )}
      {save.population !== undefined && (
        <p data-testid="save-dialog-population">
          {t("save.unreadablePopulation", { count: save.population })}
        </p>
      )}
      <nav className="right-align">
        <button
          ref={button}
          type="button"
          className="error"
          data-testid="save-dialog-new"
          onClick={onNewCity}
        >
          {t("save.newCity")}
        </button>
      </nav>
    </dialog>
  );
};

// dismissible notice that the city could not be saved
export const SaveNotice: FC<{ reason: string; onClose: () => void }> = ({
  reason,
  onClose,
}) => {
  const { t } = useTranslation();
  return (
    <div
      className="hud-glass save-notice"
      role="alert"
      data-testid="save-notice"
    >
      <p>
        {t("save.failed")}{" "}
        <span data-testid="save-notice-reason">{reason}</span>
      </p>
      <button
        type="button"
        className="circle transparent small"
        data-testid="save-notice-close"
        aria-label={t("save.dismiss")}
        onClick={onClose}
      >
        <i>close</i>
      </button>
    </div>
  );
};
