// Test the real game API, with an in-fixture fixed six-neighbor list.
// No mocks of probe, Lodash, cache rewards, or native game behavior.
import { Player } from "../../src/Player";
import { getDarkscapeNavigator } from "../../src/DarkNet/effects/effects";
import { getAllMovableDarknetServers } from "../../src/DarkNet/utils/darknetNetworkUtils";
import { GetServerOrThrow } from "../../src/Server/AllServers";
import { SpecialServers } from "../../src/Server/data/SpecialServers";
import { fixDoImportIssue, getNS, initGameEnvironment, setupBasicTestingEnvironment } from "./Utilities";

type SeedControl = { reset(seed: number): void; snapshot(): { state: number; calls: number }; installed(): boolean };
const boot: SeedControl | undefined = (globalThis as any).__runnerSeedControl;
const mode = process.env.HACK_PROBE_MODE ?? "late";
const seed = (12345678 + Number(process.env.HACK_SEED || 0)) >>> 0;

test("native Darknet probe consumes the intended seeded RNG", () => {
  fixDoImportIssue();
  const original = Math.random;
  let state = 0;
  let calls = 0;
  const late: SeedControl = {
    reset(s) { state = s >>> 0; calls = 0; },
    snapshot() { return { state, calls }; },
    installed() { return Math.random === lateRandom; },
  };
  function lateRandom() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    calls++;
    return state / 4294967296;
  }
  if (mode === "preimport") expect(boot).toBeDefined();
  else expect(boot).toBeUndefined();
  const control = boot ?? late;
  if (!boot) Math.random = lateRandom;
  expect(control.installed()).toBe(true);
  try {
    // Use fixed setup seed in all modes; independently reseed measurement below.
    control.reset(12345678);
    initGameEnvironment();
    setupBasicTestingEnvironment();
    Player.sourceFiles.set(15, 1);
    getDarkscapeNavigator();
    const host = GetServerOrThrow(SpecialServers.DarkWeb);
    const names = getAllMovableDarknetServers().filter(s => s.hostname !== host.hostname)
      .map(s => s.hostname).sort().slice(0, 6);
    expect(names).toHaveLength(6);
    expect(new Set(names).size).toBe(6);
    // Restrict only this synthetic fixture's neighbor list, not the actual API.
    host.serversOnNetwork.splice(0, host.serversOnNetwork.length, ...names);
    const ns = getNS(SpecialServers.DarkWeb);
    const identity = names.map((_, i) => i);

    control.reset(seed);
    const actual: number[][] = [];
    for (let k = 0; k < 20; k++) {
      const row = ns.dnet.probe().map(name => names.indexOf(name));
      expect([...row].sort((a,b) => a-b)).toEqual(identity);
      actual.push(row);
    }
    const observed = control.snapshot();

    // Independent reference for the pinned Lodash Fisher-Yates variant: one
    // seeded draw per element, including the final size-one range.
    let reference = seed;
    const expected: number[][] = [];
    for (let k = 0; k < 20; k++) {
      const row = [...identity];
      for (let i = 0; i < row.length; i++) {
        reference = (Math.imul(reference, 1664525) + 1013904223) >>> 0;
        const j = i + Math.floor((reference / 4294967296) * (row.length - i));
        [row[i], row[j]] = [row[j], row[i]];
      }
      expected.push(row);
    }
    const evidence = { mode, seed, actual, expected, observed, expectedState: reference };
    console.log("PROBE_RNG_EVIDENCE " + JSON.stringify(evidence));
    if (mode === "preimport") {
      expect(observed).toEqual({ state: reference, calls: 120 });
      expect(actual).toEqual(expected);
    } else {
      // The late replacement does not reach Lodash's captured nativeRandom.
      expect(observed).toEqual({ state: seed, calls: 0 });
      expect(actual).not.toEqual(expected);
    }
  } finally {
    if (!boot) Math.random = original;
  }
});
