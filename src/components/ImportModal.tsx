import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  getAutoCleanedRowCount,
  importWorkOrdersFromCsv,
  type ImportCsvResult,
} from '../domain/importer';
import type {
  AuditEntry,
  ImportMode,
  ImportRejection,
  ImportReport,
  WorkOrder,
} from '../domain/types';
import { formatAuditTimestamp } from './AuditDrawer';

export type ImportModalView = 'studio' | 'report';
export type ImportInputTab = 'upload' | 'paste';

export interface ImportModalProps {
  initialView: ImportModalView;
  reportToInspect?: ImportReport | null;
  reportTitle?: string;
  canImport: boolean;
  existingOrders: readonly WorkOrder[];
  existingAuditByOrderId: Readonly<Record<string, readonly AuditEntry[]>>;
  onImportComplete: (result: ImportCsvResult) => void;
  onClose: () => void;
}

const CSV_PLACEHOLDER = [
  'id,customer,town,issue,priority,status,assigned_to,created,due',
  'WO-1011,Oakridge Clinic,Buhler,Fiber drop splice,High,New,T. Nguyen,2026-11-15,2026-11-18',
].join('\n');

const RAW_ROW_DISPLAY_ORDER = [
  'id',
  'customer',
  'town',
  'issue',
  'priority',
  'status',
  'assigned_to',
  'created',
  'due',
] as const;

function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function getOffendingEntries(
  rejection: ImportRejection,
): Array<{ key: string; value: string }> {
  const entries: Array<{ key: string; value: string }> = [];
  const seen = new Set<string>();

  for (const key of RAW_ROW_DISPLAY_ORDER) {
    if (key in rejection.rawRow) {
      seen.add(key);
      entries.push({ key, value: rejection.rawRow[key] ?? '' });
    }
  }

  for (const [key, value] of Object.entries(rejection.rawRow)) {
    if (!seen.has(key)) {
      entries.push({ key, value });
    }
  }

  return entries;
}

export function ImportModal({
  initialView,
  reportToInspect = null,
  reportTitle = 'CSV Import Diagnostic Report',
  canImport,
  existingOrders,
  existingAuditByOrderId,
  onImportComplete,
  onClose,
}: ImportModalProps) {
  const titleId = useId();
  const fileInputId = useId();
  const pasteInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [view, setView] = useState<ImportModalView>(
    initialView === 'report' && reportToInspect ? 'report' : 'studio',
  );
  const [inputTab, setInputTab] = useState<ImportInputTab>('upload');
  const [mode, setMode] = useState<ImportMode>('merge');
  const [csvText, setCsvText] = useState('');
  const [selectedFileMeta, setSelectedFileMeta] = useState<{
    name: string;
    size: number;
  } | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<ImportReport | null>(
    reportToInspect,
  );
  const [activeReportTitle, setActiveReportTitle] = useState(reportTitle);
  const [replacePreservedNotice, setReplacePreservedNotice] = useState(false);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const loadFile = (file: File) => {
    setInputError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setCsvText(text);
      setSelectedFileMeta({ name: file.name, size: file.size });
    };
    reader.onerror = () => {
      setInputError(`Could not read file "${file.name}". Please try again.`);
    };
    reader.readAsText(file);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    loadFile(file);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragActive) {
      setIsDragActive(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragActive(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragActive(false);

    const file = event.dataTransfer.files?.[0];
    if (!file) {
      return;
    }
    loadFile(file);
  };

  const handleRunImport = () => {
    if (!canImport) {
      setInputError('Only Dispatchers can import CSV files.');
      return;
    }
    if (csvText.trim().length === 0) {
      setInputError('Select a CSV file or paste CSV rows before importing.');
      return;
    }

    setInputError(null);
    const result = importWorkOrdersFromCsv(csvText, {
      mode,
      existingOrders,
      existingAuditByOrderId,
      actor: 'Dispatcher (CSV Import)',
    });

    const preservedExisting =
      mode === 'replace' &&
      result.report.acceptedCount === 0 &&
      result.report.rejections.length > 0;

    setReplacePreservedNotice(preservedExisting);
    setActiveReport(result.report);
    setActiveReportTitle(
      selectedFileMeta && inputTab === 'upload'
        ? `Import Report · ${selectedFileMeta.name}`
        : 'CSV Import Diagnostic Report',
    );
    setView('report');
    onImportComplete(result);
  };

  const handleSwitchToStudio = () => {
    setView('studio');
    setInputError(null);
    setReplacePreservedNotice(false);
  };

  const autoCleanedRowCount = activeReport
    ? getAutoCleanedRowCount(activeReport)
    : 0;

  return (
    <div
      className="aero-overlay"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="aero-glass-panel aero-modal aero-modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="aero-sheet-handle" aria-hidden="true" />

        <div className="aero-modal__header">
          <div className="aero-modal__title-block">
            <span className="aero-modal__eyebrow">
              {view === 'studio'
                ? 'CSV Import Studio'
                : 'Dirty-Data Diagnostics'}
            </span>
            <h2 id={titleId} className="aero-modal__title">
              {view === 'studio' ? 'Import Work Orders CSV' : activeReportTitle}
            </h2>
          </div>

          <button
            type="button"
            className="aero-btn aero-btn--subtle aero-btn--sm aero-modal__close"
            onClick={onClose}
            aria-label="Close import modal"
          >
            ✕
          </button>
        </div>

        {view === 'studio' ? (
          <>
            <div className="aero-modal__body">
              {inputError && (
                <div className="aero-form-alert" role="alert">
                  <span
                    className="status-orb status-orb--past-due"
                    aria-hidden="true"
                  />
                  <span>{inputError}</span>
                </div>
              )}

              {/* Input Method Tabs */}
              <div
                className="import-tabs"
                role="tablist"
                aria-label="CSV input method"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputTab === 'upload'}
                  className={`import-tabs__btn${
                    inputTab === 'upload' ? ' import-tabs__btn--active' : ''
                  }`}
                  onClick={() => {
                    setInputTab('upload');
                    setInputError(null);
                  }}
                >
                  Upload .CSV File
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputTab === 'paste'}
                  className={`import-tabs__btn${
                    inputTab === 'paste' ? ' import-tabs__btn--active' : ''
                  }`}
                  onClick={() => {
                    setInputTab('paste');
                    setInputError(null);
                  }}
                >
                  Paste Raw CSV
                </button>
              </div>

              {inputTab === 'upload' ? (
                <div
                  className={`import-dropzone${
                    isDragActive ? ' import-dropzone--active' : ''
                  }`}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  <input
                    ref={fileInputRef}
                    id={fileInputId}
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={handleFileChange}
                  />
                  <div className="import-dropzone__icon" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 15V5" />
                      <path d="m8 9 4-4 4 4" />
                      <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                    </svg>
                  </div>
                  <p className="import-dropzone__title">
                    Drag &amp; drop a <code>.csv</code> export here
                  </p>
                  <p className="import-dropzone__subtitle">
                    Handles legacy casing, blank priorities, and{' '}
                    <code>MM/DD/YYYY</code> dates automatically with a full
                    diagnostic report.
                  </p>
                  <label
                    htmlFor={fileInputId}
                    className="aero-btn aero-btn--glass aero-btn--sm import-dropzone__btn"
                  >
                    Choose CSV File
                  </label>

                  {selectedFileMeta && (
                    <div className="import-file-chip" role="status">
                      <span
                        className="status-orb status-orb--completed"
                        aria-hidden="true"
                      />
                      <span>
                        <strong>{selectedFileMeta.name}</strong> (
                        {formatByteSize(selectedFileMeta.size)}) ready to import
                      </span>
                      <button
                        type="button"
                        className="aero-btn aero-btn--subtle aero-btn--sm"
                        onClick={() => {
                          setSelectedFileMeta(null);
                          setCsvText('');
                          if (fileInputRef.current) {
                            fileInputRef.current.value = '';
                          }
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="aero-field">
                  <label htmlFor={pasteInputId} className="aero-field__label">
                    Raw CSV Content
                  </label>
                  <textarea
                    id={pasteInputId}
                    className="aero-textarea aero-field__control import-paste-area"
                    rows={8}
                    placeholder={CSV_PLACEHOLDER}
                    value={csvText}
                    onChange={(event) => {
                      setCsvText(event.target.value);
                      setInputError(null);
                    }}
                    spellCheck={false}
                  />
                  <p className="aero-field__hint">
                    Required columns:{' '}
                    <code>
                      id, customer, town, issue, status, created, due
                    </code>{' '}
                    (optional: <code>priority</code>, <code>assigned_to</code>).
                  </p>
                </div>
              )}

              {/* Merge vs Replace Mode Toggle */}
              <fieldset className="import-mode-group">
                <legend className="aero-field__label">Import Mode</legend>
                <div className="import-mode-grid">
                  <label
                    className={`import-mode-card${
                      mode === 'merge' ? ' import-mode-card--selected' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="import-mode"
                      value="merge"
                      checked={mode === 'merge'}
                      onChange={() => setMode('merge')}
                    />
                    <div className="import-mode-card__body">
                      <span className="import-mode-card__title">
                        Merge into current list
                      </span>
                      <span className="import-mode-card__desc">
                        Adds valid new work orders and rejects rows whose ID
                        already exists.
                      </span>
                    </div>
                  </label>

                  <label
                    className={`import-mode-card${
                      mode === 'replace' ? ' import-mode-card--selected' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="import-mode"
                      value="replace"
                      checked={mode === 'replace'}
                      onChange={() => setMode('replace')}
                    />
                    <div className="import-mode-card__body">
                      <span className="import-mode-card__title">
                        Replace entire list
                      </span>
                      <span className="import-mode-card__desc">
                        Replaces all current work orders ({existingOrders.length}
                        ) with valid rows from this CSV.
                      </span>
                    </div>
                  </label>
                </div>
              </fieldset>
            </div>

            <div className="aero-modal__footer">
              {activeReport && (
                <button
                  type="button"
                  className="aero-btn aero-btn--subtle"
                  onClick={() => setView('report')}
                >
                  View Last Report
                </button>
              )}
              <button
                type="button"
                className="aero-btn aero-btn--glass"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="aero-btn aero-btn--primary"
                onClick={handleRunImport}
                disabled={!canImport || csvText.trim().length === 0}
              >
                {mode === 'merge' ? 'Import & Merge CSV' : 'Import & Replace CSV'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="aero-modal__body">
              {activeReport ? (
                <>
                  {replacePreservedNotice && (
                    <div className="aero-form-note" role="status">
                      <strong>Existing work orders preserved:</strong> Because
                      zero valid rows were accepted in Replace mode, your
                      current list was left unchanged.
                    </div>
                  )}

                  {/* Section 1: Summary Counters */}
                  <section
                    className="import-report-summary"
                    aria-label="Import summary counters"
                  >
                    <div className="import-stat-card import-stat-card--accepted">
                      <span className="import-stat-card__label">Accepted</span>
                      <span className="import-stat-card__value">
                        {activeReport.acceptedCount}
                      </span>
                      <span className="import-stat-card__sub">
                        of {activeReport.totalRows} CSV{' '}
                        {activeReport.totalRows === 1 ? 'row' : 'rows'}
                      </span>
                    </div>

                    <div className="import-stat-card import-stat-card--warnings">
                      <span className="import-stat-card__label">
                        Auto-Cleaned Warnings
                      </span>
                      <span className="import-stat-card__value">
                        {activeReport.warnings.length}
                      </span>
                      <span className="import-stat-card__sub">
                        across {autoCleanedRowCount}{' '}
                        {autoCleanedRowCount === 1 ? 'order' : 'orders'}
                      </span>
                    </div>

                    <div className="import-stat-card import-stat-card--rejected">
                      <span className="import-stat-card__label">Rejected</span>
                      <span className="import-stat-card__value">
                        {activeReport.rejections.length}
                      </span>
                      <span className="import-stat-card__sub">
                        {activeReport.rejections.length === 1 ? 'row' : 'rows'}{' '}
                        skipped
                      </span>
                    </div>
                  </section>

                  <div className="import-report-meta">
                    <span className="summary-scope-pill">
                      Mode:{' '}
                      {activeReport.mode === 'merge' ? 'Merge' : 'Replace'}
                    </span>
                    <span className="summary-scope-pill">
                      Processed: {formatAuditTimestamp(activeReport.importedAt)}
                    </span>
                  </div>

                  {/* Section 2: Rejected Rows */}
                  <section
                    className="import-report-section"
                    aria-label="Rejected CSV rows"
                  >
                    <div className="import-report-section__head">
                      <h3 className="import-report-section__title">
                        <span
                          className="status-orb status-orb--past-due"
                          aria-hidden="true"
                        />
                        <span>
                          Rejected Rows ({activeReport.rejections.length})
                        </span>
                      </h3>
                    </div>

                    {activeReport.rejections.length === 0 ? (
                      <div className="import-report-empty import-report-empty--ok">
                        No rows were rejected — every row passed validation.
                      </div>
                    ) : (
                      <ul className="import-diag-list">
                        {activeReport.rejections.map((rejection, index) => {
                          const rawEntries = getOffendingEntries(rejection);
                          return (
                            <li
                              key={`rej-${rejection.rowNumber}-${rejection.workOrderId}-${index}`}
                              className="import-diag-card import-diag-card--rejected"
                            >
                              <div className="import-diag-card__top">
                                <span className="import-row-badge">
                                  {rejection.rowNumber > 0
                                    ? `Row ${rejection.rowNumber}`
                                    : 'CSV Structure'}
                                </span>
                                <span className="wo-id-tag">
                                  {rejection.workOrderId || '(No ID)'}
                                </span>
                              </div>
                              <p className="import-diag-card__reason">
                                {rejection.reason}
                              </p>
                              {rawEntries.length > 0 && (
                                <div className="import-raw-chips">
                                  {rawEntries.map(({ key, value }) => (
                                    <span key={key} className="import-raw-chip">
                                      <span className="import-raw-chip__key">
                                        {key}:
                                      </span>{' '}
                                      <span className="import-raw-chip__val">
                                        {value.trim() === ''
                                          ? '(empty)'
                                          : value}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>

                  {/* Section 3: Auto-Cleaned Warnings */}
                  <section
                    className="import-report-section"
                    aria-label="Auto-cleaned warnings"
                  >
                    <div className="import-report-section__head">
                      <h3 className="import-report-section__title">
                        <span
                          className="status-orb status-orb--in-progress"
                          aria-hidden="true"
                        />
                        <span>
                          Auto-Cleaned Warnings ({activeReport.warnings.length})
                        </span>
                      </h3>
                    </div>

                    {activeReport.warnings.length === 0 ? (
                      <div className="import-report-empty">
                        No auto-clean normalizations were required.
                      </div>
                    ) : (
                      <ul className="import-diag-list">
                        {activeReport.warnings.map((warning, index) => (
                          <li
                            key={`warn-${warning.rowNumber}-${warning.workOrderId}-${warning.field}-${index}`}
                            className="import-diag-card import-diag-card--warning"
                          >
                            <div className="import-diag-card__top">
                              <span className="import-row-badge">
                                Row {warning.rowNumber}
                              </span>
                              <span className="wo-id-tag">
                                {warning.workOrderId}
                              </span>
                              <span className="import-field-badge">
                                {warning.field}
                              </span>
                            </div>
                            <p className="import-diag-card__msg">
                              <strong>{warning.workOrderId}:</strong>{' '}
                              {warning.message}
                            </p>
                            {warning.normalizedValue !== undefined && (
                              <div className="audit-event__diff">
                                <span className="audit-val audit-val--old">
                                  {warning.originalValue &&
                                  warning.originalValue.trim() !== ''
                                    ? warning.originalValue
                                    : '(blank)'}
                                </span>
                                <span
                                  className="audit-arrow"
                                  aria-hidden="true"
                                >
                                  →
                                </span>
                                <span className="audit-val audit-val--new">
                                  {warning.normalizedValue}
                                </span>
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              ) : (
                <div className="import-report-empty">
                  No import report available yet.
                </div>
              )}
            </div>

            <div className="aero-modal__footer">
              {canImport && (
                <button
                  type="button"
                  className="aero-btn aero-btn--glass"
                  onClick={handleSwitchToStudio}
                >
                  Import Another CSV
                </button>
              )}
              <button
                type="button"
                className="aero-btn aero-btn--primary"
                onClick={onClose}
              >
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
