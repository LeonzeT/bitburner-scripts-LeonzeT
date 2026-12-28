const official=require('./jest.config.js');
module.exports={...official,transform:{'gang-native-scripts/.*\\.js$':['babel-jest',{presets:[['@babel/preset-env',{targets:{node:'current'}}]],babelrc:false,configFile:false}],...official.transform},moduleNameMapper:{...official.moduleNameMapper,'^/helpers.js$':'<rootDir>/test/jest/gang-native-scripts/helpers.js'}};
