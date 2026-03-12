import type { NonNullTool } from './app-types';

export type ToolGroupId = 'vector' | 'raster' | 'text';

export type ToolGroupDefinition = {
  id: ToolGroupId;
  label: string;
  subtitle: string;
  tools: readonly NonNullTool[];
  defaultTool: NonNullTool;
};

export const TOOL_GROUPS: readonly ToolGroupDefinition[] = [
  {
    id: 'vector',
    label: 'vector',
    subtitle: 'procedural patterns',
    tools: ['flow', 'nova', 'thread', 'form'],
    defaultTool: 'nova',
  },
  {
    id: 'raster',
    label: 'raster',
    subtitle: 'cinematic processing',
    tools: ['blur', 'warp', 'color'],
    defaultTool: 'blur',
  },
  {
    id: 'text',
    label: 'text',
    subtitle: 'kinetic typography',
    tools: ['kinetic', 'field', 'glyph'],
    defaultTool: 'kinetic',
  },
];

const TOOL_TO_GROUP: Record<NonNullTool, ToolGroupId> = {
  blur: 'raster',
  warp: 'raster',
  color: 'raster',
  kinetic: 'text',
  field: 'text',
  glyph: 'text',
  flow: 'vector',
  nova: 'vector',
  thread: 'vector',
  form: 'vector',
};

const TOOL_GROUP_LOOKUP: Record<ToolGroupId, ToolGroupDefinition> = TOOL_GROUPS.reduce((acc, group) => {
  acc[group.id] = group;
  return acc;
}, {} as Record<ToolGroupId, ToolGroupDefinition>);

export const ARCHIVE_FACETS = ['control', 'spontaneity', 'symbiosis'] as const;
export type ArchiveFacet = (typeof ARCHIVE_FACETS)[number];

export const resolveGroupFromTool = (tool: NonNullTool): ToolGroupDefinition => {
  const groupId = TOOL_TO_GROUP[tool];
  return TOOL_GROUP_LOOKUP[groupId];
};
