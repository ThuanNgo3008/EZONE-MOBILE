import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect, Text } from 'react-native-svg';
import { colors } from '../../../shared/theme';
import geography from '../assets/naturalEarth50m.json';
import { projectLocationMap } from '../data/locationMap';
import { AppText } from '../../../shared/ui';

/** The authorized location stays on-device while rendering the overview map. */
export default function LocationMapPreview({ point, compact = false, live = false }) {
  const { latitude, longitude } = point || {};
  const map = useMemo(() => Number.isFinite(latitude) && Number.isFinite(longitude)
    ? projectLocationMap(latitude, longitude, geography) : null, [latitude, longitude]);
  if (!map) return null;
  return (
    <View style={[styles.frame, compact && styles.compact]} accessible={false}>
      <Svg width="100%" height="100%" viewBox="0 0 240 116" preserveAspectRatio="xMidYMid slice" accessible={false}>
        <Rect width={240} height={116} fill="#D9EAF3" />
        {map.paths.map((d, i) => <Path key={i} d={d} fill="#E6ECD9" fillRule="evenodd" stroke="#98B4A9" strokeWidth={0.6} />)}
        {map.labels.map(({ name, x, y }) => (
          <React.Fragment key={x + ':' + y}>
            <Circle cx={x} cy={y} r={1.7} fill="#526B62" />
            <Text x={x} y={y - 4} fill="#354B45" textAnchor="middle" fontSize={8}>{name}</Text>
          </React.Fragment>
        ))}
        <Path d="M120 58c-7-6-12-12-12-19a12 12 0 0 1 24 0c0 7-5 13-12 19Z" fill={live ? colors.secondary : colors.primary} stroke={colors.surface} strokeWidth={2} />
        <Circle cx={120} cy={39} r={3.5} fill={colors.surface} />
      </Svg>
      <AppText style={styles.attribution} variant="labelSmall">Natural Earth</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 240 / 116, borderRadius: 12, overflow: 'hidden' },
  compact: { borderRadius: 9 },
  attribution: { position: 'absolute', right: 3, bottom: 3, paddingHorizontal: 4, borderRadius: 3, backgroundColor: colors.surface },
});
