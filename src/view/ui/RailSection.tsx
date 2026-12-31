import type { FC } from "react";
import { useTranslation } from "react-i18next";
import type { RailReport } from "../../engine/orders";
import type { NetworkSummary } from "../../engine/railNetwork";
import { getRailLines } from "./railFormat";

// the numbers of a rail network: of the next tile while building (`summary`
// only) or of a finished track with the trains of the last week (`report`)
export const RailSection: FC<{
  summary: NetworkSummary;
  report?: RailReport;
  testId: string;
  titleKey: string;
}> = ({ summary, report, testId, titleKey }) => {
  const { t } = useTranslation();
  return (
    <div data-testid={testId}>
      <h6 className="no-margin small">{t(titleKey)}</h6>
      <div style={{ display: "flex", flexWrap: "wrap", columnGap: "0.75rem" }}>
        {getRailLines(summary, report).map(({ id, key, params, error }) => (
          <span
            key={id}
            className={error ? "error-text" : undefined}
            data-testid={`${testId}-${id}`}
          >
            {t(key, params)}
          </span>
        ))}
      </div>
    </div>
  );
};
