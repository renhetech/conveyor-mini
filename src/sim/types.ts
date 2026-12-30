export type Direction = 'N' | 'E' | 'S' | 'W';

export type Axis = 'H' | 'V';

export type ItemShape = 'disc' | 'square' | 'cut_disc' | 'assembled';

export type ItemColor = 'ivory' | 'teal' | 'vermilion' | 'cobalt' | 'brass';

export interface ItemDef {
  shape: ItemShape;
  color: ItemColor;
  baseShape?: 'disc' | 'cut_disc';
  accentColor?: ItemColor;
}

export interface SimItem extends ItemDef {
  id: number;
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  travelDir: Direction;
}

export type MachineKind =
  | 'spawner'
  | 'belt'
  | 'splitter'
  | 'bridge'
  | 'processor'
  | 'hub'
  | 'trash'
  | 'obstacle';

export type ProcessorMode = 'cutter' | 'painter' | 'assembler';

export type ToolKind =
  | 'belt'
  | 'splitter'
  | 'bridge'
  | 'cutter'
  | 'painter'
  | 'assembler'
  | 'trash'
  | 'spawner'
  | 'hub';

export interface MachineBase {
  x: number;
  y: number;
  dir: Direction;
  locked: boolean;
}

export interface SpawnerMachine extends MachineBase {
  kind: 'spawner';
  pattern: ItemDef[];
  interval: number;
  cooldown: number;
  patternIdx: number;
  pendingItem: SimItem | null;
}

export interface BeltMachine extends MachineBase {
  kind: 'belt';
  item: SimItem | null;
  /** Side of the cell that the current/most-recent item entered from. */
  entryDir: Direction;
}

export interface SplitterMachine extends MachineBase {
  kind: 'splitter';
  item: SimItem | null;
  rrIndex: number;
  entryDir: Direction;
  filterShape?: ItemShape;
  filterColor?: ItemColor;
}

export interface BridgeMachine extends MachineBase {
  kind: 'bridge';
  /** Overpass lane aligned with `axisOf(dir)`. */
  primary: SimItem | null;
  /** Underpass lane perpendicular to `axisOf(dir)`. */
  secondary: SimItem | null;
}

export interface ProcessorMachine extends MachineBase {
  kind: 'processor';
  mode: ProcessorMode;
  paintColor?: ItemColor;
  output: SimItem | null;
  inputBase: SimItem | null;
  inputCore: SimItem | null;
  busyTicks: number;
}

export interface HubMachine extends MachineBase {
  kind: 'hub';
  lastStatus?: 'idle' | 'accepted' | 'rejected';
  lastStatusTick?: number;
}

export interface TrashMachine extends MachineBase {
  kind: 'trash';
}

export interface ObstacleMachine extends MachineBase {
  kind: 'obstacle';
}

export type Machine =
  | SpawnerMachine
  | BeltMachine
  | SplitterMachine
  | BridgeMachine
  | ProcessorMachine
  | HubMachine
  | TrashMachine
  | ObstacleMachine;

export interface OrderGoal {
  item: ItemDef;
  count: number;
}

export interface MachinePlacement {
  x: number;
  y: number;
  kind: MachineKind;
  dir: Direction;
  locked?: boolean;
  pattern?: ItemDef[];
  interval?: number;
  filterShape?: ItemShape;
  filterColor?: ItemColor;
  mode?: ProcessorMode;
  paintColor?: ItemColor;
}

export interface MachinePatch {
  dir?: Direction;
  filterShape?: ItemShape | undefined;
  filterColor?: ItemColor | undefined;
  paintColor?: ItemColor;
  mode?: ProcessorMode;
  pattern?: ItemDef[];
  interval?: number;
}

export interface LevelDef {
  id: string;
  title: string;
  subtitle: string;
  hint: string;
  width: number;
  height: number;
  fixedMachines: MachinePlacement[];
  orders: OrderGoal[];
  unlockedTools: ToolKind[];
  isSandbox?: boolean;
  solution?: MachinePlacement[];
}

export type SimEventType =
  | 'spawned'
  | 'moved'
  | 'cut'
  | 'painted'
  | 'assembled'
  | 'delivered'
  | 'rejected'
  | 'trashed'
  | 'level_complete';

export interface SimEvent {
  type: SimEventType;
  tick: number;
  x: number;
  y: number;
  item?: ItemDef;
  itemId?: number;
  fromX?: number;
  fromY?: number;
  orderKey?: string;
  color?: ItemColor;
}

export interface PrevItemPos {
  x: number;
  y: number;
  travelDir: Direction;
}

export interface SimState {
  levelId: string;
  width: number;
  height: number;
  tick: number;
  nextItemId: number;
  machines: (Machine | null)[];
  orders: OrderGoal[];
  delivered: Record<string, number>;
  rejected: number;
  trashed: number;
  produced: number;
  completed: boolean;
  completedTick: number | null;
  prevPositions: Record<number, PrevItemPos>;
}

export interface StepResult {
  state: SimState;
  events: SimEvent[];
}
