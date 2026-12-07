module.exports = {
  preset: '@react-native/jest-preset',
  // Reusable helpers live beside tests under __tests__; discover only tests.
  testMatch: ['**/?(*.)+(spec|test).[jt]s?(x)'],
  transform: {
    '^.+\\.[jt]sx?$': 'babel-jest',
  },
  // React Navigation publishes ESM in lib/module; transform the RN ecosystem
  // through the existing React Native Babel preset for Jest.
  transformIgnorePatterns: [
    'node_modules/(?!(?:((jest-)?react-native|@react-native(?:-[^/]+)?|@react-navigation)(?:/|$)))',
  ],
};
