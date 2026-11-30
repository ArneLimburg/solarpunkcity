import { useState, type CSSProperties, type FC } from "react";
import { useTranslation } from "react-i18next";
import type { GameState } from "./game";
import {
  formatChange,
  getFactorSections,
  getSatisfactionChange,
  getSatisfactionIcon,
  roundSatisfaction,
} from "./satisfactionFormat";
import { getStatistics } from "./statisticsStore";

// Badge in the upper-right corner with the city satisfaction; a click opens
// the panel that explains the factors. Both are HUD elements, so clicks on
// them stay out of the map.
export const SatisfactionBadge: FC<{ state: GameState }> = ({ state }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const percent = roundSatisfaction(state.satisfaction);
  const change = getSatisfactionChange(
    state.satisfaction,
    getStatistics().history,
  );
  const sections = getFactorSections(state.satisfactionFactors, t);
  return (
    <div className="satisfaction" data-hud data-testid="satisfaction">
      <button
        type="button"
        className="satisfaction-badge circle transparent"
        style={{ "--percent": percent } as CSSProperties}
        aria-expanded={open}
        aria-controls="satisfaction-panel"
        aria-label={t("satisfaction.open")}
        title={t("satisfaction.badge", { percent })}
        data-testid="satisfaction-badge"
        onClick={() => setOpen(!open)}
      >
        <span className="satisfaction-badge-inner hud-glass">
          <i aria-hidden="true" data-testid="satisfaction-icon">
            {getSatisfactionIcon(state.satisfaction)}
          </i>
          <span data-testid="satisfaction-percent">{percent}</span>
        </span>
      </button>
      <div
        className="satisfaction-change"
        title={t("satisfaction.change")}
        data-testid="satisfaction-change"
      >
        {change !== undefined && formatChange(change)}
      </div>
      {open && (
        <div
          id="satisfaction-panel"
          className="hud-glass hud-panel satisfaction-panel"
          data-testid="satisfaction-panel"
        >
          <div className="row no-wrap panel-header">
            <h6 className="max no-margin">{t("satisfaction.title")}</h6>
            <button
              type="button"
              className="transparent circle small"
              aria-label={t("satisfaction.close")}
              data-testid="satisfaction-close"
              onClick={() => setOpen(false)}
            >
              <i aria-hidden="true">close</i>
            </button>
          </div>
          <div className="row no-wrap">
            <span className="max small-text">{t("satisfaction.note")}</span>
            <b data-testid="satisfaction-total">{percent} %</b>
          </div>
          <ul className="satisfaction-factors">
            {sections.map((section, i) => (
              <li
                key={section.id}
                data-testid={`satisfaction-factor-${section.id}`}
                data-contribution={state.satisfactionFactors[i].contribution}
              >
                <div className="row no-wrap">
                  <i aria-hidden="true">{section.icon}</i>
                  <span className="max">{section.name}</span>
                  <span data-testid="satisfaction-score">{section.score}</span>
                  <b data-testid="satisfaction-contribution">
                    {section.contribution}
                  </b>
                </div>
                <div className="small-text">{section.detail}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
