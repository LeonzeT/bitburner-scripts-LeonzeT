const official = require('./jest.config.js');
const dir = process.env.CORP_PRIVATE_STRATEGY === 'candidate' ? 'private-candidate-scripts' : 'private-baseline-scripts';
module.exports = {
  ...official,
  transform: {
    'private-(baseline|candidate)-scripts/.*\\.js$': ['babel-jest', { presets: [['@babel/preset-env', { targets: { node: 'current' } }]], babelrc:false,configFile:false }],
    ...official.transform,
  },
  moduleNameMapper: {
    ...official.moduleNameMapper,
    '^/corp/(.*)$': '<rootDir>/test/jest/'+dir+'/corp/$1',
    '^/helpers.js$': '<rootDir>/test/jest/'+dir+'/helpers.js',
  }
};
