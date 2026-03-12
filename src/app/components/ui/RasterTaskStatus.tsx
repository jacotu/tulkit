import { AnimatePresence, motion } from 'motion/react';
import { Progress } from './progress';

export type RasterTaskStatus = {
  mode: 'preview' | 'export';
  label: string;
  detail?: string;
  progress: number;
};

export function RasterTaskStatus({ status }: { status: RasterTaskStatus | null }) {
  return (
    <AnimatePresence>
      {status ? (
        <motion.div
          initial={{ opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="absolute top-[18px] left-[18px] z-30 w-[280px] rounded-squircle-lg px-[12px] py-[10px] shadow-lg"
          style={{
            backgroundColor: 'var(--panel-shell-bg)',
            border: '1px solid var(--surface-border-strong)',
            backdropFilter: 'var(--surface-elevated-filter)',
            WebkitBackdropFilter: 'var(--surface-elevated-filter)',
            boxShadow: 'var(--shadow-floating)',
          }}
        >
          <div className="flex items-start justify-between gap-[10px]">
            <div className="min-w-0 space-y-[3px]">
              <div
                className="text-balance"
                style={{
                  fontFamily: 'var(--font-ui)',
                  fontFeatureSettings: 'var(--font-features)',
                  color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.92)',
                  fontSize: '13px',
                  lineHeight: '16px',
                  fontWeight: 500,
                }}
              >
                {status.label}
              </div>
              {status.detail ? (
                <div
                  className="text-pretty"
                  style={{
                    fontFamily: 'var(--font-ui)',
                    fontFeatureSettings: 'var(--font-features)',
                    color: 'var(--color-text-muted)',
                    fontSize: '12px',
                    lineHeight: '15px',
                  }}
                >
                  {status.detail}
                </div>
              ) : null}
            </div>
            <div
              className="shrink-0 tabular-nums"
              style={{
                fontFamily: 'var(--font-ui)',
                fontFeatureSettings: 'var(--font-features)',
                color: 'var(--color-text-soft)',
                fontSize: '12px',
                lineHeight: '16px',
              }}
            >
              {Math.max(0, Math.min(100, Math.round(status.progress)))}%
            </div>
          </div>
          <div className="pt-[8px]">
            <Progress
              value={Math.max(2, Math.min(100, status.progress))}
              className="h-[4px] rounded-full bg-white/10 [&_[data-slot=progress-indicator]]:bg-[oklch(var(--ui-accent-l,0.8555)_var(--ui-accent-c,0.1224)_var(--ui-accent-hue,164.62))]"
            />
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
