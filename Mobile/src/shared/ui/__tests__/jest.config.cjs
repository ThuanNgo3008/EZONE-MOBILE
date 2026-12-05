// Isolated JS contracts only. Does not replace the project's native Jest setup.
module.exports = {
  rootDir: require('node:path').resolve(__dirname, '../../../..'),
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/shared/ui/__tests__/*.test.jsx'],
  transform: { '\\.[jt]sx?$': 'babel-jest' },
};
