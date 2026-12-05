import React, { useEffect, useRef, useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { LanguageProvider, useTranslation } from '../shared/i18n';
import { AppText, AppButton } from '../shared/ui';
import {
  VerifiedSessionProvider,
  useVerifiedSession,
} from '../app/session/VerifiedSessionProvider';
import RootNavigator from '../app/navigation/RootNavigator';
import { ROUTES } from '../app/navigation/routes';
import { DevelopmentChatRoutes } from '../app/navigation/DevelopmentChatRoutes';
import { ChatUIProvider, useChatUI } from '../features/chat/integration/ChatUIProvider';
import { CHAT_ROUTE_COMPONENTS } from './chatRouteComponents';
import { MATCHING_ROUTE_COMPONENTS } from './matchingRouteComponents';
import { moderationNotice } from '../features/chat/integration/moderationNotice';
import {
  CHAT_QA_APP_STATE,
  chatQAInput,
  createChatRouteQAPorts,
} from './chatRouteQAPorts';
const INTEGRATED_ROUTES = Object.freeze({
  ...CHAT_ROUTE_COMPONENTS,
  ...MATCHING_ROUTE_COMPONENTS,
});

/** Opt-in component only. App.jsx never imports/mounts it; release returns before
 * creating any provider, port, navigator or fixture. Owns one NavigationContainer.
 */
export default function IsolatedChatNavigationQA({
  enabled = false,
  createPorts = createChatRouteQAPorts,
  matchingEnabled = false,
  sendingEnabled = false,
  mutationsEnabled = false,
  appState = CHAT_QA_APP_STATE,
}) {
  if (!__DEV__ || enabled !== true) return null;
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <Owner
          key={`${matchingEnabled}:${sendingEnabled}:${mutationsEnabled}`}
          createPorts={createPorts}
          matchingEnabled={matchingEnabled}
          sendingEnabled={sendingEnabled}
          mutationsEnabled={mutationsEnabled}
          appState={appState}
        />
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
function Owner({
  createPorts,
  matchingEnabled,
  sendingEnabled,
  mutationsEnabled,
  appState,
}) {
  const factory = useRef(createPorts);
  const revision = useRef(0);
  const [ports, setPorts] = useState(null);
  const createAdapter = useRef(({ onAccountInvalidated }) => {
    const created = factory.current({
      onAccountInvalidated,
      withMatching: matchingEnabled,
      withSending: sendingEnabled,
      withMutations: mutationsEnabled,
    });
    if (matchingEnabled && !created.integration.matching)
      throw new Error('Matching QA requires the existing matching owner');
    setPorts({ ...created, ownerKey: ++revision.current });
    return {
      ...created.integration.session,
      dispose() {
        created.integration.dispose().catch(() => {});
      },
    };
  });
  return (
    <VerifiedSessionProvider
      createAdapter={createAdapter.current}
      appState={appState}
    >
      {ports ? (
        <ChatUIProvider
          key={ports.ownerKey}
          integration={ports.integration}
          sendingEnabled={sendingEnabled}
          mutationsEnabled={mutationsEnabled}
        >
          <Navigation
            ports={ports}
            matchingEnabled={matchingEnabled}
            mutationsEnabled={mutationsEnabled}
          />
        </ChatUIProvider>
      ) : null}
    </VerifiedSessionProvider>
  );
}
function Navigation({ ports, matchingEnabled, mutationsEnabled }) {
  const { data, scope, isCurrent } = useChatUI();
  const moderation = data.moderation;
  const { t } = useTranslation();
  useEffect(() => {
    if(!scope||!ports.integration.store.loadModeration)return undefined;
    const refresh=()=>ports.integration.store.loadModeration().catch(()=>{});refresh();
    const timer=setInterval(refresh,5000);return ()=>clearInterval(timer);
  }, [ports, scope]);
  const { session, actions, isPending, reason } = useVerifiedSession();
  const [localFailure, setLocalFailure] = useState(false);
  const [, updateDiagnostics] = useState(0);
  useEffect(() => {
    if (!ports.diagnostics) return undefined;
    const remove = ports.integration.connection.subscribe(() => updateDiagnostics(value => value + 1));
    return remove;
  }, [ports]);
  const { language, setLanguage } = useTranslation();
  const bindings = ({ route, navigate }) => {
    if(route.name===ROUTES.LOGIN&&reason==='account_banned')return {accountBanned:true,onSubmitAccountAppeal:actions.submitAccountAppeal,onGetAccountSupportStatus:actions.getAccountSupportStatus,onAccountSignOut:actions.signOut,onRefreshAccountStatus:actions.refreshSession};
    if (route.name === ROUTES.SETTINGS && ports.integration.store.loadModeration) return {
      moderationAvailable: true,
      restriction: moderation?.loaded && (moderation.chatRestricted || moderation.confirmedCount>0 || moderation.caseStatus==='PendingReview') ? {
        scope: moderation.chatRestricted ? 'chat' : moderation.caseStatus === 'PendingReview' ? 'review' : 'warning',
        message: moderation.caseStatus==='PendingReview'&&!moderation.chatRestricted ? t('moderation.moderation_review') : moderationNotice(moderation,t,language),
        appealStatusLabel: moderation.appealStatus ? t('enforcement.appeal.'+moderation.appealStatus) : undefined,
      } : undefined,
      appealBusy: moderation?.loading,
      error: moderation?.error ? t('chat.error') : undefined,
      onSubmitAppeal: moderation?.latestCaseId && !moderation.appealStatus && moderation.caseStatus!=='Dismissed' ? explanation => {
        if (isCurrent()) return ports.integration.store.submitAppeal(explanation).catch(() => {});
      } : undefined,
    };
    if (matchingEnabled && route.name === ROUTES.HOME)
      return { onRandomMatch: () => navigate(ROUTES.RANDOM_MATCHING),
        matchingRestricted: moderation?.chatRestricted===true,
        restrictionNotice: moderation?.chatRestricted ? moderationNotice(moderation,t,language) : undefined,
        ...(ports.canSmartMatch?.() ? { onSmartMatch: () => navigate(ROUTES.SMART_MATCHING) } : {}) };
    if (matchingEnabled && ports.canSmartMatch?.() && route.name === ROUTES.SMART_MATCHING)
      return { onSubmit: preferences => {
        const result = ports.integration.matching.startSmart(preferences);
        navigate(ROUTES.RANDOM_MATCHING);
        return result;
      } };
    if (
      matchingEnabled &&
      Object.hasOwn(MATCHING_ROUTE_COMPONENTS, route.name)
    ) {
      const state = ports.integration.matching.getSnapshot();
      if (
        route.name === ROUTES.READY_CONFIRMATION &&
        state.reservationId !== route.params?.reservationId
      )
        return null;
      return {
        reservationId: state.reservationId,
        roomId: state.room?.roomId,
        status: state.state === 'matched' ? 'Matched' : undefined,
        requestExit: ports.integration.matching.requestExit,
      };
    }
    if (route.name === ROUTES.LOGIN)
      return { onSubmit: actions.signIn, loading: isPending };
    if (route.name === ROUTES.LOGOUT_CONFIRMATION)
      return { onConfirm: actions.signOut, loading: isPending };
    return null;
  };
  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']}>
        <AppText>
          {ports.notice || 'Offline Chat route QA — synthetic data and fake transports only'}
        </AppText>
        <ScrollView horizontal keyboardShouldPersistTaps="handled">
          <AppButton
            title={ports.signInLocal ? 'Local test login' : 'Fixture A'}
            variant="text"
            onPress={async () => {
              setLocalFailure(false);
              try {
                await actions.signIn(ports.signInLocal ? await ports.signInLocal() : chatQAInput('a'));
              } catch { setLocalFailure(true); }
            }}
          />
          {!ports.signInLocal ? <AppButton
            title="Fixture B"
            variant="text"
            onPress={() => actions.signIn(chatQAInput('b'))}
          /> : null}
          <AppButton
            title={ports.signInLocal ? 'Local logout' : 'Logout fixture'}
            variant="text"
            onPress={actions.signOut}
          />
          <AppButton
            title="VI / EN"
            variant="text"
            onPress={() => setLanguage(language === 'vi' ? 'en' : 'vi')}
          />
          {matchingEnabled && ports.confirmPartner ? (
            <AppButton
              title={ports.signInLocal ? 'Local partner' : 'Confirm synthetic partner'}
              variant="text"
              onPress={() => {
                Promise.resolve().then(ports.confirmPartner).catch(() => setLocalFailure(true));
              }}
            />
          ) : null}
        </ScrollView>
        {ports.diagnostics ? <AppText>{ports.diagnostics()}</AppText> : null}
        {localFailure ? <AppText>Local test service unavailable</AppText> : null}
      </SafeAreaView>
      <DevelopmentChatRoutes
        enabled
        matchingEnabled={matchingEnabled}
        mutationsEnabled={mutationsEnabled}
        components={matchingEnabled ? INTEGRATED_ROUTES : CHAT_ROUTE_COMPONENTS}
      >
        <NavigationContainer>
          <RootNavigator
            session={session}
            getScreenProps={bindings}
            sessionActions={{
              retry: actions.refreshSession,
              signOut: actions.signOut,
            }}
          />
        </NavigationContainer>
      </DevelopmentChatRoutes>
    </View>
  );
}
const styles = StyleSheet.create({ root: { flex: 1 } });
