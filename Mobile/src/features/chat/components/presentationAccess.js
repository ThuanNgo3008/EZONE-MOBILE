import { validId, validRole } from './presentation';
import { projectRevealProfile } from '../data/revealPolicy';

/** Trusted caller-resolved snapshots, never navigation params or a backend implementation.
 * Integrating callers must fetch/refresh authorization and clear it on account/access changes.
 */
export const roomScope = (room, roomId) =>
  validId(roomId) &&
  room?.roomId === roomId &&
  validRole(room?.myRole) &&
  ['Active', 'Closed'].includes(room?.status);
export const memberAccess = (room, access) =>
  roomScope(room, room?.roomId) &&
  access?.roomId === room.roomId &&
  access.membership === 'authorized';
export const revealedAccess = (room, access) =>
  memberAccess(room, access) &&
  room.status === 'Active' &&
  access.revealStatus === 'confirmed' &&
  Array.isArray(access.disclosedFields) &&
  access.disclosedFields.includes('displayName') &&
  typeof access.identity?.displayName === 'string' &&
  !!access.identity.displayName.trim();
export const capability = (room, access, name) =>
  revealedAccess(room, access) &&
  access.chatRestricted !== true &&
  access.capabilities?.[name] === true;
export function disclosedIdentity(room, access) {
  return revealedAccess(room, access)
    ? projectRevealProfile(access.identity, access.policyVersion, access.disclosedFields, true)
    : null;
}

export function roomPartnerIdentity(room, access) {
  const identity = disclosedIdentity(room, access);
  return identity
    ? { name: identity.displayName, revealed: true, ...(identity.profilePhoto ? { photo: identity.profilePhoto } : {}) }
    : { animal: room?.partnerNickname, revealed: false };
}
