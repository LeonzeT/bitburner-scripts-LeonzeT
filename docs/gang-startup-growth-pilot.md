# Native Gang Funding Pilot — development record

**Status:** experimental, not merged or live-tested beyond independent two-hour native WorkerScript/Engine smoke. Source baseline `corp-integrated-growth-pilot` commit `41edd286d992b0a5bb24b0edd737414f876648a7`, canonical game script `/gangs/gangs.js`. Official engine v3.0.2 (source-harness). Production candidate SHA256 `90df9b3f19e1b9391fc280cf6d46b48de516ad1b255ae77379c372c0010d0d52`.

## Starting state and methodology

All BN2 runs begin in fresh native prestige from the user's source-file profile, with $1,262 personal cash, Slum Snakes membership supplied as an eligibility fixture, no existing gang, no gifted member stats, respect, territory, or cash. The actual user's manager creates the gang and recruits three free members. BN1 starts in an explicitly post-eligibility fixture (karma −54,000 and Slum Snakes membership) with an additional $10B supplied as a hypothetical completed-casino bankroll. Neither casino nor karma-acquisition time is simulated by this benchmark. Native 200ms cycles process the official gang engine and actual Netscript APIs, with seeded game RNG and direct IPC wrapper for lightweight temporary-script commands. All candidate variants use the same actual manager logic apart from deliberate isolated changes; harness stop guard and simulated IPC wrapper are test-only. Player income is starting-cash-adjusted **net** native gang revenue, including all gang expenses. The test does not simulate concurrent hacking, stocks, sleeves, or other autopilot behavior.

## Diagnosis and candidate

1. Original charter prioritized a fixed high charisma target even when combat defense remained ~50. It never ascended in the two 24h baseline runs. Bootstrap combat up to defense 100 first (and sort weak members first), delay the 400 flat charisma floor until roster≥8, retain scalable charisma/DEX ratio.
2. Source constants demonstrate normal updates are 2 seconds, bonus batches capped at 5 seconds, territory every 100 cycles (20 game-seconds). Fixed 9+1 scheduling plus polling after assigning crimes drifted out of phase. Synchronize from native opponent-power changes and actual elapsed gang update duration; remove the polling wait; retain safe member-selective territory actions. Respect the reported bonus time rather than assuming 400-cycle batches.
3. Strict 99% post-ascension wanted-penalty gate repeatedly froze ascensions near the equilibrium. Only after all 12 members are recruited, allow a predicted 2% maximum wanted penalty after ascension (98% multiplier), strengthen existing recovery toward 99.25%, preserve recruitment and respect safeguards. This is **not** a hard worst-case wanted guarantee: ordinary wanted accrual and losses can temporarily reduce the multiplier.
4. Refresh survivor roster after warfare before restoring assignments, refresh/wait after errors to prevent stale-member busy loops. This fixed the late BN1 stall: actual native loss was replaced with another recruit and run completed. Death chance remains nonzero; cannot guarantee a zero-loss run. A variant with 500 defense floor whenever clashing was independently tested (seed 314159265: $150B at 20.903h, $7.823T net at 24h, one death versus $10.871T and one death in the selected candidate); not promoted.
5. Aggressive gear budget was not selected. Existing script already refreshes native costs. No new large gear budget, reserve bypass, or new high-RAM dependency.

## Results

| Native BN2 scenario | Seed | Net $B at ~24h | Time to $150B net | Members | Ascensions | Territory | Wanted multiplier | Deaths |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Original | 12345678 | 1.241 | not reached | 9 | 0 | 14.29% | 99.001% | 0 |
| Original | 98765432 | 1.243 | not reached | 9 | 0 | 14.29% | 99.002% | 0 |
| Combat bootstrap only | 12345678 | 49.67 | not reached | 12 | 272 | 14.29% | 99.230% | 0 |
| Bootstrap + synch | 12345678 | 11,682.44 | 20.570h | 12 | 648 | 73.75% | 99.813% | 0 |
| Bootstrap + synch | 98765432 | 7.103 | not reached | 12 | 70 | 16.28% | 99.008% | 0 |
| Final policy | 12345678 | 42,868.70 | 19.848h | 12 | 741 | 85.05% | 99.886% | 0 |
| Final policy | 98765432 | 6,115.85 | 20.946h | 12 | 606 | 68.25% | 99.438% | 0 |
| Final policy + survivor recovery | 314159265 | 10,871.40 | 20.868h | 12 | 684 | 71.64% | 99.545% | 1 (replaced) |

The two matched baseline seeds show 34,553× and 4,920× final net cash for final policy respectively, but absolute 24h revenue is highly seed-dependent. $150B crossing in these BN2 seeds varied by ~1.10h. The first $1M was delayed from 0.468h to 0.558h in seed 1; bootstrapping small starting cash takes time and need not be the fastest standalone money source. First $10M improved from 2.309h to 1.999h; initial tradeoff is real.

BN1 post-eligibility / $10B seeded starting cash: final policy reached $150.076B **additional** net gang income at 25.376 game-hours, leaving $160.076B cash after $104.693B equipment/augmentation expenses, with 12 members, 223 ascensions, power 4,418.56, 40.62% territory, 98.523% wanted multiplier, $4.895M faction reputation and one replaced death. This demonstrates capital generation sufficient for founding corp outside BN3, but not a complete fresh-BN startup time.

Other validation: 15ms artificial helper latency independently reproduced sync-only seed 1 24h exact result. Root's native full WorkerScript/Engine actual 2h smoke on earlier production candidate (SHA `13542cc87060301eeea95dfdeeb0b6470f11afe19badb0150dc16b41e8ee5248`; final additional change is defensive survivor refresh and retry against stale roster) passed with actual native helper temp workers and no runtime errors. Original vs candidate gross cash $9.895M vs $10.008M, gang power 1 vs 9.73, respect 1586 vs 1707, wanted 99.00% vs 99.56%, 7 members each; sampled manager RAM 3.7GB both. The fast isolated harness and actual orchestration smoke differ in absolute early cash due to different IPC scheduling, so do not claim exact cross-harness cash equivalence.

## Reproduction

From `source-harness` with official dependencies installed, set `GANG_PROFILE` to the archived save profile file. Example:

```
GANG_PROFILE=/path/to/archived-save.json.gz GANG_HOURS=24 GANG_SEED=314159265 \
GANG_VARIANT=relax GANG_OUTPUT=/path/to/result.json \
./node_modules/.bin/jest --config jest.gang-native.config.cjs --runInBand \
--runTestsByPath test/jest/GangNative.test.ts
```

For initial cash fixture use `GANG_NODE=1 GANG_CASH=10000000000`; to bound a long run at $150B net use `GANG_STOP_NET=150000000000`. `GANG_HELPER_LATENCY_MS=15` injects simulated per-call latency. Harness variant `relax.js` contains the production policy and harness-only `ns.__end` termination. Production candidate does not include that marker, mock helpers, or benchmark files. Current production candidate is in `candidate/gangs/gangs.js`, patch `candidate.patch`.

The JSON snapshots contain exact metrics, event logs (last 1,000 at most), seed, profile Source-Files, and periodic native measurements. Earlier source variants before survivor refresh are represented in stage1/stage2 archives. Note quarter-hour samples can land on a territory-only batch where instantaneous money rate is zero; cumulative net cash and native milestone crossings are the principal metrics. No game/branch changes have been merged.
