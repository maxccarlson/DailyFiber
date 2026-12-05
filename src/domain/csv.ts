import type { WorkOrder } from './types';

export const WORK_ORDER_CSV_HEADERS = [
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

export interface ParsedCsvRow {
  /** 1-based data row index (excluding header and blank lines). */
  rowNumber: number;
  /** 1-based physical line number in the CSV text where this row starts. */
  lineNumber: number;
  /** Raw cell values in column order. */
  values: string[];
  /** Any cell values beyond the header column count (e.g. from unquoted commas). */
  extraValues: string[];
  /** Row values keyed by normalized (trimmed, lowercase) header name. */
  record: Record<string, string>;
}

export interface ParsedCsvResult {
  /** Trimmed header names as provided in the CSV header row. */
  headers: string[];
  /** Normalized (trimmed, lowercase) header keys. */
  normalizedHeaders: string[];
  /** Parsed data rows with 1-based row and physical line numbers. */
  rows: ParsedCsvRow[];
  /** Present when structural CSV syntax issues occur (such as unclosed quotes). */
  parseError?: string;
}

interface RawCsvRecord {
  lineNumber: number;
  values: string[];
  hadStructure: boolean;
}

/**
 * Parses an RFC-4180 CSV string into header metadata and structured row records.
 * Handles UTF-8 BOM, CRLF/LF/CR line endings, quoted commas/newlines, escaped `""`,
 * and leading/intermediate/trailing blank lines.
 */
export function parseCsv(csvText: string): ParsedCsvResult {
  const source = csvText.startsWith('\uFEFF') ? csvText.slice(1) : csvText;

  if (source.trim().length === 0) {
    return {
      headers: [],
      normalizedHeaders: [],
      rows: [],
    };
  }

  const rawRecords: RawCsvRecord[] = [];
  let currentValues: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let afterClosingQuote = false;
  let hadStructure = false;
  let currentLine = 1;
  let recordStartLine = 1;
  let parseError: string | undefined;

  const flushRecord = () => {
    const isBlankLine = !hadStructure && currentValues.length === 0 && currentField.trim() === '';
    if (!isBlankLine) {
      currentValues.push(currentField);
      rawRecords.push({
        lineNumber: recordStartLine,
        values: currentValues,
        hadStructure,
      });
    }
    currentValues = [];
    currentField = '';
    afterClosingQuote = false;
    hadStructure = false;
  };

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];

    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
          afterClosingQuote = true;
        }
      } else if (ch === '\r') {
        if (source[i + 1] === '\n') {
          currentField += '\r\n';
          i += 1;
        } else {
          currentField += '\r';
        }
        currentLine += 1;
      } else if (ch === '\n') {
        currentField += '\n';
        currentLine += 1;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"' && currentField === '' && !afterClosingQuote) {
      inQuotes = true;
      hadStructure = true;
      continue;
    }

    if (ch === ',') {
      currentValues.push(currentField);
      currentField = '';
      afterClosingQuote = false;
      hadStructure = true;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && source[i + 1] === '\n') {
        i += 1;
      }
      flushRecord();
      currentLine += 1;
      recordStartLine = currentLine;
      continue;
    }

    if (afterClosingQuote) {
      if (ch === ' ' || ch === '\t') {
        continue;
      }
      if (!parseError) {
        parseError = `Unexpected character "${ch}" after closing quote on line ${currentLine}.`;
      }
      currentField += ch;
      continue;
    }

    currentField += ch;
  }

  if (inQuotes) {
    parseError = `Unclosed quoted field starting on or after line ${recordStartLine}.`;
    inQuotes = false;
  }

  if (hadStructure || currentValues.length > 0 || currentField.trim() !== '') {
    flushRecord();
  }

  if (rawRecords.length === 0) {
    return {
      headers: [],
      normalizedHeaders: [],
      rows: [],
      ...(parseError ? { parseError } : {}),
    };
  }

  const headerRecord = rawRecords[0];
  const headers = headerRecord.values.map((h) => h.trim());
  const normalizedHeaders = headers.map((h) => h.toLowerCase());

  const rows: ParsedCsvRow[] = [];
  for (let r = 1; r < rawRecords.length; r += 1) {
    const raw = rawRecords[r];
    const record: Record<string, string> = {};
    for (let c = 0; c < normalizedHeaders.length; c += 1) {
      const key = normalizedHeaders[c];
      if (key !== '') {
        record[key] = raw.values[c] ?? '';
      }
    }
    const extraValues =
      raw.values.length > normalizedHeaders.length
        ? raw.values.slice(normalizedHeaders.length)
        : [];

    rows.push({
      rowNumber: r,
      lineNumber: raw.lineNumber,
      values: raw.values,
      extraValues,
      record,
    });
  }

  return {
    headers,
    normalizedHeaders,
    rows,
    ...(parseError ? { parseError } : {}),
  };
}

/**
 * Escapes a single field value according to RFC-4180.
 */
export function escapeCsvField(value: string): string {
  const needsQuoting =
    value.includes(',') ||
    value.includes('"') ||
    value.includes('\r') ||
    value.includes('\n') ||
    value.trim() !== value;

  if (!needsQuoting) {
    return value;
  }

  return `"${value.replace(/"/g, '""')}"`;
}

export interface SerializeCsvOptions {
  lineEnding?: '\r\n' | '\n';
}

/**
 * Serializes WorkOrder records into an RFC-4180 CSV string matching the canonical schema.
 */
export function serializeWorkOrdersToCsv(
  orders: readonly WorkOrder[],
  options: SerializeCsvOptions = {},
): string {
  const lineEnding = options.lineEnding ?? '\r\n';
  const lines: string[] = [WORK_ORDER_CSV_HEADERS.join(',')];

  for (const order of orders) {
    const cells = [
      order.id,
      order.customer,
      order.town,
      order.issue,
      order.priority,
      order.status,
      order.assignedTo,
      order.created,
      order.due,
    ].map(escapeCsvField);
    lines.push(cells.join(','));
  }

  return lines.join(lineEnding);
}

/**
 * Builds the canonical DailyFiber CSV export filename for a given ISO date (`YYYY-MM-DD`).
 */
export function buildExportFilename(dateIso: string): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso)
    ? dateIso
    : new Date().toISOString().slice(0, 10);
  return `dailyfiber-export-${safeDate}.csv`;
}
