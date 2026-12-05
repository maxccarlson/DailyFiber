import { useEffect, useId } from 'react';
import { getDaysOverdue, isPastDue } from '../domain/metrics';
import type {
  AuditEntry,
  AuditField,
  Priority,
  RoleContext,
  WorkOrder,
  WorkOrderStatus,
} from '../domain/types';
import { canEditWorkOrder } from '../domain/workflow';

export interface AuditDrawerProps {
  order: WorkOrder;
  entries: readonly AuditEntry[];
  roleContext: RoleContext;
  todayIso: string;
  onEditOrder: (order: WorkOrder) => void;
  onClose: () => void;
}

const FIELD_LABELS: Record<AuditField, string> = {
  import: 'CSV Import',
  status: 'Status',
  assignedTo: 'Assigned To',
  priority: 'Priority',
  due: 'Due Date',
  customer: 'Customer',
  town: 'Town',
  issue: 'Issue / Notes',
};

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

export function formatAuditTimestamp(iso: string): string {
  const trimmed = iso.trim();
  if (trimmed === '') {
    return 'Unknown time';
  }
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?/.exec(trimmed);
  if (match) {
    return `${match[1]} · ${match[2]}${match[3] ? `:${match[3]}` : ''}`;
  }
  return trimmed;
}

function formatFieldValue(field: AuditField, value: string): string {
  if (value.trim() === '') {
    return field === 'assignedTo' ? 'Unassigned' : '(empty)';
  }
  return value;
}

export function AuditDrawer({
  order,
  entries,
  roleContext,
  todayIso,
  onEditOrder,
  onClose,
}: AuditDrawerProps) {
  const titleId = useId();
  const pastDue = isPastDue(order, todayIso);
  const daysOverdue = pastDue ? getDaysOverdue(order, todayIso) : 0;
  const editable = canEditWorkOrder(order, roleContext);
  const statusSuffix = STATUS_CLASS_SUFFIX[order.status];
  const prioritySuffix = PRIORITY_CLASS_SUFFIX[order.priority];

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="aero-overlay aero-overlay--drawer"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <aside
        className="aero-drawer aero-glass-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="aero-sheet-handle" aria-hidden="true" />

        <header className="aero-drawer__header">
          <div className="aero-modal__title-block">
            <span className="aero-modal__eyebrow">Per-Order Audit Log</span>
            <h2 id={titleId} className="aero-modal__title">
              {order.id} · {order.customer}
            </h2>
          </div>
          <button
            type="button"
            className="aero-btn aero-btn--subtle aero-btn--sm aero-modal__close"
            onClick={onClose}
            aria-label="Close audit log"
          >
            ✕
          </button>
        </header>

        {/* Order Summary Header Card */}
        <section className="audit-summary" aria-label="Work order summary">
          <div className="audit-summary__pills">
            <span className="wo-id-tag">{order.id}</span>
            <span className={`status-pill status-pill--${statusSuffix}`}>
              <span
                className={`status-orb status-orb--${statusSuffix}`}
                aria-hidden="true"
              />
              <span>{order.status}</span>
            </span>
            <span className={`priority-pill priority-pill--${prioritySuffix}`}>
              {order.priority}
            </span>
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

          <p className="audit-summary__issue">{order.issue}</p>

          <dl className="audit-summary__meta">
            <div>
              <dt>Town</dt>
              <dd>{order.town}</dd>
            </div>
            <div>
              <dt>Assigned To</dt>
              <dd>
                {order.assignedTo.trim() !== '' ? (
                  order.assignedTo
                ) : (
                  <span className="wo-unassigned">Unassigned</span>
                )}
              </dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd className="audit-mono">{order.created}</dd>
            </div>
            <div>
              <dt>Due</dt>
              <dd className="audit-mono">{order.due}</dd>
            </div>
          </dl>
        </section>

        {/* Chronological Timeline */}
        <div className="aero-drawer__body">
          <div className="audit-timeline-head">
            <h3 className="audit-timeline-head__title">Activity Timeline</h3>
            <span className="summary-scope-pill">
              {entries.length} {entries.length === 1 ? 'event' : 'events'}
            </span>
          </div>

          {entries.length === 0 ? (
            <div className="audit-empty" role="status">
              No audit events recorded for {order.id} yet.
            </div>
          ) : (
            <ol className="audit-timeline" aria-label="Audit history">
              {entries.map((entry) => {
                const isImport = entry.field === 'import';
                const isCreation =
                  entry.field === 'status' && entry.oldValue === '';
                const isStatusChange =
                  entry.field === 'status' && entry.oldValue !== '';
                const dotVariant = isImport
                  ? 'import'
                  : isCreation
                    ? 'create'
                    : isStatusChange
                      ? 'status'
                      : 'edit';

                return (
                  <li key={entry.id} className="audit-event">
                    <span
                      className={`audit-event__dot audit-event__dot--${dotVariant}`}
                      aria-hidden="true"
                    />
                    <div className="audit-event__card">
                      <div className="audit-event__top">
                        <span className="audit-event__field">
                          {isCreation
                            ? 'Created'
                            : FIELD_LABELS[entry.field]}
                        </span>
                        <time
                          className="audit-event__time"
                          dateTime={entry.changedAt}
                        >
                          {formatAuditTimestamp(entry.changedAt)}
                        </time>
                      </div>

                      {isImport ? (
                        <div className="audit-event__diff">
                          <span className="audit-event__badge">
                            Initial status: {entry.newValue}
                          </span>
                        </div>
                      ) : isCreation ? (
                        <div className="audit-event__diff">
                          <span className="audit-event__badge">
                            Initial status: {entry.newValue}
                          </span>
                        </div>
                      ) : (
                        <div className="audit-event__diff">
                          <span className="audit-val audit-val--old">
                            {formatFieldValue(entry.field, entry.oldValue)}
                          </span>
                          <span className="audit-arrow" aria-hidden="true">
                            →
                          </span>
                          <span className="audit-val audit-val--new">
                            {formatFieldValue(entry.field, entry.newValue)}
                          </span>
                        </div>
                      )}

                      {entry.note && (
                        <p className="audit-event__note">{entry.note}</p>
                      )}

                      <div className="audit-event__actor">
                        Actor: <strong>{entry.actor}</strong>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <footer className="aero-drawer__footer">
          {editable && (
            <button
              type="button"
              className="aero-btn aero-btn--glass"
              onClick={() => onEditOrder(order)}
            >
              Edit Work Order
            </button>
          )}
          <button
            type="button"
            className="aero-btn aero-btn--primary"
            onClick={onClose}
          >
            Done
          </button>
        </footer>
      </aside>
    </div>
  );
}
