// Jest setupFiles entry, before native modules (and Lodash) import.
// Isolated experimental runner only. Reset the *same* function's state so
// dependencies capturing Math.random at import see the intended per-game seed.
const original = Math.random;
let state = (12345678 + Number(process.env.HACK_SEED || 0)) >>> 0;
let calls = 0;
function seededRandom() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  calls++;
  return state / 4294967296;
}
Object.defineProperty(globalThis, "__runnerSeedControl", {
  configurable: true,
  value: Object.freeze({
    reset(seed) { state = seed >>> 0; calls = 0; },
    snapshot() { return { state, calls }; },
    installed() { return Math.random === seededRandom; },
    original,
  }),
});
Math.random = seededRandom;
