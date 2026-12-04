module.exports = {
  rootDir: require('node:path').resolve(__dirname, '../../../..'),
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/shared/i18n/__tests__/*.test.jsx'],
  transform: { '\\.[jt]sx?$': 'babel-jest' },
};
