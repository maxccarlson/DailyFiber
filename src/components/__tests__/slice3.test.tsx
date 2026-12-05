import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AeroBackdrop, DailyFiberMark } from '../AeroBackdrop';
import { SummaryRibbon } from '../SummaryRibbon';
import { TopBar } from '../TopBar';
import {
  computeSummary,
  selectKnownTechnicians,
  selectRoleScopedWorkOrders,
} from '../../domain/metrics';
import { buildSeededStateFromCsv, FALLBACK_SAMPLE_CSV } from '../../domain/storage';

const noop = () => {};

describe('Slice 3 UI components', () => {
  const seeded = buildSeededStateFromCsv(FALLBACK_SAMPLE_CSV, '2026-11-15T12:00:00');
  const todayIso = '2026-12-05';

  it('renders AeroBackdrop decorative scenery and DailyFiberMark emblem', () => {
    const backdropHtml = renderToStaticMarkup(<AeroBackdrop />);
    expect(backdropHtml).toContain('aria-hidden="true"');
    expect(backdropHtml).toContain('aero-backdrop__svg');
    expect(backdropHtml).toContain('aero-droplet');

    const markHtml = renderToStaticMarkup(<DailyFiberMark className="brand-emblem__svg" />);
    expect(markHtml).toContain('<svg');
    expect(markHtml).toContain('brand-emblem__svg');
  });

  it('renders TopBar in Dispatcher mode with all primary actions and no technician dropdown', () => {
    const knownTechs = selectKnownTechnicians(seeded.orders);
    const html = renderToStaticMarkup(
      <TopBar
        roleContext={{ role: 'dispatcher', technicianName: 'T. Nguyen' }}
        knownTechnicians={knownTechs}
        onRoleChange={noop}
        onTechnicianChange={noop}
        onNewWorkOrder={noop}
        onImportCsv={noop}
        onExportCsv={noop}
        onResetSample={noop}
      />,
    );

    expect(html).toContain('Daily');
    expect(html).toContain('Fiber');
    expect(html).toContain('Dispatcher');
    expect(html).toContain('Technician');
    expect(html).toContain('New Work Order');
    expect(html).toContain('Import CSV');
    expect(html).toContain('Export CSV');
    expect(html).toContain('Reset Sample');
    expect(html).not.toContain('id="technician-select"');
    expect(html).not.toContain('Technician Scope:');
  });

  it('renders TopBar in Technician mode hiding dispatcher-only actions and listing known technicians', () => {
    const knownTechs = [...selectKnownTechnicians(seeded.orders), 'K. Patel'];
    const html = renderToStaticMarkup(
      <TopBar
        roleContext={{ role: 'technician', technicianName: 'D. Ortiz' }}
        knownTechnicians={knownTechs}
        onRoleChange={noop}
        onTechnicianChange={noop}
        onNewWorkOrder={noop}
        onImportCsv={noop}
        onExportCsv={noop}
        onResetSample={noop}
      />,
    );

    expect(html).not.toContain('New Work Order');
    expect(html).not.toContain('Import CSV');
    expect(html).toContain('Export CSV');
    expect(html).toContain('Reset Sample');
    expect(html).toContain('id="technician-select"');
    expect(html).toContain('T. Nguyen');
    expect(html).toContain('D. Ortiz');
    expect(html).toContain('K. Patel');
    expect(html).toContain('Technician Scope:');
  });

  it('renders SummaryRibbon with accurate seeded sample metrics for Dispatcher and Technicians', () => {
    // Dispatcher scope: 7 total, New 1, Scheduled 2, In Progress 2, Completed 1, Cancelled 1, Past Due 5, Avg 2.0 days
    const dispatcherSummary = computeSummary(
      seeded.orders,
      seeded.auditByOrderId,
      todayIso,
    );
    const dispatcherHtml = renderToStaticMarkup(
      <SummaryRibbon
        summary={dispatcherSummary}
        activeStatus="In Progress"
        pastDueOnly={false}
        scopeLabel="All Work Orders"
        onSelectStatus={noop}
        onTogglePastDue={noop}
        onClearQuickFilter={noop}
      />,
    );

    expect(dispatcherHtml).toContain('All Work Orders · 7 orders');
    expect(dispatcherHtml).toContain('New');
    expect(dispatcherHtml).toContain('Scheduled');
    expect(dispatcherHtml).toContain('In Progress');
    expect(dispatcherHtml).toContain('Completed');
    expect(dispatcherHtml).toContain('Cancelled');
    expect(dispatcherHtml).toContain('Past Due');
    expect(dispatcherHtml).toContain('bento-tile--past-due-alert');
    expect(dispatcherHtml).toContain('2.0');
    expect(dispatcherHtml).toContain('days');
    expect(dispatcherHtml).toContain('Filtered');
    expect(dispatcherHtml).toContain('Clear Quick Filter');

    // Technician T. Nguyen scope: 3 orders, 0 completed -> "—" for Avg Days Open
    const nguyenOrders = selectRoleScopedWorkOrders(seeded.orders, {
      role: 'technician',
      technicianName: 'T. Nguyen',
    });
    const nguyenSummary = computeSummary(
      nguyenOrders,
      seeded.auditByOrderId,
      todayIso,
    );
    const nguyenHtml = renderToStaticMarkup(
      <SummaryRibbon
        summary={nguyenSummary}
        activeStatus="All"
        pastDueOnly={true}
        scopeLabel="T. Nguyen"
        onSelectStatus={noop}
        onTogglePastDue={noop}
        onClearQuickFilter={noop}
      />,
    );

    expect(nguyenHtml).toContain('T. Nguyen · 3 orders');
    expect(nguyenHtml).toContain('No completed orders');
    expect(nguyenHtml).toContain('—');
    expect(nguyenHtml).toContain('bento-tile--active');
  });
});
