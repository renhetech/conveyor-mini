import type { ItemDef, ToolKind } from '../sim/types';
import {
  getItemColorHex,
  getItemHighlightHex,
  getItemShadeHex,
  getThemePalette,
  type ThemeName,
} from './themes';

export type UiIconName =
  | 'play'
  | 'pause'
  | 'step'
  | 'undo'
  | 'redo'
  | 'hint'
  | 'blueprint'
  | 'sun'
  | 'moon'
  | 'volumeOn'
  | 'volumeOff'
  | 'reset'
  | 'levels'
  | 'close'
  | 'copy'
  | 'check'
  | 'next'
  | 'plus'
  | 'trash';

function wrapSvg(body: string, viewBox = '0 0 24 24', extraClass = ''): string {
  const cls = extraClass ? ` class="${extraClass}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${cls}>${body}</svg>`;
}

export function getToolIconSvg(tool: ToolKind | 'erase' | 'rotate'): string {
  switch (tool) {
    case 'belt':
      return wrapSvg(
        `<rect x="2.5" y="7" width="19" height="10" rx="2.5" opacity="0.28" fill="currentColor" stroke="none"/>` +
          `<path d="M2.5 7.5h19M2.5 16.5h19"/>` +
          `<path d="M7.5 10l2.2 2-2.2 2M12.5 10l2.2 2-2.2 2M17.5 10l2.2 2-2.2 2" stroke-width="1.5"/>`,
      );
    case 'splitter':
      return wrapSvg(
        `<rect x="4" y="4" width="16" height="16" rx="3.2" fill="currentColor" opacity="0.1"/>` +
          `<path d="M4 12h6.5"/>` +
          `<path d="M10.5 12l5.2-4.8H19"/>` +
          `<path d="M10.5 12l5.2 4.8H19"/>` +
          `<path d="M17 5.4l2 1.8-2 1.8M17 15l2 1.8-2 1.8"/>` +
          `<circle cx="10.5" cy="12" r="1.5" fill="currentColor" stroke="none"/>`,
      );
    case 'bridge':
      return wrapSvg(
        `<path d="M12 2.8v6.2M12 15v6.2" opacity="0.45" stroke-dasharray="2.2 2.2"/>` +
          `<path d="M2.5 14.8c4.5-6.2 14.5-6.2 19 0" stroke-width="2.1"/>` +
          `<path d="M2.5 16.8c4.8-5.2 14.2-5.2 19 0" opacity="0.55" stroke-width="1.2"/>` +
          `<path d="M6 12.2v4.3M18 12.2v4.3" stroke-width="1.4"/>` +
          `<path d="M10.2 9.4l1.8-1.4 1.8 1.4" stroke-width="1.3"/>`,
      );
    case 'cutter':
      return wrapSvg(
        `<rect x="3.5" y="4.5" width="17" height="15" rx="3" fill="currentColor" opacity="0.08"/>` +
          `<circle cx="12" cy="12" r="5.2" stroke-dasharray="2.1 1.65"/>` +
          `<circle cx="12" cy="12" r="2.1" fill="currentColor" opacity="0.22"/>` +
          `<circle cx="12" cy="12" r="0.9" fill="currentColor" stroke="none"/>` +
          `<path d="M3.5 12h2.2M18.3 12h2.2" stroke-width="1.9"/>`,
      );
    case 'painter':
      return wrapSvg(
        `<rect x="5" y="5" width="14" height="10" rx="2.8" fill="currentColor" opacity="0.1"/>` +
          `<ellipse cx="12" cy="7.5" rx="4.2" ry="1.8" fill="currentColor" opacity="0.22"/>` +
          `<path d="M7.8 7.5v3.2c0 1 1.9 1.8 4.2 1.8s4.2-.8 4.2-1.8V7.5"/>` +
          `<path d="M12 15v2.2"/>` +
          `<path d="M12 18.2c1.1 1.3 1.7 2.1 1.7 2.8a1.7 1.7 0 0 1-3.4 0c0-.7.6-1.5 1.7-2.8z" fill="currentColor" stroke="none"/>`,
      );
    case 'assembler':
      return wrapSvg(
        `<path d="M12 3.2v3.3M3.2 12h3.3M20.8 12h-3.3"/>` +
          `<path d="M10.4 5.2L12 6.8l1.6-1.6M5.2 10.4L6.8 12l-1.6 1.6M18.8 10.4L17.2 12l1.6 1.6" stroke-width="1.35"/>` +
          `<polygon points="9.2,7.2 14.8,7.2 17.6,12 14.8,16.8 9.2,16.8 6.4,12" fill="currentColor" opacity="0.12"/>` +
          `<rect x="10.1" y="10.1" width="3.8" height="3.8" rx="0.9"/>` +
          `<circle cx="12" cy="12" r="0.85" fill="currentColor" stroke="none"/>`,
      );
    case 'trash':
      return wrapSvg(
        `<circle cx="12" cy="12" r="8.2" fill="currentColor" opacity="0.1"/>` +
          `<circle cx="12" cy="12" r="5.5" stroke-dasharray="1.8 1.8"/>` +
          `<path d="M12 7.2c1.6 1.4 1.6 3.2 0 4.8-1.6 1.6-1.6 3.4 0 4.8"/>` +
          `<path d="M7.2 12c1.4-1.6 3.2-1.6 4.8 0 1.6 1.6 3.4 1.6 4.8 0"/>` +
          `<circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>`,
      );
    case 'spawner':
      return wrapSvg(
        `<rect x="3.5" y="4" width="14" height="16" rx="2.8" fill="currentColor" opacity="0.1"/>` +
          `<circle cx="10.5" cy="12" r="3.6"/>` +
          `<path d="M10.5 7v1.4M10.5 15.6V17M5.5 12h1.4M14.1 12h1.4M7 8.5l1 1M13 14.5l1 1M7 15.5l1-1M13 9.5l1-1" stroke-width="1.35"/>` +
          `<path d="M17.5 12h3.5M19.2 10l2 2-2 2"/>`,
      );
    case 'hub':
      return wrapSvg(
        `<polygon points="8.2,3.2 15.8,3.2 20.8,8.2 20.8,15.8 15.8,20.8 8.2,20.8 3.2,15.8 3.2,8.2" fill="currentColor" opacity="0.1"/>` +
          `<circle cx="12" cy="12" r="5" stroke-dasharray="22 10" stroke-width="2"/>` +
          `<circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none"/>`,
      );
    case 'rotate':
      return wrapSvg(
        `<path d="M19.2 12a7.2 7.2 0 1 1-2.2-5.15"/>` +
          `<path d="M17.2 3.8v3.6h-3.6"/>` +
          `<circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>`,
      );
    case 'erase':
      return wrapSvg(
        `<path d="M4.2 15.4L13.5 6.1a2 2 0 0 1 2.8 0l2.6 2.6a2 2 0 0 1 0 2.8L12.1 18.3H6.8l-2.6-2.9z" fill="currentColor" opacity="0.1"/>` +
          `<path d="M9.6 10l5.4 5.4"/>` +
          `<path d="M4.5 20h15"/>`,
      );
  }
}

export function getItemGlyphSvg(item: ItemDef, theme: ThemeName = 'archival'): string {
  const palette = getThemePalette(theme);
  const fill = getItemColorHex(theme, item.color);
  const shade = getItemShadeHex(theme, item.color);
  const hi = getItemHighlightHex(theme, item.color);
  const rim = palette.itemRim;
  const brass = palette.accentBrass;
  const idSuffix = `${theme}-${item.shape}-${item.color}-${item.baseShape ?? 'd'}-${item.accentColor ?? 'n'}`;

  let defs =
    `<linearGradient id="ig-${idSuffix}" x1="15%" y1="12%" x2="88%" y2="90%">` +
    `<stop offset="0%" stop-color="${hi}" stop-opacity="0.92"/>` +
    `<stop offset="36%" stop-color="${fill}"/>` +
    `<stop offset="100%" stop-color="${shade}"/>` +
    `</linearGradient>`;

  let shapeSvg = '';

  if (item.shape === 'disc') {
    shapeSvg =
      `<circle cx="12" cy="13.2" r="7.4" fill="${palette.shadowKey}"/>` +
      `<circle cx="12" cy="12" r="7.6" fill="url(#ig-${idSuffix})" stroke="${rim}" stroke-width="1.25"/>` +
      `<circle cx="12" cy="12" r="5.3" fill="none" stroke="${hi}" stroke-opacity="0.45" stroke-width="0.9"/>` +
      `<circle cx="12" cy="12" r="1.4" fill="${brass}" stroke="${rim}" stroke-width="0.65"/>`;
  } else if (item.shape === 'cut_disc') {
    // D-cut semicircular ceramic disc with flat cut chord on the right side
    shapeSvg =
      `<path d="M13.8 5.8a7.4 7.4 0 1 0 0 14.8z" fill="${palette.shadowKey}"/>` +
      `<path d="M13.8 4.6a7.4 7.4 0 1 0 0 14.8z" fill="url(#ig-${idSuffix})" stroke="${rim}" stroke-width="1.25" stroke-linejoin="round"/>` +
      `<line x1="12.6" y1="6.4" x2="12.6" y2="17.6" stroke="${hi}" stroke-opacity="0.42" stroke-width="0.9"/>` +
      `<circle cx="10.2" cy="12" r="1.25" fill="${brass}" stroke="${rim}" stroke-width="0.6"/>`;
  } else if (item.shape === 'square') {
    shapeSvg =
      `<rect x="5" y="6.2" width="14" height="14" rx="3" fill="${palette.shadowKey}"/>` +
      `<rect x="5" y="5" width="14" height="14" rx="3" fill="url(#ig-${idSuffix})" stroke="${rim}" stroke-width="1.25"/>` +
      `<rect x="7" y="7" width="10" height="10" rx="1.8" fill="none" stroke="${hi}" stroke-opacity="0.42" stroke-width="0.9"/>` +
      `<circle cx="12" cy="12" r="1.35" fill="${brass}" stroke="${rim}" stroke-width="0.65"/>`;
  } else {
    // Assembled: ceramic base (disc or cut_disc) + inlaid rounded square core + brass rivet
    const accent = item.accentColor ?? item.color;
    const accFill = getItemColorHex(theme, accent);
    const accShade = getItemShadeHex(theme, accent);
    const accHi = getItemHighlightHex(theme, accent);
    defs +=
      `<linearGradient id="ica-${idSuffix}" x1="15%" y1="15%" x2="88%" y2="88%">` +
      `<stop offset="0%" stop-color="${accHi}" stop-opacity="0.9"/>` +
      `<stop offset="40%" stop-color="${accFill}"/>` +
      `<stop offset="100%" stop-color="${accShade}"/>` +
      `</linearGradient>`;

    const isCut = item.baseShape === 'cut_disc';
    const baseShadow = isCut
      ? `<path d="M14.2 5.6a7.6 7.6 0 1 0 0 15.2z" fill="${palette.shadowKey}"/>`
      : `<circle cx="12" cy="13.2" r="7.8" fill="${palette.shadowKey}"/>`;
    const baseBody = isCut
      ? `<path d="M14.2 4.4a7.6 7.6 0 1 0 0 15.2z" fill="url(#ig-${idSuffix})" stroke="${rim}" stroke-width="1.25" stroke-linejoin="round"/>`
      : `<circle cx="12" cy="12" r="7.9" fill="url(#ig-${idSuffix})" stroke="${rim}" stroke-width="1.25"/>`;
    const coreCx = isCut ? 10.6 : 12;
    const coreHalf = 3.9;

    shapeSvg =
      baseShadow +
      baseBody +
      `<rect x="${(coreCx - coreHalf).toFixed(2)}" y="${(12 - coreHalf).toFixed(2)}" width="${(coreHalf * 2).toFixed(2)}" height="${(coreHalf * 2).toFixed(2)}" rx="1.6" fill="url(#ica-${idSuffix})" stroke="${rim}" stroke-width="1.1"/>` +
      `<circle cx="${coreCx.toFixed(2)}" cy="12" r="1.45" fill="${brass}" stroke="${rim}" stroke-width="0.65"/>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><defs>${defs}</defs>${shapeSvg}</svg>`;
}

export function getUiIconSvg(name: UiIconName): string {
  switch (name) {
    case 'play':
      return wrapSvg(`<polygon points="7.5,5.2 19,12 7.5,18.8" fill="currentColor" stroke-width="1.4" stroke-linejoin="round"/>`);
    case 'pause':
      return wrapSvg(
        `<rect x="6.5" y="5.2" width="4" height="13.6" rx="1.1" fill="currentColor" stroke="none"/>` +
          `<rect x="13.5" y="5.2" width="4" height="13.6" rx="1.1" fill="currentColor" stroke="none"/>`,
      );
    case 'step':
      return wrapSvg(
        `<polygon points="5.5,6 14.5,12 5.5,18" fill="currentColor" stroke-width="1.3" stroke-linejoin="round"/>` +
          `<line x1="17.5" y1="6" x2="17.5" y2="18" stroke-width="2.2"/>`,
      );
    case 'undo':
      return wrapSvg(
        `<path d="M9 7L4.5 11.5 9 16"/>` +
          `<path d="M5 11.5h8.2a5 5 0 0 1 0 10H11"/>`,
      );
    case 'redo':
      return wrapSvg(
        `<path d="M15 7l4.5 4.5L15 16"/>` +
          `<path d="M19 11.5h-8.2a5 5 0 0 0 0 10H13"/>`,
      );
    case 'hint':
      return wrapSvg(
        `<path d="M9.5 18h5M10.4 20.8h3.2"/>` +
          `<path d="M12 3.2a6.2 6.2 0 0 0-3.7 11.15c.65.5 1.1 1.2 1.2 2.05h5c.1-.85.55-1.55 1.2-2.05A6.2 6.2 0 0 0 12 3.2z"/>`,
      );
    case 'blueprint':
      return wrapSvg(
        `<rect x="3.5" y="4.5" width="17" height="15" rx="2"/>` +
          `<path d="M3.5 9.5h17M9.5 4.5v15M14.5 9.5v10" opacity="0.55" stroke-width="1.2"/>` +
          `<circle cx="14.5" cy="14.5" r="2"/>`,
      );
    case 'sun':
      return wrapSvg(
        `<circle cx="12" cy="12" r="4"/>` +
          `<path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M5.5 18.5l1.6-1.6M16.9 7.1l1.6-1.6"/>`,
      );
    case 'moon':
      return wrapSvg(
        `<path d="M19.2 14.5A7.6 7.6 0 0 1 9.5 4.8a7.8 7.8 0 1 0 9.7 9.7z" fill="currentColor" opacity="0.16"/>`,
      );
    case 'volumeOn':
      return wrapSvg(
        `<polygon points="4,9.5 8.5,9.5 13.5,5.5 13.5,18.5 8.5,14.5 4,14.5" fill="currentColor" opacity="0.14"/>` +
          `<path d="M16.8 8.8a4.5 4.5 0 0 1 0 6.4M19.4 6.2a8.2 8.2 0 0 1 0 11.6"/>`,
      );
    case 'volumeOff':
      return wrapSvg(
        `<polygon points="4,9.5 8.5,9.5 13.5,5.5 13.5,18.5 8.5,14.5 4,14.5" fill="currentColor" opacity="0.12"/>` +
          `<path d="M16.5 9.5l4.5 5M21 9.5l-4.5 5"/>`,
      );
    case 'reset':
      return wrapSvg(
        `<path d="M4.8 12a7.2 7.2 0 1 1 2.1 5.1"/>` +
          `<path d="M4.8 7v5h5"/>`,
      );
    case 'levels':
      return wrapSvg(
        `<rect x="4" y="4" width="6.5" height="6.5" rx="1.4"/>` +
          `<rect x="13.5" y="4" width="6.5" height="6.5" rx="1.4"/>` +
          `<rect x="4" y="13.5" width="6.5" height="6.5" rx="1.4"/>` +
          `<rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.4"/>`,
      );
    case 'close':
      return wrapSvg(`<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>`);
    case 'copy':
      return wrapSvg(
        `<rect x="9" y="9" width="11" height="11" rx="2"/>` +
          `<path d="M6.5 15H5.5a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2H13a2 2 0 0 1 2 2v1"/>`,
      );
    case 'check':
      return wrapSvg(`<path d="M5 12.6l4.6 4.6L19.2 7.2" stroke-width="2.1"/>`);
    case 'next':
      return wrapSvg(`<path d="M5 12h13.5M13 6.5l5.8 5.5-5.8 5.5"/>`);
    case 'plus':
      return wrapSvg(`<path d="M12 5v14M5 12h14"/>`);
    case 'trash':
      return wrapSvg(
        `<path d="M4.5 7h15M9.5 4h5"/>` +
          `<path d="M6.5 7l1 12.2a1.8 1.8 0 0 0 1.8 1.6h5.4a1.8 1.8 0 0 0 1.8-1.6L17.5 7"/>` +
          `<path d="M10.2 11v5.8M13.8 11v5.8"/>`,
      );
  }
}
