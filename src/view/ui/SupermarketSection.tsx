import type { FC } from "react";
import { useTranslation } from "react-i18next";
import type { SupermarketReport } from "../../population/populationTick";
import { getSupermarketTexts } from "./supermarketFormat";

// the customers and workers of a supermarket, also the one of a ground floor
export const SupermarketSection: FC<{ report: SupermarketReport }> = ({
  report,
}) => {
  const { t, i18n } = useTranslation();
  const texts = getSupermarketTexts(t, report, i18n.language);
  return (
    <div data-testid="info-supermarket">
      <h6 className="no-margin small">{t("buildingInfo.supermarket")}</h6>
      <div data-testid="info-supermarket-customers">{texts.customers}</div>
      <div data-testid="info-supermarket-workers">{texts.workers}</div>
      {texts.unserved && (
        <div className="error-text" data-testid="info-supermarket-unserved">
          <i>warning</i> {texts.unserved}
        </div>
      )}
    </div>
  );
};
