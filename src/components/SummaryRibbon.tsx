import {
  WORK_ORDER_STATUSES,
  type WorkOrderStatus,
  type WorkOrderSummary,
} from '../domain/types';

export interface SummaryRibbonProps {
  summary: WorkOrderSummary;
  activeStatus: WorkOrderStatus | 'All';
  pastDueOnly: boolean;
  scopeLabel: string;
  onSelectStatus: (status: WorkOrderStatus | 'All') => void;
  onTogglePastDue: () => void;
  onClearQuickFilter?: () => void;
}

const STATUS_CLASS_SUFFIX: Record<WorkOrderStatus, string> = {
  New: 'new',
  Scheduled: 'scheduled',
  'In Progress': 'in-progress',
  Completed: 'completed',
  Cancelled: 'cancelled',
};

const STATUS_SUBTEXT: Record<WorkOrderStatus, string> = {
  New: 'Awaiting dispatch',
  Scheduled: 'Queued for field',
  'In Progress': 'Active in field',
  Completed: 'Verified done',
  Cancelled: 'Closed out',
};

export function SummaryRibbon({
  summary,
  activeStatus,
  pastDueOnly,
  scopeLabel,
  onSelectStatus,
  onTogglePastDue,
  onClearQuickFilter,
}: SummaryRibbonProps) {
  const hasQuickFilter = activeStatus !== 'All' || pastDueOnly;
  const hasPastDue = summary.pastDueCount > 0;
  const formattedAvgDays =
    summary.avgDaysOpenCompleted !== null
      ? summary.avgDaysOpenCompleted.toFixed(1)
      : '—';

  return (
    <section
      className="summary-section"
      aria-label="Work order summary metrics"
    >
      <div className="summary-header">
        <div className="summary-header__title-group">
          <h2 className="summary-header__title">Operations Summary</h2>
          <span className="summary-scope-pill">
            {scopeLabel} · {summary.total} {summary.total === 1 ? 'order' : 'orders'}
          </span>
        </div>

        {hasQuickFilter && onClearQuickFilter ? (
          <button
            type="button"
            className="aero-btn aero-btn--subtle aero-btn--sm"
            onClick={onClearQuickFilter}
          >
            Clear Quick Filter
          </button>
        ) : (
          <p className="summary-header__hint">
            Select any status or Past Due tile to quick-filter
          </p>
        )}
      </div>

      <div className="summary-bento">
        {/* Five Status Count Tiles */}
        {WORK_ORDER_STATUSES.map((status) => {
          const suffix = STATUS_CLASS_SUFFIX[status];
          const count = summary.countsByStatus[status];
          const isActive = activeStatus === status && !pastDueOnly;

          return (
            <button
              key={status}
              type="button"
              className={`bento-tile bento-tile--interactive bento-tile--${suffix}${
                isActive ? ' bento-tile--active' : ''
              }`}
              aria-pressed={isActive}
              onClick={() => onSelectStatus(isActive ? 'All' : status)}
            >
              <div className="bento-tile__top">
                <span className="bento-tile__label-wrap">
                  <span
                    className={`status-orb status-orb--${suffix}`}
                    aria-hidden="true"
                  />
                  <span className="bento-tile__label">{status}</span>
                </span>
                {isActive && (
                  <span className="bento-tile__filter-tag">Filtered</span>
                )}
              </div>

              <div className="bento-tile__value">{count}</div>
              <div className="bento-tile__sub">{STATUS_SUBTEXT[status]}</div>
            </button>
          );
        })}

        {/* Past Due Beacon Tile */}
        <button
          type="button"
          className={`bento-tile bento-tile--interactive ${
            hasPastDue
              ? 'bento-tile--past-due-alert'
              : 'bento-tile--past-due-clear'
          }${pastDueOnly ? ' bento-tile--active' : ''}`}
          aria-pressed={pastDueOnly}
          onClick={onTogglePastDue}
        >
          <div className="bento-tile__top">
            <span className="bento-tile__label-wrap">
              {hasPastDue ? (
                <span className="bento-beacon-dot" aria-hidden="true" />
              ) : (
                <span
                  className="status-orb status-orb--completed"
                  aria-hidden="true"
                />
              )}
              <span className="bento-tile__label">Past Due</span>
            </span>
            {pastDueOnly && (
              <span className="bento-tile__filter-tag">Filtered</span>
            )}
          </div>

          <div className="bento-tile__value">{summary.pastDueCount}</div>
          <div className="bento-tile__sub">
            {hasPastDue ? 'Open & overdue' : 'All on schedule'}
          </div>
        </button>

        {/* Average Days Open (Completed) Metric Tile */}
        <div
          className="bento-tile bento-tile--metric"
          aria-label={`Average days open for completed orders: ${
            summary.avgDaysOpenCompleted !== null
              ? `${formattedAvgDays} days`
              : 'no completed orders'
          }`}
        >
          <div className="bento-tile__top">
            <span className="bento-tile__label-wrap">
              <span
                className="status-orb status-orb--new"
                aria-hidden="true"
              />
              <span className="bento-tile__label">Avg Days Open</span>
            </span>
          </div>

          <div className="bento-tile__value">
            {formattedAvgDays}
            {summary.avgDaysOpenCompleted !== null && (
              <span className="bento-tile__unit">days</span>
            )}
          </div>

          <div className="bento-tile__sub">
            {summary.countsByStatus.Completed > 0
              ? `Across ${summary.countsByStatus.Completed} completed`
              : 'No completed orders'}
          </div>
        </div>
      </div>
    </section>
  );
}
