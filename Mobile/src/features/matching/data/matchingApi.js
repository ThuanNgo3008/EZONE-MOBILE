import { anonymousAnimal } from '../../../shared/artwork/animalNames';

export class MatchingError extends Error {
  constructor(code) {
    super('Matching operation unavailable');
    this.code = code;
  }
}
export const validMatchId = id =>
  typeof id === 'string' &&
  !!id.trim() &&
  !id.includes('/') &&
  !['.', '..'].includes(id);
export function smartPreferences(value) {
  const purpose = typeof value?.purpose === 'string' ? value.purpose.trim() : '';
  const interests = Array.isArray(value?.interests) ? value.interests.map(x => typeof x === 'string' ? x.trim() : '') : [];
  if (!purpose || purpose.length > 160 || interests.length < 1 || interests.length > 10 || interests.some(x => !x || x.length > 60))
    throw new MatchingError('invalid_request');
  return Object.freeze({ purpose, interests: Object.freeze([...new Set(interests)]) });
}
export function createMatchingApi({ authorizedRequest }) {
  async function post(path, signal, states, field, requestBody) {
    let response;
    try {
      response = await authorizedRequest({ method: 'POST', path, signal, ...(requestBody ? { body: requestBody } : {}) });
    } catch (problem) {
      throw new MatchingError(
        ['session_unavailable', 'timeout', 'aborted'].includes(problem?.code)
          ? problem.code
          : 'network_unavailable',
      );
    }
    if (response?.status === 503 && response.body?.code === 'firestore_quota')
      throw new MatchingError('firestore_quota');
    if (response?.status !== 200)
      throw new MatchingError(
        {
          400: 'invalid_request',
          401: 'unauthorized',
          403: 'forbidden',
          409: 'conflict',
          423: 'chat_restricted',
        }[response?.status] || 'service_unavailable',
      );
    const body = response.body;
    if (!body || !states.includes(body.status))
      throw new MatchingError('invalid_response');
    const id = field ? body[field] : null;
    const required =
      body.status === 'Reserved' ||
      (field === 'roomId' && body.status === 'Matched');
    if ((required && !validMatchId(id)) || (!required && field && id != null))
      throw new MatchingError('invalid_response');
    const ownAnimal = anonymousAnimal(body.ownAnimal);
    const partnerAnimal = body.status === 'Reserved' ? anonymousAnimal(body.partnerAnimal) : undefined;
    return Object.freeze({
      status: body.status,
      ...(field ? { [field]: id ?? null } : {}),
      ...(ownAnimal && field === 'reservationId' ? { ownAnimal } : {}),
      ...(partnerAnimal && field === 'reservationId' ? { partnerAnimal } : {}),
    });
  }
  const queue = ['Waiting', 'Reserved', 'NotSearching'];
  return Object.freeze({
    find: (signal, preferences) =>
      post(preferences ? '/firebase-smart-match/find' : '/firebase-random-match/find', signal, queue, 'reservationId', preferences ? smartPreferences(preferences) : undefined),
    heartbeat: (signal, mode) =>
      post(mode === 'Smart' ? '/firebase-smart-match/heartbeat' : '/firebase-random-match/heartbeat', signal, queue, 'reservationId'),
    cancel: (signal, mode) =>
      post(mode === 'Smart' ? '/firebase-smart-match/cancel' : '/firebase-random-match/cancel', signal, [
        'Cancelled',
        'Expired',
        'NotSearching',
        'Matched',
      ]),
    ready(reservationId, signal) {
      if (!validMatchId(reservationId))
        return Promise.reject(new MatchingError('invalid_request'));
      return post(
        `/firebase-match-reservations/${encodeURIComponent(
          reservationId,
        )}/ready`,
        signal,
        ['Waiting', 'Matched', 'Expired'],
        'roomId',
      );
    },
  });
}
