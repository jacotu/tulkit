"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

const FONT = "var(--font-ui)";
const FONT_FEATURES = "var(--font-features)";

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const r = parseInt(hex.slice(1, 3), 16) || 0;
  const g = parseInt(hex.slice(3, 5), 16) || 0;
  const b = parseInt(hex.slice(5, 7), 16) || 0;
  return { r, g, b };
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  let { r, g, b } = hexToRgb(hex);
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const toHex = (n: number) => {
    const v = Math.round(Math.max(0, Math.min(255, (n + m) * 255)));
    return v.toString(16).padStart(2, "0");
  };
  return "#" + toHex(r) + toHex(g) + toHex(b);
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
  return "#" + toHex(r) + toHex(g) + toHex(b);
}

export interface SiteColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  label: string;
  /** When true, only the swatch+input is rendered (for use in a parent grid with external labels). */
  hideLabel?: boolean;
}

export function SiteColorPicker({ value, onChange, label, hideLabel }: SiteColorPickerProps) {
  const [open, setOpen] = useState(false);
  const hex = value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#7AE9BB";
  // Local state while dragging: only push to parent on mouseup to avoid lag
  const [localHex, setLocalHex] = useState<string | null>(null);
  const displayHex = localHex ?? hex;
  const { h, s, l } = hexToHsl(displayHex);
  const { r, g, b } = hexToRgb(displayHex);

  const updateFromHsl = useCallback((newH: number, newS: number, newL: number) => {
    setLocalHex(hslToHex(newH, newS, newL));
  }, []);

  const updateFromRgb = useCallback((rr: number, gg: number, bb: number) => {
    onChange(rgbToHex(rr, gg, bb));
    setLocalHex(null);
  }, [onChange]);

  const satLightRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  const localHexRef = useRef<string>(hex);
  localHexRef.current = displayHex;
  const [dragging, setDragging] = useState<"sl" | "h" | null>(null);

  const handleSatLight = useCallback((e: React.MouseEvent | MouseEvent) => {
    const el = satLightRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const newS = Math.max(0, Math.min(100, x * 100));
    const newL = Math.max(0, Math.min(100, (1 - y) * 100));
    updateFromHsl(h, newS, newL);
  }, [h, updateFromHsl]);

  const handleHue = useCallback((e: React.MouseEvent | MouseEvent) => {
    const el = hueRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const newH = Math.max(0, Math.min(360, x * 360));
    updateFromHsl(newH, s, l);
  }, [s, l, updateFromHsl]);

  useEffect(() => {
    if (dragging === "sl") {
      const move = (e: MouseEvent) => handleSatLight(e);
      const up = () => {
        onChange(localHexRef.current);
        setLocalHex(null);
        setDragging(null);
      };
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
      return () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
    }
    if (dragging === "h") {
      const move = (e: MouseEvent) => handleHue(e);
      const up = () => {
        onChange(localHexRef.current);
        setLocalHex(null);
        setDragging(null);
      };
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
      return () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
    }
  }, [dragging, handleSatLight, handleHue, onChange]);

  const hueColor = hslToHex(h, 100, 50);

  useEffect(() => {
    if (open) setLocalHex(null);
  }, [open]);

  const labelColor = 'var(--color-text-muted)';
  const fieldBg = 'var(--panel-soft-bg)';
  const fieldBgFocus = 'var(--panel-hover-bg)';
  const fieldBorder = 'var(--surface-border-strong)';
  const fieldBorderFocus = 'var(--accent-soft-border)';
  const fieldText = 'var(--color-text-strong)';
  const popoverBg = 'var(--panel-shell-strong-bg)';
  const popoverBorder = 'var(--surface-border-strong)';
  const popoverShadow = 'var(--shadow-elevated)';
  const swatchInset = 'var(--surface-border-soft)';
  const swatchOuter = 'var(--shadow-floating)';
  const handleShadow = '0 0 0 1px oklch(0.18 0.01 268 / 0.24)';
  const hueLabelColor = 'var(--color-text-faint)';

  const labelEl = hideLabel ? null : (
    <label style={{ fontFamily: FONT, color: labelColor, fontSize: "14px", fontFeatureSettings: FONT_FEATURES, whiteSpace: "nowrap", minWidth: "28px" }}>
      {label}
    </label>
  );
  return (
    <div className="flex items-center gap-[8px] w-full min-w-0">
      {labelEl}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <div className="flex items-center gap-[6px] flex-1 min-w-0 w-full">
            <div
              className="w-[28px] h-[28px] rounded-squircle-md cursor-pointer flex-shrink-0"
              style={{
                backgroundColor: hex,
                border: `1px solid ${fieldBorder}`,
                boxShadow: `inset 0 0 0 1px ${swatchInset}, ${swatchOuter}`,
                transition: "border-color 0.25s ease",
              }}
            />
            <input
              type="text"
              value={hex}
              onChange={(e) => { if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value)) onChange(e.target.value); }}
              className="flex-1 px-[8px] py-[5px] rounded-squircle-md outline-none text-[13px] min-w-0"
              style={{
                backgroundColor: fieldBg,
                border: `1px solid ${fieldBorder}`,
                color: fieldText,
                fontFamily: FONT,
                fontFeatureSettings: FONT_FEATURES,
                transition: "border-color 0.25s ease, background-color 0.25s ease",
              }}
              onFocus={(e) => {
                e.target.style.borderColor = fieldBorderFocus;
                e.target.style.backgroundColor = fieldBgFocus;
              }}
              onBlur={(e) => {
                e.target.style.borderColor = fieldBorder;
                e.target.style.backgroundColor = fieldBg;
              }}
            />
          </div>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          side="bottom"
          sideOffset={8}
          className="w-auto p-0 border-0 overflow-hidden rounded-2xl"
          style={{
            backgroundColor: popoverBg,
            border: `1px solid ${popoverBorder}`,
            boxShadow: popoverShadow,
            backdropFilter: 'blur(20px) saturate(170%)',
            WebkitBackdropFilter: 'blur(20px) saturate(170%)',
          }}
        >
          <div className="p-[16px] space-y-[14px]">
            {/* Saturation / Lightness — primary color selection */}
            <div
              ref={satLightRef}
              className="relative w-[240px] h-[160px] rounded-xl cursor-crosshair select-none overflow-hidden"
              style={{
                background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hueColor})`,
                boxShadow: `inset 0 0 0 1px ${swatchInset}`,
              }}
              onMouseDown={(e) => { e.preventDefault(); setDragging("sl"); handleSatLight(e); }}
            >
              <div
                className="absolute w-[16px] h-[16px] rounded-full pointer-events-none box-content border-2 border-white"
                style={{
                  left: `${s}%`,
                  top: `${100 - l}%`,
                  transform: "translate(-50%, -50%)",
                  boxShadow: handleShadow,
                }}
              />
            </div>
            {/* Hue */}
            <div className="space-y-[6px]">
              <span style={{ fontFamily: FONT, fontSize: "11px", color: hueLabelColor, fontFeatureSettings: FONT_FEATURES, textTransform: "uppercase", letterSpacing: "calc(var(--type-tracking-caption) + 0.018em)" }}>Hue</span>
              <div className="relative h-[10px] rounded-lg overflow-hidden">
                <div
                  ref={hueRef}
                  className="absolute inset-0 cursor-pointer select-none"
                  style={{
                    background: "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)",
                    boxShadow: `inset 0 0 0 1px ${swatchInset}`,
                  }}
                  onMouseDown={(e) => { e.preventDefault(); setDragging("h"); handleHue(e); }}
                />
                <div
                  className="absolute top-1/2 w-[12px] h-[12px] rounded-full border-2 border-white pointer-events-none"
                  style={{
                    left: `${(h / 360) * 100}%`,
                    transform: "translate(-50%, -50%)",
                    boxShadow: handleShadow,
                  }}
                />
              </div>
            </div>
            {/* Current color plus Hex */}
            <div className="flex items-center gap-[10px] pt-[2px]">
              <div
                className="w-[36px] h-[36px] rounded-xl flex-shrink-0"
              style={{
                backgroundColor: hex,
                boxShadow: `inset 0 0 0 1px ${fieldBorder}, ${swatchOuter}`,
              }}
            />
              <input
                type="text"
                value={hex}
                onChange={(e) => { const v = e.target.value; if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v); }}
                className="flex-1 px-[10px] py-[8px] rounded-xl outline-none text-[14px] min-w-0"
                style={{
                  backgroundColor: fieldBg,
                  border: `1px solid ${fieldBorder}`,
                  color: fieldText,
                  fontFamily: FONT,
                  fontFeatureSettings: FONT_FEATURES,
                }}
                onFocus={(e) => { e.target.style.borderColor = fieldBorderFocus; e.target.style.backgroundColor = fieldBgFocus; }}
                onBlur={(e) => { e.target.style.borderColor = fieldBorder; e.target.style.backgroundColor = fieldBg; }}
              />
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
