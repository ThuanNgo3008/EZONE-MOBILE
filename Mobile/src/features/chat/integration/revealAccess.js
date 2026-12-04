import { canRequestRevealPolicy } from '../data/revealPolicy';

/** Build presentation gates only from the private, account-owned REST resource. */
export function revealAccess(room, resource) {
  const view = resource?.value;
  if (
    !room ||
    room.status !== 'Active' ||
    view?.roomId !== room.roomId ||
    resource.error
  )
    return undefined;
  return {
    roomId: room.roomId,
    membership: 'authorized',
    revealStatus:
      view.status === 'Revealed'
        ? 'confirmed'
        : view.ownConsented
        ? 'ownConsentRecorded'
        : 'eligible',
    disclosedFields: view.disclosedFields ?? ['displayName'],
    policyVersion: view.policyVersion,
    consentEpoch: view.epoch,
    ownDisplayName: view.ownDisplayName,
    ownProfile: view.ownProfile,
    nameVersion: view.nameVersion,
    partnerConsented: view.partnerConsented,
    pending: view.status === 'Pending',
    identity: view.status === 'Revealed' ? view.partnerProfile : undefined,
    capabilities: {
      requestReveal:
        canRequestRevealPolicy(view.policyVersion) &&
        !!view.nameVersion &&
        !view.ownConsented &&
        view.status !== 'Revealed',
      textChat: true,
      imageSharing: false,
      locationSharing: false,
      voiceCall: false,
      videoCall: false,
    },
  };
}
