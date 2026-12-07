import { profilePhotoUri } from '../../../shared/artwork/profilePhoto';

export const visualRevealPolicy = 'registered-profile-visual-v5';
export const legacyVisualRevealPolicy = 'registered-profile-visual-v4';
export const nameRevealPolicy = 'registered-profile-name-v2';
const detailsPolicy = 'registered-profile-details-v3';

export function revealOptionalFields(policy) {
  if (policy === visualRevealPolicy || policy === legacyVisualRevealPolicy) return ['majorCode', 'cohort', 'birthYear'];
  return policy === detailsPolicy ? ['majorCode', 'birthYear'] : [];
}

export const canRequestRevealPolicy = policy =>
  policy === nameRevealPolicy || revealOptionalFields(policy).length > 0;

export function projectRevealProfile(profile, policy, disclosedFields, mutualReveal = false) {
  const allowed = revealOptionalFields(policy).filter(field => disclosedFields.includes(field));
  const { displayName, majorCode, birthYear, cohort, profilePhoto } = profile ?? {};
  const photo = mutualReveal && disclosedFields.includes('profilePhoto') ? profilePhotoUri(profilePhoto) : undefined;
  const code = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,20}$/.test(value);
  return {
    ...(typeof displayName === 'string' ? { displayName } : {}),
    ...(allowed.includes('majorCode') && code(majorCode) ? { majorCode } : {}),
    ...(allowed.includes('cohort') && code(cohort) ? { cohort } : {}),
    ...(allowed.includes('birthYear') && Number.isInteger(birthYear) &&
      birthYear >= 1900 && birthYear <= new Date().getFullYear() ? { birthYear } : {}),
    ...(photo ? { profilePhoto: photo } : {}),
  };
}

