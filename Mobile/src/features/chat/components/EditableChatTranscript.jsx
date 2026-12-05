import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { AppButton, AppNotice, AppText, AppTextInput } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import ChatTranscript from './ChatTranscript';

/** Optional mutation presentation. It never changes transcript text optimistically or touches the new-message draft. */
export default function EditableChatTranscript({
  roomId,
  onMutateMessage,
  onEditingChange,
  ...props
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(null),
    [mode, setMode] = useState(null),
    [text, setText] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  const alive = useRef(false),
    scope = useRef(roomId),
    flight = useRef(false),
    epoch = useRef(0);
  scope.current = roomId;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    epoch.current += 1;
    setMode(null);
    setText('');
    setSelected(null);
    setError(null);
    setBusy(false);
    flight.current = false;
  }, [roomId]);
  useEffect(() => {
    onEditingChange?.(mode === 'edit');
    return () => onEditingChange?.(false);
  }, [mode, onEditingChange]);
  const current = props.messages.find(x => x.messageId === selected?.messageId);
  const actionable =
    !!onMutateMessage &&
    current &&
    !current.recalled &&
    current.senderRole === props.myRole;
  useEffect(() => {
    if (
      selected &&
      (!onMutateMessage ||
        !current ||
        current.recalled ||
        current.senderRole !== props.myRole ||
        (current.version || 0) !== (selected.version || 0))
    ) {
      setMode(null);
      setSelected(null);
      setText('');
      setError(null);
      Keyboard.dismiss();
    }
  }, [onMutateMessage, current, props.myRole, selected]);
  const close = () => {
    if (!busy) {
      setMode(null);
      setSelected(null);
      setError(null);
      Keyboard.dismiss();
    }
  };
  const submit = async action => {
    if (!actionable || flight.current) return;
    const id = roomId;
    const selectedEpoch = epoch.current;
    const version = selected.version || 0;
    flight.current = true;
    setBusy(true);
    setError(null);
    try {
      const receipt = await onMutateMessage(
        selected.messageId,
        action,
        text,
        version,
      );
      if (
        !alive.current ||
        scope.current !== id ||
        epoch.current !== selectedEpoch
      )
        return;
      if (receipt?.accepted) {
        setMode(null);
        setSelected(null);
        Keyboard.dismiss();
      } else setError('message_state_changed');
    } catch (problem) {
      if (
        alive.current &&
        scope.current === id &&
        epoch.current === selectedEpoch
      )
        setError(problem.code || 'message_mutation_uncertain');
    } finally {
      if (
        alive.current &&
        scope.current === id &&
        epoch.current === selectedEpoch
      ) {
        flight.current = false;
        setBusy(false);
      }
    }
  };
  const errorKey =
    error === 'message_window_expired'
      ? 'windowExpired'
      : error === 'message_version_conflict' ||
        error === 'message_state_changed' ||
        error === 'message_recalled'
      ? 'changed'
      : error === 'chat_restricted'
      ? 'restricted'
      : error?.startsWith('moderation_')
      ? 'review'
      : 'uncertain';
  const feedback = error ? (
    <AppNotice tone={errorKey === 'restricted' || errorKey === 'review' ? 'warning' : 'error'}>
      {t('messageActions.' + errorKey)}
    </AppNotice>
  ) : null;
  return (
    <View style={styles.root}>
      <ChatTranscript
        {...props}
        onMessageActions={
          onMutateMessage
            ? message => {
                Keyboard.dismiss();
                setSelected(message);
                setText(message.content);
                setError(null);
                setMode('actions');
              }
            : undefined
        }
      />
      {mode === 'edit' ? (
        <View style={styles.editor}>
          <AppText variant="labelLarge">{t('messageActions.edit')}</AppText>
          <AppTextInput
            accessibilityLabel={t('messageActions.editText')}
            value={text}
            onChangeText={setText}
            multiline
            autoFocus
            maxLength={2000}
            editable={!busy}
            inputStyle={styles.input}
          />
          {feedback}
          <View style={styles.buttons}>
            <AppButton
              title={t('messageActions.save')}
              loading={busy}
              disabled={
                !actionable ||
                busy ||
                !text.trim() ||
                text.trim() === selected.content
              }
              onPress={() => submit('edit')}
            />
            <AppButton
              title={t('messageActions.cancel')}
              variant="text"
              disabled={busy}
              onPress={close}
            />
          </View>
        </View>
      ) : null}
      {mode === 'actions' || mode === 'recall' ? (
        <Modal
          visible={mode === 'actions' || mode === 'recall'}
          transparent
          animationType="none"
          onRequestClose={close}
        >
          <View style={styles.overlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={close}
              accessibilityLabel={t('messageActions.cancel')}
            />
            <ScrollView
              style={styles.sheet}
              contentContainerStyle={styles.sheetContent}
              keyboardShouldPersistTaps="handled"
              accessibilityViewIsModal
            >
              <AppText variant="titleLarge">
                {t(
                  mode === 'recall'
                    ? 'messageActions.recallTitle'
                    : 'messageActions.title',
                )}
              </AppText>
              <AppText>
                {t(
                  mode === 'recall'
                    ? 'messageActions.recallNotice'
                    : 'messageActions.window',
                )}
              </AppText>
              {feedback}
              {mode === 'recall' ? (
                <AppButton
                  title={t('messageActions.recall')}
                  loading={busy}
                  disabled={!actionable || busy}
                  onPress={() => submit('recall')}
                />
              ) : (
                <>
                  <AppButton
                    title={t('messageActions.edit')}
                    variant="text"
                    disabled={!actionable}
                    onPress={() => setMode('edit')}
                  />
                  <AppButton
                    title={t('messageActions.recall')}
                    variant="text"
                    disabled={!actionable}
                    onPress={() => setMode('recall')}
                  />
                </>
              )}
              <AppButton
                title={t('messageActions.cancel')}
                variant="text"
                disabled={busy}
                onPress={close}
              />
            </ScrollView>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  editor: {
    padding: 12,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    backgroundColor: colors.background,
  },
  input: { maxHeight: 140 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(24,18,42,0.35)',
  },
  sheet: {
    maxHeight: '75%',
    flexGrow: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  sheetContent: { padding: 20, paddingBottom: 40, gap: 12 },
});
