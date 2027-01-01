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

// modal dialog with one or two buttons; Escape is refused unless `onCancel`
const SaveModal: FC<{
  testId: string;
  title: string;
  lines: { testId: string; text: string }[];
  confirm: { testId: string; label: string; error?: boolean };
  focusConfirm?: boolean;
  onConfirm: () => void;
  cancel?: { testId: string; label: string; onCancel: () => void };
}> = ({ testId, title, lines, confirm, focusConfirm, onConfirm, cancel }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    (focusConfirm ? confirmButton : cancelButton).current!.focus();
    return () => element.close();
  }, [focusConfirm]);
  return (
    <dialog
      ref={dialog}
      className="active save-dialog"
      data-testid={testId}
      aria-labelledby={`${testId}-title`}
      onCancel={(event) => {
        event.preventDefault();
        cancel?.onCancel();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <h5 id={`${testId}-title`}>{title}</h5>
      {lines.map((line) => (
        <p key={line.testId} data-testid={line.testId}>
          {line.text}
        </p>
      ))}
      <nav className="right-align">
        {cancel && (
          <button
            ref={cancelButton}
            type="button"
            className="border"
            data-testid={cancel.testId}
            onClick={cancel.onCancel}
          >
            {cancel.label}
          </button>
        )}
        <button
          ref={confirmButton}
          type="button"
          className={confirm.error ? "error" : undefined}
          data-testid={confirm.testId}
          onClick={onConfirm}
        >
          {confirm.label}
        </button>
      </nav>
    </dialog>
  );
};

// asks before the current city is deleted; "Cancel" has the focus
export const NewCityDialog: FC<{
  week: number;
  population: number;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ week, population, onConfirm, onCancel }) => {
  const { t } = useTranslation();
  return (
    <SaveModal
      testId="new-city-dialog"
      title={t("save.confirmTitle")}
      lines={[
        {
          testId: "new-city-dialog-text",
          text: t("save.confirmText", { week, population }),
        },
      ]}
      confirm={{
        testId: "new-city-dialog-confirm",
        label: t("save.newCity"),
        error: true,
      }}
      onConfirm={onConfirm}
      cancel={{
        testId: "new-city-dialog-cancel",
        label: t("save.cancel"),
        onCancel,
      }}
    />
  );
};

// an older window: another window owns the save, the game here has stopped
export const OtherWindowDialog: FC<{ onContinue: () => void }> = ({
  onContinue,
}) => {
  const { t } = useTranslation();
  return (
    <SaveModal
      testId="other-window-dialog"
      title={t("save.otherWindow")}
      lines={[]}
      confirm={{ testId: "other-window-continue", label: t("save.continue") }}
      focusConfirm
      onConfirm={onContinue}
    />
  );
};

// the saved city needs an older version that cannot be checked (offline)
export const OldVersionDialog: FC<{ onRetry: () => void }> = ({ onRetry }) => {
  const { t } = useTranslation();
  return (
    <SaveModal
      testId="old-version-dialog"
      title={t("save.oldVersionTitle")}
      lines={[{ testId: "old-version-text", text: t("save.oldVersionText") }]}
      confirm={{ testId: "old-version-retry", label: t("save.tryAgain") }}
      focusConfirm
      onConfirm={onRetry}
    />
  );
};

// notice in an old version of the game; can be closed
export const OldVersionNotice: FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation();
  return (
    <div
      className="hud-glass save-notice old-version-notice"
      role="status"
      data-testid="old-version-notice"
    >
      <p>{t("save.oldVersionNotice")}</p>
      <button
        type="button"
        className="circle transparent small"
        data-testid="old-version-notice-close"
        aria-label={t("save.dismiss")}
        onClick={onClose}
      >
        <i>close</i>
      </button>
    </div>
  );
};

// dismissible notice for the first unexpected error of the session
export const ErrorNotice: FC<{
  error: { message: string };
  details: string;
  onClose: () => void;
}> = ({ error, details, onClose }) => {
  const { t } = useTranslation();
  return (
    <div
      className="hud-glass save-notice"
      role="alert"
      data-testid="error-notice"
    >
      <p>
        {t("error.notice")}{" "}
        <span data-testid="error-notice-message">{error.message}</span>
      </p>
      <button
        type="button"
        className="small"
        data-testid="error-notice-copy"
        onClick={() => {
          void navigator.clipboard?.writeText(details);
        }}
      >
        {t("error.copy")}
      </button>
      <button
        type="button"
        className="circle transparent small"
        data-testid="error-notice-close"
        aria-label={t("save.dismiss")}
        onClick={onClose}
      >
        <i>close</i>
      </button>
    </div>
  );
};

// dismissible notice that the city could not be exported
export const ExportNotice: FC<{ reason: string; onClose: () => void }> = ({
  reason,
  onClose,
}) => {
  const { t } = useTranslation();
  return (
    <div
      className="hud-glass save-notice"
      role="alert"
      data-testid="export-notice"
    >
      <p>
        {t("save.exportFailed")}{" "}
        <span data-testid="export-notice-reason">{reason}</span>
      </p>
      <button
        type="button"
        className="circle transparent small"
        data-testid="export-notice-close"
        aria-label={t("save.dismiss")}
        onClick={onClose}
      >
        <i>close</i>
      </button>
    </div>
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
