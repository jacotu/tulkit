import magnifyExampleImage from '../../../assets/original_14398ff763b438058f6a550d936587e0.jpg';
import carouselExampleImage from '../../../assets/original_c588cfd25f9ae4a71565a482d9d62e72.jpg';
import pavementExampleImage from '../../../assets/original_ec9137a91d04d6a6b8f78358ae129527.png';

export const RASTER_EXAMPLE_IMAGES = [
  { id: 'magnify', label: 'magnify', src: magnifyExampleImage },
  { id: 'carousel', label: 'carousel', src: carouselExampleImage },
  { id: 'pavement', label: 'pavement', src: pavementExampleImage },
] as const;

type RasterExamplesTrayProps = {
  activeSrc?: string | null;
  onSelect: (src: string) => void;
};

export function RasterExamplesTray({ activeSrc, onSelect }: RasterExamplesTrayProps) {
  return (
    <div className="flex items-center gap-[8px]">
      <span
        style={{
          fontFamily: 'var(--font-ui)',
          fontFeatureSettings: 'var(--font-features)',
          fontSize: '12px',
          lineHeight: '14px',
          letterSpacing: 'var(--type-tracking-caption)',
          color: 'var(--color-text-muted)',
          textTransform: 'lowercase',
          whiteSpace: 'nowrap',
        }}
      >
        examples
      </span>
      <div className="flex items-center gap-[5px]">
        {RASTER_EXAMPLE_IMAGES.map((example) => {
          const isActive = activeSrc === example.src;
          return (
            <button
              key={example.id}
              type="button"
              onClick={() => onSelect(example.src)}
              title={example.label}
              aria-label={`Load ${example.label} example`}
              className="relative overflow-hidden rounded-squircle-sm transition-all duration-200"
              style={{
                width: '32px',
                height: '32px',
                backgroundColor: 'var(--panel-soft-bg)',
                border: isActive
                  ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.44)'
                  : '1px solid var(--surface-border-soft)',
                boxShadow: isActive
                  ? '0 0 0 1px oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.15) inset'
                  : 'inset 0 1px 0 var(--panel-subtle-bg)',
              }}
            >
              <img
                src={example.src}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
                draggable={false}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
