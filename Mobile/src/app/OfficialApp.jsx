import React, { useEffect, useRef, useState } from 'react';
import { AppState, StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { LanguageProvider, useTranslation } from '../shared/i18n';
import {
  VerifiedSessionProvider,
  useVerifiedSession,
} from './session/VerifiedSessionProvider';
import RootNavigator from './navigation/RootNavigator';
import { NAVIGATORS, ROUTES, SUPPORT_ROUTES } from './navigation/routes';
import { CHAT_ROUTE_COMPONENTS } from './navigation/ChatRoutes';
import { MATCHING_ROUTE_COMPONENTS } from './navigation/MatchingRoutes';
import {
  ChatUIProvider,
  useChatUI,
} from '../features/chat/integration/ChatUIProvider';
import { moderationNotice } from '../features/chat/integration/moderationNotice';
import CallOverlay from '../features/chat/integration/CallOverlay';
import { revealAccess } from '../features/chat/integration/revealAccess';
import { createOfficialIntegration } from './runtime/createOfficialIntegration';
import { useChatPush } from './runtime/useChatPush';
const routes = Object.freeze({
  ...CHAT_ROUTE_COMPONENTS,
  ...MATCHING_ROUTE_COMPONENTS,
});
const loginIssue = {
  auth_sign_in_rejected: 'login.credentialsError',
  outside_demo: 'delivery.outsideDemo',
  eiu_required: 'delivery.eiuRequired',
  profile_missing: 'delivery.profileMissing',
  access_denied_unspecified: 'delivery.ineligibleAccount',
  network: 'delivery.connectionUnavailable',
  timeout: 'delivery.connectionUnavailable',
  service_unavailable: 'delivery.connectionUnavailable',
  firestore_quota: 'chat.firestoreQuota',
};
export default function OfficialApp({
  createPorts = createOfficialIntegration,
}) {
  const [ports, setPorts] = useState(null);
  const navigation = useRef(null);
  const factory = useRef(createPorts);
  const createAdapter = useRef(({ onAccountInvalidated }) => {
    const value = factory.current({ onAccountInvalidated });
    setPorts(value);
    return {
      ...value.integration.session,
      dispose() {
        value.integration.dispose().catch(() => {});
      },
    };
  });
  return (
    <SafeAreaProvider>
      <StatusBar
        barStyle="dark-content"
        backgroundColor="transparent"
        translucent
      />
      <LanguageProvider>
        <VerifiedSessionProvider
          createAdapter={createAdapter.current}
          appState={AppState}
        >
          <NavigationContainer ref={navigation}>
            {ports ? (
              <ChatUIProvider
                integration={ports.integration}
                sendingEnabled
                mutationsEnabled
                productEnabled
              >
                <ApplicationNavigation ports={ports} navigation={navigation} />
              </ChatUIProvider>
            ) : (
              <UnavailableNavigation />
            )}
          </NavigationContainer>
        </VerifiedSessionProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
function UnavailableNavigation() {
  const { session, actions } = useVerifiedSession();
  return (
    <RootNavigator
      session={session}
      sessionActions={{
        retry: actions.refreshSession,
        signOut: actions.signOut,
      }}
    />
  );
}
function ApplicationNavigation({ ports, navigation }) {
  const { session, actions, isPending, reason, error, pendingOperations } =
    useVerifiedSession();
  const { integration, scope, data, isCurrent } = useChatUI();
  const { t, language } = useTranslation();
  useChatPush({ chatPush: ports.chatPush, integration, scope, status: session.status, language, navigation });
  const signOut = async () => {
    const account = integration.session.getSnapshot().accountKey;
    if (account) await ports.chatPush?.revoke?.(account)?.catch(() => {});
    if (integration.session.getSnapshot().accountKey === account) return actions.signOut();
  };
  const [authError, setAuthError] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [supportStatus, setSupportStatus] = useState(null);
  const [resendFeedback, setResendFeedback] = useState(null);
  const [cooldownTime, setCooldownTime] = useState(0);
  const retryAt = resendFeedback?.accountKey === session.accountKey ? resendFeedback?.retryAt : 0;
  useEffect(() => {
    if (!retryAt || session.status !== 'verificationRequired') return;
    const time = Date.now();
    setCooldownTime(time);
    if (time >= retryAt) return;
    const timer = setInterval(() => {
      const tick = Date.now();
      setCooldownTime(tick);
      if (tick >= retryAt) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAt, session.status]);
  const refreshProfile = async () => {
    if (!scope) return;
    try {
      const value = await ports.profile();
      if (integration.session.getSnapshot().accountKey === scope) {
        setProfile({ scope, value });
        setProfileError(false);
      }
    } catch {
      if (integration.session.getSnapshot().accountKey === scope)
        setProfileError(true);
    }
  };
  useEffect(() => {
    setProfile(null);
    setProfileError(false);
    setSaving(false);
    setAuthError(false);
    setSupportStatus(null);
  }, [scope, session.status]);
  useEffect(() => {
    if (!scope) return;
    refreshProfile();
    const load = () => {
      if (AppState.currentState === 'active') integration.store.loadModeration({ automatic: true }).catch(() => {});
    };
    load();
    const focus = AppState.addEventListener('change', state => { if (state === 'active') load(); });
    const timer = setInterval(load, 30000);
    return () => { clearInterval(timer); focus.remove(); };
    // Each response is fenced by the session account key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, integration]);
  const moderation = data.moderation;
  const sendVerification = async () => {
    const { accountKey } = integration.session.getSnapshot();
    const result = await actions.sendVerificationEmail(language);
    const current = integration.session.getSnapshot();
    if (current.accountKey !== accountKey || current.status !== 'verificationRequired') return;
    const key = result.reason === 'verification_email_sent' ? 'verification.resendRequested'
      : result.reason === 'verification_throttled' ? 'verification.resendThrottled'
      : 'verification.resendFailed';
    setCooldownTime(Date.now());
    setResendFeedback({ accountKey, key, retryAt: result.retryAt });
  };
  const bindings = ({ route, navigate }) => {
    const name = route.name,
      roomId = route.params?.roomId;
    if (name === ROUTES.SPLASH && reason === 'verification_unresolved')
      return { notice: t('verification.notVerified') };
    if (name === SUPPORT_ROUTES.REPORTS)
      return isCurrent()
        ? { loadReports: options => integration.store.listMyReports(options) }
        : null;
    if (name === SUPPORT_ROUTES.APPEALS) {
      if (session.status !== 'authenticated' && reason !== 'account_banned')
        return null;
      if (reason === 'account_banned')
        return {
          accountBanned: true,
          status: supportStatus,
          loading: isPending,
          onRefresh: async () => {
            const result = await actions.getAccountSupportStatus();
            if (!result.accepted) throw new Error('support_unavailable');
            setSupportStatus(result.accountAppealStatus || null);
            return result;
          },
          onSubmit: actions.submitAccountAppeal,
        };
      return {
        enforcement: moderation,
        loadAppeals: options => integration.store.listMyAppeals(options),
        status: moderation?.appealStatus,
        loading: moderation?.loading,
        error: moderation?.error,
        onRefresh: () => {
          if (isCurrent()) return integration.store.loadModeration();
        },
        onSubmit:
          moderation?.latestCaseId &&
          !moderation.appealStatus &&
          moderation.caseStatus !== 'Dismissed'
            ? text =>
                isCurrent()
                  ? integration.store.submitAppeal(text)
                  : Promise.resolve({ accepted: false })
            : undefined,
      };
    }
    const room =
      roomId &&
      (data.rooms[roomId]?.room ||
        data.list.rooms.find(r => r.roomId === roomId));
    if (name === ROUTES.LOGIN)
      return {
        accountBanned: reason === 'account_banned',
        onResetPassword: ports.resetPassword
          ? targetEmail => ports.resetPassword(targetEmail, language)
          : undefined,
        loading: isPending,
        error: loginIssue[reason] || authError || error
          ? t(loginIssue[reason] || (typeof authError === 'string' ? authError : 'delivery.authError'))
          : undefined,
        onSubmit: async input => {
          setAuthError(false);
          const result = await actions.signIn(input);
          setAuthError(!result.accepted || !['authenticated', 'verificationRequired'].includes(result.status)
            ? loginIssue[result.reason] || true : false);
        },
        onSubmitAccountAppeal: actions.submitAccountAppeal,
        onGetAccountSupportStatus: actions.getAccountSupportStatus,
        onAccountSignOut: actions.signOut,
        onRefreshAccountStatus: actions.refreshSession,
        onAppeals: () => navigate(SUPPORT_ROUTES.APPEALS),
      };
    if (name === ROUTES.REGISTER)
      return {
        loading: isPending,
        error: authError ? t(typeof authError === 'string'
          ? authError : 'delivery.authError') : undefined,
        onSubmit: async input => {
          setAuthError(false);
          const result = await actions.register(input);
          if (
            !result.accepted ||
            result.reason !== 'registration_requires_verification'
          ) {
            if (result.reason !== 'email_already_registered' && !result.registrationFields?.length)
              setAuthError(result.reason === 'registration_not_allowed'
                ? 'register.notAllowed'
                : loginIssue[result.reason] || true);
            return result;
          }
          const signed = await actions.signIn({ email: input.email, password: input.password });
          if (signed.accepted && signed.status === 'verificationRequired')
            await sendVerification();
          else if (signed.status !== 'authenticated') setAuthError(true);
        },
      };
    if (name === ROUTES.EMAIL_VERIFICATION) {
      const resendResult = resendFeedback?.accountKey === session.accountKey
        ? resendFeedback : null;
      const cooldown = retryAt ? Math.max(0, Math.ceil((retryAt - cooldownTime) / 1000)) : null;
      return {
        onBack: actions.signOut,
        onRefresh: () => {
          setAuthError(false);
          setResendFeedback(previous => previous && { ...previous, key: null });
          return actions.refreshVerificationStatus();
        },
        busyAction: pendingOperations.includes('refreshVerificationStatus')
          ? 'refresh' : pendingOperations.includes('sendVerificationEmail') ? 'resend' : null,
        onResend: actions.sendVerificationEmail ? sendVerification : undefined,
        resendCooldownSeconds: cooldown,
        resendCooldownTotalSeconds: 60,
        notice: resendResult?.key === 'verification.resendRequested'
          ? t(resendResult.key)
          : reason === 'verification_unresolved' ? t('verification.notVerified') : undefined,
        error: resendResult?.key && resendResult.key !== 'verification.resendRequested'
          ? t(resendResult.key)
          : error && reason !== 'verification_unresolved' ? t('verification.statusFailed') : undefined,
      };
    }
    if (name === ROUTES.LOGOUT_CONFIRMATION)
      return { onConfirm: signOut, loading: isPending };
    if (name === ROUTES.MY_PROFILE || name === ROUTES.EDIT_PROFILE)
      return {
        profile: profile?.scope === scope ? profile.value : undefined,
        profileKey: scope,
        onPickPhoto: scope ? ports.pickProfilePhoto : undefined,
        canEdit: !!scope,
        loading: saving,
        error: profileError ? t('chat.error') : undefined,
        onRetry: refreshProfile,
        onSave: async input => {
          if (!isCurrent() || saving) return { accepted: false };
          setSaving(true);
          setProfileError(false);
          try {
            const value = await ports.profile(input);
            if (integration.session.getSnapshot().accountKey !== scope)
              return { accepted: false };
            setProfile({ scope, value });
            return { accepted: true };
          } catch {
            if (isCurrent()) setProfileError(true);
            return { accepted: false };
          } finally {
            if (integration.session.getSnapshot().accountKey === scope)
              setSaving(false);
          }
        },
      };
    if (name === ROUTES.HOME)
      return {
        onRandomMatch: () => navigate(ROUTES.RANDOM_MATCHING),
        onSmartMatch: () => navigate(ROUTES.SMART_MATCHING),
        matchingRestricted: moderation?.chatRestricted,
        restrictionNotice: moderation?.chatRestricted
          ? moderationNotice(moderation, t, language)
          : undefined,
      };
    if (name === ROUTES.SMART_MATCHING)
      return {
        profileInterests: profile?.scope === scope ? profile?.value.interests : undefined,
        onSubmit: preferences => {
          const result = integration.matching.startSmart(preferences);
          navigate(ROUTES.RANDOM_MATCHING);
          return result;
        },
      };
    if (Object.hasOwn(MATCHING_ROUTE_COMPONENTS, name)) {
      const current = integration.matching.getSnapshot();
      return {
        selectedAnimal: profile && profile.scope === scope ? profile.value.anonymousAnimal : undefined,
        reservationId: current.reservationId,
        roomId: current.room?.roomId,
        status: current.state === 'matched' ? 'Matched' : undefined,
        requestExit: integration.matching.requestExit,
      };
    }
    if (roomId)
      return room
        ? { roomId, room, access: revealAccess(room, data.reveals?.[roomId]) }
        : null;
    if (name === ROUTES.SETTINGS)
      return {
        moderationAvailable: true,
        restriction:
          moderation?.loaded &&
          (moderation.chatRestricted ||
            moderation.confirmedCount > 0 ||
            moderation.caseStatus === 'PendingReview')
            ? {
                scope: moderation.chatRestricted
                  ? 'chat'
                  : moderation.caseStatus === 'PendingReview'
                  ? 'review'
                  : 'warning',
                message: moderationNotice(moderation, t, language),
                appealStatusLabel: moderation.appealStatus
                  ? t('enforcement.appeal.' + moderation.appealStatus)
                  : undefined,
              }
            : undefined,
        onSubmitAppeal:
          moderation?.latestCaseId && !moderation.appealStatus
            ? explanation => {
                if (isCurrent())
                  return integration.store.submitAppeal(explanation);
              }
            : undefined,
      };
    return null;
  };
  return (
    <>
      <RootNavigator
        session={session}
        getScreenProps={bindings}
        routeComponents={routes}
        sessionActions={{
          retry: actions.refreshSession,
          signOut,
        }}
      />
      <CallOverlay
        onReturnToChat={roomId => {
          const nav = navigation.current;
          if (!isCurrent() || !nav?.isReady()) return;
          const current = nav.getCurrentRoute();
          if (
            current?.params?.roomId === roomId &&
            [ROUTES.ANONYMOUS_CHAT, ROUTES.REVEALED_CHAT].includes(current.name)
          )
            return;
          const snapshot = integration.store.getSnapshot();
          const room = snapshot.rooms[roomId]?.room;
          const access = revealAccess(room, snapshot.reveals?.[roomId]);
          if (access?.revealStatus === 'confirmed')
            nav.navigate(NAVIGATORS.APP, {
              screen: ROUTES.REVEALED_CHAT,
              params: { roomId },
            });
        }}
      />
    </>
  );
}
