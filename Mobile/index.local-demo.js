import 'react-native-url-polyfill/auto';
import React from 'react';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

// Selected only by the explicitly requested local Metro config. App's existing
// native initialization is preserved. Even this entry cannot select demo in release.
function LocalDemoRoot() {
  if (!__DEV__) return <App />;
  const LocalDemo = require('./src/dev/LocalAndroidIntegration').default;
  return <LocalDemo enabled />;
}
AppRegistry.registerComponent(appName, () => LocalDemoRoot);
