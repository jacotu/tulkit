"use client";

import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";
import { Search } from "lucide-react";
import {
  BLUR_EFFECTS,
  COLOR_EFFECTS,
  WARP_EFFECTS,
  type BlurEffect,
  type ColorEffect,
  type WarpEffect,
} from "../lib/effect-catalog";
import type { PalettePage, Tool } from "../lib/app-types";
import { UI_COPY, getPageLabel, type UILanguage } from "../lib/ui-copy";

const SITE = {
  font: "var(--font-ui)",
  display: "var(--font-display)",
  fontFeatures: "var(--font-features)",
  accent: "var(--color-accent)",
  bg: "var(--panel-shell-bg)",
  border: "var(--surface-border-strong)",
  text: "var(--color-text-strong)",
  textMuted: "var(--color-text-muted)",
};

export type Page = PalettePage;

type PaletteEntry =
  | { kind: "page"; value: Page; label: string }
  | { kind: "tool"; tool: Tool; label: string }
  | { kind: "effect"; tool: "blur"; effectId: BlurEffect; label: string }
  | { kind: "effect"; tool: "warp"; effectId: WarpEffect; label: string }
  | { kind: "effect"; tool: "color"; effectId: ColorEffect; label: string };

const GENERAL_ENTRIES: PaletteEntry[] = [
  { kind: "page", value: "tools", label: "tools" },
  { kind: "page", value: "archive", label: "archive" },
  { kind: "page", value: "ideas", label: "ideas" },
  { kind: "page", value: "shop", label: "shop" },
  { kind: "tool", tool: "blur", label: "Blur" },
  { kind: "tool", tool: "warp", label: "Warp" },
  { kind: "tool", tool: "color", label: "Color" },
  { kind: "tool", tool: "kinetic", label: "Kinetic" },
  { kind: "tool", tool: "field", label: "Field" },
  { kind: "tool", tool: "glyph", label: "Glyph" },
  { kind: "tool", tool: "flow", label: "Flow" },
  { kind: "tool", tool: "nova", label: "Nova" },
  { kind: "tool", tool: "thread", label: "Thread" },
  { kind: "tool", tool: "form", label: "Form" },
];

function buildEffectEntries(): PaletteEntry[] {
  const entries: PaletteEntry[] = [];
  BLUR_EFFECTS.forEach((e) =>
    entries.push({ kind: "effect", tool: "blur", effectId: e.id, label: e.label })
  );
  WARP_EFFECTS.forEach((e) =>
    entries.push({ kind: "effect", tool: "warp", effectId: e.id, label: e.label })
  );
  COLOR_EFFECTS.forEach((e) =>
    entries.push({ kind: "effect", tool: "color", effectId: e.id, label: e.label })
  );
  return entries;
}

const EFFECT_ENTRIES = buildEffectEntries();

function entrySearchValue(entry: PaletteEntry): string {
  const label = entry.label.toLowerCase();
  if (entry.kind === "effect") {
    const t = entry.tool === "blur" ? "blur" : entry.tool === "warp" ? "warp" : "color";
    return `${label} ${t}`;
  }
  if (entry.kind === "tool") return `${label} ${entry.tool}`;
  return `${label} ${entry.value}`;
}

function entryBadge(entry: PaletteEntry): { text: string; tone: "accent" | "muted" } {
  if (entry.kind === "page") return { text: "page", tone: "muted" };
  if (entry.kind === "tool") return { text: "tool", tone: "muted" };
  if (entry.tool === "blur") return { text: "blur", tone: "accent" };
  if (entry.tool === "warp") return { text: "warp", tone: "accent" };
  return { text: "color", tone: "accent" };
}

type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectPage: (page: Page) => void;
  onSelectTool: (tool: Tool, effectId?: BlurEffect | WarpEffect | ColorEffect) => void;
  language: UILanguage;
};

const LIST_HEIGHT = 340;

export function CommandPalette({
  open,
  onOpenChange,
  onSelectPage,
  onSelectTool,
  language,
}: CommandPaletteProps) {
  const copy = UI_COPY[language].commandPalette;
  const [search, setSearch] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const q = search.trim().toLowerCase();
  const showEffects = q.length > 0;
  const localizedGeneralEntries = useMemo(
    () =>
      GENERAL_ENTRIES.map((entry) =>
        entry.kind === "page"
          ? { ...entry, label: getPageLabel(entry.value, language) }
          : entry
      ),
    [language]
  );

  const visibleList = useMemo(() => {
    const general =
      q.length === 0
        ? localizedGeneralEntries
        : localizedGeneralEntries.filter((e) => entrySearchValue(e).includes(q));
    const effects =
      showEffects
        ? EFFECT_ENTRIES.filter((e) => entrySearchValue(e).includes(q))
        : [];
    return { general, effects };
  }, [localizedGeneralEntries, q, showEffects]);

  const flatList = useMemo(
    () => [...visibleList.general, ...visibleList.effects],
    [visibleList]
  );
  const total = flatList.length;

  useEffect(() => {
    if (!open) {
      setSearch("");
      setHighlightIndex(0);
      return;
    }
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    setHighlightIndex((i) => (total > 0 ? Math.min(i, total - 1) : 0));
  }, [total]);

  const runEntry = useCallback(
    (entry: PaletteEntry) => {
      if (entry.kind === "page") {
        onSelectPage(entry.value);
      } else if (entry.kind === "tool") {
        onSelectPage("tools");
        onSelectTool(entry.tool);
      } else {
        onSelectPage("tools");
        onSelectTool(entry.tool, entry.effectId);
      }
      onOpenChange(false);
    },
    [onSelectPage, onSelectTool, onOpenChange]
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onOpenChange(false);
        e.preventDefault();
        return;
      }
      if (e.key === "ArrowDown") {
        setHighlightIndex((i) => (i < total - 1 ? i + 1 : 0));
        e.preventDefault();
        return;
      }
      if (e.key === "ArrowUp") {
        setHighlightIndex((i) => (i > 0 ? i - 1 : total - 1));
        e.preventDefault();
        return;
      }
      if (e.key === "Enter" && total > 0 && flatList[highlightIndex]) {
        runEntry(flatList[highlightIndex]);
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, total, highlightIndex, flatList, runEntry, onOpenChange]);

  useEffect(() => {
    if (!listRef.current || highlightIndex < 0) return;
    const el = listRef.current.querySelector(`[data-index="${highlightIndex}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [highlightIndex]);

  const itemStyle = {
    fontFamily: SITE.font,
    fontFeatureSettings: SITE.fontFeatures,
    color: SITE.text,
  };
  const badgeStyle = {
    fontFamily: SITE.font,
    fontFeatureSettings: SITE.fontFeatures,
    letterSpacing: "var(--type-tracking-caption)",
  } as const;
  const kbdStyle = {
    fontFamily: SITE.font,
    fontFeatureSettings: SITE.fontFeatures,
    letterSpacing: "var(--type-tracking-ui)",
    textTransform: "none" as const,
  };
  const sectionLabelStyle = {
    fontFamily: SITE.display,
    color: SITE.textMuted,
    fontSize: "14px",
    lineHeight: "15px",
    fontWeight: 600,
    letterSpacing: "var(--type-tracking-tight)",
    textTransform: "lowercase" as const,
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="ui-glass-strong overflow-hidden p-0 border-0 max-w-[460px] rounded-squircle-xl shadow-2xl [&>button]:hidden duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
        style={{
          backgroundColor: SITE.bg,
          backdropFilter: "blur(20px) saturate(160%)",
          WebkitBackdropFilter: "blur(20px) saturate(160%)",
          border: `1px solid ${SITE.border}`,
          fontFamily: SITE.font,
          fontFeatureSettings: SITE.fontFeatures,
        }}
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={() => onOpenChange(false)}
      >
        <DialogTitle className="sr-only">{copy.title}</DialogTitle>
        <DialogDescription className="sr-only">{copy.description}</DialogDescription>
        <div
          className="flex items-center gap-2 h-12 px-4 border-b"
          style={{ backgroundColor: "var(--panel-soft-bg)", borderColor: "var(--surface-border-soft)" }}
        >
          <Search className="shrink-0 size-4 opacity-50" style={{ color: SITE.text }} />
          <input
            ref={inputRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={copy.placeholder}
            aria-label={copy.ariaLabel}
            className="ui-focus-ring flex-1 min-w-0 bg-transparent border-0 outline-none focus:outline-none focus-visible:outline-none placeholder:opacity-55 text-[15px] [box-shadow:none] focus:[box-shadow:none] focus-visible:[box-shadow:none] rounded-squircle-sm"
            style={{ ...itemStyle, outline: 'none', boxShadow: 'none' }}
          />
        </div>

        <div
          className="px-4 py-2 border-b flex items-center justify-between text-[12px]"
          style={{ ...itemStyle, color: SITE.textMuted, borderColor: "var(--surface-border-soft)" }}
        >
          <span>{total} {total === 1 ? copy.result : copy.results}</span>
          <span className="flex items-center gap-1">
            <kbd className="px-1.5 py-0.5 rounded-md" style={{ ...kbdStyle, backgroundColor: "var(--panel-soft-bg)", border: "1px solid var(--surface-border-soft)", color: SITE.textMuted }}>↑↓</kbd>
            <span>{copy.navigate}</span>
            <kbd className="px-1.5 py-0.5 rounded-md" style={{ ...kbdStyle, backgroundColor: "var(--panel-soft-bg)", border: "1px solid var(--surface-border-soft)", color: SITE.textMuted }}>↵</kbd>
            <span>{copy.open}</span>
          </span>
        </div>

        <div
          ref={listRef}
          className="overflow-y-auto overscroll-contain"
          style={{ minHeight: LIST_HEIGHT, maxHeight: LIST_HEIGHT }}
        >
          {flatList.length === 0 ? (
            <div
              className="py-8 text-center text-[14px]"
              style={{ color: SITE.textMuted, ...itemStyle }}
            >
              {copy.noResults}
            </div>
          ) : (
            <>
              {visibleList.general.length > 0 && (
                <div className="p-2">
                  {showEffects && (
                    <div
                      className="px-2 py-1.5 opacity-60"
                      style={sectionLabelStyle}
                    >
                      {copy.pagesAndTools}
                    </div>
                  )}
                  {visibleList.general.map((entry, i) => {
                    const idx = flatList.indexOf(entry);
                    const selected = idx === highlightIndex;
                    return (
                      <button
                        key={entry.kind === "page" ? `p-${entry.value}` : entry.kind === "tool" ? `t-${entry.tool}` : `e-${entry.tool}-${entry.effectId}`}
                        type="button"
                        data-index={idx}
                        className="w-full text-left rounded-squircle-md px-3 py-2.5 text-[15px] transition-colors duration-100 flex items-center justify-between gap-3"
                        style={{
                          ...itemStyle,
                          backgroundColor: selected ? "var(--accent-soft-bg)" : "transparent",
                          color: selected ? SITE.accent : SITE.text,
                        }}
                        onMouseEnter={() => setHighlightIndex(idx)}
                        onClick={() => runEntry(entry)}
                      >
                        <span>{entry.label}</span>
                        <span
                          className="px-2 py-0.5 rounded-squircle-sm text-[11px] uppercase tracking-wide"
                          style={{
                            backgroundColor: "var(--panel-soft-bg)",
                            color: SITE.textMuted,
                            ...badgeStyle,
                          }}
                        >
                          {entry.kind === "page" ? copy.pageBadge : copy.toolBadge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {visibleList.effects.length > 0 && (
                <div className="p-2 pt-0">
                  <div
                    className="px-2 py-1.5 opacity-60"
                    style={sectionLabelStyle}
                  >
                    {copy.effects}
                  </div>
                  {visibleList.effects.map((entry) => {
                    const idx = flatList.indexOf(entry);
                    const selected = idx === highlightIndex;
                    return (
                      <button
                        key={`e-${entry.tool}-${entry.effectId}`}
                        type="button"
                        data-index={idx}
                        className="w-full text-left rounded-squircle-md px-3 py-2.5 text-[15px] transition-colors duration-100 flex items-center justify-between gap-3"
                        style={{
                          ...itemStyle,
                          backgroundColor: selected ? "var(--accent-soft-bg)" : "transparent",
                          color: selected ? SITE.accent : SITE.text,
                        }}
                        onMouseEnter={() => setHighlightIndex(idx)}
                        onClick={() => runEntry(entry)}
                      >
                        <span>{entry.label}</span>
                        <span
                          className="px-2 py-0.5 rounded-squircle-sm text-[11px] uppercase tracking-wide"
                          style={{
                            backgroundColor: entryBadge(entry).tone === "accent" ? "var(--accent-soft-bg)" : "var(--panel-soft-bg)",
                            color: entryBadge(entry).tone === "accent" ? SITE.accent : SITE.textMuted,
                            ...badgeStyle,
                          }}
                        >
                          {entryBadge(entry).text}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <div
          className="px-3 py-2 border-t rounded-b-[var(--radius-squircle-xl)] text-center text-[13px] flex items-center justify-center gap-2"
          style={{
            color: SITE.textMuted,
            borderColor: "var(--surface-border-soft)",
            ...itemStyle,
          }}
        >
          <kbd className="px-1.5 py-0.5 rounded-md" style={{ color: SITE.textMuted, ...kbdStyle, backgroundColor: "var(--panel-soft-bg)", border: "1px solid var(--surface-border-soft)" }}>⌘ T</kbd>
          <span>{copy.palette}</span>
          <span className="opacity-50">•</span>
          <kbd className="px-1.5 py-0.5 rounded-md" style={{ color: SITE.textMuted, ...kbdStyle, backgroundColor: "var(--panel-soft-bg)", border: "1px solid var(--surface-border-soft)" }}>Esc</kbd>
          <span>{copy.close}</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
