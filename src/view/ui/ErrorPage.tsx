import { Component, useState, type FC, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { deliverFile, downloadFile, getExportName } from "../cityExport";
import { getErrorDetails, getSaveHeader, isWebGlError } from "../errorPage";
import { SAVE_VERSION } from "../../stats/savedGame";
import { readSave, removeSave } from "../saveStorage";

const buttonStyle = {
  padding: "0.6rem 1rem",
  border: "1px solid #fff",
  borderRadius: "0.5rem",
  background: "transparent",
  color: "#fff",
  font: "inherit",
  cursor: "pointer",
} as const;

// the page after an error that stopped the game; it reads the stored save
// but never writes it and uses no game state
export const ErrorPage: FC<{ error: unknown }> = ({ error }) => {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const saved = readSave();
  const text = saved.status === "found" ? saved.text : undefined;
  const webGl = isWebGlError(error);
  const details = getErrorDetails(error, getSaveHeader(text), SAVE_VERSION);
  const exportCity = (text: string) => {
    const name = getExportName(text);
    const file = new File([text], name, { type: "text/plain" });
    const isTouch = window.matchMedia("(pointer: coarse)").matches;
    void deliverFile(file, { navigator, isTouch, download: downloadFile });
  };
  return (
    <div
      role="alert"
      data-testid="error-page"
      style={{
        position: "fixed",
        inset: 0,
        overflow: "auto",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "1rem",
        padding: "1rem",
        boxSizing: "border-box",
        background: "#336b2e",
        color: "#fff",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ fontSize: "2rem", fontWeight: 600, textAlign: "center" }}>
        Solar Punk City
      </div>
      <p
        data-testid={webGl ? "error-page-webgl" : "error-page-text"}
        style={{ maxWidth: "32rem", textAlign: "center", margin: 0 }}
      >
        {t(webGl ? "errorPage.webgl" : "errorPage.text")}
        {saved.status === "found" && ` ${t("errorPage.saved")}`}
      </p>
      <pre
        data-testid="error-page-details"
        style={{
          maxWidth: "min(40rem, 100%)",
          maxHeight: "30vh",
          overflow: "auto",
          margin: 0,
          padding: "0.5rem",
          background: "rgba(0, 0, 0, 0.25)",
          whiteSpace: "pre-wrap",
          fontSize: "0.75rem",
        }}
      >
        {details}
      </pre>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "0.5rem",
          justifyContent: "center",
        }}
      >
        <button
          type="button"
          style={buttonStyle}
          data-testid="error-page-copy"
          onClick={() => {
            void navigator.clipboard?.writeText(details);
          }}
        >
          {t("error.copy")}
        </button>
        {text !== undefined && (
          <button
            type="button"
            style={buttonStyle}
            data-testid="error-page-export"
            onClick={() => exportCity(text)}
          >
            {t("errorPage.export")}
          </button>
        )}
        <button
          type="button"
          style={buttonStyle}
          data-testid="error-page-reload"
          onClick={() => window.location.reload()}
        >
          {t("errorPage.reload")}
        </button>
        {!confirming ? (
          <button
            type="button"
            style={buttonStyle}
            data-testid="error-page-new"
            onClick={() => setConfirming(true)}
          >
            {t("save.newCity")}
          </button>
        ) : (
          <>
            <span data-testid="error-page-confirm-text">
              {t("errorPage.confirm")}
            </span>
            <button
              type="button"
              style={buttonStyle}
              data-testid="error-page-new-confirm"
              onClick={() => {
                removeSave();
                window.location.reload();
              }}
            >
              {t("save.newCity")}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="error-page-new-cancel"
              onClick={() => setConfirming(false)}
            >
              {t("save.cancel")}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

// shows the error page instead of the white page if a child throws
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error?: { value: unknown } }
> {
  state: { error?: { value: unknown } } = {};

  static getDerivedStateFromError(error: unknown) {
    return { error: { value: error } };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    return this.state.error ? (
      <ErrorPage error={this.state.error.value} />
    ) : (
      this.props.children
    );
  }
}
