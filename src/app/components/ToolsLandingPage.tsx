import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

import type { DesignerQuickStart, SceneTemplate, ToolGalleryItem } from '../lib/app-config';
import type { NonNullTool } from '../lib/app-types';
import type { ToolGroupDefinition } from '../lib/tool-groups';
import {
  UI_COPY,
  getGalleryItemCopy,
  getLandingGroupOverview,
  getLandingToolSummary,
  getQuickStartCopy,
  getSceneTemplateCopy,
  getToolGroupLabel,
  getToolGroupSubtitle,
  type UILanguage,
} from '../lib/ui-copy';
import { HoverJitterHeading } from './ui/HoverJitterHeading';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

type ToolsLandingPageProps = {
  toolGroups: readonly ToolGroupDefinition[];
  quickStarts: readonly DesignerQuickStart[];
  galleryItems: readonly ToolGalleryItem[];
  sceneTemplates: readonly SceneTemplate[];
  onOpenTool: (tool: NonNullTool) => void;
  onOpenQuickStart: (starter: DesignerQuickStart) => void;
  onOpenSceneTemplate: (template: SceneTemplate) => void;
  onOpenCommandPalette: () => void;
  language: UILanguage;
};

type LandingVariant = 1 | 2;
type EntryPanel = 'tools' | 'tasks' | 'formats';

function getGroup(toolGroups: readonly ToolGroupDefinition[], id: ToolGroupDefinition['id']) {
  return toolGroups.find((group) => group.id === id) ?? toolGroups[0];
}

function getGroupForTool(toolGroups: readonly ToolGroupDefinition[], tool: NonNullTool) {
  return toolGroups.find((group) => group.tools.includes(tool)) ?? toolGroups[0];
}

export function ToolsLandingPage({
  toolGroups,
  quickStarts,
  galleryItems,
  sceneTemplates,
  onOpenTool,
  onOpenQuickStart,
  onOpenSceneTemplate,
  onOpenCommandPalette,
  language,
}: ToolsLandingPageProps) {
  const ui = UI_COPY[language].landing;
  const activeVariant: LandingVariant = 2;
  const [activeEntryPanel, setActiveEntryPanel] = useState<EntryPanel>('tools');
  const [activeGroupId, setActiveGroupId] = useState<ToolGroupDefinition['id']>(
    () => toolGroups.find((group) => group.id === 'raster')?.id ?? toolGroups[0]?.id ?? 'vector',
  );

  const starterDeck = quickStarts.slice(0, 3);
  const galleryPrimary = galleryItems.slice(0, 3);
  const gallerySecondary = galleryItems.slice(3, 6);
  const vector = getGroup(toolGroups, 'vector');
  const raster = getGroup(toolGroups, 'raster');
  const text = getGroup(toolGroups, 'text');
  const laneGroups = [vector, raster, text] as const;
  const activeGroup = getGroup(toolGroups, activeGroupId);
  const activeQuickStarts = quickStarts.filter((starter) => getGroupForTool(toolGroups, starter.tool).id === activeGroup.id).slice(0, 3);
  const activeGalleryItems = galleryItems.filter((item) => getGroupForTool(toolGroups, item.tool).id === activeGroup.id).slice(0, 3);
  const activeSceneTemplates = sceneTemplates.filter((template) => getGroupForTool(toolGroups, template.tool).id === activeGroup.id).slice(0, 3);
  const leadStarter = starterDeck[0] ?? quickStarts[0];
  const featuredLook = galleryPrimary[0] ?? galleryItems[0];
  const leadTemplate = sceneTemplates[0];
  const entryPanels = [
    { id: 'tools' as const, label: ui.panels.tools },
    { id: 'tasks' as const, label: ui.panels.tasks },
    { id: 'formats' as const, label: ui.panels.formats },
  ];

  if (!leadStarter || !featuredLook || !leadTemplate) {
    return null;
  }

  const appShortcuts = [
    { id: 'palette', label: ui.shortcuts.palette, keys: ['cmd+t', 'cmd+k'] },
    { id: 'play', label: ui.shortcuts.play, keys: ['space'] },
    { id: 'copy', label: ui.shortcuts.copy, keys: ['shift+cmd+c'] },
  ];
  const primaryShortcut = appShortcuts[0];
  const supportingShortcuts = appShortcuts.slice(1);

  const panelStyle = {
    border: '1px solid var(--surface-border-strong)',
    backgroundColor: 'var(--surface-base-bg)',
  } as const;

  const cardStyle = {
    border: '1px solid var(--surface-border-strong)',
    backgroundColor: 'var(--panel-soft-bg)',
  } as const;

  const accentTagStyle = {
    border: '1px solid var(--accent-soft-border)',
    backgroundColor: 'var(--accent-soft-bg)',
    color: 'var(--color-accent)',
    fontFamily: 'var(--font-ui)',
    fontFeatureSettings: 'var(--font-features)',
    fontSize: '10px',
    lineHeight: '12px',
    letterSpacing: 'var(--type-tracking-caption)',
    textTransform: 'lowercase',
  } as const;

  const quietTagStyle = {
    border: '1px solid var(--surface-border-strong)',
    backgroundColor: 'var(--panel-subtle-bg)',
    color: 'var(--color-text-muted)',
    fontFamily: 'var(--font-ui)',
    fontFeatureSettings: 'var(--font-features)',
    fontSize: '10px',
    lineHeight: '12px',
    letterSpacing: 'var(--type-tracking-caption)',
    textTransform: 'lowercase',
  } as const;

  const smallLabelStyle = {
    margin: 0,
    fontFamily: 'var(--font-ui)',
    fontFeatureSettings: 'var(--font-features)',
    fontSize: '11px',
    lineHeight: '13px',
    letterSpacing: 'var(--type-tracking-ui)',
    color: 'var(--color-text-faint)',
    textTransform: 'lowercase',
  } as const;

  const getTemplateCopy = (template: SceneTemplate) => getSceneTemplateCopy(template, language);
  const activeGroupOverview = getLandingGroupOverview(activeGroup.id, language);
  const activeToolCatalog = activeGroup.tools.map((tool) => ({
    tool,
    title: tool,
    summary: getLandingToolSummary(tool, language),
  }));

  const renderStarterTags = (starter: DesignerQuickStart) => (
    <div className="mt-[8px] flex items-center gap-[5px] flex-wrap">
      <span className="rounded-squircle-sm px-[7px] py-[3px]" style={accentTagStyle}>
        {starter.tool}
      </span>
      {'effect' in starter && (
        <span className="rounded-squircle-sm px-[7px] py-[3px]" style={quietTagStyle}>
          {starter.effect}
        </span>
      )}
    </div>
  );

  const renderStarterCard = (starter: DesignerQuickStart, index: number) => (
    (() => {
      const copy = getQuickStartCopy(starter, language);
      return (
        <button
          key={starter.id}
          type="button"
          onClick={() => onOpenQuickStart(starter)}
          className="rounded-squircle-md px-[11px] py-[10px] text-left transition-colors duration-200 hover:bg-white/10"
          style={cardStyle}
        >
          <div className="flex items-start justify-between gap-[8px]">
            <span style={{ ...smallLabelStyle, fontVariantNumeric: 'tabular-nums' }}>
              {String(index + 1).padStart(2, '0')}
            </span>
            <span style={smallLabelStyle}>{ui.opens} {starter.tool}</span>
          </div>
          <p
            style={{
              margin: '6px 0 0 0',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: '18px',
              lineHeight: '0.98',
              color: 'var(--color-text-strong)',
              textTransform: 'lowercase',
            }}
          >
            {copy.title}
          </p>
          <p
            style={{
              margin: '6px 0 0 0',
              fontFamily: 'var(--font-ui)',
              fontFeatureSettings: 'var(--font-features)',
              fontSize: '12px',
              lineHeight: '15px',
              letterSpacing: 'var(--type-tracking-normal)',
              color: 'var(--color-text-muted)',
              maxWidth: '28ch',
            }}
          >
            {copy.note}
          </p>
          {renderStarterTags(starter)}
        </button>
      );
    })()
  );

  const renderStarterLine = (starter: DesignerQuickStart) => (
    (() => {
      const copy = getQuickStartCopy(starter, language);
      return (
        <button
          key={starter.id}
          type="button"
          onClick={() => onOpenQuickStart(starter)}
          className="group relative -mx-[8px] flex items-start justify-between gap-[10px] rounded-squircle-sm border-t px-[8px] py-[8px] text-left transform-gpu transition-transform duration-200 hover:translate-x-[4px]"
          style={{ borderColor: 'var(--surface-border-strong)' }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-squircle-sm opacity-0 transition-opacity duration-200 group-hover:opacity-100"
            style={{ backgroundColor: 'var(--panel-hover-bg)' }}
          />
          <div className="min-w-0">
            <p
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: '17px',
                lineHeight: '18px',
                color: 'var(--color-text-strong)',
                textTransform: 'lowercase',
              }}
            >
              {copy.title}
            </p>
            <p
              style={{
                margin: '4px 0 0 0',
                fontFamily: 'var(--font-ui)',
                fontFeatureSettings: 'var(--font-features)',
                fontSize: '11px',
                lineHeight: '14px',
                letterSpacing: 'var(--type-tracking-normal)',
                color: 'var(--color-text-muted)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {copy.note}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p style={{ ...smallLabelStyle, color: 'var(--color-accent)' }}>{starter.tool}</p>
            {'effect' in starter && (
              <p style={{ ...smallLabelStyle, marginTop: '3px', color: 'var(--color-text-muted)' }}>
                {starter.effect}
              </p>
            )}
          </div>
        </button>
      );
    })()
  );

  const renderGalleryCard = (item: ToolGalleryItem) => (
    (() => {
      const copy = getGalleryItemCopy(item, language);
      return (
        <button
      key={item.id}
      type="button"
      onClick={() => onOpenTool(item.tool)}
      className="rounded-squircle-md px-[10px] py-[9px] text-left transition-colors duration-200 hover:bg-white/10"
      style={cardStyle}
    >
      <div className="flex items-start justify-between gap-[8px]">
        <p
          style={{
            margin: 0,
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: '15px',
            lineHeight: '16px',
            color: 'var(--color-text-strong)',
            textTransform: 'lowercase',
          }}
        >
          {copy.title}
        </p>
        <span style={smallLabelStyle}>{item.tool}</span>
      </div>
      <p
        style={{
          margin: '4px 0 0 0',
          fontFamily: 'var(--font-ui)',
          fontFeatureSettings: 'var(--font-features)',
          fontSize: '11px',
          lineHeight: '14px',
          letterSpacing: 'var(--type-tracking-normal)',
          color: 'var(--color-text-muted)',
        }}
      >
        {copy.summary}
      </p>
      <p
        style={{
          margin: '6px 0 0 0',
          fontFamily: 'var(--font-ui)',
          fontFeatureSettings: 'var(--font-features)',
          fontSize: '10px',
          lineHeight: '12px',
          letterSpacing: 'var(--type-tracking-caption)',
          color: 'var(--color-accent)',
          textTransform: 'lowercase',
        }}
      >
        {copy.effectHint}
      </p>
        </button>
      );
    })()
  );

  const renderGalleryLine = (item: ToolGalleryItem) => (
    (() => {
      const copy = getGalleryItemCopy(item, language);
      return (
        <button
      key={item.id}
      type="button"
      onClick={() => onOpenTool(item.tool)}
      className="text-left py-[8px] border-t transition-colors duration-200 hover:opacity-100"
      style={{ borderColor: 'var(--surface-border-strong)' }}
    >
      <div className="flex items-start justify-between gap-[8px]">
        <div className="min-w-0">
          <p
            style={{
              margin: 0,
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: '15px',
            lineHeight: '16px',
            color: 'var(--color-text-strong)',
            textTransform: 'lowercase',
          }}
          >
            {copy.title}
          </p>
          <p
            style={{
              margin: '4px 0 0 0',
              fontFamily: 'var(--font-ui)',
              fontFeatureSettings: 'var(--font-features)',
              fontSize: '11px',
              lineHeight: '14px',
              letterSpacing: 'var(--type-tracking-normal)',
              color: 'var(--color-text-muted)',
              maxWidth: '34ch',
            }}
          >
            {copy.summary}
          </p>
        </div>
        <span style={smallLabelStyle}>{item.tool}</span>
      </div>
      <p
        style={{
          margin: '5px 0 0 0',
          fontFamily: 'var(--font-ui)',
          fontFeatureSettings: 'var(--font-features)',
          fontSize: '11px',
          lineHeight: '14px',
          letterSpacing: 'var(--type-tracking-normal)',
          color: 'var(--color-accent)',
        }}
      >
        {copy.effectHint}
      </p>
        </button>
      );
    })()
  );

  const renderTemplateCard = (template: SceneTemplate) => (
    (() => {
      const copy = getTemplateCopy(template);
      return (
        <button
      key={template.id}
      type="button"
      onClick={() => onOpenSceneTemplate(template)}
      className="rounded-squircle-md px-[10px] py-[9px] text-left transition-colors duration-200 hover:bg-white/10"
      style={cardStyle}
    >
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: '15px',
          lineHeight: '16px',
          color: 'var(--color-text-strong)',
          textTransform: 'lowercase',
        }}
      >
        {copy.title}
      </p>
      <p
        style={{
          margin: '4px 0 0 0',
          fontFamily: 'var(--font-ui)',
          fontFeatureSettings: 'var(--font-features)',
          fontSize: '11px',
          lineHeight: '14px',
          letterSpacing: 'var(--type-tracking-normal)',
          color: 'var(--color-text-muted)',
        }}
      >
        {copy.summary}
      </p>
      <div className="mt-[7px] flex items-center gap-[5px] flex-wrap">
        <span className="rounded-squircle-sm px-[7px] py-[3px]" style={accentTagStyle}>
          {template.tool}
        </span>
        {template.effect && (
          <span className="rounded-squircle-sm px-[7px] py-[3px]" style={quietTagStyle}>
            {template.effect}
          </span>
        )}
      </div>
        </button>
      );
    })()
  );

  const renderTemplateLine = (template: SceneTemplate) => (
    (() => {
      const copy = getTemplateCopy(template);
      return (
        <button
          key={template.id}
          type="button"
          onClick={() => onOpenSceneTemplate(template)}
          className="group relative -mx-[8px] rounded-squircle-sm border-t px-[8px] py-[8px] text-left transform-gpu transition-transform duration-200 hover:translate-x-[4px]"
          style={{ borderColor: 'var(--surface-border-strong)' }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-squircle-sm opacity-0 transition-opacity duration-200 group-hover:opacity-100"
            style={{ backgroundColor: 'var(--panel-hover-bg)' }}
          />
          <div className="flex items-start justify-between gap-[8px]">
            <div className="min-w-0">
              <p
                style={{
                  margin: 0,
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: '17px',
          lineHeight: '18px',
          color: 'var(--color-text-strong)',
          textTransform: 'lowercase',
        }}
              >
                {copy.title}
              </p>
              <p
                style={{
                  margin: '4px 0 0 0',
                  fontFamily: 'var(--font-ui)',
                  fontFeatureSettings: 'var(--font-features)',
                  fontSize: '11px',
                  lineHeight: '14px',
                  letterSpacing: 'var(--type-tracking-normal)',
                  color: 'var(--color-text-muted)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {copy.summary}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p style={{ ...smallLabelStyle, color: 'var(--color-accent)' }}>{template.tool}</p>
              {template.effect && (
                <p style={{ ...smallLabelStyle, marginTop: '3px', color: 'var(--color-text-muted)' }}>{template.effect}</p>
              )}
            </div>
          </div>
        </button>
      );
    })()
  );

  const renderToolLine = (entry: { tool: NonNullTool; title: string; summary: string }) => (
    <button
      key={entry.tool}
      type="button"
      onClick={() => onOpenTool(entry.tool)}
      className="group relative -mx-[8px] rounded-squircle-sm border-t px-[8px] py-[8px] text-left transform-gpu transition-transform duration-200 hover:translate-x-[4px]"
      style={{ borderColor: 'var(--surface-border-strong)' }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-squircle-sm opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        style={{ backgroundColor: 'var(--panel-hover-bg)' }}
      />
      <div className="flex items-start justify-between gap-[8px]">
        <div className="min-w-0">
          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: '17px',
              lineHeight: '18px',
              color: 'var(--color-text-strong)',
              textTransform: 'lowercase',
            }}
          >
            {entry.title}
          </p>
          <p
            style={{
              margin: '4px 0 0 0',
              fontFamily: 'var(--font-ui)',
              fontFeatureSettings: 'var(--font-features)',
              fontSize: '11px',
              lineHeight: '14px',
              letterSpacing: 'var(--type-tracking-normal)',
              color: 'var(--color-text-muted)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {entry.summary}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p style={{ ...smallLabelStyle, color: 'var(--color-accent)' }}>{entry.tool}</p>
        </div>
      </div>
    </button>
  );

  const renderLaneCard = (group: ToolGroupDefinition, compact = false) => (
    <button
      key={`${group.id}-${compact ? 'compact' : 'full'}`}
      type="button"
      onClick={() => onOpenTool(group.defaultTool)}
      className={`rounded-squircle-${compact ? 'md' : 'lg'} px-[12px] ${compact ? 'py-[10px]' : 'py-[12px]'} text-left transition-colors duration-200 hover:bg-white/10`}
      style={cardStyle}
    >
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: compact ? '24px' : '28px',
          lineHeight: compact ? '0.94' : '0.96',
          color: 'var(--color-accent)',
          textTransform: 'lowercase',
        }}
      >
        {group.label}
      </p>
      <p
        style={{
          margin: '5px 0 0 0',
          fontFamily: 'var(--font-ui)',
          fontFeatureSettings: 'var(--font-features)',
          fontSize: compact ? '12px' : '13px',
          lineHeight: compact ? '15px' : '16px',
          letterSpacing: 'var(--type-tracking-normal)',
          color: 'var(--color-text-soft)',
        }}
      >
        {group.subtitle}
      </p>
      <p
        style={{
          margin: '7px 0 0 0',
          fontFamily: 'var(--font-ui)',
          fontFeatureSettings: 'var(--font-features)',
          fontSize: compact ? '11px' : '12px',
          lineHeight: compact ? '14px' : '15px',
          letterSpacing: 'var(--type-tracking-caption)',
          color: 'var(--color-text-muted)',
          textTransform: 'lowercase',
        }}
      >
        {group.tools.join(' \u00b7 ')}
      </p>
    </button>
  );

  const renderFamilySelectorCard = (group: ToolGroupDefinition) => {
    const isActive = group.id === activeGroup.id;
    const groupLabel = getToolGroupLabel(group.id, language);
    const groupSubtitle = getToolGroupSubtitle(group.id, language);

    return (
      <button
        key={`${group.id}-selector`}
        type="button"
        onClick={() => setActiveGroupId(group.id)}
        className="rounded-squircle-lg px-[16px] py-[14px] text-left transition-colors duration-200 hover:bg-white/10"
        style={isActive ? {
          border: '1px solid var(--accent-soft-border)',
          backgroundColor: 'var(--accent-soft-bg)',
          boxShadow: 'inset 0 0 0 1px var(--panel-subtle-bg)',
        } : cardStyle}
        aria-pressed={isActive}
      >
        <div className="flex items-start justify-between gap-[12px]">
          <div className="min-w-0">
            <p
              style={{
                ...smallLabelStyle,
                color: isActive ? 'var(--color-accent)' : 'var(--color-text-faint)',
              }}
            >
              {isActive ? ui.selectedFamily : ui.chooseFamily}
            </p>
            <p
              style={{
                margin: '6px 0 0 0',
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: '28px',
                lineHeight: '0.96',
                color: isActive ? 'var(--color-accent)' : 'var(--color-text-strong)',
                textTransform: 'lowercase',
              }}
            >
              {groupLabel}
            </p>
          </div>
          <span
            style={{
              ...smallLabelStyle,
              color: isActive ? 'var(--color-accent)' : 'var(--color-text-faint)',
            }}
          >
            {isActive ? ui.step2Below : ui.step1}
          </span>
        </div>
        <p
          style={{
            margin: '6px 0 0 0',
            fontFamily: 'var(--font-ui)',
            fontFeatureSettings: 'var(--font-features)',
            fontSize: '13px',
            lineHeight: '16px',
            letterSpacing: 'var(--type-tracking-normal)',
            color: 'var(--color-text-soft)',
          }}
        >
          {groupSubtitle}
        </p>
        <p
          style={{
            margin: '9px 0 0 0',
            fontFamily: 'var(--font-ui)',
            fontFeatureSettings: 'var(--font-features)',
            fontSize: '11px',
            lineHeight: '14px',
            letterSpacing: 'var(--type-tracking-caption)',
            color: isActive ? 'var(--color-text-soft)' : 'var(--color-text-muted)',
            textTransform: 'lowercase',
          }}
        >
          {group.tools.join(' \u00b7 ')}
        </p>
      </button>
    );
  };

  const renderVariantOne = () => (
    <div className="h-full min-h-0 grid grid-cols-1 xl:grid-cols-[minmax(0,1.18fr)_minmax(326px,0.82fr)] gap-[12px] overflow-hidden">
      <div className="min-h-0 flex flex-col overflow-hidden">
        <div className="max-w-[920px] min-w-0">
          <p style={{ ...smallLabelStyle, color: 'var(--color-accent)' }}>tool families</p>
          <h1
            style={{
              margin: '7px 0 0 0',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 'clamp(42px, 4.6vw, 72px)',
              lineHeight: '0.88',
              color: 'var(--color-text-strong)',
              textTransform: 'lowercase',
              maxWidth: '15.6ch',
            }}
          >
            <HoverJitterHeading text="choose a tool family and start from something useful" intensity={0.95} />
          </h1>
          <p
            style={{
              margin: '10px 0 0 0',
              fontFamily: 'var(--font-ui)',
              fontFeatureSettings: 'var(--font-features)',
              fontSize: '13px',
              lineHeight: '18px',
              letterSpacing: 'var(--type-tracking-normal)',
              color: 'var(--color-text-soft)',
              maxWidth: '60ch',
            }}
          >
            Vector builds procedural systems, raster processes images with blur, warp, and color,
            and text handles kinetic typography. Choose the family that matches the output first,
            then open a quick start, a reference setup, or an output template.
          </p>
        </div>

        <div className="mt-[16px] flex-1 min-h-0 border-t overflow-hidden" style={{ borderColor: 'var(--surface-border-strong)' }}>
          {laneGroups.map((group) => (
            <button
              key={`${group.id}-billboard`}
              type="button"
              onClick={() => onOpenTool(group.defaultTool)}
              className="w-full py-[14px] text-left border-b transition-colors duration-200 hover:bg-white/10"
              style={{ borderColor: 'var(--surface-border-strong)' }}
            >
              <div className="flex items-end justify-between gap-[12px]">
                <p
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-display)',
                    fontWeight: 600,
                    fontSize: 'clamp(34px, 4vw, 54px)',
                    lineHeight: '0.9',
                    color: group.id === 'raster' ? 'var(--color-accent)' : 'var(--color-text-strong)',
                    textTransform: 'lowercase',
                  }}
                >
                  {group.label}
                </p>
                <span style={{ ...smallLabelStyle, color: 'var(--color-text-faint)' }}>{group.defaultTool}</span>
              </div>
              <div className="mt-[5px] flex items-center justify-between gap-[10px]">
                <p
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-ui)',
                    fontFeatureSettings: 'var(--font-features)',
                    fontSize: '13px',
                    lineHeight: '17px',
                    letterSpacing: 'var(--type-tracking-normal)',
                    color: 'var(--color-text-muted)',
                    textTransform: 'lowercase',
                  }}
                >
                  {group.subtitle}
                </p>
                <p style={{ ...smallLabelStyle, color: 'var(--color-text-faint)' }}>{group.tools.join(' \u00b7 ')}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 grid grid-rows-[minmax(0,0.98fr)_minmax(0,1.02fr)] gap-[10px] overflow-hidden">
        <div className="rounded-squircle-lg px-[15px] py-[14px] min-h-0 overflow-hidden" style={panelStyle}>
          <div className="grid grid-cols-3 gap-[10px]">
            {[
              ['choose family', 'Start with vector, raster, or text.'],
              ['open quick start', 'Use a working entry point instead of blank controls.'],
              ['use scene template', 'Open a prepared frame when the format is already known.'],
            ].map(([title, note], index) => (
              <div
                key={title}
                className={index === 0 ? '' : 'border-l pl-[10px]'}
                style={index === 0 ? undefined : { borderColor: 'var(--surface-border-strong)' }}
              >
                <p style={smallLabelStyle}>{title}</p>
                <p
                  style={{
                    margin: '5px 0 0 0',
                    fontFamily: 'var(--font-ui)',
                    fontFeatureSettings: 'var(--font-features)',
                    fontSize: '11px',
                    lineHeight: '14px',
                    letterSpacing: 'var(--type-tracking-normal)',
                    color: 'var(--color-text-muted)',
                  }}
                >
                  {note}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-[14px] border-t pt-[10px] flex flex-col" style={{ borderColor: 'var(--surface-border-strong)' }}>
            <div className="flex items-end justify-between gap-[12px]">
              <p style={smallLabelStyle}>quick starts</p>
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="rounded-squircle-sm px-[9px] py-[6px] shrink-0"
                style={accentTagStyle}
              >
                command palette
              </button>
            </div>
            <div className="mt-[6px] flex flex-col">
              {starterDeck.slice(0, 2).map((starter) => renderStarterLine(starter))}
            </div>
          </div>
        </div>

        <div className="rounded-squircle-lg px-[15px] py-[14px] min-h-0 overflow-hidden" style={panelStyle}>
          <div className="grid grid-cols-2 gap-[16px] h-full">
            <div className="min-h-0">
              <p style={smallLabelStyle}>reference setups</p>
              <div className="mt-[6px] flex flex-col">
                {[featuredLook, galleryPrimary[1]].filter(Boolean).map((item) => renderGalleryLine(item))}
              </div>
            </div>
            <div className="min-h-0">
              <p style={smallLabelStyle}>output templates</p>
              <div className="mt-[6px] flex flex-col">
                {sceneTemplates.slice(0, 2).map((template) => renderTemplateLine(template))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderVariantTwo = () => (
    (() => {
      return (
        <div className="flex h-full min-h-full flex-col gap-[18px]">
          <div className="grid grid-cols-1 gap-y-[16px] xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end xl:gap-x-[20px]">
            <div className="min-w-0">
              <h1
                className="text-balance xl:whitespace-nowrap"
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: 'clamp(56px, 5vw, 84px)',
                  lineHeight: '0.9',
                  color: 'var(--color-text-strong)',
                  maxWidth: 'none',
                }}
              >
                <HoverJitterHeading text={ui.heroTitle} intensity={1.05} />
              </h1>
              <p
                className="text-pretty"
                style={{
                  margin: '14px 0 0 0',
                  fontFamily: 'var(--font-ui)',
                  fontFeatureSettings: 'var(--font-features)',
                  fontSize: '13px',
                  lineHeight: '19px',
                  letterSpacing: '-0.01em',
                  color: 'var(--color-text-soft)',
                  maxWidth: '72ch',
                }}
              >
                {ui.heroLead}
                <span className="block">{ui.heroLead2}</span>
              </p>
            </div>

            <div className="flex xl:justify-end xl:pb-[8px]">
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="rounded-squircle-md px-[14px] py-[8px] shrink-0"
                style={quietTagStyle}
              >
                {ui.shortcuts.palette}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-[12px] md:grid-cols-3">
            {laneGroups.map((group) => renderFamilySelectorCard(group))}
          </div>

          <div className="rounded-squircle-lg px-[18px] py-[16px] flex min-h-0 flex-1 flex-col" style={panelStyle}>
            <div
              className="flex flex-col gap-[14px] border-b pb-[14px] xl:flex-row xl:items-end xl:justify-between"
              style={{ borderColor: 'var(--surface-border-strong)' }}
            >
              <div className="max-w-[820px] min-w-0">
                <p style={{ ...smallLabelStyle, color: 'var(--color-accent)' }}>{ui.step2}</p>
                <h2
                  className="text-balance"
                style={{
                  margin: '6px 0 0 0',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: 'clamp(28px, 3vw, 40px)',
                  lineHeight: '0.92',
                  color: 'var(--color-text-strong)',
                  textTransform: 'lowercase',
                }}
              >
                  <HoverJitterHeading text={getToolGroupLabel(activeGroup.id, language)} intensity={0.72} />
                </h2>
                <p
                  className="text-pretty xl:whitespace-nowrap"
                  style={{
                    margin: '7px 0 0 0',
                    fontFamily: 'var(--font-ui)',
                    fontFeatureSettings: 'var(--font-features)',
                    fontSize: '12px',
                    lineHeight: '17px',
                    letterSpacing: 'var(--type-tracking-normal)',
                    color: 'var(--color-text-soft)',
                    maxWidth: 'none',
                  }}
                >
                  {activeGroupOverview.intro}
                </p>
                <p
                  style={{
                    margin: '6px 0 0 0',
                    fontFamily: 'var(--font-ui)',
                    fontFeatureSettings: 'var(--font-features)',
                    fontSize: '11px',
                    lineHeight: '14px',
                    letterSpacing: 'var(--type-tracking-caption)',
                    color: 'var(--color-text-muted)',
                  }}
                >
                  {activeGroupOverview.bestFor}
                </p>
              </div>

              <div className="flex items-center gap-[8px] shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => onOpenTool(activeGroup.defaultTool)}
                  className="rounded-squircle-md px-[13px] py-[8px] shrink-0"
                  style={accentTagStyle}
                >
                  {activeGroupOverview.actionLabel}
                </button>
              </div>
            </div>

            <Tabs
              value={activeEntryPanel}
              onValueChange={(value) => setActiveEntryPanel(value as EntryPanel)}
              className="mt-[14px] flex min-h-0 flex-1 flex-col"
            >
              <div className="flex shrink-0 flex-col gap-[12px] xl:flex-row xl:items-center xl:justify-between">
                <TabsList
                  className="h-auto w-full max-w-[404px] rounded-squircle-xl p-[4px] xl:w-auto"
                  style={{
                    backgroundColor: 'var(--panel-soft-bg)',
                    border: '1px solid var(--surface-border-strong)',
                  }}
                >
                  {entryPanels.map((panel) => {
                    const isActive = activeEntryPanel === panel.id;

                    return (
                      <TabsTrigger
                        key={panel.id}
                        value={panel.id}
                        className="group relative h-auto min-h-[34px] rounded-squircle-lg px-[12px] py-[6px] text-[17px] font-medium leading-[18px] data-[state=active]:bg-transparent data-[state=active]:text-[var(--color-accent)]"
                        style={{
                          fontFamily: 'var(--font-ui)',
                          fontFeatureSettings: 'var(--font-features)',
                          letterSpacing: '-0.018em',
                          color: isActive ? 'var(--color-accent)' : 'var(--color-text-soft)',
                          WebkitTapHighlightColor: 'transparent',
                        }}
                      >
                        {!isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 z-0 rounded-squircle-lg opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                            style={{
                              backgroundColor: 'var(--panel-hover-bg)',
                              border: '1px solid var(--surface-border-soft)',
                            }}
                          />
                        )}
                        {isActive && (
                          <motion.span
                            layoutId="entry-panel-bubble"
                            className="absolute inset-0 z-0 rounded-squircle-lg"
                            style={{
                              backgroundColor: 'var(--accent-strong-bg)',
                              border: '1px solid var(--accent-strong-border)',
                            }}
                            transition={{ type: 'spring', stiffness: 360, damping: 32, mass: 0.75 }}
                          />
                        )}
                        <span className="relative z-10 whitespace-nowrap">{panel.label}</span>
                      </TabsTrigger>
                    );
                  })}
                </TabsList>

                <p style={{ ...smallLabelStyle, color: 'var(--color-text-faint)' }}>
                  {activeEntryPanel === 'tools'
                    ? ui.openMainTool
                    : activeEntryPanel === 'tasks'
                      ? (language === 'ru' ? '\u043d\u0430\u0447\u043d\u0438 \u0441 \u0442\u0438\u043f\u043e\u0432\u043e\u0439 \u0437\u0430\u0434\u0430\u0447\u0438' : 'start from a common action')
                      : (language === 'ru' ? '\u0438\u0441\u043f\u043e\u043b\u044c\u0437\u0443\u0439 \u0433\u043e\u0442\u043e\u0432\u044b\u0439 \u0444\u043e\u0440\u043c\u0430\u0442' : 'use a ready format')}
                </p>
              </div>

              <div className="mt-[12px] min-h-0 flex-1">
                <TabsContent value="tools">
                  <div className="flex flex-col">
                    {activeToolCatalog.map((entry) => renderToolLine(entry))}
                  </div>
                </TabsContent>

                <TabsContent value="tasks">
                  <div className="flex flex-col">
                    {activeQuickStarts.map((starter) => renderStarterLine(starter))}
                  </div>
                </TabsContent>

                <TabsContent value="formats">
                  <div className="flex flex-col">
                    {activeSceneTemplates.map((template) => renderTemplateLine(template))}
                  </div>
                </TabsContent>
              </div>
            </Tabs>
          </div>
        </div>
      );
    })()
  );

  const renderVariantThree = () => (
    <div className="h-full min-h-0 grid grid-cols-1 xl:grid-cols-[244px_minmax(0,1fr)] gap-[12px] overflow-hidden">
      <div className="rounded-squircle-lg px-[15px] py-[14px] min-h-0 flex flex-col overflow-hidden" style={panelStyle}>
        <div>
          <p style={{ ...smallLabelStyle, color: 'var(--color-accent)' }}>route corridor</p>
          <p
            style={{
              margin: '9px 0 0 0',
              fontFamily: 'var(--font-ui)',
              fontFeatureSettings: 'var(--font-features)',
              fontSize: '12px',
              lineHeight: '16px',
              letterSpacing: 'var(--type-tracking-normal)',
              color: 'var(--color-text-muted)',
            }}
          >
            A narrower entry: pick the lane from a vertical corridor, then move into the right-hand desk.
          </p>
        </div>

        <div className="mt-[16px] flex flex-col gap-[10px]">
          {laneGroups.map((group, index) => (
            <button
              key={`${group.id}-corridor`}
              type="button"
              onClick={() => onOpenTool(group.defaultTool)}
              className="text-left border-t pt-[8px] transition-colors duration-200 hover:opacity-100"
              style={{ borderColor: 'var(--surface-border-strong)' }}
            >
              <span style={{ ...smallLabelStyle, color: 'var(--color-text-faint)', fontVariantNumeric: 'tabular-nums' }}>
                0{index + 1}
              </span>
              <p
                style={{
                  margin: '5px 0 0 0',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: '30px',
                  lineHeight: '0.92',
                  color: group.id === 'raster' ? 'var(--color-accent)' : 'var(--color-text-strong)',
                  textTransform: 'lowercase',
                }}
              >
                {group.label}
              </p>
              <p
                style={{
                  margin: '4px 0 0 0',
                  fontFamily: 'var(--font-ui)',
                  fontFeatureSettings: 'var(--font-features)',
                  fontSize: '11px',
                  lineHeight: '14px',
                  letterSpacing: 'var(--type-tracking-normal)',
                  color: 'var(--color-text-muted)',
                  textTransform: 'lowercase',
                }}
              >
                {group.tools.join(' \u00b7 ')}
              </p>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="mt-auto rounded-squircle-md px-[12px] py-[9px] text-left"
          style={{ border: '1px solid var(--surface-border-strong)', backgroundColor: 'var(--panel-subtle-bg)' }}
        >
          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: '18px',
              lineHeight: '0.96',
              color: 'var(--color-text-strong)',
              textTransform: 'lowercase',
            }}
          >
            open palette
          </p>
          <p
            style={{
              margin: '4px 0 0 0',
              fontFamily: 'var(--font-ui)',
              fontFeatureSettings: 'var(--font-features)',
              fontSize: '11px',
              lineHeight: '14px',
              letterSpacing: 'var(--type-tracking-normal)',
              color: 'var(--color-text-muted)',
            }}
          >
            Search a tool, starter, or specific effect by name.
          </p>
        </button>
      </div>

      <div className="min-h-0 flex flex-col gap-[10px] overflow-hidden">
        <div className="max-w-[640px] min-w-0">
          <p style={{ ...smallLabelStyle, color: 'var(--color-accent)' }}>guided desk</p>
          <h1
            className="text-balance"
            style={{
              margin: '7px 0 0 0',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 'clamp(34px, 4vw, 54px)',
              lineHeight: '0.9',
              color: 'var(--color-text-strong)',
              textTransform: 'lowercase',
              maxWidth: '12ch',
            }}
          >
            <HoverJitterHeading text="start from a strong move, not an empty workspace" intensity={0.9} />
          </h1>
        </div>

        <div className="min-h-0 grid grid-cols-1 md:grid-cols-2 gap-[10px] overflow-hidden">
          <div className="rounded-squircle-lg px-[14px] py-[14px] min-h-0 overflow-hidden" style={panelStyle}>
            <p style={smallLabelStyle}>first move</p>
            <button
              type="button"
              onClick={() => onOpenQuickStart(leadStarter)}
              className="mt-[7px] w-full text-left border-t pt-[8px] transition-colors duration-200 hover:opacity-100"
              style={{ borderColor: 'var(--surface-border-strong)' }}
            >
              <p
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: '28px',
                  lineHeight: '0.92',
                  color: 'var(--color-text-strong)',
                  textTransform: 'lowercase',
                  maxWidth: '10ch',
                }}
              >
                {leadStarter.title}
              </p>
              <p
                style={{
                  margin: '8px 0 0 0',
                  fontFamily: 'var(--font-ui)',
                  fontFeatureSettings: 'var(--font-features)',
                  fontSize: '12px',
                  lineHeight: '15px',
                  letterSpacing: 'var(--type-tracking-normal)',
                  color: 'var(--color-text-muted)',
                }}
              >
                {leadStarter.note}
              </p>
            </button>
            <div className="mt-[10px] flex flex-col">
              {starterDeck.slice(1, 3).map((starter, index) => renderStarterLine(starter, index + 1))}
            </div>
          </div>

          <div className="rounded-squircle-lg px-[14px] py-[14px] min-h-0 overflow-hidden" style={panelStyle}>
            <p style={smallLabelStyle}>reference setup</p>
            <div className="mt-[6px] flex flex-col">
              {[featuredLook, galleryPrimary[1], gallerySecondary[0]].filter(Boolean).map((item) => renderGalleryLine(item))}
            </div>
          </div>

          <div className="rounded-squircle-lg px-[14px] py-[14px] min-h-0 overflow-hidden" style={panelStyle}>
            <p style={smallLabelStyle}>prepared frame</p>
            <div className="mt-[6px] flex flex-col">
              {sceneTemplates.slice(0, 2).map((template) => renderTemplateLine(template))}
            </div>
          </div>

          <div className="rounded-squircle-lg px-[14px] py-[14px] min-h-0 overflow-hidden" style={panelStyle}>
            <p style={smallLabelStyle}>what opens first</p>
            <div className="mt-[8px] grid grid-cols-1 gap-[10px]">
              {[
                ['result', 'Open a quick start when speed matters more than exploration.'],
                ['look', 'Use the gallery when you need the tone before the mechanics.'],
                ['format', 'Choose a scene template when the frame is already fixed.'],
              ].map(([title, note]) => (
                <div key={title} className="border-t pt-[8px]" style={{ borderColor: 'var(--surface-border-strong)' }}>
                  <p style={smallLabelStyle}>{title}</p>
                  <p
                    style={{
                      margin: '4px 0 0 0',
                      fontFamily: 'var(--font-ui)',
                      fontFeatureSettings: 'var(--font-features)',
                      fontSize: '11px',
                      lineHeight: '14px',
                      letterSpacing: 'var(--type-tracking-normal)',
                      color: 'var(--color-text-muted)',
                    }}
                  >
                    {note}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderVariantFour = () => (
    <div className="h-full min-h-0 flex flex-col gap-[12px] overflow-hidden">
      <div className="max-w-[760px] min-w-0">
        <p style={{ ...smallLabelStyle, color: 'var(--color-accent)' }}>editorial spread</p>
        <h1
          className="text-balance"
          style={{
            margin: '7px 0 0 0',
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 'clamp(36px, 4.25vw, 60px)',
            lineHeight: '0.9',
            color: 'var(--color-text-strong)',
            textTransform: 'lowercase',
            maxWidth: '13ch',
          }}
        >
          <HoverJitterHeading text="scan the routes like a contents page" intensity={0.88} />
        </h1>
      </div>

      <div className="rounded-squircle-lg px-[15px] py-[14px] overflow-hidden" style={panelStyle}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-[14px] items-end">
          {laneGroups.map((group) => (
            <button
              key={`${group.id}-spread`}
              type="button"
              onClick={() => onOpenTool(group.defaultTool)}
              className="text-left border-t pt-[9px] transition-colors duration-200 hover:opacity-100"
              style={{ borderColor: 'var(--surface-border-strong)' }}
            >
              <p style={smallLabelStyle}>{group.subtitle}</p>
              <p
                style={{
                  margin: '4px 0 0 0',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: '30px',
                  lineHeight: '0.92',
                  color: group.id === 'raster' ? 'var(--color-accent)' : 'var(--color-text-strong)',
                  textTransform: 'lowercase',
                }}
              >
                {group.label}
              </p>
              <p style={{ ...smallLabelStyle, marginTop: '5px', color: 'var(--color-text-faint)' }}>{group.tools.join(' \u00b7 ')}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 grid grid-cols-1 xl:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)] gap-[12px] overflow-hidden">
        <div className="rounded-squircle-lg px-[15px] py-[14px] min-h-0 overflow-hidden" style={panelStyle}>
          <p style={smallLabelStyle}>more looks</p>
          <div className="mt-[6px] flex flex-col">
            {[featuredLook, ...galleryPrimary.slice(1), gallerySecondary[0]].filter(Boolean).slice(0, 4).map((item) => renderGalleryLine(item))}
          </div>
        </div>

        <div className="rounded-squircle-lg px-[15px] py-[14px] min-h-0 overflow-hidden" style={panelStyle}>
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] gap-[18px] h-full">
            <div className="min-h-0">
              <p style={smallLabelStyle}>quick starts</p>
              <div className="mt-[6px] flex flex-col">
                {starterDeck.slice(0, 3).map((starter, index) => renderStarterLine(starter, index))}
              </div>
            </div>

            <div className="min-h-0 flex flex-col">
              <div>
                <p style={smallLabelStyle}>scene templates</p>
                <div className="mt-[6px] flex flex-col">
                  {sceneTemplates.slice(0, 3).map((template) => renderTemplateLine(template))}
                </div>
              </div>

              <div className="mt-auto border-t pt-[8px] flex items-center justify-between gap-[12px]" style={{ borderColor: 'var(--surface-border-strong)' }}>
                <div>
                  <p style={smallLabelStyle}>recommended starter</p>
                  <p
                    style={{
                      margin: '4px 0 0 0',
                      fontFamily: 'var(--font-display)',
                      fontWeight: 600,
                      fontSize: '20px',
                      lineHeight: '0.96',
                      color: 'var(--color-text-strong)',
                      textTransform: 'lowercase',
                    }}
                  >
                    {leadStarter.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenCommandPalette}
                  className="rounded-squircle-sm px-[9px] py-[6px] shrink-0"
                  style={accentTagStyle}
                >
                  command palette
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderActiveVariant = () => {
    switch (activeVariant) {
      case 1:
        return renderVariantOne();
      case 2:
        return renderVariantTwo();
      default:
        return renderVariantTwo();
    }
  };

  return (
    <div className="absolute inset-0 flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto pb-[10px]">
        <section
          className="rounded-squircle-xl p-[24px] md:p-[28px] flex min-h-full flex-col"
          style={{
            border: '1px solid var(--surface-border-strong)',
            backgroundColor: 'var(--surface-elevated-bg)',
            boxShadow: 'inset 0 1px 0 var(--panel-subtle-bg)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeVariant}
              className="flex min-h-full flex-1 flex-col"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              {renderActiveVariant()}
            </motion.div>
          </AnimatePresence>
        </section>
      </div>

      <div className="shrink-0 -mt-px">
        <div
          className="relative rounded-squircle-xl overflow-hidden px-[16px] py-[11px]"
          style={{
            backgroundColor: 'var(--surface-elevated-bg)',
            border: '1px solid var(--surface-border-strong)',
            boxShadow: 'inset 0 1px 0 var(--panel-subtle-bg)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div className="flex flex-wrap items-center gap-y-[6px] sm:gap-x-[4px]">
            <div
              className="inline-flex items-center rounded-squircle-lg px-[10px] py-[10px]"
              style={{ color: 'var(--color-text-faint)' }}
            >
              <span style={{ ...smallLabelStyle, margin: 0 }}>program shortcuts</span>
            </div>

            <div
              aria-hidden="true"
              className="hidden sm:block h-[18px] w-px shrink-0"
              style={{ backgroundColor: 'var(--surface-border-strong)' }}
            />

            <div className="flex flex-wrap items-center gap-[4px]">
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="group relative inline-flex min-w-0 items-center gap-[10px] rounded-squircle-lg px-[14px] py-[10px] text-left"
                style={{
                  border: '1px solid transparent',
                  backgroundColor: 'transparent',
                }}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-squircle-lg opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                  style={{
                    border: '1px solid var(--surface-border-strong)',
                    backgroundColor: 'var(--panel-subtle-bg)',
                  }}
                />
                <span
                  className="relative z-10 whitespace-nowrap transition-colors duration-150 group-hover:text-[var(--color-accent)]"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 600,
                    fontSize: '18px',
                    lineHeight: '18px',
                    color: 'var(--color-text-strong)',
                    textTransform: 'lowercase',
                  }}
                >
                  {primaryShortcut.label}
                </span>
                <div className="relative z-10 flex shrink-0 flex-wrap items-center gap-[4px]">
                  {primaryShortcut.keys.map((key) => (
                    <span
                      key={`${primaryShortcut.id}-${key}`}
                      className="ui-kbd px-[7px] py-[3px]"
                      style={{ fontSize: '11px', lineHeight: '12px', opacity: 0.92 }}
                    >
                      {key}
                    </span>
                  ))}
                </div>
              </button>

              {supportingShortcuts.map((shortcut) => (
                <div key={shortcut.id} className="contents">
                  <div
                    aria-hidden="true"
                    className="hidden sm:block h-[18px] w-px shrink-0"
                    style={{ backgroundColor: 'var(--surface-border-strong)' }}
                  />
                  <div
                    className="group relative inline-flex items-center gap-[10px] rounded-squircle-lg px-[12px] py-[10px]"
                    style={{
                      border: '1px solid transparent',
                      backgroundColor: 'transparent',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-squircle-lg opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                      style={{
                        border: '1px solid var(--surface-border-strong)',
                        backgroundColor: 'var(--panel-subtle-bg)',
                      }}
                    />
                    <span
                      className="relative z-10 whitespace-nowrap transition-colors duration-150 group-hover:text-[var(--color-accent)]"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 600,
                        fontSize: '18px',
                        lineHeight: '18px',
                        color: 'var(--color-text-strong)',
                        textTransform: 'lowercase',
                      }}
                    >
                      {shortcut.label}
                    </span>
                    <div className="relative z-10 flex shrink-0 flex-wrap items-center gap-[4px]">
                      {shortcut.keys.map((key) => (
                        <span
                          key={`${shortcut.id}-${key}`}
                          className="ui-kbd px-[7px] py-[3px]"
                          style={{ fontSize: '11px', lineHeight: '12px', opacity: 0.92 }}
                        >
                          {key}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
