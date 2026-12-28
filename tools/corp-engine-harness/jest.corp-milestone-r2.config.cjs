const official = require('./jest.config.js');
const dir = ['candidate','advert','tempo','price','price-ram','target','ta2'].includes(process.env.CORP_R2_STRATEGY) ? 'r2-'+process.env.CORP_R2_STRATEGY+'-scripts' : 'r2-baseline-scripts';
module.exports = {
  ...official,
  transform: {
    'r2-(baseline|candidate|advert|tempo|price|price-ram|target|ta2)-scripts/.*\\.js$': ['babel-jest', { presets: [['@babel/preset-env', { targets: { node: 'current' } }]], babelrc:false,configFile:false }],
    ...official.transform,
  },
  moduleNameMapper: {
    ...official.moduleNameMapper,
    '^/corp/(.*)$': '<rootDir>/test/jest/'+dir+'/corp/$1',
    '^/helpers.js$': '<rootDir>/test/jest/'+dir+'/helpers.js',
  }
};
