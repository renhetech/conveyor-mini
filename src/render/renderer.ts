import {
  axisOf,
  dirVec,
  itemKey,
  oppositeDir,
  rotateCCW,
  rotateCW,
} from '../sim/engine';
import type {
  Direction,
  ItemColor,
  ItemDef,
  ItemShape,
  Machine,
  MachinePlacement,
  OrderGoal,
  SimEvent,
  SimItem,
  SimState,
  ToolKind,
} from '../sim/types';
import { getPaperPattern, type OffscreenCanvasFactory } from './textures';
import {
  getItemColorHex,
  getItemHighlightHex,
  getItemShadeHex,
  getThemePalette,
  type ThemeName,
  type ThemePalette,
} from './themes';

export interface SafePadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface LayoutMetrics {
  cellSize: number;
  boardX: number;
  boardY: number;
  boardW: number;
  boardH: number;
  rulerSize: number;
}

export interface GhostPreview {
  x: number;
  y: number;
  kind: ToolKind | 'erase';
  dir: Direction;
  valid: boolean;
  paintColor?: ItemColor;
  filterShape?: ItemShape;
  filterColor?: ItemColor;
}

export interface RenderParams {
  state: SimState;
  theme: ThemeName;
  alpha: number;
  timeSec: number;
  isRunning: boolean;
  safePadding?: Partial<SafePadding>;
  hoverCell?: { x: number; y: number } | null;
  selectedCell?: { x: number; y: number } | null;
  ghost?: GhostPreview | null;
  showHint?: boolean;
  solution?: MachinePlacement[];
  tickDurationSec?: number;
}

export interface RendererOptions {
  width?: number;
  height?: number;
  pixelRatio?: number;
  canvasFactory?: OffscreenCanvasFactory;
}

export interface Renderer {
  resize(): LayoutMetrics;
  setViewport?(width: number, height: number, pixelRatio?: number): LayoutMetrics;
  getLayout(): LayoutMetrics;
  triggerEvents(events: SimEvent[], state: SimState): void;
  triggerPlacementFeedback(x: number, y: number, kind: 'place' | 'rotate' | 'delete'): void;
  render(params: RenderParams): LayoutMetrics;
  clearEffects(): void;
}

const DEFAULT_RULER_SIZE = 18;
const DEFAULT_PADDING: SafePadding = { top: 68, right: 20, bottom: 92, left: 20 };

/**
 * Pure layout solver that centers the drafting worktable (including 18px coordinate rulers)
 * inside the safe viewport region with crisp integer snapping.
 */
export function computeLayout(
  viewportW: number,
  viewportH: number,
  gridW: number,
  gridH: number,
  safePadding?: Partial<SafePadding>,
): LayoutMetrics {
  const padTop = safePadding?.top ?? DEFAULT_PADDING.top;
  const padRight = safePadding?.right ?? DEFAULT_PADDING.right;
  const padBottom = safePadding?.bottom ?? DEFAULT_PADDING.bottom;
  const padLeft = safePadding?.left ?? DEFAULT_PADDING.left;
  const rulerSize = DEFAULT_RULER_SIZE;

  const safeW = Math.max(40, viewportW - padLeft - padRight);
  const safeH = Math.max(40, viewportH - padTop - padBottom);
  const availW = Math.max(24, safeW - rulerSize * 1.6);
  const availH = Math.max(24, safeH - rulerSize * 1.6);

  const safeGridW = Math.max(1, gridW);
  const safeGridH = Math.max(1, gridH);
  const rawCell = Math.min(availW / safeGridW, availH / safeGridH);
  const cellSize = Math.max(12, Math.min(92, Math.floor(rawCell)));

  const boardW = cellSize * safeGridW;
  const boardH = cellSize * safeGridH;
  const totalW = boardW + rulerSize;
  const totalH = boardH + rulerSize;

  const boardX = Math.round(padLeft + (safeW - totalW) * 0.5 + rulerSize);
  const boardY = Math.round(padTop + (safeH - totalH) * 0.5 + rulerSize);

  return { cellSize, boardX, boardY, boardW, boardH, rulerSize };
}

/**
 * Converts viewport CSS coordinates into a grid cell coordinate, or null if outside the board.
 */
export function screenToGrid(
  layout: LayoutMetrics,
  px: number,
  py: number,
): { x: number; y: number } | null {
  if (
    px < layout.boardX ||
    py < layout.boardY ||
    px >= layout.boardX + layout.boardW ||
    py >= layout.boardY + layout.boardH
  ) {
    return null;
  }
  const x = Math.floor((px - layout.boardX) / layout.cellSize);
  const y = Math.floor((py - layout.boardY) / layout.cellSize);
  const cols = Math.round(layout.boardW / layout.cellSize);
  const rows = Math.round(layout.boardH / layout.cellSize);
  if (x < 0 || y < 0 || x >= cols || y >= rows) return null;
  return { x, y };
}

// ============================================================================
// Effects & Animation State
// ============================================================================

interface Particle {
  x: number; // grid coords
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: 'spark' | 'dot' | 'confetti' | 'diamond';
  rot: number;
  vrot: number;
  gravity: number;
  drag: number;
}

interface Ripple {
  x: number; // grid center coords
  y: number;
  life: number;
  maxLife: number;
  color: string;
  startR: number;
  endR: number;
  lineWidth: number;
}

interface FloatingLabel {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
  color: string;
}

interface TrashSwirl {
  x: number;
  y: number;
  item: ItemDef;
  life: number;
  maxLife: number;
}

interface CellAnim {
  startTime: number;
  duration: number;
  kind: 'place' | 'rotate' | 'delete' | 'cut' | 'paint' | 'assemble' | 'emit' | 'accept' | 'reject';
  color?: ItemColor;
}

function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

function animKey(x: number, y: number, kind: CellAnim['kind']): string {
  return `${x},${y}:${kind}`;
}

function dirAngle(dir: Direction): number {
  switch (dir) {
    case 'E':
      return 0;
    case 'S':
      return Math.PI / 2;
    case 'W':
      return Math.PI;
    case 'N':
      return -Math.PI / 2;
  }
}

function sideMid(dir: Direction, half: number): { x: number; y: number } {
  const { dx, dy } = dirVec(dir);
  return { x: dx * half, y: dy * half };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

/** Smooth elastic settle: 0.82 -> 1.06 -> 1.0 over 140ms */
function placementScale(t: number): number {
  const p = clamp01(t);
  if (p < 0.45) {
    const k = easeOutCubic(p / 0.45);
    return 0.82 + (1.06 - 0.82) * k;
  }
  const k = (p - 0.45) / 0.55;
  return 1.06 + (1.0 - 1.06) * (1 - Math.cos(k * Math.PI * 0.5));
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const cr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

function drawOctagonPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, half: number, chamfer: number): void {
  const c = Math.min(chamfer, half * 0.8);
  ctx.beginPath();
  ctx.moveTo(cx - half + c, cy - half);
  ctx.lineTo(cx + half - c, cy - half);
  ctx.lineTo(cx + half, cy - half + c);
  ctx.lineTo(cx + half, cy + half - c);
  ctx.lineTo(cx + half - c, cy + half);
  ctx.lineTo(cx - half + c, cy + half);
  ctx.lineTo(cx - half, cy + half - c);
  ctx.lineTo(cx - half, cy - half + c);
  ctx.closePath();
}

function drawScrewRivet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  angle: number,
  palette: ThemePalette,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  g.addColorStop(0, palette.brassLight);
  g.addColorStop(1, palette.brassDark);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = palette.screwSlot;
  ctx.lineWidth = Math.max(0.55, r * 0.25);
  ctx.stroke();

  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-r * 0.62, 0);
  ctx.lineTo(r * 0.62, 0);
  ctx.strokeStyle = palette.screwSlot;
  ctx.lineWidth = Math.max(0.6, r * 0.28);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawSpokedGear(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  teeth: number,
  angle: number,
  palette: ThemePalette,
): void {
  const innerR = outerR * 0.78;
  const step = (Math.PI * 2) / teeth;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.48;
    const a3 = a0 + step * 0.66;
    if (i === 0) {
      ctx.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    } else {
      ctx.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    }
    ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    ctx.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
  }
  ctx.closePath();

  const grad = ctx.createLinearGradient(-outerR, -outerR, outerR, outerR);
  grad.addColorStop(0, palette.brassLight);
  grad.addColorStop(0.55, palette.accentBrass);
  grad.addColorStop(1, palette.brassDark);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = palette.screwSlot;
  ctx.lineWidth = Math.max(0.7, outerR * 0.06);
  ctx.stroke();

  // Inner spoked cutouts
  const holeR = innerR * 0.62;
  const hubR = innerR * 0.30;
  ctx.beginPath();
  ctx.arc(0, 0, holeR, 0, Math.PI * 2);
  ctx.strokeStyle = palette.brassDark;
  ctx.lineWidth = Math.max(0.6, outerR * 0.045);
  ctx.stroke();

  ctx.fillStyle = palette.slotRecess;
  for (let s = 0; s < 4; s++) {
    const sa = s * (Math.PI / 2);
    ctx.beginPath();
    ctx.arc(0, 0, holeR * 0.88, sa + 0.18, sa + Math.PI / 2 - 0.18);
    ctx.arc(0, 0, hubR * 1.18, sa + Math.PI / 2 - 0.18, sa + 0.18, true);
    ctx.closePath();
    ctx.fill();
  }

  // Center pin
  ctx.beginPath();
  ctx.arc(0, 0, hubR * 0.65, 0, Math.PI * 2);
  ctx.fillStyle = palette.brassLight;
  ctx.fill();
  ctx.strokeStyle = palette.brassDark;
  ctx.lineWidth = Math.max(0.6, outerR * 0.045);
  ctx.stroke();

  ctx.restore();
}

function drawTinyChevron(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  color: string,
  lineWidth: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-size * 0.55, -size * 0.72);
  ctx.lineTo(size * 0.55, 0);
  ctx.lineTo(-size * 0.55, size * 0.72);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function getMachineAtSafe(state: SimState, x: number, y: number): Machine | null {
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return null;
  return state.machines[y * state.width + x] ?? null;
}

/**
 * Checks whether neighbor machine on `side` pushes items toward `(x, y)`.
 */
function neighborFeedsInto(state: SimState, x: number, y: number, side: Direction): boolean {
  const { dx, dy } = dirVec(side);
  const nx = x + dx;
  const ny = y + dy;
  const nm = getMachineAtSafe(state, nx, ny);
  if (!nm) return false;
  const towardMe = oppositeDir(side);
  if (nm.kind === 'spawner' || nm.kind === 'belt' || nm.kind === 'processor') {
    return nm.dir === towardMe;
  }
  if (nm.kind === 'bridge') {
    return true;
  }
  if (nm.kind === 'splitter') {
    // Splitters can output forward, left, or right — everything except back toward its intake
    return nm.entryDir !== towardMe || nm.dir === towardMe;
  }
  return false;
}

function detectBeltEntryDir(state: SimState, belt: Extract<Machine, { kind: 'belt' }>): Direction {
  const back = oppositeDir(belt.dir);
  const left = rotateCCW(belt.dir);
  const right = rotateCW(belt.dir);

  const fromBack = neighborFeedsInto(state, belt.x, belt.y, back);
  const fromLeft = neighborFeedsInto(state, belt.x, belt.y, left);
  const fromRight = neighborFeedsInto(state, belt.x, belt.y, right);

  if (fromBack) return back;
  if (fromLeft && !fromRight) return left;
  if (fromRight && !fromLeft) return right;
  if (belt.entryDir !== belt.dir && neighborFeedsInto(state, belt.x, belt.y, belt.entryDir)) {
    return belt.entryDir;
  }
  return back;
}

function quadPoint(
  p0: { x: number; y: number },
  pc: { x: number; y: number },
  p1: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * pc.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * pc.y + t * t * p1.y,
  };
}

function quadTangent(
  p0: { x: number; y: number },
  pc: { x: number; y: number },
  p1: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: 2 * u * (pc.x - p0.x) + 2 * t * (p1.x - pc.x),
    y: 2 * u * (pc.y - p0.y) + 2 * t * (p1.y - pc.y),
  };
}

// ============================================================================
// Item Rendering (3-Layer Enamel / Ceramic Precision)
// ============================================================================

function drawItemGlyphCanvas(
  ctx: CanvasRenderingContext2D,
  item: ItemDef,
  cx: number,
  cy: number,
  radius: number,
  theme: ThemeName,
  palette: ThemePalette,
  shadowOffset: { dx: number; dy: number },
  withShadow: boolean,
): void {
  const baseHex = getItemColorHex(theme, item.color);
  const shadeHex = getItemShadeHex(theme, item.color);
  const hiHex = getItemHighlightHex(theme, item.color);

  const makeGrad = (r: number, ox: number, oy: number, hi: string, base: string, shade: string) => {
    const g = ctx.createRadialGradient(
      cx + ox - r * 0.34,
      cy + oy - r * 0.36,
      r * 0.08,
      cx + ox,
      cy + oy,
      r * 1.15,
    );
    g.addColorStop(0, hi);
    g.addColorStop(0.45, base);
    g.addColorStop(1, shade);
    return g;
  };

  const rimWidth = Math.max(0.85, radius * 0.11);

  if (item.shape === 'disc') {
    if (withShadow) {
      ctx.beginPath();
      ctx.arc(cx + shadowOffset.dx, cy + shadowOffset.dy, radius, 0, Math.PI * 2);
      ctx.fillStyle = palette.shadowKey;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = makeGrad(radius, 0, 0, hiHex, baseHex, shadeHex);
    ctx.fill();
    ctx.strokeStyle = palette.itemRim;
    ctx.lineWidth = rimWidth;
    ctx.stroke();

    // Inner enamel chamfer highlight
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.72, -Math.PI * 0.92, Math.PI * 0.12);
    ctx.strokeStyle = palette.itemGloss;
    ctx.lineWidth = Math.max(0.65, radius * 0.08);
    ctx.stroke();

    // Center brass pin rivet
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1.2, radius * 0.17), 0, Math.PI * 2);
    ctx.fillStyle = palette.accentBrass;
    ctx.fill();
    ctx.strokeStyle = palette.itemRim;
    ctx.lineWidth = Math.max(0.55, radius * 0.06);
    ctx.stroke();
    return;
  }

  if (item.shape === 'cut_disc') {
    const startA = Math.PI * 0.34;
    const endA = Math.PI * 1.66;
    const xShift = radius * 0.14;
    const drawD = (ox: number, oy: number) => {
      ctx.beginPath();
      ctx.arc(cx + ox + xShift, cy + oy, radius * 1.02, startA, endA);
      ctx.closePath();
    };
    if (withShadow) {
      drawD(shadowOffset.dx, shadowOffset.dy);
      ctx.fillStyle = palette.shadowKey;
      ctx.fill();
    }
    drawD(0, 0);
    ctx.fillStyle = makeGrad(radius, xShift, 0, hiHex, baseHex, shadeHex);
    ctx.fill();
    ctx.strokeStyle = palette.itemRim;
    ctx.lineWidth = rimWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Flat cut bevel gleam
    const flatX = cx + xShift + Math.cos(startA) * radius * 1.02;
    const flatY0 = cy - Math.sin(startA) * radius * 0.82;
    const flatY1 = cy + Math.sin(startA) * radius * 0.82;
    ctx.beginPath();
    ctx.moveTo(flatX - radius * 0.14, flatY0);
    ctx.lineTo(flatX - radius * 0.14, flatY1);
    ctx.strokeStyle = palette.itemGloss;
    ctx.lineWidth = Math.max(0.65, radius * 0.075);
    ctx.stroke();

    // Offset brass rivet
    ctx.beginPath();
    ctx.arc(cx - radius * 0.18, cy, Math.max(1.1, radius * 0.15), 0, Math.PI * 2);
    ctx.fillStyle = palette.accentBrass;
    ctx.fill();
    ctx.strokeStyle = palette.itemRim;
    ctx.lineWidth = Math.max(0.5, radius * 0.06);
    ctx.stroke();
    return;
  }

  if (item.shape === 'square') {
    const s = radius * 1.78;
    const cr = radius * 0.34;
    if (withShadow) {
      drawRoundedRect(ctx, cx - s * 0.5 + shadowOffset.dx, cy - s * 0.5 + shadowOffset.dy, s, s, cr);
      ctx.fillStyle = palette.shadowKey;
      ctx.fill();
    }
    drawRoundedRect(ctx, cx - s * 0.5, cy - s * 0.5, s, s, cr);
    ctx.fillStyle = makeGrad(radius, 0, 0, hiHex, baseHex, shadeHex);
    ctx.fill();
    ctx.strokeStyle = palette.itemRim;
    ctx.lineWidth = rimWidth;
    ctx.stroke();

    // Inner bevel frame
    const ins = s * 0.72;
    drawRoundedRect(ctx, cx - ins * 0.5, cy - ins * 0.5, ins, ins, cr * 0.55);
    ctx.strokeStyle = palette.itemGloss;
    ctx.lineWidth = Math.max(0.6, radius * 0.07);
    ctx.stroke();

    // Center brass rivet
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1.2, radius * 0.17), 0, Math.PI * 2);
    ctx.fillStyle = palette.accentBrass;
    ctx.fill();
    ctx.strokeStyle = palette.itemRim;
    ctx.lineWidth = Math.max(0.55, radius * 0.06);
    ctx.stroke();
    return;
  }

  // Assembled: disc or cut_disc ceramic base + inlaid rounded square core + center brass rivet
  const isCut = item.baseShape === 'cut_disc';
  const accent: ItemColor = item.accentColor ?? item.color;
  const accHex = getItemColorHex(theme, accent);
  const accShade = getItemShadeHex(theme, accent);
  const accHi = getItemHighlightHex(theme, accent);

  if (isCut) {
    const startA = Math.PI * 0.34;
    const endA = Math.PI * 1.66;
    const xShift = radius * 0.14;
    if (withShadow) {
      ctx.beginPath();
      ctx.arc(cx + shadowOffset.dx + xShift, cy + shadowOffset.dy, radius * 1.06, startA, endA);
      ctx.closePath();
      ctx.fillStyle = palette.shadowKey;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx + xShift, cy, radius * 1.06, startA, endA);
    ctx.closePath();
    ctx.fillStyle = makeGrad(radius, xShift, 0, hiHex, baseHex, shadeHex);
    ctx.fill();
    ctx.strokeStyle = palette.itemRim;
    ctx.lineWidth = rimWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else {
    if (withShadow) {
      ctx.beginPath();
      ctx.arc(cx + shadowOffset.dx, cy + shadowOffset.dy, radius * 1.04, 0, Math.PI * 2);
      ctx.fillStyle = palette.shadowKey;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.04, 0, Math.PI * 2);
    ctx.fillStyle = makeGrad(radius, 0, 0, hiHex, baseHex, shadeHex);
    ctx.fill();
    ctx.strokeStyle = palette.itemRim;
    ctx.lineWidth = rimWidth;
    ctx.stroke();
  }

  const coreCx = isCut ? cx - radius * 0.16 : cx;
  const coreS = radius * 1.02;
  drawRoundedRect(ctx, coreCx - coreS * 0.5, cy - coreS * 0.5, coreS, coreS, radius * 0.2);
  ctx.fillStyle = makeGrad(radius * 0.6, coreCx - cx, 0, accHi, accHex, accShade);
  ctx.fill();
  ctx.strokeStyle = palette.itemRim;
  ctx.lineWidth = Math.max(0.75, radius * 0.09);
  ctx.stroke();

  // Center horological brass rivet
  const rivetR = Math.max(1.3, radius * 0.19);
  ctx.beginPath();
  ctx.arc(coreCx, cy, rivetR, 0, Math.PI * 2);
  const rg = ctx.createRadialGradient(coreCx - rivetR * 0.3, cy - rivetR * 0.3, 0.2, coreCx, cy, rivetR);
  rg.addColorStop(0, palette.brassLight);
  rg.addColorStop(1, palette.brassDark);
  ctx.fillStyle = rg;
  ctx.fill();
  ctx.strokeStyle = palette.itemRim;
  ctx.lineWidth = Math.max(0.55, radius * 0.06);
  ctx.stroke();
}

// ============================================================================
// Renderer Factory
// ============================================================================

export function createRenderer(canvas: HTMLCanvasElement, options?: RendererOptions): Renderer {
  const ctx = canvas.getContext('2d');
  const canvasFactory = options?.canvasFactory;
  let overrideW = options?.width;
  let overrideH = options?.height;
  let overrideDpr = options?.pixelRatio;
  let cssW = 1;
  let cssH = 1;
  let dpr = 1;
  let layout: LayoutMetrics = computeLayout(800, 600, 8, 6);
  let lastTimeSec = 0;
  let activeTheme: ThemeName = 'archival';

  let particles: Particle[] = [];
  let ripples: Ripple[] = [];
  let labels: FloatingLabel[] = [];
  let swirls: TrashSwirl[] = [];
  const cellAnims = new Map<string, CellAnim>();

  function resize(): LayoutMetrics {
    const rect =
      typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
    const winW = typeof window !== 'undefined' ? window.innerWidth : 800;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 600;
    const winDpr = typeof window !== 'undefined' ? window.devicePixelRatio : 1;

    const rawW = overrideW ?? (rect?.width || winW || 800);
    const rawH = overrideH ?? (rect?.height || winH || 600);
    const rawDpr = overrideDpr ?? (winDpr || 1);

    const w = Math.max(1, rawW);
    const h = Math.max(1, rawH);
    const nextDpr = Math.min(2.5, Math.max(1, rawDpr));

    if (
      w !== cssW ||
      h !== cssH ||
      nextDpr !== dpr ||
      canvas.width !== Math.round(w * nextDpr) ||
      canvas.height !== Math.round(h * nextDpr)
    ) {
      cssW = w;
      cssH = h;
      dpr = nextDpr;
      canvas.width = Math.round(w * nextDpr);
      canvas.height = Math.round(h * nextDpr);
    }
    return layout;
  }

  function setViewport(width: number, height: number, pixelRatio?: number): LayoutMetrics {
    overrideW = width;
    overrideH = height;
    if (pixelRatio !== undefined) {
      overrideDpr = pixelRatio;
    }
    return resize();
  }

  function clearEffects(): void {
    particles = [];
    ripples = [];
    labels = [];
    swirls = [];
    cellAnims.clear();
  }

  function triggerPlacementFeedback(x: number, y: number, kind: 'place' | 'rotate' | 'delete'): void {
    const palette = getThemePalette(activeTheme);
    cellAnims.set(animKey(x, y, kind), {
      startTime: lastTimeSec,
      duration: kind === 'rotate' ? 0.16 : 0.18,
      kind,
    });
    ripples.push({
      x: x + 0.5,
      y: y + 0.5,
      life: 0,
      maxLife: kind === 'delete' ? 0.28 : 0.34,
      color: kind === 'delete' ? palette.accentVermilion : palette.accentBrass,
      startR: kind === 'delete' ? 0.44 : 0.18,
      endR: kind === 'delete' ? 0.08 : 0.72,
      lineWidth: kind === 'rotate' ? 1.6 : 1.9,
    });
  }

  function triggerEvents(events: SimEvent[], state: SimState): void {
    const palette = getThemePalette(activeTheme);
    for (const ev of events) {
      const cx = ev.x + 0.5;
      const cy = ev.y + 0.5;

      switch (ev.type) {
        case 'spawned': {
          cellAnims.set(animKey(ev.x, ev.y, 'emit'), {
            startTime: lastTimeSec,
            duration: 0.22,
            kind: 'emit',
          });
          break;
        }

        case 'delivered': {
          cellAnims.set(animKey(ev.x, ev.y, 'accept'), {
            startTime: lastTimeSec,
            duration: 0.28,
            kind: 'accept',
          });
          const itemHex = ev.item ? getItemColorHex(activeTheme, ev.item.color) : palette.accentBrass;
          for (let i = 0; i < 14; i++) {
            const ang = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.28;
            const spd = 1.1 + Math.random() * 1.4;
            particles.push({
              x: cx,
              y: cy,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - 0.4,
              life: 0,
              maxLife: 0.42 + Math.random() * 0.24,
              size: 0.032 + Math.random() * 0.025,
              color: i % 3 === 0 ? palette.accentBrass : i % 3 === 1 ? palette.brassLight : itemHex,
              shape: i % 2 === 0 ? 'spark' : 'diamond',
              rot: ang,
              vrot: (Math.random() - 0.5) * 6,
              gravity: 1.6,
              drag: 0.92,
            });
          }
          ripples.push({
            x: cx,
            y: cy,
            life: 0,
            maxLife: 0.42,
            color: palette.accentTeal,
            startR: 0.36,
            endR: 0.88,
            lineWidth: 1.8,
          });
          labels.push({
            x: cx + (Math.random() - 0.5) * 0.22,
            y: cy - 0.36,
            text: '+1',
            life: 0,
            maxLife: 0.78,
            color: palette.accentTeal,
          });
          break;
        }

        case 'rejected': {
          cellAnims.set(animKey(ev.x, ev.y, 'reject'), {
            startTime: lastTimeSec,
            duration: 0.38,
            kind: 'reject',
          });
          ripples.push({
            x: cx,
            y: cy,
            life: 0,
            maxLife: 0.38,
            color: palette.accentVermilion,
            startR: 0.42,
            endR: 0.84,
            lineWidth: 2.2,
          });
          break;
        }

        case 'cut': {
          cellAnims.set(animKey(ev.x, ev.y, 'cut'), {
            startTime: lastTimeSec,
            duration: 0.24,
            kind: 'cut',
          });
          for (let i = 0; i < 6; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 0.7 + Math.random() * 0.9;
            particles.push({
              x: cx,
              y: cy,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              life: 0,
              maxLife: 0.26 + Math.random() * 0.14,
              size: 0.025 + Math.random() * 0.018,
              color: i % 2 === 0 ? '#EEF4F9' : palette.brassLight,
              shape: 'spark',
              rot: ang,
              vrot: 0,
              gravity: 0.6,
              drag: 0.88,
            });
          }
          break;
        }

        case 'painted': {
          const pColor = ev.color ?? ev.item?.color ?? 'teal';
          cellAnims.set(animKey(ev.x, ev.y, 'paint'), {
            startTime: lastTimeSec,
            duration: 0.26,
            kind: 'paint',
            color: pColor,
          });
          const hex = getItemColorHex(activeTheme, pColor);
          for (let i = 0; i < 3; i++) {
            const ang = -Math.PI * 0.5 + (i - 1) * 0.95 + (Math.random() - 0.5) * 0.3;
            const spd = 0.45 + Math.random() * 0.45;
            particles.push({
              x: cx,
              y: cy,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              life: 0,
              maxLife: 0.32 + Math.random() * 0.12,
              size: 0.042 + Math.random() * 0.018,
              color: hex,
              shape: 'dot',
              rot: 0,
              vrot: 0,
              gravity: 1.1,
              drag: 0.9,
            });
          }
          break;
        }

        case 'assembled': {
          cellAnims.set(animKey(ev.x, ev.y, 'assemble'), {
            startTime: lastTimeSec,
            duration: 0.3,
            kind: 'assemble',
          });
          ripples.push({
            x: cx,
            y: cy,
            life: 0,
            maxLife: 0.36,
            color: palette.accentBrass,
            startR: 0.22,
            endR: 0.66,
            lineWidth: 2.0,
          });
          for (let i = 0; i < 8; i++) {
            const ang = (Math.PI * 2 * i) / 8 + 0.2;
            const spd = 0.8 + Math.random() * 0.5;
            particles.push({
              x: cx,
              y: cy,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              life: 0,
              maxLife: 0.34,
              size: 0.032,
              color: i % 2 === 0 ? palette.brassLight : palette.accentBrass,
              shape: 'diamond',
              rot: ang,
              vrot: 4,
              gravity: 0.2,
              drag: 0.9,
            });
          }
          break;
        }

        case 'trashed': {
          if (ev.item) {
            swirls.push({
              x: cx,
              y: cy,
              item: ev.item,
              life: 0,
              maxLife: 0.28,
            });
          }
          break;
        }

        case 'level_complete': {
          const originX = ev.x + 0.5 || state.width * 0.5;
          const originY = ev.y + 0.5 || state.height * 0.5;
          for (let i = 0; i < 28; i++) {
            const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.45;
            const spd = 1.6 + Math.random() * 2.4;
            particles.push({
              x: originX,
              y: originY,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - 0.8,
              life: 0,
              maxLife: 1.4 + Math.random() * 0.9,
              size: 0.055 + Math.random() * 0.04,
              color: palette.confettiPalette[i % palette.confettiPalette.length],
              shape: i % 4 === 0 ? 'diamond' : 'confetti',
              rot: Math.random() * Math.PI * 2,
              vrot: (Math.random() - 0.5) * 9,
              gravity: 1.9,
              drag: 0.965,
            });
          }
          ripples.push({
            x: originX,
            y: originY,
            life: 0,
            maxLife: 0.85,
            color: palette.accentBrass,
            startR: 0.35,
            endR: 2.2,
            lineWidth: 2.2,
          });
          break;
        }

        default:
          break;
      }
    }
  }

  function advanceEffects(dt: number): void {
    if (dt <= 0 || dt > 0.2) return;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      const damp = Math.pow(p.drag, dt * 60);
      p.vx *= damp;
      p.vy = p.vy * damp + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }

    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.life += dt;
      if (r.life >= r.maxLife) ripples.splice(i, 1);
    }

    for (let i = labels.length - 1; i >= 0; i--) {
      const l = labels[i];
      l.life += dt;
      l.y -= 0.72 * dt;
      if (l.life >= l.maxLife) labels.splice(i, 1);
    }

    for (let i = swirls.length - 1; i >= 0; i--) {
      const s = swirls[i];
      s.life += dt;
      if (s.life >= s.maxLife) swirls.splice(i, 1);
    }

    for (const [k, anim] of cellAnims) {
      if (lastTimeSec - anim.startTime > anim.duration) {
        cellAnims.delete(k);
      }
    }
  }

  function getAnimProgress(x: number, y: number, kind?: CellAnim['kind']): number | null {
    if (kind) {
      const anim = cellAnims.get(animKey(x, y, kind));
      if (!anim) return null;
      const t = (lastTimeSec - anim.startTime) / anim.duration;
      return t < 0 || t > 1 ? null : t;
    }
    const prefix = `${cellKey(x, y)}:`;
    for (const [k, anim] of cellAnims) {
      if (!k.startsWith(prefix)) continue;
      const t = (lastTimeSec - anim.startTime) / anim.duration;
      if (t >= 0 && t <= 1) return t;
    }
    return null;
  }

  // --------------------------------------------------------------------------
  // Background, Worktable Well, Coordinate Rulers & Drafting Crosshairs
  // --------------------------------------------------------------------------

  function drawBackground(c: CanvasRenderingContext2D, theme: ThemeName, palette: ThemePalette): void {
    c.fillStyle = palette.bgPaper;
    c.fillRect(0, 0, cssW, cssH);

    const pattern = getPaperPattern(c, theme, canvasFactory);
    if (pattern) {
      c.save();
      c.fillStyle = pattern;
      c.fillRect(0, 0, cssW, cssH);
      c.restore();
    }

    // Subtle radial vignette for tactile archival plate depth
    const vigR = Math.hypot(cssW, cssH) * 0.62;
    const vig = c.createRadialGradient(cssW * 0.5, cssH * 0.46, vigR * 0.25, cssW * 0.5, cssH * 0.5, vigR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, palette.paperVignette);
    c.fillStyle = vig;
    c.fillRect(0, 0, cssW, cssH);

    // Swiss architectural plate corner registration crosshairs
    const margin = 16;
    const len = 10;
    c.save();
    c.strokeStyle = palette.registrationLine;
    c.lineWidth = 1;
    const corners = [
      { x: margin, y: margin },
      { x: cssW - margin, y: margin },
      { x: margin, y: cssH - margin },
      { x: cssW - margin, y: cssH - margin },
    ];
    for (const pt of corners) {
      c.beginPath();
      c.moveTo(pt.x - len * 0.5, pt.y);
      c.lineTo(pt.x + len * 0.5, pt.y);
      c.moveTo(pt.x, pt.y - len * 0.5);
      c.lineTo(pt.x, pt.y + len * 0.5);
      c.stroke();
      c.beginPath();
      c.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  }

  function drawWorktable(
    c: CanvasRenderingContext2D,
    state: SimState,
    palette: ThemePalette,
    l: LayoutMetrics,
  ): void {
    const outerX = l.boardX - l.rulerSize;
    const outerY = l.boardY - l.rulerSize;
    const outerW = l.boardW + l.rulerSize;
    const outerH = l.boardH + l.rulerSize;
    const framePad = 8;

    // Outer ambient shadow under drafting plate
    c.save();
    c.fillStyle = palette.shadowKey;
    drawRoundedRect(
      c,
      outerX - framePad + 3,
      outerY - framePad + 4,
      outerW + framePad * 2,
      outerH + framePad * 2,
      9,
    );
    c.globalAlpha = 0.42;
    c.fill();
    c.restore();

    // Outer ruler bezel plate
    drawRoundedRect(
      c,
      outerX - framePad,
      outerY - framePad,
      outerW + framePad * 2,
      outerH + framePad * 2,
      8,
    );
    c.fillStyle = palette.rulerBg;
    c.fill();
    c.strokeStyle = palette.rulerBorder;
    c.lineWidth = 1;
    c.stroke();

    // Recessed corner index square
    c.fillStyle = palette.bgPaper;
    c.fillRect(outerX, outerY, l.rulerSize, l.rulerSize);
    c.strokeStyle = palette.rulerBorder;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(outerX + l.rulerSize, outerY);
    c.lineTo(outerX + l.rulerSize, outerY + outerH);
    c.moveTo(outerX, outerY + l.rulerSize);
    c.lineTo(outerX + outerW, outerY + l.rulerSize);
    c.stroke();

    // Micro drafting compass dot in top-left corner cell
    c.beginPath();
    c.arc(outerX + l.rulerSize * 0.5, outerY + l.rulerSize * 0.5, 2.2, 0, Math.PI * 2);
    c.fillStyle = palette.accentBrass;
    c.fill();

    // Recessed drafting board well
    c.fillStyle = palette.bgGridWell;
    c.fillRect(l.boardX, l.boardY, l.boardW, l.boardH);

    // Inner bevel shadow (top-left warm light -> recess casts shadow along top & left inside edges)
    const innerTop = c.createLinearGradient(0, l.boardY, 0, l.boardY + 10);
    innerTop.addColorStop(0, palette.wellShadowInner);
    innerTop.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = innerTop;
    c.fillRect(l.boardX, l.boardY, l.boardW, 10);

    const innerLeft = c.createLinearGradient(l.boardX, 0, l.boardX + 10, 0);
    innerLeft.addColorStop(0, palette.wellShadowInner);
    innerLeft.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = innerLeft;
    c.fillRect(l.boardX, l.boardY, 10, l.boardH);

    // Crisp hairline grid lines
    c.strokeStyle = palette.gridLine;
    c.lineWidth = 1;
    c.beginPath();
    for (let x = 0; x <= state.width; x++) {
      const px = Math.round(l.boardX + x * l.cellSize) + 0.5;
      c.moveTo(px, l.boardY);
      c.lineTo(px, l.boardY + l.boardH);
    }
    for (let y = 0; y <= state.height; y++) {
      const py = Math.round(l.boardY + y * l.cellSize) + 0.5;
      c.moveTo(l.boardX, py);
      c.lineTo(l.boardX + l.boardW, py);
    }
    c.stroke();

    // Tiny crosshair ticks at every interior intersection (DESIGN.md signature detail)
    const crossArm = Math.max(2, Math.min(3.5, l.cellSize * 0.065));
    c.strokeStyle = palette.gridCross;
    c.lineWidth = 1;
    c.beginPath();
    for (let x = 1; x < state.width; x++) {
      const px = Math.round(l.boardX + x * l.cellSize) + 0.5;
      for (let y = 1; y < state.height; y++) {
        const py = Math.round(l.boardY + y * l.cellSize) + 0.5;
        c.moveTo(px - crossArm, py);
        c.lineTo(px + crossArm, py);
        c.moveTo(px, py - crossArm);
        c.lineTo(px, py + crossArm);
      }
    }
    c.stroke();

    // Double brass/ink frame around the active worktable well
    c.strokeStyle = palette.rulerBorder;
    c.lineWidth = 1;
    c.strokeRect(l.boardX + 0.5, l.boardY + 0.5, l.boardW - 1, l.boardH - 1);

    // Coordinate rulers (A B C... across top, 1 2 3... down left)
    c.save();
    c.fillStyle = palette.inkSecondary;
    c.font = `600 9.5px "SF Mono", "JetBrains Mono", "Menlo", ui-monospace, monospace`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    for (let x = 0; x < state.width; x++) {
      const cx = l.boardX + (x + 0.5) * l.cellSize;
      const label = x < 26 ? String.fromCharCode(65 + x) : String(x + 1);
      c.fillText(label, cx, outerY + l.rulerSize * 0.5 + 0.5);
      // Small tick mark separating columns on ruler
      if (x > 0) {
        const tx = Math.round(l.boardX + x * l.cellSize) + 0.5;
        c.beginPath();
        c.moveTo(tx, l.boardY - 4);
        c.lineTo(tx, l.boardY);
        c.strokeStyle = palette.rulerBorder;
        c.stroke();
      }
    }

    for (let y = 0; y < state.height; y++) {
      const cy = l.boardY + (y + 0.5) * l.cellSize;
      c.fillText(String(y + 1), outerX + l.rulerSize * 0.5 + 0.2, cy + 0.5);
      if (y > 0) {
        const ty = Math.round(l.boardY + y * l.cellSize) + 0.5;
        c.beginPath();
        c.moveTo(l.boardX - 4, ty);
        c.lineTo(l.boardX, ty);
        c.strokeStyle = palette.rulerBorder;
        c.stroke();
      }
    }
    c.restore();

    // 4 tiny corner brass slotted screws anchored symmetrically inside the 8px outer bezel
    const screwR = 2.1;
    drawScrewRivet(c, outerX - framePad + 4, outerY - framePad + 4, screwR, -0.3, palette);
    drawScrewRivet(c, outerX - framePad + 4, outerY + outerH + framePad - 4, screwR, 0.4, palette);
    drawScrewRivet(c, outerX + outerW + framePad - 4, outerY - framePad + 4, screwR, 1.2, palette);
    drawScrewRivet(c, outerX + outerW + framePad - 4, outerY + outerH + framePad - 4, screwR, -0.5, palette);
  }

  // --------------------------------------------------------------------------
  // Hint Blueprint Overlay
  // --------------------------------------------------------------------------

  function drawHintOverlay(
    c: CanvasRenderingContext2D,
    solution: MachinePlacement[],
    palette: ThemePalette,
    l: LayoutMetrics,
  ): void {
    const cs = l.cellSize;
    c.save();
    for (const p of solution) {
      const cx = l.boardX + (p.x + 0.5) * cs;
      const cy = l.boardY + (p.y + 0.5) * cs;

      c.save();
      c.translate(cx, cy);
      c.setLineDash([Math.max(3, cs * 0.08), Math.max(2.5, cs * 0.06)]);
      c.strokeStyle = palette.hintStroke;
      c.fillStyle = palette.hintFill;
      c.lineWidth = Math.max(1.1, cs * 0.028);

      if (p.kind === 'belt') {
        const rot = dirAngle(p.dir);
        c.rotate(rot);
        const w = cs * 0.48;
        drawRoundedRect(c, -cs * 0.46, -w * 0.5, cs * 0.92, w, cs * 0.08);
        c.fill();
        c.stroke();
        c.setLineDash([]);
        drawTinyChevron(c, 0, 0, cs * 0.14, 0, palette.hintStroke, Math.max(1.2, cs * 0.03));
      } else {
        const half = cs * 0.39;
        drawRoundedRect(c, -half, -half, half * 2, half * 2, cs * 0.14);
        c.fill();
        c.stroke();
        c.setLineDash([]);
        drawTinyChevron(
          c,
          Math.cos(dirAngle(p.dir)) * cs * 0.24,
          Math.sin(dirAngle(p.dir)) * cs * 0.24,
          cs * 0.1,
          dirAngle(p.dir),
          palette.hintStroke,
          Math.max(1.1, cs * 0.028),
        );
        c.fillStyle = palette.hintStroke;
        c.font = `700 ${Math.max(9, Math.round(cs * 0.21))}px "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", system-ui, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const glyph =
          p.kind === 'splitter'
            ? '分'
            : p.kind === 'bridge'
              ? '⌒'
              : p.kind === 'trash'
                ? '×'
                : p.mode === 'cutter'
                  ? '切'
                  : p.mode === 'painter'
                    ? '染'
                    : p.mode === 'assembler'
                      ? '装'
                      : '';
        if (glyph) c.fillText(glyph, 0, 0.5);
      }
      c.restore();
    }
    c.restore();
  }

  // --------------------------------------------------------------------------
  // Layer 1: Seamless Connected Curved Conveyor Belts
  // --------------------------------------------------------------------------

  function drawBeltCell(
    c: CanvasRenderingContext2D,
    state: SimState,
    belt: Extract<Machine, { kind: 'belt' }>,
    palette: ThemePalette,
    l: LayoutMetrics,
    phase: number,
  ): void {
    const cs = l.cellSize;
    const half = cs * 0.5;
    const cx = l.boardX + (belt.x + 0.5) * cs;
    const cy = l.boardY + (belt.y + 0.5) * cs;
    const entryDir = detectBeltEntryDir(state, belt);
    const outDir = belt.dir;
    const isStraight = entryDir === oppositeDir(outDir);

    const p0 = sideMid(entryDir, half);
    const pc = { x: 0, y: 0 };
    const p1 = sideMid(outDir, half);

    const beltWidth = cs * 0.58;
    const railExtra = cs * 0.075;
    const railTotalW = beltWidth + railExtra * 2;

    c.save();
    c.translate(cx, cy);

    const strokeTrack = (width: number, color: string, ox = 0, oy = 0) => {
      c.beginPath();
      if (isStraight) {
        c.moveTo(p0.x + ox, p0.y + oy);
        c.lineTo(p1.x + ox, p1.y + oy);
      } else {
        c.moveTo(p0.x + ox, p0.y + oy);
        c.quadraticCurveTo(pc.x + ox, pc.y + oy, p1.x + ox, p1.y + oy);
      }
      c.strokeStyle = color;
      c.lineWidth = width;
      c.lineCap = 'butt';
      c.lineJoin = 'round';
      c.stroke();
    };

    // Unified 45° contact shadow under belt rails
    strokeTrack(railTotalW, palette.shadowKey, cs * 0.025, cs * 0.038);

    // Anodized aluminum outer guide rails
    strokeTrack(railTotalW, palette.beltRail);

    // Crisp outer hairline contour for precision look
    strokeTrack(beltWidth + railExtra * 0.5, palette.bevelShadow);

    // Dark rubber/graphite conveyor body
    strokeTrack(beltWidth, palette.beltBody);

    // Clip to conveyor body for rolling slats & chevrons
    c.save();
    c.lineWidth = beltWidth - 2;
    c.lineCap = 'butt';
    // Draw animated rolling slats evenly spaced along the curve
    const slatCount = 3;
    for (let i = 0; i < slatCount; i++) {
      const t = (i + phase) / slatCount;
      const pt = isStraight
        ? { x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t }
        : quadPoint(p0, pc, p1, t);
      const tan = isStraight ? { x: p1.x - p0.x, y: p1.y - p0.y } : quadTangent(p0, pc, p1, t);
      const ang = Math.atan2(tan.y, tan.x);

      c.save();
      c.translate(pt.x, pt.y);
      c.rotate(ang);
      // Slat bar
      c.beginPath();
      c.moveTo(0, -beltWidth * 0.44);
      c.lineTo(0, beltWidth * 0.44);
      c.strokeStyle = palette.beltStripe;
      c.lineWidth = Math.max(1.2, cs * 0.032);
      c.lineCap = 'butt';
      c.stroke();

      // Tiny recessed brass direction tick chevron
      if (i === 1) {
        drawTinyChevron(
          c,
          cs * 0.06,
          0,
          cs * 0.085,
          0,
          palette.accentBrass,
          Math.max(0.95, cs * 0.022),
        );
      }
      c.restore();
    }
    c.restore();

    // Subtle specular gleam along top/left rail edge
    c.beginPath();
    if (isStraight) {
      c.moveTo(p0.x, p0.y);
      c.lineTo(p1.x, p1.y);
    } else {
      c.moveTo(p0.x, p0.y);
      c.quadraticCurveTo(pc.x, pc.y, p1.x, p1.y);
    }
    c.strokeStyle = 'rgba(255,255,255,0.06)';
    c.lineWidth = beltWidth * 0.25;
    c.stroke();

    c.restore();
  }

  // --------------------------------------------------------------------------
  // Layer 2: Precision Industrial Machines
  // --------------------------------------------------------------------------

  function drawMachineCase(
    c: CanvasRenderingContext2D,
    half: number,
    radius: number,
    cs: number,
    palette: ThemePalette,
    shadowOffset: { dx: number; dy: number },
  ): void {
    // Soft 45° contact shadow
    drawRoundedRect(c, -half + shadowOffset.dx, -half + shadowOffset.dy, half * 2, half * 2, radius);
    c.fillStyle = palette.shadowKey;
    c.fill();

    // Enamel casing gradient (top-left lit)
    drawRoundedRect(c, -half, -half, half * 2, half * 2, radius);
    const face = c.createLinearGradient(-half, -half, half, half);
    face.addColorStop(0, palette.caseFaceTop);
    face.addColorStop(1, palette.caseFaceBot);
    c.fillStyle = face;
    c.fill();

    // Top inner specular edge
    drawRoundedRect(c, -half + 1, -half + 1, half * 2 - 2, half * 2 - 2, Math.max(2, radius - 1));
    c.strokeStyle = palette.bevelLight;
    c.lineWidth = Math.max(0.8, cs * 0.018);
    c.stroke();

    // Outer precision ink outline
    drawRoundedRect(c, -half, -half, half * 2, half * 2, radius);
    c.strokeStyle = palette.borderHud;
    c.lineWidth = Math.max(1, cs * 0.02);
    c.stroke();
  }

  function drawPortLip(
    c: CanvasRenderingContext2D,
    dir: Direction,
    cs: number,
    color: string,
    palette: ThemePalette,
  ): void {
    c.save();
    c.rotate(dirAngle(dir));
    const lipW = cs * 0.36;
    const lipD = cs * 0.14;
    drawRoundedRect(c, cs * 0.37, -lipW * 0.5, lipD, lipW, cs * 0.03);
    c.fillStyle = palette.beltBody;
    c.fill();
    c.strokeStyle = palette.beltRail;
    c.lineWidth = Math.max(0.8, cs * 0.018);
    c.stroke();
    drawTinyChevron(c, cs * 0.44, 0, cs * 0.068, 0, color, Math.max(1, cs * 0.022));
    c.restore();
  }

  function drawSpawner(
    c: CanvasRenderingContext2D,
    m: Extract<Machine, { kind: 'spawner' }>,
    theme: ThemeName,
    palette: ThemePalette,
    cs: number,
    timeSec: number,
    isRunning: boolean,
    shadow: { dx: number; dy: number },
  ): void {
    const half = cs * 0.43;
    const r = cs * 0.16;

    drawPortLip(c, m.dir, cs, palette.accentBrass, palette);
    drawMachineCase(c, half, r, cs, palette, shadow);

    // Subtle brass mounting border inside casing
    drawRoundedRect(c, -half * 0.84, -half * 0.84, half * 1.68, half * 1.68, r * 0.72);
    c.strokeStyle = palette.brassRim;
    c.lineWidth = Math.max(0.8, cs * 0.018);
    c.globalAlpha = 0.65;
    c.stroke();
    c.globalAlpha = 1;

    // Corner brass bolts
    const sr = Math.max(1.5, cs * 0.036);
    drawScrewRivet(c, -half * 0.72, -half * 0.72, sr, 0.3, palette);
    drawScrewRivet(c, half * 0.72, -half * 0.72, sr, 1.1, palette);
    drawScrewRivet(c, -half * 0.72, half * 0.72, sr, -0.4, palette);
    drawScrewRivet(c, half * 0.72, half * 0.72, sr, 0.8, palette);

    // Recessed feed well
    c.beginPath();
    c.arc(0, 0, cs * 0.29, 0, Math.PI * 2);
    c.fillStyle = palette.slotRecess;
    c.fill();

    // Slowly rotating precision brass spoked gear
    const gearAngle = (isRunning ? timeSec * 1.15 : timeSec * 0.22) % (Math.PI * 2);
    drawSpokedGear(c, 0, 0, cs * 0.265, 8, gearAngle, palette);

    // Miniature badge of next item to emit
    if (m.pattern.length > 0) {
      const nextDef = m.pattern[m.patternIdx % m.pattern.length];
      drawItemGlyphCanvas(c, nextDef, 0, 0, cs * 0.145, theme, palette, { dx: 0.8, dy: 1 }, true);
    }

    // Status indicator LED pip (pulses gently on emit)
    const emitT = getAnimProgress(m.x, m.y, 'emit');
    const pipGlow = emitT !== null ? 1 - emitT : 0.25;
    c.save();
    c.rotate(dirAngle(m.dir));
    const px = half * 0.68;
    const py = -half * 0.56;
    c.beginPath();
    c.arc(px, py, Math.max(1.8, cs * 0.042), 0, Math.PI * 2);
    c.fillStyle = emitT !== null ? palette.brassLight : palette.accentBrass;
    c.globalAlpha = 0.55 + pipGlow * 0.45;
    c.fill();
    c.globalAlpha = 1;
    c.strokeStyle = palette.itemRim;
    c.lineWidth = 0.6;
    c.stroke();
    c.restore();
  }

  function drawSplitter(
    c: CanvasRenderingContext2D,
    m: Extract<Machine, { kind: 'splitter' }>,
    theme: ThemeName,
    palette: ThemePalette,
    cs: number,
    shadow: { dx: number; dy: number },
  ): void {
    const half = cs * 0.43;
    const chamfer = cs * 0.14;
    const hasFilter = m.filterShape !== undefined || m.filterColor !== undefined;

    // 3 output port lips (left, forward, right)
    drawPortLip(c, m.dir, cs, hasFilter ? palette.accentTeal : palette.accentBrass, palette);
    drawPortLip(c, rotateCCW(m.dir), cs, palette.beltRail, palette);
    drawPortLip(c, rotateCW(m.dir), cs, palette.beltRail, palette);

    // Octagonal chamfered shadow & enamel casing
    c.save();
    c.translate(shadow.dx, shadow.dy);
    drawOctagonPath(c, 0, 0, half, chamfer);
    c.fillStyle = palette.shadowKey;
    c.fill();
    c.restore();

    drawOctagonPath(c, 0, 0, half, chamfer);
    const face = c.createLinearGradient(-half, -half, half, half);
    face.addColorStop(0, palette.caseFaceTop);
    face.addColorStop(1, palette.caseFaceBot);
    c.fillStyle = face;
    c.fill();
    c.strokeStyle = palette.borderHud;
    c.lineWidth = Math.max(1, cs * 0.02);
    c.stroke();

    // Recessed Y/T diverter channel
    c.save();
    c.rotate(dirAngle(m.dir));
    c.strokeStyle = palette.slotRecess;
    c.lineWidth = cs * 0.24;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-half * 0.85, 0);
    c.lineTo(half * 0.85, 0);
    c.moveTo(0, -half * 0.85);
    c.lineTo(0, half * 0.85);
    c.stroke();

    // Brass swinging diverter vane showing current round-robin or filter direction
    const vaneAngle = hasFilter
      ? 0
      : m.rrIndex % 3 === 0
        ? -Math.PI * 0.34
        : m.rrIndex % 3 === 1
          ? 0
          : Math.PI * 0.34;
    c.save();
    c.rotate(vaneAngle);
    c.beginPath();
    c.moveTo(-cs * 0.05, 0);
    c.lineTo(cs * 0.26, 0);
    c.strokeStyle = palette.brassLight;
    c.lineWidth = Math.max(2, cs * 0.058);
    c.lineCap = 'round';
    c.stroke();
    c.restore();

    // Center brass pivot
    drawScrewRivet(c, 0, 0, Math.max(2.2, cs * 0.055), vaneAngle, palette);

    // Subtle primary arrow
    drawTinyChevron(
      c,
      half * 0.62,
      0,
      cs * 0.075,
      0,
      hasFilter ? palette.accentTeal : palette.brassLight,
      Math.max(1.1, cs * 0.026),
    );
    c.restore();

    // Inlaid enamel filter chip when filterShape/filterColor is configured
    if (hasFilter) {
      const chipX = -half * 0.45;
      const chipY = -half * 0.45;
      c.beginPath();
      c.arc(chipX, chipY, cs * 0.135, 0, Math.PI * 2);
      c.fillStyle = palette.caseFaceTop;
      c.fill();
      c.strokeStyle = palette.accentBrass;
      c.lineWidth = Math.max(1, cs * 0.024);
      c.stroke();

      const preview: ItemDef = {
        shape: m.filterShape ?? 'disc',
        color: m.filterColor ?? 'brass',
      };
      drawItemGlyphCanvas(c, preview, chipX, chipY, cs * 0.088, theme, palette, { dx: 0, dy: 0 }, false);
    }
  }

  function drawCutter(
    c: CanvasRenderingContext2D,
    m: Extract<Machine, { kind: 'processor' }>,
    palette: ThemePalette,
    cs: number,
    timeSec: number,
    isRunning: boolean,
    shadow: { dx: number; dy: number },
  ): void {
    const half = cs * 0.44;
    const r = cs * 0.15;
    drawPortLip(c, m.dir, cs, palette.accentBrass, palette);
    drawMachineCase(c, half, r, cs, palette, shadow);

    c.save();
    c.rotate(dirAngle(m.dir));

    // Twin anodized guide rails along the feed path
    c.fillStyle = palette.slotRecess;
    c.fillRect(-half * 0.94, -cs * 0.18, half * 1.88, cs * 0.36);

    c.strokeStyle = palette.beltRail;
    c.lineWidth = Math.max(1.1, cs * 0.026);
    c.beginPath();
    c.moveTo(-half * 0.94, -cs * 0.18);
    c.lineTo(half * 0.94, -cs * 0.18);
    c.moveTo(-half * 0.94, cs * 0.18);
    c.lineTo(half * 0.94, cs * 0.18);
    c.stroke();

    // Sweeping circular saw blade on cut event
    const cutT = getAnimProgress(m.x, m.y, 'cut');
    const sweepOffset = cutT !== null ? Math.sin(cutT * Math.PI) * cs * 0.18 : 0;
    const bladeSpin = isRunning ? timeSec * (cutT !== null ? 16 : 4.2) : 0.3;

    // Blade guard housing arch
    drawRoundedRect(c, -cs * 0.11, -half * 0.86, cs * 0.22, half * 1.72, cs * 0.05);
    c.fillStyle = palette.brassDark;
    c.globalAlpha = 0.25;
    c.fill();
    c.globalAlpha = 1;
    c.strokeStyle = palette.brassRim;
    c.lineWidth = Math.max(0.8, cs * 0.018);
    c.stroke();

    // Gleaming brushed-steel saw disc
    c.save();
    c.translate(0, -cs * 0.02 + sweepOffset);
    c.rotate(bladeSpin);
    const bladeR = cs * 0.21;
    const teeth = 12;
    c.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = (i * Math.PI * 2) / teeth;
      const a1 = a0 + Math.PI / teeth;
      const x0 = Math.cos(a0) * bladeR;
      const y0 = Math.sin(a0) * bladeR;
      const x1 = Math.cos(a1) * bladeR * 0.78;
      const y1 = Math.sin(a1) * bladeR * 0.78;
      if (i === 0) c.moveTo(x0, y0);
      else c.lineTo(x0, y0);
      c.lineTo(x1, y1);
    }
    c.closePath();
    const steelGrad = c.createRadialGradient(-bladeR * 0.3, -bladeR * 0.3, 1, 0, 0, bladeR);
    steelGrad.addColorStop(0, '#FFFFFF');
    steelGrad.addColorStop(0.55, '#BCC6CF');
    steelGrad.addColorStop(1, '#717B85');
    c.fillStyle = steelGrad;
    c.fill();
    c.strokeStyle = palette.inkPrimary;
    c.lineWidth = Math.max(0.7, cs * 0.016);
    c.stroke();

    // Brass arbor nut
    drawScrewRivet(c, 0, 0, Math.max(2, cs * 0.052), 0.7, palette);
    c.restore();

    // Vermilion safety index stripe
    c.fillStyle = palette.accentVermilion;
    c.fillRect(-cs * 0.04, -half * 0.78, cs * 0.08, cs * 0.06);

    c.restore();
  }

  function drawPainter(
    c: CanvasRenderingContext2D,
    m: Extract<Machine, { kind: 'processor' }>,
    theme: ThemeName,
    palette: ThemePalette,
    cs: number,
    shadow: { dx: number; dy: number },
  ): void {
    const half = cs * 0.44;
    const r = cs * 0.15;
    const paintColor: ItemColor = m.paintColor ?? 'teal';
    const paintHex = getItemColorHex(theme, paintColor);
    const paintHi = getItemHighlightHex(theme, paintColor);
    const paintShade = getItemShadeHex(theme, paintColor);

    drawPortLip(c, m.dir, cs, paintHex, palette);
    drawMachineCase(c, half, r, cs, palette, shadow);

    c.save();
    c.rotate(dirAngle(m.dir));

    // Recessed glaze pass channel
    c.fillStyle = palette.slotRecess;
    c.fillRect(-half * 0.94, -cs * 0.17, half * 1.88, cs * 0.34);

    // Paint recoil bounce
    const paintT = getAnimProgress(m.x, m.y, 'paint');
    const pulse = paintT !== null ? 1 - Math.sin(paintT * Math.PI) * 0.14 : 1;

    // Brass bridge arm holding ceramic glaze cylinder
    drawRoundedRect(c, -cs * 0.08, -half * 0.78, cs * 0.16, half * 1.56, cs * 0.04);
    c.fillStyle = palette.brassDark;
    c.globalAlpha = 0.3;
    c.fill();
    c.globalAlpha = 1;
    c.strokeStyle = palette.brassRim;
    c.lineWidth = Math.max(0.8, cs * 0.018);
    c.stroke();

    // Ceramic glaze reservoir cylinder
    c.save();
    c.scale(pulse, pulse);
    const potR = cs * 0.21;
    c.beginPath();
    c.arc(0, 0, potR + cs * 0.032, 0, Math.PI * 2);
    c.fillStyle = palette.caseFaceTop;
    c.fill();
    c.strokeStyle = palette.accentBrass;
    c.lineWidth = Math.max(1.2, cs * 0.028);
    c.stroke();

    c.beginPath();
    c.arc(0, 0, potR, 0, Math.PI * 2);
    const g = c.createRadialGradient(-potR * 0.32, -potR * 0.35, potR * 0.08, 0, 0, potR);
    g.addColorStop(0, paintHi);
    g.addColorStop(0.5, paintHex);
    g.addColorStop(1, paintShade);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = palette.itemRim;
    c.lineWidth = Math.max(0.75, cs * 0.018);
    c.stroke();

    // Ceramic glaze meniscus specular crescent
    c.beginPath();
    c.arc(0, 0, potR * 0.65, -Math.PI * 0.88, -Math.PI * 0.2);
    c.strokeStyle = 'rgba(255,255,255,0.62)';
    c.lineWidth = Math.max(1, cs * 0.03);
    c.lineCap = 'round';
    c.stroke();

    // Tiny brass drip nozzle tip
    c.beginPath();
    c.arc(0, 0, cs * 0.048, 0, Math.PI * 2);
    c.fillStyle = palette.brassLight;
    c.fill();
    c.strokeStyle = palette.brassDark;
    c.lineWidth = Math.max(0.7, cs * 0.015);
    c.stroke();
    c.restore();

    c.restore();
  }

  function drawAssembler(
    c: CanvasRenderingContext2D,
    m: Extract<Machine, { kind: 'processor' }>,
    palette: ThemePalette,
    cs: number,
    shadow: { dx: number; dy: number },
  ): void {
    const half = cs * 0.45;
    const chamfer = cs * 0.14;

    // Output lip + dual-side horn intake collars + rear base collar
    drawPortLip(c, m.dir, cs, palette.accentBrass, palette);

    c.save();
    c.rotate(dirAngle(m.dir));
    // Left & right brass horn collars for square core
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(-cs * 0.17, side * half * 0.84);
      c.lineTo(-cs * 0.23, side * (half + cs * 0.07));
      c.lineTo(cs * 0.23, side * (half + cs * 0.07));
      c.lineTo(cs * 0.17, side * half * 0.84);
      c.closePath();
      c.fillStyle = palette.accentBrass;
      c.fill();
      c.strokeStyle = palette.itemRim;
      c.lineWidth = Math.max(0.75, cs * 0.016);
      c.stroke();
    }
    // Rear disc intake slot collar
    c.beginPath();
    c.rect(-half - cs * 0.05, -cs * 0.18, cs * 0.12, cs * 0.36);
    c.fillStyle = palette.beltRail;
    c.fill();
    c.strokeStyle = palette.itemRim;
    c.lineWidth = Math.max(0.75, cs * 0.016);
    c.stroke();
    c.restore();

    // Octagonal chamfered casing
    c.save();
    c.translate(shadow.dx, shadow.dy);
    drawOctagonPath(c, 0, 0, half, chamfer);
    c.fillStyle = palette.shadowKey;
    c.fill();
    c.restore();

    drawOctagonPath(c, 0, 0, half, chamfer);
    const face = c.createLinearGradient(-half, -half, half, half);
    face.addColorStop(0, palette.caseFaceTop);
    face.addColorStop(1, palette.caseFaceBot);
    c.fillStyle = face;
    c.fill();
    c.strokeStyle = palette.borderHud;
    c.lineWidth = Math.max(1, cs * 0.022);
    c.stroke();

    // Press ring recoil on assembled
    const asmT = getAnimProgress(m.x, m.y, 'assemble');
    const ringScale = asmT !== null ? 1 - Math.sin(asmT * Math.PI) * 0.16 : 1;

    c.save();
    c.scale(ringScale, ringScale);

    // Recessed press bed
    drawOctagonPath(c, 0, 0, cs * 0.28, cs * 0.09);
    c.fillStyle = palette.slotRecess;
    c.fill();

    // Heavy octagonal brass press ring
    drawOctagonPath(c, 0, 0, cs * 0.24, cs * 0.08);
    c.strokeStyle = asmT !== null ? palette.brassLight : palette.accentBrass;
    c.lineWidth = Math.max(2.2, cs * 0.068);
    c.stroke();

    // Inner die reticle
    const dieS = cs * 0.16;
    drawRoundedRect(c, -dieS * 0.5, -dieS * 0.5, dieS, dieS, cs * 0.03);
    c.strokeStyle = palette.brassLight;
    c.lineWidth = Math.max(0.85, cs * 0.02);
    c.stroke();
    c.restore();

    // Occupancy indicator pips (baseSlot & coreSlot)
    c.save();
    c.rotate(dirAngle(m.dir));
    const drawPip = (px: number, py: number, lit: boolean, color: string) => {
      c.beginPath();
      c.arc(px, py, Math.max(2.1, cs * 0.048), 0, Math.PI * 2);
      c.fillStyle = lit ? color : palette.slotRecess;
      c.fill();
      c.strokeStyle = palette.brassRim;
      c.lineWidth = Math.max(0.65, cs * 0.014);
      c.stroke();
    };
    drawPip(-half * 0.66, -half * 0.56, m.inputBase !== null, palette.accentTeal);
    drawPip(0, -half * 0.68, m.inputCore !== null, palette.brassLight);
    c.restore();
  }

  function drawHub(
    c: CanvasRenderingContext2D,
    state: SimState,
    m: Extract<Machine, { kind: 'hub' }>,
    theme: ThemeName,
    palette: ThemePalette,
    cs: number,
    shadow: { dx: number; dy: number },
  ): void {
    const acceptT = getAnimProgress(m.x, m.y, 'accept');
    const rejectT = getAnimProgress(m.x, m.y, 'reject');

    // Subtle horizontal shudder on rejection, crisp bounce on delivery
    let offsetX = 0;
    let scale = 1;
    if (rejectT !== null) {
      offsetX = Math.sin(rejectT * Math.PI * 5) * cs * 0.06 * (1 - rejectT);
    }
    if (acceptT !== null) {
      scale = 1 + Math.sin(acceptT * Math.PI) * 0.055;
    }

    c.save();
    c.translate(offsetX, 0);
    c.scale(scale, scale);

    const half = cs * 0.48;
    const chamfer = cs * 0.16;

    // Vermilion rejection warning halo
    if (rejectT !== null) {
      drawOctagonPath(c, 0, 0, half + cs * 0.06, chamfer + cs * 0.02);
      c.fillStyle = palette.warningHalo;
      c.globalAlpha = 1 - rejectT;
      c.fill();
      c.globalAlpha = 1;
    }

    // Contact shadow
    c.save();
    c.translate(shadow.dx * 1.15, shadow.dy * 1.15);
    drawOctagonPath(c, 0, 0, half, chamfer);
    c.fillStyle = palette.shadowKey;
    c.fill();
    c.restore();

    // Brushed brass octagonal chassis
    drawOctagonPath(c, 0, 0, half, chamfer);
    const rimGrad = c.createLinearGradient(-half, -half, half, half);
    rimGrad.addColorStop(0, palette.caseFaceTop);
    rimGrad.addColorStop(1, palette.caseFaceBot);
    c.fillStyle = rimGrad;
    c.fill();
    c.strokeStyle = rejectT !== null ? palette.accentVermilion : palette.accentBrass;
    c.lineWidth = Math.max(1.4, cs * 0.032);
    c.stroke();

    // Recessed precision dial face
    const dialR = cs * 0.37;
    c.beginPath();
    c.arc(0, 0, dialR, 0, Math.PI * 2);
    c.fillStyle = palette.hubDialBg;
    c.fill();
    c.strokeStyle = palette.borderHud;
    c.lineWidth = Math.max(0.85, cs * 0.018);
    c.stroke();

    // Horological quadrant tick marks around dial
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12 - Math.PI / 2;
      const major = i % 3 === 0;
      const r0 = dialR * (major ? 0.80 : 0.86);
      const r1 = dialR * 0.94;
      c.beginPath();
      c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      c.strokeStyle = major ? palette.inkSecondary : palette.gridCross;
      c.lineWidth = major ? Math.max(1, cs * 0.02) : Math.max(0.6, cs * 0.012);
      c.stroke();
    }

    // Razor-sharp circular progress arc(s)
    const activeOrders: OrderGoal[] = state.orders.filter((o) => o.count > 0);
    const arcR = cs * 0.305;
    const arcW = Math.max(2.6, cs * 0.068);
    const startBase = -Math.PI / 2;

    c.beginPath();
    c.arc(0, 0, arcR, 0, Math.PI * 2);
    c.strokeStyle = palette.hubDialTrack;
    c.lineWidth = arcW;
    c.stroke();

    let totalDone = 0;
    let totalGoal = 0;
    for (const o of activeOrders) {
      totalDone += Math.min(o.count, state.delivered[itemKey(o.item)] ?? 0);
      totalGoal += o.count;
    }

    if (activeOrders.length === 1) {
      const ratio = totalGoal > 0 ? clamp01(totalDone / totalGoal) : 0;
      if (ratio > 0) {
        c.beginPath();
        c.arc(0, 0, arcR, startBase, startBase + Math.PI * 2 * ratio);
        c.strokeStyle = ratio >= 1 ? palette.accentBrass : palette.accentTeal;
        c.lineWidth = arcW;
        c.lineCap = 'round';
        c.stroke();
      }
    } else if (activeOrders.length > 1) {
      const gap = 0.14;
      const segSpan = (Math.PI * 2 - gap * activeOrders.length) / activeOrders.length;
      activeOrders.forEach((goal, idx) => {
        const s0 = startBase + idx * (segSpan + gap) + gap * 0.5;
        const done = Math.min(goal.count, state.delivered[itemKey(goal.item)] ?? 0);
        const ratio = clamp01(done / goal.count);
        const col = getItemColorHex(theme, goal.item.color);
        if (ratio > 0) {
          c.beginPath();
          c.arc(0, 0, arcR, s0, s0 + segSpan * ratio);
          c.strokeStyle = col;
          c.lineWidth = arcW;
          c.lineCap = 'round';
          c.stroke();
        }
      });
    }

    // Miniature target glyph above numeric readout
    const isMultiOrder = activeOrders.length > 1;
    if (activeOrders.length > 0 && cs >= 34) {
      drawItemGlyphCanvas(
        c,
        activeOrders[0].item,
        0,
        isMultiOrder ? -cs * 0.115 : -cs * 0.085,
        isMultiOrder ? cs * 0.085 : cs * 0.095,
        theme,
        palette,
        { dx: 0.6, dy: 0.8 },
        true,
      );
    }

    // Crisp tabular monospace progress readout
    c.fillStyle = palette.inkPrimary;
    const fontSize = Math.max(8, Math.round(cs * (totalGoal >= 100 ? 0.135 : 0.155)));
    c.font = `700 ${fontSize}px "SF Mono", "JetBrains Mono", "Menlo", ui-monospace, monospace`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const text = totalGoal > 0 ? `${totalDone}/${totalGoal}` : '∞';
    const textY =
      cs >= 34 && activeOrders.length > 0 ? (isMultiOrder ? cs * 0.065 : cs * 0.115) : 0.5;
    c.fillText(text, 0, textY);

    if (isMultiOrder && cs >= 36) {
      c.fillStyle = palette.inkSecondary;
      const microSize = Math.max(6.5, Math.round(cs * 0.095));
      c.font = `600 ${microSize}px "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif`;
      c.fillText('合计', 0, textY + Math.max(7.5, cs * 0.118));
    }

    // 4 tiny corner rivets on octagonal rim
    const rr = half * 0.72;
    const sr = Math.max(1.3, cs * 0.028);
    drawScrewRivet(c, -rr, -rr, sr, 0.2, palette);
    drawScrewRivet(c, rr, -rr, sr, 0.9, palette);
    drawScrewRivet(c, -rr, rr, sr, -0.4, palette);
    drawScrewRivet(c, rr, rr, sr, 0.5, palette);

    c.restore();
  }

  function drawTrash(
    c: CanvasRenderingContext2D,
    palette: ThemePalette,
    cs: number,
    timeSec: number,
    isRunning: boolean,
    shadow: { dx: number; dy: number },
  ): void {
    const outerR = cs * 0.41;

    // Contact shadow
    c.beginPath();
    c.arc(shadow.dx * 0.8, shadow.dy * 0.8, outerR, 0, Math.PI * 2);
    c.fillStyle = palette.shadowKey;
    c.fill();

    // Brushed outer collar
    c.beginPath();
    c.arc(0, 0, outerR, 0, Math.PI * 2);
    const rimG = c.createLinearGradient(-outerR, -outerR, outerR, outerR);
    rimG.addColorStop(0, palette.caseFaceTop);
    rimG.addColorStop(1, palette.trashRim);
    c.fillStyle = rimG;
    c.fill();
    c.strokeStyle = palette.borderHud;
    c.lineWidth = Math.max(1, cs * 0.02);
    c.stroke();

    // Deep recessed charcoal recovery well
    const wellR = outerR * 0.80;
    c.beginPath();
    c.arc(0, 0, wellR, 0, Math.PI * 2);
    c.fillStyle = palette.trashWell;
    c.fill();

    // Rotating 4-blade shredder turbine inside well
    c.save();
    c.beginPath();
    c.arc(0, 0, wellR, 0, Math.PI * 2);
    c.clip();
    c.rotate((isRunning ? -timeSec * 2.1 : -timeSec * 0.35) % (Math.PI * 2));
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(wellR * 0.55, -wellR * 0.12, wellR * 0.92, -wellR * 0.5);
      c.lineTo(wellR * 0.92, -wellR * 0.18);
      c.quadraticCurveTo(wellR * 0.5, wellR * 0.16, 0, 0);
      c.fillStyle = palette.trashBlade;
      c.fill();
    }

    // Fine protective grille louvers
    c.rotate(isRunning ? timeSec * 2.1 : timeSec * 0.35);
    c.strokeStyle = 'rgba(0,0,0,0.28)';
    c.lineWidth = Math.max(0.8, cs * 0.022);
    for (let i = -2; i <= 2; i++) {
      const y = i * wellR * 0.34;
      c.beginPath();
      c.moveTo(-wellR, y);
      c.lineTo(wellR, y);
      c.stroke();
    }
    c.restore();

    // Center hub rivet
    drawScrewRivet(c, 0, 0, Math.max(1.8, cs * 0.048), 0.78, palette);
  }

  function drawObstacle(
    c: CanvasRenderingContext2D,
    palette: ThemePalette,
    cs: number,
    shadow: { dx: number; dy: number },
  ): void {
    const half = cs * 0.44;
    const r = cs * 0.10;

    // 45° contact shadow
    drawRoundedRect(c, -half + shadow.dx * 1.2, -half + shadow.dy * 1.2, half * 2, half * 2, r);
    c.fillStyle = palette.shadowKey;
    c.fill();

    // Architectural drafting plate base
    drawRoundedRect(c, -half, -half, half * 2, half * 2, r);
    const g = c.createLinearGradient(-half, -half, half, half);
    g.addColorStop(0, palette.obstacleTop);
    g.addColorStop(1, palette.obstacleBase);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = palette.obstacleEdge;
    c.lineWidth = Math.max(1.1, cs * 0.024);
    c.stroke();

    // Diagonal drafting cross-hatch clipped inside inner border
    c.save();
    drawRoundedRect(c, -half * 0.82, -half * 0.82, half * 1.64, half * 1.64, r * 0.5);
    c.clip();
    c.strokeStyle = palette.hatchLine;
    c.lineWidth = Math.max(0.85, cs * 0.02);
    const step = Math.max(5, cs * 0.14);
    for (let d = -cs; d <= cs; d += step) {
      c.beginPath();
      c.moveTo(d - cs, -cs);
      c.lineTo(d + cs, cs);
      c.stroke();
    }
    c.restore();

    // Inner bevel rectangle
    drawRoundedRect(c, -half * 0.82, -half * 0.82, half * 1.64, half * 1.64, r * 0.5);
    c.strokeStyle = palette.bevelLight;
    c.lineWidth = Math.max(0.7, cs * 0.014);
    c.stroke();

    // 4 slotted brass corner rivets
    const sr = Math.max(1.6, cs * 0.036);
    const off = half * 0.68;
    drawScrewRivet(c, -off, -off, sr, 0.25, palette);
    drawScrewRivet(c, off, -off, sr, 1.05, palette);
    drawScrewRivet(c, -off, off, sr, -0.55, palette);
    drawScrewRivet(c, off, off, sr, 0.65, palette);
  }

  function drawBridgeUnderpass(
    c: CanvasRenderingContext2D,
    m: Extract<Machine, { kind: 'bridge' }>,
    palette: ThemePalette,
    cs: number,
  ): void {
    const cx = layout.boardX + (m.x + 0.5) * cs;
    const cy = layout.boardY + (m.y + 0.5) * cs;
    const half = cs * 0.5;
    const underDir = rotateCW(m.dir);

    c.save();
    c.translate(cx, cy);
    c.rotate(dirAngle(underDir));

    // Recessed lower concrete/graphite trough running perpendicularly under the bridge
    const w = cs * 0.56;
    c.fillStyle = palette.slotRecess;
    c.fillRect(-half, -w * 0.5, cs, w);

    // Subtle side rails on underpass
    c.strokeStyle = palette.beltRail;
    c.lineWidth = Math.max(1.2, cs * 0.036);
    c.beginPath();
    c.moveTo(-half, -w * 0.5);
    c.lineTo(half, -w * 0.5);
    c.moveTo(-half, w * 0.5);
    c.lineTo(half, w * 0.5);
    c.stroke();

    // Inner track markings
    c.strokeStyle = palette.beltStripe;
    c.lineWidth = Math.max(1, cs * 0.025);
    c.beginPath();
    c.moveTo(-half * 0.65, -w * 0.42);
    c.lineTo(-half * 0.65, w * 0.42);
    c.moveTo(half * 0.65, -w * 0.42);
    c.lineTo(half * 0.65, w * 0.42);
    c.stroke();

    c.restore();
  }

  function drawBridgeOverpass(
    c: CanvasRenderingContext2D,
    m: Extract<Machine, { kind: 'bridge' }>,
    palette: ThemePalette,
    cs: number,
  ): void {
    const cx = layout.boardX + (m.x + 0.5) * cs;
    const cy = layout.boardY + (m.y + 0.5) * cs;
    const half = cs * 0.5;
    const deckW = cs * 0.54;

    c.save();
    c.translate(cx, cy);
    c.rotate(dirAngle(m.dir));

    // Cast shadow from arched deck onto underpass channel below
    c.fillStyle = palette.steelDeckShade;
    drawRoundedRect(c, -half * 0.92 + 2, -deckW * 0.5 + cs * 0.09, cs * 0.92, deckW, cs * 0.05);
    c.fill();

    // Arched steel-blue bridge deck bed
    const g = c.createLinearGradient(0, -deckW * 0.5, 0, deckW * 0.5);
    g.addColorStop(0, palette.steelDeckRail);
    g.addColorStop(0.18, palette.steelDeck);
    g.addColorStop(0.82, palette.steelDeck);
    g.addColorStop(1, palette.steelDeckShade);
    c.fillStyle = g;
    c.fillRect(-half, -deckW * 0.5, cs, deckW);

    // Side steel girder rails with rivets
    const railH = Math.max(2.6, cs * 0.07);
    c.fillStyle = palette.steelDeckRail;
    c.fillRect(-half, -deckW * 0.5, cs, railH);
    c.fillRect(-half, deckW * 0.5 - railH, cs, railH);

    // Crisp ink edge lines
    c.strokeStyle = palette.itemRim;
    c.lineWidth = Math.max(0.8, cs * 0.018);
    c.beginPath();
    c.moveTo(-half, -deckW * 0.5);
    c.lineTo(half, -deckW * 0.5);
    c.moveTo(-half, deckW * 0.5);
    c.lineTo(half, deckW * 0.5);
    c.stroke();

    // Tiny bridge span rivets
    c.fillStyle = palette.inkPrimary;
    c.globalAlpha = 0.45;
    for (const rx of [-cs * 0.34, 0, cs * 0.34]) {
      c.beginPath();
      c.arc(rx, -deckW * 0.5 + railH * 0.5, Math.max(0.8, cs * 0.016), 0, Math.PI * 2);
      c.arc(rx, deckW * 0.5 - railH * 0.5, Math.max(0.8, cs * 0.016), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    // Direction micro-chevron on overpass center
    drawTinyChevron(c, 0, 0, cs * 0.095, 0, '#FFFFFF', Math.max(1.2, cs * 0.028));

    // Abutment pier caps at deck ends
    c.fillStyle = palette.accentBrass;
    for (const ex of [-half, half - cs * 0.06]) {
      c.fillRect(ex, -deckW * 0.54, cs * 0.06, deckW * 1.08);
    }

    c.restore();
  }

  // --------------------------------------------------------------------------
  // Layer 3: Interpolated Items (with smooth curved corner pathing)
  // --------------------------------------------------------------------------

  function computeItemVisualPos(
    state: SimState,
    item: SimItem,
    alpha: number,
  ): { x: number; y: number } {
    const t = clamp01(alpha);
    const fx = item.fromX + 0.5;
    const fy = item.fromY + 0.5;
    const tx = item.x + 0.5;
    const ty = item.y + 0.5;

    if (item.fromX === item.x && item.fromY === item.y) {
      return { x: tx, y: ty };
    }

    // Gentle quadratic curve bowing when moving into a turning belt
    const m = getMachineAtSafe(state, item.x, item.y);
    if (m && m.kind === 'belt') {
      const entry = detectBeltEntryDir(state, m);
      if (entry !== oppositeDir(m.dir)) {
        const entryVec = dirVec(entry);
        const pc = {
          x: m.x + 0.5 + entryVec.dx * 0.14,
          y: m.y + 0.5 + entryVec.dy * 0.14,
        };
        return quadPoint({ x: fx, y: fy }, pc, { x: tx, y: ty }, t);
      }
    }

    return {
      x: fx + (tx - fx) * t,
      y: fy + (ty - fy) * t,
    };
  }

  // --------------------------------------------------------------------------
  // Layer 5: Selection Reticle & Translucent Ghost Placement Preview
  // --------------------------------------------------------------------------

  function drawCornerReticle(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    half: number,
    arm: number,
    color: string,
    lineWidth: number,
  ): void {
    c.save();
    c.strokeStyle = color;
    c.lineWidth = lineWidth;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    // TL
    c.moveTo(cx - half, cy - half + arm);
    c.lineTo(cx - half, cy - half);
    c.lineTo(cx - half + arm, cy - half);
    // TR
    c.moveTo(cx + half - arm, cy - half);
    c.lineTo(cx + half, cy - half);
    c.lineTo(cx + half, cy - half + arm);
    // BR
    c.moveTo(cx + half, cy + half - arm);
    c.lineTo(cx + half, cy + half);
    c.lineTo(cx + half - arm, cy + half);
    // BL
    c.moveTo(cx - half + arm, cy + half);
    c.lineTo(cx - half, cy + half);
    c.lineTo(cx - half, cy + half - arm);
    c.stroke();
    c.restore();
  }

  function drawGhostPreview(
    c: CanvasRenderingContext2D,
    ghost: GhostPreview,
    palette: ThemePalette,
    l: LayoutMetrics,
  ): void {
    const cs = l.cellSize;
    const cx = l.boardX + (ghost.x + 0.5) * cs;
    const cy = l.boardY + (ghost.y + 0.5) * cs;
    const stroke = ghost.valid ? palette.accentBrass : palette.ghostInvalidStroke;
    const fill = ghost.valid ? palette.ghostValidFill : palette.ghostInvalidFill;

    c.save();
    c.translate(cx, cy);

    const half = cs * 0.44;
    drawRoundedRect(c, -half, -half, half * 2, half * 2, cs * 0.14);
    c.fillStyle = fill;
    c.fill();
    c.setLineDash([4, 3]);
    c.strokeStyle = stroke;
    c.lineWidth = Math.max(1.2, cs * 0.028);
    c.stroke();
    c.setLineDash([]);

    if (ghost.kind === 'erase') {
      c.strokeStyle = palette.ghostInvalidStroke;
      c.lineWidth = Math.max(1.8, cs * 0.042);
      c.lineCap = 'round';
      const s = cs * 0.2;
      c.beginPath();
      c.moveTo(-s, -s);
      c.lineTo(s, s);
      c.moveTo(s, -s);
      c.lineTo(-s, s);
      c.stroke();
    } else {
      c.save();
      c.rotate(dirAngle(ghost.dir));
      drawTinyChevron(c, cs * 0.18, 0, cs * 0.16, 0, stroke, Math.max(1.8, cs * 0.04));
      c.beginPath();
      c.moveTo(-cs * 0.24, 0);
      c.lineTo(cs * 0.2, 0);
      c.strokeStyle = stroke;
      c.lineWidth = Math.max(1.6, cs * 0.036);
      c.lineCap = 'round';
      c.stroke();
      c.restore();

      if (ghost.kind === 'bridge') {
        c.strokeStyle = stroke;
        c.lineWidth = Math.max(1.1, cs * 0.024);
        c.beginPath();
        const perp = dirAngle(rotateCW(ghost.dir));
        c.moveTo(-Math.cos(perp) * cs * 0.34, -Math.sin(perp) * cs * 0.34);
        c.lineTo(Math.cos(perp) * cs * 0.34, Math.sin(perp) * cs * 0.34);
        c.stroke();
      }
    }

    c.restore();

    drawCornerReticle(c, cx, cy, cs * 0.5, cs * 0.13, stroke, Math.max(1.4, cs * 0.032));
  }

  // --------------------------------------------------------------------------
  // Layer 6: Particles, Compass Ripples & Floating Micro-labels
  // --------------------------------------------------------------------------

  function drawEffects(
    c: CanvasRenderingContext2D,
    theme: ThemeName,
    palette: ThemePalette,
    l: LayoutMetrics,
  ): void {
    const cs = l.cellSize;

    // Trash inward swirls
    for (const s of swirls) {
      const p = clamp01(s.life / s.maxLife);
      const px = l.boardX + s.x * cs;
      const py = l.boardY + s.y * cs;
      c.save();
      c.translate(px, py);
      c.rotate(p * Math.PI * 2.5);
      const sc = 1 - p * 0.85;
      c.scale(sc, sc);
      c.globalAlpha = 1 - p;
      drawItemGlyphCanvas(c, s.item, 0, 0, cs * 0.22, theme, palette, { dx: 0, dy: 0 }, false);
      c.restore();
    }

    // Expanding brass drafting compass ripple rings
    for (const r of ripples) {
      const p = easeOutCubic(r.life / r.maxLife);
      const rad = (r.startR + (r.endR - r.startR) * p) * cs;
      const px = l.boardX + r.x * cs;
      const py = l.boardY + r.y * cs;
      c.save();
      c.globalAlpha = (1 - r.life / r.maxLife) * 0.82;
      c.strokeStyle = r.color;
      c.lineWidth = r.lineWidth;
      c.beginPath();
      c.arc(px, py, Math.max(1, rad), 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    // Particles
    for (const p of particles) {
      const t = clamp01(p.life / p.maxLife);
      const alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
      const px = l.boardX + p.x * cs;
      const py = l.boardY + p.y * cs;
      const sz = Math.max(1.5, p.size * cs);
      c.save();
      c.globalAlpha = alpha;
      c.translate(px, py);
      c.rotate(p.rot);
      c.fillStyle = p.color;
      if (p.shape === 'dot') {
        c.beginPath();
        c.arc(0, 0, sz, 0, Math.PI * 2);
        c.fill();
      } else if (p.shape === 'spark') {
        c.fillRect(-sz * 1.4, -sz * 0.42, sz * 2.8, sz * 0.84);
      } else if (p.shape === 'diamond') {
        c.beginPath();
        c.moveTo(0, -sz * 1.35);
        c.lineTo(sz * 0.85, 0);
        c.lineTo(0, sz * 1.35);
        c.lineTo(-sz * 0.85, 0);
        c.closePath();
        c.fill();
      } else {
        c.fillRect(-sz * 0.9, -sz * 0.48, sz * 1.8, sz * 0.96);
      }
      c.restore();
    }

    // Floating +1 micro-callouts
    for (const lbl of labels) {
      const t = clamp01(lbl.life / lbl.maxLife);
      const alpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
      const px = l.boardX + lbl.x * cs;
      const py = l.boardY + lbl.y * cs;
      c.save();
      c.globalAlpha = alpha;
      c.font = `700 ${Math.max(11, Math.round(cs * 0.22))}px "SF Mono", "JetBrains Mono", "Menlo", ui-monospace, monospace`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = palette.bgPaper;
      c.fillText(lbl.text, px + 0.8, py + 0.8);
      c.fillStyle = lbl.color;
      c.fillText(lbl.text, px, py);
      c.restore();
    }
  }

  // --------------------------------------------------------------------------
  // Main Render Entry
  // --------------------------------------------------------------------------

  function render(params: RenderParams): LayoutMetrics {
    resize();
    if (!ctx) return layout;

    const dt = lastTimeSec === 0 ? 0 : Math.max(0, Math.min(0.08, params.timeSec - lastTimeSec));
    lastTimeSec = params.timeSec;
    advanceEffects(dt);

    const { state, theme, alpha, timeSec, isRunning } = params;
    activeTheme = theme;
    const palette = getThemePalette(theme);
    layout = computeLayout(cssW, cssH, state.width, state.height, params.safePadding);
    const cs = layout.cellSize;
    const shadow = { dx: Math.max(1.5, cs * 0.036), dy: Math.max(2.2, cs * 0.052) };
    const beltPhase = isRunning ? clamp01(alpha) : 0;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background + worktable plate + 18px coordinate rulers
    drawBackground(ctx, theme, palette);
    drawWorktable(ctx, state, palette, layout);

    // Optional Blueprint Hint Overlay underneath active machines
    if (params.showHint && params.solution && params.solution.length > 0) {
      drawHintOverlay(ctx, params.solution, palette, layout);
    }

    // Layer 1: Seamless Connected Belts
    for (const m of state.machines) {
      if (!m || m.kind !== 'belt') continue;
      const pT = getAnimProgress(m.x, m.y, 'place');
      const rT = getAnimProgress(m.x, m.y, 'rotate');
      if (pT !== null || rT !== null) {
        const sc = placementScale(pT ?? rT ?? 1);
        const cx = layout.boardX + (m.x + 0.5) * cs;
        const cy = layout.boardY + (m.y + 0.5) * cs;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(sc, sc);
        ctx.translate(-cx, -cy);
        drawBeltCell(ctx, state, m, palette, layout, beltPhase);
        ctx.restore();
      } else {
        drawBeltCell(ctx, state, m, palette, layout, beltPhase);
      }
    }

    // Layer 2a: Bridge recessed underpass troughs (below all items)
    const bridges: Extract<Machine, { kind: 'bridge' }>[] = [];
    for (const m of state.machines) {
      if (m && m.kind === 'bridge') {
        bridges.push(m);
        drawBridgeUnderpass(ctx, m, palette, cs);
      }
    }

    // Layer 2b: Non-bridge machines (spawner, splitter, processors, hub, trash, obstacle)
    for (const m of state.machines) {
      if (!m || m.kind === 'belt' || m.kind === 'bridge') continue;
      const cx = layout.boardX + (m.x + 0.5) * cs;
      const cy = layout.boardY + (m.y + 0.5) * cs;
      const pT = getAnimProgress(m.x, m.y, 'place');
      const rT = getAnimProgress(m.x, m.y, 'rotate');
      const sc = pT !== null ? placementScale(pT) : rT !== null ? placementScale(rT) : 1;

      ctx.save();
      ctx.translate(cx, cy);
      if (sc !== 1) ctx.scale(sc, sc);

      switch (m.kind) {
        case 'spawner':
          drawSpawner(ctx, m, theme, palette, cs, timeSec, isRunning, shadow);
          break;
        case 'splitter':
          drawSplitter(ctx, m, theme, palette, cs, shadow);
          break;
        case 'processor':
          if (m.mode === 'cutter') {
            drawCutter(ctx, m, palette, cs, timeSec, isRunning, shadow);
          } else if (m.mode === 'painter') {
            drawPainter(ctx, m, theme, palette, cs, shadow);
          } else {
            drawAssembler(ctx, m, palette, cs, shadow);
          }
          break;
        case 'hub':
          drawHub(ctx, state, m, theme, palette, cs, shadow);
          break;
        case 'trash':
          drawTrash(ctx, palette, cs, timeSec, isRunning, shadow);
          break;
        case 'obstacle':
          drawObstacle(ctx, palette, cs, shadow);
          break;
      }

      ctx.restore();
    }

    // Collect items into underpass (rendered under bridges) and normal/overpass (on top of bridges)
    const underItems: SimItem[] = [];
    const upperItems: SimItem[] = [];

    for (const m of state.machines) {
      if (!m) continue;
      switch (m.kind) {
        case 'belt':
          if (m.item) upperItems.push(m.item);
          break;
        case 'splitter':
          if (m.item) upperItems.push(m.item);
          break;
        case 'spawner':
          if (m.pendingItem) upperItems.push(m.pendingItem);
          break;
        case 'processor':
          if (m.output) upperItems.push(m.output);
          if (m.inputBase) upperItems.push(m.inputBase);
          if (m.inputCore) upperItems.push(m.inputCore);
          break;
        case 'bridge':
          if (m.secondary) underItems.push(m.secondary);
          if (m.primary) upperItems.push(m.primary);
          break;
        default:
          break;
      }
    }

    // Check if an item is traveling along a perpendicular lane under a bridge
    const itemRadius = cs * 0.22;
    const itemShadow = { dx: Math.max(1.2, cs * 0.028), dy: Math.max(1.8, cs * 0.04) };

    const renderItem = (item: SimItem, dimAlpha = 1) => {
      const pos = computeItemVisualPos(state, item, alpha);
      const px = layout.boardX + pos.x * cs;
      const py = layout.boardY + pos.y * cs;
      ctx.save();
      if (dimAlpha < 1) ctx.globalAlpha = dimAlpha;
      drawItemGlyphCanvas(ctx, item, px, py, itemRadius, theme, palette, itemShadow, true);
      ctx.restore();
    };

    // Layer 3a: Underpass items (visibly passing underneath bridge decks!)
    for (const item of underItems) {
      renderItem(item, 0.92);
    }
    for (const item of upperItems) {
      const m = getMachineAtSafe(state, item.x, item.y);
      const isEnteringBridgeUnder =
        m && m.kind === 'bridge' && axisOf(item.travelDir) !== axisOf(m.dir);
      if (isEnteringBridgeUnder) {
        renderItem(item, 0.92);
      }
    }

    // Layer 4: Bridge Overpass Decks (drawn over underpass items!)
    for (const b of bridges) {
      drawBridgeOverpass(ctx, b, palette, cs);
    }

    // Layer 3b: Belt / Machine / Overpass items
    for (const item of upperItems) {
      const m = getMachineAtSafe(state, item.x, item.y);
      const isEnteringBridgeUnder =
        m && m.kind === 'bridge' && axisOf(item.travelDir) !== axisOf(m.dir);
      if (!isEnteringBridgeUnder) {
        renderItem(item, 1);
      }
    }

    // Layer 5: Selection reticle, subtle hover highlight & Ghost Preview
    if (params.selectedCell) {
      const sx = layout.boardX + (params.selectedCell.x + 0.5) * cs;
      const sy = layout.boardY + (params.selectedCell.y + 0.5) * cs;
      drawCornerReticle(
        ctx,
        sx,
        sy,
        cs * 0.49,
        cs * 0.14,
        palette.accentBrass,
        Math.max(1.8, cs * 0.04),
      );
    }

    if (params.ghost) {
      drawGhostPreview(ctx, params.ghost, palette, layout);
    } else if (params.hoverCell) {
      const hx = layout.boardX + params.hoverCell.x * cs;
      const hy = layout.boardY + params.hoverCell.y * cs;
      ctx.save();
      drawRoundedRect(ctx, hx + 2, hy + 2, cs - 4, cs - 4, cs * 0.12);
      ctx.strokeStyle = palette.highlightGhost;
      ctx.lineWidth = Math.max(1.2, cs * 0.028);
      ctx.stroke();
      ctx.restore();
    }

    // Layer 6: Particles, Compass Ripples & Floating +1 Labels
    drawEffects(ctx, theme, palette, layout);

    ctx.restore();
    return layout;
  }

  return {
    resize,
    setViewport,
    getLayout: () => layout,
    triggerEvents,
    triggerPlacementFeedback,
    render,
    clearEffects,
  };
}
