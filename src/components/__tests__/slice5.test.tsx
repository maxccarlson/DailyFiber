import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AuditDrawer, formatAuditTimestamp } from '../AuditDrawer';
import { WorkOrderModal } from '../WorkOrderModal';
import {
  selectKnownTechnicians,
  selectKnownTowns,
} from '../../domain/metrics';
import {
  buildSeededStateFromCsv,
  FALLBACK_SAMPLE_CSV,
} from '../../domain/storage';
import type { AuditEntry, RoleContext, WorkOrder } from '../../domain/types';
import {
  applyWorkOrderUpdate,
  generateNextWorkOrderId,
} from '../../domain/workflow';

const noop = () => {};

describe('Slice 5 UI components (WorkOrderModal & AuditDrawer)', () => {
  const seeded = buildSeededStateFromCsv(
    FALLBACK_SAMPLE_CSV,
    '2026-11-15T12:00:00',
  );
  const todayIso = '2026-12-05';
  const knownTowns = selectKnownTowns(seeded.orders);
  const knownTechnicians = selectKnownTechnicians(seeded.orders);
  const dispatcherRole: RoleContext = {
    role: 'dispatcher',
    technicianName: 'T. Nguyen',
  };

  it('renders WorkOrderModal in Create mode with suggested sequential ID, datalists, and completion guard', () => {
    const expectedNextId = generateNextWorkOrderId(seeded.orders);

    const html = renderToStaticMarkup(
      <WorkOrderModal
        mode="create"
        existingOrders={seeded.orders}
        roleContext={dispatcherRole}
        knownTowns={knownTowns}
        knownTechnicians={knownTechnicians}
        todayIso={todayIso}
        onSubmitSuccess={noop}
        onClose={noop}
      />,
    );

    expect(html).toContain('New Work Order');
    expect(html).toContain(`value="${expectedNextId}"`);
    expect(html).toContain(`value="${todayIso}"`);
    expect(html).toContain('Create Work Order');
    // Autocomplete datalists
    expect(html).toContain('<datalist');
    expect(html).toContain('value="Buhler"');
    expect(html).toContain('value="T. Nguyen"');
    // Completion guard when unassigned
    expect(html).toContain('Assign a technician before marking Completed.');
    expect(html).toContain('value="Completed" disabled=""');
  });

  it('restricts status options in Edit mode to valid forward transitions + Cancelled', () => {
    const completedOrder = seeded.orders.find((o) => o.status === 'Completed');
    expect(completedOrder).toBeDefined();

    const completedHtml = renderToStaticMarkup(
      <WorkOrderModal
        mode="edit"
        order={completedOrder}
        existingOrders={seeded.orders}
        roleContext={dispatcherRole}
        knownTowns={knownTowns}
        knownTechnicians={knownTechnicians}
        todayIso={todayIso}
        onSubmitSuccess={noop}
        onClose={noop}
      />,
    );

    expect(completedHtml).toContain('Completed (current)');
    expect(completedHtml).toContain('Cancelled (terminal)');
    expect(completedHtml).not.toContain('<option value="New"');
    expect(completedHtml).not.toContain('<option value="Scheduled"');
    expect(completedHtml).not.toContain('<option value="In Progress"');

    // Unassigned In Progress order disables Completed and shows inline helper
    const unassignedInProgress: WorkOrder = {
      id: 'WO-2050',
      customer: 'K. Patel',
      town: 'Haven',
      issue: 'Splice closure moisture check',
      priority: 'High',
      status: 'In Progress',
      assignedTo: '',
      created: '2026-12-01',
      due: '2026-12-10',
    };

    const unassignedHtml = renderToStaticMarkup(
      <WorkOrderModal
        mode="edit"
        order={unassignedInProgress}
        existingOrders={[...seeded.orders, unassignedInProgress]}
        roleContext={dispatcherRole}
        knownTowns={knownTowns}
        knownTechnicians={knownTechnicians}
        todayIso={todayIso}
        onSubmitSuccess={noop}
        onClose={noop}
      />,
    );

    expect(unassignedHtml).toContain('In Progress (current)');
    expect(unassignedHtml).toContain('value="Completed" disabled=""');
    expect(unassignedHtml).toContain(
      'Assign a technician before marking Completed.',
    );
    expect(unassignedHtml).toContain('Cancelled (terminal)');
    expect(unassignedHtml).not.toContain('<option value="New"');
  });

  it('locks assigned technician reassignment in Technician edit mode', () => {
    const techOrder = seeded.orders.find((o) => o.assignedTo === 'T. Nguyen');
    expect(techOrder).toBeDefined();

    const techRole: RoleContext = {
      role: 'technician',
      technicianName: 'T. Nguyen',
    };

    const html = renderToStaticMarkup(
      <WorkOrderModal
        mode="edit"
        order={techOrder}
        existingOrders={seeded.orders}
        roleContext={techRole}
        knownTowns={knownTowns}
        knownTechnicians={knownTechnicians}
        todayIso={todayIso}
        onSubmitSuccess={noop}
        onClose={noop}
      />,
    );

    expect(html).toContain('Technician View (T. Nguyen)');
    expect(html).toContain('Locked');
    expect(html).toContain('Only Dispatchers can reassign technicians.');
    // Assigned technician input is disabled
    expect(html).toMatch(/id="wo-field-assigned"[^>]*disabled=""/);
  });

  it('renders AuditDrawer with order summary, import auto-clean notes, and field-level diffs', () => {
    const order1006 = seeded.orders.find((o) => o.id === 'WO-1006');
    expect(order1006).toBeDefined();

    const updateResult = applyWorkOrderUpdate(
      order1006!,
      {
        status: 'Completed',
        issue: 'Fiber cut repaired and OTDR verified',
      },
      { role: 'technician', technicianName: 'T. Nguyen' },
      '2026-12-05T14:30:00',
    );
    expect(updateResult.ok).toBe(true);
    if (!updateResult.ok) return;

    const cancelResult = applyWorkOrderUpdate(
      updateResult.workOrder,
      { status: 'Cancelled' },
      dispatcherRole,
      '2026-12-05T15:00:00',
    );
    expect(cancelResult.ok).toBe(true);
    if (!cancelResult.ok) return;

    const timeline: AuditEntry[] = [
      ...(seeded.auditByOrderId['WO-1006'] ?? []),
      ...updateResult.auditEntries,
      ...cancelResult.auditEntries,
    ];

    const html = renderToStaticMarkup(
      <AuditDrawer
        order={cancelResult.workOrder}
        entries={timeline}
        roleContext={dispatcherRole}
        todayIso={todayIso}
        onEditOrder={noop}
        onClose={noop}
      />,
    );

    expect(html).toContain('Per-Order Audit Log');
    expect(html).toContain('WO-1006');
    expect(html).toContain('4 events');
    // Initial CSV import with auto-clean note
    expect(html).toContain('CSV Import');
    expect(html).toContain('2026-11-08');
    // Field diffs
    expect(html).toContain('In Progress');
    expect(html).toContain('Completed');
    expect(html).toContain('Cancelled');
    expect(html).toContain('Technician (T. Nguyen)');
    expect(html).toContain('Dispatcher');
    expect(html).toContain('2026-12-05 · 15:00:00');
    expect(html).toContain('Edit Work Order');
  });

  it('formats ISO audit timestamps cleanly', () => {
    expect(formatAuditTimestamp('2026-12-05T14:30:45')).toBe(
      '2026-12-05 · 14:30:45',
    );
    expect(formatAuditTimestamp('')).toBe('Unknown time');
  });
});
