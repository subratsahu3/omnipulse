export type TuiThemeId =
  | "obsidian"
  | "catppuccin"
  | "tokyo-night"
  | "dracula"
  | "gruvbox"
  | "nord"
  | "solarized"
  | "monokai"
  | "matrix";

export interface TuiTheme {
  id: TuiThemeId;
  name: string;
  bg: string;
  panelBg: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentBg: string;
  badgeText: string;
}

export const TUI_THEMES: Record<TuiThemeId, TuiTheme> = {
  obsidian: {
    id: "obsidian",
    name: "Obsidian",
    bg: "#09090b",
    panelBg: "#111218",
    border: "#27272a",
    text: "#f4f4f5",
    muted: "#a1a1aa",
    accent: "#818cf8",
    accentBg: "rgba(99, 102, 241, 0.18)",
    badgeText: "#34d399",
  },
  catppuccin: {
    id: "catppuccin",
    name: "Catppuccin Mocha",
    bg: "#1e1e2e",
    panelBg: "#181825",
    border: "#313244",
    text: "#cdd6f4",
    muted: "#a6adc8",
    accent: "#cba6f7",
    accentBg: "rgba(203, 166, 247, 0.16)",
    badgeText: "#a6e3a1",
  },
  "tokyo-night": {
    id: "tokyo-night",
    name: "Tokyo Night",
    bg: "#1a1b26",
    panelBg: "#16161e",
    border: "#292e42",
    text: "#c0caf5",
    muted: "#7aa2f7",
    accent: "#7dcfff",
    accentBg: "rgba(125, 207, 255, 0.14)",
    badgeText: "#9ece6a",
  },
  dracula: {
    id: "dracula",
    name: "Dracula",
    bg: "#282a36",
    panelBg: "#21222c",
    border: "#44475a",
    text: "#f8f8f2",
    muted: "#bd93f9",
    accent: "#ff79c6",
    accentBg: "rgba(255, 121, 198, 0.16)",
    badgeText: "#50fa7b",
  },
  gruvbox: {
    id: "gruvbox",
    name: "Gruvbox Dark",
    bg: "#282828",
    panelBg: "#1d2021",
    border: "#504945",
    text: "#ebdbb2",
    muted: "#a89984",
    accent: "#fabd2f",
    accentBg: "rgba(250, 189, 47, 0.16)",
    badgeText: "#b8bb26",
  },
  nord: {
    id: "nord",
    name: "Nord",
    bg: "#2e3440",
    panelBg: "#242933",
    border: "#434c5e",
    text: "#eceff4",
    muted: "#88c0d0",
    accent: "#8fbcbb",
    accentBg: "rgba(143, 188, 187, 0.16)",
    badgeText: "#a3be8c",
  },
  solarized: {
    id: "solarized",
    name: "Solarized Dark",
    bg: "#002b36",
    panelBg: "#073642",
    border: "#586e75",
    text: "#fdf6e3",
    muted: "#93a1a1",
    accent: "#2aa198",
    accentBg: "rgba(42, 161, 152, 0.18)",
    badgeText: "#859900",
  },
  monokai: {
    id: "monokai",
    name: "Monokai Pro",
    bg: "#2d2a2e",
    panelBg: "#221f22",
    border: "#5b595c",
    text: "#fcfcfa",
    muted: "#939293",
    accent: "#ffd866",
    accentBg: "rgba(255, 216, 102, 0.16)",
    badgeText: "#a9dc76",
  },
  matrix: {
    id: "matrix",
    name: "Matrix CRT",
    bg: "#020a04",
    panelBg: "#041408",
    border: "#0f3d1c",
    text: "#4ade80",
    muted: "#22c55e",
    accent: "#86efac",
    accentBg: "rgba(74, 222, 128, 0.14)",
    badgeText: "#bbf7d0",
  },
};

export const TUI_THEME_LIST = Object.values(TUI_THEMES);
