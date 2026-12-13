import type { CSSProperties, FC } from "react";
import { useTranslation } from "react-i18next";
import type { GameState } from "../../game/game";
import {
  formatChange,
  getSatisfactionChange,
  getSatisfactionIcon,
  roundSatisfaction,
} from "./satisfactionFormat";
import { getStatistics } from "../../stats/statisticsStore";

// Badge in the upper-right corner with the city satisfaction; a click opens
// or closes the statistics. It is a HUD element, so clicks on it stay out of
// the map.
export const SatisfactionBadge: FC<{
  state: GameState;
  open: boolean;
  onToggle: () => void;
}> = ({ state, open, onToggle }) => {
  const { t } = useTranslation();
  const percent = roundSatisfaction(state.satisfaction);
  const change = getSatisfactionChange(
    state.satisfaction,
    getStatistics().history,
  );
  const label = t("satisfaction.open", { percent });
  return (
    <div className="satisfaction" data-hud data-testid="satisfaction">
      <button
        type="button"
        className="satisfaction-badge circle transparent"
        style={{ "--percent": percent } as CSSProperties}
        aria-expanded={open}
        aria-controls="statistics-view"
        aria-label={label}
        title={label}
        data-testid="satisfaction-badge"
        onClick={onToggle}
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
    </div>
  );
};
