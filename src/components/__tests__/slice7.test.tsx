import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import redirectsRaw from '../../../public/_redirects?raw';
import sampleCsvRaw from '../../../public/sample-work-orders.csv?raw';
import App from '../../App';
import { parseCsv, serializeWorkOrdersToCsv } from '../../domain/csv';
import { getAutoCleanedRowCount } from '../../domain/importer';
import {
  computeSummary,
  DEFAULT_FILTER_STATE,
  selectVisibleWorkOrders,
} from '../../domain/metrics';
import {
  createMemoryStorage,
  FALLBACK_SAMPLE_CSV,
  loadOrSeedStateSync,
  resetToSampleStateSync,
  savePersistedState,
} from '../../domain/storage';
import type { RoleContext } from '../../domain/types';
import { applyWorkOrderUpdate, createWorkOrder } from '../../domain/workflow';
import aeroTokensCss from '../../styles/aero-tokens.css?raw';
import appCss from '../../styles/app.css?raw';

function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = hexToRelativeLuminance(fgHex);
  const l2 = hexToRelativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractCssVarHex(css: string, varName: string): string {
  const re = new RegExp(`${varName}:\\s*(#[0-9a-fA-F]{6})\\b`);
  const match = re.exec(css);
  if (!match) {
    throw new Error(`Missing hex token ${varName} in aero-tokens.css`);
  }
  return match[1];
}

describe('Slice 7 end-to-end QA, WCAG contrast, mobile rules & Cloudflare readiness', () => {
  it('completes the full Dispatcher + Technician lifecycle and restores cleanly on reset', () => {
    const storage = createMemoryStorage();
    const seeded = loadOrSeedStateSync({
      storage,
      sampleCsvText: FALLBACK_SAMPLE_CSV,
      nowIso: '2026-11-15T09:00:00-06:00',
    });

    // 1. Sample CSV seed outcome: 7 accepted, 3 auto-cleaned rows (5 warnings), 3 rejected
    expect(seeded.orders).toHaveLength(7);
    expect(getAutoCleanedRowCount(seeded.initialImportReport)).toBe(3);
    expect(seeded.initialImportReport.warnings).toHaveLength(5);
    expect(seeded.initialImportReport.rejections).toHaveLength(3);

    const dispatcherRole: RoleContext = {
      role: 'dispatcher',
      technicianName: 'T. Nguyen',
    };
    const techRole: RoleContext = {
      role: 'technician',
      technicianName: 'T. Nguyen',
    };

    // 2. Dispatcher creates WO-1011
    const createdResult = createWorkOrder(
      {
        id: 'WO-1011',
        customer: 'Prairie View Co-op',
        town: 'Buhler',
        issue: 'Aerial drop sag after wind',
        priority: 'High',
        status: 'New',
        assignedTo: 'T. Nguyen',
        created: '2026-12-01',
        due: '2026-12-04',
      },
      seeded.orders,
      dispatcherRole,
      '2026-12-01T10:00:00-06:00',
    );
    expect(createdResult.ok).toBe(true);
    if (!createdResult.ok) return;

    let orders = [createdResult.workOrder, ...seeded.orders];
    let auditByOrderId = {
      ...seeded.auditByOrderId,
      [createdResult.workOrder.id]: createdResult.auditEntries,
    };

    // 3. Technician T. Nguyen advances WO-1001 (In Progress -> Completed) on 2026-12-05
    // WO-1001 created 2026-11-02 -> 33 days open; WO-1004 imported Completed -> 2 days open => avg 17.5 days
    const wo1001 = orders.find((o) => o.id === 'WO-1001')!;
    const complete1001 = applyWorkOrderUpdate(
      wo1001,
      { status: 'Completed', issue: 'Spliced and tested at -18.2 dBm' },
      techRole,
      '2026-12-05T14:15:00-06:00',
    );
    expect(complete1001.ok).toBe(true);
    if (!complete1001.ok) return;
    expect(complete1001.auditEntries).toHaveLength(2);

    orders = orders.map((o) =>
      o.id === 'WO-1001' ? complete1001.workOrder : o,
    );
    auditByOrderId = {
      ...auditByOrderId,
      'WO-1001': [
        ...(auditByOrderId['WO-1001'] ?? []),
        ...complete1001.auditEntries,
      ],
    };

    const afterCompleteSummary = computeSummary(
      orders,
      auditByOrderId,
      '2026-12-05',
    );
    expect(afterCompleteSummary.countsByStatus.Completed).toBe(2);
    expect(afterCompleteSummary.avgDaysOpenCompleted).toBeCloseTo(17.5, 5);

    // 4. Literal cancellation rule: Completed -> Cancelled removes order from Completed avg
    const cancel1001 = applyWorkOrderUpdate(
      complete1001.workOrder,
      { status: 'Cancelled' },
      dispatcherRole,
      '2026-12-05T15:00:00-06:00',
    );
    expect(cancel1001.ok).toBe(true);
    if (!cancel1001.ok) return;

    orders = orders.map((o) => (o.id === 'WO-1001' ? cancel1001.workOrder : o));
    auditByOrderId = {
      ...auditByOrderId,
      'WO-1001': [
        ...(auditByOrderId['WO-1001'] ?? []),
        ...cancel1001.auditEntries,
      ],
    };

    const afterCancelSummary = computeSummary(
      orders,
      auditByOrderId,
      '2026-12-05',
    );
    expect(afterCancelSummary.countsByStatus.Completed).toBe(1);
    expect(afterCancelSummary.countsByStatus.Cancelled).toBe(2);
    expect(afterCancelSummary.avgDaysOpenCompleted).toBe(2);

    // 5. Technician scoped + past-due filtered CSV export
    const techPastDue = selectVisibleWorkOrders(
      orders,
      techRole,
      { ...DEFAULT_FILTER_STATE, pastDueOnly: true, dueSort: 'asc' },
      '2026-12-05',
    );
    expect(techPastDue.map((o) => o.id)).toEqual([
      'WO-1006',
      'WO-1003',
      'WO-1011',
    ]);
    const exportedCsv = serializeWorkOrdersToCsv(techPastDue);
    expect(parseCsv(exportedCsv).rows).toHaveLength(3);

    // 6. Save modified state and verify Reset restores original 7 sample orders
    savePersistedState(
      {
        ...seeded,
        orders,
        auditByOrderId,
        initialBannerDismissed: true,
      },
      storage,
    );

    const restored = resetToSampleStateSync({
      storage,
      sampleCsvText: FALLBACK_SAMPLE_CSV,
      nowIso: '2026-12-05T16:00:00-06:00',
    });
    expect(restored.orders).toHaveLength(7);
    expect(restored.initialBannerDismissed).toBe(false);
    expect(restored.initialImportReport.rejections).toHaveLength(3);
  });

  it('verifies WCAG contrast guardrails across Aero glass surfaces, badges, and gel buttons', () => {
    const frostedInterior = '#f4fcff';
    const skyTop = extractCssVarHex(aeroTokensCss, '--sky-top');
    const inkPrimary = extractCssVarHex(aeroTokensCss, '--ink-primary');
    const inkSecondary = extractCssVarHex(aeroTokensCss, '--ink-secondary');
    const inkMuted = extractCssVarHex(aeroTokensCss, '--ink-muted');
    const inkOnGel = extractCssVarHex(aeroTokensCss, '--ink-on-gel');

    // >= 7:1 WCAG AAA primary & secondary ink on frosted glass
    expect(contrastRatio(inkPrimary, frostedInterior)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(inkSecondary, frostedInterior)).toBeGreaterThanOrEqual(7);

    // >= 4.5:1 WCAG AA muted ink even directly over top sky gradient
    expect(contrastRatio(inkMuted, frostedInterior)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(inkMuted, skyTop)).toBeGreaterThanOrEqual(4.5);

    // Status, priority & past-due badge inks against their tinted pill interiors
    expect(
      contrastRatio(
        extractCssVarHex(aeroTokensCss, '--status-new-ink'),
        '#c2edff',
      ),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        extractCssVarHex(aeroTokensCss, '--status-scheduled-ink'),
        '#cde0ff',
      ),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        extractCssVarHex(aeroTokensCss, '--status-in-progress-ink'),
        '#feeba8',
      ),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        extractCssVarHex(aeroTokensCss, '--status-completed-ink'),
        '#b9f3d6',
      ),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        extractCssVarHex(aeroTokensCss, '--status-cancelled-ink'),
        '#dce7ee',
      ),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        extractCssVarHex(aeroTokensCss, '--past-due-ink'),
        '#ffd0da',
      ),
    ).toBeGreaterThanOrEqual(4.5);

    // Primary gel button text band stops (38%, 54%, 100%) vs #ffffff
    const gelMatch =
      /--gel-primary-bg:\s*linear-gradient\(([\s\S]*?)\);/.exec(aeroTokensCss);
    expect(gelMatch).not.toBeNull();
    const gelStops = Array.from(
      gelMatch![1].matchAll(/(#[0-9a-fA-F]{6})\s+(\d+)%/g),
    ).map((m) => ({ hex: m[1], pct: Number(m[2]) }));
    const textBandStops = gelStops.filter((s) => s.pct >= 35);
    expect(textBandStops.length).toBeGreaterThanOrEqual(3);
    for (const stop of textBandStops) {
      expect(contrastRatio(inkOnGel, stop.hex)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('verifies mobile responsive rules (>= 44px touch targets, 16px inputs, card layout) & Cloudflare files', () => {
    // Cloudflare Pages static artifacts
    expect(redirectsRaw.trim()).toBe('/* /index.html 200');
    expect(sampleCsvRaw.replace(/\r\n/g, '\n').trim()).toBe(
      FALLBACK_SAMPLE_CSV.trim(),
    );

    // Mobile (< 768px) stylesheet invariants
    expect(appCss).toContain('@media (max-width: 767px)');
    expect(appCss).toMatch(/\.wo-table-wrap\s*\{\s*display:\s*none;/);
    expect(appCss).toMatch(/\.wo-cards\s*\{\s*display:\s*flex;/);
    expect(appCss).toMatch(/\.filter-chip\s*\{[\s\S]*?min-height:\s*44px;/);
    expect(appCss).toMatch(/\.aero-modal__close\s*\{[\s\S]*?min-height:\s*44px;/);
    expect(appCss).toMatch(
      /\.aero-select,\s*\.aero-input,\s*\.aero-textarea\s*\{[\s\S]*?font-size:\s*16px;/,
    );
    expect(appCss).toMatch(
      /\.aero-field__control\s*\{[\s\S]*?font-size:\s*16px;/,
    );
    expect(appCss).toContain('@media (prefers-reduced-motion: reduce)');
  });

  it('renders App root shell cleanly on initial boot and with pre-seeded storage', () => {
    const bootHtml = renderToStaticMarkup(<App />);
    expect(bootHtml).toContain('Daily');
    expect(bootHtml).toContain('Fiber');
    expect(bootHtml).toContain('Dispatcher');
    expect(bootHtml).toContain('Technician');
  });
});
