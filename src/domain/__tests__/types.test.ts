import { describe, expect, it } from 'vitest';
import { PRIORITIES, WORK_ORDER_STATUSES } from '../types';

describe('domain types', () => {
  it('defines canonical work order statuses in progression order', () => {
    expect(WORK_ORDER_STATUSES).toEqual([
      'New',
      'Scheduled',
      'In Progress',
      'Completed',
      'Cancelled',
    ]);
  });

  it('defines canonical priorities', () => {
    expect(PRIORITIES).toEqual(['Low', 'Medium', 'High']);
  });
});
