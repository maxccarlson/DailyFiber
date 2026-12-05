import { describe, expect, it } from 'vitest';
import sampleCsvRaw from '../../../public/sample-work-orders.csv?raw';
import {
  getAutoCleanedRowCount,
  importWorkOrdersFromCsv,
  parseAndNormalizeDate,
} from '../importer';

describe('dirty CSV importer', () => {
  it('processes the 10-row sample CSV into 7 accepted orders, 3 auto-cleaned rows (5 field warnings), and 3 rejected rows', () => {
    const importedAt = '2026-11-10T08:00:00.000Z';
    const result = importWorkOrdersFromCsv(sampleCsvRaw, {
      mode: 'replace',
      importedAt,
      actor: 'System (Sample CSV Seed)',
    });

    const { orders, auditByOrderId, report } = result;

    expect(report.totalRows).toBe(10);
    expect(report.acceptedCount).toBe(7);
    expect(orders.map((o) => o.id)).toEqual([
      'WO-1001',
      'WO-1002',
      'WO-1003',
      'WO-1004',
      'WO-1005',
      'WO-1006',
      'WO-1009',
    ]);

    // 3 distinct auto-cleaned rows: WO-1002 (row 2), WO-1005 (row 5), WO-1006 (row 6)
    expect(getAutoCleanedRowCount(report)).toBe(3);
    const cleanedOrderIds = Array.from(
      new Set(report.warnings.map((w) => w.workOrderId)),
    );
    expect(cleanedOrderIds).toEqual(['WO-1002', 'WO-1005', 'WO-1006']);

    // Verify exact normalized values on accepted orders
    const wo1002 = orders.find((o) => o.id === 'WO-1002');
    expect(wo1002?.priority).toBe('Medium');
    expect(wo1002?.status).toBe('New');

    const wo1005 = orders.find((o) => o.id === 'WO-1005');
    expect(wo1005?.priority).toBe('Medium');

    const wo1006 = orders.find((o) => o.id === 'WO-1006');
    expect(wo1006?.status).toBe('In Progress');
    expect(wo1006?.due).toBe('2026-11-08');

    // Verify all 5 field-level warnings
    expect(report.warnings).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        workOrderId: 'WO-1002',
        field: 'priority',
        originalValue: 'medium',
        normalizedValue: 'Medium',
      }),
      expect.objectContaining({
        rowNumber: 2,
        workOrderId: 'WO-1002',
        field: 'status',
        originalValue: 'new',
        normalizedValue: 'New',
      }),
      expect.objectContaining({
        rowNumber: 5,
        workOrderId: 'WO-1005',
        field: 'priority',
        originalValue: '',
        normalizedValue: 'Medium',
      }),
      expect.objectContaining({
        rowNumber: 6,
        workOrderId: 'WO-1006',
        field: 'status',
        originalValue: 'In progress',
        normalizedValue: 'In Progress',
      }),
      expect.objectContaining({
        rowNumber: 6,
        workOrderId: 'WO-1006',
        field: 'due',
        originalValue: '11/08/2026',
        normalizedValue: '2026-11-08',
      }),
    ]);

    // Verify exact 3 rejected rows and diagnostic reasons
    expect(report.rejections).toHaveLength(3);
    expect(report.rejections[0]).toMatchObject({
      rowNumber: 7,
      workOrderId: 'WO-1002',
    });
    expect(report.rejections[0].reason).toMatch(/duplicate work order id/i);

    expect(report.rejections[1]).toMatchObject({
      rowNumber: 8,
      workOrderId: 'WO-1008',
    });
    expect(report.rejections[1].reason).toMatch(/assigned technician/i);

    expect(report.rejections[2]).toMatchObject({
      rowNumber: 10,
      workOrderId: 'WO-1010',
    });
    expect(report.rejections[2].reason).toMatch(/earlier than created date/i);

    // Initial import audit entries recorded with field === 'import'
    expect(Object.keys(auditByOrderId)).toHaveLength(7);
    expect(auditByOrderId['WO-1004']).toEqual([
      expect.objectContaining({
        workOrderId: 'WO-1004',
        field: 'import',
        oldValue: '',
        newValue: 'Completed',
        changedAt: importedAt,
      }),
    ]);
    expect(auditByOrderId['WO-1006'][0].note).toContain('2026-11-08');
  });

  it('strictly validates calendar dates including leap years and month bounds', () => {
    expect(parseAndNormalizeDate('2026-11-08', 'due')).toEqual({
      ok: true,
      isoDate: '2026-11-08',
      wasNormalized: false,
    });
    expect(parseAndNormalizeDate('11/8/2026', 'due')).toEqual({
      ok: true,
      isoDate: '2026-11-08',
      wasNormalized: true,
    });
    // Leap year 2024 vs non-leap year 2026
    expect(parseAndNormalizeDate('02/29/2024', 'due')).toEqual({
      ok: true,
      isoDate: '2024-02-29',
      wasNormalized: true,
    });
    expect(parseAndNormalizeDate('02/29/2026', 'due').ok).toBe(false);
    expect(parseAndNormalizeDate('02/30/2026', 'due').ok).toBe(false);
    expect(parseAndNormalizeDate('2026-04-31', 'due').ok).toBe(false);
    expect(parseAndNormalizeDate('13/01/2026', 'due').ok).toBe(false);
    expect(parseAndNormalizeDate('2026/11/08', 'due').ok).toBe(false);
  });

  it('rejects missing required fields, invalid enums, missing headers, and empty CSVs cleanly', () => {
    const emptyResult = importWorkOrdersFromCsv('', { mode: 'replace' });
    expect(emptyResult.acceptedOrders).toHaveLength(0);
    expect(emptyResult.report.rejections[0].reason).toMatch(/empty/i);

    const badHeaderResult = importWorkOrdersFromCsv('id,customer\nWO-1,Acme', {
      mode: 'replace',
    });
    expect(badHeaderResult.acceptedOrders).toHaveLength(0);
    expect(badHeaderResult.report.rejections[0].reason).toMatch(
      /missing required csv header/i,
    );

    const dirtyRows = [
      'id,customer,town,issue,priority,status,assigned_to,created,due',
      'WO-2001,,Buhler,Cut,High,New,,2026-11-01,2026-11-02',
      'WO-2002,Acme,Buhler,Cut,Urgent,InReview,,2026-11-01,02/30/2026',
    ].join('\n');

    const res = importWorkOrdersFromCsv(dirtyRows, { mode: 'replace' });
    expect(res.acceptedOrders).toHaveLength(0);
    expect(res.report.rejections).toHaveLength(2);
    expect(res.report.rejections[0].reason).toMatch(/customer/i);
    expect(res.report.rejections[1].reason).toMatch(/invalid priority/i);
    expect(res.report.rejections[1].reason).toMatch(/invalid status/i);
    expect(res.report.rejections[1].reason).toMatch(/invalid calendar date/i);
  });

  it('supports merge mode (rejecting collisions while preserving existing orders/audits) vs replace mode', () => {
    const initial = importWorkOrdersFromCsv(sampleCsvRaw, {
      mode: 'replace',
      importedAt: '2026-11-10T08:00:00.000Z',
    });

    const batchCsv = [
      'id,customer,town,issue,priority,status,assigned_to,created,due',
      'WO-1001,Collision Co,Buhler,Dup,High,New,,2026-11-10,2026-11-12',
      'WO-1011,Prairie Net,McPherson,Drop bury,Low,Scheduled,D. Ortiz,2026-11-10,2026-11-15',
    ].join('\n');

    const merged = importWorkOrdersFromCsv(batchCsv, {
      mode: 'merge',
      existingOrders: initial.orders,
      existingAuditByOrderId: initial.auditByOrderId,
      importedAt: '2026-11-11T09:00:00.000Z',
    });

    expect(merged.acceptedOrders.map((o) => o.id)).toEqual(['WO-1011']);
    expect(merged.orders).toHaveLength(8);
    expect(merged.report.rejections).toHaveLength(1);
    expect(merged.report.rejections[0].workOrderId).toBe('WO-1001');
    expect(merged.report.rejections[0].reason).toMatch(/merge mode/i);
    expect(merged.auditByOrderId['WO-1001']).toEqual(
      initial.auditByOrderId['WO-1001'],
    );
    expect(merged.auditByOrderId['WO-1011']).toHaveLength(1);

    const replaced = importWorkOrdersFromCsv(batchCsv, {
      mode: 'replace',
      existingOrders: initial.orders,
      existingAuditByOrderId: initial.auditByOrderId,
      importedAt: '2026-11-11T10:00:00.000Z',
    });

    expect(replaced.orders.map((o) => o.id)).toEqual(['WO-1001', 'WO-1011']);
    expect(replaced.report.rejections).toHaveLength(0);
    expect(replaced.auditByOrderId['WO-1004']).toBeUndefined();
  });
});
