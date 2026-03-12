export type ShareableTool = 'blur' | 'warp' | 'color';

export type SharedPresetPayload = {
  v: 1;
  tool: ShareableTool;
  name?: string;
  data: Record<string, unknown>;
};

export const SHARED_PRESET_QUERY_PARAM = 'preset';
export const SHARED_PRESET_TOOL_QUERY_PARAM = 'tool';

const SHARABLE_TOOLS = new Set<ShareableTool>(['blur', 'warp', 'color']);

const encodeUtf8ToBinary = (value: string) => {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return binary;
};

const decodeBinaryToUtf8 = (binary: string) => {
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
};

const base64Encode = (value: string) => {
  if (typeof globalThis.btoa === 'function') {
    return globalThis.btoa(encodeUtf8ToBinary(value));
  }
  const maybeBuffer = (globalThis as { Buffer?: { from: (input: string, encoding?: string) => { toString: (encoding: string) => string } } }).Buffer;
  if (maybeBuffer) {
    return maybeBuffer.from(value, 'utf8').toString('base64');
  }
  throw new Error('Base64 encoding is not available in this runtime');
};

const base64Decode = (value: string) => {
  if (typeof globalThis.atob === 'function') {
    return decodeBinaryToUtf8(globalThis.atob(value));
  }
  const maybeBuffer = (globalThis as { Buffer?: { from: (input: string, encoding?: string) => { toString: (encoding: string) => string } } }).Buffer;
  if (maybeBuffer) {
    return maybeBuffer.from(value, 'base64').toString('utf8');
  }
  throw new Error('Base64 decoding is not available in this runtime');
};

const toBase64Url = (value: string) => (
  base64Encode(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
);

const fromBase64Url = (value: string) => {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const remainder = padded.length % 4;
  const withPadding = remainder === 0 ? padded : `${padded}${'='.repeat(4 - remainder)}`;
  return base64Decode(withPadding);
};

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

export const encodeSharedPresetPayload = (payload: SharedPresetPayload) => toBase64Url(JSON.stringify(payload));

export const decodeSharedPresetPayload = (encoded: string): SharedPresetPayload | null => {
  try {
    const raw = JSON.parse(fromBase64Url(encoded)) as unknown;
    if (!isRecord(raw)) return null;
    const tool = raw.tool;
    const data = raw.data;
    if (typeof tool !== 'string' || !SHARABLE_TOOLS.has(tool as ShareableTool)) return null;
    if (!isRecord(data)) return null;
    const name = typeof raw.name === 'string' ? raw.name : undefined;
    return {
      v: 1,
      tool: tool as ShareableTool,
      name,
      data,
    };
  } catch {
    return null;
  }
};

export const buildSharedPresetUrl = (payload: SharedPresetPayload, href?: string) => {
  const base = href ?? (typeof window !== 'undefined' ? window.location.href : 'http://localhost/');
  const url = new URL(base, 'http://localhost/');
  url.searchParams.set(SHARED_PRESET_TOOL_QUERY_PARAM, payload.tool);
  url.searchParams.set(SHARED_PRESET_QUERY_PARAM, encodeSharedPresetPayload(payload));
  return url.toString();
};

export const readSharedPresetFromUrl = (href: string): SharedPresetPayload | null => {
  try {
    const url = new URL(href, 'http://localhost/');
    const encoded = url.searchParams.get(SHARED_PRESET_QUERY_PARAM);
    if (!encoded) return null;
    const payload = decodeSharedPresetPayload(encoded);
    if (!payload) return null;
    const toolFromQuery = url.searchParams.get(SHARED_PRESET_TOOL_QUERY_PARAM);
    if (toolFromQuery && SHARABLE_TOOLS.has(toolFromQuery as ShareableTool)) {
      return { ...payload, tool: toolFromQuery as ShareableTool };
    }
    return payload;
  } catch {
    return null;
  }
};

export const downloadPresetPayload = (payload: SharedPresetPayload) => {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const baseName = (payload.name ?? `${payload.tool}-preset`)
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || `${payload.tool}-preset`;

  const fileBody = JSON.stringify(payload, null, 2);
  const blob = new Blob([fileBody], { type: 'application/json' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `${baseName}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
};

