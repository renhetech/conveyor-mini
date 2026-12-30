import { getThemePalette, type ThemeName } from './themes';

const TILE_SIZE = 160;
const tileCache = new Map<ThemeName, HTMLCanvasElement>();

export type OffscreenCanvasFactory = (width: number, height: number) => HTMLCanvasElement | null;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a seamless 160x160 procedural cotton-paper / cyanotype grain tile.
 * Pure local canvas generation with zero external assets, cached per theme.
 */
export function getPaperTextureTile(
  theme: ThemeName,
  canvasFactory?: OffscreenCanvasFactory,
): HTMLCanvasElement | null {
  const cached = tileCache.get(theme);
  if (cached) return cached;

  let canvas: HTMLCanvasElement | null = null;
  if (canvasFactory) {
    try {
      canvas = canvasFactory(TILE_SIZE, TILE_SIZE);
    } catch {
      canvas = null;
    }
  } else if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
  }
  if (!canvas) return null;

  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const palette = getThemePalette(theme);
  const rand = mulberry32(theme === 'blueprint' ? 0x2048b9c1 : 0x1971a43d);

  // Subtle speckle grain (wrapped across edges for seamlessness).
  const speckCount = theme === 'blueprint' ? 1400 : 1800;
  for (let i = 0; i < speckCount; i++) {
    const x = rand() * TILE_SIZE;
    const y = rand() * TILE_SIZE;
    const r = 0.4 + rand() * 0.9;
    const isLight = rand() > 0.52;
    ctx.fillStyle = isLight ? palette.grainLight : palette.grainInk;
    ctx.globalAlpha = 0.35 + rand() * 0.65;
    ctx.fillRect(x, y, r, r);
  }

  // Ultra-subtle organic cotton fibers (drawn wrapped for seamless tiling).
  const fiberCount = theme === 'blueprint' ? 42 : 76;
  ctx.lineCap = 'round';
  for (let i = 0; i < fiberCount; i++) {
    const x0 = rand() * TILE_SIZE;
    const y0 = rand() * TILE_SIZE;
    const angle = rand() * Math.PI * 2;
    const len = 4 + rand() * 11;
    const cx = x0 + Math.cos(angle + (rand() - 0.5) * 0.7) * (len * 0.5);
    const cy = y0 + Math.sin(angle + (rand() - 0.5) * 0.7) * (len * 0.5);
    const x1 = x0 + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;

    ctx.strokeStyle = rand() > 0.45 ? palette.grainInk : palette.grainLight;
    ctx.globalAlpha = theme === 'blueprint' ? 0.22 + rand() * 0.28 : 0.32 + rand() * 0.38;
    ctx.lineWidth = 0.55 + rand() * 0.45;

    for (const ox of [-TILE_SIZE, 0, TILE_SIZE]) {
      for (const oy of [-TILE_SIZE, 0, TILE_SIZE]) {
        if (
          x0 + ox < -16 ||
          x0 + ox > TILE_SIZE + 16 ||
          y0 + oy < -16 ||
          y0 + oy > TILE_SIZE + 16
        ) {
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(x0 + ox, y0 + oy);
        ctx.quadraticCurveTo(cx + ox, cy + oy, x1 + ox, y1 + oy);
        ctx.stroke();
      }
    }
  }

  ctx.globalAlpha = 1;
  tileCache.set(theme, canvas);
  return canvas;
}

export function getPaperPattern(
  ctx: CanvasRenderingContext2D,
  theme: ThemeName,
  canvasFactory?: OffscreenCanvasFactory,
): CanvasPattern | null {
  if (typeof ctx.createPattern !== 'function') return null;
  const tile = getPaperTextureTile(theme, canvasFactory);
  if (!tile) return null;
  try {
    return ctx.createPattern(tile, 'repeat');
  } catch {
    return null;
  }
}
