import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '../../../shared/theme';
const paths = {
  voice: 'M7 3 4 5c-2 7 8 17 15 15l2-3-5-4-2 2c-3-1-5-3-6-6l2-2Z',
  video: 'M3 6h12v12H3ZM15 10l6-4v12l-6-4',
  plus: 'M12 4v16M4 12h16',
  send: 'M3 11 21 3l-7 18-3-8-8-2ZM11 13 21 3',
  media: 'M4 5h16v14H4ZM4 16l5-6 5 5 3-3 3 4',
  location: 'M12 22s8-8 8-13a8 8 0 0 0-16 0c0 5 8 13 8 13Z',
  close: 'm6 6 12 12M6 18 18 6',
};
export default function ChatToolButton({
  kind,
  label,
  onPress,
  disabled = false,
  expanded,
  busy = false,
}) {
  const blocked = disabled || busy || !onPress;
  const ink = blocked ? colors.disabledForeground : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{
        disabled: blocked,
        busy,
        ...(expanded === undefined ? {} : { expanded }),
      }}
      disabled={blocked}
      onPress={() => {
        if (!blocked) onPress();
      }}
      style={({ pressed }) => [
        styles.target,
        pressed && !blocked && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
          {kind === 'more' ? (
            [5, 12, 19].map(x => (
              <Circle key={x} cx={x} cy={12} r={1.5} fill={ink} />
            ))
          ) : (
            <Path
              d={paths[kind]}
              fill="none"
              stroke={ink}
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </Svg>
      )}
    </Pressable>
  );
}
const styles = StyleSheet.create({
  target: {
    width: 48,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  pressed: { backgroundColor: colors.lavender },
});
