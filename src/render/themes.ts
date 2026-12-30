import type { ItemColor } from '../sim/types';

export type ThemeName = 'archival' | 'blueprint';

export interface ThemePalette {
  name: ThemeName;
  // Core DESIGN.md tokens
  bgPaper: string;
  bgGridWell: string;
  gridLine: string;
  gridCross: string;
  inkPrimary: string;
  inkSecondary: string;
  surfaceHud: string;
  borderHud: string;
  shadowKey: string;
  beltBody: string;
  beltRail: string;
  beltStripe: string;
  machineCase: string;
  accentBrass: string;
  accentTeal: string;
  accentVermilion: string;
  accentCobalt: string;
  accentIvory: string;
  highlightGhost: string;

  // Derived surface, bevel, and mechanical craft tokens
  paperVignette: string;
  grainInk: string;
  grainLight: string;
  wellShadowInner: string;
  wellHighlightInner: string;
  rulerBg: string;
  rulerBorder: string;
  bevelLight: string;
  bevelShadow: string;
  caseFaceTop: string;
  caseFaceBot: string;
  brassLight: string;
  brassDark: string;
  brassRim: string;
  gearDark: string;
  gearLight: string;
  slotRecess: string;
  hubDialBg: string;
  hubDialTrack: string;
  steelDeck: string;
  steelDeckRail: string;
  steelDeckShade: string;
  steelMid: string;
  warningHalo: string;
  ghostValidFill: string;
  ghostInvalidFill: string;
  ghostInvalidStroke: string;
  obstacleBase: string;
  obstacleTop: string;
  obstacleEdge: string;
  hatchLine: string;
  itemRim: string;
  itemGloss: string;
  hintStroke: string;
  hintFill: string;
  registrationLine: string;
  screwSlot: string;
  trashWell: string;
  trashRim: string;
  trashBlade: string;
  confettiPalette: string[];
}

const ARCHIVAL_PALETTE: ThemePalette = {
  name: 'archival',
  bgPaper: '#F3EDE2',
  bgGridWell: '#ECE4D6',
  gridLine: 'rgba(42, 36, 30, 0.08)',
  gridCross: 'rgba(42, 36, 30, 0.18)',
  inkPrimary: '#1E242B',
  inkSecondary: '#5E646B',
  surfaceHud: 'rgba(250, 246, 238, 0.86)',
  borderHud: 'rgba(30, 36, 43, 0.14)',
  shadowKey: 'rgba(48, 38, 24, 0.18)',
  beltBody: '#3A3F45',
  beltRail: '#C7BEB0',
  beltStripe: '#697078',
  machineCase: '#FAF6EE',
  accentBrass: '#B8842E',
  accentTeal: '#1E6F6C',
  accentVermilion: '#C84B31',
  accentCobalt: '#2D5A88',
  accentIvory: '#FAF5EB',
  highlightGhost: 'rgba(184, 132, 46, 0.34)',

  paperVignette: 'rgba(84, 68, 46, 0.10)',
  grainInk: 'rgba(54, 42, 28, 0.038)',
  grainLight: 'rgba(255, 252, 244, 0.065)',
  wellShadowInner: 'rgba(48, 38, 24, 0.11)',
  wellHighlightInner: 'rgba(255, 252, 244, 0.65)',
  rulerBg: '#E6DEC9',
  rulerBorder: 'rgba(30, 36, 43, 0.16)',
  bevelLight: 'rgba(255, 253, 248, 0.88)',
  bevelShadow: 'rgba(38, 30, 20, 0.18)',
  caseFaceTop: '#FDFBF6',
  caseFaceBot: '#EDE5D7',
  brassLight: '#DFB664',
  brassDark: '#855A19',
  brassRim: '#9C6D22',
  gearDark: '#9A6C20',
  gearLight: '#D8AD59',
  slotRecess: '#2C3136',
  hubDialBg: '#F4EFE4',
  hubDialTrack: 'rgba(30, 36, 43, 0.11)',
  steelDeck: '#2D5A88',
  steelDeckRail: '#C9D6E2',
  steelDeckShade: 'rgba(20, 32, 48, 0.28)',
  steelMid: '#7D97B0',
  warningHalo: 'rgba(200, 75, 49, 0.42)',
  ghostValidFill: 'rgba(184, 132, 46, 0.20)',
  ghostInvalidFill: 'rgba(200, 75, 49, 0.20)',
  ghostInvalidStroke: 'rgba(200, 75, 49, 0.82)',
  obstacleBase: '#CFC4AE',
  obstacleTop: '#DCD3BF',
  obstacleEdge: '#9C8F77',
  hatchLine: 'rgba(60, 48, 32, 0.16)',
  itemRim: 'rgba(30, 36, 43, 0.56)',
  itemGloss: 'rgba(255, 253, 246, 0.48)',
  hintStroke: 'rgba(45, 90, 136, 0.42)',
  hintFill: 'rgba(45, 90, 136, 0.06)',
  registrationLine: 'rgba(30, 36, 43, 0.16)',
  screwSlot: 'rgba(30, 36, 43, 0.45)',
  trashWell: '#262B30',
  trashRim: '#8E887B',
  trashBlade: '#525A62',
  confettiPalette: ['#B8842E', '#DFB664', '#1E6F6C', '#C84B31', '#2D5A88', '#FAF5EB'],
};

const BLUEPRINT_PALETTE: ThemePalette = {
  name: 'blueprint',
  bgPaper: '#0F1D2C',
  bgGridWell: '#132436',
  gridLine: 'rgba(164, 206, 240, 0.10)',
  gridCross: 'rgba(164, 206, 240, 0.24)',
  inkPrimary: '#EEF2F5',
  inkSecondary: '#91A7BD',
  surfaceHud: 'rgba(17, 32, 48, 0.84)',
  borderHud: 'rgba(164, 206, 240, 0.20)',
  shadowKey: 'rgba(3, 9, 16, 0.48)',
  beltBody: '#223244',
  beltRail: '#5E7A96',
  beltStripe: '#405A75',
  machineCase: '#1A2F45',
  accentBrass: '#DFAA4C',
  accentTeal: '#3EB0A8',
  accentVermilion: '#E3654A',
  accentCobalt: '#5893CF',
  accentIvory: '#F4EFE4',
  highlightGhost: 'rgba(223, 170, 76, 0.34)',

  paperVignette: 'rgba(4, 10, 18, 0.42)',
  grainInk: 'rgba(210, 234, 255, 0.032)',
  grainLight: 'rgba(10, 20, 34, 0.06)',
  wellShadowInner: 'rgba(2, 8, 16, 0.46)',
  wellHighlightInner: 'rgba(148, 198, 240, 0.12)',
  rulerBg: '#102030',
  rulerBorder: 'rgba(164, 206, 240, 0.22)',
  bevelLight: 'rgba(182, 218, 248, 0.26)',
  bevelShadow: 'rgba(4, 10, 18, 0.55)',
  caseFaceTop: '#213954',
  caseFaceBot: '#15273A',
  brassLight: '#F3CB7C',
  brassDark: '#9A6D22',
  brassRim: '#C48F36',
  gearDark: '#A8792A',
  gearLight: '#ECC372',
  slotRecess: '#0C1824',
  hubDialBg: '#132638',
  hubDialTrack: 'rgba(164, 206, 240, 0.16)',
  steelDeck: '#5893CF',
  steelDeckRail: '#B8D4EE',
  steelDeckShade: 'rgba(2, 8, 16, 0.52)',
  steelMid: '#8BB2D6',
  warningHalo: 'rgba(227, 101, 74, 0.48)',
  ghostValidFill: 'rgba(223, 170, 76, 0.20)',
  ghostInvalidFill: 'rgba(227, 101, 74, 0.24)',
  ghostInvalidStroke: 'rgba(227, 101, 74, 0.90)',
  obstacleBase: '#1F364E',
  obstacleTop: '#27435E',
  obstacleEdge: '#4D6D8C',
  hatchLine: 'rgba(164, 206, 240, 0.16)',
  itemRim: 'rgba(6, 14, 24, 0.72)',
  itemGloss: 'rgba(255, 255, 255, 0.34)',
  hintStroke: 'rgba(223, 170, 76, 0.50)',
  hintFill: 'rgba(223, 170, 76, 0.08)',
  registrationLine: 'rgba(164, 206, 240, 0.22)',
  screwSlot: 'rgba(220, 236, 250, 0.40)',
  trashWell: '#0B1622',
  trashRim: '#5B7894',
  trashBlade: '#344E68',
  confettiPalette: ['#DFAA4C', '#F3CB7C', '#3EB0A8', '#E3654A', '#5893CF', '#F4EFE4'],
};

const ITEM_COLORS: Record<ThemeName, Record<ItemColor, { base: string; shade: string; highlight: string }>> = {
  archival: {
    ivory: { base: '#FAF5EB', shade: '#D6CCBA', highlight: '#FFFFFF' },
    teal: { base: '#1E6F6C', shade: '#124947', highlight: '#3A9994' },
    vermilion: { base: '#C84B31', shade: '#8E2D1A', highlight: '#E5755B' },
    cobalt: { base: '#2D5A88', shade: '#1B3A5A', highlight: '#5285B8' },
    brass: { base: '#B8842E', shade: '#7E5514', highlight: '#E2B45E' },
  },
  blueprint: {
    ivory: { base: '#F4EFE4', shade: '#C4BBA8', highlight: '#FFFFFF' },
    teal: { base: '#3EB0A8', shade: '#21746E', highlight: '#76D3CC' },
    vermilion: { base: '#E3654A', shade: '#9F3922', highlight: '#F4937D' },
    cobalt: { base: '#5893CF', shade: '#305F91', highlight: '#8ABAF0' },
    brass: { base: '#DFAA4C', shade: '#9B6E20', highlight: '#F6CF83' },
  },
};

export function getThemePalette(theme: ThemeName): ThemePalette {
  return theme === 'blueprint' ? BLUEPRINT_PALETTE : ARCHIVAL_PALETTE;
}

export function getItemColorHex(theme: ThemeName, color: ItemColor): string {
  return ITEM_COLORS[theme][color].base;
}

export function getItemShadeHex(theme: ThemeName, color: ItemColor): string {
  return ITEM_COLORS[theme][color].shade;
}

export function getItemHighlightHex(theme: ThemeName, color: ItemColor): string {
  return ITEM_COLORS[theme][color].highlight;
}
