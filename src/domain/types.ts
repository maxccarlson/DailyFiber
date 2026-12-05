export const WORK_ORDER_STATUSES = [
  'New',
  'Scheduled',
  'In Progress',
  'Completed',
  'Cancelled',
] as const;

export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

export const PRIORITIES = ['Low', 'Medium', 'High'] as const;

export type Priority = (typeof PRIORITIES)[number];

export interface WorkOrder {
  id: string;
  customer: string;
  town: string;
  issue: string;
  priority: Priority;
  status: WorkOrderStatus;
  /** Empty string when unassigned. */
  assignedTo: string;
  /** ISO calendar date YYYY-MM-DD. */
  created: string;
  /** ISO calendar date YYYY-MM-DD. */
  due: string;
}

export type WorkOrderEditableField =
  | 'customer'
  | 'town'
  | 'issue'
  | 'priority'
  | 'status'
  | 'assignedTo'
  | 'due';

export type AuditField = WorkOrderEditableField | 'import';

export interface AuditEntry {
  id: string;
  workOrderId: string;
  field: AuditField;
  oldValue: string;
  newValue: string;
  /** ISO 8601 timestamp. */
  changedAt: string;
  actor: string;
  note?: string;
}

export type ImportMode = 'merge' | 'replace';

export interface ImportWarning {
  /** 1-based CSV data row number (excluding header). */
  rowNumber: number;
  workOrderId: string;
  field: string;
  message: string;
  originalValue?: string;
  normalizedValue?: string;
}

export interface ImportRejection {
  /** 1-based CSV data row number (excluding header). */
  rowNumber: number;
  workOrderId: string;
  reason: string;
  rawRow: Record<string, string>;
}

export interface ImportReport {
  mode: ImportMode;
  /** ISO 8601 timestamp. */
  importedAt: string;
  totalRows: number;
  acceptedCount: number;
  warnings: ImportWarning[];
  rejections: ImportRejection[];
}

export type ViewRole = 'dispatcher' | 'technician';

export interface RoleContext {
  role: ViewRole;
  technicianName: string;
}

export type DueSortOrder = 'asc' | 'desc' | 'none';

export interface FilterState {
  search: string;
  status: WorkOrderStatus | 'All';
  town: string;
  priority: Priority | 'All';
  pastDueOnly: boolean;
  dueSort: DueSortOrder;
}

export interface WorkOrderSummary {
  total: number;
  countsByStatus: Record<WorkOrderStatus, number>;
  pastDueCount: number;
  avgDaysOpenCompleted: number | null;
}
