import type { FC } from "react";
import { useTranslation } from "react-i18next";
import type { Resources } from "../../engine/resources";
import type { HighlightReason } from "../../stats/highlight";

// The chip below the HUD while buildings are marked on the map: position,
// arrows to the previous and next building, the reason and ✕. When the set
// becomes empty it shows "Done ✓" instead.
export const HighlightChip: FC<{
  reason: HighlightReason;
  resource?: keyof Resources;
  index: number;
  count: number;
  onStep: (step: 1 | -1) => void;
  onClose: () => void;
}> = ({ reason, resource, index, count, onStep, onClose }) => {
  const { t } = useTranslation();
  const done = count === 0;
  return (
    <div className="highlight-row">
      <div
        className="highlight-chip hud-glass"
        role="status"
        data-hud
        data-testid="highlight-chip"
        data-done={done}
      >
        {!done && count > 1 && (
          <button
            type="button"
            className="transparent circle small"
            aria-label={t("highlight.previous")}
            data-testid="highlight-previous"
            onClick={() => onStep(-1)}
          >
            <i aria-hidden="true">chevron_left</i>
          </button>
        )}
        {!done && (
          <span data-testid="highlight-counter">
            {t("highlight.position", { index: index + 1, count })}
          </span>
        )}
        {!done && count > 1 && (
          <button
            type="button"
            className="transparent circle small"
            aria-label={t("highlight.next")}
            data-testid="highlight-next"
            onClick={() => onStep(1)}
          >
            <i aria-hidden="true">chevron_right</i>
          </button>
        )}
        <span data-testid="highlight-reason">
          {done
            ? t("highlight.done")
            : resource
              ? t("highlight.reason.farmsWithout", {
                  resource: t(`demolish.resources.${resource}`),
                })
              : t(`highlight.reason.${reason}`)}
        </span>
        <button
          type="button"
          className="transparent circle small"
          aria-label={t("highlight.close")}
          data-testid="highlight-close"
          onClick={onClose}
        >
          <i aria-hidden="true">close</i>
        </button>
      </div>
    </div>
  );
};
