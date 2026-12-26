import type { AppearanceColors, AppearanceSettings } from './types';

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  isDark: boolean;
  colors: AppearanceColors;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'typora-light',
    name: 'Typora Light',
    description: '白纸、暖灰侧栏、墨蓝强调色',
    isDark: false,
    colors: {
      bg: '#f4f3f0',
      sidebar: '#f8f7f4',
      paper: '#ffffff',
      text: '#2e2c2a',
      muted: '#8b8781',
      border: '#e5e1da',
      accent: '#3f6b8a',
      accentSoft: 'rgba(63, 107, 138, 0.10)',
      codeBg: '#f5f3ef',
      selection: 'rgba(63, 107, 138, 0.18)',
    },
  },
  {
    id: 'typora-dark',
    name: 'Typora Dark',
    description: '安静的深色纸面',
    isDark: true,
    colors: {
      bg: '#1c1b1a',
      sidebar: '#211f1d',
      paper: '#1e1d1b',
      text: '#d7d3cd',
      muted: '#8f8981',
      border: '#35312c',
      accent: '#83b0d2',
      accentSoft: 'rgba(131, 176, 210, 0.12)',
      codeBg: '#272522',
      selection: 'rgba(131, 176, 210, 0.25)',
    },
  },
  {
    id: 'paper',
    name: 'Paper',
    description: '带一点日光的奶油纸',
    isDark: false,
    colors: {
      bg: '#ece5d9',
      sidebar: '#f4eee3',
      paper: '#fbf7ee',
      text: '#3a342b',
      muted: '#8a7e6c',
      border: '#e0d6c5',
      accent: '#9a6b3d',
      accentSoft: 'rgba(154, 107, 61, 0.12)',
      codeBg: '#f2eadc',
      selection: 'rgba(154, 107, 61, 0.20)',
    },
  },
  {
    id: 'newsprint',
    name: 'Newsprint',
    description: '旧报纸的油墨与纸色',
    isDark: false,
    colors: {
      bg: '#f0ece2',
      sidebar: '#f7f3e9',
      paper: '#fbf8f1',
      text: '#3b342a',
      muted: '#92856f',
      border: '#e3dac8',
      accent: '#b4552e',
      accentSoft: 'rgba(180, 85, 46, 0.12)',
      codeBg: '#f4eddf',
      selection: 'rgba(180, 85, 46, 0.18)',
    },
  },
  {
    id: 'nord',
    name: 'Nord',
    description: '冷灰蓝的夜间配色',
    isDark: true,
    colors: {
      bg: '#2b303b',
      sidebar: '#2f3542',
      paper: '#2e3440',
      text: '#d8dee9',
      muted: '#8e99ab',
      border: '#3b4252',
      accent: '#88c0d0',
      accentSoft: 'rgba(136, 192, 208, 0.12)',
      codeBg: '#272c36',
      selection: 'rgba(136, 192, 208, 0.25)',
    },
  },
  {
    id: 'solarized-light',
    name: 'Solarized',
    description: '经典的暖纸与蓝绿色',
    isDark: false,
    colors: {
      bg: '#eee8d5',
      sidebar: '#f5f0e1',
      paper: '#fdf6e3',
      text: '#586e75',
      muted: '#93a1a1',
      border: '#e1d9c0',
      accent: '#268bd2',
      accentSoft: 'rgba(38, 139, 210, 0.12)',
      codeBg: '#f3edda',
      selection: 'rgba(38, 139, 210, 0.18)',
    },
  },
  {
    id: 'github',
    name: 'GitHub',
    description: 'Typora 默认主题的清爽感',
    isDark: false,
    colors: {
      bg: '#f6f8fa',
      sidebar: '#ffffff',
      paper: '#ffffff',
      text: '#24292f',
      muted: '#6e7781',
      border: '#d0d7de',
      accent: '#0969da',
      accentSoft: 'rgba(9, 105, 218, 0.10)',
      codeBg: '#f6f8fa',
      selection: 'rgba(9, 105, 218, 0.15)',
    },
  },
];

export function getPreset(id: string): ThemePreset | undefined {
  return THEME_PRESETS.find((preset) => preset.id === id);
}

export function presetColors(id: string): AppearanceColors {
  return { ...(getPreset(id)?.colors || THEME_PRESETS[0].colors) };
}

export function appearanceFromPreset(preset: ThemePreset, base: AppearanceSettings): AppearanceSettings {
  return {
    ...base,
    preset: preset.id,
    isDark: preset.isDark,
    colors: { ...preset.colors },
  };
}

export function applyAppearance(appearance: AppearanceSettings): void {
  const root = document.documentElement;
  const c = appearance.colors;

  root.style.setProperty('--bg', c.bg);
  root.style.setProperty('--sidebar-bg', c.sidebar);
  root.style.setProperty('--paper', c.paper);
  root.style.setProperty('--text', c.text);
  root.style.setProperty('--muted', c.muted);
  root.style.setProperty('--border', c.border);
  root.style.setProperty('--accent', c.accent);
  root.style.setProperty('--accent-soft', c.accentSoft);
  root.style.setProperty('--code-bg', c.codeBg);
  root.style.setProperty('--selection', c.selection);

  root.style.setProperty('--font-ui', appearance.fontUi);
  root.style.setProperty('--font-editor', appearance.fontEditor);
  root.style.setProperty('--font-mono', appearance.fontMono);
  root.style.setProperty('--font-size', `${appearance.fontSize}px`);
  root.style.setProperty('--ui-scale', String(appearance.uiScale || 1.1));
  root.style.setProperty('--line-height', String(appearance.lineHeight));
  root.style.setProperty('--content-width', `${appearance.contentWidth}px`);
  root.style.setProperty('--sidebar-width', `${appearance.sidebarWidth}px`);
  root.style.setProperty('--radius', `${appearance.radius}px`);

  root.dataset.theme = appearance.isDark ? 'dark' : 'light';
  root.style.colorScheme = appearance.isDark ? 'dark' : 'light';

  let customStyle = document.getElementById('inkstore-custom-css') as HTMLStyleElement | null;
  if (!customStyle) {
    customStyle = document.createElement('style');
    customStyle.id = 'inkstore-custom-css';
    document.head.appendChild(customStyle);
  }
  customStyle.textContent = appearance.customCss || '';
}

export function isHexColor(value: string): boolean {
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value.trim());
}

export function hexToRgba(hex: string, alpha: number): string {
  const value = hex.trim();
  if (!isHexColor(value)) return `rgba(63, 107, 138, ${alpha})`;
  let body = value.slice(1);
  if (body.length === 3 || body.length === 4) {
    body = body
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  const r = parseInt(body.slice(0, 2), 16);
  const g = parseInt(body.slice(2, 4), 16);
  const b = parseInt(body.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
