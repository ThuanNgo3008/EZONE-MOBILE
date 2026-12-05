import React from 'react';
import Svg, { G, Path } from 'react-native-svg';
import { colors } from '../../../shared/theme';

/** Native Matching artwork; these elements never determine match state. */
export const connectionCurvePath = 'M0 40c35-65 65 65 100 0s55 0 80-20';
export function ConnectionCurve() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 180 70">
      <Path
        d={connectionCurvePath}
        fill="none"
        stroke={colors.accent}
        strokeWidth={3}
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
      />
    </Svg>
  );
}
export function ConnectionBubble({ partner = false }) {
  // Outward tails identify opposite speakers; both layers retain their shared canvas.
  const outline = partner
    ? 'M35 20h16q8 0 8 8v8q0 8-8 8h-2l7 7-12-7h-9q-8 0-8-8v-8q0-8 8-8Z'
    : 'M13 7h16q8 0 8 8v6q0 8-8 8h-7l-12 7 3-7q-8 0-8-8v-6q0-8 8-8Z';
  return (
    <Svg width="100%" height="100%" viewBox="0 0 64 56">
      <G stroke={colors.primary} strokeWidth={2.3} strokeLinejoin="round">
        {partner ? (
          <Path
            d={outline}
            fill="none"
            stroke={colors.onPrimary}
            strokeWidth={6}
            strokeLinejoin="round"
          />
        ) : null}
        <Path fill={partner ? colors.lavender : colors.primary} d={outline} />
        <Path
          d={partner ? 'M36 32h14' : 'M13 18h13'}
          fill="none"
          stroke={partner ? colors.primary : colors.onPrimary}
          strokeWidth={2.6}
          strokeLinecap="round"
        />
      </G>
    </Svg>
  );
}
export function ReadySeal() {
  return (
    <Svg width={19} height={19} viewBox="0 0 20 20">
      <Path
        d="m5 10 3 3 7-7"
        fill="none"
        stroke={colors.onPrimary}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
export function MatchingMark() {
  return (
    <Svg width={24} height={24} viewBox="0 0 64 64">
      <Path
        d="M12 25c12-20 24 20 40 0M12 39c12-20 24 20 40 0"
        fill="none"
        stroke={colors.primary}
        strokeWidth={5}
        strokeLinecap="round"
      />
    </Svg>
  );
}
export function BackChevron() {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      <Path
        d="m14 6-6 6 6 6"
        fill="none"
        stroke={colors.text}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}
