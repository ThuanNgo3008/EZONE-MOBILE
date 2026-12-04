const { mergeConfig } = require('@react-native/metro-config');
const normal = require('./metro.config');
const { rewriteLocalDemoRequest } = require('./src/dev/localDemoLauncher.cjs');

module.exports = mergeConfig(normal, {
  server: { rewriteRequestUrl: rewriteLocalDemoRequest },
});
