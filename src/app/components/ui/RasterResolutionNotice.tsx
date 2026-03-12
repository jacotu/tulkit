export function RasterResolutionNotice({
  sourceWidth,
  sourceHeight,
  fitWidth,
  fitHeight,
  variant = 'panel',
}: {
  sourceWidth: number;
  sourceHeight: number;
  fitWidth: number;
  fitHeight: number;
  variant?: 'panel' | 'tooltip';
}) {
  const megapixels = (sourceWidth * sourceHeight) / 1_000_000;
  const longEdge = Math.max(fitWidth, fitHeight);
  const scaledForEditing = fitWidth !== sourceWidth || fitHeight !== sourceHeight;
  const isTooltip = variant === 'tooltip';

  return (
    <div
      className={isTooltip ? 'w-[312px] space-y-[7px]' : 'rounded-squircle-sm px-[10px] py-[9px] space-y-[7px]'}
      style={isTooltip ? undefined : {
        border: '1px solid var(--surface-border-strong)',
        backgroundColor: 'var(--panel-soft-bg)',
      }}
    >
      <div className="grid grid-cols-[64px_1fr] gap-x-[8px] gap-y-[3px]">
        <span
          style={{
            fontFamily: 'var(--font-ui)',
            fontFeatureSettings: 'var(--font-features)',
            color: 'var(--color-text-faint)',
            fontSize: '12px',
            lineHeight: '15px',
          }}
        >
          source
        </span>
        <span
          className="tabular-nums"
          style={{
            fontFamily: 'var(--font-ui)',
            fontFeatureSettings: 'var(--font-features)',
            color: 'var(--color-text-soft)',
            fontSize: '12px',
            lineHeight: '15px',
          }}
        >
          {sourceWidth}×{sourceHeight} • {megapixels.toFixed(1)} MP
        </span>
        <span
          style={{
            fontFamily: 'var(--font-ui)',
            fontFeatureSettings: 'var(--font-features)',
            color: 'var(--color-text-faint)',
            fontSize: '12px',
            lineHeight: '15px',
          }}
        >
          editor fit
        </span>
        <span
          className="tabular-nums"
          style={{
            fontFamily: 'var(--font-ui)',
            fontFeatureSettings: 'var(--font-features)',
            color: 'var(--color-text-soft)',
            fontSize: '12px',
            lineHeight: '15px',
          }}
        >
          {fitWidth}×{fitHeight}{scaledForEditing ? ` • ${longEdge}px long edge` : ''}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-ui)',
            fontFeatureSettings: 'var(--font-features)',
            color: 'var(--color-text-faint)',
            fontSize: '12px',
            lineHeight: '15px',
          }}
        >
          export
        </span>
        <span
          className="tabular-nums"
          style={{
            fontFamily: 'var(--font-ui)',
            fontFeatureSettings: 'var(--font-features)',
            color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)',
            fontSize: '12px',
            lineHeight: '15px',
          }}
        >
          full source size
        </span>
      </div>
      <p
        className="text-pretty"
        style={{
          margin: 0,
          fontFamily: 'var(--font-ui)',
          fontFeatureSettings: 'var(--font-features)',
          color: 'var(--color-text-muted)',
          fontSize: '12px',
          lineHeight: '15px',
        }}
      >
        {scaledForEditing
          ? 'The canvas is fitted for comfortable editing. Preview resolution adapts to your device, but export keeps the original image size.'
          : 'Preview resolution can adapt to your device for speed. Export keeps the original image size.'}
      </p>
    </div>
  );
}
