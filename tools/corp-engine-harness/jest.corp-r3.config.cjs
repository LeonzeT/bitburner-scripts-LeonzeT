const official = require('./jest.config.js');
const dir = process.env.CORP_R3_VARIANT === 'candidate' ? 'r3-capital-scripts' : 'fresh-scripts';
module.exports = {
  ...official,
  transform: {
    '(fresh|r3-capital)-scripts/.*\\.js$': ['babel-jest', { presets: [['@babel/preset-env', { targets: { node: 'current' } }]], babelrc:false,configFile:false }],
    ...official.transform,
  },
  moduleNameMapper: {
    ...official.moduleNameMapper,
    '^/corp/(.*)$': '<rootDir>/test/jest/'+dir+'/corp/$1',
    '^/helpers.js$': '<rootDir>/test/jest/'+dir+'/helpers.js',
  }
};
