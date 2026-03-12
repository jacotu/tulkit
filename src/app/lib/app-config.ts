import type { ColorEffect, BlurEffect, WarpEffect } from './effect-catalog';
import type { NonNullTool } from './app-types';

export type AccentPresetId = 'mint' | 'yellow' | 'blue' | 'indigo' | 'cyan' | 'orange';

export type AccentPreset = {
  id: AccentPresetId;
  label: string;
  hue: number;
  lightness: number;
  chroma: number;
};

export type DesignerQuickStart =
  | { id: string; title: string; note: string; tool: 'blur'; effect: BlurEffect }
  | { id: string; title: string; note: string; tool: 'warp'; effect: WarpEffect }
  | { id: string; title: string; note: string; tool: 'color'; effect: ColorEffect }
  | { id: string; title: string; note: string; tool: Exclude<NonNullTool, 'blur' | 'warp' | 'color'> };

export type ToolGalleryItem = {
  id: string;
  title: string;
  summary: string;
  tool: NonNullTool;
  effectHint: string;
};

export type SceneTemplate = {
  id: string;
  title: string;
  summary: string;
  tool: NonNullTool;
  effect?: BlurEffect | WarpEffect | ColorEffect;
};

export const DEFAULT_UI_ACCENT_HUE = 164.62;

export const TOOLS_HEADLINE_PHRASES = [
  'make it feel iconic',
  'one visual language',
  'start creating',
] as const;

export const DESIGNER_QUICK_STARTS: DesignerQuickStart[] = [
  { id: 'raster-portrait-focus', title: 'blur background', note: 'Pull focus off the background.', tool: 'blur', effect: 'dof' },
  { id: 'vector-poster-grid', title: 'build poster grid', note: 'Lay out margins and aligned blocks.', tool: 'nova' },
  { id: 'text-hero-headline', title: 'animate headline', note: 'Open with one strong line.', tool: 'kinetic' },
  { id: 'raster-cover-fold', title: 'bend image edge', note: 'Add a controlled fold.', tool: 'warp', effect: 'pageFold' },
  { id: 'vector-flow-lines', title: 'generate flow lines', note: 'Lay down directional paths.', tool: 'flow' },
  { id: 'text-credits-block', title: 'build credits block', note: 'Pair headline and metadata.', tool: 'field' },
  { id: 'text-glyph-scatter', title: 'scatter glyphs', note: 'Break one line into a living composition.', tool: 'glyph' },
  { id: 'raster-clean-grade', title: 'balance color', note: 'Balance highlights and shadows.', tool: 'color', effect: 'splitgrade' },
  { id: 'vector-emblem-outline', title: 'draw line mark', note: 'Build a mark from repeated strokes.', tool: 'thread' },
  { id: 'text-lower-third', title: 'make lower third', note: 'Build a compact video title.', tool: 'kinetic' },
];

export const TOOL_GALLERY_ITEMS: ToolGalleryItem[] = [
  { id: 'raster-editorial-portrait', title: 'portrait photo', summary: 'Keep the face clear while softening depth behind it.', tool: 'blur', effectHint: 'focus falloff + soft highlights' },
  { id: 'vector-poster-geometry', title: 'poster layout', summary: 'Use stable geometry for covers, posters, and graphic frames.', tool: 'nova', effectHint: 'shape system + spacing' },
  { id: 'text-trailer-title', title: 'title opener', summary: 'Lead with one dominant line and clean timing.', tool: 'kinetic', effectHint: 'timing + scale' },
  { id: 'raster-product-bend', title: 'product image', summary: 'Bend packaging, sleeves, and flat artwork without breaking the frame.', tool: 'warp', effectHint: 'page fold + prism warp' },
  { id: 'vector-route-lines', title: 'route diagram', summary: 'Build ordered paths for diagrams, maps, and wayfinding-like systems.', tool: 'flow', effectHint: 'path generation + anchors' },
  { id: 'text-credits-system', title: 'credits layout', summary: 'Keep title, role, and metadata in a readable rhythm.', tool: 'field', effectHint: 'hierarchy + metadata' },
  { id: 'text-glyph-system', title: 'glyph study', summary: 'Turn one word into a layered generative typography field.', tool: 'glyph', effectHint: 'seed + scatter + scale' },
  { id: 'raster-neutral-grade', title: 'cover artwork', summary: 'Start from a neutral grade before pushing the image further.', tool: 'color', effectHint: 'tone balance + relight' },
  { id: 'vector-emblem-build', title: 'badge mark', summary: 'Assemble a simple mark from repeated lines and symmetry.', tool: 'thread', effectHint: 'repeat stroke + symmetry' },
  { id: 'text-lower-third-system', title: 'lower third', summary: 'Build a compact on-screen title for interviews and short video.', tool: 'kinetic', effectHint: 'label + role' },
];

export const SCENE_TEMPLATES: SceneTemplate[] = [
  {
    id: 'raster-square-cover',
    title: 'square cover',
    summary: 'Balanced image frame for music, books, and artwork.',
    tool: 'color',
    effect: 'splitgrade',
  },
  {
    id: 'text-story-title-frame',
    title: 'story title',
    summary: 'Vertical title layout for reels, stories, and openers.',
    tool: 'kinetic',
  },
  {
    id: 'vector-square-grid',
    title: 'square grid',
    summary: 'Centered vector composition for covers, tiles, and profile art.',
    tool: 'nova',
  },
  {
    id: 'raster-vertical-story',
    title: 'vertical story',
    summary: 'Tall image-first layout with room for headline and CTA.',
    tool: 'warp',
    effect: 'wave',
  },
  {
    id: 'text-poster-credits',
    title: 'poster credits',
    summary: 'Large title with supporting credits and metadata.',
    tool: 'field',
  },
  {
    id: 'text-glyph-experiment',
    title: 'glyph experiment',
    summary: 'A typographic field for generative word studies and title fragments.',
    tool: 'glyph',
  },
  {
    id: 'vector-wide-banner',
    title: 'wide banner',
    summary: 'Horizontal vector scaffold for hero strips and section headers.',
    tool: 'form',
  },
  {
    id: 'raster-poster-frame',
    title: 'poster frame',
    summary: 'Large-format image layout with caption and credits space.',
    tool: 'blur',
    effect: 'dof',
  },
  {
    id: 'text-lower-third-frame',
    title: 'lower third',
    summary: 'Compact horizontal title block for motion and video.',
    tool: 'kinetic',
  },
  {
    id: 'vector-diagram-poster',
    title: 'diagram poster',
    summary: 'Tall layout for systems, schematics, and structured marks.',
    tool: 'thread',
  },
];

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: 'mint', label: 'mint', hue: DEFAULT_UI_ACCENT_HUE, lightness: 0.8555, chroma: 0.1224 },
  { id: 'yellow', label: 'yellow', hue: 103, lightness: 0.89, chroma: 0.125 },
  { id: 'blue', label: 'blue', hue: 259, lightness: 0.73, chroma: 0.18 },
  { id: 'indigo', label: 'indigo', hue: 275, lightness: 0.705, chroma: 0.173 },
  { id: 'cyan', label: 'cyan', hue: 195.38, lightness: 0.8017, chroma: 0.0974 },
  { id: 'orange', label: 'orange', hue: 54, lightness: 0.84, chroma: 0.115 },
];
