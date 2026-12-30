import type {
  Axis,
  Direction,
  ItemDef,
  LevelDef,
  Machine,
  MachinePatch,
  MachinePlacement,
  PrevItemPos,
  SimEvent,
  SimItem,
  SimState,
  StepResult,
} from './types';

export function dirVec(dir: Direction): { dx: number; dy: number } {
  switch (dir) {
    case 'N':
      return { dx: 0, dy: -1 };
    case 'E':
      return { dx: 1, dy: 0 };
    case 'S':
      return { dx: 0, dy: 1 };
    case 'W':
      return { dx: -1, dy: 0 };
  }
}

export function rotateCW(dir: Direction): Direction {
  switch (dir) {
    case 'N':
      return 'E';
    case 'E':
      return 'S';
    case 'S':
      return 'W';
    case 'W':
      return 'N';
  }
}

export function rotateCCW(dir: Direction): Direction {
  switch (dir) {
    case 'N':
      return 'W';
    case 'W':
      return 'S';
    case 'S':
      return 'E';
    case 'E':
      return 'N';
  }
}

export function oppositeDir(dir: Direction): Direction {
  switch (dir) {
    case 'N':
      return 'S';
    case 'S':
      return 'N';
    case 'E':
      return 'W';
    case 'W':
      return 'E';
  }
}

export function axisOf(dir: Direction): Axis {
  return dir === 'E' || dir === 'W' ? 'H' : 'V';
}

export function cloneItemDef(item: ItemDef): ItemDef {
  const out: ItemDef = { shape: item.shape, color: item.color };
  if (item.baseShape !== undefined) out.baseShape = item.baseShape;
  if (item.accentColor !== undefined) out.accentColor = item.accentColor;
  return out;
}

export function itemKey(item: ItemDef): string {
  if (item.shape === 'assembled') {
    const base = item.baseShape ?? 'disc';
    const accent = item.accentColor ?? item.color;
    return `assembled:${item.color}:${base}:${accent}`;
  }
  return `${item.shape}:${item.color}`;
}

export function matchesOrder(item: ItemDef, orderItem: ItemDef): boolean {
  if (item.shape !== orderItem.shape || item.color !== orderItem.color) {
    return false;
  }
  if (orderItem.baseShape !== undefined && item.baseShape !== orderItem.baseShape) {
    return false;
  }
  if (orderItem.accentColor !== undefined && item.accentColor !== orderItem.accentColor) {
    return false;
  }
  return true;
}

export function isLevelComplete(state: SimState): boolean {
  const activeOrders = state.orders.filter((o) => o.count > 0);
  if (activeOrders.length === 0) return false;
  return activeOrders.every((goal) => (state.delivered[itemKey(goal.item)] ?? 0) >= goal.count);
}

export function inBounds(state: Pick<SimState, 'width' | 'height'>, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < state.width && y < state.height;
}

function cellIndex(width: number, x: number, y: number): number {
  return y * width + x;
}

export function getMachineAt(state: SimState, x: number, y: number): Machine | null {
  if (!inBounds(state, x, y)) return null;
  return state.machines[cellIndex(state.width, x, y)] ?? null;
}

function cloneSimItem(item: SimItem | null): SimItem | null {
  if (!item) return null;
  return { ...item };
}

function cloneMachine(machine: Machine | null): Machine | null {
  if (!machine) return null;
  switch (machine.kind) {
    case 'spawner':
      return {
        ...machine,
        pattern: machine.pattern.map(cloneItemDef),
        pendingItem: cloneSimItem(machine.pendingItem),
      };
    case 'belt':
      return {
        ...machine,
        item: cloneSimItem(machine.item),
      };
    case 'splitter':
      return {
        ...machine,
        item: cloneSimItem(machine.item),
      };
    case 'bridge':
      return {
        ...machine,
        primary: cloneSimItem(machine.primary),
        secondary: cloneSimItem(machine.secondary),
      };
    case 'processor':
      return {
        ...machine,
        output: cloneSimItem(machine.output),
        inputBase: cloneSimItem(machine.inputBase),
        inputCore: cloneSimItem(machine.inputCore),
      };
    case 'hub':
      return { ...machine };
    case 'trash':
      return { ...machine };
    case 'obstacle':
      return { ...machine };
  }
}

export function cloneSimState(state: SimState): SimState {
  const prevPositions: Record<number, PrevItemPos> = {};
  for (const key in state.prevPositions) {
    const pos = state.prevPositions[key];
    prevPositions[key] = { ...pos };
  }
  return {
    levelId: state.levelId,
    width: state.width,
    height: state.height,
    tick: state.tick,
    nextItemId: state.nextItemId,
    machines: state.machines.map(cloneMachine),
    orders: state.orders.map((o) => ({ item: cloneItemDef(o.item), count: o.count })),
    delivered: { ...state.delivered },
    rejected: state.rejected,
    trashed: state.trashed,
    produced: state.produced,
    completed: state.completed,
    completedTick: state.completedTick,
    prevPositions,
  };
}

function instantiateMachine(placement: MachinePlacement, defaultLocked: boolean): Machine {
  const locked = placement.locked ?? defaultLocked;
  const base = { x: placement.x, y: placement.y, dir: placement.dir, locked };
  switch (placement.kind) {
    case 'spawner':
      return {
        ...base,
        kind: 'spawner',
        pattern: (placement.pattern ?? [{ shape: 'disc', color: 'ivory' }]).map(cloneItemDef),
        interval: Math.max(1, placement.interval ?? 2),
        cooldown: 0,
        patternIdx: 0,
        pendingItem: null,
      };
    case 'belt':
      return {
        ...base,
        kind: 'belt',
        item: null,
        entryDir: oppositeDir(placement.dir),
      };
    case 'splitter': {
      const m: Machine = {
        ...base,
        kind: 'splitter',
        item: null,
        rrIndex: 0,
        entryDir: oppositeDir(placement.dir),
      };
      if (placement.filterShape !== undefined) m.filterShape = placement.filterShape;
      if (placement.filterColor !== undefined) m.filterColor = placement.filterColor;
      return m;
    }
    case 'bridge':
      return {
        ...base,
        kind: 'bridge',
        primary: null,
        secondary: null,
      };
    case 'processor': {
      const mode = placement.mode ?? 'cutter';
      const m: Machine = {
        ...base,
        kind: 'processor',
        mode,
        output: null,
        inputBase: null,
        inputCore: null,
        busyTicks: 0,
      };
      if (mode === 'painter') {
        m.paintColor = placement.paintColor ?? 'teal';
      } else if (placement.paintColor !== undefined) {
        m.paintColor = placement.paintColor;
      }
      return m;
    }
    case 'hub':
      return {
        ...base,
        kind: 'hub',
        lastStatus: 'idle',
      };
    case 'trash':
      return {
        ...base,
        kind: 'trash',
      };
    case 'obstacle':
      return {
        ...base,
        kind: 'obstacle',
      };
  }
}

export function createSimState(level: LevelDef): SimState {
  const machines: (Machine | null)[] = new Array(level.width * level.height).fill(null);
  const state: SimState = {
    levelId: level.id,
    width: level.width,
    height: level.height,
    tick: 0,
    nextItemId: 1,
    machines,
    orders: level.orders.map((o) => ({ item: cloneItemDef(o.item), count: o.count })),
    delivered: {},
    rejected: 0,
    trashed: 0,
    produced: 0,
    completed: false,
    completedTick: null,
    prevPositions: {},
  };

  for (const goal of state.orders) {
    state.delivered[itemKey(goal.item)] = 0;
  }

  for (const fixed of level.fixedMachines) {
    if (!inBounds(state, fixed.x, fixed.y)) continue;
    state.machines[cellIndex(state.width, fixed.x, fixed.y)] = instantiateMachine(fixed, true);
  }

  return state;
}

export function placeMachine(
  state: SimState,
  x: number,
  y: number,
  placement: Omit<MachinePlacement, 'x' | 'y'>,
): SimState {
  if (!inBounds(state, x, y)) return state;
  const existing = getMachineAt(state, x, y);
  if (existing?.locked) return state;

  const next = cloneSimState(state);
  next.machines[cellIndex(next.width, x, y)] = instantiateMachine({ ...placement, x, y }, false);
  return next;
}

export function removeMachine(state: SimState, x: number, y: number): SimState {
  if (!inBounds(state, x, y)) return state;
  const existing = getMachineAt(state, x, y);
  if (!existing || existing.locked) return state;

  const next = cloneSimState(state);
  next.machines[cellIndex(next.width, x, y)] = null;
  return next;
}

export function rotateMachine(state: SimState, x: number, y: number, steps = 1): SimState {
  if (!inBounds(state, x, y)) return state;
  const existing = getMachineAt(state, x, y);
  if (!existing || existing.locked) return state;
  if (existing.kind === 'obstacle' || existing.kind === 'hub' || existing.kind === 'trash') {
    return state;
  }

  const next = cloneSimState(state);
  const target = next.machines[cellIndex(next.width, x, y)];
  if (!target) return state;
  const normalized = ((steps % 4) + 4) % 4;
  let dir = target.dir;
  for (let i = 0; i < normalized; i++) {
    dir = rotateCW(dir);
  }
  target.dir = dir;
  if (target.kind === 'belt' && !target.item) {
    target.entryDir = oppositeDir(dir);
  }
  if (target.kind === 'splitter' && !target.item) {
    target.entryDir = oppositeDir(dir);
  }
  return next;
}

export function configureMachine(
  state: SimState,
  x: number,
  y: number,
  patch: MachinePatch,
): SimState {
  if (!inBounds(state, x, y)) return state;
  const existing = getMachineAt(state, x, y);
  if (!existing || existing.locked) return state;

  const next = cloneSimState(state);
  const target = next.machines[cellIndex(next.width, x, y)];
  if (!target) return state;

  if (patch.dir !== undefined) {
    target.dir = patch.dir;
    if (target.kind === 'belt' && !target.item) {
      target.entryDir = oppositeDir(patch.dir);
    }
    if (target.kind === 'splitter' && !target.item) {
      target.entryDir = oppositeDir(patch.dir);
    }
  }

  if (target.kind === 'splitter') {
    if ('filterShape' in patch) {
      if (patch.filterShape === undefined) {
        delete target.filterShape;
      } else {
        target.filterShape = patch.filterShape;
      }
    }
    if ('filterColor' in patch) {
      if (patch.filterColor === undefined) {
        delete target.filterColor;
      } else {
        target.filterColor = patch.filterColor;
      }
    }
  }

  if (target.kind === 'processor') {
    if (patch.mode !== undefined) {
      target.mode = patch.mode;
    }
    if (patch.paintColor !== undefined) {
      target.paintColor = patch.paintColor;
    }
  }

  if (target.kind === 'spawner') {
    if (patch.pattern !== undefined) {
      target.pattern = patch.pattern.map(cloneItemDef);
      target.patternIdx = 0;
    }
    if (patch.interval !== undefined) {
      target.interval = Math.max(1, patch.interval);
    }
  }

  return next;
}

export function serializeMachine(machine: Machine): MachinePlacement {
  const base: MachinePlacement = {
    x: machine.x,
    y: machine.y,
    kind: machine.kind,
    dir: machine.dir,
  };
  switch (machine.kind) {
    case 'spawner':
      base.pattern = machine.pattern.map(cloneItemDef);
      base.interval = machine.interval;
      break;
    case 'splitter':
      if (machine.filterShape !== undefined) base.filterShape = machine.filterShape;
      if (machine.filterColor !== undefined) base.filterColor = machine.filterColor;
      break;
    case 'processor':
      base.mode = machine.mode;
      if (machine.paintColor !== undefined) base.paintColor = machine.paintColor;
      break;
    default:
      break;
  }
  return base;
}

export function getEditablePlacements(state: SimState): MachinePlacement[] {
  const out: MachinePlacement[] = [];
  for (const machine of state.machines) {
    if (!machine || machine.locked) continue;
    out.push(serializeMachine(machine));
  }
  return out;
}

export function applyPlacements(state: SimState, placements: MachinePlacement[]): SimState {
  const next = cloneSimState(state);
  for (let i = 0; i < next.machines.length; i++) {
    const m = next.machines[i];
    if (m && !m.locked) {
      next.machines[i] = null;
    }
  }
  for (const p of placements) {
    if (!inBounds(next, p.x, p.y)) continue;
    const idx = cellIndex(next.width, p.x, p.y);
    if (next.machines[idx]?.locked) continue;
    next.machines[idx] = instantiateMachine(p, false);
  }
  return next;
}

function snapshotAndTickPrep(
  state: SimState,
  prevPositions: Record<number, PrevItemPos>,
): void {
  const capture = (item: SimItem | null) => {
    if (!item) return;
    item.fromX = item.x;
    item.fromY = item.y;
    prevPositions[item.id] = { x: item.x, y: item.y, travelDir: item.travelDir };
  };

  for (const m of state.machines) {
    if (!m) continue;
    switch (m.kind) {
      case 'spawner':
        capture(m.pendingItem);
        break;
      case 'belt':
        capture(m.item);
        break;
      case 'splitter':
        capture(m.item);
        break;
      case 'bridge':
        capture(m.primary);
        capture(m.secondary);
        break;
      case 'processor':
        if (m.busyTicks > 0) m.busyTicks -= 1;
        capture(m.output);
        capture(m.inputBase);
        capture(m.inputCore);
        break;
      default:
        break;
    }
  }
}

function tryDeliver(
  state: SimState,
  item: SimItem,
  fromX: number,
  fromY: number,
  travelDir: Direction,
  movedIds: Set<number>,
  events: SimEvent[],
): boolean {
  const { dx, dy } = dirVec(travelDir);
  const tx = fromX + dx;
  const ty = fromY + dy;
  if (!inBounds(state, tx, ty)) return false;

  const target = state.machines[cellIndex(state.width, tx, ty)];
  if (!target) return false;

  const fromSide = oppositeDir(travelDir);

  switch (target.kind) {
    case 'spawner':
    case 'obstacle':
      return false;

    case 'trash': {
      state.trashed += 1;
      movedIds.add(item.id);
      events.push({
        type: 'moved',
        tick: state.tick,
        x: tx,
        y: ty,
        fromX,
        fromY,
        item: cloneItemDef(item),
        itemId: item.id,
      });
      events.push({
        type: 'trashed',
        tick: state.tick,
        x: tx,
        y: ty,
        item: cloneItemDef(item),
        itemId: item.id,
      });
      return true;
    }

    case 'hub': {
      movedIds.add(item.id);
      events.push({
        type: 'moved',
        tick: state.tick,
        x: tx,
        y: ty,
        fromX,
        fromY,
        item: cloneItemDef(item),
        itemId: item.id,
      });

      const goal = state.orders.find(
        (g) => g.count > 0 && matchesOrder(item, g.item) && (state.delivered[itemKey(g.item)] ?? 0) < g.count,
      );

      if (goal) {
        const key = itemKey(goal.item);
        state.delivered[key] = (state.delivered[key] ?? 0) + 1;
        target.lastStatus = 'accepted';
        target.lastStatusTick = state.tick;
        events.push({
          type: 'delivered',
          tick: state.tick,
          x: tx,
          y: ty,
          item: cloneItemDef(item),
          itemId: item.id,
          orderKey: key,
        });
      } else {
        state.rejected += 1;
        target.lastStatus = 'rejected';
        target.lastStatusTick = state.tick;
        events.push({
          type: 'rejected',
          tick: state.tick,
          x: tx,
          y: ty,
          item: cloneItemDef(item),
          itemId: item.id,
        });
      }
      return true;
    }

    case 'belt': {
      if (target.item !== null) return false;
      item.fromX = fromX;
      item.fromY = fromY;
      item.x = tx;
      item.y = ty;
      item.travelDir = target.dir;
      target.item = item;
      target.entryDir = fromSide;
      movedIds.add(item.id);
      events.push({
        type: 'moved',
        tick: state.tick,
        x: tx,
        y: ty,
        fromX,
        fromY,
        item: cloneItemDef(item),
        itemId: item.id,
      });
      return true;
    }

    case 'splitter': {
      if (target.item !== null) return false;
      item.fromX = fromX;
      item.fromY = fromY;
      item.x = tx;
      item.y = ty;
      item.travelDir = travelDir;
      target.item = item;
      target.entryDir = fromSide;
      movedIds.add(item.id);
      events.push({
        type: 'moved',
        tick: state.tick,
        x: tx,
        y: ty,
        fromX,
        fromY,
        item: cloneItemDef(item),
        itemId: item.id,
      });
      return true;
    }

    case 'bridge': {
      const isPrimary = axisOf(travelDir) === axisOf(target.dir);
      if (isPrimary) {
        if (target.primary !== null) return false;
        target.primary = item;
      } else {
        if (target.secondary !== null) return false;
        target.secondary = item;
      }
      item.fromX = fromX;
      item.fromY = fromY;
      item.x = tx;
      item.y = ty;
      item.travelDir = travelDir;
      movedIds.add(item.id);
      events.push({
        type: 'moved',
        tick: state.tick,
        x: tx,
        y: ty,
        fromX,
        fromY,
        item: cloneItemDef(item),
        itemId: item.id,
      });
      return true;
    }

    case 'processor': {
      if (fromSide === target.dir) return false;

      if (target.mode === 'cutter') {
        if (target.output !== null) return false;
        item.fromX = fromX;
        item.fromY = fromY;
        item.x = tx;
        item.y = ty;
        item.travelDir = target.dir;
        events.push({
          type: 'moved',
          tick: state.tick,
          x: tx,
          y: ty,
          fromX,
          fromY,
          item: cloneItemDef(item),
          itemId: item.id,
        });
        if (item.shape === 'disc') {
          item.shape = 'cut_disc';
          events.push({
            type: 'cut',
            tick: state.tick,
            x: tx,
            y: ty,
            item: cloneItemDef(item),
            itemId: item.id,
          });
        }
        target.output = item;
        target.busyTicks = 1;
        movedIds.add(item.id);
        return true;
      }

      if (target.mode === 'painter') {
        if (target.output !== null) return false;
        item.fromX = fromX;
        item.fromY = fromY;
        item.x = tx;
        item.y = ty;
        item.travelDir = target.dir;
        events.push({
          type: 'moved',
          tick: state.tick,
          x: tx,
          y: ty,
          fromX,
          fromY,
          item: cloneItemDef(item),
          itemId: item.id,
        });
        const nextColor = target.paintColor ?? item.color;
        item.color = nextColor;
        target.output = item;
        target.busyTicks = 1;
        movedIds.add(item.id);
        events.push({
          type: 'painted',
          tick: state.tick,
          x: tx,
          y: ty,
          item: cloneItemDef(item),
          itemId: item.id,
          color: nextColor,
        });
        return true;
      }

      // Assembler: back port accepts disc/cut_disc, left/right side ports accept square.
      if (fromSide === oppositeDir(target.dir)) {
        if ((item.shape !== 'disc' && item.shape !== 'cut_disc') || target.inputBase !== null) {
          return false;
        }
        item.fromX = fromX;
        item.fromY = fromY;
        item.x = tx;
        item.y = ty;
        item.travelDir = target.dir;
        target.inputBase = item;
        movedIds.add(item.id);
        events.push({
          type: 'moved',
          tick: state.tick,
          x: tx,
          y: ty,
          fromX,
          fromY,
          item: cloneItemDef(item),
          itemId: item.id,
        });
        return true;
      }

      if (fromSide === rotateCCW(target.dir) || fromSide === rotateCW(target.dir)) {
        if (item.shape !== 'square' || target.inputCore !== null) {
          return false;
        }
        item.fromX = fromX;
        item.fromY = fromY;
        item.x = tx;
        item.y = ty;
        item.travelDir = target.dir;
        target.inputCore = item;
        movedIds.add(item.id);
        events.push({
          type: 'moved',
          tick: state.tick,
          x: tx,
          y: ty,
          fromX,
          fromY,
          item: cloneItemDef(item),
          itemId: item.id,
        });
        return true;
      }

      return false;
    }
  }
}

function stepSpawnersProduce(
  state: SimState,
  prevPositions: Record<number, PrevItemPos>,
  events: SimEvent[],
): void {
  for (const m of state.machines) {
    if (!m || m.kind !== 'spawner') continue;
    if (m.pendingItem !== null) continue;
    if (m.cooldown <= 0) {
      if (m.pattern.length > 0) {
        const def = m.pattern[m.patternIdx % m.pattern.length];
        const id = state.nextItemId++;
        const item: SimItem = {
          ...cloneItemDef(def),
          id,
          fromX: m.x,
          fromY: m.y,
          x: m.x,
          y: m.y,
          travelDir: m.dir,
        };
        m.pendingItem = item;
        m.patternIdx = (m.patternIdx + 1) % m.pattern.length;
        m.cooldown = Math.max(1, m.interval) - 1;
        state.produced += 1;
        prevPositions[id] = { x: m.x, y: m.y, travelDir: m.dir };
        events.push({
          type: 'spawned',
          tick: state.tick,
          x: m.x,
          y: m.y,
          item: cloneItemDef(item),
          itemId: id,
        });
      }
    } else {
      m.cooldown -= 1;
    }
  }
}

function runSingleTargetPass(
  state: SimState,
  movedIds: Set<number>,
  events: SimEvent[],
): boolean {
  let moved = false;

  for (const m of state.machines) {
    if (!m) continue;
    switch (m.kind) {
      case 'belt':
        if (m.item && !movedIds.has(m.item.id)) {
          if (tryDeliver(state, m.item, m.x, m.y, m.dir, movedIds, events)) {
            m.item = null;
            moved = true;
          }
        }
        break;

      case 'bridge':
        if (m.primary && !movedIds.has(m.primary.id)) {
          if (tryDeliver(state, m.primary, m.x, m.y, m.primary.travelDir, movedIds, events)) {
            m.primary = null;
            moved = true;
          }
        }
        if (m.secondary && !movedIds.has(m.secondary.id)) {
          if (tryDeliver(state, m.secondary, m.x, m.y, m.secondary.travelDir, movedIds, events)) {
            m.secondary = null;
            moved = true;
          }
        }
        break;

      case 'processor':
        if (m.output && !movedIds.has(m.output.id)) {
          if (tryDeliver(state, m.output, m.x, m.y, m.dir, movedIds, events)) {
            m.output = null;
            moved = true;
          }
        }
        break;

      case 'spawner':
        if (m.pendingItem && !movedIds.has(m.pendingItem.id)) {
          if (tryDeliver(state, m.pendingItem, m.x, m.y, m.dir, movedIds, events)) {
            m.pendingItem = null;
            moved = true;
          }
        }
        break;

      default:
        break;
    }
  }

  return moved;
}

function runSplitterPass(
  state: SimState,
  movedIds: Set<number>,
  events: SimEvent[],
): boolean {
  let moved = false;

  for (const m of state.machines) {
    if (!m || m.kind !== 'splitter') continue;
    if (!m.item || movedIds.has(m.item.id)) continue;

    const item = m.item;
    const hasFilter = m.filterShape !== undefined || m.filterColor !== undefined;

    if (hasFilter) {
      const shapeOk = m.filterShape === undefined || item.shape === m.filterShape;
      const colorOk = m.filterColor === undefined || item.color === m.filterColor;
      const candidates: Direction[] =
        shapeOk && colorOk ? [m.dir] : [rotateCW(m.dir), rotateCCW(m.dir)];

      for (const outDir of candidates) {
        if (tryDeliver(state, item, m.x, m.y, outDir, movedIds, events)) {
          m.item = null;
          moved = true;
          break;
        }
      }
    } else {
      const dirs: Direction[] = [rotateCCW(m.dir), m.dir, rotateCW(m.dir)];
      const start = ((m.rrIndex % 3) + 3) % 3;
      for (let offset = 0; offset < 3; offset++) {
        const idx = (start + offset) % 3;
        if (tryDeliver(state, item, m.x, m.y, dirs[idx], movedIds, events)) {
          m.item = null;
          m.rrIndex = (idx + 1) % 3;
          moved = true;
          break;
        }
      }
    }
  }

  return moved;
}

function runAssemblers(
  state: SimState,
  movedIds: Set<number>,
  events: SimEvent[],
): void {
  for (const m of state.machines) {
    if (!m || m.kind !== 'processor' || m.mode !== 'assembler') continue;
    if (!m.inputBase || !m.inputCore || m.output !== null) continue;

    const id = state.nextItemId++;
    const baseShape: 'disc' | 'cut_disc' = m.inputBase.shape === 'cut_disc' ? 'cut_disc' : 'disc';
    const assembled: SimItem = {
      id,
      shape: 'assembled',
      color: m.inputBase.color,
      baseShape,
      accentColor: m.inputCore.color,
      fromX: m.x,
      fromY: m.y,
      x: m.x,
      y: m.y,
      travelDir: m.dir,
    };

    m.inputBase = null;
    m.inputCore = null;
    m.output = assembled;
    m.busyTicks = 1;
    movedIds.add(id);

    events.push({
      type: 'assembled',
      tick: state.tick,
      x: m.x,
      y: m.y,
      item: cloneItemDef(assembled),
      itemId: id,
    });
  }
}

export function stepSimulation(prevState: SimState): StepResult {
  const state = cloneSimState(prevState);
  state.tick += 1;

  const events: SimEvent[] = [];
  const prevPositions: Record<number, PrevItemPos> = {};
  const movedIds = new Set<number>();

  snapshotAndTickPrep(state, prevPositions);
  stepSpawnersProduce(state, prevPositions, events);

  // Relax single-target conveyors to quiescence before splitters choose targets,
  // so splitters always see real downstream availability while chains move in unison.
  const maxOuter = state.width * state.height + 2;
  for (let outer = 0; outer < maxOuter; outer++) {
    let innerMoved = false;
    for (let inner = 0; inner < maxOuter; inner++) {
      if (!runSingleTargetPass(state, movedIds, events)) break;
      innerMoved = true;
    }
    const splitterMoved = runSplitterPass(state, movedIds, events);
    if (!innerMoved && !splitterMoved) break;
  }

  runAssemblers(state, movedIds, events);

  state.prevPositions = prevPositions;

  if (!state.completed && isLevelComplete(state)) {
    state.completed = true;
    state.completedTick = state.tick;
    const hub = state.machines.find((m) => m?.kind === 'hub');
    events.push({
      type: 'level_complete',
      tick: state.tick,
      x: hub ? hub.x : 0,
      y: hub ? hub.y : 0,
    });
  }

  return { state, events };
}
