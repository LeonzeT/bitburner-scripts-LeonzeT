const official = require('./jest.config.js');
module.exports = {
  ...official,
  transform: {
    'cross-bn-scripts/.*\\.js$': ['babel-jest', { presets: [['@babel/preset-env', { targets: { node: 'current' } }]], babelrc:false,configFile:false }],
    ...official.transform,
  },
  moduleNameMapper: {
    ...official.moduleNameMapper,
    '^/corp/(.*)$': '<rootDir>/test/jest/cross-bn-scripts/corp/$1',
    '^/helpers.js$': '<rootDir>/test/jest/cross-bn-scripts/helpers.js',
  }
};
