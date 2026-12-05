import { useEffect, useMemo, useState } from 'react';
import { AeroBackdrop } from './components/AeroBackdrop';
import { AuditDrawer } from './components/AuditDrawer';
import { FilterToolbar } from './components/FilterToolbar';
import { SummaryRibbon } from './components/SummaryRibbon';
import { TopBar } from './components/TopBar';
import { WorkOrderList } from './components/WorkOrderList';
import { WorkOrderModal } from './components/WorkOrderModal';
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

  const handleResetSample = () => {
    void resetToSampleState({ baseUrl: import.meta.env.BASE_URL }).then(
      (restored) => {
        setAppState(restored);
        setFilters(DEFAULT_FILTER_STATE);
        setModalState(null);
        setAuditOrderId(null);
        setStatusNotice(
          `Sample CSV restored: ${restored.initialImportReport.acceptedCount} orders loaded (${restored.initialImportReport.warnings.length} auto-cleaned), ${restored.initialImportReport.rejections.length} rows rejected.`,
        );
      },
    );
  };

  const initialReport = appState?.initialImportReport;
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
            onImportCsv={() =>
              setStatusNotice(
                'CSV Import Studio & diagnostic report modal will be connected in Slice 6.',
              )
            }
            onExportCsv={() =>
              setStatusNotice(
                `Filtered CSV export (${visibleOrders.length} visible ${
                  visibleOrders.length === 1 ? 'order' : 'orders'
                }) will be connected in Slice 6.`,
              )
            }
            onResetSample={handleResetSample}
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
              {initialReport && !appState.initialBannerDismissed && (
                <div className="aero-glass-panel import-pill" role="status">
                  <div className="import-pill__content">
                    <span className="import-pill__dot" aria-hidden="true" />
                    <span>
                      <strong>Sample CSV seeded:</strong>{' '}
                      {initialReport.acceptedCount} orders loaded (
                      {initialReport.warnings.length} auto-cleaned),{' '}
                      {initialReport.rejections.length} rows rejected
                    </span>
                  </div>
                  <span className="summary-scope-pill">
                    Reference date: {todayIso}
                  </span>
                </div>
              )}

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
    </>
  );
}
