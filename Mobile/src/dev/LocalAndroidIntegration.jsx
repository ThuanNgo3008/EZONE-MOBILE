import React from 'react';
import { AppState } from 'react-native';
import IsolatedChatNavigationQA from './IsolatedChatNavigationQA';
import { createLocalAndroidPorts } from './localAndroidPorts';

/** Never mounted by App.jsx. Explicit development opt-in; release is inert. */
export default function LocalAndroidIntegration({ enabled = false }) {
  if (!__DEV__ || enabled !== true) return null;
  return <IsolatedChatNavigationQA enabled createPorts={createLocalAndroidPorts}
    matchingEnabled sendingEnabled appState={AppState} />;
}
