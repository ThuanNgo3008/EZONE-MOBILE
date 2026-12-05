import React from 'react';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';

/** Direct port of docs/ui-preview/assets/animals/anonymous-panda.svg. */
export default function PandaArtwork({
  size = 104,
  expression = 'friendly',
  accessibilityLabel = 'Anonymous Panda',
  decorative = false,
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      accessible={!decorative}
      accessibilityRole="image"
      accessibilityLabel={decorative ? undefined : accessibilityLabel}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
    >
      <Ellipse fill="#32215f" opacity={0.07} cx={60} cy={107} rx={32} ry={5} />
      <Circle fill="#51446d" cx={28} cy={30} r={16} />
      <Circle fill="#51446d" cx={92} cy={30} r={16} />
      <Path
        fill="#fff"
        stroke="#6546c4"
        strokeWidth={2}
        d="M19 62c0-23 16-38 41-38s41 15 41 38c0 28-19 41-41 41S19 90 19 62Z"
      />
      <Ellipse
        fill="#51446d"
        cx={42}
        cy={59}
        rx={13}
        ry={16}
        transform="rotate(22 42 59)"
      />
      <Ellipse
        fill="#51446d"
        cx={78}
        cy={59}
        rx={13}
        ry={16}
        transform="rotate(-22 78 59)"
      />
      <G fill="none" stroke="#fff" strokeLinecap="round" strokeWidth={4}>
        <Path d="M42 57v5M78 57v5" />
      </G>
      <Path fill="#32215f" d="M54 76q6-5 12 0l-6 6Z" />
      <Path
        d={expression === 'waiting' ? 'M54 88h12' : 'M50 85q10 9 20 0'}
        fill="none"
        stroke="#32215f"
        strokeWidth={3}
        strokeLinecap="round"
      />
    </Svg>
  );
}
