module.exports = {
  rootDir: require('node:path').resolve(__dirname, '../../../../..'),
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/features/chat/data/__tests__/*.test.js'],
  transform: { '\\.[jt]sx?$': 'babel-jest' },
};
