import type { Direction, ItemColor, ItemDef, ItemShape, MachineKind, MachinePlacement, ProcessorMode } from '../sim/types';
import type { ThemeName } from '../render/themes';

export const STORAGE_PREFIX = 'conveyor-mini:v1:';

export const STORAGE_KEYS = {
  theme: `${STORAGE_PREFIX}theme`,
  muted: `${STORAGE_PREFIX}muted`,
  lastLevelId: `${STORAGE_PREFIX}lastLevelId`,
  completedLevels: `${STORAGE_PREFIX}completedLevels`,
  layouts: `${STORAGE_PREFIX}layouts`,
} as const;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface CompletedLevelRecord {
  bestTicks: number;
  bestMachines: number;
  completedAt: number;
}

const VALID_DIRECTIONS = new Set<string>(['N', 'E', 'S', 'W']);
const VALID_KINDS = new Set<string>([
  'spawner',
  'belt',
  'splitter',
  'bridge',
  'processor',
  'hub',
  'trash',
  'obstacle',
]);
const VALID_MODES = new Set<string>(['cutter', 'painter', 'assembler']);
const VALID_SHAPES = new Set<string>(['disc', 'square', 'cut_disc', 'assembled']);
const VALID_BASE_SHAPES = new Set<string>(['disc', 'cut_disc']);
const VALID_COLORS = new Set<string>(['ivory', 'teal', 'vermilion', 'cobalt', 'brass']);

function resolveStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) {
    return explicit;
  }
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null;
    }
    const candidate = (globalThis as { localStorage?: StorageLike }).localStorage;
    if (!candidate || typeof candidate.getItem !== 'function' || typeof candidate.setItem !== 'function') {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

function safeGet(storage: StorageLike | null, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: StorageLike | null, key: string, value: string): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseItemDef(raw: unknown): ItemDef | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.shape !== 'string' || !VALID_SHAPES.has(raw.shape)) return null;
  if (typeof raw.color !== 'string' || !VALID_COLORS.has(raw.color)) return null;

  const item: ItemDef = {
    shape: raw.shape as ItemShape,
    color: raw.color as ItemColor,
  };
  if (raw.baseShape !== undefined) {
    if (typeof raw.baseShape !== 'string' || !VALID_BASE_SHAPES.has(raw.baseShape)) return null;
    item.baseShape = raw.baseShape as 'disc' | 'cut_disc';
  }
  if (raw.accentColor !== undefined) {
    if (typeof raw.accentColor !== 'string' || !VALID_COLORS.has(raw.accentColor)) return null;
    item.accentColor = raw.accentColor as ItemColor;
  }
  return item;
}

function parsePlacement(raw: unknown): MachinePlacement | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.x !== 'number' ||
    typeof raw.y !== 'number' ||
    !Number.isInteger(raw.x) ||
    !Number.isInteger(raw.y)
  ) {
    return null;
  }
  if (typeof raw.kind !== 'string' || !VALID_KINDS.has(raw.kind)) return null;
  if (typeof raw.dir !== 'string' || !VALID_DIRECTIONS.has(raw.dir)) return null;

  const out: MachinePlacement = {
    x: raw.x,
    y: raw.y,
    kind: raw.kind as MachineKind,
    dir: raw.dir as Direction,
  };

  if (typeof raw.locked === 'boolean') {
    out.locked = raw.locked;
  }
  if (raw.mode !== undefined) {
    if (typeof raw.mode !== 'string' || !VALID_MODES.has(raw.mode)) return null;
    out.mode = raw.mode as ProcessorMode;
  }
  if (raw.paintColor !== undefined) {
    if (typeof raw.paintColor !== 'string' || !VALID_COLORS.has(raw.paintColor)) return null;
    out.paintColor = raw.paintColor as ItemColor;
  }
  if (raw.filterShape !== undefined) {
    if (typeof raw.filterShape !== 'string' || !VALID_SHAPES.has(raw.filterShape)) return null;
    out.filterShape = raw.filterShape as ItemShape;
  }
  if (raw.filterColor !== undefined) {
    if (typeof raw.filterColor !== 'string' || !VALID_COLORS.has(raw.filterColor)) return null;
    out.filterColor = raw.filterColor as ItemColor;
  }
  if (raw.interval !== undefined) {
    if (typeof raw.interval !== 'number' || !Number.isInteger(raw.interval) || raw.interval < 1) {
      return null;
    }
    out.interval = raw.interval;
  }
  if (raw.pattern !== undefined) {
    if (!Array.isArray(raw.pattern)) return null;
    const parsedPattern: ItemDef[] = [];
    for (const entry of raw.pattern) {
      const item = parseItemDef(entry);
      if (!item) return null;
      parsedPattern.push(item);
    }
    out.pattern = parsedPattern;
  }

  return out;
}

function readJson(storage: StorageLike | null, key: string): unknown {
  const raw = safeGet(storage, key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function loadTheme(storage?: StorageLike | null): ThemeName {
  const raw = safeGet(resolveStorage(storage), STORAGE_KEYS.theme);
  return raw === 'blueprint' ? 'blueprint' : 'archival';
}

export function saveTheme(theme: ThemeName, storage?: StorageLike | null): void {
  safeSet(resolveStorage(storage), STORAGE_KEYS.theme, theme);
}

export function loadMuted(storage?: StorageLike | null): boolean {
  const raw = safeGet(resolveStorage(storage), STORAGE_KEYS.muted);
  return raw === 'true' || raw === '1';
}

export function saveMuted(muted: boolean, storage?: StorageLike | null): void {
  safeSet(resolveStorage(storage), STORAGE_KEYS.muted, muted ? 'true' : 'false');
}

export function loadLastLevelId(storage?: StorageLike | null): string | null {
  const raw = safeGet(resolveStorage(storage), STORAGE_KEYS.lastLevelId);
  if (!raw || raw.trim().length === 0) return null;
  return raw;
}

export function saveLastLevelId(levelId: string, storage?: StorageLike | null): void {
  safeSet(resolveStorage(storage), STORAGE_KEYS.lastLevelId, levelId);
}

export function loadCompletedLevels(
  storage?: StorageLike | null,
): Record<string, CompletedLevelRecord> {
  const parsed = readJson(resolveStorage(storage), STORAGE_KEYS.completedLevels);
  if (!isRecord(parsed)) return {};

  const out: Record<string, CompletedLevelRecord> = {};
  for (const [levelId, val] of Object.entries(parsed)) {
    if (!isRecord(val)) continue;
    const { bestTicks, bestMachines, completedAt } = val;
    if (
      typeof bestTicks !== 'number' ||
      !Number.isFinite(bestTicks) ||
      bestTicks < 0 ||
      typeof bestMachines !== 'number' ||
      !Number.isFinite(bestMachines) ||
      bestMachines < 0 ||
      typeof completedAt !== 'number' ||
      !Number.isFinite(completedAt)
    ) {
      continue;
    }
    out[levelId] = {
      bestTicks: Math.round(bestTicks),
      bestMachines: Math.round(bestMachines),
      completedAt: Math.round(completedAt),
    };
  }
  return out;
}

export function recordLevelCompletion(
  levelId: string,
  ticks: number,
  machines: number,
  storage?: StorageLike | null,
  now = Date.now(),
): Record<string, CompletedLevelRecord> {
  const store = resolveStorage(storage);
  const current = loadCompletedLevels(store);
  const safeTicks = Math.max(0, Math.round(ticks));
  const safeMachines = Math.max(0, Math.round(machines));
  const prev = current[levelId];

  if (!prev) {
    current[levelId] = {
      bestTicks: safeTicks,
      bestMachines: safeMachines,
      completedAt: Math.round(now),
    };
  } else {
    const improvedTicks = safeTicks < prev.bestTicks;
    const improvedMachines = safeMachines < prev.bestMachines;
    current[levelId] = {
      bestTicks: improvedTicks ? safeTicks : prev.bestTicks,
      bestMachines: improvedMachines ? safeMachines : prev.bestMachines,
      completedAt: improvedTicks || improvedMachines ? Math.round(now) : prev.completedAt,
    };
  }

  safeSet(store, STORAGE_KEYS.completedLevels, JSON.stringify(current));
  return current;
}

export function loadAllLayouts(
  storage?: StorageLike | null,
): Record<string, MachinePlacement[]> {
  const parsed = readJson(resolveStorage(storage), STORAGE_KEYS.layouts);
  if (!isRecord(parsed)) return {};

  const out: Record<string, MachinePlacement[]> = {};
  for (const [levelId, rawList] of Object.entries(parsed)) {
    if (!Array.isArray(rawList)) continue;
    const placements: MachinePlacement[] = [];
    for (const entry of rawList) {
      const p = parsePlacement(entry);
      if (p) placements.push(p);
    }
    out[levelId] = placements;
  }
  return out;
}

export function loadLayout(
  levelId: string,
  storage?: StorageLike | null,
): MachinePlacement[] | null {
  const all = loadAllLayouts(storage);
  return Object.prototype.hasOwnProperty.call(all, levelId) ? all[levelId] : null;
}

export function saveLayout(
  levelId: string,
  placements: MachinePlacement[],
  storage?: StorageLike | null,
): void {
  const store = resolveStorage(storage);
  const all = loadAllLayouts(store);
  all[levelId] = placements;
  safeSet(store, STORAGE_KEYS.layouts, JSON.stringify(all));
}

export function clearLayout(levelId: string, storage?: StorageLike | null): void {
  const store = resolveStorage(storage);
  const all = loadAllLayouts(store);
  if (!Object.prototype.hasOwnProperty.call(all, levelId)) return;
  delete all[levelId];
  safeSet(store, STORAGE_KEYS.layouts, JSON.stringify(all));
}
