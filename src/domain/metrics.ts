import { isValidIsoCalendarDate } from './importer';
import {
  WORK_ORDER_STATUSES,
  type AuditEntry,
  type FilterState,
  type RoleContext,
  type WorkOrder,
  type WorkOrderStatus,
  type WorkOrderSummary,
} from './types';

export const DEFAULT_KNOWN_TECHNICIANS = ['T. Nguyen', 'D. Ortiz'] as const;

export const DEFAULT_FILTER_STATE: FilterState = {
  search: '',
  status: 'All',
  town: '',
  priority: 'All',
  pastDueOnly: false,
  dueSort: 'none',
};

const MS_PER_UTC_DAY = 86_400_000;

/**
 * Returns the local calendar date formatted as ISO `YYYY-MM-DD`.
 */
export function getTodayIso(now: Date = new Date()): string {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isoDateToUtcEpochMs(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Computes exact integer calendar days from `startIso` (`YYYY-MM-DD`) to `endIso` (`YYYY-MM-DD`),
 * unaffected by Daylight Saving Time transitions.
 */
export function diffCalendarDays(startIso: string, endIso: string): number {
  return Math.round(
    (isoDateToUtcEpochMs(endIso) - isoDateToUtcEpochMs(startIso)) /
      MS_PER_UTC_DAY,
  );
}

/**
 * Extracts a `YYYY-MM-DD` calendar date from an ISO-8601 timestamp or date string.
 */
export function extractIsoCalendarDate(timestampOrDate: string): string | null {
  const trimmed = timestampOrDate.trim();
  const leadingDate = trimmed.slice(0, 10);
  if (isValidIsoCalendarDate(leadingDate)) {
    return leadingDate;
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) {
    return null;
  }
  return getTodayIso(new Date(parsedMs));
}

/**
 * A work order is past due when `due < todayIso` and its status is neither `Completed` nor `Cancelled`.
 */
export function isPastDue(
  order: WorkOrder,
  todayIso: string = getTodayIso(),
): boolean {
  return (
    order.due < todayIso &&
    order.status !== 'Completed' &&
    order.status !== 'Cancelled'
  );
}

/**
 * Returns positive calendar days overdue when `isPastDue(order, todayIso)` is true, otherwise `0`.
 */
export function getDaysOverdue(
  order: WorkOrder,
  todayIso: string = getTodayIso(),
): number {
  if (!isPastDue(order, todayIso)) {
    return 0;
  }
  return Math.max(0, diffCalendarDays(order.due, todayIso));
}

/**
 * Computes days open for a `Completed` order:
 * - Uses `(latest 'Completed' status-transition audit date - created)` when completed in-app.
 * - Falls back to `(due - created)` for orders imported already in `Completed` status.
 */
export function getOrderDaysOpenCompleted(
  order: WorkOrder,
  auditEntries: readonly AuditEntry[] = [],
): number {
  let latestCompletedEntry: AuditEntry | undefined;
  let latestTimestampMs = Number.NEGATIVE_INFINITY;

  for (const entry of auditEntries) {
    if (entry.field === 'status' && entry.newValue === 'Completed') {
      const parsedMs = Date.parse(entry.changedAt);
      const comparableMs = Number.isNaN(parsedMs)
        ? latestTimestampMs
        : parsedMs;
      if (
        latestCompletedEntry === undefined ||
        comparableMs >= latestTimestampMs
      ) {
        latestCompletedEntry = entry;
        latestTimestampMs = comparableMs;
      }
    }
  }

  if (latestCompletedEntry) {
    const completedDate = extractIsoCalendarDate(latestCompletedEntry.changedAt);
    if (completedDate !== null) {
      return Math.max(0, diffCalendarDays(order.created, completedDate));
    }
  }

  return Math.max(0, diffCalendarDays(order.created, order.due));
}

/**
 * Computes summary counts by status, past-due count, and average days open across
 * orders currently in `Completed` status.
 */
export function computeSummary(
  orders: readonly WorkOrder[],
  auditByOrderId: Readonly<Record<string, readonly AuditEntry[]>>,
  todayIso: string = getTodayIso(),
): WorkOrderSummary {
  const countsByStatus: Record<WorkOrderStatus, number> = {
    New: 0,
    Scheduled: 0,
    'In Progress': 0,
    Completed: 0,
    Cancelled: 0,
  };

  for (const status of WORK_ORDER_STATUSES) {
    countsByStatus[status] = 0;
  }

  let pastDueCount = 0;
  let completedCount = 0;
  let totalCompletedDaysOpen = 0;

  for (const order of orders) {
    countsByStatus[order.status] += 1;

    if (isPastDue(order, todayIso)) {
      pastDueCount += 1;
    }

    if (order.status === 'Completed') {
      completedCount += 1;
      const entries = auditByOrderId[order.id] ?? [];
      totalCompletedDaysOpen += getOrderDaysOpenCompleted(order, entries);
    }
  }

  const avgDaysOpenCompleted =
    completedCount > 0 ? totalCompletedDaysOpen / completedCount : null;

  return {
    total: orders.length,
    countsByStatus,
    pastDueCount,
    avgDaysOpenCompleted,
  };
}

/**
 * Scopes work orders to the active role view:
 * - `dispatcher`: all work orders
 * - `technician`: strictly orders assigned to `roleContext.technicianName`
 */
export function selectRoleScopedWorkOrders(
  orders: readonly WorkOrder[],
  roleContext: RoleContext,
): WorkOrder[] {
  if (roleContext.role === 'dispatcher') {
    return [...orders];
  }

  const techName = roleContext.technicianName.trim();
  if (techName === '') {
    return [];
  }

  return orders.filter((order) => order.assignedTo.trim() === techName);
}

/**
 * Selects visible work orders after applying role scoping, case-insensitive text search,
 * status/town/priority/past-due filters, and due-date sorting.
 */
export function selectVisibleWorkOrders(
  orders: readonly WorkOrder[],
  roleContext: RoleContext,
  filters: FilterState,
  todayIso: string = getTodayIso(),
): WorkOrder[] {
  const scoped = selectRoleScopedWorkOrders(orders, roleContext);
  const query = filters.search.trim().toLowerCase();
  const normalizedTownFilter = filters.town.trim().toLowerCase();
  const hasTownFilter =
    normalizedTownFilter !== '' && normalizedTownFilter !== 'all';

  const filtered = scoped.filter((order) => {
    if (filters.status !== 'All' && order.status !== filters.status) {
      return false;
    }

    if (filters.priority !== 'All' && order.priority !== filters.priority) {
      return false;
    }

    if (hasTownFilter && order.town.trim().toLowerCase() !== normalizedTownFilter) {
      return false;
    }

    if (filters.pastDueOnly && !isPastDue(order, todayIso)) {
      return false;
    }

    if (query !== '') {
      const matchesSearch =
        order.id.toLowerCase().includes(query) ||
        order.customer.toLowerCase().includes(query) ||
        order.town.toLowerCase().includes(query) ||
        order.issue.toLowerCase().includes(query) ||
        order.assignedTo.toLowerCase().includes(query);

      if (!matchesSearch) {
        return false;
      }
    }

    return true;
  });

  if (filters.dueSort === 'none') {
    return filtered;
  }

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    const cmp =
      filters.dueSort === 'asc'
        ? a.due.localeCompare(b.due)
        : b.due.localeCompare(a.due);
    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });

  return sorted;
}

/**
 * Returns sorted unique town names present in `orders`.
 */
export function selectKnownTowns(orders: readonly WorkOrder[]): string[] {
  const towns = new Set<string>();
  for (const order of orders) {
    const trimmed = order.town.trim();
    if (trimmed !== '') {
      towns.add(trimmed);
    }
  }
  return Array.from(towns).sort((a, b) => a.localeCompare(b));
}

/**
 * Returns known technicians (seeded defaults `T. Nguyen`, `D. Ortiz` plus any additional
 * assigned technicians in `orders`).
 */
export function selectKnownTechnicians(
  orders: readonly WorkOrder[],
): string[] {
  const seen = new Set<string>(DEFAULT_KNOWN_TECHNICIANS);
  for (const order of orders) {
    const trimmed = order.assignedTo.trim();
    if (trimmed !== '') {
      seen.add(trimmed);
    }
  }
  return Array.from(seen);
}

/**
 * Counts active non-default filter criteria (useful for mobile filter drawer badges).
 */
export function countActiveFilters(filters: FilterState): number {
  let count = 0;
  if (filters.search.trim() !== '') count += 1;
  if (filters.status !== 'All') count += 1;
  if (filters.town.trim() !== '' && filters.town.trim().toLowerCase() !== 'all') {
    count += 1;
  }
  if (filters.priority !== 'All') count += 1;
  if (filters.pastDueOnly) count += 1;
  if (filters.dueSort !== 'none') count += 1;
  return count;
}
