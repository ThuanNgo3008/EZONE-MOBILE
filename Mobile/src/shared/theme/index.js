/** Light is the only implemented theme. Consumers use semantic roles, not palette literals. */
export const colors = Object.freeze({
  primary: '#6546C4',
  primaryPressed: '#50349F',
  onPrimary: '#FFFFFF',
  accent: '#9274F4',
  lavender: '#EDE7FA',
  lavenderPressed: '#DDD3F3',
  background: '#F8F7FC',
  surface: '#FFFFFF',
  surfacePressed: '#F0EDF6',
  text: '#24202F',
  textSecondary: '#666176',
  outline: '#80758F',
  divider: '#E4DFEB',
  secondary: '#37665F',
  secondaryContainer: '#E5F0ED',
  success: '#226347',
  successContainer: '#E9F5ED',
  warning: '#795000',
  warningContainer: '#FFF3D6',
  error: '#A92F3A',
  errorPressed: '#8D2630',
  errorContainer: '#FDECEE',
  feedbackText: '#4B3979',
  feedbackSurface: '#F2EDF9',
  feedbackOutline: '#7761A7',
  info: '#285B8F',
  infoContainer: '#EAF2FC',
  disabledForeground: '#666176',
  disabledContainer: '#EBE8F0',
  focusRing: '#6546C4',
  scrim: 'rgba(24,18,36,0.40)',
});
export const spacing = Object.freeze({
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  section: 40,
  touch: 48,
});
export const radii = Object.freeze({
  small: 8,
  control: 12,
  card: 16,
  sheet: 24,
  pill: 999,
});
// Native system fonts keep Android language/diacritic coverage without font assets.
export const typography = Object.freeze(
  Object.fromEntries(
    Object.entries({
      display: [32, 40, '700'],
      headline: [28, 36, '700'],
      titleLarge: [24, 32, '700'],
      titleMedium: [20, 28, '600'],
      titleSmall: [16, 24, '600'],
      bodyLarge: [16, 24, '400'],
      bodyMedium: [14, 20, '400'],
      labelLarge: [14, 20, '600'],
      labelSmall: [12, 16, '500'],
    }).map(([name, [fontSize, lineHeight, fontWeight]]) => [
      name,
      Object.freeze({ fontSize, lineHeight, fontWeight }),
    ]),
  ),
);
export const elevation = Object.freeze({
  flat: 0,
  card: 1,
  floating: 3,
  dialog: 6,
});
export const interaction = Object.freeze({
  touchTarget: 48,
  buttonHeight: 52,
  inputHeight: 56,
  focusBorder: 2,
});
export const lightTheme = Object.freeze({
  mode: 'light',
  colors,
  typography,
  spacing,
  radii,
  elevation,
  interaction,
});
// A future dark theme can implement the same roles after separate visual validation.
export const theme = lightTheme;
