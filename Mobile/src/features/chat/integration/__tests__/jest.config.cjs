module.exports = {
  rootDir: require('node:path').resolve(__dirname, '../../../../..'),
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/features/chat/integration/__tests__/*.test.jsx'],
  transform: { '\\.[jt]sx?$': 'babel-jest' },
};
