import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useDialogFocus } from './useDialogFocus';
import {
  PRIORITIES,
  WORK_ORDER_STATUSES,
  type Priority,
  type RoleContext,
  type WorkOrder,
  type WorkOrderStatus,
} from '../domain/types';
import {
  applyWorkOrderUpdate,
  canReassignWorkOrder,
  createWorkOrder,
  generateNextWorkOrderId,
  getNextForwardStatus,
  getSelectableStatusesForEdit,
  type WorkflowResult,
  type WorkflowValidationField,
} from '../domain/workflow';

export interface WorkOrderModalProps {
  mode: 'create' | 'edit';
  order?: WorkOrder;
  existingOrders: readonly WorkOrder[];
  roleContext: RoleContext;
  knownTowns: readonly string[];
  knownTechnicians: readonly string[];
  todayIso: string;
  onSubmitSuccess: (result: Extract<WorkflowResult, { ok: true }>) => void;
  onClose: () => void;
}

interface FormValues {
  id: string;
  customer: string;
  town: string;
  issue: string;
  priority: Priority;
  status: WorkOrderStatus;
  assignedTo: string;
  created: string;
  due: string;
}

function buildInitialValues(
  mode: 'create' | 'edit',
  order: WorkOrder | undefined,
  existingOrders: readonly WorkOrder[],
  todayIso: string,
): FormValues {
  if (mode === 'edit' && order) {
    return {
      id: order.id,
      customer: order.customer,
      town: order.town,
      issue: order.issue,
      priority: order.priority,
      status: order.status,
      assignedTo: order.assignedTo,
      created: order.created,
      due: order.due,
    };
  }

  return {
    id: generateNextWorkOrderId(existingOrders),
    customer: '',
    town: '',
    issue: '',
    priority: 'Medium',
    status: 'New',
    assignedTo: '',
    created: todayIso,
    due: todayIso,
  };
}

export function WorkOrderModal({
  mode,
  order,
  existingOrders,
  roleContext,
  knownTowns,
  knownTechnicians,
  todayIso,
  onSubmitSuccess,
  onClose,
}: WorkOrderModalProps) {
  const titleId = useId();
  const townsListId = useId();
  const techsListId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const [values, setValues] = useState<FormValues>(() =>
    buildInitialValues(mode, order, existingOrders, todayIso),
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<WorkflowValidationField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);

  const isEdit = mode === 'edit' && order !== undefined;
  const isTechnician = roleContext.role === 'technician';
  const reassignmentLocked = isEdit && !canReassignWorkOrder(roleContext);
  const hasAssignee = values.assignedTo.trim() !== '';

  // Trap focus, lock background scroll, close on Escape, and restore trigger focus
  useDialogFocus(dialogRef, onClose);

  // Compute status options for Create vs Edit
  const statusOptions = useMemo(() => {
    if (!isEdit || !order) {
      return WORK_ORDER_STATUSES.map((status) => ({
        value: status,
        disabled: status === 'Completed' && !hasAssignee,
        label:
          status === 'Completed' && !hasAssignee
            ? `${status} (assign technician first)`
            : status,
      }));
    }

    const baseSelectable = getSelectableStatusesForEdit(order.status, true);
    return baseSelectable.map((status) => {
      const blockedCompletion = status === 'Completed' && !hasAssignee;
      let suffix = '';
      if (status === order.status) {
        suffix = ' (current)';
      } else if (blockedCompletion) {
        suffix = ' (assign technician first)';
      } else if (status === 'Cancelled') {
        suffix = ' (terminal)';
      }
      return {
        value: status,
        disabled: blockedCompletion,
        label: `${status}${suffix}`,
      };
    });
  }, [isEdit, order, hasAssignee]);

  // Show inline helper when Completed is a reachable step (or selected) without an assignee
  const showCompletionAssigneeHelper = useMemo(() => {
    if (hasAssignee) {
      return false;
    }
    if (!isEdit || !order) {
      return true;
    }
    return (
      order.status === 'In Progress' ||
      order.status === 'Completed' ||
      values.status === 'Completed'
    );
  }, [hasAssignee, isEdit, order, values.status]);

  const isTerminalCancelled = isEdit && order?.status === 'Cancelled';
  const nextForward = isEdit && order ? getNextForwardStatus(order.status) : null;

  const updateField = <K extends keyof FormValues>(
    field: K,
    nextValue: FormValues[K],
  ) => {
    setValues((prev) => {
      const updated = { ...prev, [field]: nextValue };
      // If assignee is cleared while 'Completed' was staged in create/edit, revert to safe status
      if (
        field === 'assignedTo' &&
        String(nextValue).trim() === '' &&
        prev.status === 'Completed' &&
        (!isEdit || order?.status !== 'Completed')
      ) {
        updated.status = isEdit && order ? order.status : 'New';
      }
      return updated;
    });

    setFieldErrors((prev) => {
      if (!prev[field as WorkflowValidationField]) {
        return prev;
      }
      const next = { ...prev };
      delete next[field as WorkflowValidationField];
      return next;
    });
    setFormError(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const result: WorkflowResult = isEdit && order
      ? applyWorkOrderUpdate(
          order,
          {
            customer: values.customer,
            town: values.town,
            issue: values.issue,
            priority: values.priority,
            status: values.status,
            assignedTo: reassignmentLocked ? order.assignedTo : values.assignedTo,
            due: values.due,
          },
          roleContext,
        )
      : createWorkOrder(
          {
            id: values.id,
            customer: values.customer,
            town: values.town,
            issue: values.issue,
            priority: values.priority,
            status: values.status,
            assignedTo: values.assignedTo,
            created: values.created,
            due: values.due,
          },
          existingOrders,
          roleContext,
        );

    if (!result.ok) {
      setFieldErrors(result.fieldErrors);
      setFormError(result.error);
      return;
    }

    onSubmitSuccess(result);
  };

  return (
    <div
      className="aero-overlay"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="aero-modal aero-glass-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="aero-sheet-handle" aria-hidden="true" />

        <header className="aero-modal__header">
          <div className="aero-modal__title-block">
            <span className="aero-modal__eyebrow">
              {isEdit ? `Editing ${order.id}` : 'Dispatcher Dispatch Form'}
            </span>
            <h2 id={titleId} className="aero-modal__title">
              {isEdit ? `Edit Work Order · ${order.id}` : 'New Work Order'}
            </h2>
          </div>
          <button
            type="button"
            className="aero-btn aero-btn--subtle aero-btn--sm aero-modal__close"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </header>

        <form className="aero-modal__form" onSubmit={handleSubmit} noValidate>
          <div className="aero-modal__body">
            {formError && (
              <div className="aero-form-alert" role="alert">
                <span className="status-orb status-orb--past-due" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            {isTechnician && isEdit && (
              <div className="aero-form-note" role="note">
                <strong>Technician View ({roleContext.technicianName}):</strong>{' '}
                You can update status and field details on your assigned order.
                Technician reassignment is locked to Dispatchers.
              </div>
            )}

            <div className="aero-form-grid">
              {/* Work Order ID */}
              <div className="aero-field">
                <label htmlFor="wo-field-id" className="aero-field__label">
                  Work Order ID <span className="aero-field__req">*</span>
                </label>
                <input
                  id="wo-field-id"
                  type="text"
                  className={`aero-input aero-field__control${
                    fieldErrors.id ? ' aero-field__control--error' : ''
                  }`}
                  value={values.id}
                  onChange={(e) => updateField('id', e.target.value)}
                  disabled={isEdit}
                  required
                  placeholder="WO-1011"
                  aria-invalid={Boolean(fieldErrors.id)}
                />
                {fieldErrors.id ? (
                  <p className="aero-field__error" role="alert">
                    {fieldErrors.id}
                  </p>
                ) : isEdit ? (
                  <p className="aero-field__hint">
                    Work order ID is immutable after creation.
                  </p>
                ) : (
                  <p className="aero-field__hint">
                    Auto-suggested next sequential ID (must be unique).
                  </p>
                )}
              </div>

              {/* Priority */}
              <div className="aero-field">
                <label htmlFor="wo-field-priority" className="aero-field__label">
                  Priority <span className="aero-field__req">*</span>
                </label>
                <select
                  id="wo-field-priority"
                  className={`aero-select aero-field__control${
                    fieldErrors.priority ? ' aero-field__control--error' : ''
                  }`}
                  value={values.priority}
                  onChange={(e) =>
                    updateField('priority', e.target.value as Priority)
                  }
                  aria-invalid={Boolean(fieldErrors.priority)}
                >
                  {PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>
                      {priority}
                    </option>
                  ))}
                </select>
                {fieldErrors.priority && (
                  <p className="aero-field__error" role="alert">
                    {fieldErrors.priority}
                  </p>
                )}
              </div>

              {/* Customer */}
              <div className="aero-field">
                <label htmlFor="wo-field-customer" className="aero-field__label">
                  Customer <span className="aero-field__req">*</span>
                </label>
                <input
                  id="wo-field-customer"
                  type="text"
                  className={`aero-input aero-field__control${
                    fieldErrors.customer ? ' aero-field__control--error' : ''
                  }`}
                  value={values.customer}
                  onChange={(e) => updateField('customer', e.target.value)}
                  required
                  placeholder="e.g. R. Morales"
                  aria-invalid={Boolean(fieldErrors.customer)}
                  data-autofocus={!isEdit ? 'true' : undefined}
                />
                {fieldErrors.customer && (
                  <p className="aero-field__error" role="alert">
                    {fieldErrors.customer}
                  </p>
                )}
              </div>

              {/* Town */}
              <div className="aero-field">
                <label htmlFor="wo-field-town" className="aero-field__label">
                  Town <span className="aero-field__req">*</span>
                </label>
                <input
                  id="wo-field-town"
                  type="text"
                  list={townsListId}
                  className={`aero-input aero-field__control${
                    fieldErrors.town ? ' aero-field__control--error' : ''
                  }`}
                  value={values.town}
                  onChange={(e) => updateField('town', e.target.value)}
                  required
                  placeholder="e.g. Buhler"
                  aria-invalid={Boolean(fieldErrors.town)}
                />
                <datalist id={townsListId}>
                  {knownTowns.map((town) => (
                    <option key={town} value={town} />
                  ))}
                </datalist>
                {fieldErrors.town && (
                  <p className="aero-field__error" role="alert">
                    {fieldErrors.town}
                  </p>
                )}
              </div>

              {/* Issue */}
              <div className="aero-field aero-field--full">
                <label htmlFor="wo-field-issue" className="aero-field__label">
                  Issue / Field Notes <span className="aero-field__req">*</span>
                </label>
                <textarea
                  id="wo-field-issue"
                  rows={3}
                  className={`aero-textarea aero-field__control aero-field__textarea${
                    fieldErrors.issue ? ' aero-field__control--error' : ''
                  }`}
                  value={values.issue}
                  onChange={(e) => updateField('issue', e.target.value)}
                  required
                  placeholder="Describe the fiber outage, drop install, or ONT diagnostic notes…"
                  aria-invalid={Boolean(fieldErrors.issue)}
                />
                {fieldErrors.issue && (
                  <p className="aero-field__error" role="alert">
                    {fieldErrors.issue}
                  </p>
                )}
              </div>

              {/* Status */}
              <div className="aero-field">
                <label htmlFor="wo-field-status" className="aero-field__label">
                  Status <span className="aero-field__req">*</span>
                </label>
                <select
                  id="wo-field-status"
                  className={`aero-select aero-field__control${
                    fieldErrors.status ? ' aero-field__control--error' : ''
                  }`}
                  value={values.status}
                  onChange={(e) =>
                    updateField('status', e.target.value as WorkOrderStatus)
                  }
                  disabled={isTerminalCancelled}
                  aria-invalid={Boolean(fieldErrors.status)}
                  data-autofocus={isEdit && !isTerminalCancelled ? 'true' : undefined}
                >
                  {statusOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      disabled={opt.disabled}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
                {fieldErrors.status ? (
                  <p className="aero-field__error" role="alert">
                    {fieldErrors.status}
                  </p>
                ) : isTerminalCancelled ? (
                  <p className="aero-field__hint">
                    Cancelled is terminal and cannot transition further.
                  </p>
                ) : showCompletionAssigneeHelper ? (
                  <p className="aero-field__hint aero-field__hint--warn">
                    Assign a technician before marking Completed.
                  </p>
                ) : isEdit && order ? (
                  <p className="aero-field__hint">
                    {nextForward
                      ? `Allowed: keep ${order.status}, advance to ${nextForward}, or Cancel.`
                      : `Allowed: keep ${order.status} or transition to Cancelled.`}
                  </p>
                ) : null}
              </div>

              {/* Assigned Technician */}
              <div className="aero-field">
                <label htmlFor="wo-field-assigned" className="aero-field__label">
                  Assigned Technician
                  {reassignmentLocked && (
                    <span className="aero-field__lock-tag">Locked</span>
                  )}
                </label>
                <input
                  id="wo-field-assigned"
                  type="text"
                  list={techsListId}
                  className={`aero-input aero-field__control${
                    fieldErrors.assignedTo ? ' aero-field__control--error' : ''
                  }`}
                  value={values.assignedTo}
                  onChange={(e) => updateField('assignedTo', e.target.value)}
                  disabled={reassignmentLocked}
                  placeholder="Unassigned (optional until Completed)"
                  aria-invalid={Boolean(fieldErrors.assignedTo)}
                />
                <datalist id={techsListId}>
                  {knownTechnicians.map((tech) => (
                    <option key={tech} value={tech} />
                  ))}
                </datalist>
                {fieldErrors.assignedTo ? (
                  <p className="aero-field__error" role="alert">
                    {fieldErrors.assignedTo}
                  </p>
                ) : reassignmentLocked ? (
                  <p className="aero-field__hint">
                    Only Dispatchers can reassign technicians.
                  </p>
                ) : (
                  <p className="aero-field__hint">
                    Pick a known technician or enter a new name.
                  </p>
                )}
              </div>

              {/* Created Date */}
              <div className="aero-field">
                <label htmlFor="wo-field-created" className="aero-field__label">
                  Created Date <span className="aero-field__req">*</span>
                </label>
                <input
                  id="wo-field-created"
                  type="date"
                  className={`aero-input aero-field__control${
                    fieldErrors.created ? ' aero-field__control--error' : ''
                  }`}
                  value={values.created}
                  onChange={(e) => updateField('created', e.target.value)}
                  disabled={isEdit}
                  required
                  aria-invalid={Boolean(fieldErrors.created)}
                />
                {fieldErrors.created ? (
                  <p className="aero-field__error" role="alert">
                    {fieldErrors.created}
                  </p>
                ) : isEdit ? (
                  <p className="aero-field__hint">
                    Created date is fixed on existing orders.
                  </p>
                ) : null}
              </div>

              {/* Due Date */}
              <div className="aero-field">
                <label htmlFor="wo-field-due" className="aero-field__label">
                  Due Date <span className="aero-field__req">*</span>
                </label>
                <input
                  id="wo-field-due"
                  type="date"
                  min={values.created || undefined}
                  className={`aero-input aero-field__control${
                    fieldErrors.due ? ' aero-field__control--error' : ''
                  }`}
                  value={values.due}
                  onChange={(e) => updateField('due', e.target.value)}
                  required
                  aria-invalid={Boolean(fieldErrors.due)}
                />
                {fieldErrors.due ? (
                  <p className="aero-field__error" role="alert">
                    {fieldErrors.due}
                  </p>
                ) : (
                  <p className="aero-field__hint">
                    Must be on or after created date ({values.created || 'YYYY-MM-DD'}).
                  </p>
                )}
              </div>
            </div>
          </div>

          <footer className="aero-modal__footer">
            <button
              type="button"
              className="aero-btn aero-btn--glass"
              onClick={onClose}
            >
              Cancel
            </button>
            <button type="submit" className="aero-btn aero-btn--primary">
              {isEdit ? 'Save Changes' : 'Create Work Order'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
