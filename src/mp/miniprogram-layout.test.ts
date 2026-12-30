import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_LEVELS } from '../sim/levels';
import { computeLayout, screenToGrid } from '../render/renderer';

const ROOT = resolve(process.cwd());
const WXML_PATH = resolve(ROOT, 'miniprogram/pages/index/index.wxml');
const WXSS_PATH = resolve(ROOT, 'miniprogram/pages/index/index.wxss');

const REAL_PHONE_VIEWPORTS = [
  { name: '360x740 (Android compact)', width: 360, height: 740, top: 114, bottom: 98, side: 12 },
  { name: '375x667 (iPhone SE/8)', width: 375, height: 667, top: 96, bottom: 90, side: 12 },
  { name: '390x844 (iPhone 12/13/14)', width: 390, height: 844, top: 132, bottom: 122, side: 12 },
  { name: '430x932 (iPhone Pro Max)', width: 430, height: 932, top: 140, bottom: 124, side: 12 },
];

describe('miniprogram real-phone layout guards', () => {
  it('uses zero <button> tags in index.wxml to avoid style v2 width: 184px bloat', () => {
    const wxml = readFileSync(WXML_PATH, 'utf8');
    expect(wxml).not.toMatch(/<button\b/i);
    expect(wxml).not.toMatch(/<\/button>/i);
  });

  it('binds explicit pixel dimensions on root container and canvas in index.wxml', () => {
    const wxml = readFileSync(WXML_PATH, 'utf8');
    expect(wxml).toContain('width: {{winW}}px; height: {{winH}}px;');
    const canvasMatches = wxml.match(/<canvas[\s\S]*?>/);
    expect(canvasMatches).not.toBeNull();
    expect(canvasMatches![0]).toContain('width: {{winW}}px; height: {{winH}}px;');
  });

  it('allows .hint-text to wrap cleanly without text-overflow: ellipsis and avoids inset shorthand', () => {
    const wxss = readFileSync(WXSS_PATH, 'utf8');
    const hintMatch = wxss.match(/\.hint-text\s*\{([^}]*)\}/);
    expect(hintMatch).not.toBeNull();
    expect(hintMatch![1]).not.toMatch(/text-overflow\s*:\s*ellipsis/i);
    expect(hintMatch![1]).not.toMatch(/white-space\s*:\s*nowrap/i);
    expect(wxss).not.toMatch(/\binset\s*:/i);
  });

  for (const vp of REAL_PHONE_VIEWPORTS) {
    describe(`viewport ${vp.name}`, () => {
      for (const level of ALL_LEVELS) {
        it(`keeps ${level.id} (${level.width}x${level.height}) inside safe bounds with readable cells`, () => {
          const layout = computeLayout(vp.width, vp.height, level.width, level.height, {
            top: vp.top,
            right: vp.side,
            bottom: vp.bottom,
            left: vp.side,
          });

          expect(layout.cellSize).toBeGreaterThanOrEqual(20);
          expect(layout.boardX - layout.rulerSize).toBeGreaterThanOrEqual(0);
          expect(layout.boardY - layout.rulerSize).toBeGreaterThanOrEqual(vp.top);
          expect(layout.boardX + layout.boardW).toBeLessThanOrEqual(vp.width);
          expect(layout.boardY + layout.boardH).toBeLessThanOrEqual(vp.height - vp.bottom);

          const cx = Math.floor(level.width / 2);
          const cy = Math.floor(level.height / 2);
          const px = layout.boardX + (cx + 0.5) * layout.cellSize;
          const py = layout.boardY + (cy + 0.5) * layout.cellSize;
          expect(screenToGrid(layout, px, py)).toEqual({ x: cx, y: cy });
        });
      }
    });
  }
});
