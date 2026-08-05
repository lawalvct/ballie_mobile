export const colors = {
  primary: '#6D3BF5',
  primaryDark: '#4D24C8',
  primarySoft: '#F2EDFF',
  secondary: '#18B982',
  secondarySoft: '#E8FAF4',
  warning: '#F5A524',
  warningSoft: '#FFF7E8',
  danger: '#E5484D',
  dangerSoft: '#FFF0F0',
  ink: '#172033',
  inkMuted: '#687086',
  border: '#E5E7EF',
  surface: '#FFFFFF',
  canvas: '#F7F8FC',
  white: '#FFFFFF',
  black: '#10131A',
} as const;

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
