import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';

type HoverJitterHeadingProps = {
  text: string;
  className?: string;
  intensity?: number;
};

type GlyphPose = {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotate: number;
  duration: number;
  delay: number;
  transformOrigin: string;
};

const NEUTRAL_POSE: GlyphPose = {
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  rotate: 0,
  duration: 0.88,
  delay: 0,
  transformOrigin: '50% 72%',
};

function hashString(input: string) {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = Math.imul(value ^ (value >>> 15), value | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function createGlyphPose(
  baseSeed: number,
  index: number,
  phase: number,
  total: number,
  intensity: number,
): GlyphPose {
  const random = mulberry32(baseSeed + (index + 1) * 1597 + phase * 7919);
  const spreadT = total > 1 ? (index / (total - 1)) * 2 - 1 : 0;
  const activeWeight = random() > 0.56 ? 1 : 0.35;
  const activity = intensity * activeWeight;
  const spreadStrength = Math.abs(spreadT);
  const arcBias = (1 - (spreadT * spreadT)) * (random() * 2 - 1);
  const expansion = 2.2 + phase * 1.3;
  const pathSelector = random();
  const directionX = random() > 0.5 ? 1 : -1;
  const directionY = random() > 0.5 ? 1 : -1;
  const depthBias = 0.45 + random() * 1.05;
  const sizeBias = random() > 0.5 ? 1 : -1;
  const impulse = Math.sin((phase + 1) * 0.68 + index * 0.61);
  const lateralWave = Math.cos((phase + 1) * 0.41 + index * 0.93);
  const verticalWave = Math.sin((phase + 1) * 0.53 + index * 0.79);

  let x = (random() - 0.5) * 5.4 * activity;
  let y = (random() - 0.5) * 4.8 * activity;

  if (pathSelector < 0.33) {
    x += directionX * (2.3 + spreadStrength * 11.6) * expansion * intensity;
    y += directionY * (1.6 + spreadStrength * 6.1) * expansion * 0.36 * intensity;
  } else if (pathSelector < 0.66) {
    x += lateralWave * (5.1 + spreadStrength * 7.2) * expansion * 0.5 * intensity;
    y += directionY * (3.4 + spreadStrength * 9.1) * expansion * 0.44 * intensity;
  } else {
    x += directionX * (1.4 + spreadStrength * 4.2) * expansion * 0.42 * intensity;
    y += verticalWave * (5.7 + spreadStrength * 10.8) * expansion * 0.54 * intensity;
  }

  x += arcBias * 2.8 * intensity;
  y += arcBias * 3.8 * intensity;

  const sizeEnvelope = 0.11 + spreadStrength * 0.09;
  const scaleX = Math.max(
    0.76,
    1 + (sizeEnvelope * sizeBias * intensity) + (random() - 0.5) * 0.08 * activity + impulse * 0.045 * intensity,
  );
  const scaleY = Math.max(
    0.76,
    1 - (sizeEnvelope * sizeBias * intensity * 0.78) + (random() - 0.5) * 0.07 * activity - impulse * 0.03 * intensity,
  );
  const layerScale = depthBias > 0.95 ? 1.08 + intensity * 0.03 : 0.92 - intensity * 0.02;

  return {
    x,
    y,
    scaleX: scaleX * layerScale,
    scaleY: scaleY * layerScale,
    rotate: (random() - 0.5) * 1.3 * activity + directionY * 0.45 * spreadStrength * intensity,
    duration: 1.45 + random() * 0.95,
    delay: random() * 0.32,
    transformOrigin: random() > 0.5 ? '50% 88%' : '50% 24%',
  };
}

function usePrefersReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(mediaQuery.matches);
    update();

    mediaQuery.addEventListener('change', update);
    return () => mediaQuery.removeEventListener('change', update);
  }, []);

  return reducedMotion;
}

export function HoverJitterHeading({
  text,
  className,
  intensity = 1,
}: HoverJitterHeadingProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [isHovered, setIsHovered] = useState(false);
  const [isArmed, setIsArmed] = useState(false);
  const [phase, setPhase] = useState(0);
  const [hoverSeedOffset, setHoverSeedOffset] = useState(0);
  const characters = useMemo(() => Array.from(text), [text]);
  const seed = useMemo(() => hashString(text), [text]);

  useEffect(() => {
    if (!isHovered || prefersReducedMotion) {
      setIsArmed(false);
      return;
    }

    const armDelay = window.setTimeout(() => {
      setHoverSeedOffset(Math.floor(Math.random() * 1_000_000));
      setIsArmed(true);
    }, 520);

    return () => window.clearTimeout(armDelay);
  }, [isHovered, prefersReducedMotion]);

  useEffect(() => {
    if (!isArmed || prefersReducedMotion) {
      setPhase(0);
      return;
    }

    let cancelled = false;
    let timeoutId: number | undefined;
    let localPhase = 0;

    const schedule = () => {
      if (cancelled) {
        return;
      }

      localPhase += 1;
      setPhase(localPhase);
      const random = mulberry32(seed + localPhase * 3571);
      const nextDelay = 1320 + random() * 1080;
      timeoutId = window.setTimeout(schedule, nextDelay);
    };

    timeoutId = window.setTimeout(schedule, 840);

    return () => {
      cancelled = true;
      if (typeof timeoutId === 'number') {
        window.clearTimeout(timeoutId);
      }
    };
  }, [isArmed, prefersReducedMotion, seed, hoverSeedOffset]);

  const hoverDepth = isArmed ? Math.min(1.84, 0.36 + phase * 0.2) * intensity : 0;
  const isSettling = !isHovered && phase > 0;

  return (
    <span
      aria-label={text}
      className={className}
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => {
        setIsHovered(false);
        setIsArmed(false);
      }}
      style={{
        display: 'inline',
        cursor: 'default',
      }}
    >
      {characters.map((character, index) => {
        if (character === ' ') {
          return <span key={`space-${index}`}>{character}</span>;
        }

        const pose = hoverDepth > 0 && !prefersReducedMotion
          ? createGlyphPose(seed + hoverSeedOffset, index, phase, characters.length, hoverDepth)
          : NEUTRAL_POSE;
        const transitionDuration = hoverDepth > 0
          ? pose.duration + 0.22
          : isSettling
            ? 1.18 + (index % 5) * 0.06
            : 0.82;
        const transitionDelay = hoverDepth > 0
          ? pose.delay
          : isSettling
            ? index * 0.006
            : 0;
        return (
          <motion.span
            key={`${character}-${index}`}
            aria-hidden="true"
            animate={{
              x: pose.x,
              y: pose.y,
              scaleX: pose.scaleX,
              scaleY: pose.scaleY,
              rotate: pose.rotate,
            }}
            transition={{
              type: 'tween',
              duration: transitionDuration,
              delay: transitionDelay,
              ease: hoverDepth > 0 ? [0.2, 0.9, 0.2, 1] : [0.22, 1, 0.36, 1],
            }}
            style={{
              display: 'inline-block',
              willChange: hoverDepth > 0 ? 'transform' : 'auto',
              transformOrigin: pose.transformOrigin,
            }}
          >
            {character}
          </motion.span>
        );
      })}
    </span>
  );
}
