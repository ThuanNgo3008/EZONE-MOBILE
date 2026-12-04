import React from 'react';
import Svg, { Ellipse, G, Path } from 'react-native-svg';

/** Direct port of docs/ui-preview/assets/animals/anonymous-fox.svg. */
export default function FoxArtwork({
  size = 104,
  expression = 'friendly',
  accessibilityLabel = 'Anonymous Fox',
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
      <Path
        fill="#6546c4"
        d="m25 49-4-33 29 19q11-5 21 0l29-19-5 35q13 29-35 51C15 83 12 65 25 49Z"
      />
      <Path fill="#d9cafa" d="m27 27 4 21 13-10Zm65 0-17 11 14 10Z" />
      <Path
        fill="#fffaf6"
        d="M23 64q23-2 37 17 15-20 37-17-8 22-37 34-29-12-37-34Z"
      />
      <G fill="none" stroke="#32215f" strokeLinecap="round" strokeWidth={4}>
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
