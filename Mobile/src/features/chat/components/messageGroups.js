import { uniqueById, validRole } from './presentation';

const groupGap = 25 * 60 * 1000;
const timeOf = message => typeof message?.createdAt === 'string' ? Date.parse(message.createdAt) : NaN;

function sameDay(first, second) {
  return first.getFullYear() === second.getFullYear() && first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate();
}

export function groupChatMessages(messages) {
  const ordered = uniqueById(messages, 'messageId').map(message => ({ message, time: timeOf(message) }));
  ordered.sort((a, b) => (Number.isFinite(a.time) ? a.time : Infinity) - (Number.isFinite(b.time) ? b.time : Infinity));
  return ordered.map(({ message, time }, index) => {
    const previous = ordered[index - 1];
    const next = ordered[index + 1];
    if (!Number.isFinite(time)) return { message };
    const hasPreviousTime = Number.isFinite(previous?.time);
    const hasNextTime = Number.isFinite(next?.time);
    const date = new Date(time);
    const startsDay = hasPreviousTime && !sameDay(new Date(previous.time), date);
    const startsAfterPause = hasPreviousTime && time - previous.time >= groupGap;
    const separator = startsDay ? 'day' : startsAfterPause ? 'time' : undefined;
    const endsBurst = !hasNextTime || !validRole(message.senderRole) || next.message.senderRole !== message.senderRole ||
      next.time - time >= groupGap || !sameDay(date, new Date(next.time));
    return { message, separator, showTime: endsBurst && separator !== 'time' };
  });
}

export function messageDayLabel(time, language, translate, now = new Date()) {
  const date = new Date(time);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, now)) return translate('chat.today');
  if (sameDay(date, yesterday)) return translate('chat.yesterday');
  return new Intl.DateTimeFormat(language, {
    month: 'short', day: 'numeric', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  }).format(date);
}
