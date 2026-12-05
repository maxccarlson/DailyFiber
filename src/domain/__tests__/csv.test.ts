import { describe, expect, it } from 'vitest';
import {
  escapeCsvField,
  parseCsv,
  serializeWorkOrdersToCsv,
  WORK_ORDER_CSV_HEADERS,
} from '../csv';
import type { WorkOrder } from '../types';

describe('csv parser and serializer', () => {
  it('strips UTF-8 BOM, ignores blank lines, and tracks 1-based row and physical line numbers', () => {
    const raw =
      '\uFEFF\r\n' +
      'id,customer,town,issue,priority,status,assigned_to,created,due\r\n' +
      '\r\n' +
      'WO-1001,J. Alvarez,Buhler,Fiber cut,High,In Progress,T. Nguyen,2026-11-02,2026-11-04\r\n' +
      '   \r\n' +
      'WO-1002,Maple Dental,Hutchinson,Drops,Medium,New,,2026-11-03,2026-11-10\r\n\r\n';

    const result = parseCsv(raw);

    expect(result.parseError).toBeUndefined();
    expect(result.normalizedHeaders).toEqual([...WORK_ORDER_CSV_HEADERS]);
    expect(result.rows).toHaveLength(2);

    expect(result.rows[0].rowNumber).toBe(1);
    expect(result.rows[0].lineNumber).toBe(4);
    expect(result.rows[0].record.id).toBe('WO-1001');

    expect(result.rows[1].rowNumber).toBe(2);
    expect(result.rows[1].lineNumber).toBe(6);
    expect(result.rows[1].record.id).toBe('WO-1002');
  });

  it('handles quoted commas, escaped double quotes, and multiline quoted fields', () => {
    const raw = [
      'id,customer,town,issue,priority,status,assigned_to,created,due',
      'WO-2001,"Alvarez, J.",Buhler,"Pedestal ""A"" spliced,\nverified light",-1,New,,2026-11-02,2026-11-04',
      'WO-2002,Normal Co,Newton,Clean row,Low,New,,2026-11-03,2026-11-05',
    ].join('\n');

    const result = parseCsv(raw);

    expect(result.parseError).toBeUndefined();
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].rowNumber).toBe(1);
    expect(result.rows[0].lineNumber).toBe(2);
    expect(result.rows[0].record.customer).toBe('Alvarez, J.');
    expect(result.rows[0].record.issue).toBe(
      'Pedestal "A" spliced,\nverified light',
    );

    // Next row starts on physical line 4 because row 1 spanned lines 2-3
    expect(result.rows[1].rowNumber).toBe(2);
    expect(result.rows[1].lineNumber).toBe(4);
    expect(result.rows[1].record.id).toBe('WO-2002');
  });

  it('reports parseError on unclosed quotes and captures extra unquoted columns', () => {
    const unclosed =
      'id,customer\nWO-1,"Unclosed customer';
    const unclosedResult = parseCsv(unclosed);
    expect(unclosedResult.parseError).toMatch(/unclosed quoted field/i);

    const extraCols =
      'id,customer,town\nWO-1,Acme,Buhler,UnexpectedExtra';
    const extraResult = parseCsv(extraCols);
    expect(extraResult.parseError).toBeUndefined();
    expect(extraResult.rows[0].extraValues).toEqual(['UnexpectedExtra']);
  });

  it('returns empty headers and rows on empty or whitespace-only CSV strings', () => {
    expect(parseCsv('')).toEqual({
      headers: [],
      normalizedHeaders: [],
      rows: [],
    });
    expect(parseCsv('   \r\n  \n ')).toEqual({
      headers: [],
      normalizedHeaders: [],
      rows: [],
    });
  });

  it('escapes special characters and round-trips WorkOrder[] through CSV serialization', () => {
    expect(escapeCsvField('Plain')).toBe('Plain');
    expect(escapeCsvField('Comma,Here')).toBe('"Comma,Here"');
    expect(escapeCsvField('Quote "Here"')).toBe('"Quote ""Here"""');
    expect(escapeCsvField(' LeadingSpace')).toBe('" LeadingSpace"');

    const orders: WorkOrder[] = [
      {
        id: 'WO-1001',
        customer: 'Alvarez, Jr.',
        town: 'Buhler',
        issue: 'Splice at "Vault #4"\nNorth side',
        priority: 'High',
        status: 'In Progress',
        assignedTo: 'T. Nguyen',
        created: '2026-11-02',
        due: '2026-11-04',
      },
      {
        id: 'WO-1002',
        customer: 'Maple Dental',
        town: 'Hutchinson',
        issue: 'Intermittent drops',
        priority: 'Medium',
        status: 'New',
        assignedTo: '',
        created: '2026-11-03',
        due: '2026-11-10',
      },
    ];

    const serialized = serializeWorkOrdersToCsv(orders);
    expect(serialized.startsWith('id,customer,town,issue,priority,status,assigned_to,created,due\r\n')).toBe(true);

    const reparsed = parseCsv(serialized);
    expect(reparsed.parseError).toBeUndefined();
    expect(reparsed.rows).toHaveLength(2);
    expect(reparsed.rows[0].record).toEqual({
      id: 'WO-1001',
      customer: 'Alvarez, Jr.',
      town: 'Buhler',
      issue: 'Splice at "Vault #4"\nNorth side',
      priority: 'High',
      status: 'In Progress',
      assigned_to: 'T. Nguyen',
      created: '2026-11-02',
      due: '2026-11-04',
    });
    expect(reparsed.rows[1].record.assigned_to).toBe('');
  });
});
