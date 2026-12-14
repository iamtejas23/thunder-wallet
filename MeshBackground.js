import React, { useEffect, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Mask, Path, Pattern, Rect, Stop } from 'react-native-svg';

/*
 * The grid alone, over the screen's own pure background: no glow or tint.
 * Same on every screen: `blobs` is still accepted so existing callers keep
 * working, but there are no per-screen colour palettes.
 */

export default function MeshBackground({ blobs = 'default', isDark = true }) { // eslint-disable-line no-unused-vars
  const [dims, setDims] = useState(Dimensions.get('screen'));

  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ screen }) => setDims(screen));
    return () => sub?.remove();
  }, []);

  const { width, height } = dims;

  // Dark theme: white lines; Light theme: dark lines
  const lineColor  = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';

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
        </Defs>

        {/* Grid fill */}
        <Rect x="0" y="0" width={width} height={height} fill="url(#mesh_grid)" mask="url(#mesh_mask)" />
      </Svg>
    </View>
  );
}
