// Copied alongside the pinned engine jest.config.js by the disposable harness.
const base = require("./jest.config.js");
module.exports = {
  ...base,
  setupFiles: ["<rootDir>/test/jest/RunnerSeedBootstrap.cjs", ...base.setupFiles],
};
