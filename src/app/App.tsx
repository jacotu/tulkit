import { useState, useEffect, lazy, Suspense, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { Check, ChevronUp, Expand, PanelRightClose } from 'lucide-react';
import type { BlurEffect, WarpEffect, ColorEffect } from './lib/effect-catalog';
import { useStoredPresets } from './lib/preset-storage';
import { NavItem, SubItem } from './components/navigation/SidebarButtons';
import { Popover, PopoverContent, PopoverTrigger } from './components/ui/popover';
import { TOOL_IDS, type NonNullTool, type Page, type Tool } from './lib/app-types';
import tulkitInkLogo from '../assets/tulkitv2.svg';
import { ToolsLandingPage } from './components/ToolsLandingPage';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { readSharedPresetFromUrl, type SharedPresetPayload } from './lib/preset-share';
import {
  clearSessionRestore,
  readSessionRestore,
  writeSessionRestore,
  type RestorableTool,
  type SessionRestorePayload,
} from './lib/session-restore';
import {
  ACCENT_PRESETS,
  DESIGNER_QUICK_STARTS,
  SCENE_TEMPLATES,
  TOOL_GALLERY_ITEMS,
  type AccentPreset,
  type AccentPresetId,
} from './lib/app-config';
import {
  ARCHIVE_FACETS,
  TOOL_GROUPS,
  type ArchiveFacet,
  resolveGroupFromTool,
} from './lib/tool-groups';
import {
  UI_COPY,
  getAccentPresetLabel,
  getArchiveFacetLabel,
  getPageLabel,
  getToolGroupLabel,
  type UILanguage,
} from './lib/ui-copy';

type InitialEffect = { blur?: BlurEffect; warp?: WarpEffect; color?: ColorEffect } | null;
type UIThemeId = 'dark' | 'light';

const UI_THEME_STORAGE_KEY = 'tulkit-ui-theme';
const UI_LANGUAGE_STORAGE_KEY = 'tulkit-ui-language';
const THEME_DEFAULT_ACCENT: Record<UIThemeId, AccentPresetId> = {
  dark: 'cyan',
  light: 'indigo',
};
const LIGHT_THEME_ACCENT_MAP: Record<AccentPresetId, Pick<AccentPreset, 'lightness' | 'chroma'> & Partial<Pick<AccentPreset, 'hue'>>> = {
  mint: { lightness: 0.556, chroma: 0.116, hue: 164.62 },
  yellow: { lightness: 0.592, chroma: 0.112, hue: 103 },
  blue: { lightness: 0.598, chroma: 0.154, hue: 259 },
  indigo: { lightness: 0.582, chroma: 0.148, hue: 275 },
  cyan: { lightness: 0.63, chroma: 0.094, hue: 195.38 },
  orange: { lightness: 0.598, chroma: 0.118, hue: 54 },
};

const resolveAccentForTheme = (preset: AccentPreset, theme: UIThemeId): AccentPreset => {
  if (theme === 'dark') return preset;
  const override = LIGHT_THEME_ACCENT_MAP[preset.id];
  return {
    ...preset,
    lightness: override.lightness,
    chroma: override.chroma,
    hue: override.hue ?? preset.hue,
  };
};

const formatAccentColor = (preset: AccentPreset, theme: UIThemeId, alpha = 1) => {
  const themedPreset = resolveAccentForTheme(preset, theme);
  return alpha >= 1
    ? `oklch(${themedPreset.lightness} ${themedPreset.chroma} ${themedPreset.hue})`
    : `oklch(${themedPreset.lightness} ${themedPreset.chroma} ${themedPreset.hue} / ${alpha})`;
};

const ACRYLIC_TO_VISUAL_X_HEIGHT_RATIO = 270 / 310;
const ACRYLIC_TEXT_SCALE = Number((1 - (1 - ACRYLIC_TO_VISUAL_X_HEIGHT_RATIO) * 0.38).toFixed(3));
const ACRYLIC_PANEL_SCALE = Number((1 - (1 - ACRYLIC_TO_VISUAL_X_HEIGHT_RATIO) * 0.54).toFixed(3));
const ACRYLIC_SIDEBAR_DISPLAY_SCALE = Number((1 - (1 - ACRYLIC_TO_VISUAL_X_HEIGHT_RATIO) * 0.24).toFixed(3));
const ACRYLIC_SIDEBAR_UI_SCALE = Number((1 - (1 - ACRYLIC_TO_VISUAL_X_HEIGHT_RATIO) * 0.62).toFixed(3));

const ArchivePage = lazy(() => import('./components/ArchivePage').then((module) => ({ default: module.ArchivePage })));
const IdeasPage = lazy(() => import('./components/IdeasPage').then((module) => ({ default: module.IdeasPage })));
const BlurTool = lazy(() => import('./components/BlurTool').then((module) => ({ default: module.BlurTool })));
const WarpTool = lazy(() => import('./components/WarpTool').then((module) => ({ default: module.WarpTool })));
const ColorTool = lazy(() => import('./components/ColorTool').then((module) => ({ default: module.ColorTool })));
const KineticTool = lazy(() => import('./components/KineticTool').then((module) => ({ default: module.KineticTool })));
const FieldTool = lazy(() => import('./components/FieldTool').then((module) => ({ default: module.FieldTool })));
const GlyphTool = lazy(() => import('./components/GlyphTool').then((module) => ({ default: module.GlyphTool })));

function LazyToolFallback({ language }: { language: UILanguage }) {
  const [progress, setProgress] = useState(8);

  useEffect(() => {
    let frame = 0;
    let active = true;

    const tick = () => {
      if (!active) return;
      setProgress((current) => {
        if (current >= 94) return current;
        const remaining = 94 - current;
        return current + Math.max(0.45, remaining * 0.08);
      });
      frame = window.requestAnimationFrame(tick);
    };

    frame = window.requestAnimationFrame(tick);
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const rounded = Math.min(94, Math.round(progress));
  const loadingLabels = UI_COPY[language].app.loadingLabels;
  const label = rounded < 30 ? loadingLabels[0] : rounded < 70 ? loadingLabels[1] : loadingLabels[2];

  return (
    <div
      className="absolute inset-0 flex items-center justify-center rounded-squircle-xl"
      style={{
        backgroundColor: 'var(--color-panel-bg)',
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
      }}
    >
      <div
        className="w-[320px] rounded-squircle-lg px-[16px] py-[14px] space-y-[10px]"
        style={{
          border: '1px solid var(--surface-border-strong)',
          backgroundColor: 'var(--panel-soft-bg)',
        }}
      >
        <div className="flex items-end justify-between gap-[12px]">
          <div>
            <div
              style={{
                fontFamily: 'var(--font-ui)',
                fontFeatureSettings: 'var(--font-features)',
                fontSize: '12px',
                lineHeight: '15px',
              color: 'var(--color-text-muted)',
            }}
          >
              {UI_COPY[language].app.loading}
            </div>
            <div
              style={{
                fontFamily: "'Visual', sans-serif",
                fontSize: '20px',
                lineHeight: 1,
                fontWeight: 600,
                color: 'var(--color-accent)',
              }}
            >
              {label}
            </div>
          </div>
          <div
            className="tabular-nums"
            style={{
              fontFamily: 'var(--font-ui)',
              fontFeatureSettings: 'var(--font-features)',
              fontSize: '13px',
              lineHeight: '16px',
              color: 'var(--color-text-soft)',
            }}
          >
            {rounded}%
          </div>
        </div>
        <div className="h-[4px] rounded-full overflow-hidden" style={{ backgroundColor: 'var(--panel-hover-strong-bg)' }}>
          <div
            className="h-full rounded-full transition-[width] duration-200"
            style={{
              width: `${rounded}%`,
              backgroundColor: 'var(--color-accent)',
            }}
          />
        </div>
        <div
          style={{
            fontFamily: 'var(--font-ui)',
            fontFeatureSettings: 'var(--font-features)',
            fontSize: '12px',
            lineHeight: '15px',
            color: 'var(--color-text-muted)',
          }}
        >
          {UI_COPY[language].app.loadingNote}
        </div>
      </div>
    </div>
  );
}
const FlowTool = lazy(() => import('./components/FlowTool').then((module) => ({ default: module.FlowTool })));
const NovaTool = lazy(() => import('./components/NovaTool').then((module) => ({ default: module.NovaTool })));
const ThreadTool = lazy(() => import('./components/ThreadTool').then((module) => ({ default: module.ThreadTool })));
const FormTool = lazy(() => import('./components/FormTool').then((module) => ({ default: module.FormTool })));
const CommandPalette = lazy(() => import('./components/CommandPalette').then((module) => ({ default: module.CommandPalette })));
const SonnerToaster = lazy(() => import('sonner').then((module) => ({ default: module.Toaster })));

const RESTORABLE_TOOL_LABELS: Record<RestorableTool, string> = {
  blur: 'Blur',
  warp: 'Warp',
  color: 'Color',
};

const formatRestoreTimestamp = (savedAt: number, language: UILanguage) => {
  const savedDate = new Date(savedAt);
  const sameDay = savedDate.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : undefined, sameDay
    ? { hour: 'numeric', minute: '2-digit' }
    : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(savedDate);
};

export default function App() {
  const [currentPage, setCurrentPage] = useState<Page>('tools');
  const [activeTool, setActiveTool] = useState<Tool>(null);
  const [activeItem, setActiveItem] = useState<string | null>(null);
  const [activeArchiveFilter, setActiveArchiveFilter] = useState<'all' | ArchiveFacet>('all');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [toasterReady, setToasterReady] = useState(false);
  const [initialEffect, setInitialEffect] = useState<InitialEffect>(null);
  const [uiTheme, setUiTheme] = useState<UIThemeId>(() => {
    if (typeof window === 'undefined') return 'dark';
    const savedTheme = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    return savedTheme === 'light' ? 'light' : 'dark';
  });
  const [uiLanguage, setUiLanguage] = useState<UILanguage>(() => {
    if (typeof window === 'undefined') return 'ru';
    const savedLanguage = window.localStorage.getItem(UI_LANGUAGE_STORAGE_KEY);
    return savedLanguage === 'en' ? 'en' : 'ru';
  });
  const [selectedAccentPreset, setSelectedAccentPreset] = useState<AccentPresetId>(() => {
    if (typeof window === 'undefined') return THEME_DEFAULT_ACCENT.dark;
    const savedTheme = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    return savedTheme === 'light' ? THEME_DEFAULT_ACCENT.light : THEME_DEFAULT_ACCENT.dark;
  });
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [previewOnly, setPreviewOnly] = useState(false);
  const [previewOnlyButtonVisible, setPreviewOnlyButtonVisible] = useState(false);
  const [accentMenuOpen, setAccentMenuOpen] = useState(false);
  const [sharedPresetPayload, setSharedPresetPayload] = useState<SharedPresetPayload | null>(null);
  const [sessionRestorePrompt, setSessionRestorePrompt] = useState<SessionRestorePayload | null>(null);
  const [pendingSessionRestore, setPendingSessionRestore] = useState<SessionRestorePayload | null>(null);
  const [, setRecentTools] = useStoredPresets('recentTools');
  const mainContentRef = useRef<HTMLDivElement>(null);
  const previewTransitionTimersRef = useRef<{ enterButton: number | null; exitPanels: number | null }>({
    enterButton: null,
    exitPanels: null,
  });
  const activeAccentPreset = ACCENT_PRESETS.find((preset) => preset.id === selectedAccentPreset) ?? ACCENT_PRESETS[0];
  const isLightTheme = uiTheme === 'light';
  const effectiveAccent = resolveAccentForTheme(activeAccentPreset, uiTheme);
  const uiAccentHue = effectiveAccent.hue;
  const ui = UI_COPY[uiLanguage];
  const activeAccentLabel = getAccentPresetLabel(activeAccentPreset.id, activeAccentPreset.label, uiLanguage);

  const clearPreviewTransitionTimers = useCallback(() => {
    const timers = previewTransitionTimersRef.current;
    if (timers.enterButton != null) {
      window.clearTimeout(timers.enterButton);
      timers.enterButton = null;
    }
    if (timers.exitPanels != null) {
      window.clearTimeout(timers.exitPanels);
      timers.exitPanels = null;
    }
  }, []);

  const enterPreviewOnly = useCallback(() => {
    clearPreviewTransitionTimers();
    setPreviewOnlyButtonVisible(false);
    setPreviewOnly(true);
    previewTransitionTimersRef.current.enterButton = window.setTimeout(() => {
      setPreviewOnlyButtonVisible(true);
      previewTransitionTimersRef.current.enterButton = null;
    }, 180);
  }, [clearPreviewTransitionTimers]);

  const exitPreviewOnly = useCallback(() => {
    clearPreviewTransitionTimers();
    setPreviewOnlyButtonVisible(false);
    previewTransitionTimersRef.current.exitPanels = window.setTimeout(() => {
      setPreviewOnly(false);
      previewTransitionTimersRef.current.exitPanels = null;
    }, 140);
  }, [clearPreviewTransitionTimers]);

  const togglePreviewOnly = useCallback(() => {
    if (previewOnly) {
      exitPreviewOnly();
      return;
    }
    enterPreviewOnly();
  }, [previewOnly, enterPreviewOnly, exitPreviewOnly]);

  const navigateToPage = (page: Page) => {
    setCurrentPage(page);
    setActiveTool(null);
    setActiveItem(null);
  };

  const activateTool = (tool: NonNullTool, effectId?: BlurEffect | WarpEffect | ColorEffect) => {
    navigateToPage('tools');
    setActiveTool(tool);

    if (effectId != null) {
      if (tool === 'blur') setInitialEffect({ blur: effectId as BlurEffect });
      else if (tool === 'warp') setInitialEffect({ warp: effectId as WarpEffect });
      else if (tool === 'color') setInitialEffect({ color: effectId as ColorEffect });
      else setInitialEffect(null);
    } else {
      setInitialEffect(null);
    }
  };

  useEffect(() => {
    if (!activeTool) return;
    setRecentTools((prev: unknown) => {
      const normalized = (Array.isArray(prev) ? prev : [])
        .filter((value): value is NonNullTool => typeof value === 'string' && TOOL_IDS.includes(value as NonNullTool));
      return [activeTool, ...normalized.filter((value) => value !== activeTool)].slice(0, 6);
    });
  }, [activeTool, setRecentTools]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => setPrefersReducedMotion(mediaQuery.matches);
    syncPreference();

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', syncPreference);
      return () => mediaQuery.removeEventListener('change', syncPreference);
    }

    mediaQuery.addListener(syncPreference);
    return () => mediaQuery.removeListener(syncPreference);
  }, []);

  useEffect(() => {
    setSessionRestorePrompt(readSessionRestore());
  }, []);

  // Global tool shortcuts: play/pause, effect step, export, copy, preview-only mode.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!activeTool) return;
      if (focusIsTyping()) return;
      const withMod = e.metaKey || e.ctrlKey;

      if (!withMod && !e.shiftKey && !e.altKey && e.key === ' ') {
        if (clickButtonByLabel(/\b(play|pause)\b/i)) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      if (!withMod && !e.shiftKey && !e.altKey && e.key === 'ArrowRight') {
        if (clickEffectByStep(1)) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      if (!withMod && !e.shiftKey && !e.altKey && e.key === 'ArrowLeft') {
        if (clickEffectByStep(-1)) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      if (withMod && (e.key === 'e' || e.key === 'E')) {
        if (clickButtonByLabel(/\bexport\b/i)) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      if (withMod && e.shiftKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        e.stopPropagation();
        copyActiveFrameToClipboard().catch(() => {
          toast(ui.app.copyFailed, { description: ui.app.copyFailedBody });
        });
        return;
      }
      if (!withMod && !e.shiftKey && !e.altKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        e.stopPropagation();
        togglePreviewOnly();
        return;
      }
      if (previewOnly && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        exitPreviewOnly();
      }
    };

    const doc = document;
    doc.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => doc.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [activeTool, exitPreviewOnly, previewOnly, togglePreviewOnly, ui.app.copyFailed, ui.app.copyFailedBody]);

  useEffect(() => {
    return () => {
      clearPreviewTransitionTimers();
    };
  }, [clearPreviewTransitionTimers]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let cancelled = false;
    const onIdle = () => {
      if (!cancelled) setToasterReady(true);
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };

    if (typeof idleWindow.requestIdleCallback === 'function') {
      const idleHandle = idleWindow.requestIdleCallback(onIdle, { timeout: 1800 });
      return () => {
        cancelled = true;
        idleWindow.cancelIdleCallback?.(idleHandle);
      };
    }

    const timeout = window.setTimeout(onIdle, 850);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, []);

  // Shared preset URL: open tool and preload the same effect/settings.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const applySharedPresetFromLocation = () => {
      const payload = readSharedPresetFromUrl(window.location.href);
      if (!payload) return;
      setCurrentPage('tools');
      setActiveTool(payload.tool);
      setInitialEffect(null);
      setSharedPresetPayload(payload);
    };

    applySharedPresetFromLocation();
    window.addEventListener('popstate', applySharedPresetFromLocation);
    return () => window.removeEventListener('popstate', applySharedPresetFromLocation);
  }, []);

  const clearSharedPresetForTool = (tool: 'blur' | 'warp' | 'color') => {
    setSharedPresetPayload((current) => {
      if (!current || current.tool !== tool) return current;
      return null;
    });
  };

  const clearPendingSessionRestoreForTool = (tool: RestorableTool) => {
    clearSessionRestore();
    setPendingSessionRestore((current) => {
      if (!current || current.tool !== tool) return current;
      return null;
    });
  };

  const persistSessionRestore = useCallback((tool: RestorableTool, data: Record<string, unknown>) => {
    writeSessionRestore({
      v: 1,
      tool,
      savedAt: Date.now(),
      data,
    });
  }, []);

  const dismissSessionRestorePrompt = useCallback(() => {
    clearSessionRestore();
    setSessionRestorePrompt(null);
  }, []);

  const restoreLastSession = useCallback(() => {
    if (!sessionRestorePrompt) return;
    navigateToPage('tools');
    setInitialEffect(null);
    setSharedPresetPayload(null);
    setPendingSessionRestore(sessionRestorePrompt);
    setActiveTool(sessionRestorePrompt.tool);
    setSessionRestorePrompt(null);
  }, [sessionRestorePrompt]);

  // Cmd/Ctrl+T or Cmd/Ctrl+K \u2014 open command palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingTarget = !!target && (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      );
      if (isTypingTarget) return;
      const withMod = e.metaKey || e.ctrlKey;
      const isOpenPaletteHotkey = withMod && (
        e.key === 't' || e.key === 'T' || e.code === 'KeyT' ||
        e.key === 'k' || e.key === 'K' || e.code === 'KeyK'
      );
      if (!isOpenPaletteHotkey) return;
      e.preventDefault();
      e.stopPropagation();
      setCommandPaletteOpen(true);
    };
    const doc = document;
    doc.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => doc.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.uiTheme = uiTheme;
    root.style.colorScheme = uiTheme;
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, uiTheme);
  }, [uiTheme]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = uiLanguage === 'ru' ? 'ru' : 'en';
    root.dataset.uiLanguage = uiLanguage;
    window.localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, uiLanguage);
  }, [uiLanguage]);

  // Runtime accent hue control for UI tokens
  useEffect(() => {
    document.documentElement.style.setProperty('--ui-accent-hue', uiAccentHue.toFixed(2));
    document.documentElement.style.setProperty('--ui-accent-l', effectiveAccent.lightness.toFixed(4));
    document.documentElement.style.setProperty('--ui-accent-c', effectiveAccent.chroma.toFixed(4));
  }, [uiAccentHue, effectiveAccent.lightness, effectiveAccent.chroma]);

  useEffect(() => {
    const root = document.documentElement;
    const interStack = "'Inter', 'Inter var', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

    if (uiLanguage === 'ru') {
      root.style.setProperty('--font-main', interStack);
      root.style.setProperty('--font-body', interStack);
      root.style.setProperty('--font-ui', interStack);
      root.style.setProperty('--font-display', interStack);
      root.style.setProperty('--font-features', "'liga' on, 'kern' on, 'calt' on");
      root.style.setProperty('--type-tracking-tight', '-0.014em');
      root.style.setProperty('--type-tracking-display', '-0.02em');
      root.style.setProperty('--type-tracking-normal', '0em');
      root.style.setProperty('--type-tracking-ui', '-0.005em');
      root.style.setProperty('--type-tracking-caption', '-0.002em');
      root.style.setProperty('--body-letter-spacing', '0em');
      root.style.setProperty('--control-letter-spacing', '-0.004em');
      root.style.setProperty('--app-type-scale', '1');
      root.style.setProperty('--tool-panel-scale', '1');
      root.style.setProperty('--tool-panel-letter-spacing', '-0.004em');
      root.style.setProperty('--sidebar-display-scale', '1');
      root.style.setProperty('--sidebar-ui-scale', '1');
      root.style.setProperty('--sidebar-letter-spacing', '-0.004em');
      return;
    }

    root.style.setProperty('--font-main', "'AcrylicOrtho-Regular', sans-serif");
    root.style.setProperty('--font-body', "'AcrylicOrtho-Regular', sans-serif");
    root.style.setProperty('--font-ui', "'AcrylicPseudo-Regular', sans-serif");
    root.style.setProperty('--font-display', "'Visual', sans-serif");
    root.style.setProperty('--font-features', "'liga' on, 'kern' on");
    root.style.setProperty('--type-tracking-tight', '-0.016em');
    root.style.setProperty('--type-tracking-display', '-0.028em');
    root.style.setProperty('--type-tracking-normal', '-0.003em');
    root.style.setProperty('--type-tracking-ui', '-0.008em');
    root.style.setProperty('--type-tracking-caption', '-0.0045em');
    root.style.setProperty('--body-letter-spacing', '-0.0018em');
    root.style.setProperty('--control-letter-spacing', '-0.0052em');
    root.style.setProperty('--app-type-scale', String(Number((ACRYLIC_TEXT_SCALE - 0.017).toFixed(3))));
    root.style.setProperty('--tool-panel-scale', String(Number((ACRYLIC_PANEL_SCALE - 0.026).toFixed(3))));
    root.style.setProperty('--tool-panel-letter-spacing', '-0.0105em');
    root.style.setProperty('--sidebar-display-scale', String(Number((ACRYLIC_SIDEBAR_DISPLAY_SCALE - 0.011).toFixed(3))));
    root.style.setProperty('--sidebar-ui-scale', String(Number((ACRYLIC_SIDEBAR_UI_SCALE - 0.02).toFixed(3))));
    root.style.setProperty('--sidebar-letter-spacing', '-0.0105em');
  }, [uiLanguage]);

  const selectAccentPreset = (presetId: AccentPresetId) => {
    setSelectedAccentPreset(presetId);
    setAccentMenuOpen(false);
  };

  const selectUITheme = (theme: UIThemeId) => {
    if (theme === uiTheme) return;
    const previousDefaultAccent = THEME_DEFAULT_ACCENT[uiTheme];
    const nextDefaultAccent = THEME_DEFAULT_ACCENT[theme];
    setUiTheme(theme);
    setSelectedAccentPreset((current) => (current === previousDefaultAccent ? nextDefaultAccent : current));
  };

  const selectUILanguage = (language: UILanguage) => {
    if (language === uiLanguage) return;
    setUiLanguage(language);
  };

  const sidebarFooterTextStyle = {
    fontSize: 'calc(18px * var(--sidebar-ui-scale, 1))',
    lineHeight: 'calc(21px * var(--sidebar-ui-scale, 1))',
    fontWeight: 500,
  } as const;

  const pageSwitcherTabs = ['tools', 'archive', 'shop'] as const;

  const isPageSwitcherTabActive = (page: typeof pageSwitcherTabs[number]) =>
    currentPage === page || (page === 'archive' && currentPage === 'ideas');

  const renderPrimaryPageSwitcher = () => (
    <div
      className="mt-[12px]"
      style={{
        marginLeft: '-14px',
        marginRight: '-14px',
        width: 'calc(100% + 28px)',
      }}
    >
      <div
        className="relative rounded-squircle-xl overflow-hidden"
        style={{
          backgroundColor: 'var(--panel-soft-bg)',
          border: '1px solid var(--surface-border-strong)',
          padding: '4px',
        }}
      >
        <div
          className="flex flex-row relative w-full items-center justify-between"
          style={{ padding: '2px 4px', gap: '4px', minHeight: '40px' }}
        >
          {pageSwitcherTabs.map((page) => {
            const isActive = isPageSwitcherTabActive(page);
            return (
              <button
                key={page}
                type="button"
                onClick={() => { navigateToPage(page); }}
                className="relative shrink-0 rounded-squircle-lg flex items-center justify-center group"
                style={{
                  padding: '7px 8px 8px',
                  minHeight: '32px',
                  fontFamily: "var(--font-ui)",
                  fontFeatureSettings: "var(--font-features)",
                  fontWeight: 500,
                  fontSize: '15px',
                  lineHeight: '16px',
                  letterSpacing: '-0.018em',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                {!isActive && (
                  <span
                    className="absolute inset-0 z-0 rounded-squircle-lg opacity-0 scale-[0.965] group-hover:scale-100 group-hover:opacity-100 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{
                      backgroundColor: 'var(--panel-hover-bg)',
                      border: '1px solid var(--surface-border-soft)',
                    }}
                  />
                )}
                {isActive && (
                  <motion.span
                    layoutId="page-switcher-bubble"
                    className="absolute inset-0 z-0 rounded-squircle-lg"
                    style={{
                      backgroundColor: 'var(--accent-strong-bg)',
                      border: '1px solid var(--accent-strong-border)',
                    }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                  />
                )}
                <span
                  className="relative z-10 whitespace-nowrap transition-colors duration-200"
                  style={{
                    color: isActive ? 'var(--color-accent)' : 'var(--color-text-soft)',
                  }}
                >
                  {getPageLabel(page, uiLanguage)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const renderAccentPresetSelector = (variant: 'compact' | 'pill' = 'pill') => {
    const isCompact = variant === 'compact';
    const activeThemeLabel = isLightTheme ? ui.app.light : ui.app.dark;
    const trigger = (
      <button
        type="button"
        className={isCompact ? 'w-full rounded-squircle-md flex items-center justify-center' : 'inline-flex items-center rounded-full'}
        style={isCompact ? {
          padding: '8px 4px',
          backgroundColor: 'var(--accent-soft-bg)',
          border: '1px solid var(--accent-soft-border)',
          color: 'var(--color-accent)',
          transition: 'all 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
          WebkitTapHighlightColor: 'transparent',
        } : {
          padding: '3px 10px',
          backgroundColor: 'var(--accent-soft-bg)',
          border: '1px solid var(--accent-strong-border)',
          color: 'var(--color-accent)',
          fontFamily: "var(--font-ui)",
          fontFeatureSettings: "var(--font-features)",
          fontSize: 'calc(18px * var(--sidebar-ui-scale, 1))',
          lineHeight: 'calc(21px * var(--sidebar-ui-scale, 1))',
          letterSpacing: 'var(--sidebar-letter-spacing, normal)',
          minHeight: 'calc(28px * var(--sidebar-ui-scale, 1))',
          width: 'calc(132px * var(--sidebar-ui-scale, 1))',
          transition: 'all 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
          WebkitTapHighlightColor: 'transparent',
        }}
        title={ui.app.appearanceTitle(activeAccentLabel, activeThemeLabel)}
        aria-label={ui.app.appearanceAria(activeAccentLabel, activeThemeLabel)}
      >
        <div className={isCompact ? 'inline-flex items-center gap-[6px]' : 'inline-flex items-center justify-between gap-[8px] w-full'}>
          <span
            className="block rounded-full shrink-0"
            style={{
              width: isCompact ? '12px' : '7px',
              height: isCompact ? '12px' : '7px',
              backgroundColor: 'var(--color-accent)',
              boxShadow: '0 0 0 1px var(--surface-border-strong)',
            }}
          />
          {!isCompact && (
            <span
              className="flex-1 min-w-0"
              style={{
                whiteSpace: 'nowrap',
                display: 'inline-block',
                textAlign: 'left',
              }}
            >
              {activeAccentLabel}
            </span>
          )}
          <ChevronUp
            className={isCompact ? 'w-[12px] h-[12px] shrink-0' : 'w-[13px] h-[13px] shrink-0'}
            aria-hidden
            style={{
              color: isCompact ? 'var(--color-accent)' : 'var(--color-text-faint)',
              transform: accentMenuOpen ? 'rotate(0deg)' : 'rotate(180deg)',
              transition: 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>
      </button>
    );

    return (
      <Popover open={accentMenuOpen} onOpenChange={setAccentMenuOpen}>
        <PopoverTrigger asChild>
          {trigger}
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align={isCompact ? 'center' : 'end'}
          sideOffset={10}
          className="w-[214px] p-[6px] rounded-squircle-lg border-0 overflow-hidden duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] data-[side=top]:slide-in-from-bottom-1 data-[state=closed]:slide-out-to-bottom-1"
          style={{
            backgroundColor: 'var(--panel-shell-bg)',
            border: '1px solid var(--surface-border-strong)',
            boxShadow: 'var(--shadow-elevated)',
            backdropFilter: 'blur(18px) saturate(170%)',
            WebkitBackdropFilter: 'blur(18px) saturate(170%)',
          }}
        >
          <div className="flex flex-col gap-[6px]">
            <div className="px-[6px] pt-[4px]">
              <div
                style={{
                  fontFamily: 'var(--font-ui)',
                  fontFeatureSettings: 'var(--font-features)',
                  fontSize: '11px',
                  lineHeight: '13px',
                  letterSpacing: 'var(--sidebar-letter-spacing, normal)',
                  color: 'var(--color-text-faint)',
                  textTransform: 'lowercase',
                }}
              >
                {ui.app.language}
              </div>
              <div
                className="mt-[6px] grid grid-cols-2 gap-[3px] rounded-squircle-md p-[3px]"
                style={{
                  backgroundColor: 'var(--panel-soft-bg)',
                  border: '1px solid var(--surface-border-strong)',
                }}
              >
                {([
                  { id: 'ru' as const, label: ui.app.langRu },
                  { id: 'en' as const, label: ui.app.langEn },
                ]).map((languageOption) => {
                  const isLanguageActive = uiLanguage === languageOption.id;
                  return (
                    <button
                      key={languageOption.id}
                      type="button"
                      onClick={() => selectUILanguage(languageOption.id)}
                      className="rounded-squircle-sm px-[8px] py-[8px] transition-all"
                      style={{
                        backgroundColor: isLanguageActive ? 'var(--accent-surface-strong-bg)' : 'transparent',
                        border: isLanguageActive ? '1px solid var(--accent-surface-strong-border)' : '1px solid transparent',
                        color: isLanguageActive ? 'var(--color-accent)' : 'var(--color-text-soft)',
                        fontFamily: 'var(--font-ui)',
                        fontFeatureSettings: 'var(--font-features)',
                        fontSize: '13px',
                        lineHeight: '15px',
                        letterSpacing: 'var(--sidebar-letter-spacing, normal)',
                        textTransform: 'lowercase',
                      }}
                    >
                      {languageOption.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="mx-[6px]" style={{ borderTop: '1px solid var(--surface-border-soft)' }} />
            <div className="px-[6px]">
              <div
                style={{
                  fontFamily: 'var(--font-ui)',
                  fontFeatureSettings: 'var(--font-features)',
                  fontSize: '11px',
                  lineHeight: '13px',
                  letterSpacing: 'var(--sidebar-letter-spacing, normal)',
                  color: 'var(--color-text-faint)',
                  textTransform: 'lowercase',
                }}
              >
                {ui.app.theme}
              </div>
              <div
                className="mt-[6px] grid grid-cols-2 gap-[3px] rounded-squircle-md p-[3px]"
                style={{
                  backgroundColor: 'var(--panel-soft-bg)',
                  border: '1px solid var(--surface-border-strong)',
                }}
              >
                {(['dark', 'light'] as const).map((themeOption) => {
                  const isThemeActive = uiTheme === themeOption;
                  return (
                    <button
                      key={themeOption}
                      type="button"
                      onClick={() => selectUITheme(themeOption)}
                      className="rounded-squircle-sm px-[8px] py-[8px] transition-all"
                      style={{
                        backgroundColor: isThemeActive ? 'var(--accent-surface-strong-bg)' : 'transparent',
                        border: isThemeActive ? '1px solid var(--accent-surface-strong-border)' : '1px solid transparent',
                        color: isThemeActive ? 'var(--color-accent)' : 'var(--color-text-soft)',
                        fontFamily: 'var(--font-ui)',
                        fontFeatureSettings: 'var(--font-features)',
                        fontSize: '13px',
                        lineHeight: '15px',
                        letterSpacing: 'var(--sidebar-letter-spacing, normal)',
                        textTransform: 'lowercase',
                      }}
                    >
                      {themeOption === 'dark' ? ui.app.dark : ui.app.light}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="mx-[6px]" style={{ borderTop: '1px solid var(--surface-border-soft)' }} />
            <div className="px-[6px] pb-[4px]">
              <div
                style={{
                  fontFamily: 'var(--font-ui)',
                  fontFeatureSettings: 'var(--font-features)',
                  fontSize: '11px',
                  lineHeight: '13px',
                  letterSpacing: 'var(--sidebar-letter-spacing, normal)',
                  color: 'var(--color-text-faint)',
                  textTransform: 'lowercase',
                }}
              >
                {ui.app.colors}
              </div>
              <div className="mt-[6px] grid grid-cols-2 gap-[4px]">
                {ACCENT_PRESETS.map((preset) => {
                  const isActive = preset.id === selectedAccentPreset;
                  const swatch = formatAccentColor(preset, uiTheme);
                  const tint = formatAccentColor(preset, uiTheme, isLightTheme ? 0.15 : 0.11);
                  const tintBorder = formatAccentColor(preset, uiTheme, isLightTheme ? 0.26 : 0.22);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => selectAccentPreset(preset.id)}
                      className="relative rounded-squircle-md px-[10px] py-[9px] text-left transition-all"
                      style={{
                        backgroundColor: isActive ? tint : 'var(--panel-soft-bg)',
                        border: isActive ? `1px solid ${tintBorder}` : '1px solid var(--surface-border-soft)',
                        color: isActive ? swatch : 'var(--color-text-soft)',
                        fontFamily: 'var(--font-ui)',
                        fontFeatureSettings: 'var(--font-features)',
                        fontSize: '13px',
                        lineHeight: '15px',
                        letterSpacing: 'var(--sidebar-letter-spacing, normal)',
                        minHeight: '44px',
                      }}
                    >
                      <div className="flex items-center gap-[8px]">
                        <span
                          className="block rounded-full shrink-0"
                          style={{
                            width: '9px',
                            height: '9px',
                            backgroundColor: swatch,
                            boxShadow: '0 0 0 1px var(--surface-border-strong)',
                          }}
                        />
                        <span className="flex-1 min-w-0 truncate">{getAccentPresetLabel(preset.id, preset.label, uiLanguage)}</span>
                        {isActive ? (
                          <Check className="w-[12px] h-[12px] shrink-0" aria-hidden style={{ color: swatch }} />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    );
  };

  const renderAccentPresetControl = (variant: 'compact' | 'inline' | 'pill' = 'inline') => {
    if (variant === 'compact') {
      return renderAccentPresetSelector('compact');
    }

    if (variant === 'pill') {
      return renderAccentPresetSelector('pill');
    }

    return (
      <div
        className="inline-flex items-center gap-[9px]"
        style={{
          fontFamily: "var(--font-ui)",
          fontFeatureSettings: "var(--font-features)",
          fontSize: 'calc(18px * var(--sidebar-ui-scale, 1))',
          lineHeight: 'calc(21px * var(--sidebar-ui-scale, 1))',
          letterSpacing: 'var(--sidebar-letter-spacing, normal)'
        }}
      >
        <span style={{ color: 'var(--color-text-soft)', ...sidebarFooterTextStyle }}>{ui.app.appearance}</span>
        {renderAccentPresetSelector('pill')}
      </div>
    );
  };

  const renderSidebarFooter = () => (
    <div
      className="mt-auto px-[11px] pb-[10px] pt-[12px]"
      style={{
        color: 'var(--color-text)',
        fontFamily: "var(--font-ui)",
        fontFeatureSettings: "var(--font-features)",
        letterSpacing: 'var(--sidebar-letter-spacing, normal)',
        borderTop: '1px solid var(--surface-border-soft)'
      }}
    >
      <div className="flex flex-col gap-[1px]">
        <NavItem id="use-cases">
          <p style={{ color: 'var(--color-text-soft)', ...sidebarFooterTextStyle }}>{ui.app.footerUseCases}</p>
        </NavItem>
        <NavItem id="socials">
          <p style={{ color: 'var(--color-text-soft)', ...sidebarFooterTextStyle }}>{ui.app.footerSocials}</p>
        </NavItem>
      </div>
      <div
        className="mt-[10px] pt-[10px] px-[10px] flex flex-col gap-[8px]"
        style={{ borderTop: '1px solid var(--surface-border-strong)' }}
      >
        <div className="flex items-center justify-between gap-[10px]">
          <span style={{ color: 'var(--color-text-soft)', ...sidebarFooterTextStyle }}>{ui.app.appearance}</span>
          {renderAccentPresetControl('pill')}
        </div>
      </div>
    </div>
  );

  const renderShopSoonCard = (compact = false) => (
    <div
      className="rounded-squircle-xl ui-surface-base"
      style={{
        fontFamily: 'var(--font-ui)',
        fontFeatureSettings: 'var(--font-features)',
        padding: compact ? '16px 14px' : '22px 20px',
      }}
    >
      <div
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: compact ? '20px' : '34px',
          lineHeight: compact ? '20px' : '34px',
          color: 'var(--color-accent)',
        }}
      >
        Coming soon
      </div>
      <p
        className="mt-[10px] text-pretty"
        style={{
          color: 'var(--color-text-soft)',
          fontSize: compact ? '13px' : '16px',
          lineHeight: compact ? '18px' : '24px',
        }}
      >
        The shop is not live yet.
      </p>
    </div>
  );

  const isToolActive = activeTool !== null;
  const sidebarWidth = previewOnly ? 0 : (isToolActive ? 54 : 224);
  // Keep the same visual gap on both sides: 9px outer + 9px inner gutter.
  const contentLeft = previewOnly ? 9 : sidebarWidth + 18;

  const focusIsTyping = () => {
    const target = document.activeElement as HTMLElement | null;
    if (!target) return false;
    return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;
  };

  const clickEffectByStep = (step: -1 | 1) => {
    const root = mainContentRef.current;
    if (!root) return false;
    const options = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-effect-option="true"]'));
    if (options.length < 2) return false;
    const currentIndex = options.findIndex((node) => node.getAttribute('aria-pressed') === 'true');
    const safeIndex = currentIndex < 0 ? 0 : currentIndex;
    const nextIndex = (safeIndex + step + options.length) % options.length;
    options[nextIndex]?.click();
    return true;
  };

  const clickButtonByLabel = (regex: RegExp) => {
    const root = mainContentRef.current;
    if (!root) return false;
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button'));
    const button = buttons.find((node) => regex.test((node.textContent || '').trim()));
    if (!button || button.disabled) return false;
    button.click();
    return true;
  };

  const copyActiveFrameToClipboard = async () => {
    const root = mainContentRef.current;
    if (!root) return;
    const canvases = Array.from(root.querySelectorAll<HTMLCanvasElement>('canvas'))
      .filter((canvas) => canvas.width > 8 && canvas.height > 8)
      .sort((a, b) => (b.width * b.height) - (a.width * a.height));
    const targetCanvas = canvases[0];
    if (!targetCanvas || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
      toast(ui.app.copyUnavailable, { description: ui.app.copyUnsupported });
      return;
    }
    const blob = await new Promise<Blob | null>((resolve) => targetCanvas.toBlob(resolve, 'image/png'));
    if (!blob) {
      toast(ui.app.copyFailed, { description: ui.app.copyFailedBody });
      return;
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast.success(ui.app.copiedImage, {
      description: ui.app.copiedImageBody,
      className: 'copy-toast',
      duration: 2800,
    });
  };

  const handleSwitchTool = (tool: Tool) => {
    if (tool == null || tool === activeTool) return;
    const valid = (t: string): t is NonNullTool => TOOL_IDS.includes(t as NonNullTool);
    if (valid(tool)) activateTool(tool);
  };
  const collapsedTools = activeTool ? resolveGroupFromTool(activeTool).tools : TOOL_GROUPS[0].tools;

  return (
    <div
      className={`relative w-full h-full min-h-dvh overflow-hidden outline-none ${previewOnly ? 'preview-only' : ''}`}
      style={{ backgroundColor: 'var(--color-bg-main)' }}
    >
      {/* Sidebar Navigation */}
      <motion.div
        className="absolute left-[9px] top-[9px] h-[calc(100dvh-18px)] max-h-[966px] flex flex-col gap-[8px]"
        animate={{ width: sidebarWidth }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        style={{ overflow: 'hidden', opacity: previewOnly ? 0 : 1, pointerEvents: previewOnly ? 'none' : 'auto' }}
      >
        {/* Top Section - tulkit and navigation slider */}
        <div 
          className="rounded-squircle-xl ui-surface-elevated" 
          style={{ 
            boxShadow: 'inset 0 1px 0 var(--panel-subtle-bg)',
            fontFamily: "var(--font-ui)", 
            fontFeatureSettings: "var(--font-features)",
            padding: isToolActive ? '10px 6px' : '18px 18px 4px 18px',
            transition: 'padding 0.4s cubic-bezier(0.22, 1, 0.36, 1)'
          }}
        >
          {/* tulkitink logo \u2014 centered inside the navbar block */}
          <div className="relative w-full flex justify-center items-center" style={{ padding: isToolActive ? '2px 0' : '0 6px 6px 6px' }}>
            <motion.div
              className="relative overflow-hidden flex items-center justify-center"
              animate={{
                width: isToolActive ? 18 : 90,
                height: isToolActive ? 18 : 19,
              }}
              transition={{
                duration: prefersReducedMotion ? 0 : 0.4,
                ease: [0.22, 1, 0.36, 1]
              }}
              style={{
                filter: isLightTheme ? 'none' : 'drop-shadow(0 1px 0 oklch(0 0 0 / 0.15))',
              }}
              aria-label="tulkit logo"
            >
              {isToolActive ? (
                <motion.span
                  aria-hidden="true"
                  animate={{ scale: 0.98, opacity: 0.94 }}
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.34,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 600,
                    fontSize: '16px',
                    lineHeight: '16px',
                    color: 'var(--color-text-strong)',
                    textTransform: 'lowercase',
                  }}
                >
                  t
                </motion.span>
              ) : (
                <motion.img
                  src={tulkitInkLogo}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 h-full w-full object-contain object-left"
                  animate={{
                    scale: 1,
                    opacity: 0.96,
                  }}
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.36,
                    ease: [0.22, 1, 0.36, 1]
                  }}
                  style={{
                    transformOrigin: 'left center',
                    filter: isLightTheme
                      ? 'brightness(0) saturate(100%)'
                      : 'brightness(0) saturate(100%) invert(1)',
                  }}
                />
              )}
            </motion.div>
          </div>

          {!isToolActive && renderPrimaryPageSwitcher()}
        </div>

        {/* Middle Section - Conditional content based on current page */}
        {isToolActive ? (
          /* Collapsed sidebar - show vertical tool icons */
          <div 
            className="rounded-squircle-xl flex-1 relative flex flex-col items-center ui-surface-base" 
            style={{ 
              borderRadius: '28px',
              fontFamily: "var(--font-ui)", 
              fontFeatureSettings: "var(--font-features)",
              padding: '4px'
            }}
          >
            <div className="flex flex-col gap-[4px] w-full">
              {collapsedTools.map((tool) => (
                <button
                  key={tool}
                  type="button"
                  onClick={() => { activateTool(tool); }}
                  className="w-full rounded-squircle-md flex items-center justify-center"
                  style={{
                    padding: '10px 4px',
                    backgroundColor: activeTool === tool ? 'var(--accent-soft-bg)' : 'transparent',
                    border: activeTool === tool ? '1px solid var(--accent-soft-border)' : '1px solid transparent',
                    color: activeTool === tool ? 'var(--color-accent)' : 'var(--color-text-muted)',
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: '13px',
                    lineHeight: '1.06',
                    transition: 'all 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
                    textTransform: 'capitalize',
                    writingMode: 'vertical-lr',
                    textOrientation: 'mixed',
                    overflow: 'visible'
                  }}
                >
                  {tool}
                </button>
              ))}
            </div>
            <div className="mt-auto w-full flex flex-col gap-[4px]">
              {renderAccentPresetControl('compact')}
              {/* Back button at bottom */}
              <button
                type="button"
                onClick={() => { setActiveTool(null); setActiveItem(null); }}
                className="w-full rounded-squircle-md flex items-center justify-center"
                aria-label={uiLanguage === 'ru' ? '\u0417\u0430\u043a\u0440\u044b\u0442\u044c \u0430\u043a\u0442\u0438\u0432\u043d\u044b\u0439 \u0438\u043d\u0441\u0442\u0440\u0443\u043c\u0435\u043d\u0442' : 'Close active tool'}
                style={{
                  padding: '8px 4px',
                  backgroundColor: 'var(--panel-soft-bg)',
                  border: '1px solid var(--surface-border-strong)',
                  color: 'var(--color-text-muted)',
                  fontFamily: "var(--font-ui)",
                  fontFeatureSettings: "var(--font-features)",
                  fontSize: '14px',
                  transition: 'all 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
                  marginBottom: '2px'
                }}
              >
                <PanelRightClose className="w-[18px] h-[18px]" aria-hidden strokeWidth={1.8} />
              </button>
            </div>
          </div>
        ) : currentPage === 'tools' ? (
          <div 
            className="rounded-squircle-xl flex-1 relative flex flex-col ui-surface-base" 
            style={{ 
              fontFamily: "var(--font-ui)", 
              fontFeatureSettings: "var(--font-features)",
              paddingLeft: '4px',
              paddingRight: '4px',
              paddingTop: '4px',
              paddingBottom: '4px'
            }}
          >
            <div className="flex flex-col gap-[7px]">
              {TOOL_GROUPS.map((group) => {
                const isGroupActive = activeTool ? group.tools.includes(activeTool) : false;
                return (
                  <div
                    key={group.id}
                    className="rounded-squircle-xl ui-surface-base"
                    style={{
                      fontFamily: "var(--font-ui)",
                      fontFeatureSettings: "var(--font-features)",
                      padding: '13px'
                    }}
                  >
                    <div
                      className="flex flex-col justify-center leading-[0] not-italic px-[8px] text-balance"
                      style={{
                        color: isGroupActive ? 'var(--color-accent)' : 'var(--color-text-strong)',
                        fontFamily: "var(--font-display)",
                        fontWeight: 600,
                        fontSize: 'calc(21px * var(--sidebar-display-scale, 1))',
                      }}
                    >
                      <p className="text-pretty" style={{ lineHeight: 'calc(22px * var(--sidebar-display-scale, 1))' }}>{getToolGroupLabel(group.id, uiLanguage)}</p>
                    </div>

                    <div
                      className="flex flex-col leading-[0] mt-[5px] not-italic gap-[1px]"
                      style={{ color: 'var(--color-text-soft)', fontFamily: "var(--font-ui)", fontFeatureSettings: "var(--font-features)", letterSpacing: 'var(--sidebar-letter-spacing, normal)' }}
                    >
                      {group.tools.map((tool) => (
                        <SubItem key={tool} id={`${group.id}-${tool}`} onClick={() => { activateTool(tool); }} isActive={activeTool === tool}>
                          {tool}
                        </SubItem>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {renderSidebarFooter()}
          </div>
        ) : currentPage === 'archive' || currentPage === 'ideas' ? (
          <div 
            className="rounded-squircle-xl flex-1 relative flex flex-col ui-surface-base" 
            style={{ 
              fontFamily: "var(--font-ui)", 
              fontFeatureSettings: "var(--font-features)",
              paddingLeft: '4px',
              paddingRight: '4px',
              paddingTop: '4px',
              paddingBottom: '4px'
            }}
          >
            <div className="flex flex-col gap-[7px]">
              {/* articles */}
              <div 
                className="rounded-squircle-xl ui-surface-base" 
                style={{ 
                  fontFamily: "var(--font-ui)", 
                  fontFeatureSettings: "var(--font-features)",
                  padding: '13px'
                }}
              >
                <div className="flex flex-col justify-center leading-[0] not-italic px-[8px] text-balance" style={{ color: currentPage === 'archive' ? 'var(--color-accent)' : 'var(--color-text-strong)', fontFamily: "var(--font-display)", fontWeight: 600, fontSize: 'calc(21px * var(--sidebar-display-scale, 1))' }}>
                  <p className="text-pretty" style={{ lineHeight: 'calc(22px * var(--sidebar-display-scale, 1))' }}>{getPageLabel('archive', uiLanguage)}</p>
                </div>

                <div className="flex flex-col leading-[0] mt-[5px] not-italic gap-[1px]" style={{ color: 'var(--color-text-soft)', fontFamily: "var(--font-ui)", fontFeatureSettings: "var(--font-features)", letterSpacing: 'var(--sidebar-letter-spacing, normal)' }}>
                  {ARCHIVE_FACETS.map((facet) => (
                    <SubItem
                      key={facet}
                      id={`articles-${facet}`}
                      onClick={() => { navigateToPage('archive'); setActiveArchiveFilter(facet); }}
                      isActive={currentPage === 'archive' && activeArchiveFilter === facet}
                    >
                      {getArchiveFacetLabel(facet, uiLanguage)}
                    </SubItem>
                  ))}
                </div>
              </div>

              {/* ideas */}
              <div 
                className="rounded-squircle-xl ui-surface-base" 
                style={{ 
                  fontFamily: "var(--font-ui)", 
                  fontFeatureSettings: "var(--font-features)",
                  padding: '13px'
                }}
              >
                <div className="flex flex-col justify-center leading-[0] not-italic px-[8px] text-balance" style={{ color: currentPage === 'ideas' ? 'var(--color-accent)' : 'var(--color-text-strong)', fontFamily: "var(--font-display)", fontWeight: 600, fontSize: 'calc(21px * var(--sidebar-display-scale, 1))' }}>
                  <p className="text-pretty" style={{ lineHeight: 'calc(22px * var(--sidebar-display-scale, 1))' }}>{getPageLabel('ideas', uiLanguage)}</p>
                </div>

                <div className="flex flex-col leading-[0] mt-[5px] not-italic gap-[1px]" style={{ color: 'var(--color-text-soft)', fontFamily: "var(--font-ui)", fontFeatureSettings: "var(--font-features)", letterSpacing: 'var(--sidebar-letter-spacing, normal)' }}>
                  {ARCHIVE_FACETS.map((facet) => (
                    <SubItem
                      key={facet}
                      id={`ideas-${facet}`}
                      onClick={() => { navigateToPage('ideas'); setActiveArchiveFilter(facet); }}
                      isActive={currentPage === 'ideas' && activeArchiveFilter === facet}
                    >
                      {getArchiveFacetLabel(facet, uiLanguage)}
                    </SubItem>
                  ))}
                </div>
              </div>
            </div>

            {renderSidebarFooter()}
          </div>
        ) : (
          <div 
            className="rounded-squircle-xl p-[18px] pb-[14px] flex-1 relative flex flex-col ui-surface-base" 
            style={{ 
              fontFamily: "var(--font-ui)", 
              fontFeatureSettings: "var(--font-features)" 
            }}
          >
            <div className="flex-1">
              {renderShopSoonCard(true)}
            </div>
            {renderSidebarFooter()}
          </div>
        )}
      </motion.div>

      {/* Main Content Area */}
      <motion.div
        ref={mainContentRef}
        className="absolute h-[calc(100dvh-18px)] max-h-[966px] rounded-squircle-xl top-[9px] right-[9px] overflow-hidden"
        animate={{ left: contentLeft }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      >
        <AppErrorBoundary
          onReturnToSafety={() => {
            setActiveTool(null);
            setInitialEffect(null);
            setCurrentPage('tools');
          }}
          title={ui.errorBoundary.title}
          description={ui.errorBoundary.description}
          returnLabel={ui.errorBoundary.returnLabel}
          reloadLabel={ui.errorBoundary.reloadLabel}
        >
          <Suspense
            fallback={<LazyToolFallback language={uiLanguage} />}
          >
        <AnimatePresence mode="wait">
          {activeTool === 'blur' && (
            <motion.div
              key="blur-tool"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <BlurTool
                onClose={() => setActiveTool(null)}
                onSwitchTool={handleSwitchTool}
                onTogglePreviewOnly={enterPreviewOnly}
                initialBlurType={initialEffect?.blur}
                onInitialEffectApplied={() => setInitialEffect(null)}
                initialSharedPresetData={sharedPresetPayload?.tool === 'blur' ? sharedPresetPayload.data : null}
                onInitialSharedPresetApplied={() => clearSharedPresetForTool('blur')}
                initialSessionRestoreData={pendingSessionRestore?.tool === 'blur' ? pendingSessionRestore.data : null}
                onInitialSessionRestoreApplied={() => clearPendingSessionRestoreForTool('blur')}
                onSessionSnapshotChange={(data) => persistSessionRestore('blur', data)}
              />
            </motion.div>
          )}

          {activeTool === 'warp' && (
            <motion.div
              key="warp-tool"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <WarpTool
                onClose={() => setActiveTool(null)}
                onSwitchTool={handleSwitchTool}
                onTogglePreviewOnly={enterPreviewOnly}
                initialWarpType={initialEffect?.warp}
                onInitialEffectApplied={() => setInitialEffect(null)}
                initialSharedPresetData={sharedPresetPayload?.tool === 'warp' ? sharedPresetPayload.data : null}
                onInitialSharedPresetApplied={() => clearSharedPresetForTool('warp')}
                initialSessionRestoreData={pendingSessionRestore?.tool === 'warp' ? pendingSessionRestore.data : null}
                onInitialSessionRestoreApplied={() => clearPendingSessionRestoreForTool('warp')}
                onSessionSnapshotChange={(data) => persistSessionRestore('warp', data)}
              />
            </motion.div>
          )}

          {activeTool === 'color' && (
            <motion.div
              key="color-tool"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <ColorTool
                onClose={() => setActiveTool(null)}
                onSwitchTool={handleSwitchTool}
                onTogglePreviewOnly={enterPreviewOnly}
                initialColorType={initialEffect?.color}
                onInitialEffectApplied={() => setInitialEffect(null)}
                initialSharedPresetData={sharedPresetPayload?.tool === 'color' ? sharedPresetPayload.data : null}
                onInitialSharedPresetApplied={() => clearSharedPresetForTool('color')}
                initialSessionRestoreData={pendingSessionRestore?.tool === 'color' ? pendingSessionRestore.data : null}
                onInitialSessionRestoreApplied={() => clearPendingSessionRestoreForTool('color')}
                onSessionSnapshotChange={(data) => persistSessionRestore('color', data)}
              />
            </motion.div>
          )}

          {activeTool === 'kinetic' && (
            <motion.div
              key="kinetic-tool"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <KineticTool onClose={() => setActiveTool(null)} onSwitchTool={handleSwitchTool} onTogglePreviewOnly={enterPreviewOnly} />
            </motion.div>
          )}

          {activeTool === 'field' && (
            <motion.div
              key="field-tool"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <FieldTool onClose={() => setActiveTool(null)} onSwitchTool={handleSwitchTool} onTogglePreviewOnly={enterPreviewOnly} />
            </motion.div>
          )}

          {activeTool === 'glyph' && (
            <motion.div
              key="glyph-tool"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <GlyphTool onClose={() => setActiveTool(null)} onSwitchTool={handleSwitchTool} onTogglePreviewOnly={enterPreviewOnly} />
            </motion.div>
          )}

          {activeTool === 'flow' && (
            <motion.div
              key="flow-tool"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <FlowTool onClose={() => setActiveTool(null)} onSwitchTool={handleSwitchTool} onTogglePreviewOnly={enterPreviewOnly} />
            </motion.div>
          )}

          {activeTool === 'nova' && (
            <motion.div
              key="nova-tool"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <NovaTool onClose={() => setActiveTool(null)} onSwitchTool={handleSwitchTool} onTogglePreviewOnly={enterPreviewOnly} />
            </motion.div>
          )}

          {activeTool === 'thread' && (
            <motion.div
              key="thread-tool"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <ThreadTool onClose={() => setActiveTool(null)} onSwitchTool={handleSwitchTool} onTogglePreviewOnly={enterPreviewOnly} />
            </motion.div>
          )}

          {activeTool === 'form' && (
            <motion.div
              key="form-tool"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <FormTool onClose={() => setActiveTool(null)} onSwitchTool={handleSwitchTool} onTogglePreviewOnly={enterPreviewOnly} />
            </motion.div>
          )}

          {activeTool === null && (currentPage === 'home' || currentPage === 'tools') && (
            <motion.div
              key="tools-landing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <ToolsLandingPage
                toolGroups={TOOL_GROUPS}
                quickStarts={DESIGNER_QUICK_STARTS}
                galleryItems={TOOL_GALLERY_ITEMS}
                sceneTemplates={SCENE_TEMPLATES}
                language={uiLanguage}
                onOpenTool={(tool) => activateTool(tool)}
                onOpenQuickStart={(starter) => activateTool(starter.tool, 'effect' in starter ? starter.effect : undefined)}
                onOpenSceneTemplate={(template) => activateTool(template.tool, template.effect)}
                onOpenCommandPalette={() => setCommandPaletteOpen(true)}
              />
            </motion.div>
          )}

          {activeTool === null && currentPage === 'archive' && (
            <motion.div
              key="archive"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <ArchivePage
                onNavigateToIdeas={() => setCurrentPage('ideas')}
                selectedFilter={activeArchiveFilter}
                onFilterChange={setActiveArchiveFilter}
                language={uiLanguage}
              />
            </motion.div>
          )}

          {activeTool === null && currentPage === 'ideas' && (
            <motion.div
              key="ideas"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
            >
              <IdeasPage
                onNavigateToArchive={() => setCurrentPage('archive')}
                onNavigateToEffect={(tool, effectId) => activateTool(tool, effectId)}
                selectedFilter={activeArchiveFilter}
                onFilterChange={setActiveArchiveFilter}
                language={uiLanguage}
              />
            </motion.div>
          )}

          {activeTool === null && currentPage === 'shop' && (
            <motion.div
              key="shop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 p-[20px]"
            >
              <div
                className="h-full w-full rounded-squircle-xl flex items-center justify-center ui-surface-elevated"
                style={{
                  border: '1px solid var(--surface-border-strong)',
                  padding: '28px',
                }}
              >
                <div className="w-full max-w-[440px] text-center">
                  <div
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 600,
                      fontSize: '52px',
                      lineHeight: '0.92',
                      color: 'var(--color-accent)',
                    }}
                  >
                    Coming soon
                  </div>
                  <p
                    className="mt-[16px] text-pretty"
                    style={{
                      fontFamily: 'var(--font-ui)',
                      fontFeatureSettings: 'var(--font-features)',
                      fontSize: '16px',
                      lineHeight: '24px',
                      color: 'var(--color-text-soft)',
                    }}
                  >
                    The Tulkit shop is not open yet.
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
          </Suspense>
        </AppErrorBoundary>
      </motion.div>

      {activeTool === null && (currentPage === 'home' || currentPage === 'tools') && sessionRestorePrompt && (
        <div
          className="absolute right-[24px] bottom-[24px] z-[40] w-[328px] rounded-squircle-xl px-[14px] py-[14px] ui-surface-elevated"
          style={{
            fontFamily: 'var(--font-ui)',
            fontFeatureSettings: 'var(--font-features)',
            border: '1px solid var(--surface-border-strong)',
            backgroundColor: 'var(--panel-shell-strong-bg)',
          }}
        >
          <div className="flex items-start justify-between gap-[12px]">
            <div className="min-w-0">
              <div
                style={{
                  fontSize: '12px',
                  lineHeight: '15px',
                  color: 'var(--color-text-muted)',
                }}
              >
                {ui.app.restoreLabel}
              </div>
              <h2
                className="mt-[4px] text-balance"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '22px',
                  lineHeight: '22px',
                  fontWeight: 600,
                  color: 'var(--color-text-strong)',
                }}
              >
                {ui.app.restoreTitle}
              </h2>
              <p
                className="mt-[8px] text-pretty"
                style={{
                  fontSize: '14px',
                  lineHeight: '20px',
                  color: 'var(--color-text-soft)',
                }}
              >
                {ui.app.restoreTemplate(
                  RESTORABLE_TOOL_LABELS[sessionRestorePrompt.tool],
                  formatRestoreTimestamp(sessionRestorePrompt.savedAt, uiLanguage),
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={dismissSessionRestorePrompt}
              aria-label={uiLanguage === 'ru' ? '\u0421\u043a\u0440\u044b\u0442\u044c \u043f\u0440\u0435\u0434\u043b\u043e\u0436\u0435\u043d\u0438\u0435 \u0432\u043e\u0441\u0441\u0442\u0430\u043d\u043e\u0432\u043b\u0435\u043d\u0438\u044f' : 'Dismiss restore suggestion'}
              className="shrink-0 rounded-squircle-sm px-[8px] py-[5px]"
              style={{
                border: '1px solid var(--surface-border-strong)',
                color: 'var(--color-text-muted)',
                backgroundColor: 'transparent',
                fontSize: '12px',
                lineHeight: '15px',
              }}
            >
              {ui.app.restoreDismiss}
            </button>
          </div>

          <div className="mt-[12px] flex items-center gap-[8px]">
            <button
              type="button"
              onClick={restoreLastSession}
              className="rounded-squircle-md px-[14px] py-[9px]"
              style={{
                backgroundColor: 'var(--color-selected-bg)',
                border: '1px solid var(--color-accent-border)',
                color: 'var(--color-accent)',
                fontSize: '14px',
                lineHeight: '17px',
              }}
            >
              {ui.app.restoreAction}
            </button>
            <button
              type="button"
              onClick={dismissSessionRestorePrompt}
              className="rounded-squircle-md px-[12px] py-[9px]"
              style={{
                backgroundColor: 'transparent',
                border: '1px solid var(--surface-border-strong)',
                color: 'var(--color-text-soft)',
                fontSize: '14px',
                lineHeight: '17px',
              }}
            >
              {ui.app.restoreLater}
            </button>
          </div>
        </div>
      )}

      <AnimatePresence>
        {previewOnly && previewOnlyButtonVisible && (
          <motion.div
            key="preview-only-exit"
            className="absolute right-[22px] top-[22px] z-[120] flex items-center"
            initial={{ opacity: 0, scale: 0.94, x: 6 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.95, x: 6 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.button
              type="button"
              onClick={exitPreviewOnly}
              aria-label={uiLanguage === 'ru' ? '\u041f\u043e\u043a\u0430\u0437\u0430\u0442\u044c \u043f\u0430\u043d\u0435\u043b\u0438 \u0441\u043d\u043e\u0432\u0430' : 'Show panels again'}
              title={uiLanguage === 'ru' ? '\u041f\u043e\u043a\u0430\u0437\u0430\u0442\u044c \u043f\u0430\u043d\u0435\u043b\u0438 (Esc)' : 'Show panels (Esc)'}
              className="rounded-squircle-sm p-[11px] flex items-center justify-center"
              whileHover={{ scale: 1.04, y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              style={{
                border: '1px solid var(--surface-border-strong)',
                backgroundColor: 'var(--panel-hover-strong-bg)',
                color: 'var(--color-text-soft)',
                boxShadow: 'var(--shadow-floating)',
                fontFamily: 'var(--font-ui)',
                fontFeatureSettings: 'var(--font-features)',
                fontSize: '13px',
                lineHeight: '16px',
              }}
            >
              <Expand className="w-[18px] h-[18px]" aria-hidden />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      <style>{`
        .preview-only [data-tool-panel="side"],
        .preview-only [data-tool-panel="bottom"] {
          opacity: 0 !important;
          pointer-events: none !important;
          transform: translateX(420px) !important;
        }
      `}</style>

      <Suspense fallback={null}>
        {commandPaletteOpen && (
          <CommandPalette
            open={commandPaletteOpen}
            onOpenChange={setCommandPaletteOpen}
            language={uiLanguage}
            onSelectPage={(page) => {
              navigateToPage(page);
              setInitialEffect(null);
            }}
            onSelectTool={(tool, effectId) => {
              activateTool(tool, effectId);
            }}
          />
        )}
      </Suspense>
      <Suspense fallback={null}>
        {toasterReady && (
          <SonnerToaster
            theme={isLightTheme ? 'light' : 'dark'}
            position="bottom-center"
            toastOptions={{
              style: {
                background: 'var(--panel-shell-bg)',
                border: '1px solid var(--surface-border-strong)',
                color: 'var(--color-text)',
                backdropFilter: 'blur(20px)',
              },
              className: 'tulkit-toast',
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
