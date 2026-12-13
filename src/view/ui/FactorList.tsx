import type { FC } from "react";
import { useTranslation } from "react-i18next";
import type { FactorReport } from "../../population/satisfaction";
import type { HintAction, OverviewHint } from "../../stats/overview";
import { getHintTexts } from "./overviewFormat";
import { getFactorSections } from "./satisfactionFormat";

// The sections of the satisfaction factors (icon, name, score, contribution and
// whom it applies to), shared by the satisfaction panel (live values) and the
// statistics view (recorded values of a week). A factor with a hint (score
// below 50) shows the hint and its action button.
export const FactorList: FC<{
  factors: FactorReport[];
  hints?: Partial<Record<FactorReport["id"], OverviewHint>>;
  onAction?: (action: HintAction) => void;
}> = ({ factors, hints = {}, onAction }) => {
  const { t } = useTranslation();
  const sections = getFactorSections(factors, t);
  return (
    <ul className="satisfaction-factors">
      {sections.map((section, i) => {
        const hint = hints[section.id];
        const texts = hint && getHintTexts(t, hint);
        return (
          <li
            key={section.id}
            data-testid={`satisfaction-factor-${section.id}`}
            data-contribution={factors[i].contribution}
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
            {hint && texts && (
              <div
                className="overview-hint"
                data-testid={`factor-hint-${section.id}`}
              >
                {hint.cause.kind === "dailyLife" && (
                  <span
                    className="small-text"
                    data-testid={`factor-cause-${section.id}`}
                  >
                    {texts.cause}
                  </span>
                )}
                <span
                  className="small-text"
                  data-testid={`factor-hint-text-${section.id}`}
                >
                  {texts.hint}
                </span>
                <button
                  type="button"
                  className="small border"
                  data-testid={`factor-hint-action-${section.id}`}
                  data-action={hint.action.kind}
                  onClick={() => onAction?.(hint.action)}
                >
                  {texts.action}
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
