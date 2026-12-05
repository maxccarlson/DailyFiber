import { useEffect, useId, useMemo, useState } from 'react';
import { AeroBackdrop } from './components/AeroBackdrop';
import { AuditDrawer } from './components/AuditDrawer';
import { FilterToolbar } from './components/FilterToolbar';
import { ImportModal } from './components/ImportModal';
import { SummaryRibbon } from './components/SummaryRibbon';
import { TopBar } from './components/TopBar';
import { WorkOrderList } from './components/WorkOrderList';
import { WorkOrderModal } from './components/WorkOrderModal';
import {
  buildExportFilename,
  serializeWorkOrdersToCsv,
} from './domain/csv';
import {
  getAutoCleanedRowCount,
  type ImportCsvResult,
} from './domain/importer';
import {
  computeSummary,
  countActiveFilters,
  DEFAULT_FILTER_STATE,
  DEFAULT_KNOWN_TECHNICIANS,
  getTodayIso,
  selectKnownTechnicians,
  selectKnownTowns,
  selectRoleScopedWorkOrders,
  selectVisibleWorkOrders,
} from './domain/metrics';
import {
  loadOrSeedState,
  loadPersistedState,
  resetToSampleState,
  savePersistedState,
  type PersistedAppState,
} from './domain/storage';
import type {
  FilterState,
  ImportReport,
  RoleContext,
  ViewRole,
  WorkOrder,
  WorkOrderStatus,
} from './domain/types';
import {
  applyWorkOrderUpdate,
  canCreateWorkOrder,
  canEditWorkOrder,
  type WorkflowResult,
} from './domain/workflow';

type ModalState =
  | { mode: 'create' }
  | { mode: 'edit'; orderId: string }
  | null;

type ImportDialogState =
  | { view: 'studio' }
  | { view: 'report'; report: ImportReport; title: string }
  | null;

export interface ResetConfirmDialogProps {
  currentOrderCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ResetConfirmDialog({
  currentOrderCount,
  onConfirm,
  onCancel,
}: ResetConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return (
    <div
      className="aero-overlay"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        className="aero-glass-panel aero-modal aero-modal--compact"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="aero-sheet-handle" aria-hidden="true" />

        <div className="aero-modal__header">
          <div className="aero-modal__title-block">
            <span className="aero-modal__eyebrow">Confirm Workspace Reset</span>
            <h2 id={titleId} className="aero-modal__title">
              Reset to Sample CSV?
            </h2>
          </div>
          <button
            type="button"
            className="aero-btn aero-btn--subtle aero-btn--sm aero-modal__close"
            onClick={onCancel}
            aria-label="Cancel reset"
          >
            ✕
          </button>
        </div>

        <div className="aero-modal__body">
          <p id={descId} className="reset-dialog__copy">
            This will clear your current{' '}
            <strong>
              {currentOrderCount}{' '}
              {currentOrderCount === 1 ? 'work order' : 'work orders'}
            </strong>{' '}
            and local audit history, restoring the original 10-row{' '}
            <code>sample-work-orders.csv</code> dataset (7 orders loaded, 3
            auto-cleaned, 3 rows rejected) and its initial import report.
          </p>
        </div>

        <div className="aero-modal__footer">
          <button
            type="button"
            className="aero-btn aero-btn--glass"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="aero-btn aero-btn--danger"
            onClick={onConfirm}
          >
            Reset to Sample CSV
          </button>
        </div>
      </div>
    </div>
  );
}

function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function App() {
  const [appState, setAppState] = useState<PersistedAppState | null>(() =>
    loadPersistedState(),
  );
  const [roleContext, setRoleContext] = useState<RoleContext>({
    role: 'dispatcher',
    technicianName: DEFAULT_KNOWN_TECHNICIANS[0],
  });
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTER_STATE);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [modalState, setModalState] = useState<ModalState>(null);
  const [auditOrderId, setAuditOrderId] = useState<string | null>(null);
  const [importDialog, setImportDialog] = useState<ImportDialogState>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  useEffect(() => {
    if (appState !== null) {
      return;
    }

    let cancelled = false;
    void loadOrSeedState({ baseUrl: import.meta.env.BASE_URL }).then(
      (seeded) => {
        if (!cancelled) {
          setAppState(seeded);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [appState]);

  const todayIso = getTodayIso();
  const orders = appState?.orders ?? [];
  const auditByOrderId = appState?.auditByOrderId ?? {};

  const knownTechnicians = useMemo(
    () => selectKnownTechnicians(orders),
    [orders],
  );

  const effectiveRoleContext = useMemo<RoleContext>(() => {
    if (roleContext.role === 'dispatcher') {
      return roleContext;
    }
    const validTech = knownTechnicians.includes(roleContext.technicianName)
      ? roleContext.technicianName
      : (knownTechnicians[0] ?? DEFAULT_KNOWN_TECHNICIANS[0]);

    return {
      role: 'technician',
      technicianName: validTech,
    };
  }, [roleContext, knownTechnicians]);

  const roleScopedOrders = useMemo(
    () => selectRoleScopedWorkOrders(orders, effectiveRoleContext),
    [orders, effectiveRoleContext],
  );

  const summary = useMemo(
    () => computeSummary(roleScopedOrders, auditByOrderId, todayIso),
    [roleScopedOrders, auditByOrderId, todayIso],
  );

  const visibleOrders = useMemo(
    () =>
      selectVisibleWorkOrders(orders, effectiveRoleContext, filters, todayIso),
    [orders, effectiveRoleContext, filters, todayIso],
  );

  const knownTowns = useMemo(
    () => selectKnownTowns(roleScopedOrders),
    [roleScopedOrders],
  );

  const allKnownTowns = useMemo(() => selectKnownTowns(orders), [orders]);

  const activeEditOrder = useMemo(() => {
    if (modalState?.mode !== 'edit') {
      return undefined;
    }
    const found = orders.find((item) => item.id === modalState.orderId);
    if (!found || !canEditWorkOrder(found, effectiveRoleContext)) {
      return undefined;
    }
    return found;
  }, [modalState, orders, effectiveRoleContext]);

  const activeAuditOrder = useMemo(() => {
    if (auditOrderId === null) {
      return undefined;
    }
    return roleScopedOrders.find((item) => item.id === auditOrderId);
  }, [auditOrderId, roleScopedOrders]);

  const hasActiveFilters = countActiveFilters(filters) > 0;

  const scopeLabel =
    effectiveRoleContext.role === 'dispatcher'
      ? 'All Work Orders'
      : effectiveRoleContext.technicianName;

  const handleRoleChange = (role: ViewRole) => {
    setRoleContext((prev) => ({
      role,
      technicianName:
        prev.technicianName ||
        knownTechnicians[0] ||
        DEFAULT_KNOWN_TECHNICIANS[0],
    }));
    if (role === 'technician') {
      setModalState((prev) => (prev?.mode === 'create' ? null : prev));
      setImportDialog((prev) => (prev?.view === 'studio' ? null : prev));
    }
  };

  const handleTechnicianChange = (technicianName: string) => {
    setRoleContext({
      role: 'technician',
      technicianName,
    });
  };

  const handleSelectStatus = (status: WorkOrderStatus | 'All') => {
    setFilters((prev) => ({
      ...prev,
      status,
      pastDueOnly: false,
    }));
  };

  const handleTogglePastDue = () => {
    setFilters((prev) => {
      const nextPastDue = !prev.pastDueOnly;
      const incompatibleStatus =
        prev.status === 'Completed' || prev.status === 'Cancelled';
      return {
        ...prev,
        pastDueOnly: nextPastDue,
        status: nextPastDue && incompatibleStatus ? 'All' : prev.status,
      };
    });
  };

  const handleClearQuickFilter = () => {
    setFilters((prev) => ({
      ...prev,
      status: 'All',
      pastDueOnly: false,
    }));
  };

  const handleUpdateFilters = (patch: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleClearAllFilters = () => {
    setFilters(DEFAULT_FILTER_STATE);
  };

  const handleAdvanceStatus = (
    order: WorkOrder,
    nextStatus: WorkOrderStatus,
  ) => {
    if (!appState) {
      return;
    }

    const result = applyWorkOrderUpdate(
      order,
      { status: nextStatus },
      effectiveRoleContext,
    );

    if (!result.ok) {
      setStatusNotice(result.error);
      return;
    }

    const existingAudit = appState.auditByOrderId[order.id] ?? [];
    const nextState: PersistedAppState = {
      ...appState,
      orders: appState.orders.map((item) =>
        item.id === order.id ? result.workOrder : item,
      ),
      auditByOrderId: {
        ...appState.auditByOrderId,
        [order.id]: [...existingAudit, ...result.auditEntries],
      },
    };

    setAppState(nextState);
    savePersistedState(nextState);
    setStatusNotice(
      `${order.id} updated: ${order.status} → ${result.workOrder.status}.`,
    );
  };

  const handleOpenCreateModal = () => {
    if (!canCreateWorkOrder(effectiveRoleContext)) {
      setStatusNotice('Only Dispatchers can create new work orders.');
      return;
    }
    setAuditOrderId(null);
    setModalState({ mode: 'create' });
  };

  const handleOpenEditModal = (order: WorkOrder) => {
    if (!canEditWorkOrder(order, effectiveRoleContext)) {
      setStatusNotice('Technicians can only edit work orders assigned to them.');
      return;
    }
    setAuditOrderId(null);
    setModalState({ mode: 'edit', orderId: order.id });
  };

  const handleOpenAuditDrawer = (order: WorkOrder) => {
    setModalState(null);
    setAuditOrderId(order.id);
  };

  const handleModalSubmitSuccess = (
    result: Extract<WorkflowResult, { ok: true }>,
  ) => {
    if (!appState || !modalState) {
      return;
    }

    if (modalState.mode === 'create') {
      const nextState: PersistedAppState = {
        ...appState,
        orders: [result.workOrder, ...appState.orders],
        auditByOrderId: {
          ...appState.auditByOrderId,
          [result.workOrder.id]: [
            ...(appState.auditByOrderId[result.workOrder.id] ?? []),
            ...result.auditEntries,
          ],
        },
      };
      setAppState(nextState);
      savePersistedState(nextState);
      setModalState(null);
      setStatusNotice(
        `Created ${result.workOrder.id} for ${result.workOrder.customer} (${result.workOrder.town}).`,
      );
      return;
    }

    if (result.auditEntries.length === 0) {
      setModalState(null);
      setStatusNotice(`No changes made to ${result.workOrder.id}.`);
      return;
    }

    const existingAudit = appState.auditByOrderId[result.workOrder.id] ?? [];
    const nextState: PersistedAppState = {
      ...appState,
      orders: appState.orders.map((item) =>
        item.id === result.workOrder.id ? result.workOrder : item,
      ),
      auditByOrderId: {
        ...appState.auditByOrderId,
        [result.workOrder.id]: [...existingAudit, ...result.auditEntries],
      },
    };

    setAppState(nextState);
    savePersistedState(nextState);
    setModalState(null);
    setStatusNotice(
      `Saved ${result.auditEntries.length} ${
        result.auditEntries.length === 1 ? 'change' : 'changes'
      } to ${result.workOrder.id}.`,
    );
  };

  const handleOpenImportStudio = () => {
    if (!canCreateWorkOrder(effectiveRoleContext)) {
      setStatusNotice('Only Dispatchers can import CSV files.');
      return;
    }
    setModalState(null);
    setAuditOrderId(null);
    setImportDialog({ view: 'studio' });
  };

  const handleInspectInitialReport = () => {
    if (!appState?.initialImportReport) {
      return;
    }
    setModalState(null);
    setAuditOrderId(null);
    setImportDialog({
      view: 'report',
      report: appState.initialImportReport,
      title: 'Initial Sample CSV Import Report',
    });
  };

  const handleSetInitialBannerDismissed = (dismissed: boolean) => {
    if (!appState) {
      return;
    }
    const nextState: PersistedAppState = {
      ...appState,
      initialBannerDismissed: dismissed,
    };
    setAppState(nextState);
    savePersistedState(nextState);
  };

  const handleImportComplete = (result: ImportCsvResult) => {
    if (!appState) {
      return;
    }

    const preserveOnEmptyReplace =
      result.report.mode === 'replace' &&
      result.report.acceptedCount === 0 &&
      result.report.rejections.length > 0;

    const nextState: PersistedAppState = {
      ...appState,
      orders: preserveOnEmptyReplace ? appState.orders : result.orders,
      auditByOrderId: preserveOnEmptyReplace
        ? appState.auditByOrderId
        : result.auditByOrderId,
      lastImportReport: result.report,
    };

    setAppState(nextState);
    savePersistedState(nextState);

    const cleanedCount = getAutoCleanedRowCount(result.report);
    const modeVerb = result.report.mode === 'merge' ? 'merged' : 'imported';
    setStatusNotice(
      `CSV import complete: ${result.report.acceptedCount} ${
        result.report.acceptedCount === 1 ? 'order' : 'orders'
      } ${modeVerb} (${cleanedCount} auto-cleaned), ${
        result.report.rejections.length
      } ${result.report.rejections.length === 1 ? 'row' : 'rows'} rejected.`,
    );
  };

  const handleExportCsv = () => {
    const csvContent = serializeWorkOrdersToCsv(visibleOrders);
    const filename = buildExportFilename(todayIso);
    triggerCsvDownload(csvContent, filename);
    setStatusNotice(
      `Exported ${visibleOrders.length} visible ${
        visibleOrders.length === 1 ? 'order' : 'orders'
      } to ${filename}.`,
    );
  };

  const handleRequestResetSample = () => {
    setModalState(null);
    setAuditOrderId(null);
    setImportDialog(null);
    setResetConfirmOpen(true);
  };

  const handleConfirmResetSample = () => {
    setResetConfirmOpen(false);
    void resetToSampleState({ baseUrl: import.meta.env.BASE_URL }).then(
      (restored) => {
        setAppState(restored);
        setFilters(DEFAULT_FILTER_STATE);
        setModalState(null);
        setAuditOrderId(null);
        setImportDialog(null);
        const cleanedCount = getAutoCleanedRowCount(
          restored.initialImportReport,
        );
        setStatusNotice(
          `Sample CSV restored: ${restored.initialImportReport.acceptedCount} orders loaded (${cleanedCount} auto-cleaned), ${restored.initialImportReport.rejections.length} rows rejected.`,
        );
      },
    );
  };

  const initialReport = appState?.initialImportReport;
  const initialAutoCleanedCount = initialReport
    ? getAutoCleanedRowCount(initialReport)
    : 0;
  const activeFilterSummary = filters.pastDueOnly
    ? 'Past Due Only'
    : filters.status !== 'All'
      ? `Status: ${filters.status}`
      : 'All statuses';

  return (
    <>
      <AeroBackdrop />
      <div className="app-root">
        <div className="app-shell">
          <TopBar
            roleContext={effectiveRoleContext}
            knownTechnicians={knownTechnicians}
            onRoleChange={handleRoleChange}
            onTechnicianChange={handleTechnicianChange}
            onNewWorkOrder={handleOpenCreateModal}
            onImportCsv={handleOpenImportStudio}
            onExportCsv={handleExportCsv}
            onResetSample={handleRequestResetSample}
          />

          {statusNotice && (
            <div className="aero-toast" role="status" aria-live="polite">
              <span>{statusNotice}</span>
              <button
                type="button"
                className="aero-btn aero-btn--subtle aero-btn--sm"
                onClick={() => setStatusNotice(null)}
              >
                Dismiss
              </button>
            </div>
          )}

          {appState === null ? (
            <main className="aero-glass-panel workspace-stage">
              <p className="workspace-stage__subtitle">
                Loading field operations workspace and seeding sample work
                orders…
              </p>
            </main>
          ) : (
            <>
              {initialReport &&
                (!appState.initialBannerDismissed ? (
                  <div className="aero-glass-panel import-pill" role="status">
                    <div className="import-pill__content">
                      <span className="import-pill__dot" aria-hidden="true" />
                      <span>
                        <strong>Sample CSV loaded:</strong>{' '}
                        {initialReport.acceptedCount} orders imported (
                        {initialAutoCleanedCount} auto-cleaned),{' '}
                        {initialReport.rejections.length} rows rejected
                      </span>
                    </div>
                    <div className="import-pill__actions">
                      <button
                        type="button"
                        className="aero-btn aero-btn--glass aero-btn--sm"
                        onClick={handleInspectInitialReport}
                      >
                        Inspect Report
                      </button>
                      <button
                        type="button"
                        className="aero-btn aero-btn--subtle aero-btn--sm"
                        onClick={() => handleSetInitialBannerDismissed(true)}
                        aria-label="Dismiss initial sample import summary"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="import-pill-reopen">
                    <button
                      type="button"
                      className="aero-btn aero-btn--subtle aero-btn--sm"
                      onClick={handleInspectInitialReport}
                    >
                      <span className="import-pill__dot" aria-hidden="true" />
                      <span>
                        Initial Sample Report ({initialReport.acceptedCount}{' '}
                        loaded · {initialReport.rejections.length} rejected)
                      </span>
                    </button>
                    <button
                      type="button"
                      className="aero-btn aero-btn--subtle aero-btn--sm"
                      onClick={() => handleSetInitialBannerDismissed(false)}
                    >
                      Show Summary Banner
                    </button>
                  </div>
                ))}

              <SummaryRibbon
                summary={summary}
                activeStatus={filters.status}
                pastDueOnly={filters.pastDueOnly}
                scopeLabel={scopeLabel}
                onSelectStatus={handleSelectStatus}
                onTogglePastDue={handleTogglePastDue}
                onClearQuickFilter={handleClearQuickFilter}
              />

              <main
                className="aero-glass-panel workspace-stage"
                aria-label="Work orders workspace"
              >
                <div className="workspace-stage__header">
                  <div>
                    <h2 className="workspace-stage__title">
                      Work Order Queue · {visibleOrders.length} of{' '}
                      {roleScopedOrders.length} matching
                    </h2>
                    <p className="workspace-stage__subtitle">
                      Active view: {scopeLabel} · Quick filter:{' '}
                      {activeFilterSummary}
                    </p>
                  </div>

                  <div className="workspace-stage__chips">
                    <span className="status-pill status-pill--new">
                      <span className="status-orb status-orb--new" />
                      New: {summary.countsByStatus.New}
                    </span>
                    <span className="status-pill status-pill--scheduled">
                      <span className="status-orb status-orb--scheduled" />
                      Scheduled: {summary.countsByStatus.Scheduled}
                    </span>
                    <span className="status-pill status-pill--in-progress">
                      <span className="status-orb status-orb--in-progress" />
                      In Progress: {summary.countsByStatus['In Progress']}
                    </span>
                    {summary.pastDueCount > 0 && (
                      <span className="past-due-badge">
                        <span className="status-orb status-orb--past-due" />
                        {summary.pastDueCount} Past Due
                      </span>
                    )}
                  </div>
                </div>

                <FilterToolbar
                  filters={filters}
                  knownTowns={knownTowns}
                  visibleCount={visibleOrders.length}
                  totalScopedCount={roleScopedOrders.length}
                  onUpdateFilters={handleUpdateFilters}
                  onClearFilters={handleClearAllFilters}
                  onExportCsv={handleExportCsv}
                />

                <WorkOrderList
                  orders={visibleOrders}
                  totalScopedCount={roleScopedOrders.length}
                  auditByOrderId={auditByOrderId}
                  roleContext={effectiveRoleContext}
                  todayIso={todayIso}
                  hasActiveFilters={hasActiveFilters}
                  onAdvanceStatus={handleAdvanceStatus}
                  onEditOrder={handleOpenEditModal}
                  onOpenAudit={handleOpenAuditDrawer}
                  onClearFilters={handleClearAllFilters}
                />
              </main>
            </>
          )}
        </div>
      </div>

      {modalState?.mode === 'create' && canCreateWorkOrder(effectiveRoleContext) && (
        <WorkOrderModal
          key="create-work-order"
          mode="create"
          existingOrders={orders}
          roleContext={effectiveRoleContext}
          knownTowns={allKnownTowns}
          knownTechnicians={knownTechnicians}
          todayIso={todayIso}
          onSubmitSuccess={handleModalSubmitSuccess}
          onClose={() => setModalState(null)}
        />
      )}

      {modalState?.mode === 'edit' && activeEditOrder && (
        <WorkOrderModal
          key={`edit-${activeEditOrder.id}`}
          mode="edit"
          order={activeEditOrder}
          existingOrders={orders}
          roleContext={effectiveRoleContext}
          knownTowns={allKnownTowns}
          knownTechnicians={knownTechnicians}
          todayIso={todayIso}
          onSubmitSuccess={handleModalSubmitSuccess}
          onClose={() => setModalState(null)}
        />
      )}

      {activeAuditOrder && (
        <AuditDrawer
          order={activeAuditOrder}
          entries={auditByOrderId[activeAuditOrder.id] ?? []}
          roleContext={effectiveRoleContext}
          todayIso={todayIso}
          onEditOrder={handleOpenEditModal}
          onClose={() => setAuditOrderId(null)}
        />
      )}

      {importDialog && (
        <ImportModal
          key={
            importDialog.view === 'studio'
              ? 'import-studio'
              : `import-report-${importDialog.report.importedAt}`
          }
          initialView={importDialog.view}
          reportToInspect={
            importDialog.view === 'report'
              ? importDialog.report
              : (appState?.lastImportReport ?? null)
          }
          reportTitle={
            importDialog.view === 'report'
              ? importDialog.title
              : 'CSV Import Diagnostic Report'
          }
          canImport={canCreateWorkOrder(effectiveRoleContext)}
          existingOrders={orders}
          existingAuditByOrderId={auditByOrderId}
          onImportComplete={handleImportComplete}
          onClose={() => setImportDialog(null)}
        />
      )}

      {resetConfirmOpen && (
        <ResetConfirmDialog
          currentOrderCount={orders.length}
          onConfirm={handleConfirmResetSample}
          onCancel={() => setResetConfirmOpen(false)}
        />
      )}
    </>
  );
}
