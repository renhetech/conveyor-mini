import { describe, expect, it } from 'vitest';
import type { ItemColor, ItemDef, ToolKind } from '../sim/types';
import { getItemGlyphSvg, getToolIconSvg, getUiIconSvg, type UiIconName } from './icons';
import { computeLayout, screenToGrid } from './renderer';
import {
  getItemColorHex,
  getItemHighlightHex,
  getItemShadeHex,
  getThemePalette,
  type ThemeName,
} from './themes';

describe('computeLayout', () => {
  it('centers board cleanly within desktop 1440x900 safe padding', () => {
    const pad = { top: 72, right: 24, bottom: 100, left: 24 };
    const layout = computeLayout(1440, 900, 10, 7, pad);

    expect(layout.rulerSize).toBe(18);
    expect(layout.cellSize).toBeGreaterThanOrEqual(48);
    expect(layout.boardW).toBe(layout.cellSize * 10);
    expect(layout.boardH).toBe(layout.cellSize * 7);

    // Outer ruler frame must not overlap safe padding margins
    expect(layout.boardX - layout.rulerSize).toBeGreaterThanOrEqual(pad.left);
    expect(layout.boardY - layout.rulerSize).toBeGreaterThanOrEqual(pad.top);
    expect(layout.boardX + layout.boardW).toBeLessThanOrEqual(1440 - pad.right);
    expect(layout.boardY + layout.boardH).toBeLessThanOrEqual(900 - pad.bottom);
  });

  it('fits board cleanly inside mobile 390x844 safe padding with positive cellSize', () => {
    const pad = { top: 108, right: 12, bottom: 112, left: 12 };
    const layout = computeLayout(390, 844, 10, 7, pad);

    expect(layout.cellSize).toBeGreaterThanOrEqual(24);
    expect(layout.boardX - layout.rulerSize).toBeGreaterThanOrEqual(pad.left);
    expect(layout.boardY - layout.rulerSize).toBeGreaterThanOrEqual(pad.top);
    expect(layout.boardX + layout.boardW).toBeLessThanOrEqual(390 - pad.right);
    expect(layout.boardY + layout.boardH).toBeLessThanOrEqual(844 - pad.bottom);
  });

  it('never returns zero or negative dimensions on tiny viewports', () => {
    const layout = computeLayout(160, 140, 12, 8);
    expect(layout.cellSize).toBeGreaterThan(0);
    expect(layout.boardW).toBeGreaterThan(0);
    expect(layout.boardH).toBeGreaterThan(0);
  });
});

describe('screenToGrid', () => {
  const layout = computeLayout(1440, 900, 9, 6);

  it('maps interior corners and center accurately', () => {
    expect(screenToGrid(layout, layout.boardX + 1, layout.boardY + 1)).toEqual({ x: 0, y: 0 });
    expect(
      screenToGrid(
        layout,
        layout.boardX + layout.boardW - 1,
        layout.boardY + layout.boardH - 1,
      ),
    ).toEqual({ x: 8, y: 5 });
    expect(
      screenToGrid(
        layout,
        layout.boardX + layout.cellSize * 4.5,
        layout.boardY + layout.cellSize * 2.5,
      ),
    ).toEqual({ x: 4, y: 2 });
  });

  it('returns null on rulers and outside board bounds', () => {
    expect(screenToGrid(layout, layout.boardX - 5, layout.boardY + 10)).toBeNull();
    expect(screenToGrid(layout, layout.boardX + 10, layout.boardY - 5)).toBeNull();
    expect(screenToGrid(layout, layout.boardX + layout.boardW, layout.boardY + 10)).toBeNull();
    expect(screenToGrid(layout, layout.boardX + 10, layout.boardY + layout.boardH)).toBeNull();
  });
});

describe('themes', () => {
  const themes: ThemeName[] = ['archival', 'blueprint'];
  const colors: ItemColor[] = ['ivory', 'teal', 'vermilion', 'cobalt', 'brass'];

  it('matches exact DESIGN.md tokens for archival and blueprint', () => {
    const archival = getThemePalette('archival');
    expect(archival.bgPaper).toBe('#F3EDE2');
    expect(archival.bgGridWell).toBe('#ECE4D6');
    expect(archival.inkPrimary).toBe('#1E242B');
    expect(archival.accentBrass).toBe('#B8842E');
    expect(archival.accentTeal).toBe('#1E6F6C');
    expect(archival.accentVermilion).toBe('#C84B31');
    expect(archival.accentCobalt).toBe('#2D5A88');
    expect(archival.accentIvory).toBe('#FAF5EB');

    const blueprint = getThemePalette('blueprint');
    expect(blueprint.bgPaper).toBe('#0F1D2C');
    expect(blueprint.bgGridWell).toBe('#132436');
    expect(blueprint.inkPrimary).toBe('#EEF2F5');
    expect(blueprint.accentBrass).toBe('#DFAA4C');
    expect(blueprint.accentTeal).toBe('#3EB0A8');
    expect(blueprint.accentVermilion).toBe('#E3654A');
    expect(blueprint.accentCobalt).toBe('#5893CF');
    expect(blueprint.accentIvory).toBe('#F4EFE4');
  });

  it('provides distinct base, shade, and highlight hex colors for every item color', () => {
    for (const theme of themes) {
      const palette = getThemePalette(theme);
      expect(palette.bgPaper).not.toBe(palette.inkPrimary);
      expect(palette.confettiPalette.length).toBeGreaterThanOrEqual(4);
      for (const color of colors) {
        const base = getItemColorHex(theme, color);
        const shade = getItemShadeHex(theme, color);
        const hi = getItemHighlightHex(theme, color);
        expect(base).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(shade).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(hi).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(base).not.toBe(shade);
      }
    }
  });
});

describe('inline SVG icons', () => {
  it('generates valid SVG markup for every tool, erase, and rotate icon', () => {
    const tools: (ToolKind | 'erase' | 'rotate')[] = [
      'belt',
      'splitter',
      'bridge',
      'cutter',
      'painter',
      'assembler',
      'trash',
      'spawner',
      'hub',
      'erase',
      'rotate',
    ];
    for (const tool of tools) {
      const svg = getToolIconSvg(tool);
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');
      expect(svg).toContain('viewBox="0 0 24 24"');
    }
  });

  it('generates valid SVG markup for every item shape and assembled variant', () => {
    const items: ItemDef[] = [
      { shape: 'disc', color: 'ivory' },
      { shape: 'square', color: 'teal' },
      { shape: 'cut_disc', color: 'cobalt' },
      { shape: 'assembled', color: 'ivory', baseShape: 'disc', accentColor: 'vermilion' },
      { shape: 'assembled', color: 'brass', baseShape: 'cut_disc', accentColor: 'teal' },
    ];
    for (const item of items) {
      for (const theme of ['archival', 'blueprint'] as ThemeName[]) {
        const svg = getItemGlyphSvg(item, theme);
        expect(svg).toContain('<svg');
        expect(svg).toContain('</svg>');
        expect(svg).toContain('linearGradient');
      }
    }
  });

  it('generates valid SVG markup for all UI control icons', () => {
    const names: UiIconName[] = [
      'play',
      'pause',
      'step',
      'undo',
      'redo',
      'hint',
      'blueprint',
      'sun',
      'moon',
      'volumeOn',
      'volumeOff',
      'reset',
      'levels',
      'close',
      'copy',
      'check',
      'next',
      'plus',
      'trash',
    ];
    for (const name of names) {
      const svg = getUiIconSvg(name);
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');
    }
  });
});
