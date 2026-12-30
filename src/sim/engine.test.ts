import { describe, expect, it } from 'vitest';
import {
  applyPlacements,
  axisOf,
  cloneSimState,
  configureMachine,
  createSimState,
  dirVec,
  getEditablePlacements,
  getMachineAt,
  isLevelComplete,
  itemKey,
  matchesOrder,
  oppositeDir,
  placeMachine,
  removeMachine,
  rotateCCW,
  rotateCW,
  rotateMachine,
  stepSimulation,
} from './engine';
import type { LevelDef, SimState } from './types';

function makeEmptyLevel(overrides: Partial<LevelDef> = {}): LevelDef {
  return {
    id: 'test-level',
    title: 'Test',
    subtitle: '',
    hint: '',
    width: 8,
    height: 6,
    fixedMachines: [],
    orders: [],
    unlockedTools: ['belt', 'splitter', 'bridge', 'cutter', 'painter', 'assembler', 'trash'],
    ...overrides,
  };
}

function runTicks(initial: SimState, ticks: number) {
  let state = initial;
  const allEvents = [];
  for (let i = 0; i < ticks; i++) {
    const res = stepSimulation(state);
    state = res.state;
    allEvents.push(...res.events);
  }
  return { state, events: allEvents };
}

function runUntilComplete(initial: SimState, maxTicks: number) {
  let state = initial;
  const allEvents = [];
  for (let i = 0; i < maxTicks; i++) {
    const res = stepSimulation(state);
    state = res.state;
    allEvents.push(...res.events);
    if (state.completed) break;
  }
  return { state, events: allEvents };
}

describe('direction helpers', () => {
  it('computes direction vectors, rotations, opposites, and axes', () => {
    expect(dirVec('N')).toEqual({ dx: 0, dy: -1 });
    expect(dirVec('E')).toEqual({ dx: 1, dy: 0 });
    expect(dirVec('S')).toEqual({ dx: 0, dy: 1 });
    expect(dirVec('W')).toEqual({ dx: -1, dy: 0 });

    expect(rotateCW('N')).toBe('E');
    expect(rotateCW('E')).toBe('S');
    expect(rotateCW('S')).toBe('W');
    expect(rotateCW('W')).toBe('N');

    expect(rotateCCW('N')).toBe('W');
    expect(rotateCCW('W')).toBe('S');
    expect(rotateCCW('S')).toBe('E');
    expect(rotateCCW('E')).toBe('N');

    expect(oppositeDir('N')).toBe('S');
    expect(oppositeDir('S')).toBe('N');
    expect(oppositeDir('E')).toBe('W');
    expect(oppositeDir('W')).toBe('E');

    expect(axisOf('E')).toBe('H');
    expect(axisOf('W')).toBe('H');
    expect(axisOf('N')).toBe('V');
    expect(axisOf('S')).toBe('V');
  });
});

describe('itemKey and matchesOrder', () => {
  it('produces canonical keys and matches simple and assembled items', () => {
    expect(itemKey({ shape: 'disc', color: 'teal' })).toBe('disc:teal');
    expect(itemKey({ shape: 'cut_disc', color: 'vermilion' })).toBe('cut_disc:vermilion');

    const a1 = { shape: 'assembled' as const, color: 'ivory' as const, baseShape: 'disc' as const, accentColor: 'cobalt' as const };
    const a2 = { shape: 'assembled' as const, color: 'ivory' as const, baseShape: 'cut_disc' as const, accentColor: 'cobalt' as const };
    const a3 = { shape: 'assembled' as const, color: 'ivory' as const, baseShape: 'disc' as const, accentColor: 'brass' as const };

    expect(itemKey(a1)).not.toBe(itemKey(a2));
    expect(itemKey(a1)).not.toBe(itemKey(a3));
    expect(matchesOrder(a1, a1)).toBe(true);
    expect(matchesOrder(a1, a2)).toBe(false);
    expect(matchesOrder(a1, a3)).toBe(false);
    expect(matchesOrder({ shape: 'disc', color: 'teal' }, { shape: 'disc', color: 'teal' })).toBe(true);
    expect(matchesOrder({ shape: 'disc', color: 'teal' }, { shape: 'disc', color: 'brass' })).toBe(false);
  });
});

describe('grid editing & immutability', () => {
  it('protects locked machines from place, remove, rotate, and configure', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 0, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'ivory' }], interval: 2 },
        { x: 3, y: 0, kind: 'hub', dir: 'W' },
        { x: 2, y: 2, kind: 'obstacle', dir: 'N' },
      ],
    });
    const s0 = createSimState(level);

    const s1 = placeMachine(s0, 0, 0, { kind: 'belt', dir: 'S' });
    const s2 = removeMachine(s1, 3, 0);
    const s3 = rotateMachine(s2, 0, 0);
    const s4 = configureMachine(s3, 0, 0, { interval: 10 });
    const s5 = placeMachine(s4, 2, 2, { kind: 'belt', dir: 'E' });

    expect(getMachineAt(s5, 0, 0)?.kind).toBe('spawner');
    expect(getMachineAt(s5, 0, 0)?.dir).toBe('E');
    const sp = getMachineAt(s5, 0, 0);
    if (sp?.kind === 'spawner') expect(sp.interval).toBe(2);
    expect(getMachineAt(s5, 3, 0)?.kind).toBe('hub');
    expect(getMachineAt(s5, 2, 2)?.kind).toBe('obstacle');
  });

  it('keeps snapshots immutable across edits and stepSimulation for undo/redo', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 0, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'teal' }], interval: 1 },
      ],
      orders: [{ item: { shape: 'disc', color: 'teal' }, count: 2 }],
    });
    const s0 = createSimState(level);
    const s1 = placeMachine(s0, 1, 0, { kind: 'belt', dir: 'E' });
    expect(getMachineAt(s0, 1, 0)).toBeNull();
    expect(getMachineAt(s1, 1, 0)?.kind).toBe('belt');

    const snapshot = cloneSimState(s1);
    const { state: s2 } = stepSimulation(s1);
    expect(s1.tick).toBe(0);
    expect(s2.tick).toBe(1);
    expect(snapshot.tick).toBe(0);
    const b1 = getMachineAt(s1, 1, 0);
    const b2 = getMachineAt(s2, 1, 0);
    expect(b1?.kind === 'belt' && b1.item).toBeNull();
    expect(b2?.kind === 'belt' && b2.item?.color).toBe('teal');

    const s3 = rotateMachine(s1, 1, 0);
    expect(getMachineAt(s1, 1, 0)?.dir).toBe('E');
    expect(getMachineAt(s3, 1, 0)?.dir).toBe('S');

    const s4 = removeMachine(s3, 1, 0);
    expect(getMachineAt(s3, 1, 0)?.kind).toBe('belt');
    expect(getMachineAt(s4, 1, 0)).toBeNull();
  });

  it('round-trips editable placements with applyPlacements without touching locked cells', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 0, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'ivory' }], interval: 2 },
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 0, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 2, 0, { kind: 'splitter', dir: 'E', filterShape: 'disc', filterColor: 'teal' });
    s = placeMachine(s, 3, 0, { kind: 'processor', dir: 'E', mode: 'painter', paintColor: 'cobalt' });

    const editable = getEditablePlacements(s);
    expect(editable).toHaveLength(3);
    expect(editable.some((p) => p.kind === 'spawner')).toBe(false);

    const fresh = createSimState(level);
    const restored = applyPlacements(fresh, editable);
    expect(getMachineAt(restored, 0, 0)?.kind).toBe('spawner');
    expect(getMachineAt(restored, 1, 0)?.kind).toBe('belt');
    const sp = getMachineAt(restored, 2, 0);
    expect(sp?.kind).toBe('splitter');
    if (sp?.kind === 'splitter') {
      expect(sp.filterShape).toBe('disc');
      expect(sp.filterColor).toBe('teal');
    }
    const pr = getMachineAt(restored, 3, 0);
    expect(pr?.kind).toBe('processor');
    if (pr?.kind === 'processor') {
      expect(pr.mode).toBe('painter');
      expect(pr.paintColor).toBe('cobalt');
    }
  });
});

describe('belt chains, spawner pattern, and backpressure', () => {
  it('advances a full 3-belt chain simultaneously in 1 tick with smooth fromX/fromY', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 0, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'ivory' }], interval: 1 },
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 0, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 2, 0, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 3, 0, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 4, 0, { kind: 'belt', dir: 'E' });

    // Tick 1: spawner -> (1,0)
    let r = stepSimulation(s);
    s = r.state;
    const b1 = getMachineAt(s, 1, 0);
    expect(b1?.kind === 'belt' && b1.item?.id).toBe(1);

    // Tick 2: item 1 moves (1->2), item 2 spawns->(1,0)
    r = stepSimulation(s);
    s = r.state;
    expect(getMachineAt(s, 1, 0)?.kind === 'belt' && (getMachineAt(s, 1, 0) as any).item?.id).toBe(2);
    expect(getMachineAt(s, 2, 0)?.kind === 'belt' && (getMachineAt(s, 2, 0) as any).item?.id).toBe(1);

    // Tick 3: item 1 (2->3), item 2 (1->2), item 3 spawns->(1,0)
    r = stepSimulation(s);
    s = r.state;
    expect((getMachineAt(s, 1, 0) as any).item?.id).toBe(3);
    expect((getMachineAt(s, 2, 0) as any).item?.id).toBe(2);
    expect((getMachineAt(s, 3, 0) as any).item?.id).toBe(1);

    // Tick 4: ALL THREE items shift simultaneously (3->4, 2->3, 1->2) and item 4 enters (1,0)!
    r = stepSimulation(s);
    s = r.state;
    const m1 = (getMachineAt(s, 1, 0) as any).item;
    const m2 = (getMachineAt(s, 2, 0) as any).item;
    const m3 = (getMachineAt(s, 3, 0) as any).item;
    const m4 = (getMachineAt(s, 4, 0) as any).item;
    expect([m1.id, m2.id, m3.id, m4.id]).toEqual([4, 3, 2, 1]);
    expect(m2.fromX).toBe(1);
    expect(m2.x).toBe(2);
    expect(m3.fromX).toBe(2);
    expect(m3.x).toBe(3);
    expect(m4.fromX).toBe(3);
    expect(m4.x).toBe(4);
    expect(s.prevPositions[1]).toEqual({ x: 3, y: 0, travelDir: 'E' });
  });

  it('stalls with backpressure without losing items when downstream is blocked', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 0, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'teal' }, { shape: 'square', color: 'brass' }], interval: 1 },
        { x: 3, y: 0, kind: 'obstacle', dir: 'W' },
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 0, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 2, 0, { kind: 'belt', dir: 'E' });

    const { state } = runTicks(s, 10);
    const sp = getMachineAt(state, 0, 0);
    const b1 = getMachineAt(state, 1, 0);
    const b2 = getMachineAt(state, 2, 0);

    // Belt 2 holds item 1 (disc teal), belt 1 holds item 2 (square brass), spawner holds pending item 3 (disc teal).
    expect(b2?.kind === 'belt' && b2.item?.id).toBe(1);
    expect(b1?.kind === 'belt' && b1.item?.id).toBe(2);
    expect(sp?.kind === 'spawner' && sp.pendingItem?.id).toBe(3);
    expect(state.produced).toBe(3);
    expect(state.trashed).toBe(0);
    expect(state.rejected).toBe(0);

    // Clearing obstacle unblocks the exact buffered items without loss.
    const unblockedLevel = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 0, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'teal' }, { shape: 'square', color: 'brass' }], interval: 1 },
      ],
    });
    let u = createSimState(unblockedLevel);
    u = placeMachine(u, 1, 0, { kind: 'belt', dir: 'E' });
    u = placeMachine(u, 2, 0, { kind: 'belt', dir: 'E' });
    u = placeMachine(u, 3, 0, { kind: 'hub', dir: 'W' });
    u.orders = [
      { item: { shape: 'disc', color: 'teal' }, count: 2 },
      { item: { shape: 'square', color: 'brass' }, count: 1 },
    ];
    const done = runTicks(u, 8);
    expect(done.state.completed).toBe(true);
    expect(done.state.delivered['disc:teal']).toBe(2);
    expect(done.state.delivered['square:brass']).toBe(1);
  });

  it('tracks entryDir on corner belts for smooth curved rendering', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 0, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'ivory' }], interval: 2 },
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 0, { kind: 'belt', dir: 'S' }); // enters from W, exits S
    s = placeMachine(s, 1, 1, { kind: 'belt', dir: 'E' }); // enters from N, exits E

    const r1 = stepSimulation(s);
    const b1 = getMachineAt(r1.state, 1, 0);
    expect(b1?.kind === 'belt' && b1.entryDir).toBe('W');

    const r2 = stepSimulation(r1.state);
    const b2 = getMachineAt(r2.state, 1, 1);
    expect(b2?.kind === 'belt' && b2.entryDir).toBe('N');
  });
});

describe('splitter routing', () => {
  it('distributes items evenly round-robin across [left, straight, right]', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 2, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'ivory' }], interval: 1 },
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 2, { kind: 'splitter', dir: 'E' });
    // left = N (1,1), straight = E (2,2), right = S (1,3)
    s = placeMachine(s, 1, 1, { kind: 'hub', dir: 'S' });
    s = placeMachine(s, 2, 2, { kind: 'hub', dir: 'W' });
    s = placeMachine(s, 1, 3, { kind: 'hub', dir: 'N' });

    const leftIds: number[] = [];
    const straightIds: number[] = [];
    const rightIds: number[] = [];
    for (let i = 0; i < 10; i++) {
      const res = stepSimulation(s);
      s = res.state;
      for (const ev of res.events) {
        if (ev.type === 'rejected' || ev.type === 'delivered') {
          if (ev.x === 1 && ev.y === 1) leftIds.push(ev.itemId!);
          if (ev.x === 2 && ev.y === 2) straightIds.push(ev.itemId!);
          if (ev.x === 1 && ev.y === 3) rightIds.push(ev.itemId!);
        }
      }
    }
    expect(leftIds).toEqual([1, 4, 7]);
    expect(straightIds).toEqual([2, 5, 8]);
    expect(rightIds).toEqual([3, 6, 9]);
  });

  it('routes matching items straight and non-matching right then left when filter is configured', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        {
          x: 0,
          y: 2,
          kind: 'spawner',
          dir: 'E',
          pattern: [
            { shape: 'disc', color: 'teal' },
            { shape: 'disc', color: 'vermilion' },
          ],
          interval: 1,
        },
      ],
      orders: [{ item: { shape: 'disc', color: 'teal' }, count: 3 }],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 2, { kind: 'splitter', dir: 'E', filterColor: 'teal' });
    s = placeMachine(s, 2, 2, { kind: 'hub', dir: 'W' }); // matching output
    s = placeMachine(s, 1, 3, { kind: 'trash', dir: 'N' }); // right = non-matching output
    s = placeMachine(s, 1, 1, { kind: 'belt', dir: 'N' }); // left unused if right is open

    const { state } = runUntilComplete(s, 12);
    expect(state.completed).toBe(true);
    expect(state.delivered['disc:teal']).toBe(3);
    expect(state.rejected).toBe(0);
    expect(state.trashed).toBeGreaterThanOrEqual(2);
  });

  it('does not leak filtered matching items to reject branch when straight is blocked', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 2, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'teal' }], interval: 1 },
        { x: 2, y: 2, kind: 'obstacle', dir: 'W' },
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 2, { kind: 'splitter', dir: 'E', filterColor: 'teal' });
    s = placeMachine(s, 1, 3, { kind: 'trash', dir: 'N' });

    const { state } = runTicks(s, 6);
    expect(state.trashed).toBe(0);
    const sp = getMachineAt(state, 1, 2);
    expect(sp?.kind === 'splitter' && sp.item?.color).toBe('teal');
  });
});

describe('bridge dual-axis crossing', () => {
  it('transports orthogonal streams simultaneously with zero cross-lane mixing', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 2, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'teal' }], interval: 1 },
        { x: 2, y: 0, kind: 'spawner', dir: 'S', pattern: [{ shape: 'square', color: 'vermilion' }], interval: 1 },
      ],
      orders: [
        { item: { shape: 'disc', color: 'teal' }, count: 4 },
        { item: { shape: 'square', color: 'vermilion' }, count: 4 },
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 2, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 2, 1, { kind: 'belt', dir: 'S' });
    s = placeMachine(s, 2, 2, { kind: 'bridge', dir: 'E' }); // primary=H, secondary=V
    s = placeMachine(s, 3, 2, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 4, 2, { kind: 'hub', dir: 'W' });
    s = placeMachine(s, 2, 3, { kind: 'belt', dir: 'S' });
    s = placeMachine(s, 2, 4, { kind: 'hub', dir: 'N' });

    const { state } = runUntilComplete(s, 15);
    expect(state.completed).toBe(true);
    expect(state.delivered['disc:teal']).toBe(4);
    expect(state.delivered['square:vermilion']).toBe(4);
    expect(state.rejected).toBe(0);
  });

  it('backpressures only the blocked axis without stalling the orthogonal axis', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 2, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'teal' }], interval: 1 },
        { x: 2, y: 0, kind: 'spawner', dir: 'S', pattern: [{ shape: 'square', color: 'brass' }], interval: 1 },
        { x: 3, y: 2, kind: 'obstacle', dir: 'W' }, // blocks horizontal lane only
      ],
      orders: [{ item: { shape: 'square', color: 'brass' }, count: 3 }],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 2, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 2, 1, { kind: 'belt', dir: 'S' });
    s = placeMachine(s, 2, 2, { kind: 'bridge', dir: 'E' });
    s = placeMachine(s, 2, 3, { kind: 'hub', dir: 'N' });

    const { state } = runTicks(s, 12);
    expect(state.completed).toBe(true);
    expect(state.delivered['square:brass']).toBe(3);
    const br = getMachineAt(state, 2, 2);
    expect(br?.kind === 'bridge' && br.primary?.shape).toBe('disc');
  });
});

describe('processors (cutter, painter, assembler)', () => {
  it('cuts discs into cut_discs while passing non-discs through unchanged', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        {
          x: 0,
          y: 0,
          kind: 'spawner',
          dir: 'E',
          pattern: [
            { shape: 'disc', color: 'ivory' },
            { shape: 'square', color: 'brass' },
          ],
          interval: 2,
        },
      ],
      orders: [
        { item: { shape: 'cut_disc', color: 'ivory' }, count: 2 },
        { item: { shape: 'square', color: 'brass' }, count: 2 },
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 0, { kind: 'processor', dir: 'E', mode: 'cutter' });
    s = placeMachine(s, 2, 0, { kind: 'hub', dir: 'W' });

    const { state, events } = runUntilComplete(s, 15);
    expect(state.completed).toBe(true);
    expect(state.delivered['cut_disc:ivory']).toBe(2);
    expect(state.delivered['square:brass']).toBe(2);
    expect(events.filter((e) => e.type === 'cut')).toHaveLength(2);
  });

  it('paints items to the configured paintColor', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 0, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'ivory' }], interval: 2 },
      ],
      orders: [{ item: { shape: 'disc', color: 'cobalt' }, count: 3 }],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 0, { kind: 'processor', dir: 'E', mode: 'painter', paintColor: 'cobalt' });
    s = placeMachine(s, 2, 0, { kind: 'hub', dir: 'W' });

    const { state, events } = runTicks(s, 12);
    expect(state.completed).toBe(true);
    expect(state.delivered['disc:cobalt']).toBe(3);
    expect(events.filter((e) => e.type === 'painted').length).toBeGreaterThanOrEqual(3);
  });

  it('waits on both assembler ports (back base + side core) and produces assembled emblem', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 2, kind: 'spawner', dir: 'E', pattern: [{ shape: 'cut_disc', color: 'teal' }], interval: 2 },
        { x: 2, y: 0, kind: 'spawner', dir: 'S', pattern: [{ shape: 'square', color: 'vermilion' }], interval: 6 },
      ],
      orders: [
        {
          item: { shape: 'assembled', color: 'teal', baseShape: 'cut_disc', accentColor: 'vermilion' },
          count: 2,
        },
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 2, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 2, 1, { kind: 'belt', dir: 'S' });
    s = placeMachine(s, 2, 2, { kind: 'processor', dir: 'E', mode: 'assembler' });
    s = placeMachine(s, 3, 2, { kind: 'hub', dir: 'W' });

    // After 3 ticks, base should be waiting inside inputBase while core hasn't arrived yet? Let's trace:
    // t1: base -> (1,2), core -> (2,1)
    // t2: base -> (2,2).inputBase, core -> (2,2).inputCore -> assembles immediately on t2!
    const t2 = runTicks(s, 2);
    expect(t2.events.some((e) => e.type === 'assembled')).toBe(true);
    const asmAfter2 = getMachineAt(t2.state, 2, 2);
    expect(asmAfter2?.kind === 'processor' && asmAfter2.output?.shape).toBe('assembled');

    // Run until completion
    const done = runUntilComplete(s, 18);
    expect(done.state.completed).toBe(true);
    expect(done.state.rejected).toBe(0);
    expect(done.state.delivered[itemKey({ shape: 'assembled', color: 'teal', baseShape: 'cut_disc', accentColor: 'vermilion' })]).toBe(2);
    expect(done.events.filter((e) => e.type === 'level_complete')).toHaveLength(1);

    // Extra items arriving after the order is already complete are counted as rejected per spec
    const extra = runTicks(done.state, 10);
    expect(extra.state.rejected).toBeGreaterThanOrEqual(1);
  });

  it('rejects wrong shape into assembler back or side port', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 2, kind: 'spawner', dir: 'E', pattern: [{ shape: 'square', color: 'ivory' }], interval: 1 }, // wrong for back
        { x: 2, y: 0, kind: 'spawner', dir: 'S', pattern: [{ shape: 'disc', color: 'teal' }], interval: 1 }, // wrong for side
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 2, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 2, 1, { kind: 'belt', dir: 'S' });
    s = placeMachine(s, 2, 2, { kind: 'processor', dir: 'E', mode: 'assembler' });

    const { state } = runTicks(s, 6);
    const asm = getMachineAt(state, 2, 2);
    expect(asm?.kind === 'processor' && asm.inputBase).toBeNull();
    expect(asm?.kind === 'processor' && asm.inputCore).toBeNull();
    expect(asm?.kind === 'processor' && asm.output).toBeNull();
  });
});

describe('hub rejection, trash, completion, and determinism', () => {
  it('swallows wrong items with rejected++ without deadlocking correct orders', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        {
          x: 0,
          y: 0,
          kind: 'spawner',
          dir: 'E',
          pattern: [
            { shape: 'disc', color: 'vermilion' }, // wrong
            { shape: 'disc', color: 'teal' }, // right
          ],
          interval: 1,
        },
      ],
      orders: [{ item: { shape: 'disc', color: 'teal' }, count: 2 }],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 0, { kind: 'belt', dir: 'E' });
    s = placeMachine(s, 2, 0, { kind: 'hub', dir: 'W' });

    const { state, events } = runTicks(s, 10);
    expect(state.completed).toBe(true);
    expect(state.delivered['disc:teal']).toBe(2);
    expect(state.rejected).toBeGreaterThanOrEqual(1);
    expect(events.some((e) => e.type === 'rejected')).toBe(true);
    expect(events.some((e) => e.type === 'delivered')).toBe(true);
    expect(isLevelComplete(state)).toBe(true);
  });

  it('destroys items entering trash from any direction', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        { x: 0, y: 1, kind: 'spawner', dir: 'E', pattern: [{ shape: 'disc', color: 'brass' }], interval: 1 },
        { x: 1, y: 0, kind: 'spawner', dir: 'S', pattern: [{ shape: 'square', color: 'ivory' }], interval: 1 },
      ],
    });
    let s = createSimState(level);
    s = placeMachine(s, 1, 1, { kind: 'trash', dir: 'N' });

    const { state, events } = runTicks(s, 5);
    expect(state.trashed).toBe(10);
    expect(events.filter((e) => e.type === 'trashed')).toHaveLength(10);
    expect(isLevelComplete(state)).toBe(false);
  });

  it('produces 100% identical state and events across repeated deterministic runs', () => {
    const level = makeEmptyLevel({
      fixedMachines: [
        {
          x: 0,
          y: 1,
          kind: 'spawner',
          dir: 'E',
          pattern: [
            { shape: 'disc', color: 'ivory' },
            { shape: 'square', color: 'teal' },
          ],
          interval: 1,
        },
        { x: 3, y: 0, kind: 'spawner', dir: 'S', pattern: [{ shape: 'square', color: 'vermilion' }], interval: 2 },
      ],
      orders: [
        { item: { shape: 'assembled', color: 'cobalt', baseShape: 'cut_disc', accentColor: 'vermilion' }, count: 2 },
      ],
    });

    const buildFactory = () => {
      let s = createSimState(level);
      s = placeMachine(s, 1, 1, { kind: 'splitter', dir: 'E', filterShape: 'disc' });
      s = placeMachine(s, 1, 2, { kind: 'trash', dir: 'N' });
      s = placeMachine(s, 2, 1, { kind: 'processor', dir: 'E', mode: 'cutter' });
      s = placeMachine(s, 3, 1, { kind: 'bridge', dir: 'E' });
      s = placeMachine(s, 4, 1, { kind: 'processor', dir: 'E', mode: 'painter', paintColor: 'cobalt' });
      s = placeMachine(s, 5, 1, { kind: 'belt', dir: 'E' });
      s = placeMachine(s, 3, 2, { kind: 'belt', dir: 'E' });
      s = placeMachine(s, 4, 2, { kind: 'belt', dir: 'E' });
      s = placeMachine(s, 5, 2, { kind: 'belt', dir: 'E' });
      s = placeMachine(s, 6, 2, { kind: 'belt', dir: 'N' });
      s = placeMachine(s, 6, 1, { kind: 'processor', dir: 'E', mode: 'assembler' });
      s = placeMachine(s, 7, 1, { kind: 'hub', dir: 'W' });
      return s;
    };

    const runA = runTicks(buildFactory(), 30);
    const runB = runTicks(buildFactory(), 30);
    expect(runA.state).toEqual(runB.state);
    expect(runA.events).toEqual(runB.events);
    expect(runA.state.completed).toBe(true);
  });
});
