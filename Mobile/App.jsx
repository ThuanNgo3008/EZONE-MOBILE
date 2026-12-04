import React from 'react';
import { enableScreens } from 'react-native-screens';

// DEVELOPMENT REVIEW ONLY. Opt in locally; keep false for normal startup.
const ENABLE_SHARED_UI_PREVIEW = false;
// OFFLINE NAVIGATION QA ONLY. False keeps the existing preview as the default.
const ENABLE_NAVIGATION_QA = false;
// Isolated real-adapter/provider integration. Never enabled in release.
const ENABLE_SESSION_INTEGRATION_QA = false;

// Fabric (New Architecture) trên RN 0.86 hiện có bug timing với native screens
// (FabricUIManager NullPointerException khi ScreensModule.setupFabric chạy trước
// khi Fabric UIManager sẵn sàng) -> tắt native screens, fallback về View thường.
enableScreens(false);

export default function App() {
  if (__DEV__ && ENABLE_SESSION_INTEGRATION_QA) {
    const SessionIntegrationQA = require('./src/dev/SessionIntegrationQA').default;
    return <SessionIntegrationQA />;
  }
  if (__DEV__ && ENABLE_NAVIGATION_QA) {
    const NavigationQA = require('./src/dev/NavigationQA').default;
    return <NavigationQA />;
  }
  if (__DEV__ && ENABLE_SHARED_UI_PREVIEW) {
    const SharedUIReview = require('./src/dev/SharedUIReview').default;
    return <SharedUIReview />;
  }
  // Defer product imports so the isolated preview cannot initialize their modules.
  const AppNavigator = require('./src/app/OfficialApp').default;
  return <AppNavigator />;
}
