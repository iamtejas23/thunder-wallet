import React, { useEffect, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Mask, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';

/*
 * One quiet tonal glow in the brand gold, high on the screen behind the
 * balance area. Same on every screen: `blobs` is still accepted so existing
 * callers keep working, but there are no per-screen colour palettes.
 */
const GLOW_COLOR = '#E8B93A'; // Thunder Wallet gold (the bolt)

export default function MeshBackground({ blobs = 'default', isDark = true }) { // eslint-disable-line no-unused-vars
  const [dims, setDims] = useState(Dimensions.get('screen'));

  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ screen }) => setDims(screen));
    return () => sub?.remove();
  }, []);

  const { width, height } = dims;

  // Dark theme: white lines; Light theme: dark lines
  const lineColor  = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';

  // Glow strength at its centre. Dark ≤ 0.08, light ≤ 0.05. Light runs a touch
  // lower and wider so it reads as warm paper light rather than a coloured spot.
  const glow = isDark ? 0.07 : 0.045;

  // Grid visibility toward the bottom, where lists and the tab bar sit.
  // The lines keep their colour; only how much of the grid shows tapers off.
  const gridBottom = isDark ? 0.45 : 0.5;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>
          {/* 44×44 repeating grid lines */}
          <Pattern id="mesh_grid" x="0" y="0" width="44" height="44" patternUnits="userSpaceOnUse">
            <Path
              d="M 44 0 L 0 0 0 44"
              fill="none"
              stroke={lineColor}
              strokeWidth="1.0"
            />
          </Pattern>

          {/* Vertical fade for the grid: full strength in the top third, tapering below. */}
          <LinearGradient id="mesh_fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0"    stopColor="#FFFFFF" stopOpacity="1" />
            <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity="1" />
            <Stop offset="1"    stopColor="#FFFFFF" stopOpacity={gridBottom} />
          </LinearGradient>
          <Mask id="mesh_mask" x="0" y="0" width={width} height={height} maskUnits="userSpaceOnUse">
            <Rect x="0" y="0" width={width} height={height} fill="url(#mesh_fade)" />
          </Mask>

          {/* Single brand-gold glow with a long, soft falloff. */}
          <RadialGradient id="mesh_glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0"   stopColor={GLOW_COLOR} stopOpacity={glow} />
            <Stop offset="0.5" stopColor={GLOW_COLOR} stopOpacity={glow * 0.4} />
            <Stop offset="1"   stopColor={GLOW_COLOR} stopOpacity="0" />
          </RadialGradient>
        </Defs>

        {/* Grid fill */}
        <Rect x="0" y="0" width={width} height={height} fill="url(#mesh_grid)" mask="url(#mesh_mask)" />

        {/* Glow: centred near the top edge, behind the header and balance card */}
        <Rect
          x={-width * 0.25} y={-height * 0.22}
          width={width * 1.5} height={height * (isDark ? 0.56 : 0.62)}
          fill="url(#mesh_glow)"
        />
      </Svg>
    </View>
  );
}
