module.exports = { rootDir: require('node:path').resolve(__dirname, '../../..'), testEnvironment:'node', testMatch:['<rootDir>/src/app/runtime/*.test.{js,jsx}'],transform:{'\\.[jt]sx?$':'babel-jest'} };

