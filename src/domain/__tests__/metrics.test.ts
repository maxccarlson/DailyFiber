import { describe, expect, it } from 'vitest';
import sampleCsvRaw from '../../../public/sample-work-orders.csv?raw';
import { importWorkOrdersFromCsv } from '../importer';
import {
  computeSummary,
  countActiveFilters,
  DEFAULT_FILTER_STATE,
  diffCalendarDays,
  getDaysOverdue,
  isPastDue,
  selectKnownTechnicians,
  selectKnownTowns,
  selectVisibleWorkOrders,
} from '../metrics';
import { applyWorkOrderUpdate } from '../workflow';

describe('summary metrics and query selectors', () => {
  it('computes exact status counts, past-due alerts, and fallback avgDaysOpenCompleted on sample CSV', () => {
    const { orders, auditByOrderId } = importWorkOrdersFromCsv(sampleCsvRaw, {
      mode: 'replace',
      importedAt: '2026-11-10T08:00:00.000Z',
    });

    // At 2026-11-10:
    // Past due open orders: WO-1001 (due 2026-11-04), WO-1005 (due 2026-11-09), WO-1006 (due 2026-11-08)
    // Not past due: WO-1002 (due 2026-11-10 == today), WO-1003 (due 2026-11-12),
    //               WO-1004 (due 2026-10-30, Completed), WO-1009 (Cancelled)
    const summary = computeSummary(orders, auditByOrderId, '2026-11-10');

    expect(summary.total).toBe(7);
    expect(summary.countsByStatus).toEqual({
      New: 1,
      Scheduled: 2,
      'In Progress': 2,
      Completed: 1,
      Cancelled: 1,
    });
    expect(summary.pastDueCount).toBe(3);
    // WO-1004 imported Completed: fallback due (2026-10-30) - created (2026-10-28) = 2.0 days
    expect(summary.avgDaysOpenCompleted).toBe(2);

    const wo1001 = orders.find((o) => o.id === 'WO-1001')!;
    const wo1004 = orders.find((o) => o.id === 'WO-1004')!;
    expect(isPastDue(wo1001, '2026-11-10')).toBe(true);
    expect(getDaysOverdue(wo1001, '2026-11-10')).toBe(6);
    expect(isPastDue(wo1004, '2026-11-10')).toBe(false);
    expect(getDaysOverdue(wo1004, '2026-11-10')).toBe(0);
  });

  it('uses audit completion date for in-app completions and excludes orders later moved Completed -> Cancelled', () => {
    const { orders, auditByOrderId } = importWorkOrdersFromCsv(sampleCsvRaw, {
      mode: 'replace',
      importedAt: '2026-11-05T08:00:00.000Z',
    });

    // Complete WO-1001 (created 2026-11-02, due 2026-11-04) in-app on 2026-11-07 (5 days open)
    const idx1001 = orders.findIndex((o) => o.id === 'WO-1001');
    const completion = applyWorkOrderUpdate(
      orders[idx1001],
      { status: 'Completed' },
      'Technician (T. Nguyen)',
      '2026-11-07T16:45:00.000Z',
    );
    expect(completion.ok).toBe(true);
    if (!completion.ok) return;

    const updatedOrders = [...orders];
    updatedOrders[idx1001] = completion.workOrder;
    const updatedAudits = {
      ...auditByOrderId,
      'WO-1001': [...auditByOrderId['WO-1001'], ...completion.auditEntries],
    };

    // Average of WO-1004 (2 days fallback) and WO-1001 (5 days from audit) = 3.5 days
    const summaryWithTwo = computeSummary(
      updatedOrders,
      updatedAudits,
      '2026-11-10',
    );
    expect(summaryWithTwo.countsByStatus.Completed).toBe(2);
    expect(summaryWithTwo.avgDaysOpenCompleted).toBe(3.5);

    // Now cancel both Completed orders -> avgDaysOpenCompleted becomes null
    const idx1004 = updatedOrders.findIndex((o) => o.id === 'WO-1004');
    const cancel1001 = applyWorkOrderUpdate(
      updatedOrders[idx1001],
      { status: 'Cancelled' },
      'Dispatcher',
      '2026-11-08T10:00:00.000Z',
    );
    const cancel1004 = applyWorkOrderUpdate(
      updatedOrders[idx1004],
      { status: 'Cancelled' },
      'Dispatcher',
      '2026-11-08T10:05:00.000Z',
    );
    expect(cancel1001.ok && cancel1004.ok).toBe(true);
    if (!cancel1001.ok || !cancel1004.ok) return;

    updatedOrders[idx1001] = cancel1001.workOrder;
    updatedOrders[idx1004] = cancel1004.workOrder;

    const summaryNoneCompleted = computeSummary(
      updatedOrders,
      updatedAudits,
      '2026-11-10',
    );
    expect(summaryNoneCompleted.countsByStatus.Completed).toBe(0);
    expect(summaryNoneCompleted.countsByStatus.Cancelled).toBe(3);
    expect(summaryNoneCompleted.avgDaysOpenCompleted).toBeNull();
  });

  it('computes exact calendar-day differences across US DST fallback without drift', () => {
    // Nov 1, 2026 crosses US DST fallback (25-hour local day)
    expect(diffCalendarDays('2026-10-30', '2026-11-02')).toBe(3);
  });

  it('enforces Technician scoping, search, status/town/priority/past-due filters, and due-date sorting', () => {
    const { orders } = importWorkOrdersFromCsv(sampleCsvRaw, {
      mode: 'replace',
    });

    // Technician T. Nguyen sees strictly WO-1001, WO-1003, WO-1006
    const nguyenVisible = selectVisibleWorkOrders(
      orders,
      { role: 'technician', technicianName: 'T. Nguyen' },
      DEFAULT_FILTER_STATE,
      '2026-11-10',
    );
    expect(nguyenVisible.map((o) => o.id)).toEqual([
      'WO-1001',
      'WO-1003',
      'WO-1006',
    ]);

    // Blank technicianName never leaks unassigned orders
    const blankTechVisible = selectVisibleWorkOrders(
      orders,
      { role: 'technician', technicianName: '   ' },
      DEFAULT_FILTER_STATE,
      '2026-11-10',
    );
    expect(blankTechVisible).toEqual([]);

    // Dispatcher search + filters + ascending due sort
    const filteredAsc = selectVisibleWorkOrders(
      orders,
      { role: 'dispatcher', technicianName: '' },
      {
        ...DEFAULT_FILTER_STATE,
        pastDueOnly: true,
        dueSort: 'asc',
      },
      '2026-11-10',
    );
    expect(filteredAsc.map((o) => o.id)).toEqual([
      'WO-1001', // 2026-11-04
      'WO-1006', // 2026-11-08
      'WO-1005', // 2026-11-09
    ]);

    const searchByIssue = selectVisibleWorkOrders(
      orders,
      { role: 'dispatcher', technicianName: '' },
      {
        ...DEFAULT_FILTER_STATE,
        search: 'router swap',
      },
      '2026-11-10',
    );
    expect(searchByIssue.map((o) => o.id)).toEqual(['WO-1005']);

    const byTownAndPriority = selectVisibleWorkOrders(
      orders,
      { role: 'dispatcher', technicianName: '' },
      {
        ...DEFAULT_FILTER_STATE,
        town: 'Buhler',
        priority: 'Medium',
      },
      '2026-11-10',
    );
    expect(byTownAndPriority.map((o) => o.id)).toEqual(['WO-1006']);

    expect(selectKnownTowns(orders)).toEqual([
      'Buhler',
      'Hutchinson',
      'Inman',
      'Newton',
    ]);
    expect(selectKnownTechnicians(orders)).toEqual(['T. Nguyen', 'D. Ortiz']);
    expect(
      countActiveFilters({
        search: 'fiber',
        status: 'New',
        town: 'Buhler',
        priority: 'High',
        pastDueOnly: true,
        dueSort: 'desc',
      }),
    ).toBe(6);
  });
});
