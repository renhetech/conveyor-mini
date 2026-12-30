const core = require('../../utils/core.js');

const BASE_TICK_SEC = 0.25;
const MAX_UNDO = 50;
const COMPLETE_MODAL_DELAY_MS = 480;

const PAINT_COLORS = ['ivory', 'teal', 'vermilion', 'cobalt', 'brass'];

const COLOR_LABELS = {
  ivory: '象牙',
  teal: '松石',
  vermilion: '朱砂',
  cobalt: '钴蓝',
  brass: '黄铜',
};

const TOOL_LABELS = {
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

const DIR_ARROWS = {
  N: '↑',
  E: '→',
  S: '↓',
  W: '←',
};

const SHAPE_OPTIONS = [
  { id: 'disc', label: '圆盘' },
  { id: 'cut_disc', label: '半圆' },
  { id: 'square', label: '方砖' },
];

const SPLITTER_CYCLE = [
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

function createWxStorage() {
  return {
    getItem(key) {
      try {
        const val = wx.getStorageSync(key);
        return typeof val === 'string' && val.length > 0 ? val : val === '' ? '' : null;
      } catch (_err) {
        return null;
      }
    },
    setItem(key, value) {
      try {
        wx.setStorageSync(key, value);
      } catch (_err) {
        // Ignore storage quota errors
      }
    },
    removeItem(key) {
      try {
        wx.removeStorageSync(key);
      } catch (_err) {
        // Ignore removal errors
      }
    },
  };
}

function hapticLight() {
  try {
    if (typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type: 'light' });
    }
  } catch (_err) {
    // Ignore unsupported vibration APIs
  }
}

function levelCode(level) {
  if (level.isSandbox) return '∞';
  const idx = core.LEVELS.findIndex((l) => l.id === level.id);
  return idx >= 0 ? String(idx + 1).padStart(2, '0') : '00';
}

function measureViewport(sizeOverride) {
  let windowWidth = (sizeOverride && sizeOverride.windowWidth) || 390;
  let windowHeight = (sizeOverride && sizeOverride.windowHeight) || 844;
  let pixelRatio = 2;
  let safeTop = 44;
  let safeBottom = 16;
  let capsuleHeight = 32;
  let capsuleRightPad = 96;
  let capsuleAvailW = Math.max(120, windowWidth - 20 - capsuleRightPad);

  try {
    const winInfo =
      typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
    if (winInfo) {
      windowWidth = (sizeOverride && sizeOverride.windowWidth) || winInfo.windowWidth || windowWidth;
      windowHeight =
        (sizeOverride && sizeOverride.windowHeight) || winInfo.windowHeight || windowHeight;
      pixelRatio = winInfo.pixelRatio || pixelRatio;
      const sa = winInfo.safeArea;
      if (sa) {
        safeBottom = Math.max(10, windowHeight - sa.bottom + 8);
      }
      safeTop = Math.max(12, winInfo.statusBarHeight || safeTop);
    }
  } catch (_err) {
    // Use fallback dimensions
  }

  try {
    if (typeof wx.getMenuButtonBoundingClientRect === 'function') {
      const rect = wx.getMenuButtonBoundingClientRect();
      if (rect && rect.height > 0 && rect.left > 0) {
        safeTop = rect.top;
        capsuleHeight = rect.height;
        // 10px outer HUD right offset + 8px breathing room left of native capsule
        capsuleRightPad = Math.max(88, Math.round(windowWidth - rect.left - 10 + 8));
        capsuleAvailW = Math.max(120, Math.round(rect.left - 10 - 8));
      }
    }
  } catch (_err) {
    // Keep conservative fallback padding
    capsuleAvailW = Math.max(120, windowWidth - 20 - capsuleRightPad);
  }

  const isCompact = capsuleAvailW < 230;
  const isNarrow = windowWidth <= 385;
  const isUltraNarrow = windowWidth < 360;
  let dockSizeClass = 'dock-lg';
  if (windowWidth <= 368) {
    dockSizeClass = 'dock-xs';
  } else if (windowWidth <= 385) {
    dockSizeClass = 'dock-sm';
  } else if (windowWidth <= 410) {
    dockSizeClass = 'dock-md';
  } else if (windowWidth <= 424) {
    dockSizeClass = 'dock-md-lg';
  }

  return {
    windowWidth,
    windowHeight,
    pixelRatio: Math.min(2.5, Math.max(1, pixelRatio)),
    safeTop,
    safeBottom,
    capsuleHeight,
    capsuleRightPad,
    capsuleAvailW,
    isCompact,
    isNarrow,
    isUltraNarrow,
    dockSizeClass,
  };
}

Page({
  data: {
    theme: 'archival',
    paperBg: '#F3EDE2',
    winW: 390,
    winH: 844,
    safeTop: 44,
    safeBottom: 16,
    capsuleHeight: 32,
    capsuleRightPad: 96,
    isCompact: false,
    isNarrow: false,
    isUltraNarrow: false,
    dockSizeClass: 'dock-md',

    levelId: 'lv1',
    levelCode: '01',
    levelTitle: '初启传动',
    isSandbox: false,
    producedCount: 0,
    orderBadges: [],
    tickDisplay: '00',

    isRunning: false,
    speed: 1,
    canUndo: false,
    showHint: false,
    muted: false,

    activeTool: 'belt',
    activePaintColor: 'teal',
    activePaintHex: '#1E6F6C',
    activeSpawnShape: 'disc',
    activeSpawnColor: 'ivory',
    splitterLabel: '均衡分流',
    dirArrow: '→',
    showSubTray: false,
    toolItems: [],
    paintOptions: [],
    shapeOptions: SHAPE_OPTIONS,

    hintText: '',
    toastText: '',

    modal: 'none',
    levelCards: [],
    completeTicks: 0,
    completeMachines: 0,
    completeRejected: 0,
    hasNextLevel: true,
  },

  onLoad() {
    this._storage = createWxStorage();
    this._viewport = measureViewport();
    this._theme = core.loadTheme(this._storage);
    this._muted = core.loadMuted(this._storage);
    this._completedLevels = core.loadCompletedLevels(this._storage);

    const lastId = core.loadLastLevelId(this._storage);
    const initialLevel = core.getLevelById(lastId || '') || core.LEVELS[0];

    this._level = initialLevel;
    this._simState = core.createSimState(initialLevel);
    const saved = core.loadLayout(initialLevel.id, this._storage);
    if (saved && saved.length > 0) {
      this._simState = core.applyPlacements(this._simState, saved);
    }

    this._activeTool = 'belt';
    this._activeDir = 'E';
    this._activePaintColor = 'teal';
    this._activeSplitterIdx = 0;
    this._activeFilterShape = undefined;
    this._activeFilterColor = undefined;
    this._activeSpawnShape = 'disc';
    this._activeSpawnColor = 'ivory';

    this._isRunning = false;
    this._speed = 1;
    this._showHint = false;
    this._modal = 'none';
    this._undoStack = [];
    this._accumSec = 0;
    this._timeSec = 0;
    this._lastFrameMs = 0;
    this._rafId = null;
    this._canvas = null;
    this._canvasLeft = 0;
    this._canvasTop = 0;
    this._hudInsets = null;
    this._lastHudKey = '';
    this._renderer = null;
    this._completeTimer = null;
    this._toastTimer = null;

    // Touch drag state
    this._touchActive = false;
    this._dragMode = 'single';
    this._startCell = null;
    this._lastCell = null;
    this._draggedAcrossCell = false;
    this._strokeSnapshot = null;
    this._strokeMutated = false;

    this._sound = core.createSoundEngine({
      muted: this._muted,
      ctxFactory: () => {
        try {
          if (typeof wx.createWebAudioContext === 'function') {
            return wx.createWebAudioContext();
          }
        } catch (_err) {
          // Ignore WebAudio unavailable
        }
        return null;
      },
    });

    this.setData({
      theme: this._theme,
      paperBg: core.getThemePalette(this._theme).bgPaper,
      winW: this._viewport.windowWidth,
      winH: this._viewport.windowHeight,
      safeTop: this._viewport.safeTop,
      safeBottom: this._viewport.safeBottom,
      capsuleHeight: this._viewport.capsuleHeight,
      capsuleRightPad: this._viewport.capsuleRightPad,
      isCompact: this._viewport.isCompact,
      isNarrow: this._viewport.isNarrow,
      isUltraNarrow: this._viewport.isUltraNarrow,
      dockSizeClass: this._viewport.dockSizeClass,
      muted: this._muted,
    });

    this.syncHud();
    this.syncLevelCards();
  },

  onReady() {
    this.initCanvas();
  },

  onResize(res) {
    const vp = measureViewport(res && res.size);
    this._viewport = vp;
    this.setData({
      winW: vp.windowWidth,
      winH: vp.windowHeight,
      safeTop: vp.safeTop,
      safeBottom: vp.safeBottom,
      capsuleHeight: vp.capsuleHeight,
      capsuleRightPad: vp.capsuleRightPad,
      isCompact: vp.isCompact,
      isNarrow: vp.isNarrow,
      isUltraNarrow: vp.isUltraNarrow,
      dockSizeClass: vp.dockSizeClass,
    });
    if (this._renderer) {
      this._renderer.setViewport(vp.windowWidth, vp.windowHeight, vp.pixelRatio);
      this.renderFrame(0);
    }
    this.scheduleHudMeasure();
  },

  onUnload() {
    this.stopLoop();
    if (this._completeTimer) {
      clearTimeout(this._completeTimer);
      this._completeTimer = null;
    }
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }
    if (this._sound) {
      this._sound.dispose();
      this._sound = null;
    }
  },

  onHide() {
    this.stopLoop();
    if (this._isRunning) {
      this._isRunning = false;
      this.setData({ isRunning: false });
    }
  },

  onShow() {
    if (this._canvas && this._renderer && !this._rafId) {
      this._lastFrameMs = 0;
      this.startLoop();
    }
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query
      .select('#board')
      .fields({ node: true, size: true, rect: true })
      .exec((res) => {
        const entry = res && res[0];
        if (!entry || !entry.node) {
          return;
        }
        const canvas = entry.node;
        const w = this._viewport.windowWidth || entry.width;
        const h = this._viewport.windowHeight || entry.height;
        const dpr = this._viewport.pixelRatio;

        this._canvas = canvas;
        this._canvasLeft = typeof entry.left === 'number' ? entry.left : 0;
        this._canvasTop = typeof entry.top === 'number' ? entry.top : 0;
        this._renderer = core.createRenderer(canvas, {
          width: w,
          height: h,
          pixelRatio: dpr,
          canvasFactory: (tw, th) => {
            try {
              if (typeof wx.createOffscreenCanvas === 'function') {
                return wx.createOffscreenCanvas({ type: '2d', width: tw, height: th });
              }
            } catch (_err) {
              // Fall back cleanly to solid paper color without grain tile
            }
            return null;
          },
        });

        this.renderFrame(0);
        this.startLoop();
        this.measureHudInsets();
      });
  },

  scheduleHudMeasure() {
    if (typeof wx.nextTick === 'function') {
      wx.nextTick(() => this.measureHudInsets());
    } else {
      setTimeout(() => this.measureHudInsets(), 0);
    }
  },

  measureHudInsets() {
    if (typeof wx.createSelectorQuery !== 'function') return;
    const query = wx.createSelectorQuery().in(this);
    query.select('#board').boundingClientRect();
    query.select('.hud-top').boundingClientRect();
    query.select('.hud-bottom').boundingClientRect();
    query.exec((res) => {
      if (!res) return;
      const boardRect = res[0];
      const topRect = res[1];
      const botRect = res[2];
      const h = this._viewport.windowHeight || 844;

      if (boardRect) {
        if (typeof boardRect.left === 'number') this._canvasLeft = boardRect.left;
        if (typeof boardRect.top === 'number') this._canvasTop = boardRect.top;
      }

      const fallback = this.estimateSafePadding();
      let top = fallback.top;
      let bottom = fallback.bottom;

      if (topRect && topRect.height > 0 && topRect.bottom > 0 && topRect.bottom < h * 0.5) {
        top = Math.ceil(topRect.bottom + 8);
      }
      if (botRect && botRect.height > 0 && botRect.height < h * 0.5) {
        const fromBottom = typeof botRect.top === 'number' ? h - botRect.top : botRect.height;
        bottom = Math.ceil(Math.max(botRect.height, fromBottom) + 8);
      }

      const prev = this._hudInsets;
      this._hudInsets = { top, bottom };
      if (
        (!prev || Math.abs(prev.top - top) > 0.5 || Math.abs(prev.bottom - bottom) > 0.5) &&
        this._renderer &&
        !this._isRunning
      ) {
        this.renderFrame(0);
      }
    });
  },

  startLoop() {
    if (!this._canvas || !this._renderer || this._rafId) return;
    const tick = (nowMs) => {
      const ts = typeof nowMs === 'number' ? nowMs : Date.now();
      const dt = this._lastFrameMs ? Math.min(0.08, Math.max(0, (ts - this._lastFrameMs) / 1000)) : 0;
      this._lastFrameMs = ts;
      this._timeSec += dt;

      const tickDuration = BASE_TICK_SEC / this._speed;
      if (this._isRunning && this._modal === 'none') {
        this._accumSec += dt;
        let steps = 0;
        while (this._accumSec >= tickDuration && steps < 4) {
          this._accumSec -= tickDuration;
          this.advanceTick();
          steps += 1;
        }
      }

      const alpha = this._isRunning ? Math.min(1, this._accumSec / tickDuration) : 0;
      this.renderFrame(alpha);

      if (this._canvas) {
        this._rafId = this._canvas.requestAnimationFrame(tick);
      }
    };
    this._rafId = this._canvas.requestAnimationFrame(tick);
  },

  stopLoop() {
    if (this._rafId && this._canvas && typeof this._canvas.cancelAnimationFrame === 'function') {
      this._canvas.cancelAnimationFrame(this._rafId);
    }
    this._rafId = null;
  },

  estimateSafePadding() {
    const top =
      this._viewport.safeTop +
      this._viewport.capsuleHeight +
      5 + // gap
      (this._viewport.isUltraNarrow ? 58 : 34) + // single slim row (or wrapped on <360px)
      10; // breathing room
    const hasSubTray = this.isSubTrayVisible();
    const bottom =
      this._viewport.safeBottom +
      52 + // dock height
      28 + // wrapping hint line
      (hasSubTray ? 40 : 0) +
      10;
    return { top, right: 12, bottom, left: 12 };
  },

  computeSafePadding() {
    if (this._hudInsets) {
      return {
        top: this._hudInsets.top,
        right: 12,
        bottom: this._hudInsets.bottom,
        left: 12,
      };
    }
    return this.estimateSafePadding();
  },

  renderFrame(alpha) {
    if (!this._renderer) return;
    const tickDurationSec = BASE_TICK_SEC / this._speed;
    this._renderer.render({
      state: this._simState,
      theme: this._theme,
      alpha,
      timeSec: this._timeSec,
      isRunning: this._isRunning,
      safePadding: this.computeSafePadding(),
      showHint: this._showHint,
      solution: this._level.solution,
      tickDurationSec,
    });
  },

  isSubTrayVisible() {
    return (
      this._activeTool === 'painter' ||
      this._activeTool === 'splitter' ||
      (this._activeTool === 'spawner' && Boolean(this._level.isSandbox))
    );
  },

  snapshotEditable() {
    return core.getEditablePlacements(this._simState);
  },

  pushUndo(snapshot) {
    this._undoStack.push(snapshot);
    if (this._undoStack.length > MAX_UNDO) {
      this._undoStack.shift();
    }
  },

  ensureStrokeUndo() {
    if (!this._strokeMutated && this._strokeSnapshot) {
      this.pushUndo(this._strokeSnapshot);
      this._strokeMutated = true;
    }
  },

  persistCurrentLayout() {
    core.saveLayout(this._level.id, core.getEditablePlacements(this._simState), this._storage);
  },

  showToast(text) {
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
    }
    this.setData({ toastText: text });
    this._toastTimer = setTimeout(() => {
      this.setData({ toastText: '' });
      this._toastTimer = null;
    }, 1800);
  },

  buildOrderBadges() {
    const orders = this._simState.orders || [];
    return orders
      .filter((o) => o.count > 0)
      .map((goal) => {
        const key = core.itemKey(goal.item);
        const delivered = this._simState.delivered[key] || 0;
        const done = delivered >= goal.count;
        return {
          key,
          shape: goal.item.shape,
          baseShape: goal.item.baseShape || 'disc',
          colorHex: core.getItemColorHex(this._theme, goal.item.color),
          accentHex: core.getItemColorHex(this._theme, goal.item.accentColor || goal.item.color),
          delivered,
          count: goal.count,
          done,
        };
      });
  },

  syncHud() {
    const toolItems = this._level.unlockedTools.map((id) => ({
      id,
      label: TOOL_LABELS[id] || id,
    }));
    const paintOptions = PAINT_COLORS.map((id) => ({
      id,
      label: COLOR_LABELS[id],
      hex: core.getItemColorHex(this._theme, id),
    }));
    const splitterPreset = SPLITTER_CYCLE[this._activeSplitterIdx] || SPLITTER_CYCLE[0];
    const tickStr = String(this._simState.tick).padStart(2, '0');

    const orderBadges = this.buildOrderBadges();
    const showSubTray = this.isSubTrayVisible();
    const hudKey = `${this._level.id}|${showSubTray ? 1 : 0}|${orderBadges.length}`;

    this.setData({
      theme: this._theme,
      paperBg: core.getThemePalette(this._theme).bgPaper,
      levelId: this._level.id,
      levelCode: levelCode(this._level),
      levelTitle: this._level.title,
      isSandbox: Boolean(this._level.isSandbox),
      producedCount: this._simState.produced,
      orderBadges,
      tickDisplay: tickStr,
      isRunning: this._isRunning,
      speed: this._speed,
      canUndo: this._undoStack.length > 0,
      showHint: this._showHint,
      muted: this._muted,
      activeTool: this._activeTool,
      activePaintColor: this._activePaintColor,
      activePaintHex: core.getItemColorHex(this._theme, this._activePaintColor),
      activeSpawnShape: this._activeSpawnShape,
      activeSpawnColor: this._activeSpawnColor,
      splitterLabel: splitterPreset.label,
      dirArrow: DIR_ARROWS[this._activeDir] || '→',
      showSubTray,
      toolItems,
      paintOptions,
      hintText: this._level.hint,
    });

    if (hudKey !== this._lastHudKey) {
      this._lastHudKey = hudKey;
      this.scheduleHudMeasure();
    }
  },

  syncLevelCards() {
    const cards = core.ALL_LEVELS.map((lvl) => {
      const rec = this._completedLevels[lvl.id];
      return {
        id: lvl.id,
        code: levelCode(lvl),
        title: lvl.title,
        subtitle: lvl.subtitle,
        active: lvl.id === this._level.id,
        completed: Boolean(rec),
        bestTicks: rec ? rec.bestTicks : 0,
      };
    });
    this.setData({ levelCards: cards });
  },

  advanceTick() {
    const wasComplete = this._simState.completed;
    const res = core.stepSimulation(this._simState);
    this._simState = res.state;
    const events = res.events;

    if (this._renderer) {
      this._renderer.triggerEvents(events, this._simState);
    }

    let hudDirty = false;
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      if (ev.type === 'cut' || ev.type === 'painted' || ev.type === 'assembled') {
        this._sound.playProcess();
      } else if (ev.type === 'delivered') {
        const totalGoal = this._simState.orders.reduce((s, o) => s + o.count, 0);
        const totalDone = Object.values(this._simState.delivered).reduce((s, n) => s + n, 0);
        const ratio = totalGoal > 0 ? totalDone / totalGoal : 0;
        this._sound.playDeliver(ratio);
        hapticLight();
        hudDirty = true;
      } else if (ev.type === 'rejected') {
        this._sound.playReject();
      } else if (ev.type === 'spawned' && this._level.isSandbox) {
        hudDirty = true;
      } else if (ev.type === 'level_complete' && !wasComplete) {
        this.handleLevelComplete();
        hudDirty = true;
      }
    }

    if (hudDirty || this._simState.tick % 2 === 0) {
      const orderBadges = this.buildOrderBadges();
      this.setData({
        orderBadges,
        producedCount: this._simState.produced,
        tickDisplay: String(this._simState.tick).padStart(2, '0'),
      });
      const hudKey = `${this._level.id}|${this.isSubTrayVisible() ? 1 : 0}|${orderBadges.length}`;
      if (hudKey !== this._lastHudKey) {
        this._lastHudKey = hudKey;
        this.scheduleHudMeasure();
      }
    }
  },

  handleLevelComplete() {
    const machineCount = core.getEditablePlacements(this._simState).length;
    const ticks = this._simState.completedTick || this._simState.tick;
    this._completedLevels = core.recordLevelCompletion(
      this._level.id,
      ticks,
      machineCount,
      this._storage,
    );
    this._sound.playComplete();
    hapticLight();
    this.syncLevelCards();

    const idx = core.LEVELS.findIndex((l) => l.id === this._level.id);
    const hasNextLevel = idx >= 0 && idx < core.LEVELS.length - 1;

    if (this._completeTimer) {
      clearTimeout(this._completeTimer);
    }
    this._completeTimer = setTimeout(() => {
      this._completeTimer = null;
      this._isRunning = false;
      this._modal = 'complete';
      this.setData({
        isRunning: false,
        modal: 'complete',
        completeTicks: ticks,
        completeMachines: machineCount,
        completeRejected: this._simState.rejected,
        hasNextLevel,
      });
    }, COMPLETE_MODAL_DELAY_MS);
  },

  // ============================================================================
  // Placement & Smart Belt Drag-Chain
  // ============================================================================

  buildPlacementSpec(tool, dir) {
    switch (tool) {
      case 'belt':
        return { kind: 'belt', dir };
      case 'splitter': {
        const spec = { kind: 'splitter', dir };
        if (this._activeFilterShape !== undefined) spec.filterShape = this._activeFilterShape;
        if (this._activeFilterColor !== undefined) spec.filterColor = this._activeFilterColor;
        return spec;
      }
      case 'bridge':
        return { kind: 'bridge', dir };
      case 'cutter':
        return { kind: 'processor', dir, mode: 'cutter' };
      case 'painter':
        return { kind: 'processor', dir, mode: 'painter', paintColor: this._activePaintColor };
      case 'assembler':
        return { kind: 'processor', dir, mode: 'assembler' };
      case 'trash':
        return { kind: 'trash', dir: 'N' };
      case 'spawner':
        return {
          kind: 'spawner',
          dir,
          pattern: [{ shape: this._activeSpawnShape, color: this._activeSpawnColor }],
          interval: 2,
        };
      case 'hub':
        return { kind: 'hub', dir: 'W' };
      default:
        return null;
    }
  },

  placeAt(x, y, dirOverride) {
    if (this._activeTool === 'erase') {
      return this.eraseAt(x, y);
    }
    const existing = core.getMachineAt(this._simState, x, y);
    if (existing && existing.locked) return false;
    const spec = this.buildPlacementSpec(this._activeTool, dirOverride || this._activeDir);
    if (!spec) return false;

    this.ensureStrokeUndo();
    const next = core.placeMachine(this._simState, x, y, spec);
    if (next === this._simState) return false;
    this._simState = next;
    if (this._renderer) {
      this._renderer.triggerPlacementFeedback(x, y, 'place');
    }
    this._sound.playPlace();
    hapticLight();
    return true;
  },

  eraseAt(x, y) {
    const existing = core.getMachineAt(this._simState, x, y);
    if (!existing || existing.locked) return false;
    this.ensureStrokeUndo();
    this._simState = core.removeMachine(this._simState, x, y);
    if (this._renderer) {
      this._renderer.triggerPlacementFeedback(x, y, 'delete');
    }
    this._sound.playDelete();
    hapticLight();
    return true;
  },

  cyclePainterColorAt(x, y) {
    const existing = core.getMachineAt(this._simState, x, y);
    if (!existing || existing.locked || existing.kind !== 'processor' || existing.mode !== 'painter') {
      return false;
    }
    const cur = existing.paintColor || this._activePaintColor;
    const nextIdx = (PAINT_COLORS.indexOf(cur) + 1) % PAINT_COLORS.length;
    const nextColor = PAINT_COLORS[nextIdx];
    this.ensureStrokeUndo();
    this._simState = core.configureMachine(this._simState, x, y, { paintColor: nextColor });
    this._activePaintColor = nextColor;
    if (this._renderer) {
      this._renderer.triggerPlacementFeedback(x, y, 'rotate');
    }
    this._sound.playRotate();
    hapticLight();
    this.syncHud();
    this.showToast(`染色色釉：${COLOR_LABELS[nextColor]}`);
    return true;
  },

  cycleSplitterFilterAt(x, y) {
    const existing = core.getMachineAt(this._simState, x, y);
    if (!existing || existing.locked || existing.kind !== 'splitter') return false;
    const curIdx = SPLITTER_CYCLE.findIndex(
      (opt) => opt.filterShape === existing.filterShape && opt.filterColor === existing.filterColor,
    );
    const nextIdx = (curIdx + 1) % SPLITTER_CYCLE.length;
    const nextOpt = SPLITTER_CYCLE[nextIdx];
    this.ensureStrokeUndo();
    this._simState = core.configureMachine(this._simState, x, y, {
      filterShape: nextOpt.filterShape,
      filterColor: nextOpt.filterColor,
    });
    this._activeSplitterIdx = nextIdx;
    this._activeFilterShape = nextOpt.filterShape;
    this._activeFilterColor = nextOpt.filterColor;
    if (this._renderer) {
      this._renderer.triggerPlacementFeedback(x, y, 'rotate');
    }
    this._sound.playRotate();
    hapticLight();
    this.syncHud();
    this.showToast(`分流器：${nextOpt.label}`);
    return true;
  },

  cellFromTouch(e) {
    if (!this._renderer) return null;
    const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (!touch) return null;
    const tx =
      typeof touch.x === 'number'
        ? touch.x
        : typeof touch.clientX === 'number'
          ? touch.clientX - (this._canvasLeft || 0)
          : null;
    const ty =
      typeof touch.y === 'number'
        ? touch.y
        : typeof touch.clientY === 'number'
          ? touch.clientY - (this._canvasTop || 0)
          : null;
    if (typeof tx !== 'number' || typeof ty !== 'number') return null;
    return core.screenToGrid(this._renderer.getLayout(), tx, ty);
  },

  onCanvasTouchStart(e) {
    if (this._modal !== 'none') return;
    if (this._sound) this._sound.unlock();

    const cell = this.cellFromTouch(e);
    if (!cell) return;

    this._touchActive = true;
    this._startCell = cell;
    this._lastCell = cell;
    this._draggedAcrossCell = false;
    this._strokeSnapshot = this.snapshotEditable();
    this._strokeMutated = false;

    if (this._activeTool === 'erase') {
      this._dragMode = 'erase';
      this.eraseAt(cell.x, cell.y);
      this.setData({ canUndo: this._undoStack.length > 0 });
      return;
    }

    const existing = core.getMachineAt(this._simState, cell.x, cell.y);
    if (existing && existing.locked) {
      this._dragMode = 'single';
      return;
    }

    if (this._activeTool === 'belt') {
      this._dragMode = 'belt';
      if (existing && existing.kind === 'belt') {
        // Defer to touchend (tap rotates) or touchmove (drag auto-turns chain)
        return;
      }
      this.placeAt(cell.x, cell.y);
      this.setData({ canUndo: this._undoStack.length > 0 });
      return;
    }

    this._dragMode = 'single';

    if (
      this._activeTool === 'painter' &&
      existing &&
      existing.kind === 'processor' &&
      existing.mode === 'painter'
    ) {
      this.cyclePainterColorAt(cell.x, cell.y);
      return;
    }

    if (this._activeTool === 'splitter' && existing && existing.kind === 'splitter') {
      this.cycleSplitterFilterAt(cell.x, cell.y);
      return;
    }

    const sameKind =
      existing &&
      ((this._activeTool === 'bridge' && existing.kind === 'bridge') ||
        (this._activeTool === 'cutter' &&
          existing.kind === 'processor' &&
          existing.mode === 'cutter') ||
        (this._activeTool === 'assembler' &&
          existing.kind === 'processor' &&
          existing.mode === 'assembler') ||
        (this._activeTool === 'spawner' && existing.kind === 'spawner'));

    if (sameKind) {
      this.ensureStrokeUndo();
      this._simState = core.rotateMachine(this._simState, cell.x, cell.y, 1);
      const updated = core.getMachineAt(this._simState, cell.x, cell.y);
      if (updated) this._activeDir = updated.dir;
      if (this._renderer) {
        this._renderer.triggerPlacementFeedback(cell.x, cell.y, 'rotate');
      }
      this._sound.playRotate();
      hapticLight();
      this.setData({
        dirArrow: DIR_ARROWS[this._activeDir] || '→',
        canUndo: this._undoStack.length > 0,
      });
      return;
    }

    this.placeAt(cell.x, cell.y);
    this.setData({ canUndo: this._undoStack.length > 0 });
  },

  onCanvasTouchMove(e) {
    if (!this._touchActive || this._modal !== 'none') return;
    const cell = this.cellFromTouch(e);
    if (!cell || !this._lastCell) return;
    if (cell.x === this._lastCell.x && cell.y === this._lastCell.y) return;

    this._draggedAcrossCell = true;

    if (this._dragMode === 'erase') {
      this.eraseAt(cell.x, cell.y);
      this._lastCell = cell;
      this.setData({ canUndo: this._undoStack.length > 0 });
      return;
    }

    if (this._dragMode === 'belt') {
      let cx = this._lastCell.x;
      let cy = this._lastCell.y;
      while (cx !== cell.x || cy !== cell.y) {
        const dx = cell.x - cx;
        const dy = cell.y - cy;
        let nx = cx;
        let ny = cy;
        let stepDir;
        if (Math.abs(dx) >= Math.abs(dy)) {
          nx += dx > 0 ? 1 : -1;
          stepDir = dx > 0 ? 'E' : 'W';
        } else {
          ny += dy > 0 ? 1 : -1;
          stepDir = dy > 0 ? 'S' : 'N';
        }

        const prev = core.getMachineAt(this._simState, cx, cy);
        const target = core.getMachineAt(this._simState, nx, ny);
        const canReorientInto =
          !target ||
          (target.kind !== 'obstacle' &&
            target.kind !== 'spawner' &&
            (!target.locked || target.kind === 'hub' || target.kind === 'trash'));

        if (prev && !prev.locked && prev.kind === 'belt' && prev.dir !== stepDir && canReorientInto) {
          this.ensureStrokeUndo();
          this._simState = core.configureMachine(this._simState, cx, cy, { dir: stepDir });
        }

        this._activeDir = stepDir;
        this.placeAt(nx, ny, stepDir);
        cx = nx;
        cy = ny;
      }
      this._lastCell = cell;
      this.setData({
        dirArrow: DIR_ARROWS[this._activeDir] || '→',
        canUndo: this._undoStack.length > 0,
      });
    }
  },

  finishTouchStroke() {
    if (!this._touchActive) return;

    if (this._dragMode === 'belt' && !this._draggedAcrossCell && this._startCell) {
      const existing = core.getMachineAt(this._simState, this._startCell.x, this._startCell.y);
      if (existing && !existing.locked && existing.kind === 'belt') {
        this.ensureStrokeUndo();
        this._simState = core.rotateMachine(this._simState, this._startCell.x, this._startCell.y, 1);
        const updated = core.getMachineAt(this._simState, this._startCell.x, this._startCell.y);
        if (updated) this._activeDir = updated.dir;
        if (this._renderer) {
          this._renderer.triggerPlacementFeedback(this._startCell.x, this._startCell.y, 'rotate');
        }
        this._sound.playRotate();
        hapticLight();
        this.setData({
          dirArrow: DIR_ARROWS[this._activeDir] || '→',
          canUndo: this._undoStack.length > 0,
        });
      }
    }

    if (this._strokeMutated) {
      this.persistCurrentLayout();
    }

    this._touchActive = false;
    this._startCell = null;
    this._lastCell = null;
    this._strokeSnapshot = null;
    this._strokeMutated = false;
  },

  onCanvasTouchEnd() {
    this.finishTouchStroke();
  },

  onCanvasTouchCancel() {
    this.finishTouchStroke();
  },

  // ============================================================================
  // HUD Actions
  // ============================================================================

  toggleRun() {
    if (this._sound) this._sound.unlock();
    this._isRunning = !this._isRunning;
    this.setData({ isRunning: this._isRunning });
    hapticLight();
  },

  stepOnce() {
    if (this._sound) this._sound.unlock();
    this._isRunning = false;
    this.setData({ isRunning: false });
    this.advanceTick();
    this.setData({
      orderBadges: this.buildOrderBadges(),
      producedCount: this._simState.produced,
      tickDisplay: String(this._simState.tick).padStart(2, '0'),
    });
    hapticLight();
  },

  toggleSpeed() {
    this._speed = this._speed === 1 ? 2 : 1;
    this.setData({ speed: this._speed });
    this.showToast(`运行倍率：${this._speed}×`);
  },

  undo() {
    if (this._undoStack.length === 0) return;
    const prev = this._undoStack.pop();
    const base = core.createSimState(this._level);
    this._simState = core.applyPlacements(base, prev);
    this._isRunning = false;
    this._accumSec = 0;
    if (this._renderer) this._renderer.clearEffects();
    this.persistCurrentLayout();
    this.syncHud();
    this.showToast('已撤回');
  },

  toggleHint() {
    this._showHint = !this._showHint;
    this.setData({ showHint: this._showHint });
    this.showToast(this._showHint ? '已开启蓝图参考线' : '已隐藏蓝图参考线');
  },

  toggleTheme() {
    this._theme = this._theme === 'archival' ? 'blueprint' : 'archival';
    core.saveTheme(this._theme, this._storage);
    this.syncHud();
  },

  toggleMute() {
    this._muted = !this._muted;
    this._sound.setMuted(this._muted);
    core.saveMuted(this._muted, this._storage);
    this.setData({ muted: this._muted });
    this.showToast(this._muted ? '已静音' : '音效已开启');
  },

  resetLevel() {
    if (this._completeTimer) {
      clearTimeout(this._completeTimer);
      this._completeTimer = null;
    }
    this.pushUndo(this.snapshotEditable());
    this._simState = core.createSimState(this._level);
    this._isRunning = false;
    this._accumSec = 0;
    this._modal = 'none';
    if (this._renderer) this._renderer.clearEffects();
    core.clearLayout(this._level.id, this._storage);
    this.syncHud();
    this.setData({ modal: 'none' });
    this.showToast('已重置当前图纸');
  },

  selectTool(e) {
    const tool = e.currentTarget.dataset.tool;
    if (!tool) return;
    if (this._sound) this._sound.unlock();
    this._activeTool = tool;
    this.syncHud();
  },

  rotateDir() {
    this._activeDir = core.rotateCW(this._activeDir);
    if (this._sound) this._sound.playRotate();
    hapticLight();
    this.setData({ dirArrow: DIR_ARROWS[this._activeDir] || '→' });
  },

  selectPaintColor(e) {
    const color = e.currentTarget.dataset.color;
    if (!color) return;
    this._activePaintColor = color;
    this.syncHud();
    this.showToast(`染色色釉：${COLOR_LABELS[color]}`);
  },

  cycleSplitterPreset() {
    this._activeSplitterIdx = (this._activeSplitterIdx + 1) % SPLITTER_CYCLE.length;
    const preset = SPLITTER_CYCLE[this._activeSplitterIdx];
    this._activeFilterShape = preset.filterShape;
    this._activeFilterColor = preset.filterColor;
    this.syncHud();
    this.showToast(`分流预设：${preset.label}`);
  },

  selectSpawnShape(e) {
    const shape = e.currentTarget.dataset.shape;
    if (!shape) return;
    this._activeSpawnShape = shape;
    this.syncHud();
  },

  selectSpawnColor(e) {
    const color = e.currentTarget.dataset.color;
    if (!color) return;
    this._activeSpawnColor = color;
    this.syncHud();
  },

  // ============================================================================
  // Level Selection & Completion Modals
  // ============================================================================

  loadLevel(levelId) {
    const next = core.getLevelById(levelId);
    if (!next) return;
    if (this._completeTimer) {
      clearTimeout(this._completeTimer);
      this._completeTimer = null;
    }

    this._level = next;
    this._simState = core.createSimState(next);
    const saved = core.loadLayout(next.id, this._storage);
    if (saved && saved.length > 0) {
      this._simState = core.applyPlacements(this._simState, saved);
    }

    if (this._activeTool !== 'erase' && next.unlockedTools.indexOf(this._activeTool) === -1) {
      this._activeTool = next.unlockedTools[0] || 'belt';
    }

    this._undoStack = [];
    this._isRunning = false;
    this._accumSec = 0;
    this._showHint = false;
    this._modal = 'none';
    if (this._renderer) this._renderer.clearEffects();

    core.saveLastLevelId(next.id, this._storage);
    this.syncHud();
    this.syncLevelCards();
    this.setData({ modal: 'none' });
  },

  openLevelModal() {
    this.syncLevelCards();
    this._modal = 'levels';
    this.setData({ modal: 'levels' });
  },

  closeModal() {
    this._modal = 'none';
    this.setData({ modal: 'none' });
  },

  chooseLevel(e) {
    const id = e.currentTarget.dataset.id;
    if (id) this.loadLevel(id);
  },

  dismissComplete() {
    this._modal = 'none';
    this.setData({ modal: 'none' });
  },

  goNextLevel() {
    const idx = core.LEVELS.findIndex((l) => l.id === this._level.id);
    if (idx >= 0 && idx < core.LEVELS.length - 1) {
      this.loadLevel(core.LEVELS[idx + 1].id);
    } else {
      this.loadLevel('sandbox');
    }
  },

  noop() {},
});
