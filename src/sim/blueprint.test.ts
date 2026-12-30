import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_PREFIX,
  decodeBlueprint,
  encodeBlueprint,
} from './blueprint';
import { getLevelById } from './levels';
import type { MachinePlacement } from './types';

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('blueprint codec', () => {
  const lv3 = getLevelById('lv3')!;
  const lv6 = getLevelById('lv6')!;

  it('round-trips complex placements with prefix CM1. and preserves all fields', () => {
    const placements: MachinePlacement[] = [
      { x: 2, y: 3, kind: 'splitter', dir: 'E', filterShape: 'disc', filterColor: 'ivory' },
      { x: 3, y: 2, kind: 'processor', dir: 'E', mode: 'cutter' },
      { x: 4, y: 2, kind: 'processor', dir: 'E', mode: 'painter', paintColor: 'cobalt' },
      { x: 5, y: 3, kind: 'bridge', dir: 'E' },
      { x: 6, y: 3, kind: 'processor', dir: 'E', mode: 'assembler' },
      {
        x: 7,
        y: 3,
        kind: 'spawner',
        dir: 'E',
        interval: 3,
        pattern: [
          { shape: 'disc', color: 'teal' },
          { shape: 'assembled', color: 'ivory', baseShape: 'cut_disc', accentColor: 'vermilion' },
        ],
      },
      { x: 8, y: 2, kind: 'belt', dir: 'S', locked: true },
    ];

    const code = encodeBlueprint('lv6', placements);
    expect(code.startsWith(BLUEPRINT_PREFIX)).toBe(true);
    expect(/^[A-Za-z0-9._-]+$/.test(code)).toBe(true);

    const decoded = decodeBlueprint(`  \n${code}\t `, lv6);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.skipped).toBe(0);
    expect(decoded.placements).toHaveLength(placements.length);
    expect(decoded.placements[0]).toEqual(placements[0]);
    expect(decoded.placements[2]).toEqual(placements[2]);
    expect(decoded.placements[5]).toEqual(placements[5]);
    // locked flag should never be imported onto player placements
    expect(decoded.placements[6].locked).toBeUndefined();
  });

  it('encodes and decodes Unicode levelId safely without DOM globals', () => {
    const code = encodeBlueprint('工坊-测试', [{ x: 2, y: 2, kind: 'belt', dir: 'E' }]);
    const decoded = decodeBlueprint(code, lv3);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.placements).toEqual([{ x: 2, y: 2, kind: 'belt', dir: 'E' }]);
    }
  });

  it('skips placements that collide with locked fixed machines and reports skipped count', () => {
    const fixed = lv3.fixedMachines[0];
    const placements: MachinePlacement[] = [
      { x: fixed.x, y: fixed.y, kind: 'belt', dir: 'E' },
      { x: 2, y: 2, kind: 'belt', dir: 'N' },
      { x: 2, y: 1, kind: 'belt', dir: 'E' },
    ];
    const code = encodeBlueprint(lv3.id, placements);
    const decoded = decodeBlueprint(code, lv3);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.skipped).toBe(1);
    expect(decoded.placements).toEqual([
      { x: 2, y: 2, kind: 'belt', dir: 'N' },
      { x: 2, y: 1, kind: 'belt', dir: 'E' },
    ]);
  });

  it('rejects invalid prefix, corrupt base64, invalid JSON, and wrong schema without throwing', () => {
    expect(decodeBlueprint('', lv3).ok).toBe(false);
    expect(decodeBlueprint('BAD.abc', lv3).ok).toBe(false);
    expect(decodeBlueprint('CM1.!@#$%', lv3).ok).toBe(false);
    expect(decodeBlueprint('CM1.a', lv3).ok).toBe(false); // invalid base64 length % 4 === 1
    expect(decodeBlueprint(`CM1.${toBase64Url('{not json')}`, lv3).ok).toBe(false);
    expect(decodeBlueprint(`CM1.${toBase64Url(JSON.stringify({ v: 2, l: 'lv3', p: [] }))}`, lv3).ok).toBe(false);
    expect(decodeBlueprint(`CM1.${toBase64Url(JSON.stringify({ v: 1, l: 'lv3', p: 'nope' }))}`, lv3).ok).toBe(false);
    expect(decodeBlueprint(`CM1.${toBase64Url('null')}`, lv3).ok).toBe(false);
  });

  it('rejects out-of-bounds coordinates and unknown machine/dir/mode/color/shape enums', () => {
    const cases = [
      [{ x: 99, y: 0, kind: 'belt', dir: 'E' }],
      [{ x: -1, y: 0, kind: 'belt', dir: 'E' }],
      [{ x: 1.5, y: 0, kind: 'belt', dir: 'E' }],
      [{ x: 2, y: 2, kind: 'teleporter', dir: 'E' }],
      [{ x: 2, y: 2, kind: 'belt', dir: 'UP' }],
      [{ x: 2, y: 2, kind: 'processor', dir: 'E', mode: 'laser' }],
      [{ x: 2, y: 2, kind: 'processor', dir: 'E', mode: 'painter', paintColor: 'neon' }],
      [{ x: 2, y: 2, kind: 'splitter', dir: 'E', filterShape: 'star' }],
      [{ x: 2, y: 2, kind: 'splitter', dir: 'E', filterColor: 'purple' }],
      [{ x: 2, y: 2, kind: 'spawner', dir: 'E', interval: 0 }],
      [{ x: 2, y: 2, kind: 'spawner', dir: 'E', pattern: [{ shape: 'triangle', color: 'teal' }] }],
      [{ x: 2, y: 2, kind: 'spawner', dir: 'E', pattern: [{ shape: 'assembled', color: 'ivory', baseShape: 'square' }] }],
    ];

    for (const p of cases) {
      const code = `CM1.${toBase64Url(JSON.stringify({ v: 1, l: lv3.id, p }))}`;
      const res = decodeBlueprint(code, lv3);
      expect(res.ok, `expected rejection for ${JSON.stringify(p)}`).toBe(false);
    }
  });
});
