module.exports = {
  moduleFileExtensions: [
    'mjs',
    'js',
    'json',
    'jsx',
    'ts',
    'tsx',
    'node',
  ],
  testEnvironment: 'node',
  testMatch: [
    '**/*.test.js',
    '**/*.test.mjs',
  ],
  transform: {
    '^.+\\.js$': 'babel-jest',
    '^.+\\.mjs$': 'babel-jest',
  },
  transformIgnorePatterns: [
    '/node_modules/.*',
  ],
}
