export function moderationNotice(state, t, language) {
  if (!state?.loaded) return undefined;
  if (!state.chatRestricted) return state.confirmedCount > 0 ? t('moderation.warning') : undefined;
  const category = t('enforcement.category.' + (state.policyCategory || 'CommunityGuidelines'));
  const time = Number.isFinite(Date.parse(state.restrictedUntil))
    ? new Date(state.restrictedUntil).toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US') : null;
  return [t('moderation.chat_restricted'), t('enforcement.reason', { category }), time ? t('enforcement.until', { time }) : ''].filter(Boolean).join(' ');
}
