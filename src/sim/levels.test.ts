import { describe, expect, it } from 'vitest';
import {
  applyPlacements,
  createSimState,
  itemKey,
  stepSimulation,
} from './engine';
import {
  ALL_LEVELS,
  LEVELS,
  SANDBOX_LEVEL,
  getLevelById,
} from './levels';
import type { LevelDef, ToolKind } from './types';

const VALID_TOOLS = new Set<ToolKind>([
  'belt',
  'splitter',
  'bridge',
  'cutter',
  'painter',
  'assembler',
  'trash',
  'spawner',
  'hub',
]);

function solveLevel(level: LevelDef, maxTicks = 200) {
  let state = createSimState(level);
  expect(level.solution).toBeDefined();
  state = applyPlacements(state, level.solution ?? []);
  const events = [];
  for (let i = 0; i < maxTicks; i++) {
    const res = stepSimulation(state);
    state = res.state;
    events.push(...res.events);
    if (state.completed) break;
  }
  return { state, events };
}

describe('level definitions', () => {
  it('defines 6 progressive campaign levels plus sandbox with unique ids', () => {
    expect(LEVELS).toHaveLength(6);
    expect(LEVELS.map((l) => l.id)).toEqual(['lv1', 'lv2', 'lv3', 'lv4', 'lv5', 'lv6']);
    expect(SANDBOX_LEVEL.id).toBe('sandbox');
    expect(SANDBOX_LEVEL.isSandbox).toBe(true);
    expect(ALL_LEVELS).toHaveLength(7);

    const ids = new Set(ALL_LEVELS.map((l) => l.id));
    expect(ids.size).toBe(ALL_LEVELS.length);

    expect(getLevelById('lv1')?.title).toBe('初启传动');
    expect(getLevelById('lv6')?.title).toBe('发条总装');
    expect(getLevelById('sandbox')?.isSandbox).toBe(true);
    expect(getLevelById('nonexistent')).toBeUndefined();
  });

  it('has valid bounds, non-overlapping fixed machines, and valid unlocked tools for every level', () => {
    for (const level of ALL_LEVELS) {
      expect(level.width).toBeGreaterThanOrEqual(6);
      expect(level.height).toBeGreaterThanOrEqual(5);
      expect(level.title.length).toBeGreaterThan(0);
      expect(level.subtitle.length).toBeGreaterThan(0);
      expect(level.hint.length).toBeGreaterThan(0);

      for (const tool of level.unlockedTools) {
        expect(VALID_TOOLS.has(tool)).toBe(true);
      }

      const occupied = new Set<string>();
      for (const m of level.fixedMachines) {
        expect(m.x).toBeGreaterThanOrEqual(0);
        expect(m.x).toBeLessThan(level.width);
        expect(m.y).toBeGreaterThanOrEqual(0);
        expect(m.y).toBeLessThan(level.height);
        const key = `${m.x},${m.y}`;
        expect(occupied.has(key), `${level.id} duplicate fixed cell at ${key}`).toBe(false);
        occupied.add(key);
      }

      if (level.solution) {
        const solCells = new Set<string>();
        for (const p of level.solution) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThan(level.width);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeLessThan(level.height);
          const key = `${p.x},${p.y}`;
          expect(occupied.has(key), `${level.id} solution collides with fixed cell at ${key}`).toBe(false);
          expect(solCells.has(key), `${level.id} duplicate solution cell at ${key}`).toBe(false);
          solCells.add(key);
        }
      }
    }
  });

  it('unlocks tools progressively across lv1-lv6 and unlocks all tools in sandbox', () => {
    expect(getLevelById('lv1')?.unlockedTools).toEqual(['belt']);
    expect(getLevelById('lv2')?.unlockedTools).toEqual(['belt', 'cutter']);
    expect(getLevelById('lv3')?.unlockedTools).toContain('splitter');
    expect(getLevelById('lv3')?.unlockedTools).toContain('painter');
    expect(getLevelById('lv3')?.unlockedTools).not.toContain('bridge');
    expect(getLevelById('lv4')?.unlockedTools).toContain('bridge');
    expect(getLevelById('lv4')?.unlockedTools).not.toContain('assembler');
    expect(getLevelById('lv5')?.unlockedTools).toContain('assembler');
    expect(getLevelById('lv6')?.unlockedTools).toContain('assembler');
    expect(getLevelById('lv6')?.unlockedTools).toContain('bridge');
    expect(SANDBOX_LEVEL.unlockedTools).toContain('spawner');
    expect(SANDBOX_LEVEL.unlockedTools).toContain('hub');
  });

  it.each(LEVELS)('proves official solution completes $id ($title) with zero rejections within 200 ticks', (level) => {
    const { state } = solveLevel(level, 200);
    expect(state.completed, `${level.id} did not complete (delivered=${JSON.stringify(state.delivered)})`).toBe(true);
    expect(state.completedTick).not.toBeNull();
    expect(state.completedTick!).toBeLessThanOrEqual(200);
    expect(state.rejected, `${level.id} rejected ${state.rejected} items`).toBe(0);

    for (const goal of level.orders) {
      expect(state.delivered[itemKey(goal.item)]).toBeGreaterThanOrEqual(goal.count);
    }
  });

  it('triggers each showcased mechanic event in the corresponding level solution', () => {
    const r2 = solveLevel(getLevelById('lv2')!);
    expect(r2.events.some((e) => e.type === 'cut')).toBe(true);

    const r3 = solveLevel(getLevelById('lv3')!);
    expect(r3.events.some((e) => e.type === 'cut')).toBe(true);
    expect(r3.events.some((e) => e.type === 'painted')).toBe(true);

    const r5 = solveLevel(getLevelById('lv5')!);
    expect(r5.events.some((e) => e.type === 'assembled')).toBe(true);

    const r6 = solveLevel(getLevelById('lv6')!);
    expect(r6.events.some((e) => e.type === 'cut')).toBe(true);
    expect(r6.events.some((e) => e.type === 'painted')).toBe(true);
    expect(r6.events.some((e) => e.type === 'assembled')).toBe(true);
  });
});
