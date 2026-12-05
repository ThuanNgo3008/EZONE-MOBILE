import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { AppText } from '../../../shared/ui';
import { AnimalArtwork } from '../../../shared/artwork';
import { animalNameKey } from '../../../shared/artwork/animalNames';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import useReducedMotion from './useReducedMotion';
import {
  ConnectionBubble,
  ConnectionCurve,
  ReadySeal,
} from './ConnectionArtwork';

/** Presentation only. Identifiers and artwork are caller supplied; unknown identities stay neutral. */
export default function MatchingScene({
  searching = false,
  solo = searching,
  paired = false,
  connected = false,
  state = 'reserved',
  youArtwork,
  partnerArtwork,
  youIdentifier,
  partnerIdentifier,
  reducedMotion,
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const reduced = useReducedMotion(reducedMotion);
  const waves = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;
  const approach = useRef(new Animated.Value(0)).current;
  const bubbles = useRef(new Animated.Value(0)).current;
  const highlight = useRef(new Animated.Value(0)).current;
  const float = useRef(new Animated.Value(0)).current;
  const hasPartner = paired && !searching && (state !== 'uncertain' || !!partnerIdentifier && partnerIdentifier !== 'unknown');
  const mutual = connected && hasPartner;
  useEffect(() => {
    waves.forEach(value => value.setValue(0));
    if (!searching || reduced) return;
    const animations = waves.map((value, index) =>
      Animated.sequence([
        Animated.delay(index * 930),
        Animated.loop(
          Animated.timing(value, {
            toValue: 1,
            duration: 2800,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
        ),
      ]),
    );
    animations.forEach(animation => animation.start());
    return () => animations.forEach(animation => animation.stop());
  }, [waves, searching, reduced]);
  useEffect(() => {
    approach.setValue(0);
    bubbles.setValue(0);
    highlight.setValue(0);
    if (!mutual || reduced) return;
    const animation = Animated.parallel([
      Animated.timing(approach, {
        toValue: 1,
        duration: 700,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(bubbles, {
        toValue: 1,
        duration: 450,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(highlight, {
        toValue: 1,
        duration: 870,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [approach, bubbles, highlight, mutual, reduced]);
  useEffect(() => {
    float.setValue(0);
    if (reduced || (!searching && state !== 'waiting')) return;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(float, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(float, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [float, reduced, searching, state]);
  const label = id => t(animalNameKey(id));
  const person = (partner = false) => {
    const identifier = partner ? partnerIdentifier : youIdentifier;
    const waiting = (partner && state === 'waiting') || state === 'uncertain';
    const artwork = partner ? partnerArtwork : youArtwork;
    const ready = mutual || (!partner && state === 'waiting');
    const left = !hasPartner
      ? -62
      : mutual
      ? partner
        ? 8
        : -128
      : partner
      ? 15
      : -137;
    const cardTop = !hasPartner
      ? 42
      : mutual
      ? 37
      : state === 'ready'
      ? partner
        ? 52
        : 39
      : partner
      ? 30
      : 47;
    const rotation = !hasPartner
      ? solo
        ? '-4deg'
        : '-7deg'
      : state === 'ready'
      ? partner
        ? '5deg'
        : '-4deg'
      : state === 'waiting' && !partner
      ? '-3deg'
      : partner
      ? '7deg'
      : '-7deg';
    return (
      <Animated.View
        testID={partner ? 'partner-card' : 'own-card'}
        style={[
          styles.card,
          {
            marginLeft: left,
            top: cardTop,
            transform: [
              {
                translateX:
                  mutual && !reduced
                    ? approach.interpolate({
                        inputRange: [0, 1],
                        outputRange: [partner ? 10 : -10, 0],
                      })
                    : 0,
              },
              {
                translateY:
                  !reduced && (searching || (partner && state === 'waiting'))
                    ? float.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, -5],
                      })
                    : 0,
              },
              { rotate: rotation },
            ],
          },
        ]}
      >
        {artwork ?? (
          <AnimalArtwork
            identifier={identifier}
            size={104}
            expression={waiting ? 'waiting' : 'friendly'}
            showPlaceholder
            decorative
          />
        )}
        <AppText variant="labelLarge" style={styles.role}>
          {t(partner ? 'match.partner' : 'match.you')}
        </AppText>
        {!solo ||
        artwork ||
        animalNameKey(identifier) !== 'chat.anonymous' ? (
          <AppText variant="labelSmall" style={styles.identity}>
            {label(identifier)}
          </AppText>
        ) : null}
        {ready ? (
          <View
            testID={partner ? 'partner-ready-seal' : 'own-ready-seal'}
            style={styles.seal}
            accessible
            accessibilityLabel={
              t(partner ? 'match.partner' : 'match.you') +
              ': ' +
              t('match.ready')
            }
          >
            <ReadySeal />
          </View>
        ) : null}
      </Animated.View>
    );
  };
  const searchOpacity = value =>
    searching && !reduced
      ? value.interpolate({
          inputRange: [0, 0.001, 1],
          outputRange: [0, 0.44, 0],
        })
      : 0.11;
  const flashOpacity = reduced
    ? 0
    : highlight.interpolate({
        inputRange: [0, 0.517, 0.686, 1],
        outputRange: [0, 0, 0.18, 0],
      });
  return (
    <View
      testID="matching-scene"
      style={[
        styles.scene,
        solo && styles.solo,
        { minHeight: 258 + Math.max(0, fontScale - 1) * 110 },
      ]}
    >
      <View style={styles.waves} pointerEvents="none" accessible={false}>
        {waves.map((value, index) => (
          <Animated.View
            key={index}
            testID={'search-ring-' + index}
            style={[
              styles.ring,
              {
                opacity: searchOpacity(value),
                transform: [
                  {
                    scale:
                      searching && !reduced
                        ? value.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.45, 1.38],
                          })
                        : [1, 0.75, 0.5][index],
                  },
                ],
              },
            ]}
          />
        ))}
      </View>
      {hasPartner ? (
        <Animated.View
          testID="pending-connector"
          pointerEvents="none"
          accessible={false}
          style={[
            styles.connector,
            {
              opacity:
                mutual && !reduced
                  ? approach.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.45, 0],
                    })
                  : mutual
                  ? 0
                  : state === 'waiting' && !reduced
                  ? float.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.45, 0.62],
                    })
                  : 0.45,
            },
          ]}
        >
          <ConnectionCurve />
        </Animated.View>
      ) : null}
      {person()}
      {hasPartner ? person(true) : null}
      {searching ? (
        <Animated.View
          pointerEvents="none"
          accessible={false}
          style={[
            styles.seed,
            {
              transform: [
                { rotate: '25deg' },
                {
                  translateY: reduced
                    ? 0
                    : float.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, 9],
                      }),
                },
              ],
            },
          ]}
        />
      ) : null}
      {mutual ? (
        <View
          testID="mutual-connection"
          pointerEvents="none"
          accessible={false}
          style={styles.symbol}
        >
          <Animated.View
            style={[
              styles.highlight,
              {
                opacity: flashOpacity,
              },
            ]}
          />
          {[false, true].map(partner => (
            <Animated.View
              key={String(partner)}
              style={[
                styles.bubbleLayer,
                {
                  transform: [
                    {
                      translateX: reduced
                        ? 0
                        : bubbles.interpolate({
                            inputRange: [0, 1],
                            outputRange: [partner ? 9 : -9, 0],
                          }),
                    },
                  ],
                },
              ]}
            >
              <ConnectionBubble partner={partner} />
            </Animated.View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  scene: { position: 'relative', overflow: 'visible' },
  solo: { marginTop: 6 },
  waves: {
    position: 'absolute',
    left: '50%',
    marginLeft: -121,
    top: 8,
    width: 242,
    height: 242,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 242,
    height: 242,
    borderRadius: 121,
    borderWidth: 1.5,
    borderColor: '#7958CC',
  },
  card: {
    position: 'absolute',
    left: '50%',
    width: 124,
    minHeight: 166,
    paddingTop: 9,
    paddingHorizontal: 8,
    paddingBottom: 13,
    borderRadius: 16,
    backgroundColor: '#FDFBFF',
    borderWidth: 1.5,
    borderColor: '#CFBBF1',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.13,
    shadowRadius: 12,
    elevation: 3,
    alignItems: 'center',
  },
  role: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  identity: {
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  connector: {
    position: 'absolute',
    left: '28%',
    top: 101,
    width: '45%',
    height: 72,
  },
  seal: {
    position: 'absolute',
    right: -7,
    top: -8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  symbol: {
    position: 'absolute',
    left: '50%',
    marginLeft: -26,
    top: 109,
    width: 52,
    height: 46,
  },
  bubbleLayer: { position: 'absolute', left: 0, top: 0, width: 52, height: 46 },
  highlight: {
    position: 'absolute',
    width: 52,
    height: 46,
    borderRadius: 26,
    backgroundColor: colors.accent,
  },
  seed: {
    position: 'absolute',
    left: '50%',
    marginLeft: 112,
    top: 66,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
});
