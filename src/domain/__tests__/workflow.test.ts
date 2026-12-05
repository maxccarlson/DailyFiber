import { describe, expect, it } from 'vitest';
import {
  applyWorkOrderUpdate,
  createWorkOrder,
  generateNextWorkOrderId,
  getAllowedNextStatuses,
  getNextForwardStatus,
  getSelectableStatusesForEdit,
} from '../workflow';
import type { WorkOrder } from '../types';

const baseOrder: WorkOrder = {
  id: 'WO-1002',
  customer: 'Maple Dental',
  town: 'Hutchinson',
  issue: 'Intermittent drops',
  priority: 'Medium',
  status: 'New',
  assignedTo: '',
  created: '2026-11-03',
  due: '2026-11-10',
};

describe('workflow state machine and audit engine', () => {
  it('returns legal forward steps and cancellation rules from every status', () => {
    expect(getNextForwardStatus('New')).toBe('Scheduled');
    expect(getNextForwardStatus('Scheduled')).toBe('In Progress');
    expect(getNextForwardStatus('In Progress')).toBe('Completed');
    expect(getNextForwardStatus('Completed')).toBeNull();
    expect(getNextForwardStatus('Cancelled')).toBeNull();

    expect(getAllowedNextStatuses('New', false)).toEqual([
      'Scheduled',
      'Cancelled',
    ]);
    expect(getAllowedNextStatuses('Scheduled', false)).toEqual([
      'In Progress',
      'Cancelled',
    ]);
    // Unassigned In Progress cannot transition to Completed, only Cancelled
    expect(getAllowedNextStatuses('In Progress', false)).toEqual(['Cancelled']);
    // Assigned In Progress can transition to Completed or Cancelled
    expect(getAllowedNextStatuses('In Progress', true)).toEqual([
      'Completed',
      'Cancelled',
    ]);
    // Completed CAN transition to Cancelled!
    expect(getAllowedNextStatuses('Completed', true)).toEqual(['Cancelled']);
    // Cancelled is strictly terminal
    expect(getAllowedNextStatuses('Cancelled', true)).toEqual([]);

    expect(getSelectableStatusesForEdit('In Progress', false)).toEqual([
      'In Progress',
      'Cancelled',
    ]);
  });

  it('enforces one-step forward transitions and rejects skipping or backward transitions', () => {
    const skipped = applyWorkOrderUpdate(
      baseOrder,
      { status: 'In Progress' },
      'Dispatcher',
      '2026-11-04T10:00:00.000Z',
    );
    expect(skipped.ok).toBe(false);

    const step1 = applyWorkOrderUpdate(
      baseOrder,
      { status: 'Scheduled' },
      'Dispatcher',
      '2026-11-04T10:00:00.000Z',
    );
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;

    const backward = applyWorkOrderUpdate(
      step1.workOrder,
      { status: 'New' },
      'Dispatcher',
      '2026-11-04T11:00:00.000Z',
    );
    expect(backward.ok).toBe(false);
  });

  it('blocks Completed without an assigned technician and prevents unassigning a Completed order', () => {
    const inProgressUnassigned: WorkOrder = {
      ...baseOrder,
      status: 'In Progress',
      assignedTo: '',
    };

    const blocked = applyWorkOrderUpdate(
      inProgressUnassigned,
      { status: 'Completed' },
      'Dispatcher',
      '2026-11-05T12:00:00.000Z',
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error).toMatch(/assign a technician/i);
    }

    // Assigning technician and completing in the same update succeeds and logs both diffs
    const assignedAndCompleted = applyWorkOrderUpdate(
      inProgressUnassigned,
      { assignedTo: 'T. Nguyen', status: 'Completed' },
      'Dispatcher',
      '2026-11-05T12:05:00.000Z',
    );
    expect(assignedAndCompleted.ok).toBe(true);
    if (!assignedAndCompleted.ok) return;

    expect(assignedAndCompleted.workOrder.status).toBe('Completed');
    expect(assignedAndCompleted.auditEntries).toHaveLength(2);
    expect(assignedAndCompleted.auditEntries.map((e) => e.field)).toEqual([
      'status',
      'assignedTo',
    ]);

    // Clearing assignedTo while remaining Completed is rejected
    const clearedTech = applyWorkOrderUpdate(
      assignedAndCompleted.workOrder,
      { assignedTo: '' },
      'Dispatcher',
      '2026-11-05T13:00:00.000Z',
    );
    expect(clearedTech.ok).toBe(false);
  });

  it('allows Completed -> Cancelled and blocks any transition out of Cancelled', () => {
    const completedOrder: WorkOrder = {
      ...baseOrder,
      status: 'Completed',
      assignedTo: 'D. Ortiz',
    };

    const cancelled = applyWorkOrderUpdate(
      completedOrder,
      { status: 'Cancelled' },
      'Dispatcher',
      '2026-11-06T09:00:00.000Z',
    );
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;

    expect(cancelled.workOrder.status).toBe('Cancelled');
    expect(cancelled.auditEntries).toEqual([
      expect.objectContaining({
        field: 'status',
        oldValue: 'Completed',
        newValue: 'Cancelled',
        changedAt: '2026-11-06T09:00:00.000Z',
        actor: 'Dispatcher',
      }),
    ]);

    const reopenAttempt = applyWorkOrderUpdate(
      cancelled.workOrder,
      { status: 'New' },
      'Dispatcher',
      '2026-11-06T10:00:00.000Z',
    );
    expect(reopenAttempt.ok).toBe(false);
  });

  it('emits exact field-diff AuditEntry records and skips no-op updates', () => {
    const noop = applyWorkOrderUpdate(
      baseOrder,
      { customer: '  Maple Dental  ' },
      'Dispatcher',
      '2026-11-04T09:00:00.000Z',
    );
    expect(noop.ok).toBe(true);
    if (noop.ok) {
      expect(noop.auditEntries).toEqual([]);
    }

    const multiUpdate = applyWorkOrderUpdate(
      baseOrder,
      {
        priority: 'High',
        due: '2026-11-12',
        issue: 'Fiber splice degraded at pole',
      },
      'Dispatcher',
      '2026-11-04T09:30:00.000Z',
    );
    expect(multiUpdate.ok).toBe(true);
    if (!multiUpdate.ok) return;

    expect(multiUpdate.auditEntries).toEqual([
      expect.objectContaining({
        field: 'priority',
        oldValue: 'Medium',
        newValue: 'High',
      }),
      expect.objectContaining({
        field: 'due',
        oldValue: '2026-11-10',
        newValue: '2026-11-12',
      }),
      expect.objectContaining({
        field: 'issue',
        oldValue: 'Intermittent drops',
        newValue: 'Fiber splice degraded at pole',
      }),
    ]);

    const invalidDue = applyWorkOrderUpdate(
      baseOrder,
      { due: '2026-11-01' },
      'Dispatcher',
      '2026-11-04T10:00:00.000Z',
    );
    expect(invalidDue.ok).toBe(false);
  });

  it('enforces Dispatcher vs Technician role guards on updates and creation', () => {
    const assignedOrder: WorkOrder = {
      ...baseOrder,
      status: 'Scheduled',
      assignedTo: 'T. Nguyen',
    };

    // Wrong technician blocked
    const wrongTech = applyWorkOrderUpdate(
      assignedOrder,
      { status: 'In Progress' },
      { role: 'technician', technicianName: 'D. Ortiz' },
      '2026-11-05T08:00:00.000Z',
    );
    expect(wrongTech.ok).toBe(false);

    // Assigned technician cannot reassign assignedTo
    const reassignAttempt = applyWorkOrderUpdate(
      assignedOrder,
      { assignedTo: 'D. Ortiz' },
      { role: 'technician', technicianName: 'T. Nguyen' },
      '2026-11-05T08:05:00.000Z',
    );
    expect(reassignAttempt.ok).toBe(false);

    // Assigned technician CAN progress status and update issue notes
    const validTechEdit = applyWorkOrderUpdate(
      assignedOrder,
      { status: 'In Progress', issue: 'On site inspecting ONT' },
      { role: 'technician', technicianName: 'T. Nguyen' },
      '2026-11-05T08:10:00.000Z',
    );
    expect(validTechEdit.ok).toBe(true);
    if (validTechEdit.ok) {
      expect(validTechEdit.auditEntries[0].actor).toBe('Technician (T. Nguyen)');
    }

    // Technician cannot create new work orders
    const techCreate = createWorkOrder(
      {
        id: 'WO-1011',
        customer: 'Valley Co-op',
        town: 'Inman',
        issue: 'New drop',
        priority: 'Low',
        created: '2026-11-10',
        due: '2026-11-14',
      },
      [assignedOrder],
      { role: 'technician', technicianName: 'T. Nguyen' },
      '2026-11-10T09:00:00.000Z',
    );
    expect(techCreate.ok).toBe(false);

    // Dispatcher creates successfully and generateNextWorkOrderId increments sequentially
    expect(generateNextWorkOrderId([assignedOrder], ['WO-1010'])).toBe('WO-1011');
    const dispatcherCreate = createWorkOrder(
      {
        id: 'WO-1011',
        customer: 'Valley Co-op',
        town: 'Inman',
        issue: 'New drop',
        priority: 'Low',
        created: '2026-11-10',
        due: '2026-11-14',
      },
      [assignedOrder],
      { role: 'dispatcher', technicianName: '' },
      '2026-11-10T09:00:00.000Z',
    );
    expect(dispatcherCreate.ok).toBe(true);
    if (dispatcherCreate.ok) {
      expect(dispatcherCreate.workOrder.status).toBe('New');
      expect(dispatcherCreate.auditEntries).toHaveLength(1);
    }
  });
});
