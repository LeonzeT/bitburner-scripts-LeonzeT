const official = require('./jest.config.js');
const dir = process.env.CORP_VARIANT === 'surge' ? 'split-scripts' : process.env.CORP_VARIANT === 'early' ? 'early-scripts' : process.env.CORP_VARIANT === 'late' ? 'late-scripts' : process.env.CORP_VARIANT === 'candidate' ? 'candidate-scripts' : 'checkpoint-scripts';
module.exports = {
  ...official,
  transform: {
    '(checkpoint|candidate|late|early|surge|split)-scripts/.*\\.js$': ['babel-jest', { presets: [['@babel/preset-env', { targets: { node: 'current' } }]], babelrc:false,configFile:false }],
    ...official.transform,
  },
  moduleNameMapper: {
    ...official.moduleNameMapper,
    '^/corp/(.*)$': '<rootDir>/test/jest/'+dir+'/corp/$1',
    '^/helpers.js$': '<rootDir>/test/jest/'+dir+'/helpers.js',
  }
};
