import { memo, useEffect, useMemo, useState } from 'react';
import { Grid3x3, Minus, Plus, RotateCcw } from 'lucide-react';

import {
  DEFAULT_CANVAS_GUIDE_SETTINGS,
  getCanvasGuideSettings,
  hasCanvasGuideAssist,
  subscribeCanvasGuideSettings,
  updateCanvasGuideSettings,
  type CanvasGuideMode,
  type CanvasGuideSettings,
} from '../../lib/canvas-guides';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

type CanvasGuideControlsProps = {
  accentColor: string;
  fontFamily: string;
  fontFeatureSettings: string;
  mode?: CanvasGuideMode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
};

type ToggleKey = 'grid' | 'safe' | 'baseline' | 'snap';

const toggleItems: ReadonlyArray<{ key: ToggleKey; label: string; modes: CanvasGuideMode[] }> = [
  { key: 'grid', label: 'grid', modes: ['image', 'type'] },
  { key: 'safe', label: 'safe', modes: ['image', 'type'] },
  { key: 'baseline', label: 'baseline', modes: ['type'] },
  { key: 'snap', label: 'snap', modes: ['image', 'type'] },
];

const imagePresets: ReadonlyArray<{ label: string; patch: Partial<CanvasGuideSettings> }> = [
  { label: 'thirds', patch: { grid: true, columns: 3, rows: 3, safe: false } },
  { label: 'poster', patch: { grid: true, safe: true, columns: 8, rows: 10, safeInset: 0.06, titleInset: 0.12 } },
  { label: 'frame', patch: { grid: true, safe: true, columns: 12, rows: 12, safeInset: 0.08, titleInset: 0.14 } },
];

const typePresets: ReadonlyArray<{ label: string; patch: Partial<CanvasGuideSettings> }> = [
  { label: 'editorial', patch: { grid: true, safe: true, baseline: true, columns: 12, rows: 12, safeInset: 0.05, titleInset: 0.14, baselineStep: 20 } },
  { label: 'poster', patch: { grid: true, safe: true, baseline: false, columns: 8, rows: 10, safeInset: 0.06, titleInset: 0.12 } },
  { label: 'screen', patch: { grid: true, safe: true, baseline: false, columns: 6, rows: 8, safeInset: 0.08, titleInset: 0.14 } },
];

const buttonBaseStyle = {
  backgroundColor: 'var(--panel-shell-strong-bg)',
  border: '1px solid var(--surface-border-soft)',
  color: 'var(--color-text-strong)',
  transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
} as const;

function StepField({
  label,
  value,
  onIncrement,
  onDecrement,
  fontFamily,
  fontFeatureSettings,
}: {
  label: string;
  value: string;
  onIncrement: () => void;
  onDecrement: () => void;
  fontFamily: string;
  fontFeatureSettings: string;
}) {
  return (
    <div
      className="flex items-center justify-between gap-[10px] rounded-squircle-md px-[10px] py-[8px]"
      style={{
        backgroundColor: 'var(--panel-soft-bg)',
        border: '1px solid var(--surface-border-soft)',
      }}
    >
      <div className="flex flex-col gap-[2px]">
        <span
          style={{
            fontFamily,
            fontFeatureSettings,
            fontSize: '11px',
            lineHeight: '13px',
            letterSpacing: 'var(--type-tracking-caption)',
            color: 'var(--color-text-faint)',
            textTransform: 'lowercase',
          }}
        >
          {label}
        </span>
        <span
          style={{
            fontFamily,
            fontFeatureSettings,
            fontSize: '13px',
            lineHeight: '16px',
            color: 'var(--color-text-strong)',
          }}
        >
          {value}
        </span>
      </div>
      <div className="flex items-center gap-[4px]">
        {[
          { key: 'minus', icon: Minus, onClick: onDecrement, label: `Decrease ${label}` },
          { key: 'plus', icon: Plus, onClick: onIncrement, label: `Increase ${label}` },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            className="flex h-[28px] w-[28px] items-center justify-center rounded-squircle-sm"
            style={buttonBaseStyle}
            aria-label={item.label}
          >
            <item.icon className="h-[14px] w-[14px]" />
          </button>
        ))}
      </div>
    </div>
  );
}

export const CanvasGuideControls = memo(function CanvasGuideControls({
  accentColor,
  fontFamily,
  fontFeatureSettings,
  mode = 'image',
  side = 'right',
  align = 'start',
}: CanvasGuideControlsProps) {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(() => getCanvasGuideSettings());

  useEffect(() => subscribeCanvasGuideSettings(() => setSettings(getCanvasGuideSettings())), []);

  const active = open || hasCanvasGuideAssist(settings, mode);
  const presets = useMemo(() => (mode === 'type' ? typePresets : imagePresets), [mode]);

  const toggle = (key: ToggleKey) => {
    updateCanvasGuideSettings({ [key]: !settings[key] } as Partial<CanvasGuideSettings>);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-[31px] w-[31px] items-center justify-center rounded-squircle-sm"
          style={{
            ...buttonBaseStyle,
            border: active ? '1px solid var(--accent-soft-border)' : buttonBaseStyle.border,
            color: active ? 'var(--color-accent)' : buttonBaseStyle.color,
            backgroundColor: active ? 'var(--accent-soft-bg)' : buttonBaseStyle.backgroundColor,
          }}
          aria-label="Layout guides"
          title="Layout guides"
        >
          <Grid3x3 className="h-[15px] w-[15px]" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align={align}
        sideOffset={12}
        className="w-[304px] rounded-squircle-xl border p-[12px] shadow-xl"
        style={{
          backgroundColor: 'var(--panel-shell-bg)',
          borderColor: 'var(--surface-border-strong)',
          boxShadow: 'var(--shadow-elevated)',
          backdropFilter: 'var(--surface-elevated-filter)',
          WebkitBackdropFilter: 'var(--surface-elevated-filter)',
        }}
      >
        <div className="flex flex-col gap-[12px]">
          <div className="flex items-start justify-between gap-[12px]">
            <div className="flex flex-col gap-[3px]">
              <span
                style={{
                  fontFamily,
                  fontFeatureSettings,
                  fontSize: '11px',
                  lineHeight: '13px',
                  letterSpacing: 'var(--type-tracking-caption)',
                  color: 'var(--color-text-faint)',
                  textTransform: 'lowercase',
                }}
              >
                layout
              </span>
              <span
                style={{
                  fontFamily,
                  fontFeatureSettings,
                  fontSize: '16px',
                  lineHeight: '18px',
                  color: 'var(--color-text-strong)',
                }}
              >
                {mode === 'type' ? 'type guides' : 'image guides'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => updateCanvasGuideSettings(DEFAULT_CANVAS_GUIDE_SETTINGS)}
              className="flex h-[32px] items-center gap-[6px] rounded-squircle-md px-[10px]"
              style={{
                ...buttonBaseStyle,
                color: 'var(--color-accent)',
                border: '1px solid var(--accent-soft-border)',
              }}
            >
              <RotateCcw className="h-[14px] w-[14px]" />
              <span
                style={{
                  fontFamily,
                  fontFeatureSettings,
                  fontSize: '12px',
                  lineHeight: '14px',
                }}
              >
                reset
              </span>
            </button>
          </div>

          <div className="flex flex-wrap gap-[6px]">
            {toggleItems
              .filter((item) => item.modes.includes(mode))
              .map((item) => {
                const isActive = settings[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggle(item.key)}
                    aria-pressed={isActive}
                    className="rounded-squircle-md px-[10px] py-[7px]"
                    style={{
                      backgroundColor: isActive ? 'var(--accent-soft-bg)' : 'var(--panel-soft-bg)',
                      border: isActive ? '1px solid var(--accent-soft-border)' : '1px solid var(--surface-border-soft)',
                      color: isActive ? 'var(--color-accent)' : 'var(--color-text-soft)',
                      fontFamily,
                      fontFeatureSettings,
                      fontSize: '12px',
                      lineHeight: '14px',
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
          </div>

          <div className="flex flex-wrap gap-[6px]">
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => updateCanvasGuideSettings(preset.patch)}
                className="rounded-squircle-md px-[9px] py-[6px]"
                style={{
                  backgroundColor: `color-mix(in oklab, ${accentColor} 10%, var(--panel-soft-bg))`,
                  border: `1px solid color-mix(in oklab, ${accentColor} 22%, var(--surface-border-soft))`,
                  color: 'var(--color-text-soft)',
                  fontFamily,
                  fontFeatureSettings,
                  fontSize: '11px',
                  lineHeight: '13px',
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-[8px]">
            <StepField
              label="columns"
              value={`${settings.columns}`}
              onDecrement={() => updateCanvasGuideSettings({ columns: settings.columns - 1 })}
              onIncrement={() => updateCanvasGuideSettings({ columns: settings.columns + 1 })}
              fontFamily={fontFamily}
              fontFeatureSettings={fontFeatureSettings}
            />
            <StepField
              label="rows"
              value={`${settings.rows}`}
              onDecrement={() => updateCanvasGuideSettings({ rows: settings.rows - 1 })}
              onIncrement={() => updateCanvasGuideSettings({ rows: settings.rows + 1 })}
              fontFamily={fontFamily}
              fontFeatureSettings={fontFeatureSettings}
            />
            <StepField
              label="safe zone"
              value={`${Math.round(settings.safeInset * 100)}%`}
              onDecrement={() => updateCanvasGuideSettings({ safeInset: settings.safeInset - 0.01 })}
              onIncrement={() => updateCanvasGuideSettings({ safeInset: settings.safeInset + 0.01 })}
              fontFamily={fontFamily}
              fontFeatureSettings={fontFeatureSettings}
            />
            <StepField
              label="title zone"
              value={`${Math.round(settings.titleInset * 100)}%`}
              onDecrement={() => updateCanvasGuideSettings({ titleInset: settings.titleInset - 0.01 })}
              onIncrement={() => updateCanvasGuideSettings({ titleInset: settings.titleInset + 0.01 })}
              fontFamily={fontFamily}
              fontFeatureSettings={fontFeatureSettings}
            />
            {mode === 'type' && (
              <StepField
                label="baseline"
                value={`${settings.baselineStep}px`}
                onDecrement={() => updateCanvasGuideSettings({ baselineStep: settings.baselineStep - 2 })}
                onIncrement={() => updateCanvasGuideSettings({ baselineStep: settings.baselineStep + 2 })}
                fontFamily={fontFamily}
                fontFeatureSettings={fontFeatureSettings}
              />
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
});
