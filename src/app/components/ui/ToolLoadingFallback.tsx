import { useEffect, useState } from 'react';
import { Progress } from './progress';

export function ToolLoadingFallback() {
  const [progress, setProgress] = useState(18);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setProgress((current) => {
        if (current >= 84) return current;
        const delta = Math.max(1, Math.round((84 - current) * 0.14));
        return Math.min(84, current + delta);
      });
    }, 120);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <div
      className="absolute inset-0 flex items-center justify-center rounded-squircle-xl"
      style={{
        backgroundColor: 'var(--color-panel-bg)',
        color: 'var(--color-text-soft)',
        fontFamily: 'var(--font-ui)',
        fontFeatureSettings: 'var(--font-features)',
        backdropFilter: 'blur(18px) saturate(165%)',
        WebkitBackdropFilter: 'blur(18px) saturate(165%)',
      }}
    >
      <div
        className="w-[260px] rounded-squircle-lg px-[16px] py-[14px] space-y-[10px]"
        style={{
          backgroundColor: 'var(--panel-soft-bg)',
          border: '1px solid var(--surface-border-strong)',
          backdropFilter: 'var(--surface-base-filter)',
          WebkitBackdropFilter: 'var(--surface-base-filter)',
          boxShadow: 'var(--shadow-floating)',
        }}
      >
        <div className="flex items-start justify-between gap-[10px]">
          <div className="space-y-[3px] min-w-0">
            <div
              style={{
                color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.9)',
                fontSize: '13px',
                lineHeight: '16px',
                fontWeight: 500,
              }}
            >
              Loading tool
            </div>
            <div
              className="text-pretty"
              style={{
                color: 'var(--color-text-muted)',
                fontSize: '12px',
                lineHeight: '15px',
              }}
            >
              Preparing the editor surface and controls.
            </div>
          </div>
          <div className="tabular-nums" style={{ color: 'var(--color-text-soft)', fontSize: '12px', lineHeight: '16px' }}>
            {progress}%
          </div>
        </div>
        <Progress
          value={progress}
          className="h-[4px] rounded-full bg-white/10 [&_[data-slot=progress-indicator]]:bg-[oklch(var(--ui-accent-l,0.8555)_var(--ui-accent-c,0.1224)_var(--ui-accent-hue,164.62))]"
        />
      </div>
    </div>
  );
}
