// PikiPesa rebrand design tokens
export const colors = {
  bg: '#F3F0E8',          // Paper
  surface: '#FBFAF6',
  surfaceAlt: '#E4DFD3',  // tracks, segmented backgrounds
  primary: '#1A1916',     // Road Ink: primary buttons, active selections
  primaryDark: '#1A1916',
  accent: '#DCF24A',      // Reflector: savings moments, active tab, highlights
  accentSoft: '#F0F8C4',
  ink: '#1A1916',
  inkSecondary: '#57534A',
  inkBody: '#3A3731',
  inkMuted: '#8A857A',    // placeholders only
  inkOnDark: '#F3F0E8',
  inkOnDarkMuted: '#CFCABD',
  border: '#DCD6C8',
  divider: '#DCD6C8',
  danger: '#C4432E',      // Signal: warnings + sign out only
  white: '#FFFFFF',
  scrim: '#7E7B73',       // sheet backdrop
};

export const fonts = {
  display: 'Tanker-Regular',            // headings, labels, tabs, buttons
  serif: 'BespokeSerif-Regular',        // body
  serifMedium: 'BespokeSerif-Medium',   // money figures, list titles
  serifSemibold: 'BespokeSerif-Bold',   // emphasis
  serifItalic: 'BespokeSerif-Italic',
  wordmark: 'ClashGrotesk-Semibold',    // logo wordmark only
};

export const type = {
  screenTitle: { fontFamily: fonts.display, fontSize: 44, lineHeight: 56 },
  greeting:    { fontFamily: fonts.display, fontSize: 44, lineHeight: 56 },
  section:     { fontFamily: fonts.display, fontSize: 24, lineHeight: 31 },
  cardTitle:   { fontFamily: fonts.display, fontSize: 19, lineHeight: 25 },
  label:       { fontFamily: fonts.display, fontSize: 13, lineHeight: 18, letterSpacing: 0.65, textTransform: 'uppercase' as const, color: '#57534A' },
  button:      { fontFamily: fonts.display, fontSize: 21, lineHeight: 28, letterSpacing: 0.4 },
  tab:         { fontFamily: fonts.display, fontSize: 13.5, lineHeight: 18, letterSpacing: 0.4 },
  balance:     { fontFamily: fonts.serifMedium, fontSize: 58, lineHeight: 74, letterSpacing: -1.45, fontVariant: ['tabular-nums' as const] },
  amountLg:    { fontFamily: fonts.serifMedium, fontSize: 52, lineHeight: 66, letterSpacing: -1.5, fontVariant: ['tabular-nums' as const] },
  metric:      { fontFamily: fonts.serifMedium, fontSize: 26, lineHeight: 34, letterSpacing: -0.5, fontVariant: ['tabular-nums' as const] },
  body:        { fontFamily: fonts.serif, fontSize: 15.5, lineHeight: 23 },
  bodySm:      { fontFamily: fonts.serif, fontSize: 13.5, lineHeight: 19 },
  meta:        { fontFamily: fonts.serifItalic, fontSize: 14.5 },
  mono:        { fontFamily: 'Menlo', fontSize: 11.5 },
} as const;

export const radius = { xs: 9, sm: 14, md: 18, lg: 20, xl: 24, hero: 28, sheet: 30, pill: 999 };
export const spacing = { xs: 6, sm: 10, md: 14, lg: 18, xl: 24 };
export const border = { hairline: 1, control: 1.5, plate: 2.5 };

// Flat design: no drop shadows. Depth comes from ink borders and fills.
export const shadow = { card: {}, hero: {} };
