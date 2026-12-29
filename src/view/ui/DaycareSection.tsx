import type { FC } from "react";
import { useTranslation } from "react-i18next";
import type { DaycareReport } from "../../population/populationTick";
import { getDaycareTexts } from "./daycareFormat";

// the children and workers of a daycare
export const DaycareSection: FC<{ report: DaycareReport }> = ({ report }) => {
  const { t } = useTranslation();
  const texts = getDaycareTexts(t, report);
  return (
    <div data-testid="info-daycare">
      <h6 className="no-margin small">{t("buildingInfo.daycare")}</h6>
      <div data-testid="info-daycare-children">{texts.children}</div>
      <div data-testid="info-daycare-workers">{texts.workers}</div>
      {texts.unserved && (
        <div className="error-text" data-testid="info-daycare-unserved">
          <i>warning</i> {texts.unserved}
        </div>
      )}
    </div>
  );
};
