// DM Sans. On Android a weight must be chosen via fontFamily (fontWeight is ignored).
//
// Four weights: 400 for reading, 500 for emphasis and amounts, 600 for titles,
// 700 only for the balance figure. Sentence case everywhere: no tracked caps.

export const Font = {
  regular:  'DMSans_400Regular',
  medium:   'DMSans_500Medium',
  semiBold: 'DMSans_600SemiBold',
  bold:     'DMSans_700Bold',
};

const TNUM = ['tabular-nums'];

// Type scale. Spread into a style: <Text style={[T.body, { color: C.text1 }]} />
export const T = {
  display:     { fontFamily: Font.bold,     fontSize: 44, lineHeight: 50, letterSpacing: -1.2, fontVariant: TNUM },
  title:       { fontFamily: Font.semiBold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  heading:     { fontFamily: Font.semiBold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  headline:    { fontFamily: Font.semiBold, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  body:        { fontFamily: Font.regular,  fontSize: 15, lineHeight: 21 },
  bodyStrong:  { fontFamily: Font.medium,   fontSize: 15, lineHeight: 21 },
  caption:     { fontFamily: Font.regular,  fontSize: 13, lineHeight: 18 },
  label:       { fontFamily: Font.medium,   fontSize: 12, lineHeight: 16 },
  amount:      { fontFamily: Font.medium,   fontSize: 15, lineHeight: 20, fontVariant: TNUM },
  amountLarge: { fontFamily: Font.semiBold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, fontVariant: TNUM },
};

export {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from '@expo-google-fonts/dm-sans';
