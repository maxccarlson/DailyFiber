import { parseCsv } from './csv';
import type {
  AuditEntry,
  ImportMode,
  ImportRejection,
  ImportReport,
  ImportWarning,
  Priority,
  WorkOrder,
  WorkOrderStatus,
} from './types';

const REQUIRED_CSV_HEADERS = [
  'id',
  'customer',
  'town',
  'issue',
  'status',
  'created',
  'due',
] as const;

const PRIORITY_LOOKUP: Readonly<Record<string, Priority>> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

const STATUS_LOOKUP: Readonly<Record<string, WorkOrderStatus>> = {
  new: 'New',
  scheduled: 'Scheduled',
  'in progress': 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month: number): number {
  switch (month) {
    case 1:
    case 3:
    case 5:
    case 7:
    case 8:
    case 10:
    case 12:
      return 31;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    case 2:
      return isLeapYear(year) ? 29 : 28;
    default:
      return 0;
  }
}

export function isValidCalendarYearMonthDay(
  year: number,
  month: number,
  day: number,
): boolean {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    return false;
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return false;
  }
  const maxDay = getDaysInMonth(year, month);
  return Number.isInteger(day) && day >= 1 && day <= maxDay;
}

export function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return isValidCalendarYearMonthDay(year, month, day);
}

export type DateParseResult =
  | {
      ok: true;
      isoDate: string;
      wasNormalized: boolean;
    }
  | {
      ok: false;
      reason: string;
    };

/**
 * Strictly parses canonical `YYYY-MM-DD` or legacy `MM/DD/YYYY` (`M/D/YYYY`) calendar dates,
 * verifying real month/day bounds (including leap years).
 */
export function parseAndNormalizeDate(
  rawValue: string,
  fieldLabel = 'date',
): DateParseResult {
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return { ok: false, reason: `Missing required field "${fieldLabel}".` };
  }

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarYearMonthDay(year, month, day)) {
      return {
        ok: false,
        reason: `Invalid calendar date "${trimmed}" in "${fieldLabel}".`,
      };
    }
    return {
      ok: true,
      isoDate: trimmed,
      wasNormalized: false,
    };
  }

  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (slashMatch) {
    const month = Number(slashMatch[1]);
    const day = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    if (!isValidCalendarYearMonthDay(year, month, day)) {
      return {
        ok: false,
        reason: `Invalid calendar date "${trimmed}" in "${fieldLabel}".`,
      };
    }
    const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return {
      ok: true,
      isoDate,
      wasNormalized: true,
    };
  }

  return {
    ok: false,
    reason: `Malformed date "${trimmed}" in "${fieldLabel}" (expected YYYY-MM-DD or MM/DD/YYYY).`,
  };
}

export type NormalizePriorityResult =
  | {
      ok: true;
      priority: Priority;
      warningMessage?: string;
    }
  | {
      ok: false;
      reason: string;
    };

export function normalizePriority(rawValue: string): NormalizePriorityResult {
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return {
      ok: true,
      priority: 'Medium',
      warningMessage: "Blank priority defaulted to 'Medium'.",
    };
  }

  const canonical = PRIORITY_LOOKUP[trimmed.toLowerCase()];
  if (!canonical) {
    return {
      ok: false,
      reason: `Invalid priority "${trimmed}" (expected Low, Medium, or High).`,
    };
  }

  if (rawValue !== canonical) {
    return {
      ok: true,
      priority: canonical,
      warningMessage: `Priority '${rawValue}' normalized to '${canonical}'.`,
    };
  }

  return {
    ok: true,
    priority: canonical,
  };
}

export type NormalizeStatusResult =
  | {
      ok: true;
      status: WorkOrderStatus;
      warningMessage?: string;
    }
  | {
      ok: false;
      reason: string;
    };

export function normalizeStatus(rawValue: string): NormalizeStatusResult {
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return {
      ok: false,
      reason: 'Missing required field "status".',
    };
  }

  const collapsedKey = trimmed.replace(/\s+/g, ' ').toLowerCase();
  const canonical = STATUS_LOOKUP[collapsedKey];
  if (!canonical) {
    return {
      ok: false,
      reason: `Invalid status "${trimmed}" (expected New, Scheduled, In Progress, Completed, or Cancelled).`,
    };
  }

  if (rawValue !== canonical) {
    return {
      ok: true,
      status: canonical,
      warningMessage: `Status '${rawValue}' normalized to '${canonical}'.`,
    };
  }

  return {
    ok: true,
    status: canonical,
  };
}

/**
 * Formats a `Date` as an ISO-8601 timestamp preserving the local calendar date and offset
 * (e.g. `2026-11-05T14:30:00.000-06:00`), avoiding UTC day-rollover discrepancies.
 */
export function formatLocalIsoTimestamp(date: Date = new Date()): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  const millis = String(date.getMilliseconds()).padStart(3, '0');

  const tzOffsetMinutes = -date.getTimezoneOffset();
  if (tzOffsetMinutes === 0) {
    return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.${millis}Z`;
  }
  const sign = tzOffsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(tzOffsetMinutes);
  const offsetHours = String(Math.floor(absOffset / 60)).padStart(2, '0');
  const offsetMins = String(absOffset % 60).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.${millis}${sign}${offsetHours}:${offsetMins}`;
}

/**
 * Returns the number of distinct accepted CSV rows that required at least one auto-clean warning.
 */
export function getAutoCleanedRowCount(report: ImportReport): number {
  return new Set(report.warnings.map((w) => w.rowNumber)).size;
}

export interface ImportCsvOptions {
  mode: ImportMode;
  existingOrders?: readonly WorkOrder[];
  existingAuditByOrderId?: Readonly<Record<string, readonly AuditEntry[]>>;
  importedAt?: string;
  actor?: string;
}

export interface ImportCsvResult {
  /** Resulting work order list (merged with existingOrders in 'merge' mode, or acceptedOrders in 'replace' mode). */
  orders: WorkOrder[];
  /** Resulting audit log map keyed by workOrderId. */
  auditByOrderId: Record<string, AuditEntry[]>;
  /** Work orders accepted from this CSV batch. */
  acceptedOrders: WorkOrder[];
  /** Structured diagnostic report for this import operation. */
  report: ImportReport;
}

function cloneAuditMap(
  source: Readonly<Record<string, readonly AuditEntry[]>> | undefined,
): Record<string, AuditEntry[]> {
  if (!source) {
    return {};
  }
  const copy: Record<string, AuditEntry[]> = {};
  for (const [orderId, entries] of Object.entries(source)) {
    copy[orderId] = [...entries];
  }
  return copy;
}

/**
 * Parses, normalizes, validates, and imports work orders from raw CSV text
 * in either `merge` or `replace` mode.
 */
export function importWorkOrdersFromCsv(
  csvText: string,
  options: ImportCsvOptions,
): ImportCsvResult {
  const {
    mode,
    existingOrders = [],
    existingAuditByOrderId,
    importedAt = formatLocalIsoTimestamp(),
    actor = 'Dispatcher (CSV Import)',
  } = options;

  const baseOrders = mode === 'merge' ? [...existingOrders] : [];
  const nextAuditByOrderId =
    mode === 'merge' ? cloneAuditMap(existingAuditByOrderId) : {};

  const parsed = parseCsv(csvText);

  if (parsed.parseError) {
    return {
      orders: baseOrders,
      auditByOrderId: nextAuditByOrderId,
      acceptedOrders: [],
      report: {
        mode,
        importedAt,
        totalRows: parsed.rows.length,
        acceptedCount: 0,
        warnings: [],
        rejections: [
          {
            rowNumber: 0,
            workOrderId: '',
            reason: parsed.parseError,
            rawRow: {},
          },
        ],
      },
    };
  }

  if (parsed.normalizedHeaders.length === 0) {
    return {
      orders: baseOrders,
      auditByOrderId: nextAuditByOrderId,
      acceptedOrders: [],
      report: {
        mode,
        importedAt,
        totalRows: 0,
        acceptedCount: 0,
        warnings: [],
        rejections: [
          {
            rowNumber: 0,
            workOrderId: '',
            reason: 'CSV input is empty.',
            rawRow: {},
          },
        ],
      },
    };
  }

  const headerSet = new Set(parsed.normalizedHeaders);
  const missingHeaders = REQUIRED_CSV_HEADERS.filter((h) => !headerSet.has(h));
  if (missingHeaders.length > 0) {
    return {
      orders: baseOrders,
      auditByOrderId: nextAuditByOrderId,
      acceptedOrders: [],
      report: {
        mode,
        importedAt,
        totalRows: parsed.rows.length,
        acceptedCount: 0,
        warnings: [],
        rejections: [
          {
            rowNumber: 0,
            workOrderId: '',
            reason: `Missing required CSV header column(s): ${missingHeaders.join(', ')}.`,
            rawRow: {},
          },
        ],
      },
    };
  }

  const existingIds =
    mode === 'merge' ? new Set(existingOrders.map((o) => o.id)) : new Set<string>();
  const seenRowById = new Map<string, number>();

  const acceptedOrders: WorkOrder[] = [];
  const warnings: ImportWarning[] = [];
  const rejections: ImportRejection[] = [];

  for (const row of parsed.rows) {
    const rawRow = row.record;
    const rawId = rawRow.id ?? '';
    const id = rawId.trim();

    if (row.extraValues.length > 0) {
      rejections.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        reason: `Row has ${row.values.length} columns, expected ${parsed.headers.length} (check for unquoted commas).`,
        rawRow,
      });
      if (id !== '' && !seenRowById.has(id)) {
        seenRowById.set(id, row.rowNumber);
      }
      continue;
    }

    const missingFields: string[] = [];
    for (const requiredField of REQUIRED_CSV_HEADERS) {
      if ((rawRow[requiredField] ?? '').trim() === '') {
        missingFields.push(requiredField);
      }
    }

    if (missingFields.length > 0) {
      rejections.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        reason: `Missing required field(s): ${missingFields.join(', ')}.`,
        rawRow,
      });
      if (id !== '' && !seenRowById.has(id)) {
        seenRowById.set(id, row.rowNumber);
      }
      continue;
    }

    const firstRowForId = seenRowById.get(id);
    if (firstRowForId !== undefined) {
      rejections.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        reason: `Duplicate work order ID "${id}" within CSV (already seen on row ${firstRowForId}).`,
        rawRow,
      });
      continue;
    }

    if (mode === 'merge' && existingIds.has(id)) {
      seenRowById.set(id, row.rowNumber);
      rejections.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        reason: `Duplicate work order ID "${id}" already exists in current work orders (merge mode).`,
        rawRow,
      });
      continue;
    }

    seenRowById.set(id, row.rowNumber);

    const rowWarnings: ImportWarning[] = [];
    const validationErrors: string[] = [];

    const rawPriority = rawRow.priority ?? '';
    const priorityResult = normalizePriority(rawPriority);
    if (!priorityResult.ok) {
      validationErrors.push(priorityResult.reason);
    } else if (priorityResult.warningMessage) {
      rowWarnings.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        field: 'priority',
        message: priorityResult.warningMessage,
        originalValue: rawPriority,
        normalizedValue: priorityResult.priority,
      });
    }

    const rawStatus = rawRow.status ?? '';
    const statusResult = normalizeStatus(rawStatus);
    if (!statusResult.ok) {
      validationErrors.push(statusResult.reason);
    } else if (statusResult.warningMessage) {
      rowWarnings.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        field: 'status',
        message: statusResult.warningMessage,
        originalValue: rawStatus,
        normalizedValue: statusResult.status,
      });
    }

    const rawCreated = rawRow.created ?? '';
    const createdResult = parseAndNormalizeDate(rawCreated, 'created');
    if (!createdResult.ok) {
      validationErrors.push(createdResult.reason);
    } else if (createdResult.wasNormalized) {
      rowWarnings.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        field: 'created',
        message: `Created date '${rawCreated.trim()}' normalized to '${createdResult.isoDate}'.`,
        originalValue: rawCreated,
        normalizedValue: createdResult.isoDate,
      });
    }

    const rawDue = rawRow.due ?? '';
    const dueResult = parseAndNormalizeDate(rawDue, 'due');
    if (!dueResult.ok) {
      validationErrors.push(dueResult.reason);
    } else if (dueResult.wasNormalized) {
      rowWarnings.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        field: 'due',
        message: `Due date '${rawDue.trim()}' normalized to '${dueResult.isoDate}'.`,
        originalValue: rawDue,
        normalizedValue: dueResult.isoDate,
      });
    }

    if (validationErrors.length > 0 || !priorityResult.ok || !statusResult.ok || !createdResult.ok || !dueResult.ok) {
      rejections.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        reason: validationErrors.join(' '),
        rawRow,
      });
      continue;
    }

    if (dueResult.isoDate < createdResult.isoDate) {
      rejections.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        reason: `Due date (${dueResult.isoDate}) cannot be earlier than created date (${createdResult.isoDate}).`,
        rawRow,
      });
      continue;
    }

    const rawAssignedTo = rawRow.assigned_to ?? rawRow.assignedto ?? '';
    const assignedTo = rawAssignedTo.trim();

    if (statusResult.status === 'Completed' && assignedTo === '') {
      rejections.push({
        rowNumber: row.rowNumber,
        workOrderId: id,
        reason: 'Completed work order requires an assigned technician (assigned_to is empty).',
        rawRow,
      });
      continue;
    }

    const workOrder: WorkOrder = {
      id,
      customer: (rawRow.customer ?? '').trim(),
      town: (rawRow.town ?? '').trim(),
      issue: (rawRow.issue ?? '').trim(),
      priority: priorityResult.priority,
      status: statusResult.status,
      assignedTo,
      created: createdResult.isoDate,
      due: dueResult.isoDate,
    };

    acceptedOrders.push(workOrder);
    warnings.push(...rowWarnings);

    const importNote =
      rowWarnings.length > 0
        ? `Imported from CSV (${rowWarnings.map((w) => w.message).join(' ')})`
        : 'Imported from CSV.';

    const importAuditEntry: AuditEntry = {
      id: `${id}-audit-import-${row.rowNumber}`,
      workOrderId: id,
      field: 'import',
      oldValue: '',
      newValue: workOrder.status,
      changedAt: importedAt,
      actor,
      note: importNote,
    };

    nextAuditByOrderId[id] = [
      ...(nextAuditByOrderId[id] ?? []),
      importAuditEntry,
    ];
  }

  return {
    orders: [...baseOrders, ...acceptedOrders],
    auditByOrderId: nextAuditByOrderId,
    acceptedOrders,
    report: {
      mode,
      importedAt,
      totalRows: parsed.rows.length,
      acceptedCount: acceptedOrders.length,
      warnings,
      rejections,
    },
  };
}
