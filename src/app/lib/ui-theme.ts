export type UIThemeId = 'dark' | 'light';

export const THEME_DEFAULT_STAGE_BG: Record<UIThemeId, string> = {
  dark: '#1a1819',
  light: '#eceaf2',
};

export const normalizeThemeColorLiteral = (value: string) => value.trim().toLowerCase();

export const readActiveUITheme = (): UIThemeId => {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.dataset.uiTheme === 'light' ? 'light' : 'dark';
};

export const getThemeDefaultStageBg = (theme: UIThemeId = readActiveUITheme()) => THEME_DEFAULT_STAGE_BG[theme];
