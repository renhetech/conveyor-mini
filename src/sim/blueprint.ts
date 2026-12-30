import type {
  Direction,
  ItemColor,
  ItemDef,
  ItemShape,
  LevelDef,
  MachineKind,
  MachinePlacement,
  ProcessorMode,
  ToolKind,
} from './types';

export const BLUEPRINT_PREFIX = 'CM1.';

export type DecodeBlueprintResult =
  | { ok: true; placements: MachinePlacement[]; skipped: number }
  | { ok: false; error: string };

const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BASE64URL_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
  BASE64URL_LOOKUP[BASE64URL_ALPHABET.charCodeAt(i)] = i;
}

const VALID_DIRECTIONS = new Set<string>(['N', 'E', 'S', 'W']);
const VALID_KINDS = new Set<string>([
  'spawner',
  'belt',
  'splitter',
  'bridge',
  'processor',
  'hub',
  'trash',
  'obstacle',
]);
const VALID_MODES = new Set<string>(['cutter', 'painter', 'assembler']);
const VALID_SHAPES = new Set<string>(['disc', 'square', 'cut_disc', 'assembled']);
const VALID_BASE_SHAPES = new Set<string>(['disc', 'cut_disc']);
const VALID_COLORS = new Set<string>(['ivory', 'teal', 'vermilion', 'cobalt', 'brass']);

function utf8Encode(str: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const low = str.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
        i += 1;
      }
    }
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(out);
}

function utf8Decode(bytes: Uint8Array): string | null {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      if (i >= bytes.length) return null;
      const b1 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80) return null;
      const code = ((b0 & 0x1f) << 6) | (b1 & 0x3f);
      if (code < 0x80) return null;
      out += String.fromCharCode(code);
    } else if ((b0 & 0xf0) === 0xe0) {
      if (i + 1 >= bytes.length) return null;
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) return null;
      const code = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f);
      if (code < 0x800 || (code >= 0xd800 && code <= 0xdfff)) return null;
      out += String.fromCharCode(code);
    } else if ((b0 & 0xf8) === 0xf0) {
      if (i + 2 >= bytes.length) return null;
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) return null;
      const code = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      if (code < 0x10000 || code > 0x10ffff) return null;
      const adjusted = code - 0x10000;
      out += String.fromCharCode(0xd800 + (adjusted >> 10), 0xdc00 + (adjusted & 0x3ff));
    } else {
      return null;
    }
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    out += BASE64URL_ALPHABET[(b0 >> 2) & 0x3f];
    out += BASE64URL_ALPHABET[((b0 & 0x03) << 4) | ((b1 >> 4) & 0x0f)];
    if (hasB1) {
      out += BASE64URL_ALPHABET[((b1 & 0x0f) << 2) | ((b2 >> 6) & 0x03)];
    }
    if (hasB2) {
      out += BASE64URL_ALPHABET[b2 & 0x3f];
    }
  }
  return out;
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (input.length % 4 === 1) return null;
  const outLen = Math.floor((input.length * 3) / 4);
  const bytes = new Uint8Array(outLen);
  let outIdx = 0;

  for (let i = 0; i < input.length; i += 4) {
    const c0 = input.charCodeAt(i);
    const c1 = input.charCodeAt(i + 1);
    const hasC2 = i + 2 < input.length;
    const hasC3 = i + 3 < input.length;
    const c2 = hasC2 ? input.charCodeAt(i + 2) : -1;
    const c3 = hasC3 ? input.charCodeAt(i + 3) : -1;

    if (c0 >= 128 || c1 >= 128) return null;
    const v0 = BASE64URL_LOOKUP[c0];
    const v1 = BASE64URL_LOOKUP[c1];
    if (v0 < 0 || v1 < 0) return null;

    let v2 = 0;
    if (hasC2) {
      if (c2 >= 128) return null;
      v2 = BASE64URL_LOOKUP[c2];
      if (v2 < 0) return null;
    }

    let v3 = 0;
    if (hasC3) {
      if (c3 >= 128) return null;
      v3 = BASE64URL_LOOKUP[c3];
      if (v3 < 0) return null;
    }

    bytes[outIdx++] = (v0 << 2) | (v1 >> 4);
    if (hasC2) {
      bytes[outIdx++] = ((v1 & 0x0f) << 4) | (v2 >> 2);
    }
    if (hasC3) {
      bytes[outIdx++] = ((v2 & 0x03) << 6) | v3;
    }
  }

  return bytes;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizePlacement(p: MachinePlacement): MachinePlacement {
  const out: MachinePlacement = {
    x: p.x,
    y: p.y,
    kind: p.kind,
    dir: p.dir,
  };
  if (p.pattern !== undefined) {
    out.pattern = p.pattern.map((item) => {
      const copy: ItemDef = { shape: item.shape, color: item.color };
      if (item.baseShape !== undefined) copy.baseShape = item.baseShape;
      if (item.accentColor !== undefined) copy.accentColor = item.accentColor;
      return copy;
    });
  }
  if (p.interval !== undefined) out.interval = p.interval;
  if (p.filterShape !== undefined) out.filterShape = p.filterShape;
  if (p.filterColor !== undefined) out.filterColor = p.filterColor;
  if (p.mode !== undefined) out.mode = p.mode;
  if (p.paintColor !== undefined) out.paintColor = p.paintColor;
  return out;
}

function parseItemDef(raw: unknown): ItemDef | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.shape !== 'string' || !VALID_SHAPES.has(raw.shape)) return null;
  if (typeof raw.color !== 'string' || !VALID_COLORS.has(raw.color)) return null;

  const out: ItemDef = {
    shape: raw.shape as ItemShape,
    color: raw.color as ItemColor,
  };

  if (raw.baseShape !== undefined) {
    if (typeof raw.baseShape !== 'string' || !VALID_BASE_SHAPES.has(raw.baseShape)) return null;
    out.baseShape = raw.baseShape as 'disc' | 'cut_disc';
  }
  if (raw.accentColor !== undefined) {
    if (typeof raw.accentColor !== 'string' || !VALID_COLORS.has(raw.accentColor)) return null;
    out.accentColor = raw.accentColor as ItemColor;
  }

  return out;
}

function parsePlacement(
  raw: unknown,
  level: LevelDef,
): { ok: true; placement: MachinePlacement } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: '蓝图条目格式无效' };
  }

  const { x, y, kind, dir } = raw;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    !Number.isInteger(x) ||
    !Number.isInteger(y)
  ) {
    return { ok: false, error: '蓝图坐标必须为整数' };
  }
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) {
    return { ok: false, error: `蓝图坐标 (${x},${y}) 超出关卡网格范围` };
  }
  if (typeof kind !== 'string' || !VALID_KINDS.has(kind)) {
    return { ok: false, error: `未知组件类型: ${String(kind)}` };
  }
  if (typeof dir !== 'string' || !VALID_DIRECTIONS.has(dir)) {
    return { ok: false, error: `无效朝向: ${String(dir)}` };
  }

  const placement: MachinePlacement = {
    x,
    y,
    kind: kind as MachineKind,
    dir: dir as Direction,
  };

  if (raw.mode !== undefined) {
    if (typeof raw.mode !== 'string' || !VALID_MODES.has(raw.mode)) {
      return { ok: false, error: `无效加工模式: ${String(raw.mode)}` };
    }
    placement.mode = raw.mode as ProcessorMode;
  }

  if (raw.paintColor !== undefined) {
    if (typeof raw.paintColor !== 'string' || !VALID_COLORS.has(raw.paintColor)) {
      return { ok: false, error: `无效染色颜色: ${String(raw.paintColor)}` };
    }
    placement.paintColor = raw.paintColor as ItemColor;
  }

  if (raw.filterShape !== undefined) {
    if (typeof raw.filterShape !== 'string' || !VALID_SHAPES.has(raw.filterShape)) {
      return { ok: false, error: `无效筛选形状: ${String(raw.filterShape)}` };
    }
    placement.filterShape = raw.filterShape as ItemShape;
  }

  if (raw.filterColor !== undefined) {
    if (typeof raw.filterColor !== 'string' || !VALID_COLORS.has(raw.filterColor)) {
      return { ok: false, error: `无效筛选颜色: ${String(raw.filterColor)}` };
    }
    placement.filterColor = raw.filterColor as ItemColor;
  }

  if (raw.interval !== undefined) {
    if (typeof raw.interval !== 'number' || !Number.isInteger(raw.interval) || raw.interval < 1) {
      return { ok: false, error: '原料源节拍必须为正整数' };
    }
    placement.interval = raw.interval;
  }

  if (raw.pattern !== undefined) {
    if (!Array.isArray(raw.pattern)) {
      return { ok: false, error: '原料序列必须为数组' };
    }
    const pattern: ItemDef[] = [];
    for (const itemRaw of raw.pattern) {
      const parsed = parseItemDef(itemRaw);
      if (!parsed) {
        return { ok: false, error: '原料序列中包含无效工件定义' };
      }
      pattern.push(parsed);
    }
    placement.pattern = pattern;
  }

  return { ok: true, placement };
}

export function encodeBlueprint(levelId: string, placements: MachinePlacement[]): string {
  const payload = {
    v: 1 as const,
    l: levelId,
    p: placements.map(sanitizePlacement),
  };
  const json = JSON.stringify(payload);
  return `${BLUEPRINT_PREFIX}${bytesToBase64Url(utf8Encode(json))}`;
}

function toolKindForPlacement(p: MachinePlacement): ToolKind | null {
  switch (p.kind) {
    case 'belt':
    case 'splitter':
    case 'bridge':
    case 'trash':
    case 'spawner':
    case 'hub':
      return p.kind;
    case 'processor':
      return p.mode ?? null;
    case 'obstacle':
      return null;
  }
}

export function decodeBlueprint(code: string, level: LevelDef): DecodeBlueprintResult {
  if (typeof code !== 'string') {
    return { ok: false, error: '蓝图短码必须为字符串' };
  }
  const trimmed = code.trim();
  if (!trimmed.startsWith(BLUEPRINT_PREFIX)) {
    return { ok: false, error: `蓝图短码必须以 ${BLUEPRINT_PREFIX} 开头` };
  }

  const encoded = trimmed.slice(BLUEPRINT_PREFIX.length);
  const bytes = base64UrlToBytes(encoded);
  if (!bytes) {
    return { ok: false, error: '蓝图短码 Base64URL 解码失败' };
  }

  const json = utf8Decode(bytes);
  if (json === null) {
    return { ok: false, error: '蓝图短码 UTF-8 解码失败' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: '蓝图内容不是有效的 JSON' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: '蓝图顶层结构无效' };
  }
  if (parsed.v !== 1) {
    return { ok: false, error: `不支持的蓝图版本: ${String(parsed.v)}` };
  }
  if (typeof parsed.l !== 'string') {
    return { ok: false, error: '蓝图缺少关卡标识' };
  }
  if (!Array.isArray(parsed.p)) {
    return { ok: false, error: '蓝图缺少组件列表' };
  }

  const lockedCells = new Set<string>();
  for (const fixed of level.fixedMachines) {
    if (fixed.locked !== false) {
      lockedCells.add(`${fixed.x},${fixed.y}`);
    }
  }
  const unlockedTools = new Set<ToolKind>(level.unlockedTools);

  const placements: MachinePlacement[] = [];
  let skipped = 0;

  for (const entry of parsed.p) {
    const res = parsePlacement(entry, level);
    if (!res.ok) return res;

    const key = `${res.placement.x},${res.placement.y}`;
    if (lockedCells.has(key)) {
      skipped += 1;
      continue;
    }
    if (res.placement.kind === 'obstacle') {
      skipped += 1;
      continue;
    }
    if (!level.isSandbox) {
      const requiredTool = toolKindForPlacement(res.placement);
      if (!requiredTool || !unlockedTools.has(requiredTool)) {
        skipped += 1;
        continue;
      }
    }
    placements.push(res.placement);
  }

  return { ok: true, placements, skipped };
}
