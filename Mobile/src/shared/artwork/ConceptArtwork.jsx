import React from 'react';
import { SvgXml } from 'react-native-svg';
import { conceptSources } from './conceptSources';
export default function ConceptArtwork({ identifier, size = 104, expression = 'friendly', decorative }) {
  let xml = conceptSources[identifier];
  if (!xml) return null;
  if (expression === 'waiting') xml = xml.replace('class="smile"', 'class="smile" display="none"').replace('class="thinking-mouth" display="none"', 'class="thinking-mouth"');
  return <SvgXml xml={xml} width={size} height={size} accessible={!decorative} accessibilityLabel={decorative ? undefined : identifier} />;
}
