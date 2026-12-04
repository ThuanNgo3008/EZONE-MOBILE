// Synthetic IDs/content, actual camelCase DTO fields from the two Firebase
// chat controllers (ASP.NET Core's default web JSON naming). Never live data.
export const roomDto = (
  roomId = 'room-a',
  status = 'Active',
  myRole = 'User1',
) => ({
  roomId,
  status,
  myRole,
  partnerNickname: 'Anonymous Panda',
  createdAt: '2026-11-01T10:00:00Z',
  lastActivityAt: '2026-11-01T10:01:00Z',
});
export const detailDto = (
  roomId = 'room-a',
  status = 'Active',
  myRole = 'User1',
) => ({
  roomId,
  status,
  myRole,
  myNickname: 'Anonymous Fox',
  partnerNickname: 'Anonymous Panda',
  matchMode: 'Random',
  purpose: null,
  affinityScore: 0,
  isRevealed: false,
  temporaryEndsAt: null,
  decisionEndsAt: null,
});
export const messageDto = (
  messageId = 'message-a',
  senderRole = 'User1',
  createdAt = '2026-11-01T10:01:00Z',
) => ({
  messageId,
  senderRole,
  content: 'Synthetic conversation text — Xin chào',
  createdAt,
});
export const ok = body => ({ status: 200, body });
export const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
