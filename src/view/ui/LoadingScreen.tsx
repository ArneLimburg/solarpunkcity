import type { FC } from "react";
import { useTranslation } from "react-i18next";

// covers the whole window until the first picture of the city is drawn; it
// looks like the static markup in `index.html` (keep both in step), which
// shows the name and the empty bar before any JavaScript has run
export const LoadingScreen: FC<{
  // 0 to 100
  percent: number;
  // a saved city is loaded (otherwise the map of a new city is prepared)
  saved: boolean;
}> = ({ percent, saved }) => {
  const { t } = useTranslation();
  const text = t(saved ? "loading.saved" : "loading.fresh");
  return (
    <div
      className="loading-screen"
      data-testid="loading-screen"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "1.25rem",
        padding: "1rem",
        boxSizing: "border-box",
        background: "#336b2e",
        color: "#fff",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          margin: 0,
          fontSize: "2rem",
          fontWeight: 600,
          textAlign: "center",
        }}
      >
        Solar Punk City
      </div>
      <div
        role="progressbar"
        aria-label={text}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        data-testid="loading-bar"
        style={{
          width: "min(20rem, 80vw)",
          height: "0.5rem",
          borderRadius: "0.25rem",
          background: "rgba(255, 255, 255, 0.3)",
          overflow: "hidden",
        }}
      >
        <div
          className="loading-fill"
          style={{
            height: "100%",
            width: `${percent}%`,
            background: "#fff",
          }}
        />
      </div>
      <div
        data-testid="loading-text"
        style={{ minHeight: "1.5rem", textAlign: "center" }}
      >
        {text}
      </div>
    </div>
  );
};
