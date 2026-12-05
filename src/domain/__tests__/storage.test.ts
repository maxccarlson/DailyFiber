import { describe, expect, it } from 'vitest';
import sampleCsvRaw from '../../../public/sample-work-orders.csv?raw';
import {
  createMemoryStorage,
  FALLBACK_SAMPLE_CSV,
  loadOrSeedState,
  loadOrSeedStateSync,
  loadPersistedState,
  resetToSampleState,
  resetToSampleStateSync,
  savePersistedState,
  STORAGE_KEY,
} from '../storage';

describe('versioned localStorage persistence and sample seeding', () => {
  it('keeps FALLBACK_SAMPLE_CSV identical to public/sample-work-orders.csv', () => {
    const normalizedDisk = sampleCsvRaw.replace(/\r\n/g, '\n').trim();
    const normalizedFallback = FALLBACK_SAMPLE_CSV.replace(/\r\n/g, '\n').trim();
    expect(normalizedFallback).toBe(normalizedDisk);
  });

  it('seeds on first boot, persists mutations across reloads, and resets cleanly', () => {
    const storage = createMemoryStorage();
    const seeded = loadOrSeedStateSync({
      storage,
      nowIso: '2026-11-10T08:00:00.000Z',
    });

    expect(seeded.orders).toHaveLength(7);
    expect(seeded.initialImportReport.acceptedCount).toBe(7);
    expect(seeded.initialImportReport.rejections).toHaveLength(3);
    expect(seeded.initialBannerDismissed).toBe(false);

    // Mutate state and save
    const mutated = {
      ...seeded,
      orders: seeded.orders.slice(0, 2),
      initialBannerDismissed: true,
    };
    expect(savePersistedState(mutated, storage)).toBe(true);

    // Subsequent boot loads persisted state rather than re-seeding
    const reloaded = loadOrSeedStateSync({ storage });
    expect(reloaded.orders).toHaveLength(2);
    expect(reloaded.initialBannerDismissed).toBe(true);

    // Reset restores all 7 sample orders and initial report
    const afterReset = resetToSampleStateSync({
      storage,
      nowIso: '2026-11-10T09:00:00.000Z',
    });
    expect(afterReset.orders).toHaveLength(7);
    expect(afterReset.initialBannerDismissed).toBe(false);
  });

  it('recovers gracefully from corrupt JSON, schema version mismatch, and quota errors', () => {
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEY, '{not-valid-json');
    expect(loadPersistedState(storage)).toBeNull();

    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 999, orders: [] }),
    );
    expect(loadPersistedState(storage)).toBeNull();

    const recovered = loadOrSeedStateSync({ storage });
    expect(recovered.orders).toHaveLength(7);

    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(loadPersistedState(throwingStorage)).toBeNull();
    expect(savePersistedState(recovered, throwingStorage)).toBe(false);
  });

  it('supports async fetch seeding and falls back cleanly when fetch fails', async () => {
    const storage = createMemoryStorage();
    const mockFetch: typeof fetch = async () =>
      new Response(sampleCsvRaw, { status: 200 });

    const seeded = await loadOrSeedState({
      storage,
      fetchImpl: mockFetch,
      nowIso: '2026-11-10T08:00:00.000Z',
    });
    expect(seeded.orders).toHaveLength(7);

    const failingFetch: typeof fetch = async () => {
      throw new Error('Offline');
    };
    const resetOffline = await resetToSampleState({
      storage,
      fetchImpl: failingFetch,
      nowIso: '2026-11-10T09:00:00.000Z',
    });
    expect(resetOffline.orders).toHaveLength(7);
  });
});
