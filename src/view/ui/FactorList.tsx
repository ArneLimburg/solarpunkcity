import type { FC } from "react";
import { useTranslation } from "react-i18next";
import type { FactorReport } from "../../population/satisfaction";
import { getFactorSections } from "./satisfactionFormat";

// The sections of the satisfaction factors (icon, name, score, contribution and
// whom it applies to), shared by the satisfaction panel (live values) and the
// statistics view (recorded values of a week).
export const FactorList: FC<{ factors: FactorReport[] }> = ({ factors }) => {
  const { t } = useTranslation();
  const sections = getFactorSections(factors, t);
  return (
    <ul className="satisfaction-factors">
      {sections.map((section, i) => (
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
        </li>
      ))}
    </ul>
  );
};
