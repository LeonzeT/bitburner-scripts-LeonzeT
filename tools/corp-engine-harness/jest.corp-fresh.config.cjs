const official = require('./jest.config.js');
module.exports = {
  ...official,
  transform: {
    'fresh-scripts/.*\\.js$': ['babel-jest', { presets: [['@babel/preset-env', { targets: { node: 'current' } }]], babelrc:false,configFile:false }],
    ...official.transform,
  },
  moduleNameMapper: {
    ...official.moduleNameMapper,
    '^/corp/(.*)$': '<rootDir>/test/jest/fresh-scripts/corp/$1',
    '^/helpers.js$': '<rootDir>/test/jest/fresh-scripts/helpers.js',
  }
};
