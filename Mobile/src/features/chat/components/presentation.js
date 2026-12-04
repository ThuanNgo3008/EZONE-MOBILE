import { animalNameKey } from '../../../shared/artwork/animalNames';

/** No UID comparison or arbitrary animal substitution. Presentation hints are not authorization. */
export const validRole = role => role === 'User1' || role === 'User2';
export const validId = id => typeof id === 'string' && !!id.trim();
export const nicknameKey = animalNameKey;
export function uniqueById(items, field) {
  const result = new Map();
  for (const item of items || [])
    if (item && validId(item[field])) result.set(item[field], item);
  return [...result.values()];
}
