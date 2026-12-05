import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ResetConfirmDialog } from '../../App';
import { FilterToolbar } from '../FilterToolbar';
import { ImportModal } from '../ImportModal';
import {
  buildExportFilename,
  parseCsv,
  serializeWorkOrdersToCsv,
} from '../../domain/csv';
import {
  DEFAULT_FILTER_STATE,
  selectKnownTowns,
  selectVisibleWorkOrders,
} from '../../domain/metrics';
import {
  buildSeededStateFromCsv,
  FALLBACK_SAMPLE_CSV,
} from '../../domain/storage';
import type { RoleContext } from '../../domain/types';

const noop = () => {};

describe('Slice 6 UI components & CSV export/import diagnostics', () => {
  const seeded = buildSeededStateFromCsv(
    FALLBACK_SAMPLE_CSV,
    '2026-11-15T12:00:00',
  );

  it('renders ImportModal in studio view with file dropzone, tabs, and Merge/Replace mode toggle', () => {
    const html = renderToStaticMarkup(
      <ImportModal
        initialView="studio"
        reportToInspect={seeded.initialImportReport}
        canImport={true}
        existingOrders={seeded.orders}
        existingAuditByOrderId={seeded.auditByOrderId}
        onImportComplete={noop}
        onClose={noop}
      />,
    );

    expect(html).toContain('Import Work Orders CSV');
    expect(html).toContain('Upload .CSV File');
    expect(html).toContain('Paste Raw CSV');
    expect(html).toContain('accept=".csv,text/csv"');
    expect(html).toContain('Merge into current list');
    expect(html).toContain('Replace entire list');
    expect(html).toContain('Import &amp; Merge CSV');
    expect(html).toContain('View Last Report');
  });

  it('renders ImportModal in report view with exact sample CSV counts, 3 rejected rows, and 5 auto-cleaned warnings', () => {
    const html = renderToStaticMarkup(
      <ImportModal
        initialView="report"
        reportToInspect={seeded.initialImportReport}
        reportTitle="Initial Sample CSV Import Report"
        canImport={true}
        existingOrders={seeded.orders}
        existingAuditByOrderId={seeded.auditByOrderId}
        onImportComplete={noop}
        onClose={noop}
      />,
    );

    expect(html).toContain('Initial Sample CSV Import Report');
    // Summary counters
    expect(html).toContain('Accepted');
    expect(html).toContain('of 10 CSV rows');
    expect(html).toContain('Auto-Cleaned Warnings');
    expect(html).toContain('across 3 orders');
    expect(html).toContain('Rejected Rows (3)');
    expect(html).toContain('Auto-Cleaned Warnings (5)');

    // Rejected rows with row numbers, IDs, and reasons
    expect(html).toContain('Row 7');
    expect(html).toContain('WO-1002');
    expect(html).toContain('Duplicate work order ID');

    expect(html).toContain('Row 8');
    expect(html).toContain('WO-1008');
    expect(html).toContain('assigned technician');

    expect(html).toContain('Row 10');
    expect(html).toContain('WO-1010');
    expect(html).toContain('earlier than created date');

    // Auto-cleaned warnings
    expect(html).toContain('WO-1005');
    expect(html).toContain('Blank priority defaulted to &#x27;Medium&#x27;.');
    expect(html).toContain('WO-1006');
    expect(html).toContain('11/08/2026');
    expect(html).toContain('2026-11-08');

    // Dispatcher sees Import Another CSV action
    expect(html).toContain('Import Another CSV');
  });

  it('hides Import Another CSV button in report view when canImport is false (Technician view)', () => {
    const html = renderToStaticMarkup(
      <ImportModal
        initialView="report"
        reportToInspect={seeded.initialImportReport}
        reportTitle="Initial Sample CSV Import Report"
        canImport={false}
        existingOrders={seeded.orders}
        existingAuditByOrderId={seeded.auditByOrderId}
        onImportComplete={noop}
        onClose={noop}
      />,
    );

    expect(html).toContain('Initial Sample CSV Import Report');
    expect(html).not.toContain('Import Another CSV');
  });

  it('renders ResetConfirmDialog with clear sample dataset reset explanation', () => {
    const html = renderToStaticMarkup(
      <ResetConfirmDialog
        currentOrderCount={9}
        onConfirm={noop}
        onCancel={noop}
      />,
    );

    expect(html).toContain('role="alertdialog"');
    expect(html).toContain('Reset to Sample CSV?');
    expect(html).toContain('9 work orders');
    expect(html).toContain('sample-work-orders.csv');
    expect(html).toContain('Reset to Sample CSV');
  });

  it('renders FilterToolbar with Export Filtered button and serializes only visible filtered/role-scoped rows', () => {
    const techRole: RoleContext = {
      role: 'technician',
      technicianName: 'T. Nguyen',
    };
    const filtered = selectVisibleWorkOrders(
      seeded.orders,
      techRole,
      { ...DEFAULT_FILTER_STATE, town: 'Buhler', dueSort: 'asc' },
      '2026-11-10',
    );

    expect(filtered.map((o) => o.id)).toEqual(['WO-1001', 'WO-1006']);

    const csv = serializeWorkOrdersToCsv(filtered);
    const parsed = parseCsv(csv);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows.map((r) => r.record.id)).toEqual(['WO-1001', 'WO-1006']);
    expect(buildExportFilename('2026-12-05')).toBe(
      'dailyfiber-export-2026-12-05.csv',
    );

    const toolbarHtml = renderToStaticMarkup(
      <FilterToolbar
        filters={{ ...DEFAULT_FILTER_STATE, town: 'Buhler', dueSort: 'asc' }}
        knownTowns={selectKnownTowns(seeded.orders)}
        visibleCount={filtered.length}
        totalScopedCount={3}
        onUpdateFilters={noop}
        onClearFilters={noop}
        onExportCsv={noop}
      />,
    );

    expect(toolbarHtml).toContain('Export Filtered (2)');
  });
});
