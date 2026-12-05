import { formatLocalIsoTimestamp, importWorkOrdersFromCsv } from './importer';
import type { AuditEntry, ImportReport, WorkOrder } from './types';

export const STORAGE_KEY = 'dailyfiber.state.v1';
export const STORAGE_SCHEMA_VERSION = 1 as const;
export const SAMPLE_CSV_FILENAME = 'sample-work-orders.csv';

export const FALLBACK_SAMPLE_CSV = [
  'id,customer,town,issue,priority,status,assigned_to,created,due',
  'WO-1001,J. Alvarez,Buhler,Fiber cut at pedestal,High,In Progress,T. Nguyen,2026-11-02,2026-11-04',
  'WO-1002,Maple Dental,Hutchinson,Intermittent drops,medium,new,,2026-11-03,2026-11-10',
  'WO-1003,R. Becker,Newton,ONT replacement,Low,Scheduled,T. Nguyen,2026-11-05,2026-11-12',
  'WO-1004,Carson Farms,Inman,No signal after storm,High,Completed,D. Ortiz,2026-10-28,2026-10-30',
  'WO-1005,Riverside Cafe,Hutchinson,Router swap,,Scheduled,D. Ortiz,2026-11-06,2026-11-09',
  'WO-1006,P. Lindqvist,Buhler,Slow speeds,Medium,In progress,T. Nguyen,2026-11-07,11/08/2026',
  'WO-1002,Maple Dental,Hutchinson,Intermittent drops,Medium,New,,2026-11-03,2026-11-10',
  'WO-1008,S. Okafor,McPherson,Conduit damage,High,Completed,,2026-11-01,2026-11-03',
  'WO-1009,Hilltop Church,Newton,New install,Low,Cancelled,,2026-11-08,2026-11-20',
  'WO-1010,A. Brandt,Inman,Static on phone line,Medium,Scheduled,D. Ortiz,2026-11-12,2026-11-05',
].join('\n');

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PersistedAppState {
  version: typeof STORAGE_SCHEMA_VERSION;
  orders: WorkOrder[];
  auditByOrderId: Record<string, AuditEntry[]>;
  initialImportReport: ImportReport;
  lastImportReport: ImportReport;
  initialBannerDismissed: boolean;
}

/**
 * Creates a clean in-memory `StorageLike` adapter (for tests or storage-restricted environments).
 */
export function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
  };
}

/**
 * Safely retrieves `globalThis.localStorage` without throwing in Node or restricted sandboxes.
 */
export function getDefaultBrowserStorage(): StorageLike | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null;
    }
    const candidate = globalThis.localStorage;
    if (
      candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function' &&
      typeof candidate.removeItem === 'function'
    ) {
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidImportReportShape(value: unknown): value is ImportReport {
  if (!isPlainObject(value)) {
    return false;
  }
  return (
    (value.mode === 'merge' || value.mode === 'replace') &&
    typeof value.importedAt === 'string' &&
    typeof value.totalRows === 'number' &&
    typeof value.acceptedCount === 'number' &&
    Array.isArray(value.warnings) &&
    Array.isArray(value.rejections)
  );
}

function isValidPersistedState(value: unknown): value is PersistedAppState {
  if (!isPlainObject(value)) {
    return false;
  }
  if (value.version !== STORAGE_SCHEMA_VERSION) {
    return false;
  }
  if (!Array.isArray(value.orders)) {
    return false;
  }
  if (!isPlainObject(value.auditByOrderId)) {
    return false;
  }
  if (
    !isValidImportReportShape(value.initialImportReport) ||
    !isValidImportReportShape(value.lastImportReport)
  ) {
    return false;
  }
  return typeof value.initialBannerDismissed === 'boolean';
}

/**
 * Loads and validates persisted application state from `storage`, returning `null` if absent,
 * corrupt, or from a different schema version.
 */
export function loadPersistedState(
  storage: StorageLike | null = getDefaultBrowserStorage(),
): PersistedAppState | null {
  if (!storage) {
    return null;
  }

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isValidPersistedState(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Persists application state to `storage`, returning `true` on success or `false` if unavailable.
 */
export function savePersistedState(
  state: PersistedAppState,
  storage: StorageLike | null = getDefaultBrowserStorage(),
): boolean {
  if (!storage) {
    return false;
  }

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * Removes persisted application state from `storage`.
 */
export function clearPersistedState(
  storage: StorageLike | null = getDefaultBrowserStorage(),
): void {
  if (!storage) {
    return;
  }

  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage removal errors in restricted environments.
  }
}

/**
 * Builds a fresh `PersistedAppState` by running the CSV importer against `csvText`.
 */
export function buildSeededStateFromCsv(
  csvText: string,
  nowIso: string = formatLocalIsoTimestamp(),
): PersistedAppState {
  const result = importWorkOrdersFromCsv(csvText, {
    mode: 'replace',
    importedAt: nowIso,
    actor: 'System (Sample CSV Seed)',
  });

  return {
    version: STORAGE_SCHEMA_VERSION,
    orders: result.orders,
    auditByOrderId: result.auditByOrderId,
    initialImportReport: result.report,
    lastImportReport: result.report,
    initialBannerDismissed: false,
  };
}

export interface SyncSeedOptions {
  storage?: StorageLike | null;
  sampleCsvText?: string;
  nowIso?: string;
}

/**
 * Synchronously loads persisted state or seeds from `sampleCsvText` (defaulting to the embedded
 * sample CSV) on first boot, saving the seeded state into `storage`.
 */
export function loadOrSeedStateSync(
  options: SyncSeedOptions = {},
): PersistedAppState {
  const storage =
    options.storage === undefined
      ? getDefaultBrowserStorage()
      : options.storage;

  const existing = loadPersistedState(storage);
  if (existing) {
    return existing;
  }

  const seeded = buildSeededStateFromCsv(
    options.sampleCsvText ?? FALLBACK_SAMPLE_CSV,
    options.nowIso,
  );
  savePersistedState(seeded, storage);
  return seeded;
}

/**
 * Synchronously clears `storage` and restores the clean seeded sample CSV state.
 */
export function resetToSampleStateSync(
  options: SyncSeedOptions = {},
): PersistedAppState {
  const storage =
    options.storage === undefined
      ? getDefaultBrowserStorage()
      : options.storage;

  clearPersistedState(storage);
  const seeded = buildSeededStateFromCsv(
    options.sampleCsvText ?? FALLBACK_SAMPLE_CSV,
    options.nowIso,
  );
  savePersistedState(seeded, storage);
  return seeded;
}

/**
 * Fetches `/sample-work-orders.csv` over HTTP when available, falling back cleanly to `FALLBACK_SAMPLE_CSV`.
 */
export async function fetchSampleCsvText(
  fetchImpl: typeof fetch | undefined = typeof globalThis.fetch === 'function'
    ? globalThis.fetch.bind(globalThis)
    : undefined,
  baseUrl = '/',
): Promise<string> {
  if (!fetchImpl) {
    return FALLBACK_SAMPLE_CSV;
  }

  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const url = `${normalizedBase}${SAMPLE_CSV_FILENAME}`;

  try {
    const response = await fetchImpl(url);
    if (!response.ok) {
      return FALLBACK_SAMPLE_CSV;
    }
    const text = await response.text();
    return text.trim().length > 0 ? text : FALLBACK_SAMPLE_CSV;
  } catch {
    return FALLBACK_SAMPLE_CSV;
  }
}

export interface AsyncSeedOptions {
  storage?: StorageLike | null;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  nowIso?: string;
}

/**
 * Asynchronously loads persisted state or seeds from `/sample-work-orders.csv` on first boot.
 */
export async function loadOrSeedState(
  options: AsyncSeedOptions = {},
): Promise<PersistedAppState> {
  const storage =
    options.storage === undefined
      ? getDefaultBrowserStorage()
      : options.storage;

  const existing = loadPersistedState(storage);
  if (existing) {
    return existing;
  }

  const csvText = await fetchSampleCsvText(options.fetchImpl, options.baseUrl);
  const seeded = buildSeededStateFromCsv(csvText, options.nowIso);
  savePersistedState(seeded, storage);
  return seeded;
}

/**
 * Asynchronously clears `storage` and re-seeds from `/sample-work-orders.csv`.
 */
export async function resetToSampleState(
  options: AsyncSeedOptions = {},
): Promise<PersistedAppState> {
  const storage =
    options.storage === undefined
      ? getDefaultBrowserStorage()
      : options.storage;

  clearPersistedState(storage);
  const csvText = await fetchSampleCsvText(options.fetchImpl, options.baseUrl);
  const seeded = buildSeededStateFromCsv(csvText, options.nowIso);
  savePersistedState(seeded, storage);
  return seeded;
}
