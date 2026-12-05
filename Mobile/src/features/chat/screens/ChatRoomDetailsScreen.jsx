import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { AppNotice, AppText, AppTextInput, AppButton, ScreenContainer } from '../../../shared/ui';
import { colors, spacing } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import { nicknameKey, validId, validRole } from '../components/presentation';
import { AnimalArtwork } from '../../../shared/artwork';
import ChatPresentationHeader from '../components/ChatPresentationHeader';
import AliasAvatar from '../components/AliasAvatar';
import { disclosedIdentity } from '../components/presentationAccess';
/** Actions open related presentation only. No LeaveRoom, Unmatch or status mutation occurs. */
export default function ChatRoomDetailsScreen({
  room,
  access,
  loading = false,
  error = false,
  onRetry,
  onBack,
  onConversation,
  onReport,
  onUnmatchConfirmation,
  onReveal,
  onHistory,
  onConversations,
  onSaveNickname,
  safeAreaEdges,
}) {
  const { t } = useTranslation();
  const [nicknameDraft, setNicknameDraft] = useState(null);
  const [nicknameError, setNicknameError] = useState(false);
  const [savingNickname, setSavingNickname] = useState(false);
  const saveFlight = useRef(false);
  const known =
    validId(room?.roomId) &&
    validRole(room?.myRole) &&
    ['Active', 'Closed'].includes(room?.status);
  const active = known && room.status === 'Active';
  const identity = disclosedIdentity(room, access);
  const anonymousName = t(nicknameKey(room?.partnerNickname));
  const saveNickname = async value => {
    if (!known || !onSaveNickname || saveFlight.current) return;
    saveFlight.current = true;
    setSavingNickname(true);
    setNicknameError(false);
    try {
      const result = await onSaveNickname(room.roomId, value.trim());
      if (result?.accepted) setNicknameDraft(null);
      else setNicknameError(true);
    } catch {
      setNicknameError(true);
    } finally {
      saveFlight.current = false;
      setSavingNickname(false);
    }
  };
  const action = (label, callback, danger = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(label)}
      accessibilityState={{ disabled: !callback || loading }}
      disabled={!callback || loading}
      onPress={() => {
        if (!loading) callback?.(room.roomId);
      }}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <AppText
        variant="bodyMedium"
        color={
          !callback || loading
            ? colors.disabledForeground
            : danger
            ? colors.error
            : colors.text
        }
        style={styles.actionLabel}
      >
        {t(label)}
      </AppText>
      <View
        style={[
          styles.chevron,
          { borderColor: danger ? colors.error : colors.textSecondary },
        ]}
        accessible={false}
      />
    </Pressable>
  );
  const fact = (label, value) => (
    <View style={styles.fact}>
      <AppText
        variant="bodyMedium"
        color={colors.textSecondary}
        style={styles.factLabel}
      >
        {t(label)}
      </AppText>
      <AppText variant="bodyMedium" style={styles.factValue}>
        {value}
      </AppText>
    </View>
  );
  return (
    <ScreenContainer
      insetBackgroundColor={colors.lavender}
      edges={safeAreaEdges}
      style={styles.surface}
      contentContainerStyle={styles.content}
    >
      <ChatPresentationHeader title={t('details.title')} onBack={onBack} />
      <ScrollView
        style={styles.body}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.bodyContent}
      >
        {loading ? (
          <View>
            <ActivityIndicator color={colors.primary} />
            <AppText>{t('chat.loading')}</AppText>
          </View>
        ) : null}
        {error ? (
          <View>
            <AppNotice>
              {typeof error === 'string' ? error : t('chat.error')}
            </AppNotice>
            <AppButton
              title={t('chat.retry')}
              variant="text"
              disabled={!onRetry || loading}
              onPress={onRetry}
            />
          </View>
        ) : null}
        {known ? (
          <>
            <View style={styles.identity}>
              {identity ? <AliasAvatar alias={identity.displayName} size={98} photo={identity.profilePhoto} /> : <AnimalArtwork
                identifier={room.partnerNickname}
                size={98}
                decorative
              />}
              <AppText variant="titleLarge" style={styles.name}>
                {identity?.displayName || room.privateNickname ||
                  (room.conversationCode ? `${anonymousName} (${room.conversationCode})` : anonymousName)}
              </AppText>
              <AppText
                variant="bodyMedium"
                color={active ? colors.secondary : colors.textSecondary}
                style={styles.status}
              >
                {t(active ? 'chat.active' : 'chat.closed')}
              </AppText>
            </View>
            <View style={styles.facts}>
              {fact(
                'details.conversation',
                t(active ? 'details.open' : 'details.readOnly'),
              )}
              {fact('details.identity', t(identity ? 'reveal.confirmed' : 'details.anonymous'))}
              {identity?.majorCode ? fact('reveal.field.majorCode', identity.majorCode) : null}
              {identity?.cohort ? fact('reveal.field.cohort', identity.cohort) : null}
              {identity?.birthYear ? fact('reveal.field.birthYear', String(identity.birthYear)) : null}
              {['Random', 'Smart'].includes(room.matchMode)
                ? fact(
                    'details.mode',
                    t(
                      room.matchMode === 'Random'
                        ? 'match.random'
                        : 'match.smart',
                    ),
                  )
                : null}
            </View>
            {onSaveNickname && nicknameDraft === null
              ? action('chatNickname.edit', () => {
                setNicknameError(false);
                setNicknameDraft(room.privateNickname || '');
              }) : null}
            {onSaveNickname && nicknameDraft !== null ? (
              <View style={styles.nicknameEditor}>
                <AppTextInput
                  label={t('chatNickname.label')}
                  accessibilityHint={t('chatNickname.privacy')}
                  helperText={t('chatNickname.privacy')}
                  error={nicknameError ? t('chatNickname.error') : undefined}
                  value={nicknameDraft}
                  onChangeText={value => { setNicknameDraft(value); setNicknameError(false); }}
                  maxLength={48}
                  editable={!savingNickname}
                />
                <AppButton title={t('chatNickname.save')} loading={savingNickname}
                  disabled={!nicknameDraft.trim()} onPress={() => { saveNickname(nicknameDraft); }} />
                {room.privateNickname ? <AppButton title={t('chatNickname.clear')} variant="text"
                  disabled={savingNickname} onPress={() => { saveNickname(''); }} /> : null}
                <AppButton title={t('chatNickname.cancel')} variant="text"
                  disabled={savingNickname} onPress={() => setNicknameDraft(null)} />
              </View>
            ) : null}
            {active ? (
              <>
                {onReveal ? action(identity ? 'reveal.reviewShared' : 'reveal.title', onReveal) : null}
                {action('details.report', onReport)}
                {action('details.unmatch', onUnmatchConfirmation, true)}
              </>
            ) : (
              <>
                <AppText
                  variant="bodyMedium"
                  color={colors.textSecondary}
                  style={styles.closedNotice}
                >
                  {t('chat.readOnly')}
                </AppText>
                {action('details.history', onHistory)}
                {action(
                  'details.conversations',
                  onConversations ? () => onConversations() : undefined,
                )}
              </>
            )}
          </>
        ) : !loading && !error ? (
          <AppText>{t('details.empty')}</AppText>
        ) : null}
      </ScrollView>
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  surface: { backgroundColor: colors.surface },
  content: { flex: 1, padding: 0 },
  body: { flex: 1, backgroundColor: colors.surface },
  bodyContent: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 25 },
  identity: { alignItems: 'center', gap: 7, paddingBottom: 25 },
  name: { textAlign: 'center', alignSelf: 'stretch', lineHeight: 32 },
  status: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 20,
  },
  facts: { gap: 12, paddingBottom: 25 },
  nicknameEditor: { paddingVertical: spacing.md, gap: spacing.sm },
  fact: { flexDirection: 'row', gap: 14 },
  factLabel: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 20 },
  factValue: {
    flex: 1.3,
    minWidth: 0,
    textAlign: 'right',
    fontSize: 13,
    lineHeight: 20,
  },
  action: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    paddingVertical: 13,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  actionLabel: { flex: 1, minWidth: 0, lineHeight: 21, fontWeight: '500' },
  chevron: {
    width: 8,
    height: 8,
    borderRightWidth: 1.7,
    borderTopWidth: 1.7,
    transform: [{ rotate: '45deg' }],
    marginRight: 4,
  },
  pressed: { backgroundColor: colors.background },
  closedNotice: { paddingBottom: spacing.lg, lineHeight: 21 },
});
