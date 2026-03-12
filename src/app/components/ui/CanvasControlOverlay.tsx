import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { snapCanvasPoint, type CanvasGuideMode } from '../../lib/canvas-guides';

type RadialRadiusMetric = 'min' | 'max' | 'diagonalHalf';
type BandRadiusMetric = 'pixelMax' | 'normalized';
type DragHandle = 'center' | 'radius' | 'positive' | 'negative';

type SharedCanvasControlProps = {
  open: boolean;
  frameWidth: number;
  frameHeight: number;
  accentColor: string;
  fontFamily: string;
  fontFeatureSettings: string;
  label?: string;
  guideMode?: CanvasGuideMode;
};

type RadialCanvasControlProps = SharedCanvasControlProps & {
  variant: 'radial';
  centerX: number;
  centerY: number;
  radius: number;
  showRadius?: boolean;
  radiusMetric: RadialRadiusMetric;
  minRadius?: number;
  maxRadius?: number;
  onChange: (next: { centerX: number; centerY: number; radius: number }) => void;
};

type BandCanvasControlProps = SharedCanvasControlProps & {
  variant: 'band';
  centerX: number;
  centerY: number;
  radius: number;
  angle: number;
  radiusMetric: BandRadiusMetric;
  minRadius?: number;
  maxRadius?: number;
  onChange: (next: { centerX: number; centerY: number; radius: number; angle: number }) => void;
};

export type CanvasControlOverlayProps = RadialCanvasControlProps | BandCanvasControlProps;

type PointerPoint = {
  normX: number;
  normY: number;
  pixelX: number;
  pixelY: number;
  width: number;
  height: number;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const normalizeAngle = (value: number) => {
  const angle = value % 360;
  return angle < 0 ? angle + 360 : angle;
};

const getRadialMetricScale = (metric: RadialRadiusMetric, width: number, height: number) => {
  switch (metric) {
    case 'max':
      return Math.max(width, height);
    case 'diagonalHalf':
      return Math.hypot(width, height) * 0.5;
    case 'min':
    default:
      return Math.min(width, height);
  }
};

const getBandMetricScale = (metric: BandRadiusMetric, width: number, height: number) => (
  metric === 'pixelMax'
    ? Math.max(width, height)
    : 1
);

const getBandGeometry = (
  width: number,
  height: number,
  centerX: number,
  centerY: number,
  radius: number,
  angle: number,
  radiusMetric: BandRadiusMetric,
) => {
  const centerPxX = centerX * width;
  const centerPxY = centerY * height;

  if (radiusMetric === 'pixelMax') {
    const angleRad = angle * Math.PI / 180;
    const scale = Math.max(width, height);
    const offsetX = Math.cos(angleRad) * radius * scale;
    const offsetY = Math.sin(angleRad) * radius * scale;
    return {
      centerPxX,
      centerPxY,
      positiveX: centerPxX + offsetX,
      positiveY: centerPxY + offsetY,
      negativeX: centerPxX - offsetX,
      negativeY: centerPxY - offsetY,
      lineAngle: normalizeAngle(angle + 90),
      lineLength: Math.hypot(width, height) * 2.2,
    };
  }

  const angleRad = angle * Math.PI / 180;
  const normalX = Math.cos(angleRad) / Math.max(1, width);
  const normalY = Math.sin(angleRad) / Math.max(1, height);
  const normalLengthSquared = Math.max(1e-7, normalX * normalX + normalY * normalY);
  const offsetX = (normalX * radius) / normalLengthSquared;
  const offsetY = (normalY * radius) / normalLengthSquared;
  const tangentX = -normalY;
  const tangentY = normalX;

  return {
    centerPxX,
    centerPxY,
    positiveX: centerPxX + offsetX,
    positiveY: centerPxY + offsetY,
    negativeX: centerPxX - offsetX,
    negativeY: centerPxY - offsetY,
    lineAngle: normalizeAngle(Math.atan2(tangentY, tangentX) * 180 / Math.PI),
    lineLength: Math.hypot(width, height) * 2.6,
  };
};

export function CanvasControlOverlay(props: CanvasControlOverlayProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const latestPropsRef = useRef<CanvasControlOverlayProps>(props);
  const [dragHandle, setDragHandle] = useState<DragHandle | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const isActive = isHovered || dragHandle !== null;

  useEffect(() => {
    latestPropsRef.current = props;
  }, [props]);

  useEffect(() => {
    if (!props.open) {
      setDragHandle(null);
      setIsHovered(false);
    }
  }, [props.open]);

  const readPointer = useCallback((clientX: number, clientY: number): PointerPoint | null => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const pixelX = clamp(clientX - rect.left, 0, rect.width);
    const pixelY = clamp(clientY - rect.top, 0, rect.height);
    return {
      normX: clamp(pixelX / rect.width, 0, 1),
      normY: clamp(pixelY / rect.height, 0, 1),
      pixelX,
      pixelY,
      width: rect.width,
      height: rect.height,
    };
  }, []);

  useEffect(() => {
    if (!dragHandle) return;

    const onPointerMove = (event: PointerEvent) => {
      event.preventDefault();
      const current = latestPropsRef.current;
      const point = readPointer(event.clientX, event.clientY);
      if (!current.open || !point) return;

      if (current.variant === 'radial') {
        if (dragHandle === 'center') {
          const snappedPoint = current.guideMode
            ? snapCanvasPoint(point.normX, point.normY, point.width, point.height, current.guideMode)
            : { x: point.normX, y: point.normY };
          current.onChange({
            centerX: snappedPoint.x,
            centerY: snappedPoint.y,
            radius: current.radius,
          });
          return;
        }

        if (current.showRadius === false) {
          return;
        }

        const centerPxX = current.centerX * point.width;
        const centerPxY = current.centerY * point.height;
        const radiusPx = Math.hypot(point.pixelX - centerPxX, point.pixelY - centerPxY);
        const scale = Math.max(1, getRadialMetricScale(current.radiusMetric, point.width, point.height));
        const nextRadius = clamp(
          radiusPx / scale,
          current.minRadius ?? 0.02,
          current.maxRadius ?? 1.25,
        );

        current.onChange({
          centerX: current.centerX,
          centerY: current.centerY,
          radius: nextRadius,
        });
        return;
      }

      if (dragHandle === 'center') {
        const snappedPoint = current.guideMode
          ? snapCanvasPoint(point.normX, point.normY, point.width, point.height, current.guideMode)
          : { x: point.normX, y: point.normY };
        current.onChange({
          centerX: snappedPoint.x,
          centerY: snappedPoint.y,
          radius: current.radius,
          angle: current.angle,
        });
        return;
      }

      const centerPxX = current.centerX * point.width;
      const centerPxY = current.centerY * point.height;
      const dx = point.pixelX - centerPxX;
      const dy = point.pixelY - centerPxY;
      if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return;

      let nextAngle = current.angle;
      let nextRadius = current.radius;

      if (current.radiusMetric === 'pixelMax') {
        nextAngle = normalizeAngle(Math.atan2(dy, dx) * 180 / Math.PI);
        nextRadius = clamp(
          Math.hypot(dx, dy) / Math.max(1, getBandMetricScale(current.radiusMetric, point.width, point.height)),
          current.minRadius ?? 0.02,
          current.maxRadius ?? 1.25,
        );
      } else {
        nextAngle = normalizeAngle(Math.atan2(dy * point.height, dx * point.width) * 180 / Math.PI);
        const angleRad = nextAngle * Math.PI / 180;
        const normalX = Math.cos(angleRad) / Math.max(1, point.width);
        const normalY = Math.sin(angleRad) / Math.max(1, point.height);
        nextRadius = clamp(
          Math.abs(normalX * dx + normalY * dy),
          current.minRadius ?? 0.01,
          current.maxRadius ?? 0.5,
        );
      }

      current.onChange({
        centerX: current.centerX,
        centerY: current.centerY,
        radius: nextRadius,
        angle: nextAngle,
      });
    };

    const onPointerUp = () => {
      setDragHandle(null);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [dragHandle, readPointer]);

  const startDrag = useCallback((handle: DragHandle, event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!latestPropsRef.current.open) return;
    setDragHandle(handle);
  }, []);

  if (!props.open) return null;

  if (props.variant === 'radial') {
    const scale = getRadialMetricScale(props.radiusMetric, props.frameWidth, props.frameHeight);
    const radiusPx = Math.max(12, props.radius * scale);
    const centerPxX = props.centerX * props.frameWidth;
    const centerPxY = props.centerY * props.frameHeight;
    const showRadius = props.showRadius !== false;

    return (
      <div
        ref={surfaceRef}
        className="absolute inset-0 z-30 pointer-events-none touch-none select-none"
        onPointerEnter={() => setIsHovered(true)}
        onPointerLeave={() => setIsHovered(false)}
      >
        {showRadius ? (
          <div
            className="absolute rounded-full"
            style={{
              left: `${centerPxX - radiusPx}px`,
              top: `${centerPxY - radiusPx}px`,
              width: `${radiusPx * 2}px`,
              height: `${radiusPx * 2}px`,
              border: `1.5px solid color-mix(in oklab, ${props.accentColor} ${isActive ? '88%' : '42%'}, white)`,
              boxShadow: isActive
                ? `0 0 0 1px color-mix(in oklab, ${props.accentColor} 28%, transparent), inset 0 0 0 999px color-mix(in oklab, ${props.accentColor} 8%, transparent)`
                : 'inset 0 0 0 999px color-mix(in oklab, white 3%, transparent)',
              opacity: isActive ? 1 : 0.55,
              transition: 'opacity 180ms ease, box-shadow 180ms ease, border-color 180ms ease',
            }}
          />
        ) : null}
        <div
          className="absolute top-0 bottom-0 w-px"
          style={{
            left: `${props.centerX * 100}%`,
            backgroundColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '52%' : '18%'}, white)`,
            opacity: isActive ? 0.85 : 0.35,
            transition: 'opacity 180ms ease, background-color 180ms ease',
          }}
        />
        <div
          className="absolute left-0 right-0 h-px"
          style={{
            top: `${props.centerY * 100}%`,
            backgroundColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '52%' : '18%'}, white)`,
            opacity: isActive ? 0.85 : 0.35,
            transition: 'opacity 180ms ease, background-color 180ms ease',
          }}
        />
        <div
          className="absolute size-[16px] -translate-x-1/2 -translate-y-1/2 rounded-full border pointer-events-auto cursor-grab active:cursor-grabbing"
          style={{
            left: `${props.centerX * 100}%`,
            top: `${props.centerY * 100}%`,
            backgroundColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '22%' : '10%'}, white)`,
            borderColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '90%' : '54%'}, white)`,
            boxShadow: isActive
              ? `0 0 0 1px color-mix(in oklab, ${props.accentColor} 34%, transparent), 0 0 18px color-mix(in oklab, ${props.accentColor} 32%, transparent)`
              : `0 0 0 1px color-mix(in oklab, ${props.accentColor} 12%, transparent)`,
            opacity: isActive ? 1 : 0.72,
            transition: 'opacity 180ms ease, background-color 180ms ease, border-color 180ms ease, box-shadow 180ms ease',
          }}
          onPointerDown={(event) => startDrag('center', event)}
        />
        {showRadius ? (
          <div
            className="absolute size-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full border pointer-events-auto cursor-pointer"
            style={{
              left: `${((centerPxX + radiusPx) / Math.max(1, props.frameWidth)) * 100}%`,
              top: `${props.centerY * 100}%`,
              backgroundColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '18%' : '8%'}, white)`,
              borderColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '82%' : '44%'}, white)`,
              boxShadow: isActive
                ? `0 0 0 1px color-mix(in oklab, ${props.accentColor} 28%, transparent)`
                : `0 0 0 1px color-mix(in oklab, ${props.accentColor} 10%, transparent)`,
              opacity: isActive ? 0.96 : 0.58,
              transition: 'opacity 180ms ease, background-color 180ms ease, border-color 180ms ease, box-shadow 180ms ease',
            }}
            onPointerDown={(event) => startDrag('radius', event)}
          />
        ) : null}
        {props.label ? (
          <div
            className="absolute left-[10px] top-[10px] rounded-squircle-sm px-[8px] py-[5px] pointer-events-none"
            style={{
              backgroundColor: `color-mix(in oklab, ${props.accentColor} 10%, white 90%)`,
              border: `1px solid color-mix(in oklab, ${props.accentColor} 18%, white)`,
              color: 'oklch(0.3 0.02 180 / 0.82)',
              fontFamily: props.fontFamily,
              fontFeatureSettings: props.fontFeatureSettings,
              fontSize: '12px',
              lineHeight: '14px',
              opacity: isActive ? 0.96 : 0,
              transform: `translateY(${isActive ? '0px' : '-4px'})`,
              transition: 'opacity 160ms ease, transform 160ms ease',
            }}
          >
            {props.label}
          </div>
        ) : null}
      </div>
    );
  }

  const geometry = getBandGeometry(
    props.frameWidth,
    props.frameHeight,
    props.centerX,
    props.centerY,
    props.radius,
    props.angle,
    props.radiusMetric,
  );

  const renderBandLine = (x: number, y: number, opacity: number) => (
    <div
      key={`${x}-${y}-${opacity}`}
      className="absolute h-px -translate-x-1/2 -translate-y-1/2"
      style={{
        left: `${x}px`,
        top: `${y}px`,
        width: `${geometry.lineLength}px`,
        transform: `translate(-50%, -50%) rotate(${geometry.lineAngle}deg)`,
        transformOrigin: 'center center',
        backgroundColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? `${Math.round(opacity * 100)}%` : `${Math.round(opacity * 32)}%`}, white)`,
        boxShadow: isActive && opacity > 0.4 ? `0 0 0 1px color-mix(in oklab, ${props.accentColor} 24%, transparent)` : 'none',
        opacity: isActive ? 1 : 0.48,
        transition: 'opacity 180ms ease, background-color 180ms ease, box-shadow 180ms ease',
      }}
    />
  );

  return (
    <div
      ref={surfaceRef}
      className="absolute inset-0 z-30 pointer-events-none touch-none select-none"
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => setIsHovered(false)}
    >
      {renderBandLine(geometry.centerPxX, geometry.centerPxY, 0.68)}
      {renderBandLine(geometry.positiveX, geometry.positiveY, 0.36)}
      {renderBandLine(geometry.negativeX, geometry.negativeY, 0.36)}
      <div
        className="absolute size-[16px] -translate-x-1/2 -translate-y-1/2 rounded-full border pointer-events-auto cursor-grab active:cursor-grabbing"
        style={{
          left: `${props.centerX * 100}%`,
          top: `${props.centerY * 100}%`,
          backgroundColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '22%' : '10%'}, white)`,
          borderColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '90%' : '54%'}, white)`,
          boxShadow: isActive
            ? `0 0 0 1px color-mix(in oklab, ${props.accentColor} 34%, transparent), 0 0 18px color-mix(in oklab, ${props.accentColor} 32%, transparent)`
            : `0 0 0 1px color-mix(in oklab, ${props.accentColor} 12%, transparent)`,
          opacity: isActive ? 1 : 0.72,
          transition: 'opacity 180ms ease, background-color 180ms ease, border-color 180ms ease, box-shadow 180ms ease',
        }}
        onPointerDown={(event) => startDrag('center', event)}
      />
      <div
        className="absolute size-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full border pointer-events-auto cursor-pointer"
        style={{
          left: `${geometry.positiveX}px`,
          top: `${geometry.positiveY}px`,
          backgroundColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '18%' : '8%'}, white)`,
          borderColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '82%' : '44%'}, white)`,
          boxShadow: isActive
            ? `0 0 0 1px color-mix(in oklab, ${props.accentColor} 28%, transparent)`
            : `0 0 0 1px color-mix(in oklab, ${props.accentColor} 10%, transparent)`,
          opacity: isActive ? 0.96 : 0.58,
          transition: 'opacity 180ms ease, background-color 180ms ease, border-color 180ms ease, box-shadow 180ms ease',
        }}
        onPointerDown={(event) => startDrag('positive', event)}
      />
      <div
        className="absolute size-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full border pointer-events-auto cursor-pointer"
        style={{
          left: `${geometry.negativeX}px`,
          top: `${geometry.negativeY}px`,
          backgroundColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '18%' : '8%'}, white)`,
          borderColor: `color-mix(in oklab, ${props.accentColor} ${isActive ? '82%' : '44%'}, white)`,
          boxShadow: isActive
            ? `0 0 0 1px color-mix(in oklab, ${props.accentColor} 28%, transparent)`
            : `0 0 0 1px color-mix(in oklab, ${props.accentColor} 10%, transparent)`,
          opacity: isActive ? 0.96 : 0.58,
          transition: 'opacity 180ms ease, background-color 180ms ease, border-color 180ms ease, box-shadow 180ms ease',
        }}
        onPointerDown={(event) => startDrag('negative', event)}
      />
      {props.label ? (
        <div
          className="absolute left-[10px] top-[10px] rounded-squircle-sm px-[8px] py-[5px] pointer-events-none"
            style={{
            backgroundColor: `color-mix(in oklab, ${props.accentColor} 10%, white 90%)`,
            border: `1px solid color-mix(in oklab, ${props.accentColor} 18%, white)`,
            color: 'oklch(0.3 0.02 180 / 0.82)',
            fontFamily: props.fontFamily,
            fontFeatureSettings: props.fontFeatureSettings,
            fontSize: '12px',
            lineHeight: '14px',
            opacity: isActive ? 0.96 : 0,
            transform: `translateY(${isActive ? '0px' : '-4px'})`,
            transition: 'opacity 160ms ease, transform 160ms ease',
          }}
        >
          {props.label}
        </div>
      ) : null}
    </div>
  );
}
