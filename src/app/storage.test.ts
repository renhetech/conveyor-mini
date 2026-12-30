import { describe, expect, it } from 'vitest';
import type { MachinePlacement } from '../sim/types';
import {
  clearLayout,
  loadCompletedLevels,
  loadLastLevelId,
  loadLayout,
  loadMuted,
  loadTheme,
  recordLevelCompletion,
  saveLastLevelId,
  saveLayout,
  saveMuted,
  saveTheme,
  STORAGE_KEYS,
  type StorageLike,
} from './storage';

function createMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string): string | null {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      data.set(key, value);
    },
    removeItem(key: string): void {
      data.delete(key);
    },
  };
}

function createThrowingStorage(): StorageLike {
  return {
    getItem(): string | null {
      throw new Error('storage blocked');
    },
    setItem(): void {
      throw new Error('quota exceeded');
    },
  };
}

describe('app/storage', () => {
  it('uses versioned conveyor-mini:v1:* keys', () => {
    expect(STORAGE_KEYS.theme).toBe('conveyor-mini:v1:theme');
    expect(STORAGE_KEYS.muted).toBe('conveyor-mini:v1:muted');
    expect(STORAGE_KEYS.lastLevelId).toBe('conveyor-mini:v1:lastLevelId');
    expect(STORAGE_KEYS.completedLevels).toBe('conveyor-mini:v1:completedLevels');
    expect(STORAGE_KEYS.layouts).toBe('conveyor-mini:v1:layouts');
  });

  it('round-trips theme, muted, and lastLevelId', () => {
    const store = createMemoryStorage();
    expect(loadTheme(store)).toBe('archival');
    expect(loadMuted(store)).toBe(false);
    expect(loadLastLevelId(store)).toBeNull();

    saveTheme('blueprint', store);
    saveMuted(true, store);
    saveLastLevelId('lv3', store);

    expect(loadTheme(store)).toBe('blueprint');
    expect(loadMuted(store)).toBe(true);
    expect(loadLastLevelId(store)).toBe('lv3');

    saveTheme('archival', store);
    saveMuted(false, store);
    expect(loadTheme(store)).toBe('archival');
    expect(loadMuted(store)).toBe(false);
  });

  it('handles corrupted JSON and invalid shapes gracefully', () => {
    const store = createMemoryStorage();
    store.setItem(STORAGE_KEYS.theme, 'neon-violet');
    store.setItem(STORAGE_KEYS.completedLevels, '{not-json');
    store.setItem(STORAGE_KEYS.layouts, '{broken');

    expect(loadTheme(store)).toBe('archival');
    expect(loadCompletedLevels(store)).toEqual({});
    expect(loadLayout('lv1', store)).toBeNull();

    store.setItem(
      STORAGE_KEYS.completedLevels,
      JSON.stringify({
        lv1: { bestTicks: -5, bestMachines: 2, completedAt: 10 },
        lv2: 'invalid',
        lv3: { bestTicks: 42, bestMachines: 12, completedAt: 123456 },
      }),
    );
    expect(loadCompletedLevels(store)).toEqual({
      lv3: { bestTicks: 42, bestMachines: 12, completedAt: 123456 },
    });

    store.setItem(
      STORAGE_KEYS.layouts,
      JSON.stringify({
        lv1: [
          { x: 2, y: 2, kind: 'belt', dir: 'E' },
          { x: 2.5, y: 2, kind: 'belt', dir: 'E' },
          { x: 3, y: 2, kind: 'unknown', dir: 'E' },
          { x: 4, y: 2, kind: 'processor', dir: 'S', mode: 'painter', paintColor: 'cobalt' },
        ],
      }),
    );
    expect(loadLayout('lv1', store)).toEqual([
      { x: 2, y: 2, kind: 'belt', dir: 'E' },
      { x: 4, y: 2, kind: 'processor', dir: 'S', mode: 'painter', paintColor: 'cobalt' },
    ]);
  });

  it('falls back safely when storage is missing or throws', () => {
    expect(loadTheme(null)).toBe('archival');
    expect(loadMuted(null)).toBe(false);
    expect(loadLastLevelId(null)).toBeNull();
    expect(loadCompletedLevels(null)).toEqual({});
    expect(loadLayout('lv1', null)).toBeNull();
    expect(() => saveTheme('blueprint', null)).not.toThrow();
    expect(() => saveLayout('lv1', [], null)).not.toThrow();

    const broken = createThrowingStorage();
    expect(loadTheme(broken)).toBe('archival');
    expect(loadMuted(broken)).toBe(false);
    expect(loadCompletedLevels(broken)).toEqual({});
    expect(() => saveMuted(true, broken)).not.toThrow();
    expect(() => recordLevelCompletion('lv1', 20, 6, broken)).not.toThrow();
  });

  it('tracks bestTicks and bestMachines per completed level', () => {
    const store = createMemoryStorage();

    recordLevelCompletion('lv1', 40, 8, store, 1000);
    expect(loadCompletedLevels(store).lv1).toEqual({
      bestTicks: 40,
      bestMachines: 8,
      completedAt: 1000,
    });

    // Slower run with more machines should not overwrite bests or timestamp
    recordLevelCompletion('lv1', 55, 10, store, 2000);
    expect(loadCompletedLevels(store).lv1).toEqual({
      bestTicks: 40,
      bestMachines: 8,
      completedAt: 1000,
    });

    // Faster run improves bestTicks
    recordLevelCompletion('lv1', 28, 9, store, 3000);
    expect(loadCompletedLevels(store).lv1).toEqual({
      bestTicks: 28,
      bestMachines: 8,
      completedAt: 3000,
    });

    // Fewer machines improves bestMachines independently
    recordLevelCompletion('lv1', 30, 6, store, 4000);
    expect(loadCompletedLevels(store).lv1).toEqual({
      bestTicks: 28,
      bestMachines: 6,
      completedAt: 4000,
    });
  });

  it('persists and clears layouts independently per level', () => {
    const store = createMemoryStorage();
    const lv1Layout: MachinePlacement[] = [
      { x: 2, y: 2, kind: 'belt', dir: 'E' },
      { x: 3, y: 2, kind: 'belt', dir: 'S' },
    ];
    const lv2Layout: MachinePlacement[] = [
      { x: 4, y: 2, kind: 'processor', dir: 'E', mode: 'cutter' },
      { x: 5, y: 2, kind: 'splitter', dir: 'E', filterShape: 'disc', filterColor: 'teal' },
    ];

    saveLayout('lv1', lv1Layout, store);
    saveLayout('lv2', lv2Layout, store);

    expect(loadLayout('lv1', store)).toEqual(lv1Layout);
    expect(loadLayout('lv2', store)).toEqual(lv2Layout);

    clearLayout('lv1', store);
    expect(loadLayout('lv1', store)).toBeNull();
    expect(loadLayout('lv2', store)).toEqual(lv2Layout);
  });

  it('strips tampered locked flags from saved player layouts', () => {
    const store = createMemoryStorage();
    store.setItem(
      STORAGE_KEYS.layouts,
      JSON.stringify({
        lv1: [
          { x: 2, y: 2, kind: 'belt', dir: 'E', locked: true },
          { x: 3, y: 2, kind: 'belt', dir: 'S', locked: false },
        ],
      }),
    );

    const loaded = loadLayout('lv1', store);
    expect(loaded).toEqual([
      { x: 2, y: 2, kind: 'belt', dir: 'E' },
      { x: 3, y: 2, kind: 'belt', dir: 'S' },
    ]);
    expect(loaded?.[0].locked).toBeUndefined();
    expect(loaded?.[1].locked).toBeUndefined();
  });
});
