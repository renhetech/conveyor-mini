import { createSoundEngine } from '../audio/sound';
import { getItemGlyphSvg, getToolIconSvg, getUiIconSvg } from '../render/icons';
import { createRenderer, screenToGrid, type GhostPreview } from '../render/renderer';
import { getItemColorHex, type ThemeName } from '../render/themes';
import { decodeBlueprint, encodeBlueprint } from '../sim/blueprint';
import {
  applyPlacements,
  configureMachine,
  createSimState,
  getEditablePlacements,
  getMachineAt,
  itemKey,
  placeMachine,
  removeMachine,
  rotateCW,
  rotateMachine,
  stepSimulation,
} from '../sim/engine';
import { ALL_LEVELS, getLevelById, LEVELS } from '../sim/levels';
import type {
  Direction,
  ItemColor,
  ItemDef,
  ItemShape,
  LevelDef,
  MachinePlacement,
  SimEvent,
  SimState,
  ToolKind,
} from '../sim/types';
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
  type CompletedLevelRecord,
} from './storage';

type ActiveTool = ToolKind | 'erase';
type ModalKind = 'none' | 'levels' | 'blueprint' | 'complete';

const BASE_TICK_SEC = 0.25; // 4 ticks/sec at 1×, 8 ticks/sec at 2×
const MAX_UNDO = 50;
const COMPLETE_MODAL_DELAY_MS = 480;

const PAINT_COLORS: ItemColor[] = ['ivory', 'teal', 'vermilion', 'cobalt', 'brass'];

const COLOR_LABELS: Record<ItemColor, string> = {
  ivory: '象牙',
  teal: '松石',
  vermilion: '朱砂',
  cobalt: '钴蓝',
  brass: '黄铜',
};

const TOOL_LABELS: Record<ActiveTool, string> = {
  belt: '传送带',
  splitter: '分流',
  bridge: '跨线',
  cutter: '切割',
  painter: '染色',
  assembler: '组装',
  trash: '回收',
  spawner: '原料',
  hub: '出货',
  erase: '拆除',
};

const DIR_ARROWS: Record<Direction, string> = {
  N: '↑',
  E: '→',
  S: '↓',
  W: '←',
};

const SHAPE_OPTIONS: { id: ItemShape; label: string }[] = [
  { id: 'disc', label: '圆盘' },
  { id: 'cut_disc', label: '半圆' },
  { id: 'square', label: '方砖' },
];

const SPLITTER_CYCLE: Array<{ filterShape?: ItemShape; filterColor?: ItemColor; label: string }> = [
  { label: '均衡分流' },
  { filterShape: 'disc', label: '筛选 · 圆盘' },
  { filterShape: 'square', label: '筛选 · 方砖' },
  { filterShape: 'cut_disc', label: '筛选 · 半圆' },
  { filterColor: 'ivory', label: '筛选 · 象牙' },
  { filterColor: 'teal', label: '筛选 · 松石' },
  { filterColor: 'vermilion', label: '筛选 · 朱砂' },
  { filterColor: 'cobalt', label: '筛选 · 钴蓝' },
  { filterColor: 'brass', label: '筛选 · 黄铜' },
];

function levelCode(level: LevelDef): string {
  if (level.isSandbox) return '∞';
  const idx = LEVELS.findIndex((l) => l.id === level.id);
  return idx >= 0 ? String(idx + 1).padStart(2, '0') : '00';
}

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function createBrandEmblemSvg(): string {
  return (
    `<svg class="brand-emblem" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">` +
    `<circle cx="14" cy="14" r="12.2" fill="var(--brass-wash)" stroke="var(--accent-brass)" stroke-width="1.4"/>` +
    `<circle cx="14" cy="14" r="8.8" stroke="var(--border-hud)" stroke-width="0.9" stroke-dasharray="1.6 2.1"/>` +
    `<path d="M14 5.2v2.1M14 20.7v2.1M5.2 14h2.1M20.7 14h2.1" stroke="var(--accent-brass)" stroke-width="1.2" stroke-linecap="round"/>` +
    `<path d="M14 14L14 8.2" stroke="var(--ink-primary)" stroke-width="1.45" stroke-linecap="round"/>` +
    `<path d="M14 14L18.4 16.4" stroke="var(--accent-brass)" stroke-width="1.5" stroke-linecap="round"/>` +
    `<circle cx="14" cy="14" r="1.8" fill="var(--accent-brass)" stroke="var(--ink-primary)" stroke-width="0.8"/>` +
    `</svg>`
  );
}

function createCaretSvg(): string {
  return `<svg class="level-trigger-caret" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>`;
}

export interface GameController {
  dispose(): void;
}

export function mountGame(root: HTMLElement): GameController {
  // Persisted settings
  let theme: ThemeName = loadTheme();
  let muted = loadMuted();
  let completedLevels: Record<string, CompletedLevelRecord> = loadCompletedLevels();

  const initialLevel = getLevelById(loadLastLevelId() ?? '') ?? LEVELS[0];

  // Runtime state
  let currentLevel: LevelDef = initialLevel;
  let simState: SimState = createSimState(currentLevel);
  let playing = true;
  let speed: 1 | 2 = 1;
  let tickAccumSec = 0;
  let activeTool: ActiveTool = 'belt';
  let activeDir: Direction = 'E';
  let activePaintColor: ItemColor = 'teal';
  let activeFilterShape: ItemShape | undefined;
  let activeFilterColor: ItemColor | undefined;
  let activeSpawnerShape: ItemShape = 'disc';
  let activeSpawnerColor: ItemColor = 'ivory';
  let activeSpawnerInterval = 2;
  let showHint = false;
  let modal: ModalKind = 'none';
  let completeDismissedForRun = false;

  // Undo / redo history of editable placements
  let undoStack: MachinePlacement[][] = [];
  let redoStack: MachinePlacement[][] = [];

  // Pointer & drag-chain state
  let hoverCell: { x: number; y: number } | null = null;
  let pointerActive = false;
  let pointerButton = 0;
  let activePointerId: number | null = null;
  let dragMode: 'belt' | 'erase' | 'single' = 'single';
  let startCell: { x: number; y: number } | null = null;
  let lastCell: { x: number; y: number } | null = null;
  let draggedAcrossCell = false;
  let strokeSnapshot: MachinePlacement[] | null = null;
  let strokeMutated = false;

  // Timers & animation frame
  let rafId = 0;
  let lastFrameMs = 0;
  let startTimeMs = 0;
  let toastTimer: number | null = null;
  let completeTimer: number | null = null;
  let copyResetTimer: number | null = null;
  let lastRenderedOrderKey = '';
  let lastRejectedCount = 0;

  // Sound engine
  const sound = createSoundEngine({ muted });

  // Apply theme to document immediately
  const applyDocumentTheme = (next: ThemeName) => {
    document.documentElement.dataset.theme = next;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', next === 'blueprint' ? '#0F1D2C' : '#F3EDE2');
    }
  };
  applyDocumentTheme(theme);

  // Build clean shell DOM
  root.innerHTML = '';
  const appEl = document.createElement('div');
  appEl.className = 'app-root';

  const canvas = document.createElement('canvas');
  canvas.className = 'worktable-canvas';
  canvas.setAttribute('aria-label', '发条工坊工作台画布');
  appEl.appendChild(canvas);

  // Top floating drafting instrument bar
  const topBar = document.createElement('header');
  topBar.className = 'top-bar instrument-bar';

  const topRowPrimary = document.createElement('div');
  topRowPrimary.className = 'top-row-primary';

  const brandGroup = document.createElement('div');
  brandGroup.className = 'brand-group';

  const brandMark = document.createElement('div');
  brandMark.className = 'brand-mark';
  brandMark.innerHTML = `${createBrandEmblemSvg()}<span class="brand-title">发条工坊</span>`;

  const levelBtn = document.createElement('button');
  levelBtn.type = 'button';
  levelBtn.className = 'level-trigger';
  levelBtn.setAttribute('aria-expanded', 'false');
  levelBtn.setAttribute('aria-haspopup', 'dialog');
  levelBtn.title = '切换关卡';

  const levelNumEl = document.createElement('span');
  levelNumEl.className = 'level-trigger-num';
  const levelNameEl = document.createElement('span');
  levelNameEl.className = 'level-trigger-name';
  levelBtn.append(levelNumEl, levelNameEl);
  levelBtn.insertAdjacentHTML('beforeend', createCaretSvg());

  brandGroup.append(brandMark, levelBtn);

  const controlsGroup = document.createElement('div');
  controlsGroup.className = 'controls-group';

  const controlsPrimary = document.createElement('div');
  controlsPrimary.className = 'controls-primary';

  const makeIconBtn = (
    icon: Parameters<typeof getUiIconSvg>[0],
    title: string,
    extraClass = '',
  ) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = extraClass ? `icon-btn ${extraClass}` : 'icon-btn';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.innerHTML = getUiIconSvg(icon);
    return btn;
  };

  const playBtn = makeIconBtn('pause', '暂停 / 播放 (Space)', 'is-play is-active');
  const themeBtn = makeIconBtn(theme === 'blueprint' ? 'sun' : 'moon', '切换典藏纸 / 普鲁士蓝图');
  const muteBtn = makeIconBtn(muted ? 'volumeOff' : 'volumeOn', muted ? '取消静音' : '静音');

  controlsPrimary.append(playBtn, themeBtn, muteBtn);

  const topRowSecondary = document.createElement('div');
  topRowSecondary.className = 'top-row-secondary';

  const orderPill = document.createElement('div');
  orderPill.className = 'order-pill';
  orderPill.setAttribute('aria-live', 'polite');
  const orderChipsWrap = document.createElement('div');
  orderChipsWrap.className = 'order-chips';
  const rejectBadgeEl = document.createElement('span');
  rejectBadgeEl.className = 'reject-badge';
  rejectBadgeEl.title = '误送工件数';

  const controlsSecondary = document.createElement('div');
  controlsSecondary.className = 'controls-secondary';

  const stepBtn = makeIconBtn('step', '单步推进 (.)');
  const speedBtn = document.createElement('button');
  speedBtn.type = 'button';
  speedBtn.className = 'icon-btn speed-btn';
  speedBtn.title = '切换运行速度';
  speedBtn.setAttribute('aria-label', '切换运行速度');
  speedBtn.textContent = '1×';

  const divA = document.createElement('span');
  divA.className = 'bar-divider';

  const undoBtn = makeIconBtn('undo', '撤回 (Ctrl/Cmd+Z)');
  const redoBtn = makeIconBtn('redo', '重做 (Ctrl/Cmd+Shift+Z)', 'hide-mobile');
  const hintBtn = makeIconBtn('hint', '参考提示 (H)');
  const bpBtn = makeIconBtn('blueprint', '蓝图短码导入 / 导出');
  const resetBtn = makeIconBtn('reset', '清空并重置本关', 'is-danger');

  controlsSecondary.append(
    stepBtn,
    speedBtn,
    divA,
    undoBtn,
    redoBtn,
    hintBtn,
    bpBtn,
    resetBtn,
  );

  topRowPrimary.append(brandGroup, controlsPrimary);
  topRowSecondary.append(orderPill, controlsSecondary);

  // Desktop uses flex ordering via `display: contents`
  // Attach controlsGroup wrapping both sub-rows so DOM stays clean on desktop & mobile
  topBar.append(topRowPrimary, topRowSecondary);

  // Arrange exact visual order on desktop vs mobile without redundant DOM churn
  let lastViewportMode: 'mobile' | 'desktop' | null = null;
  const reorderTopBarForViewport = () => {
    const mode: 'mobile' | 'desktop' = window.matchMedia('(max-width: 760px)').matches
      ? 'mobile'
      : 'desktop';
    if (mode === lastViewportMode) return;
    lastViewportMode = mode;

    if (mode === 'mobile') {
      controlsPrimary.append(playBtn, themeBtn, muteBtn);
      controlsSecondary.append(stepBtn, speedBtn, divA, undoBtn, redoBtn, hintBtn, bpBtn, resetBtn);
      topRowSecondary.style.display = '';
      topRowPrimary.append(brandGroup, controlsPrimary);
      topRowSecondary.append(orderPill, controlsSecondary);
    } else {
      // Desktop Swiss single-row: [Brand+Level] ... [Order Pill] ... [Play Step 1x | Undo Redo Hint BP Theme Mute Reset]
      controlsPrimary.append(playBtn, stepBtn, speedBtn);
      controlsSecondary.append(divA, undoBtn, redoBtn, hintBtn, bpBtn, themeBtn, muteBtn, resetBtn);
      controlsGroup.append(controlsPrimary, controlsSecondary);
      topRowPrimary.append(brandGroup, orderPill, controlsGroup);
      topRowSecondary.style.display = 'none';
    }
  };

  // Toast notification
  const toastSlot = document.createElement('div');
  toastSlot.className = 'toast-slot';
  const toastEl = document.createElement('div');
  toastEl.className = 'toast';
  toastSlot.appendChild(toastEl);

  // Bottom floating stack: contextual sub-tray + mechanical tool dock + quiet caption
  const bottomStack = document.createElement('div');
  bottomStack.className = 'bottom-stack';

  const subTray = document.createElement('div');
  subTray.className = 'sub-tray instrument-bar';
  subTray.hidden = true;

  const toolDock = document.createElement('nav');
  toolDock.className = 'tool-dock instrument-bar';
  toolDock.setAttribute('aria-label', '机械组件工具栏');

  const toolDockScroll = document.createElement('div');
  toolDockScroll.className = 'tool-dock-scroll';

  const toolDockPinned = document.createElement('div');
  toolDockPinned.className = 'tool-dock-pinned';

  const captionRibbon = document.createElement('div');
  captionRibbon.className = 'caption-ribbon';

  bottomStack.append(subTray, toolDock, captionRibbon);

  // Modal backdrop
  const modalBackdrop = document.createElement('div');
  modalBackdrop.className = 'modal-backdrop';
  modalBackdrop.hidden = true;

  appEl.append(topBar, toastSlot, bottomStack, modalBackdrop);
  root.appendChild(appEl);

  // Renderer
  const renderer = createRenderer(canvas);

  // Toast helper
  const showToast = (msg: string, tone: 'neutral' | 'ok' | 'error' = 'neutral') => {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastEl.className = `toast is-visible${tone === 'ok' ? ' is-ok' : tone === 'error' ? ' is-error' : ''}`;
    toastEl.innerHTML = `<span class="toast-dot"></span><span>${msg}</span>`;
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
      toastTimer = null;
    }, 2000);
  };

  // Undo / Redo helpers
  const snapshotEditable = (): MachinePlacement[] =>
    getEditablePlacements(simState).map((p) => ({
      ...p,
      ...(p.pattern ? { pattern: p.pattern.map((i) => ({ ...i })) } : {}),
    }));

  const pushUndoSnapshot = (snap: MachinePlacement[]) => {
    undoStack.push(snap);
    if (undoStack.length > MAX_UNDO) {
      undoStack.shift();
    }
    redoStack = [];
    updateToolbarStates();
  };

  const persistCurrentLayout = () => {
    saveLayout(currentLevel.id, snapshotEditable());
  };

  const countEditableMachines = (): number => getEditablePlacements(simState).length;

  // Dynamic safe padding measurement from actual rendered HUD bounding boxes
  let safePadding = { top: 72, right: 20, bottom: 108, left: 20 };

  const measureSafePadding = () => {
    const vh = window.innerHeight || 800;
    const topRect = topBar.getBoundingClientRect();
    const dockRect = toolDock.getBoundingClientRect();
    const captionRect = captionRibbon.getBoundingClientRect();

    const topPad = Math.max(58, Math.round(topRect.bottom + 14));
    const lowestBottomTop = Math.min(dockRect.top, captionRect.top || dockRect.top);
    const baseBottomPad = Math.max(88, Math.round(vh - lowestBottomTop + 18));
    // Give slight extra room on tall desktop screens if sub-tray is open, without violent jumps
    const subExtra = !subTray.hidden && vh >= 680 ? 32 : 0;

    safePadding = {
      top: topPad,
      right: window.innerWidth <= 760 ? 12 : 24,
      bottom: baseBottomPad + subExtra,
      left: window.innerWidth <= 760 ? 12 : 24,
    };
  };

  // UI Rendering helpers
  const updateOrderPill = (force = false) => {
    if (currentLevel.isSandbox) {
      lastRejectedCount = 0;
      const key = 'sandbox';
      if (!force && lastRenderedOrderKey === key) return;
      lastRenderedOrderKey = key;
      rejectBadgeEl.remove();
      rejectBadgeEl.classList.remove('is-pop');
      orderChipsWrap.innerHTML =
        `<span class="order-sandbox-label"><span class="order-sandbox-dot"></span>自由沙盒 · 无限搭建</span>`;
      if (!orderChipsWrap.parentElement) {
        orderPill.appendChild(orderChipsWrap);
      }
      return;
    }

    const parts = simState.orders.map((g) => {
      const k = itemKey(g.item);
      const d = simState.delivered[k] ?? 0;
      return `${k}:${d}/${g.count}`;
    });
    const key = `${theme}|${parts.join(',')}|r:${simState.rejected}`;
    if (!force && lastRenderedOrderKey === key) return;
    lastRenderedOrderKey = key;

    const rejectedIncreased = simState.rejected > lastRejectedCount;
    lastRejectedCount = simState.rejected;

    const chips = simState.orders
      .map((goal) => {
        const k = itemKey(goal.item);
        const delivered = simState.delivered[k] ?? 0;
        const pct = Math.min(100, Math.round((delivered / Math.max(1, goal.count)) * 100));
        const done = delivered >= goal.count;
        return (
          `<div class="order-chip${done ? ' is-complete' : ''}" title="目标交付 ${delivered} / ${goal.count}">` +
          `<span class="order-chip-glyph">${getItemGlyphSvg(goal.item, theme)}</span>` +
          `<span class="order-chip-count">${Math.min(delivered, goal.count)}<span class="order-chip-sep">/</span>${goal.count}</span>` +
          `<span class="order-chip-track"><span class="order-chip-fill" style="width:${pct}%"></span></span>` +
          `</div>`
        );
      })
      .join('');

    orderChipsWrap.innerHTML = chips;
    if (!orderChipsWrap.parentElement) {
      orderPill.appendChild(orderChipsWrap);
    }

    if (simState.rejected > 0) {
      rejectBadgeEl.textContent = `×${simState.rejected}`;
      if (!rejectBadgeEl.parentElement) {
        orderPill.appendChild(rejectBadgeEl);
      }
      if (rejectedIncreased) {
        rejectBadgeEl.classList.remove('is-pop');
        void rejectBadgeEl.offsetWidth;
        rejectBadgeEl.classList.add('is-pop');
      }
    } else {
      rejectBadgeEl.remove();
      rejectBadgeEl.classList.remove('is-pop');
    }
  };

  const updateToolbarStates = () => {
    playBtn.innerHTML = getUiIconSvg(playing ? 'pause' : 'play');
    playBtn.classList.toggle('is-active', playing);
    playBtn.title = playing ? '暂停 (Space)' : '继续运行 (Space)';

    speedBtn.textContent = `${speed}×`;
    speedBtn.classList.toggle('is-active', speed === 2);

    undoBtn.disabled = undoStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;

    hintBtn.classList.toggle('is-active', showHint);
    hintBtn.disabled = !currentLevel.solution || currentLevel.solution.length === 0;

    themeBtn.innerHTML = getUiIconSvg(theme === 'blueprint' ? 'sun' : 'moon');
    muteBtn.innerHTML = getUiIconSvg(muted ? 'volumeOff' : 'volumeOn');
    muteBtn.title = muted ? '取消静音' : '静音';
    muteBtn.classList.toggle('is-active', muted);

    levelBtn.setAttribute('aria-expanded', modal === 'levels' ? 'true' : 'false');
    levelNumEl.textContent = levelCode(currentLevel);
    levelNameEl.textContent = currentLevel.title;

    canvas.dataset.cursor =
      activeTool === 'erase' ? 'erase' : hoverCell ? 'crosshair' : 'default';

    // Update active state inside tool dock
    const toolButtons = toolDock.querySelectorAll<HTMLButtonElement>('[data-tool]');
    toolButtons.forEach((btn) => {
      const t = btn.dataset.tool as ActiveTool;
      btn.classList.toggle('is-active', t === activeTool);
      btn.setAttribute('aria-pressed', t === activeTool ? 'true' : 'false');
    });
    const dirBadge = toolDock.querySelector<HTMLElement>('[data-dir-badge]');
    if (dirBadge) {
      dirBadge.textContent = DIR_ARROWS[activeDir];
    }

    // Caption ribbon
    if (showHint && currentLevel.hint) {
      captionRibbon.textContent = `提示 · ${currentLevel.hint}`;
      captionRibbon.classList.add('is-hint');
    } else if (activeTool === 'painter') {
      captionRibbon.textContent = '染色台 · 再次点击已放置的染色台可快速切换釉色';
      captionRibbon.classList.remove('is-hint');
    } else if (activeTool === 'splitter') {
      captionRibbon.textContent = '分流器 · 再次点击已放置的分流器可切换均衡 / 筛选';
      captionRibbon.classList.remove('is-hint');
    } else if (activeTool === 'erase') {
      captionRibbon.textContent = '拆除模式 · 左键拖拽清除组件，Esc 或 1 返回传送带';
      captionRibbon.classList.remove('is-hint');
    } else if (currentLevel.isSandbox) {
      captionRibbon.textContent = '自由沙盒 · 拖拽铺设传送带 · R 旋转 · 右键拆除 · 可导出蓝图';
      captionRibbon.classList.remove('is-hint');
    } else {
      captionRibbon.textContent = '拖拽铺设传送带 · R 旋转 · 右键拆除 · 点击分流/染色切换配置';
      captionRibbon.classList.remove('is-hint');
    }
  };

  const renderSubTray = () => {
    subTray.innerHTML = '';

    if (activeTool === 'painter') {
      subTray.hidden = false;
      const lbl = document.createElement('span');
      lbl.className = 'sub-tray-label';
      lbl.textContent = '釉色';
      const row = document.createElement('div');
      row.className = 'swatch-row';

      for (const color of PAINT_COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `swatch-btn${activePaintColor === color ? ' is-active' : ''}`;
        btn.title = COLOR_LABELS[color];
        btn.setAttribute('aria-label', `染色颜色 ${COLOR_LABELS[color]}`);
        btn.setAttribute('aria-pressed', activePaintColor === color ? 'true' : 'false');
        const core = document.createElement('span');
        core.className = 'swatch-core';
        core.style.backgroundColor = getItemColorHex(theme, color);
        btn.appendChild(core);
        btn.addEventListener('click', () => {
          sound.unlock();
          activePaintColor = color;
          sound.playRotate();
          renderSubTray();
        });
        row.appendChild(btn);
      }

      subTray.append(lbl, row);
      measureSafePadding();
      return;
    }

    if (activeTool === 'splitter') {
      subTray.hidden = false;
      const hasFilter = activeFilterShape !== undefined || activeFilterColor !== undefined;

      const modeGroup = document.createElement('div');
      modeGroup.className = 'sub-chip-group';

      const balancedBtn = document.createElement('button');
      balancedBtn.type = 'button';
      balancedBtn.className = `sub-chip${!hasFilter ? ' is-active' : ''}`;
      balancedBtn.textContent = '均衡';
      balancedBtn.addEventListener('click', () => {
        sound.unlock();
        activeFilterShape = undefined;
        activeFilterColor = undefined;
        sound.playRotate();
        renderSubTray();
      });
      modeGroup.appendChild(balancedBtn);

      const sep1 = document.createElement('span');
      sep1.className = 'bar-divider';
      sep1.style.height = '14px';

      const shapeGroup = document.createElement('div');
      shapeGroup.className = 'sub-chip-group';
      for (const sh of SHAPE_OPTIONS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sub-chip${activeFilterShape === sh.id ? ' is-active' : ''}`;
        btn.textContent = sh.label;
        btn.addEventListener('click', () => {
          sound.unlock();
          activeFilterShape = activeFilterShape === sh.id ? undefined : sh.id;
          sound.playRotate();
          renderSubTray();
        });
        shapeGroup.appendChild(btn);
      }

      const sep2 = document.createElement('span');
      sep2.className = 'bar-divider';
      sep2.style.height = '14px';

      const colorGroup = document.createElement('div');
      colorGroup.className = 'sub-chip-group';
      for (const color of PAINT_COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `swatch-btn${activeFilterColor === color ? ' is-active' : ''}`;
        btn.style.width = '20px';
        btn.style.height = '20px';
        btn.title = `筛选 ${COLOR_LABELS[color]}`;
        btn.setAttribute('aria-label', `筛选颜色 ${COLOR_LABELS[color]}`);
        const core = document.createElement('span');
        core.className = 'swatch-core';
        core.style.width = '12px';
        core.style.height = '12px';
        core.style.backgroundColor = getItemColorHex(theme, color);
        btn.appendChild(core);
        btn.addEventListener('click', () => {
          sound.unlock();
          activeFilterColor = activeFilterColor === color ? undefined : color;
          sound.playRotate();
          renderSubTray();
        });
        colorGroup.appendChild(btn);
      }

      subTray.append(modeGroup, sep1, shapeGroup, sep2, colorGroup);
      measureSafePadding();
      return;
    }

    if (activeTool === 'spawner' && currentLevel.isSandbox) {
      subTray.hidden = false;
      const lbl = document.createElement('span');
      lbl.className = 'sub-tray-label';
      lbl.textContent = '原料';

      const shapeGroup = document.createElement('div');
      shapeGroup.className = 'sub-chip-group';
      for (const sh of SHAPE_OPTIONS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sub-chip${activeSpawnerShape === sh.id ? ' is-active' : ''}`;
        btn.textContent = sh.label;
        btn.addEventListener('click', () => {
          sound.unlock();
          activeSpawnerShape = sh.id;
          sound.playRotate();
          renderSubTray();
        });
        shapeGroup.appendChild(btn);
      }

      const sep1 = document.createElement('span');
      sep1.className = 'bar-divider';
      sep1.style.height = '14px';

      const colorRow = document.createElement('div');
      colorRow.className = 'swatch-row';
      for (const color of PAINT_COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `swatch-btn${activeSpawnerColor === color ? ' is-active' : ''}`;
        btn.style.width = '20px';
        btn.style.height = '20px';
        btn.title = COLOR_LABELS[color];
        const core = document.createElement('span');
        core.className = 'swatch-core';
        core.style.width = '12px';
        core.style.height = '12px';
        core.style.backgroundColor = getItemColorHex(theme, color);
        btn.appendChild(core);
        btn.addEventListener('click', () => {
          sound.unlock();
          activeSpawnerColor = color;
          sound.playRotate();
          renderSubTray();
        });
        colorRow.appendChild(btn);
      }

      const sep2 = document.createElement('span');
      sep2.className = 'bar-divider';
      sep2.style.height = '14px';

      const stepper = document.createElement('div');
      stepper.className = 'interval-stepper';
      stepper.title = '出料间隔（Tick）';

      const minus = document.createElement('button');
      minus.type = 'button';
      minus.className = 'interval-btn';
      minus.textContent = '−';
      minus.addEventListener('click', () => {
        sound.unlock();
        activeSpawnerInterval = Math.max(1, activeSpawnerInterval - 1);
        sound.playRotate();
        renderSubTray();
      });

      const val = document.createElement('span');
      val.className = 'interval-val';
      val.textContent = `${activeSpawnerInterval}t`;

      const plus = document.createElement('button');
      plus.type = 'button';
      plus.className = 'interval-btn';
      plus.textContent = '+';
      plus.addEventListener('click', () => {
        sound.unlock();
        activeSpawnerInterval = Math.min(12, activeSpawnerInterval + 1);
        sound.playRotate();
        renderSubTray();
      });

      stepper.append(minus, val, plus);
      subTray.append(lbl, shapeGroup, sep1, colorRow, sep2, stepper);
      measureSafePadding();
      return;
    }

    subTray.hidden = true;
    measureSafePadding();
  };

  const updateDockOverflowFade = () => {
    const hasMoreRight =
      toolDockScroll.scrollWidth - toolDockScroll.clientWidth - toolDockScroll.scrollLeft > 2;
    toolDockScroll.classList.toggle('has-overflow-right', hasMoreRight);
  };

  const renderToolDock = () => {
    toolDock.innerHTML = '';
    toolDockScroll.innerHTML = '';
    toolDockPinned.innerHTML = '';

    currentLevel.unlockedTools.forEach((tool, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool-btn';
      btn.dataset.tool = tool;
      btn.title = `${TOOL_LABELS[tool]} (${idx + 1})`;
      btn.innerHTML =
        `<span class="tool-btn-key">${idx + 1}</span>` +
        `<span class="tool-btn-icon">${getToolIconSvg(tool)}</span>` +
        `<span class="tool-btn-label">${TOOL_LABELS[tool]}</span>`;
      btn.addEventListener('click', () => {
        sound.unlock();
        selectTool(tool);
      });
      toolDockScroll.appendChild(btn);
    });

    const divider = document.createElement('span');
    divider.className = 'dock-divider';

    // Rotate action button with live arrow badge
    const rotateBtn = document.createElement('button');
    rotateBtn.type = 'button';
    rotateBtn.className = 'tool-btn';
    rotateBtn.title = '顺时针旋转朝向 (R)';
    rotateBtn.innerHTML =
      `<span class="dir-badge" data-dir-badge>${DIR_ARROWS[activeDir]}</span>` +
      `<span class="tool-btn-icon">${getToolIconSvg('rotate')}</span>` +
      `<span class="tool-btn-label">旋转</span>`;
    rotateBtn.addEventListener('click', () => {
      sound.unlock();
      rotatePlacementDir();
    });
    toolDockPinned.appendChild(rotateBtn);

    // Erase toggle button
    const eraseBtn = document.createElement('button');
    eraseBtn.type = 'button';
    eraseBtn.className = 'tool-btn is-erase';
    eraseBtn.dataset.tool = 'erase';
    eraseBtn.title = '拆除组件 (E / 右键)';
    eraseBtn.innerHTML =
      `<span class="tool-btn-key">E</span>` +
      `<span class="tool-btn-icon">${getToolIconSvg('erase')}</span>` +
      `<span class="tool-btn-label">拆除</span>`;
    eraseBtn.addEventListener('click', () => {
      sound.unlock();
      selectTool(activeTool === 'erase' ? 'belt' : 'erase');
    });
    toolDockPinned.appendChild(eraseBtn);

    toolDock.append(toolDockScroll, divider, toolDockPinned);
    updateToolbarStates();
    updateDockOverflowFade();
  };

  const selectTool = (tool: ActiveTool) => {
    if (tool !== 'erase' && !currentLevel.unlockedTools.includes(tool)) return;
    activeTool = tool;
    renderSubTray();
    updateToolbarStates();
  };

  const rotatePlacementDir = () => {
    activeDir = rotateCW(activeDir);
    sound.playRotate();
    updateToolbarStates();
  };

  // ============================================================================
  // Drafting-Slip Modals
  // ============================================================================

  const closeModal = () => {
    if (completeTimer !== null) {
      window.clearTimeout(completeTimer);
      completeTimer = null;
    }
    if (copyResetTimer !== null) {
      window.clearTimeout(copyResetTimer);
      copyResetTimer = null;
    }
    modal = 'none';
    modalBackdrop.hidden = true;
    modalBackdrop.innerHTML = '';
    updateToolbarStates();
  };

  const makeSlipShell = (kicker: string, title: string, compact = false) => {
    const slip = document.createElement('div');
    slip.className = `drafting-slip${compact ? ' is-compact' : ''}`;
    slip.setAttribute('role', 'dialog');
    slip.setAttribute('aria-modal', 'true');
    slip.setAttribute('aria-label', title);

    for (const c of ['reg-tl', 'reg-tr', 'reg-bl', 'reg-br']) {
      const mark = document.createElement('span');
      mark.className = `reg-corner ${c}`;
      slip.appendChild(mark);
    }

    const header = document.createElement('div');
    header.className = 'slip-header';

    const titleBlock = document.createElement('div');
    titleBlock.innerHTML =
      `<div class="slip-kicker">${kicker}</div>` +
      `<h2 class="slip-title">${title}</h2>`;

    const closeBtn = makeIconBtn('close', '关闭 (Esc)');
    closeBtn.addEventListener('click', closeModal);

    header.append(titleBlock, closeBtn);

    const body = document.createElement('div');
    body.className = 'slip-body';

    const footer = document.createElement('div');
    footer.className = 'slip-footer';

    slip.append(header, body, footer);
    return { slip, body, footer };
  };

  const openLevelsModal = () => {
    modal = 'levels';
    modalBackdrop.innerHTML = '';
    const { slip, body, footer } = makeSlipShell('ARCHIVE INDEX · 关卡目录', '选择图纸');

    const grid = document.createElement('div');
    grid.className = 'level-grid';

    for (const lv of ALL_LEVELS) {
      const record = completedLevels[lv.id];
      const isCurrent = lv.id === currentLevel.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `level-card${isCurrent ? ' is-current' : ''}${lv.isSandbox ? ' is-sandbox' : ''}`;

      const glyphsHtml = lv.isSandbox
        ? ''
        : lv.orders
            .map(
              (g) =>
                `<span class="level-mini-goal">${getItemGlyphSvg(g.item, theme)}×${g.count}</span>`,
            )
            .join('');

      const stampHtml = record
        ? `<span class="level-stamp">${getUiIconSvg('check')}<span>${record.bestTicks}t</span></span>`
        : '';

      if (lv.isSandbox) {
        card.innerHTML =
          `<div style="display:flex;flex-direction:column;gap:3px">` +
          `<div class="level-card-index">∞ SANDBOX</div>` +
          `<div class="level-card-title">${lv.title}</div>` +
          `<div class="level-card-sub">${lv.subtitle}</div>` +
          `</div>` +
          `<span class="level-stamp" style="color:var(--brass-ink);background:var(--brass-wash);border-color:var(--border-brass)">全部解锁</span>`;
      } else {
        card.innerHTML =
          `<div class="level-card-top">` +
          `<span class="level-card-index">NO. ${levelCode(lv)}</span>` +
          `${stampHtml}` +
          `</div>` +
          `<div class="level-card-title">${lv.title}</div>` +
          `<div class="level-card-sub">${lv.subtitle}</div>` +
          `<div class="level-card-meta"><div class="level-card-glyphs">${glyphsHtml}</div></div>`;
      }

      card.addEventListener('click', () => {
        sound.unlock();
        sound.playPlace();
        closeModal();
        loadLevel(lv.id);
      });
      grid.appendChild(card);
    }

    body.appendChild(grid);

    const closeAction = document.createElement('button');
    closeAction.type = 'button';
    closeAction.className = 'btn';
    closeAction.textContent = '返回工作台';
    closeAction.addEventListener('click', closeModal);
    footer.appendChild(closeAction);

    modalBackdrop.appendChild(slip);
    modalBackdrop.hidden = false;
    updateToolbarStates();
  };

  const openBlueprintModal = () => {
    modal = 'blueprint';
    modalBackdrop.innerHTML = '';
    const { slip, body, footer } = makeSlipShell(
      'BLUEPRINT EXCHANGE · 蓝图短码',
      `${levelCode(currentLevel)} ${currentLevel.title}`,
      true,
    );

    const currentCode = encodeBlueprint(currentLevel.id, snapshotEditable());

    // Export section
    const exportSec = document.createElement('div');
    exportSec.className = 'bp-section';

    const expRow = document.createElement('div');
    expRow.className = 'bp-label-row';
    expRow.innerHTML = `<span class="bp-label">当前布局导出（CM1.）</span>`;

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn';
    copyBtn.style.height = '26px';
    copyBtn.style.padding = '0 10px';
    copyBtn.style.fontSize = '11px';
    copyBtn.innerHTML = `${getUiIconSvg('copy')}<span>复制短码</span>`;

    const exportBox = document.createElement('textarea');
    exportBox.className = 'bp-textarea';
    exportBox.readOnly = true;
    exportBox.value = currentCode;
    exportBox.addEventListener('focus', () => exportBox.select());

    copyBtn.addEventListener('click', async () => {
      sound.unlock();
      let copied = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(currentCode);
          copied = true;
        }
      } catch {
        copied = false;
      }
      if (!copied) {
        exportBox.focus();
        exportBox.select();
        try {
          copied = document.execCommand('copy');
        } catch {
          copied = false;
        }
      }
      if (copied) {
        sound.playDeliver(0.6);
        copyBtn.innerHTML = `${getUiIconSvg('check')}<span>已复制</span>`;
        showToast('蓝图短码已复制', 'ok');
        if (copyResetTimer !== null) window.clearTimeout(copyResetTimer);
        copyResetTimer = window.setTimeout(() => {
          copyBtn.innerHTML = `${getUiIconSvg('copy')}<span>复制短码</span>`;
          copyResetTimer = null;
        }, 1600);
      } else {
        showToast('请手动复制框内短码', 'neutral');
      }
    });

    expRow.appendChild(copyBtn);
    exportSec.append(expRow, exportBox);

    // Import section
    const importSec = document.createElement('div');
    importSec.className = 'bp-section';

    const impRow = document.createElement('div');
    impRow.className = 'bp-label-row';
    impRow.innerHTML = `<span class="bp-label">导入蓝图短码</span>`;

    const importBox = document.createElement('textarea');
    importBox.className = 'bp-textarea';
    importBox.placeholder = '粘贴以 CM1. 开头的蓝图短码…';
    importBox.spellcheck = false;

    const statusLine = document.createElement('div');
    statusLine.className = 'bp-status';
    statusLine.textContent = '导入会替换当前可编辑组件，可使用撤回恢复。';

    importSec.append(impRow, importBox, statusLine);
    body.append(exportSec, importSec);

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn';
    cancelBtn.textContent = '关闭';
    cancelBtn.addEventListener('click', closeModal);

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'btn btn-primary';
    applyBtn.textContent = '应用蓝图';
    applyBtn.addEventListener('click', () => {
      sound.unlock();
      const raw = importBox.value.trim();
      if (!raw) {
        statusLine.className = 'bp-status is-error';
        statusLine.textContent = '请先粘贴蓝图短码。';
        sound.playReject();
        return;
      }
      const res = decodeBlueprint(raw, currentLevel);
      if (!res.ok) {
        statusLine.className = 'bp-status is-error';
        statusLine.textContent = res.error;
        sound.playReject();
        return;
      }

      pushUndoSnapshot(snapshotEditable());
      simState = applyPlacements(createSimState(currentLevel), res.placements);
      tickAccumSec = 0;
      completeDismissedForRun = false;
      renderer.clearEffects();
      persistCurrentLayout();
      updateOrderPill(true);
      updateToolbarStates();
      sound.playDeliver(0.85);
      showToast(
        res.skipped > 0
          ? `已应用蓝图（跳过 ${res.skipped} 个固定格）`
          : `已应用 ${res.placements.length} 个组件`,
        'ok',
      );
      closeModal();
    });

    footer.append(cancelBtn, applyBtn);
    modalBackdrop.appendChild(slip);
    modalBackdrop.hidden = false;
    updateToolbarStates();
  };

  const openCompleteModal = () => {
    modal = 'complete';
    modalBackdrop.innerHTML = '';
    const { slip, body, footer } = makeSlipShell(
      'DELIVERY CERTIFICATE · 交付凭证',
      '订单已圆满交付',
      true,
    );

    const usedTicks = simState.completedTick ?? simState.tick;
    const machinesCount = countEditableMachines();
    const rejectedCount = simState.rejected;

    const hero = document.createElement('div');
    hero.className = 'complete-hero';
    hero.innerHTML =
      `<div class="complete-summary">` +
      `<div class="complete-level-meta">NO. ${levelCode(currentLevel)} · ${currentLevel.title}</div>` +
      `<h3 class="complete-headline">工艺验收通过</h3>` +
      `<div class="complete-sub">${currentLevel.subtitle}</div>` +
      `</div>` +
      `<div class="brass-seal" aria-hidden="true">` +
      `<span class="brass-seal-en">VERIFIED</span>` +
      `<span class="brass-seal-zh">已交付</span>` +
      `<span class="brass-seal-en">${usedTicks}T</span>` +
      `</div>`;

    const stats = document.createElement('div');
    stats.className = 'stats-grid';
    stats.innerHTML =
      `<div class="stat-cell">` +
      `<span class="stat-label">用时节拍</span>` +
      `<span class="stat-value">${usedTicks}<span class="stat-unit">t</span></span>` +
      `</div>` +
      `<div class="stat-cell">` +
      `<span class="stat-label">组件数量</span>` +
      `<span class="stat-value">${machinesCount}<span class="stat-unit">台</span></span>` +
      `</div>` +
      `<div class="stat-cell">` +
      `<span class="stat-label">误送数量</span>` +
      `<span class="stat-value${rejectedCount > 0 ? ' is-warn' : ' is-ok'}">${rejectedCount}<span class="stat-unit">件</span></span>` +
      `</div>`;

    body.append(hero, stats);

    const keepBtn = document.createElement('button');
    keepBtn.type = 'button';
    keepBtn.className = 'btn';
    keepBtn.textContent = '继续微调';
    keepBtn.addEventListener('click', () => {
      completeDismissedForRun = true;
      closeModal();
    });

    const levelsBtn = document.createElement('button');
    levelsBtn.type = 'button';
    levelsBtn.className = 'btn';
    levelsBtn.textContent = '全部关卡';
    levelsBtn.addEventListener('click', () => {
      completeDismissedForRun = true;
      openLevelsModal();
    });

    const currentIdx = ALL_LEVELS.findIndex((l) => l.id === currentLevel.id);
    const nextLevel = currentIdx >= 0 && currentIdx + 1 < ALL_LEVELS.length ? ALL_LEVELS[currentIdx + 1] : null;

    footer.append(keepBtn, levelsBtn);

    if (nextLevel) {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn btn-primary';
      nextBtn.innerHTML = `<span>${nextLevel.isSandbox ? '进入自由沙盒' : '下一关'}</span>${getUiIconSvg('next')}`;
      nextBtn.addEventListener('click', () => {
        sound.unlock();
        sound.playPlace();
        closeModal();
        loadLevel(nextLevel.id);
      });
      footer.appendChild(nextBtn);
    }

    modalBackdrop.appendChild(slip);
    modalBackdrop.hidden = false;
    updateToolbarStates();
  };

  // ============================================================================
  // Level Lifecycle & Simulation Events
  // ============================================================================

  const loadLevel = (levelId: string) => {
    const lv = getLevelById(levelId) ?? LEVELS[0];
    currentLevel = lv;
    saveLastLevelId(lv.id);

    simState = createSimState(lv);
    const saved = loadLayout(lv.id);
    if (saved && saved.length > 0) {
      simState = applyPlacements(simState, saved);
    }

    playing = true;
    tickAccumSec = 0;
    showHint = false;
    completeDismissedForRun = false;
    undoStack = [];
    redoStack = [];
    hoverCell = null;
    if (completeTimer !== null) {
      window.clearTimeout(completeTimer);
      completeTimer = null;
    }

    if (activeTool !== 'erase' && !lv.unlockedTools.includes(activeTool)) {
      activeTool = lv.unlockedTools[0] ?? 'belt';
    }

    renderer.clearEffects();
    lastRejectedCount = simState.rejected;
    renderToolDock();
    renderSubTray();
    updateOrderPill(true);
    updateToolbarStates();
    measureSafePadding();
  };

  const handleSimEvents = (events: SimEvent[]) => {
    if (events.length === 0) return;
    renderer.triggerEvents(events, simState);

    let processedSound = false;
    let deliveredRatio = 0;
    let deliveredAny = false;
    let rejectedAny = false;
    let completedNow = false;

    for (const ev of events) {
      if (ev.type === 'cut' || ev.type === 'painted' || ev.type === 'assembled') {
        processedSound = true;
      } else if (ev.type === 'delivered') {
        deliveredAny = true;
        const totalTarget = simState.orders.reduce((s, g) => s + g.count, 0);
        const totalDone = simState.orders.reduce(
          (s, g) => s + Math.min(g.count, simState.delivered[itemKey(g.item)] ?? 0),
          0,
        );
        deliveredRatio = totalTarget > 0 ? totalDone / totalTarget : 0;
      } else if (ev.type === 'rejected') {
        rejectedAny = true;
      } else if (ev.type === 'level_complete') {
        completedNow = true;
      }
    }

    if (processedSound) sound.playProcess();
    if (deliveredAny) sound.playDeliver(deliveredRatio);
    if (rejectedAny) sound.playReject();

    if (completedNow) {
      const usedTicks = simState.completedTick ?? simState.tick;
      const machines = countEditableMachines();
      completedLevels = recordLevelCompletion(currentLevel.id, usedTicks, machines);
      sound.playComplete();

      if (!completeDismissedForRun && modal === 'none') {
        if (completeTimer !== null) window.clearTimeout(completeTimer);
        completeTimer = window.setTimeout(() => {
          completeTimer = null;
          if (simState.completed && !completeDismissedForRun && modal === 'none') {
            openCompleteModal();
          }
        }, COMPLETE_MODAL_DELAY_MS);
      }
    }

    updateOrderPill();
  };

  const performTick = () => {
    const res = stepSimulation(simState);
    simState = res.state;
    handleSimEvents(res.events);
  };

  // ============================================================================
  // Machine Placement, Drag Chains & Configuration Ergonomics
  // ============================================================================

  const buildCurrentPlacement = (): Omit<MachinePlacement, 'x' | 'y'> => {
    switch (activeTool) {
      case 'belt':
        return { kind: 'belt', dir: activeDir };
      case 'splitter': {
        const out: Omit<MachinePlacement, 'x' | 'y'> = { kind: 'splitter', dir: activeDir };
        if (activeFilterShape !== undefined) out.filterShape = activeFilterShape;
        if (activeFilterColor !== undefined) out.filterColor = activeFilterColor;
        return out;
      }
      case 'bridge':
        return { kind: 'bridge', dir: activeDir };
      case 'cutter':
        return { kind: 'processor', dir: activeDir, mode: 'cutter' };
      case 'painter':
        return { kind: 'processor', dir: activeDir, mode: 'painter', paintColor: activePaintColor };
      case 'assembler':
        return { kind: 'processor', dir: activeDir, mode: 'assembler' };
      case 'trash':
        return { kind: 'trash', dir: activeDir };
      case 'spawner': {
        const pattern: ItemDef[] = [{ shape: activeSpawnerShape, color: activeSpawnerColor }];
        return {
          kind: 'spawner',
          dir: activeDir,
          pattern,
          interval: activeSpawnerInterval,
          locked: false,
        };
      }
      case 'hub':
        return { kind: 'hub', dir: activeDir, locked: false };
      case 'erase':
        return { kind: 'belt', dir: activeDir };
    }
  };

  const ensureStrokeUndo = () => {
    if (!strokeMutated && strokeSnapshot) {
      pushUndoSnapshot(strokeSnapshot);
      strokeMutated = true;
    }
  };

  const eraseAt = (x: number, y: number): boolean => {
    const existing = getMachineAt(simState, x, y);
    if (!existing || existing.locked) return false;
    ensureStrokeUndo();
    simState = removeMachine(simState, x, y);
    renderer.triggerPlacementFeedback(x, y, 'delete');
    sound.playDelete();
    return true;
  };

  const placeAt = (x: number, y: number, overrideDir?: Direction): boolean => {
    const existing = getMachineAt(simState, x, y);
    if (existing?.locked) return false;
    const spec = buildCurrentPlacement();
    if (overrideDir) spec.dir = overrideDir;
    ensureStrokeUndo();
    simState = placeMachine(simState, x, y, spec);
    renderer.triggerPlacementFeedback(x, y, 'place');
    sound.playPlace();
    return true;
  };

  const cyclePainterColorAt = (x: number, y: number): boolean => {
    const existing = getMachineAt(simState, x, y);
    if (!existing || existing.locked || existing.kind !== 'processor' || existing.mode !== 'painter') {
      return false;
    }
    const currIdx = PAINT_COLORS.indexOf(existing.paintColor ?? 'teal');
    const nextColor = PAINT_COLORS[(currIdx + 1) % PAINT_COLORS.length];
    ensureStrokeUndo();
    simState = configureMachine(simState, x, y, { paintColor: nextColor });
    activePaintColor = nextColor;
    renderer.triggerPlacementFeedback(x, y, 'rotate');
    sound.playRotate();
    renderSubTray();
    showToast(`染色釉色：${COLOR_LABELS[nextColor]}`);
    return true;
  };

  const cycleSplitterFilterAt = (x: number, y: number): boolean => {
    const existing = getMachineAt(simState, x, y);
    if (!existing || existing.locked || existing.kind !== 'splitter') return false;

    const currentIdx = SPLITTER_CYCLE.findIndex(
      (opt) =>
        opt.filterShape === existing.filterShape && opt.filterColor === existing.filterColor,
    );
    const nextOpt = SPLITTER_CYCLE[(currentIdx + 1) % SPLITTER_CYCLE.length];

    ensureStrokeUndo();
    simState = configureMachine(simState, x, y, {
      filterShape: nextOpt.filterShape,
      filterColor: nextOpt.filterColor,
    });
    activeFilterShape = nextOpt.filterShape;
    activeFilterColor = nextOpt.filterColor;
    renderer.triggerPlacementFeedback(x, y, 'rotate');
    sound.playRotate();
    renderSubTray();
    showToast(`分流器：${nextOpt.label}`);
    return true;
  };

  const getCellFromPointerEvent = (e: PointerEvent): { x: number; y: number } | null => {
    const rect = canvas.getBoundingClientRect();
    return screenToGrid(renderer.getLayout(), e.clientX - rect.left, e.clientY - rect.top);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (modal !== 'none') return;
    if (pointerActive) return;
    sound.unlock();

    const cell = getCellFromPointerEvent(e);
    hoverCell = cell;
    if (!cell) return;

    pointerActive = true;
    activePointerId = e.pointerId;
    pointerButton = e.button;
    startCell = cell;
    lastCell = cell;
    draggedAcrossCell = false;
    strokeSnapshot = snapshotEditable();
    strokeMutated = false;

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture
    }

    // Right-click erases immediately
    if (e.button === 2 || activeTool === 'erase') {
      dragMode = 'erase';
      eraseAt(cell.x, cell.y);
      return;
    }

    if (e.button !== 0) {
      pointerActive = false;
      return;
    }

    const existing = getMachineAt(simState, cell.x, cell.y);
    if (existing?.locked) {
      dragMode = 'single';
      return;
    }

    if (activeTool === 'belt') {
      dragMode = 'belt';
      if (existing?.kind === 'belt') {
        // Wait to see whether user drags to connect a chain or clicks to rotate
        return;
      }
      placeAt(cell.x, cell.y);
      return;
    }

    dragMode = 'single';

    if (activeTool === 'painter' && existing?.kind === 'processor' && existing.mode === 'painter') {
      cyclePainterColorAt(cell.x, cell.y);
      return;
    }

    if (activeTool === 'splitter' && existing?.kind === 'splitter') {
      cycleSplitterFilterAt(cell.x, cell.y);
      return;
    }

    // Clicking an existing identical rotatable machine rotates it CW
    const sameKind =
      existing &&
      ((activeTool === 'bridge' && existing.kind === 'bridge') ||
        (activeTool === 'cutter' && existing.kind === 'processor' && existing.mode === 'cutter') ||
        (activeTool === 'assembler' &&
          existing.kind === 'processor' &&
          existing.mode === 'assembler') ||
        (activeTool === 'spawner' && existing.kind === 'spawner'));

    if (sameKind) {
      ensureStrokeUndo();
      simState = rotateMachine(simState, cell.x, cell.y, 1);
      const updated = getMachineAt(simState, cell.x, cell.y);
      if (updated) activeDir = updated.dir;
      renderer.triggerPlacementFeedback(cell.x, cell.y, 'rotate');
      sound.playRotate();
      updateToolbarStates();
      return;
    }

    placeAt(cell.x, cell.y);
  };

  const onPointerMove = (e: PointerEvent) => {
    const cell = getCellFromPointerEvent(e);
    hoverCell = cell;

    if (!pointerActive || e.pointerId !== activePointerId || !cell) {
      return;
    }

    if (lastCell && cell.x === lastCell.x && cell.y === lastCell.y) {
      return;
    }

    draggedAcrossCell = true;

    if (dragMode === 'erase' || pointerButton === 2) {
      eraseAt(cell.x, cell.y);
      lastCell = cell;
      return;
    }

    if (dragMode === 'belt' && lastCell) {
      let cx = lastCell.x;
      let cy = lastCell.y;
      while (cx !== cell.x || cy !== cell.y) {
        const dx = cell.x - cx;
        const dy = cell.y - cy;
        let nx = cx;
        let ny = cy;
        let stepDir: Direction;
        if (Math.abs(dx) >= Math.abs(dy)) {
          nx += dx > 0 ? 1 : -1;
          stepDir = dx > 0 ? 'E' : 'W';
        } else {
          ny += dy > 0 ? 1 : -1;
          stepDir = dy > 0 ? 'S' : 'N';
        }

        // Reorient previous unlocked belt unless the target is a locked obstacle or spawner
        const prev = getMachineAt(simState, cx, cy);
        const target = getMachineAt(simState, nx, ny);
        const canReorientInto =
          !target ||
          (target.kind !== 'obstacle' &&
            target.kind !== 'spawner' &&
            (!target.locked || target.kind === 'hub' || target.kind === 'trash'));

        if (prev && !prev.locked && prev.kind === 'belt' && prev.dir !== stepDir && canReorientInto) {
          ensureStrokeUndo();
          simState = configureMachine(simState, cx, cy, { dir: stepDir });
        }

        activeDir = stepDir;
        placeAt(nx, ny, activeDir);
        cx = nx;
        cy = ny;
      }
      updateToolbarStates();
      lastCell = cell;
    }
  };

  const finishPointerStroke = (e: PointerEvent) => {
    if (!pointerActive || e.pointerId !== activePointerId) return;

    // A quick tap on an existing belt (no drag) rotates it CW
    if (
      dragMode === 'belt' &&
      !draggedAcrossCell &&
      startCell &&
      pointerButton === 0
    ) {
      const existing = getMachineAt(simState, startCell.x, startCell.y);
      if (existing && !existing.locked && existing.kind === 'belt') {
        ensureStrokeUndo();
        simState = rotateMachine(simState, startCell.x, startCell.y, 1);
        const updated = getMachineAt(simState, startCell.x, startCell.y);
        if (updated) activeDir = updated.dir;
        renderer.triggerPlacementFeedback(startCell.x, startCell.y, 'rotate');
        sound.playRotate();
        updateToolbarStates();
      }
    }

    if (strokeMutated) {
      persistCurrentLayout();
    }

    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if not captured
    }

    pointerActive = false;
    activePointerId = null;
    startCell = null;
    lastCell = null;
    strokeSnapshot = null;
    strokeMutated = false;
  };

  const onPointerLeave = () => {
    if (!pointerActive) {
      hoverCell = null;
    }
  };

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  // ============================================================================
  // Button Actions & Keyboard Shortcuts
  // ============================================================================

  const togglePlay = () => {
    playing = !playing;
    if (playing) tickAccumSec = 0;
    updateToolbarStates();
  };

  const singleStep = () => {
    playing = false;
    tickAccumSec = 0;
    performTick();
    updateToolbarStates();
  };

  const toggleSpeed = () => {
    speed = speed === 1 ? 2 : 1;
    sound.playRotate();
    updateToolbarStates();
  };

  const undo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack.pop()!;
    redoStack.push(snapshotEditable());
    simState = applyPlacements(simState, prev);
    persistCurrentLayout();
    sound.playRotate();
    updateToolbarStates();
    showToast('已撤回');
  };

  const redo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack.pop()!;
    undoStack.push(snapshotEditable());
    simState = applyPlacements(simState, next);
    persistCurrentLayout();
    sound.playRotate();
    updateToolbarStates();
    showToast('已重做');
  };

  const toggleHint = () => {
    if (!currentLevel.solution || currentLevel.solution.length === 0) return;
    showHint = !showHint;
    sound.playRotate();
    updateToolbarStates();
  };

  const toggleTheme = () => {
    theme = theme === 'archival' ? 'blueprint' : 'archival';
    saveTheme(theme);
    applyDocumentTheme(theme);
    sound.playRotate();
    updateOrderPill(true);
    updateToolbarStates();
    renderSubTray();
  };

  const toggleMute = () => {
    muted = !muted;
    saveMuted(muted);
    sound.setMuted(muted);
    if (!muted) sound.unlock();
    updateToolbarStates();
  };

  const resetLevel = () => {
    const prev = snapshotEditable();
    if (prev.length > 0) {
      pushUndoSnapshot(prev);
    }
    simState = createSimState(currentLevel);
    clearLayout(currentLevel.id);
    tickAccumSec = 0;
    completeDismissedForRun = false;
    if (completeTimer !== null) {
      window.clearTimeout(completeTimer);
      completeTimer = null;
    }
    renderer.clearEffects();
    sound.playDelete();
    lastRejectedCount = 0;
    updateOrderPill(true);
    updateToolbarStates();
    showToast('已重置本关');
  };

  levelBtn.addEventListener('click', () => {
    sound.unlock();
    if (modal === 'levels') {
      closeModal();
    } else {
      openLevelsModal();
    }
  });

  playBtn.addEventListener('click', () => {
    sound.unlock();
    togglePlay();
  });

  stepBtn.addEventListener('click', () => {
    sound.unlock();
    singleStep();
  });

  speedBtn.addEventListener('click', () => {
    sound.unlock();
    toggleSpeed();
  });

  undoBtn.addEventListener('click', () => {
    sound.unlock();
    undo();
  });

  redoBtn.addEventListener('click', () => {
    sound.unlock();
    redo();
  });

  hintBtn.addEventListener('click', () => {
    sound.unlock();
    toggleHint();
  });

  bpBtn.addEventListener('click', () => {
    sound.unlock();
    if (modal === 'blueprint') {
      closeModal();
    } else {
      openBlueprintModal();
    }
  });

  themeBtn.addEventListener('click', () => {
    sound.unlock();
    toggleTheme();
  });

  muteBtn.addEventListener('click', () => {
    toggleMute();
  });

  resetBtn.addEventListener('click', () => {
    sound.unlock();
    resetLevel();
  });

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) {
      if (modal === 'complete') completeDismissedForRun = true;
      closeModal();
    }
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (isEditableTarget(e.target)) {
      if (e.key === 'Escape' && modal !== 'none') {
        closeModal();
      }
      return;
    }

    const key = e.key;
    const mod = e.metaKey || e.ctrlKey;

    if (key === 'Escape') {
      if (modal !== 'none') {
        if (modal === 'complete') completeDismissedForRun = true;
        closeModal();
      } else if (activeTool === 'erase') {
        selectTool('belt');
      }
      return;
    }

    if (modal !== 'none') return;

    if (mod && (key === 'z' || key === 'Z')) {
      e.preventDefault();
      sound.unlock();
      if (e.shiftKey) {
        redo();
      } else {
        undo();
      }
      return;
    }

    if (mod && (key === 'y' || key === 'Y')) {
      e.preventDefault();
      sound.unlock();
      redo();
      return;
    }

    if (key === ' ') {
      e.preventDefault();
      sound.unlock();
      togglePlay();
      return;
    }

    if (key === 'r' || key === 'R') {
      e.preventDefault();
      sound.unlock();
      rotatePlacementDir();
      return;
    }

    if (key === '.') {
      e.preventDefault();
      sound.unlock();
      singleStep();
      return;
    }

    if (key === 'h' || key === 'H') {
      e.preventDefault();
      sound.unlock();
      toggleHint();
      return;
    }

    if (key === 'e' || key === 'E' || key === 'Backspace') {
      e.preventDefault();
      sound.unlock();
      selectTool(activeTool === 'erase' ? 'belt' : 'erase');
      return;
    }

    if (key >= '1' && key <= '9') {
      const idx = Number(key) - 1;
      const tool = currentLevel.unlockedTools[idx];
      if (tool) {
        sound.unlock();
        selectTool(tool);
      }
    }
  };

  // Ghost preview builder
  const buildGhostPreview = (): GhostPreview | null => {
    if (!hoverCell || modal !== 'none') return null;
    const existing = getMachineAt(simState, hoverCell.x, hoverCell.y);
    const valid = activeTool === 'erase' ? Boolean(existing && !existing.locked) : !existing?.locked;
    const ghost: GhostPreview = {
      x: hoverCell.x,
      y: hoverCell.y,
      kind: activeTool,
      dir: activeDir,
      valid,
    };
    if (activeTool === 'painter') {
      ghost.paintColor = activePaintColor;
    }
    if (activeTool === 'splitter') {
      if (activeFilterShape !== undefined) ghost.filterShape = activeFilterShape;
      if (activeFilterColor !== undefined) ghost.filterColor = activeFilterColor;
    }
    return ghost;
  };

  // Resize handling
  const onResize = () => {
    reorderTopBarForViewport();
    renderer.resize();
    measureSafePadding();
    updateDockOverflowFade();
  };

  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measureSafePadding()) : null;
  if (resizeObserver) {
    resizeObserver.observe(topBar);
    resizeObserver.observe(toolDock);
  }

  // Register listeners
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', finishPointerStroke);
  window.addEventListener('pointercancel', finishPointerStroke);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);
  toolDockScroll.addEventListener('scroll', updateDockOverflowFade, { passive: true });

  // Initial layout & level load
  reorderTopBarForViewport();
  loadLevel(initialLevel.id);

  // Main 60fps animation & discrete simulation loop
  const frame = (nowMs: number) => {
    if (startTimeMs === 0) {
      startTimeMs = nowMs;
      lastFrameMs = nowMs;
    }
    const dtSec = Math.max(0, Math.min(0.1, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    const tickDur = BASE_TICK_SEC / speed;

    if (playing) {
      tickAccumSec += dtSec;
      let steps = 0;
      while (tickAccumSec >= tickDur && steps < 4) {
        tickAccumSec -= tickDur;
        performTick();
        steps += 1;
      }
      if (steps >= 4) {
        tickAccumSec = 0;
      }
    }

    const alpha = playing ? Math.min(1, tickAccumSec / tickDur) : 1;

    renderer.render({
      state: simState,
      theme,
      alpha,
      timeSec: (nowMs - startTimeMs) / 1000,
      isRunning: playing,
      safePadding,
      hoverCell,
      ghost: buildGhostPreview(),
      showHint,
      solution: currentLevel.solution,
      tickDurationSec: tickDur,
    });

    rafId = window.requestAnimationFrame(frame);
  };

  rafId = window.requestAnimationFrame(frame);

  return {
    dispose() {
      window.cancelAnimationFrame(rafId);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      if (completeTimer !== null) window.clearTimeout(completeTimer);
      if (copyResetTimer !== null) window.clearTimeout(copyResetTimer);
      if (resizeObserver) resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishPointerStroke);
      window.removeEventListener('pointercancel', finishPointerStroke);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      toolDockScroll.removeEventListener('scroll', updateDockOverflowFade);
      sound.dispose();
    },
  };
}
