import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FilterToolbar } from '../FilterToolbar';
import { WorkOrderList } from '../WorkOrderList';
import {
  DEFAULT_FILTER_STATE,
  selectKnownTowns,
  selectVisibleWorkOrders,
} from '../../domain/metrics';
import { buildSeededStateFromCsv, FALLBACK_SAMPLE_CSV } from '../../domain/storage';
import type { FilterState, WorkOrder } from '../../domain/types';

const noop = () => {};

describe('Slice 4 UI components', () => {
  const seeded = buildSeededStateFromCsv(
    FALLBACK_SAMPLE_CSV,
    '2026-11-15T12:00:00',
  );
  const todayIso = '2026-12-05';

  it('renders FilterToolbar with search, dynamic towns, sort, and active filter count', () => {
    const towns = selectKnownTowns(seeded.orders);
    const activeFilters: FilterState = {
      search: 'Buhler',
      status: 'In Progress',
      town: 'Buhler',
      priority: 'High',
      pastDueOnly: true,
      dueSort: 'asc',
    };

    const html = renderToStaticMarkup(
      <FilterToolbar
        filters={activeFilters}
        knownTowns={towns}
        visibleCount={1}
        totalScopedCount={7}
        onUpdateFilters={noop}
        onClearFilters={noop}
      />,
    );

    expect(html).toContain('id="wo-search-input"');
    expect(html).toContain('Past Due Only');
    expect(html).toContain('Buhler');
    expect(html).toContain('Hutchinson');
    expect(html).toContain('Soonest → Latest');
    expect(html).toContain('Clear Filters (6)');
    expect(html).toContain('Showing <strong>1</strong> of 7');
  });

  it('renders WorkOrderList desktop table and mobile cards with past-due badges and quick status actions', () => {
    const visible = selectVisibleWorkOrders(
      seeded.orders,
      { role: 'dispatcher', technicianName: 'T. Nguyen' },
      DEFAULT_FILTER_STATE,
      todayIso,
    );

    const html = renderToStaticMarkup(
      <WorkOrderList
        orders={visible}
        totalScopedCount={visible.length}
        auditByOrderId={seeded.auditByOrderId}
        roleContext={{ role: 'dispatcher', technicianName: 'T. Nguyen' }}
        todayIso={todayIso}
        hasActiveFilters={false}
        onAdvanceStatus={noop}
        onEditOrder={noop}
        onOpenAudit={noop}
        onClearFilters={noop}
      />,
    );

    // Desktop table & mobile cards both render
    expect(html).toContain('class="wo-table"');
    expect(html).toContain('class="wo-cards"');

    // Sample orders present
    expect(html).toContain('WO-1001');
    expect(html).toContain('J. Alvarez');
    expect(html).toContain('WO-1006');
    expect(html).toContain('2026-11-08');

    // Past-due badge with days overdue (WO-1001 due 2026-11-04 vs 2026-12-05 = 31d overdue)
    expect(html).toContain('Past Due · 31d overdue');

    // Quick status actions & audit counts
    expect(html).toContain('→ Scheduled');
    expect(html).toContain('→ In Progress');
    expect(html).toContain('→ Completed');
    expect(html).toContain('Audit Log (1)');
  });

  it('disables quick completion when an In Progress order has no assigned technician', () => {
    const unassignedInProgress: WorkOrder = {
      id: 'WO-2099',
      customer: 'Test Customer',
      town: 'Buhler',
      issue: 'Drop repair',
      priority: 'High',
      status: 'In Progress',
      assignedTo: '',
      created: '2026-12-01',
      due: '2026-12-10',
    };

    const html = renderToStaticMarkup(
      <WorkOrderList
        orders={[unassignedInProgress]}
        totalScopedCount={1}
        auditByOrderId={{}}
        roleContext={{ role: 'dispatcher', technicianName: 'T. Nguyen' }}
        todayIso={todayIso}
        hasActiveFilters={false}
        onAdvanceStatus={noop}
        onEditOrder={noop}
        onOpenAudit={noop}
        onClearFilters={noop}
      />,
    );

    expect(html).toContain('Assign a technician before marking Completed');
    expect(html).toContain('disabled=""');
  });

  it('renders filter-empty and technician-empty states cleanly', () => {
    const filterEmptyHtml = renderToStaticMarkup(
      <WorkOrderList
        orders={[]}
        totalScopedCount={7}
        auditByOrderId={seeded.auditByOrderId}
        roleContext={{ role: 'dispatcher', technicianName: 'T. Nguyen' }}
        todayIso={todayIso}
        hasActiveFilters={true}
        onAdvanceStatus={noop}
        onEditOrder={noop}
        onOpenAudit={noop}
        onClearFilters={noop}
      />,
    );

    expect(filterEmptyHtml).toContain('No matching work orders');
    expect(filterEmptyHtml).toContain('Clear All Filters');

    const techEmptyHtml = renderToStaticMarkup(
      <WorkOrderList
        orders={[]}
        totalScopedCount={0}
        auditByOrderId={seeded.auditByOrderId}
        roleContext={{ role: 'technician', technicianName: 'K. Patel' }}
        todayIso={todayIso}
        hasActiveFilters={false}
        onAdvanceStatus={noop}
        onEditOrder={noop}
        onOpenAudit={noop}
        onClearFilters={noop}
      />,
    );

    expect(techEmptyHtml).toContain('No work orders assigned to K. Patel');
  });
});
