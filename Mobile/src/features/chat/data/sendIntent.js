import { ChatDataError, validRoomId, validRole } from './chatApi';
/** Describes the EXISTING Hub invocation, but executes nothing. Hub Task completion
 * has no message-ID acknowledgement; never use this as optimistic delivery proof.
 */
export function prepareChatSend(room, content) {
  if (
    !validRoomId(room?.roomId) ||
    !validRole(room?.myRole) ||
    room.status !== 'Active' ||
    typeof content !== 'string' ||
    !content.trim() ||
    content.length > 2000
  )
    throw new ChatDataError('invalid_request');
  return Object.freeze({
    method: 'SendMessage',
    args: Object.freeze([room.roomId, content]),
  });
}
