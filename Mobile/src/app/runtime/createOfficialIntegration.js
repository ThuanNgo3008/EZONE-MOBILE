import { AppState, NativeModules } from 'react-native';
import { createSessionMatchingIntegration } from '../../features/matching/data/sessionMatchingIntegration';
import { createNativeSharingIO, pickAndroidMedia } from '../../features/chat/data/nativeSharingIO';
import { createNativeCallingMedia } from '../../features/chat/data/nativeCallingMedia';
import { createCredentialManager } from '../session/credentialManager';
import { nativeEnvironment, localEmulatorFetch } from './environment';
import { nativeHttp } from './nativeHttp';
import { createChatHubConnection } from '../../features/chat/data/signalRConnection';
import { profilePhotoUri } from '../../shared/artwork/profilePhoto';
import { requestFirebasePasswordReset } from '../session/firebaseAuthTransport';
let credentials;
let traceSequence = 0;
export function createOfficialIntegration({ onAccountInvalidated } = {}) {
  const environment = nativeEnvironment();
  const keychain = environment.local ? (() => {
    const native = require('react-native-keychain');
    const options = { service: 'ezone.localdemo.session' };
    return {
      async getFirebaseRefreshToken() { const value = await native.getGenericPassword(options); return value ? value.password : null; },
      saveFirebaseSession: token => native.setGenericPassword('firebase', token, options),
      clearFirebaseSession: () => native.resetGenericPassword(options),
    };
  })() : require('../../services/firebaseStorage');
  if (!credentials) credentials = createCredentialManager({
    readToken: keychain.getFirebaseRefreshToken,
    async saveToken(token) { await keychain.saveFirebaseSession(token); if (await keychain.getFirebaseRefreshToken() !== token) throw new Error('storage_write_failed'); },
    async clearToken() { await keychain.clearFirebaseSession(); if (await keychain.getFirebaseRefreshToken() !== null) throw new Error('cleanup_failed'); },
  });
  const native = NativeModules.EZoneEnvironment;
  const officialHttp = async (url, options = {}) => {
    const path = new URL(url).pathname;
    const trace = (!options.method || options.method === 'GET') && (
      path === '/api/firebase-chat-rooms' ? 'ezone_chat_inbox' :
        /^\/api\/firebase-chat-messages\/[^/]+$/.test(path) ? 'ezone_chat_page' : null
    );
    if (!trace) return nativeHttp(url, options);
    const key = String(++traceSequence);
    native?.startChatTrace?.(key, trace);
    try {
      return await nativeHttp(url, options);
    } finally {
      native?.stopChatTrace?.(key);
    }
  };
  const fetchImpl = environment.local ? localEmulatorFetch(nativeHttp) : officialHttp;
  const hubUrl = environment.backend + '/firebaseChatHub';
  let profileRequest, pushRequest;
  const integration = createSessionMatchingIntegration({ chatOptions: {
    installProfileRequest: value => { profileRequest = value; },
    installPushRequest: value => { pushRequest = value; },
    sessionOptions: {
      baseUrl: environment.backend + '/api', apiKey: environment.apiKey, fetchImpl, credentialManager: credentials,
      onAccountInvalidated(event) {
        if (!environment.local) native?.clearChatPush?.();
        onAccountInvalidated?.(event);
      },
    },
    connectionOptions: {
      onIncomingMessage() {
        if (AppState.currentState === 'active') native?.playChatNotification?.();
      },
    },
    hubUrl,
    createConnection: options => createChatHubConnection({ ...options, hubUrl, useNativeHttp: true }),
    enableSending: true, enableRoomMutations: true, enableModeration: true, enableReveal: true, enableMessageMutations: true,
    sharingIO: createNativeSharingIO(),
    callingMedia: createNativeCallingMedia({ diagnostics: environment.local }),
  } });
  let pushInstallation;
  return {
    integration, environment, fetchImpl,
    chatPush: !environment.local && native?.prepareChatPush ? {
      prepare: () => native.prepareChatPush(),
      prepareChannel: language => native.prepareChatNotificationChannel?.(language),
      clear() {
        pushInstallation = undefined;
        native.clearChatPush();
      },
      async revoke(scope) {
        const installation = pushInstallation;
        this.clear();
        if (installation?.scope !== scope) return;
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), 900);
        try {
          const { token, binding } = installation;
          await pushRequest({ method: 'DELETE', path: '/firebase-chat-push', body: { token, binding }, signal: abort.signal });
        } finally { clearTimeout(timer); }
      },
      takeRoom: () => native.takeChatPushRoom(),
      takeCall: () => native.takeIncomingCall?.(),
      async register(body, signal) {
        const scope = integration.session.getSnapshot().accountKey;
        const result = await pushRequest({ method: 'PUT', path: '/firebase-chat-push', body, signal });
        if (result.status !== 204 || signal.aborted || integration.session.getSnapshot().accountKey !== scope) return false;
        pushInstallation = { token: body.token, binding: body.binding, scope };
        return true;
      },
    } : null,
    resetPassword: (email, language) => requestFirebasePasswordReset({
      email, language, fetchImpl, apiKey: environment.apiKey,
    }),
    async profile(body) {
      const result = await profileRequest({ method: body ? 'PATCH' : 'GET', path: '/firebase-profile', body });
      if (result.status !== 200) throw new Error('profile_unavailable');
      return result.body;
    },
    async pickProfilePhoto(source = 'Image', language) {
      const asset = await pickAndroidMedia(source, 'front', {
        mediaType: 'photo', selectionLimit: 1, includeBase64: true,
        maxWidth: 320, maxHeight: 320, quality: 0.72, includeExtra: false,
      }, language);
      if (!asset) return undefined;
      const photo = asset?.base64
        ? profilePhotoUri(`data:${asset.type};base64,${asset.base64}`, true)
        : undefined;
      if (!photo) throw new Error('invalid_profile_photo');
      return photo;
    },
  };
}

