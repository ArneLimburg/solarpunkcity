import type { FC } from "react";
import { useTranslation } from "react-i18next";
import type { FactorReport } from "../../population/satisfaction";
import type { FactorHint, HintAction } from "../../stats/overview";
import { getHintTexts } from "./overviewFormat";
import { getFactorSections } from "./satisfactionFormat";

const isAction = (action: HintAction | undefined): action is HintAction =>
  action !== undefined;

// The sections of the satisfaction factors (icon, name, score, contribution and
// whom it applies to), shared by the satisfaction panel (live values) and the
// statistics view (recorded values of a week). A factor with a hint (score
// below 50) shows the hint and its action button.
export const FactorList: FC<{
  factors: FactorReport[];
  hints: Partial<Record<FactorReport["id"], FactorHint>>;
  onAction: (action: HintAction) => void;
}> = ({ factors, hints, onAction }) => {
  const { t } = useTranslation();
  const sections = getFactorSections(factors, t);
  const renderHint = (id: FactorReport["id"], hint: FactorHint) => {
    const texts = getHintTexts(t, hint);
    return (
      <div className="overview-hint" data-testid={`factor-hint-${id}`}>
        <span className="small-text" data-testid={`factor-cause-${id}`}>
          {texts.cause}
        </span>
        <span className="small-text" data-testid={`factor-hint-text-${id}`}>
          {texts.hint}
        </span>
        {/* a hint without an action has no button (filter instead of a branch) */}
        {[hint.action].filter(isAction).map((action) => (
          <button
            key={action.kind}
            type="button"
            className="small border"
            data-testid={`factor-hint-action-${id}`}
            data-action={action.kind}
            onClick={() => onAction(action)}
          >
            {texts.action}
          </button>
        ))}
      </div>
    );
  };
  return (
    <ul className="satisfaction-factors">
      {sections.map((section, i) => {
        const hint = hints[section.id];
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
            {hint && renderHint(section.id, hint)}
          </li>
        );
      })}
    </ul>
  );
};
