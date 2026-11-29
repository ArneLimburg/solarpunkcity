import type { FC } from "react";

// Header shared by the build details and the building inspector: icon, name,
// ecology chip and close control in one row. Without `onClose` the close
// symbol is decorative (the whole build details card dismisses on click).
export const PanelHeader: FC<{
  icon: string;
  name: string;
  subtitle?: string;
  ecology: string;
  closeLabel?: string;
  onClose?: () => void;
}> = ({ icon, name, subtitle, ecology, closeLabel, onClose }) => (
  <div className="row no-wrap panel-header" data-testid="panel-header">
    <img className="small" src={icon} alt="" aria-hidden="true" />
    <div className="max">
      <h6 className="no-margin">{name}</h6>
      {subtitle !== undefined && (
        <div className="small-text" data-testid="info-center">
          {subtitle}
        </div>
      )}
    </div>
    <span className="chip no-margin" data-testid="info-ecology">
      <i>eco</i>
      <span>{ecology}</span>
    </span>
    {onClose ? (
      <button
        className="circle transparent small"
        aria-label={closeLabel}
        onClick={onClose}
      >
        <i aria-hidden="true">close</i>
      </button>
    ) : (
      <i aria-hidden="true">close</i>
    )}
  </div>
);
