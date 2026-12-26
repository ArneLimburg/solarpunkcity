import type { FC } from "react";

// Header shared by the build details and the building inspector: icon, name
// and close control in the first row, the ecology chip (next to the optional
// subtitle) in the second. Without `onClose` the close symbol is decorative
// (the whole build details card dismisses on click).
export const PanelHeader: FC<{
  icon: string;
  name: string;
  subtitle?: string;
  ecology: string;
  closeLabel?: string;
  onClose?: () => void;
}> = ({ icon, name, subtitle, ecology, closeLabel, onClose }) => (
  <div data-testid="panel-header">
    <div className="row no-wrap panel-header">
      <img className="small" src={icon} alt="" aria-hidden="true" />
      <div className="max">
        <h6 className="no-margin">{name}</h6>
      </div>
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
    <div className="panel-header-meta small-text">
      <span className="chip compact" data-testid="info-ecology">
        <i>eco</i>
        <span>{ecology}</span>
      </span>
      {subtitle !== undefined && (
        <span data-testid="info-center">{subtitle}</span>
      )}
    </div>
  </div>
);
