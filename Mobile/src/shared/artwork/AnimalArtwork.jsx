import ConceptArtwork from './ConceptArtwork';
import { conceptSources } from './conceptSources';
import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from '../i18n';
import { colors } from '../theme';
import FoxArtwork from './FoxArtwork';
import PandaArtwork from './PandaArtwork';

// Exact existing identity strings only. This registry never assigns backend roles.
const artwork = Object.freeze({
  'Anonymous Fox': FoxArtwork,
  'Anonymous Panda': PandaArtwork,
});
export default function AnimalArtwork({
  identifier,
  size = 104,
  expression = 'friendly',
  decorative = false,
  showPlaceholder = false,
}) {
  const { t } = useTranslation();
  const dimension = Number.isFinite(size) && size > 0 ? size : 104;
  const Component = Object.hasOwn(artwork, identifier)
    ? artwork[identifier]
    : null;
  if (!Component && Object.hasOwn(conceptSources, identifier))
    return (
      <ConceptArtwork
        identifier={identifier}
        size={dimension}
        expression={expression}
        decorative={decorative}
      />
    );
  if (!Component)
    return (
      <View
        accessible={!decorative}
        accessibilityRole="image"
        accessibilityLabel={decorative ? undefined : t('chat.anonymous')}
        importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
        style={{
          width: dimension,
          height: dimension,
          borderRadius: dimension / 3,
          backgroundColor: colors.lavender,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {showPlaceholder ? (
          <Svg
            width={dimension * 0.48}
            height={dimension * 0.48}
            viewBox="0 0 48 48"
            accessible={false}
          >
            <Path
              d="M24 7a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM10 39v-2a14 14 0 0 1 28 0v2"
              fill="none"
              stroke={colors.primary}
              strokeWidth={2.25}
              strokeLinecap="round"
            />
          </Svg>
        ) : null}
      </View>
    );
  return (
    <Component
      size={dimension}
      expression={expression}
      decorative={decorative}
      accessibilityLabel={t(
        identifier === 'Anonymous Fox' ? 'chat.fox' : 'chat.panda',
      )}
    />
  );
}
