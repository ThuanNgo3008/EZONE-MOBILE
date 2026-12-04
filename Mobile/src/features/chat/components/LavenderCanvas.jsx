import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

export default function LavenderCanvas() {
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      importantForAccessibility="no-hide-descendants"
    >
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 400 760"
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id="lavender-wash" x1="5%" x2="78%" y1="0%" y2="100%">
            <Stop offset="0%" stopColor="#FAF7FF" />
            <Stop offset="56%" stopColor="#EFE8FF" />
            <Stop offset="100%" stopColor="#FAF8FD" />
          </LinearGradient>
        </Defs>
        <Rect width="400" height="760" fill="url(#lavender-wash)" />
        <Path
          d="M0 390C116 455 265 248 400 340V514C241 416 189 604 0 553Z"
          fill="#E5D8FB"
          opacity={0.44}
        />
        <Path
          d="M0 494C161 549 233 389 400 463"
          stroke="#FFFFFF"
          strokeWidth="2"
          fill="none"
          opacity={0.72}
        />
      </Svg>
    </View>
  );
}
