export type Page = 'home' | 'archive' | 'ideas' | 'shop' | 'tools';
export type PalettePage = Exclude<Page, 'home'>;

export type Tool =
  | 'blur'
  | 'warp'
  | 'color'
  | 'kinetic'
  | 'field'
  | 'glyph'
  | 'flow'
  | 'nova'
  | 'thread'
  | 'form'
  | null;

export type NonNullTool = Exclude<Tool, null>;

export const TOOL_IDS: NonNullTool[] = [
  'blur',
  'warp',
  'color',
  'kinetic',
  'field',
  'glyph',
  'flow',
  'nova',
  'thread',
  'form',
];
