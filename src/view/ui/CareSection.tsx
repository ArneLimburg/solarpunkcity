import type { FC } from "react";
import { useTranslation } from "react-i18next";
import type { CareReport } from "../../population/populationTick";
import { getCareTexts } from "./careFormat";

// the residents and workers of a care center
export const CareSection: FC<{ report: CareReport }> = ({ report }) => {
  const { t } = useTranslation();
  const texts = getCareTexts(t, report);
  return (
    <div data-testid="info-care">
      <h6 className="no-margin small">{t("buildingInfo.careCenter")}</h6>
      <div data-testid="info-care-residents">{texts.residents}</div>
      <div data-testid="info-care-workers">{texts.workers}</div>
      {texts.unserved && (
        <div className="error-text" data-testid="info-care-unserved">
          <i>warning</i> {texts.unserved}
        </div>
      )}
    </div>
  );
};
