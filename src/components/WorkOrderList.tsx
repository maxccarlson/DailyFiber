import { getDaysOverdue, isPastDue } from '../domain/metrics';
import type {
  AuditEntry,
  Priority,
  RoleContext,
  WorkOrder,
  WorkOrderStatus,
} from '../domain/types';
import { getNextForwardStatus } from '../domain/workflow';

export interface WorkOrderListProps {
  orders: readonly WorkOrder[];
  totalScopedCount: number;
  auditByOrderId: Readonly<Record<string, readonly AuditEntry[]>>;
  roleContext: RoleContext;
  todayIso: string;
  hasActiveFilters: boolean;
  onAdvanceStatus: (order: WorkOrder, nextStatus: WorkOrderStatus) => void;
  onEditOrder: (order: WorkOrder) => void;
  onOpenAudit: (order: WorkOrder) => void;
  onClearFilters: () => void;
}

const STATUS_CLASS_SUFFIX: Record<WorkOrderStatus, string> = {
  New: 'new',
  Scheduled: 'scheduled',
  'In Progress': 'in-progress',
  Completed: 'completed',
  Cancelled: 'cancelled',
};

const PRIORITY_CLASS_SUFFIX: Record<Priority, string> = {
  Low: 'low',
  Medium: 'medium',
  High: 'high',
};

function renderStatusPill(status: WorkOrderStatus) {
  const suffix = STATUS_CLASS_SUFFIX[status];
  return (
    <span className={`status-pill status-pill--${suffix}`}>
      <span className={`status-orb status-orb--${suffix}`} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

function renderPriorityPill(priority: Priority) {
  const suffix = PRIORITY_CLASS_SUFFIX[priority];
  return (
    <span className={`priority-pill priority-pill--${suffix}`}>
      {priority}
    </span>
  );
}

export function WorkOrderList({
  orders,
  totalScopedCount,
  auditByOrderId,
  roleContext,
  todayIso,
  hasActiveFilters,
  onAdvanceStatus,
  onEditOrder,
  onOpenAudit,
  onClearFilters,
}: WorkOrderListProps) {
  if (orders.length === 0) {
    const isFilterEmpty = totalScopedCount > 0;
    const isTechEmpty =
      !isFilterEmpty && roleContext.role === 'technician';

    return (
      <div className="wo-empty-state" role="status" aria-live="polite">
        <div className="wo-empty-state__orb" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {isFilterEmpty ? (
              <>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </>
            ) : (
              <>
                <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                <rect x="9" y="3" width="6" height="4" rx="1" />
              </>
            )}
          </svg>
        </div>

        <h3 className="wo-empty-state__title">
          {isFilterEmpty
            ? 'No matching work orders'
            : isTechEmpty
              ? `No work orders assigned to ${roleContext.technicianName}`
              : 'No work orders in workspace'}
        </h3>

        <p className="wo-empty-state__desc">
          {isFilterEmpty
            ? `Your current search or filter criteria matched 0 of ${totalScopedCount} ${
                totalScopedCount === 1 ? 'order' : 'orders'
              } in this view.`
            : isTechEmpty
              ? 'Switch to another technician or Dispatcher view to inspect all field work orders.'
              : 'Create a new work order, import a CSV file, or reset to the sample dataset.'}
        </p>

        {isFilterEmpty && hasActiveFilters && (
          <button
            type="button"
            className="aero-btn aero-btn--glass"
            onClick={onClearFilters}
          >
            Clear All Filters
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="wo-explorer">
      {/* Desktop (>= 768px): Frosted Aero Glass Table */}
      <div className="wo-table-wrap">
        <table className="wo-table">
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th scope="col">Customer &amp; Town</th>
              <th scope="col">Issue</th>
              <th scope="col">Priority</th>
              <th scope="col">Status</th>
              <th scope="col">Assigned To</th>
              <th scope="col">Due Date</th>
              <th scope="col" className="wo-table__th-actions">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => {
              const pastDue = isPastDue(order, todayIso);
              const daysOverdue = pastDue ? getDaysOverdue(order, todayIso) : 0;
              const nextStatus = getNextForwardStatus(order.status);
              const missingAssigneeForComplete =
                nextStatus === 'Completed' && order.assignedTo.trim() === '';
              const auditCount = (auditByOrderId[order.id] ?? []).length;

              return (
                <tr
                  key={order.id}
                  className={`wo-row${pastDue ? ' wo-row--past-due' : ''}`}
                >
                  <td className="wo-cell-id">
                    <span className="wo-id-tag">{order.id}</span>
                  </td>

                  <td className="wo-cell-customer">
                    <div className="wo-customer-name">{order.customer}</div>
                    <div className="wo-town-name">{order.town}</div>
                  </td>

                  <td className="wo-cell-issue">
                    <span className="wo-issue-text">{order.issue}</span>
                  </td>

                  <td>{renderPriorityPill(order.priority)}</td>

                  <td>{renderStatusPill(order.status)}</td>

                  <td className="wo-cell-assignee">
                    {order.assignedTo.trim() !== '' ? (
                      <span className="wo-assignee-name">
                        {order.assignedTo}
                      </span>
                    ) : (
                      <span className="wo-unassigned">Unassigned</span>
                    )}
                  </td>

                  <td className="wo-cell-due">
                    <div className="wo-due-stack">
                      <span className="wo-due-date">{order.due}</span>
                      {pastDue && (
                        <span className="past-due-badge">
                          <span
                            className="status-orb status-orb--past-due"
                            aria-hidden="true"
                          />
                          <span>Past Due · {daysOverdue}d overdue</span>
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="wo-cell-actions">
                    <div className="wo-action-group">
                      {nextStatus !== null && (
                        <button
                          type="button"
                          className="aero-btn aero-btn--primary aero-btn--sm"
                          disabled={missingAssigneeForComplete}
                          title={
                            missingAssigneeForComplete
                              ? 'Assign a technician before marking Completed'
                              : `Advance ${order.id} to ${nextStatus}`
                          }
                          onClick={() => onAdvanceStatus(order, nextStatus)}
                        >
                          → {nextStatus}
                        </button>
                      )}

                      <button
                        type="button"
                        className="aero-btn aero-btn--glass aero-btn--sm"
                        onClick={() => onEditOrder(order)}
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        className="aero-btn aero-btn--subtle aero-btn--sm"
                        onClick={() => onOpenAudit(order)}
                      >
                        Audit Log ({auditCount})
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile (< 768px): Tactile Aero Glass Cards */}
      <div className="wo-cards" aria-label="Work orders card list">
        {orders.map((order) => {
          const pastDue = isPastDue(order, todayIso);
          const daysOverdue = pastDue ? getDaysOverdue(order, todayIso) : 0;
          const nextStatus = getNextForwardStatus(order.status);
          const missingAssigneeForComplete =
            nextStatus === 'Completed' && order.assignedTo.trim() === '';
          const auditCount = (auditByOrderId[order.id] ?? []).length;

          return (
            <article
              key={order.id}
              className={`wo-card${pastDue ? ' wo-card--past-due' : ''}`}
            >
              <header className="wo-card__header">
                <div className="wo-card__id-row">
                  <span className="wo-id-tag">{order.id}</span>
                  {renderPriorityPill(order.priority)}
                </div>
                {renderStatusPill(order.status)}
              </header>

              <div className="wo-card__body">
                <div className="wo-card__customer-row">
                  <h3 className="wo-card__customer">{order.customer}</h3>
                  <span className="wo-card__town">{order.town}</span>
                </div>

                <p className="wo-card__issue">{order.issue}</p>

                <dl className="wo-card__meta">
                  <div className="wo-card__meta-item">
                    <dt>Assigned</dt>
                    <dd>
                      {order.assignedTo.trim() !== '' ? (
                        order.assignedTo
                      ) : (
                        <span className="wo-unassigned">Unassigned</span>
                      )}
                    </dd>
                  </div>

                  <div className="wo-card__meta-item">
                    <dt>Due</dt>
                    <dd className="wo-card__due-val">
                      <span>{order.due}</span>
                      {pastDue && (
                        <span className="past-due-badge">
                          <span
                            className="status-orb status-orb--past-due"
                            aria-hidden="true"
                          />
                          <span>{daysOverdue}d overdue</span>
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>

              <footer className="wo-card__actions">
                {nextStatus !== null && (
                  <button
                    type="button"
                    className="aero-btn aero-btn--primary wo-card__advance-btn"
                    disabled={missingAssigneeForComplete}
                    title={
                      missingAssigneeForComplete
                        ? 'Assign a technician before marking Completed'
                        : `Advance ${order.id} to ${nextStatus}`
                    }
                    onClick={() => onAdvanceStatus(order, nextStatus)}
                  >
                    → {nextStatus}
                  </button>
                )}

                <div className="wo-card__secondary-actions">
                  <button
                    type="button"
                    className="aero-btn aero-btn--glass"
                    onClick={() => onEditOrder(order)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="aero-btn aero-btn--subtle"
                    onClick={() => onOpenAudit(order)}
                  >
                    Audit Log ({auditCount})
                  </button>
                </div>
              </footer>
            </article>
          );
        })}
      </div>
    </div>
  );
}
