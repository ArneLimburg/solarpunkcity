import type { FC } from "react";
import { useTranslation } from "react-i18next";
import type { RailReport } from "../../engine/orders";
import type { NetworkSummary } from "../../engine/railNetwork";
import { getRailLines, type RailLine } from "./railFormat";

// the lines of a rail panel under a heading
export const RailLines: FC<{
  lines: RailLine[];
  testId: string;
  titleKey: string;
}> = ({ lines, testId, titleKey }) => {
  const { t } = useTranslation();
  return (
    <div data-testid={testId}>
      <h6 className="no-margin small">{t(titleKey)}</h6>
      <div style={{ display: "flex", flexWrap: "wrap", columnGap: "0.75rem" }}>
        {lines.map(({ id, key, params, className }) => (
          <span key={id} className={className} data-testid={`${testId}-${id}`}>
            {t(key, params)}
          </span>
        ))}
      </div>
    </div>
  );
};

// the numbers of a rail network: of the next tile while building (`summary`
// only) or of a finished track with the trains of the last week (`report`)
export const RailSection: FC<{
  summary: NetworkSummary;
  report?: RailReport;
  extraLines?: RailLine[]; // the passengers of the last week
  testId: string;
  titleKey: string;
}> = ({ summary, report, extraLines = [], testId, titleKey }) => (
  <RailLines
    lines={[...getRailLines(summary, report), ...extraLines]}
    testId={testId}
    titleKey={titleKey}
  />
);
