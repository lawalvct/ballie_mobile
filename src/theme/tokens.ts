export const lightColors = {
  primary: '#6D3BF5',
  primaryDark: '#4D24C8',
  primarySoft: '#F2EDFF',
  secondary: '#18B982',
  secondarySoft: '#E8FAF4',
  warning: '#F5A524',
  warningSoft: '#FFF7E8',
  danger: '#E5484D',
  dangerSoft: '#FFF0F0',
  pink: '#E24A90',
  pinkSoft: '#FFF0F7',
  orange: '#E8891C',
  orangeSoft: '#FFF6E9',
  warningInk: '#835000',
  ink: '#172033',
  inkMuted: '#687086',
  border: '#E5E7EF',
  surface: '#FFFFFF',
  canvas: '#F7F8FC',
  white: '#FFFFFF',
  black: '#10131A',
} as const;

export type ThemeColors = { [Key in keyof typeof lightColors]: string };

export const darkColors: ThemeColors = {
  primary: '#9B7BFF',
  primaryDark: '#7C55F6',
  primarySoft: '#292044',
  secondary: '#3DD6A1',
  secondarySoft: '#153A31',
  warning: '#F7B955',
  warningSoft: '#3C2D17',
  danger: '#FF747A',
  dangerSoft: '#3D2027',
  pink: '#FF76B6',
  pinkSoft: '#3D2031',
  orange: '#FFB45C',
  orangeSoft: '#3B2B19',
  warningInk: '#FFD28A',
  ink: '#F4F6FB',
  inkMuted: '#A8B0C2',
  border: '#30394D',
  surface: '#182033',
  canvas: '#0F1522',
  white: '#FFFFFF',
  black: '#090D16',
};

// Kept for non-visual utilities while screens migrate through useAppTheme.
export const colors = lightColors;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 10,
  md: 16,
  lg: 24,
  pill: 999,
} as const;

export const shadow = {
  card: {
    shadowColor: '#151A2D',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.07,
    shadowRadius: 18,
    elevation: 3,
  },
} as const;
