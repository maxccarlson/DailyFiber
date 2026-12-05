import { formatLocalIsoTimestamp, parseAndNormalizeDate } from './importer';
import {
  PRIORITIES,
  WORK_ORDER_STATUSES,
  type AuditEntry,
  type Priority,
  type RoleContext,
  type WorkOrder,
  type WorkOrderEditableField,
  type WorkOrderStatus,
} from './types';

export const EDITABLE_WORK_ORDER_FIELDS: readonly WorkOrderEditableField[] = [
  'status',
  'assignedTo',
  'priority',
  'due',
  'customer',
  'town',
  'issue',
] as const;

const NEXT_FORWARD_STATUS: Readonly<
  Record<WorkOrderStatus, WorkOrderStatus | null>
> = {
  New: 'Scheduled',
  Scheduled: 'In Progress',
  'In Progress': 'Completed',
  Completed: null,
  Cancelled: null,
};

let auditSequence = 0;

function nextAuditId(workOrderId: string, field: string): string {
  auditSequence += 1;
  return `${workOrderId}-audit-${field}-${auditSequence}`;
}

/**
 * Returns the single forward progression step from `currentStatus`, or `null` if none exists.
 */
export function getNextForwardStatus(
  currentStatus: WorkOrderStatus,
): WorkOrderStatus | null {
  return NEXT_FORWARD_STATUS[currentStatus];
}

/**
 * Returns all legal outgoing status transitions from `currentStatus`:
 * - Strict one-step forward progression (`New -> Scheduled -> In Progress -> Completed`),
 *   gating `Completed` on `hasAssignee === true`.
 * - `Cancelled` from any non-`Cancelled` status (including `Completed -> Cancelled`).
 * - `Cancelled` is terminal (`[]`).
 */
export function getAllowedNextStatuses(
  currentStatus: WorkOrderStatus,
  hasAssignee: boolean,
): WorkOrderStatus[] {
  if (currentStatus === 'Cancelled') {
    return [];
  }

  const allowed: WorkOrderStatus[] = [];
  const forward = NEXT_FORWARD_STATUS[currentStatus];

  if (forward !== null) {
    if (forward !== 'Completed' || hasAssignee) {
      allowed.push(forward);
    }
  }

  allowed.push('Cancelled');
  return allowed;
}

/**
 * Returns valid status dropdown options when editing an existing work order
 * (`currentStatus` plus any legal transitions).
 */
export function getSelectableStatusesForEdit(
  currentStatus: WorkOrderStatus,
  hasAssignee: boolean,
): WorkOrderStatus[] {
  return [currentStatus, ...getAllowedNextStatuses(currentStatus, hasAssignee)];
}

export function formatActor(actor: string | RoleContext): string {
  if (typeof actor === 'string') {
    const trimmed = actor.trim();
    return trimmed === '' ? 'Unknown' : trimmed;
  }

  if (actor.role === 'technician') {
    const tech = actor.technicianName.trim();
    return tech === '' ? 'Technician' : `Technician (${tech})`;
  }

  return 'Dispatcher';
}

export function canCreateWorkOrder(roleContext: RoleContext): boolean {
  return roleContext.role === 'dispatcher';
}

export function canImportCsv(roleContext: RoleContext): boolean {
  return roleContext.role === 'dispatcher';
}

export function canReassignWorkOrder(roleContext: RoleContext): boolean {
  return roleContext.role === 'dispatcher';
}

export function canEditWorkOrder(
  order: WorkOrder,
  roleContext: RoleContext,
): boolean {
  if (roleContext.role === 'dispatcher') {
    return true;
  }
  const tech = roleContext.technicianName.trim();
  return tech !== '' && order.assignedTo.trim() === tech;
}

export type WorkOrderPatch = Partial<Pick<WorkOrder, WorkOrderEditableField>>;

export type WorkflowValidationField =
  | WorkOrderEditableField
  | 'id'
  | 'created'
  | 'role';

export interface WorkflowSuccess {
  ok: true;
  workOrder: WorkOrder;
  auditEntries: AuditEntry[];
}

export interface WorkflowFailure {
  ok: false;
  error: string;
  fieldErrors: Partial<Record<WorkflowValidationField, string>>;
}

export type WorkflowResult = WorkflowSuccess | WorkflowFailure;

function isValidPriority(value: string): value is Priority {
  return (PRIORITIES as readonly string[]).includes(value);
}

function isValidStatus(value: string): value is WorkOrderStatus {
  return (WORK_ORDER_STATUSES as readonly string[]).includes(value);
}

/**
 * Validates invariants and role permissions, applies `patch` to `prev`,
 * and emits one `AuditEntry` per changed field.
 */
export function applyWorkOrderUpdate(
  prev: WorkOrder,
  patch: WorkOrderPatch,
  actor: string | RoleContext,
  nowIso: string = formatLocalIsoTimestamp(),
): WorkflowResult {
  const fieldErrors: Partial<Record<WorkflowValidationField, string>> = {};

  if (typeof actor !== 'string') {
    if (!canEditWorkOrder(prev, actor)) {
      const msg = 'Technicians can only update work orders assigned to them.';
      return {
        ok: false,
        error: msg,
        fieldErrors: { role: msg },
      };
    }

    if (
      !canReassignWorkOrder(actor) &&
      patch.assignedTo !== undefined &&
      patch.assignedTo.trim() !== prev.assignedTo.trim()
    ) {
      const msg = 'Technicians cannot reassign work orders.';
      return {
        ok: false,
        error: msg,
        fieldErrors: { assignedTo: msg },
      };
    }
  }

  const nextCustomer =
    patch.customer !== undefined ? patch.customer.trim() : prev.customer;
  const nextTown = patch.town !== undefined ? patch.town.trim() : prev.town;
  const nextIssue = patch.issue !== undefined ? patch.issue.trim() : prev.issue;
  const nextPriority =
    patch.priority !== undefined ? patch.priority : prev.priority;
  const nextStatus = patch.status !== undefined ? patch.status : prev.status;
  const nextAssignedTo =
    patch.assignedTo !== undefined ? patch.assignedTo.trim() : prev.assignedTo;
  const rawNextDue = patch.due !== undefined ? patch.due : prev.due;

  if (nextCustomer === '') {
    fieldErrors.customer = 'Customer is required.';
  }
  if (nextTown === '') {
    fieldErrors.town = 'Town is required.';
  }
  if (nextIssue === '') {
    fieldErrors.issue = 'Issue description is required.';
  }

  if (!isValidPriority(nextPriority)) {
    fieldErrors.priority = `Invalid priority "${String(nextPriority)}".`;
  }

  if (!isValidStatus(nextStatus)) {
    fieldErrors.status = `Invalid status "${String(nextStatus)}".`;
  }

  const dueParseResult = parseAndNormalizeDate(rawNextDue, 'due');
  let nextDue = prev.due;
  if (!dueParseResult.ok) {
    fieldErrors.due = dueParseResult.reason;
  } else {
    nextDue = dueParseResult.isoDate;
    if (nextDue < prev.created) {
      fieldErrors.due = `Due date (${nextDue}) cannot be earlier than created date (${prev.created}).`;
    }
  }

  const hasAssignee = nextAssignedTo !== '';

  if (isValidStatus(nextStatus)) {
    if (nextStatus !== prev.status) {
      if (
        prev.status === 'In Progress' &&
        nextStatus === 'Completed' &&
        !hasAssignee
      ) {
        const msg = 'Assign a technician before marking a work order Completed.';
        fieldErrors.status = msg;
        fieldErrors.assignedTo = msg;
      } else {
        const allowed = getAllowedNextStatuses(prev.status, hasAssignee);
        if (!allowed.includes(nextStatus)) {
          fieldErrors.status =
            prev.status === 'Cancelled'
              ? 'Cancelled work orders are terminal and cannot transition to another status.'
              : `Illegal status transition from "${prev.status}" to "${nextStatus}".`;
        }
      }
    } else if (nextStatus === 'Completed' && !hasAssignee) {
      fieldErrors.assignedTo =
        'Completed work orders must remain assigned to a technician.';
    }
  }

  const errorMessages = Object.values(fieldErrors).filter(
    (msg): msg is string => Boolean(msg),
  );
  if (errorMessages.length > 0) {
    const uniqueMessages = Array.from(new Set(errorMessages));
    return {
      ok: false,
      error: uniqueMessages.join(' '),
      fieldErrors,
    };
  }

  const nextOrder: WorkOrder = {
    id: prev.id,
    customer: nextCustomer,
    town: nextTown,
    issue: nextIssue,
    priority: nextPriority,
    status: nextStatus,
    assignedTo: nextAssignedTo,
    created: prev.created,
    due: nextDue,
  };

  const actorLabel = formatActor(actor);
  const auditEntries: AuditEntry[] = [];

  for (const field of EDITABLE_WORK_ORDER_FIELDS) {
    const oldVal = prev[field];
    const newVal = nextOrder[field];
    if (oldVal !== newVal) {
      auditEntries.push({
        id: nextAuditId(prev.id, field),
        workOrderId: prev.id,
        field,
        oldValue: oldVal,
        newValue: newVal,
        changedAt: nowIso,
        actor: actorLabel,
      });
    }
  }

  if (auditEntries.length === 0) {
    return {
      ok: true,
      workOrder: prev,
      auditEntries: [],
    };
  }

  return {
    ok: true,
    workOrder: nextOrder,
    auditEntries,
  };
}

/**
 * Computes the next sequential `WO-XXXX` identifier based on existing (and optional reserved) IDs.
 */
export function generateNextWorkOrderId(
  existingOrders: readonly WorkOrder[],
  reservedIds: Iterable<string> = [],
): string {
  const usedIds = new Set<string>();
  let maxNumber = 1000;

  const inspectId = (rawId: string) => {
    const id = rawId.trim();
    if (id === '') {
      return;
    }
    usedIds.add(id);
    const match = /^WO-(\d+)$/i.exec(id);
    if (match) {
      const num = Number(match[1]);
      if (Number.isInteger(num) && num > maxNumber) {
        maxNumber = num;
      }
    }
  };

  for (const order of existingOrders) {
    inspectId(order.id);
  }
  for (const id of reservedIds) {
    inspectId(id);
  }

  let candidateNum = maxNumber + 1;
  let candidate = `WO-${String(candidateNum).padStart(4, '0')}`;
  while (usedIds.has(candidate)) {
    candidateNum += 1;
    candidate = `WO-${String(candidateNum).padStart(4, '0')}`;
  }

  return candidate;
}

export interface CreateWorkOrderInput {
  id: string;
  customer: string;
  town: string;
  issue: string;
  priority: Priority;
  status?: WorkOrderStatus;
  assignedTo?: string;
  created: string;
  due: string;
}

/**
 * Validates and creates a brand-new work order (Dispatcher only when `actor` is a `RoleContext`),
 * emitting its initial creation `AuditEntry`.
 */
export function createWorkOrder(
  input: CreateWorkOrderInput,
  existingOrders: readonly WorkOrder[],
  actor: string | RoleContext,
  nowIso: string = formatLocalIsoTimestamp(),
): WorkflowResult {
  const fieldErrors: Partial<Record<WorkflowValidationField, string>> = {};

  if (typeof actor !== 'string' && !canCreateWorkOrder(actor)) {
    const msg = 'Only Dispatchers can create new work orders.';
    return {
      ok: false,
      error: msg,
      fieldErrors: { role: msg },
    };
  }

  const id = input.id.trim();
  const customer = input.customer.trim();
  const town = input.town.trim();
  const issue = input.issue.trim();
  const priority = input.priority;
  const status: WorkOrderStatus = input.status ?? 'New';
  const assignedTo = (input.assignedTo ?? '').trim();

  if (id === '') {
    fieldErrors.id = 'Work order ID is required.';
  } else if (existingOrders.some((o) => o.id === id)) {
    fieldErrors.id = `Work order ID "${id}" already exists.`;
  }

  if (customer === '') {
    fieldErrors.customer = 'Customer is required.';
  }
  if (town === '') {
    fieldErrors.town = 'Town is required.';
  }
  if (issue === '') {
    fieldErrors.issue = 'Issue description is required.';
  }

  if (!isValidPriority(priority)) {
    fieldErrors.priority = `Invalid priority "${String(priority)}".`;
  }

  if (!isValidStatus(status)) {
    fieldErrors.status = `Invalid status "${String(status)}".`;
  } else if (status === 'Completed' && assignedTo === '') {
    const msg = 'Assign a technician before creating a Completed work order.';
    fieldErrors.status = msg;
    fieldErrors.assignedTo = msg;
  }

  const createdResult = parseAndNormalizeDate(input.created, 'created');
  const dueResult = parseAndNormalizeDate(input.due, 'due');

  if (!createdResult.ok) {
    fieldErrors.created = createdResult.reason;
  }
  if (!dueResult.ok) {
    fieldErrors.due = dueResult.reason;
  }
  if (createdResult.ok && dueResult.ok && dueResult.isoDate < createdResult.isoDate) {
    fieldErrors.due = `Due date (${dueResult.isoDate}) cannot be earlier than created date (${createdResult.isoDate}).`;
  }

  const errorMessages = Object.values(fieldErrors).filter(
    (msg): msg is string => Boolean(msg),
  );
  if (errorMessages.length > 0 || !createdResult.ok || !dueResult.ok) {
    const uniqueMessages = Array.from(new Set(errorMessages));
    return {
      ok: false,
      error: uniqueMessages.join(' '),
      fieldErrors,
    };
  }

  const workOrder: WorkOrder = {
    id,
    customer,
    town,
    issue,
    priority,
    status,
    assignedTo,
    created: createdResult.isoDate,
    due: dueResult.isoDate,
  };

  const actorLabel = formatActor(actor);
  const creationEntry: AuditEntry = {
    id: nextAuditId(id, 'create'),
    workOrderId: id,
    field: 'status',
    oldValue: '',
    newValue: status,
    changedAt: nowIso,
    actor: actorLabel,
    note: 'Work order created.',
  };

  return {
    ok: true,
    workOrder,
    auditEntries: [creationEntry],
  };
}
