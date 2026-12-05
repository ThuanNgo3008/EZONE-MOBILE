module.exports = {
  rootDir: require('node:path').resolve(__dirname, '../../../../..'),
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/features/matching/**/__tests__/*.test.{js,jsx}'],
  transform: { '\\.[jt]sx?$': 'babel-jest' },
};
