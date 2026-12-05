import React, { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { AppTextInput } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';

/** The same mounted input and caller-owned value survive each visibility toggle. */
export default function PasswordInput(props) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const blocked = props.disabled || props.editable === false || props.readOnly;
  return (
    <AppTextInput
      {...props}
      secureTextEntry={!visible}
      trailingAction={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(visible ? 'shell.hide' : 'shell.show')}
          accessibilityHint={props.label}
          accessibilityState={{ disabled: !!blocked }}
          disabled={!!blocked}
          onPress={() => {
            if (!blocked) setVisible(value => !value);
          }}
          style={({ pressed }) => [styles.control, pressed && styles.pressed]}
        >
          <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
            <Path
              d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"
              fill="none"
              stroke={blocked ? colors.disabledForeground : colors.primary}
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Circle
              cx={12}
              cy={12}
              r={3}
              fill="none"
              stroke={colors.primary}
              strokeWidth={1.7}
            />
            {visible ? (
              <Path
                d="m3 3 18 18"
                stroke={colors.primary}
                strokeWidth={1.7}
                strokeLinecap="round"
              />
            ) : null}
          </Svg>
        </Pressable>
      }
    />
  );
}
const styles = StyleSheet.create({
  control: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  pressed: { backgroundColor: colors.lavender },
});
