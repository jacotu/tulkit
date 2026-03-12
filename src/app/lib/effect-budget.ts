import { getRenderProfile, type RenderTier } from './render-profile';

export interface EffectBudget {
  tier: RenderTier;
  pixelCount: number;
  countFactor: number;
  detailFactor: number;
  isCapped: boolean;
}

type CountBudgetMode = 'round' | 'floor' | 'ceil';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function getEffectBudget({
  pixelCount,
  forExport = false,
}: {
  pixelCount: number;
  forExport?: boolean;
}): EffectBudget {
  const safePixels = Math.max(1, pixelCount);

  if (forExport || typeof window === 'undefined') {
    return {
      tier: 'high',
      pixelCount: safePixels,
      countFactor: 1,
      detailFactor: 1,
      isCapped: false,
    };
  }

  const profile = getRenderProfile();
  let factor = profile.tier === 'low'
    ? 0.58
    : profile.tier === 'balanced'
      ? 0.76
      : 0.92;

  if (safePixels > 2_400_000) factor *= 0.58;
  else if (safePixels > 1_800_000) factor *= 0.68;
  else if (safePixels > 1_250_000) factor *= 0.8;
  else if (safePixels > 850_000) factor *= 0.9;

  if (profile.prefersReducedMotion) factor *= 0.94;

  const countFactor = clamp(factor, 0.42, 1);
  const detailFactor = clamp(0.52 + countFactor * 0.48, 0.54, 1);

  return {
    tier: profile.tier,
    pixelCount: safePixels,
    countFactor,
    detailFactor,
    isCapped: countFactor < 0.999,
  };
}

export function budgetCount(
  value: number,
  budget: EffectBudget,
  min: number,
  max: number = value,
  mode: CountBudgetMode = 'round',
): number {
  const scaled = value * budget.countFactor;
  const rounded = mode === 'floor'
    ? Math.floor(scaled)
    : mode === 'ceil'
      ? Math.ceil(scaled)
      : Math.round(scaled);
  return clamp(rounded, min, max);
}

export function budgetDetail(
  value: number,
  budget: EffectBudget,
  min: number,
  max: number = value,
  weight = 1,
): number {
  const factor = clamp(1 - (1 - budget.detailFactor) * weight, 0.5, 1);
  return clamp(value * factor, min, max);
}
