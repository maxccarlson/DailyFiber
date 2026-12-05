import type { RoleContext, ViewRole } from '../domain/types';
import { DailyFiberMark } from './AeroBackdrop';

export interface TopBarProps {
  roleContext: RoleContext;
  knownTechnicians: readonly string[];
  onRoleChange: (role: ViewRole) => void;
  onTechnicianChange: (technicianName: string) => void;
  onNewWorkOrder: () => void;
  onImportCsv: () => void;
  onExportCsv: () => void;
  onResetSample: () => void;
}

export function TopBar({
  roleContext,
  knownTechnicians,
  onRoleChange,
  onTechnicianChange,
  onNewWorkOrder,
  onImportCsv,
  onExportCsv,
  onResetSample,
}: TopBarProps) {
  const isDispatcher = roleContext.role === 'dispatcher';
  const activeTechnician =
    roleContext.technicianName || knownTechnicians[0] || 'T. Nguyen';

  return (
    <header className="aero-glass-panel topbar" aria-label="DailyFiber header">
      <div className="topbar__row">
        {/* Glossy Brand Emblem + Subtitle */}
        <div className="topbar__brand">
          <div className="brand-emblem">
            <DailyFiberMark className="brand-emblem__svg" />
          </div>
          <div className="brand-text">
            <h1 className="brand-title">
              <span>
                Daily<span className="brand-title__accent">Fiber</span>
              </span>
            </h1>
            <p className="brand-subtitle">
              {isDispatcher
                ? 'Field Operations · Dispatch Console'
                : `Field Operations · Technician View (${activeTechnician})`}
            </p>
          </div>
        </div>

        {/* Role View Switcher + Technician Picker */}
        <div className="topbar__role-group">
          <div
            className="role-switcher"
            role="group"
            aria-label="Operational role view"
          >
            <button
              type="button"
              className={`role-switcher__btn${isDispatcher ? ' role-switcher__btn--active' : ''}`}
              aria-pressed={isDispatcher}
              onClick={() => onRoleChange('dispatcher')}
            >
              <svg
                className="aero-btn__icon"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="2.5" y="3.5" width="15" height="10" rx="2" />
                <path d="M6.5 16.5h7" />
                <path d="M10 13.5v3" />
              </svg>
              <span>Dispatcher</span>
            </button>

            <button
              type="button"
              className={`role-switcher__btn${!isDispatcher ? ' role-switcher__btn--active' : ''}`}
              aria-pressed={!isDispatcher}
              onClick={() => onRoleChange('technician')}
            >
              <svg
                className="aero-btn__icon"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="10" cy="6.5" r="3" />
                <path d="M4.5 16.5c.8-3 2.9-4.5 5.5-4.5s4.7 1.5 5.5 4.5" />
              </svg>
              <span>Technician</span>
            </button>
          </div>

          {!isDispatcher && (
            <div className="tech-picker">
              <label className="tech-picker__label" htmlFor="technician-select">
                Assigned Tech
              </label>
              <select
                id="technician-select"
                className="aero-select tech-picker__select"
                value={activeTechnician}
                onChange={(event) => onTechnicianChange(event.target.value)}
                aria-label="Select technician"
              >
                {knownTechnicians.map((tech) => (
                  <option key={tech} value={tech}>
                    {tech}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Primary Action Triggers */}
        <div className="topbar__actions" role="toolbar" aria-label="Workspace actions">
          {isDispatcher && (
            <>
              <button
                type="button"
                className="aero-btn aero-btn--primary"
                onClick={onNewWorkOrder}
              >
                <svg
                  className="aero-btn__icon"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M10 4.5v11M4.5 10h11" />
                </svg>
                <span>New Work Order</span>
              </button>

              <button
                type="button"
                className="aero-btn aero-btn--glass"
                onClick={onImportCsv}
              >
                <svg
                  className="aero-btn__icon"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10 12.5V4.5" />
                  <path d="M6.75 7.75 10 4.5l3.25 3.25" />
                  <path d="M3.5 13.5v1.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-1.5" />
                </svg>
                <span>Import CSV</span>
              </button>
            </>
          )}

          <button
            type="button"
            className="aero-btn aero-btn--glass"
            onClick={onExportCsv}
          >
            <svg
              className="aero-btn__icon"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10 4.5v8" />
              <path d="M6.75 9.25 10 12.5l3.25-3.25" />
              <path d="M3.5 13.5v1.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-1.5" />
            </svg>
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            className="aero-btn aero-btn--subtle"
            onClick={onResetSample}
          >
            <svg
              className="aero-btn__icon"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4.2 10a5.8 5.8 0 1 1 1.6 4" />
              <path d="M4.2 6.2V10H8" />
            </svg>
            <span>Reset Sample</span>
          </button>
        </div>
      </div>

      {!isDispatcher && (
        <div className="topbar__role-notice" role="status">
          <span>
            <strong>Technician Scope:</strong> Viewing work orders assigned to{' '}
            <strong>{activeTechnician}</strong>. Creating new orders and CSV
            imports are available in Dispatcher view.
          </span>
        </div>
      )}
    </header>
  );
}
