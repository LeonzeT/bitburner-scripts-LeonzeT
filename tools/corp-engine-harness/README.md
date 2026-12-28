# Isolated official-engine corporation benchmark (pilot)

This is a headless, accelerated **test** of the unmodified Bitburner v3.0.2
corporation engine and actual Netscript API implementations. It addresses
ephemeral browser sessions repeatedly restoring old game saves. It does
**not** modify a live game, advance an imported computer save, or replace
full-system in-browser acceptance testing.

## Reproduce

Requirements: Bash (e.g. WSL on Windows), Git, Python 3, Node 24+, npm,
and access to the public official source and package registry.

From the branch containing this harness:

```bash
./tools/corp-engine-harness/run.sh /private/path/checkpoint.json.gz <expected-sha256> /path/to/candidate-checkout
```

Omit the third argument for private-to-public handoff validation only.
The baseline is the local repository containing this harness, or override
`CORP_BASELINE_DIR` with a checkout matching the checkpoint scripts. The
runner creates a fresh private output directory and clones exactly game
commit `5b36fe243bf74d3b667a9224f3a8579e61b24f28` (tag v3.0.2). It
installs lockfile dependencies with install scripts disabled, checks the
checkpoint SHA-256, native phase 9 and all matching baseline corporation
and helper sources, and validates the optional candidate deployment
manifest. Sync-style BOM and line-ending normalization is permitted in
source comparisons. It never writes to the original checkpoint.

Optional variables:

- `CORP_WORK_PARENT`: parent directory for a fresh temporary run
  (default `/tmp`).
- `CORP_NPM_CACHE`: writable npm cache directory.
- `CORP_MAX_PRIVATE_STATES`: maximum private state transitions
  (default 100,000, fail explicitly if not ready).
- `CORP_PUBLIC_STATES`: paired public state transitions
  (default 5,000 = 1,000 market cycles = 10,000 game seconds).
- `CORP_AB_SEEDS`: whitespace-separated integer RNG offsets
  (default `0 1 42`).

Do not put the native checkpoint or generated IPO fixture inside a tracked
Git path. The latter is a **derived test fixture**, not a native
Bitburner import file. It embeds serialized player/server state, the
simulation clock and seed, so both candidates start identically.

## What is real and what is controlled

- Actual game object deserialization, BN multipliers, official
  `Corporation.process()`, division cycles, research, exports, production,
  market price, costs, funds, valuation, shares and dividend money-source
  attribution. The script's native `corporation.nextUpdate()` promise
  is resolved by the unmodified engine.
- Actual checkpoint script code for the private controller, and the
  actual selected public controller and its dependencies. The official
  static RAM calculator and dynamic API RAM checks remain active.
- A deterministic seeded PRNG, controlled clock and scheduled 200 ms
  ticks. Pending corporation bonus cycles are consumed by the ordinary
  core engine; research, cash and shares are never force-set. When the
  script sleeps the driver advances only elapsed ticks.
- The UI/log/spawn boundary is intentionally adapted for isolation. The
  harness checks the production handoff target and starts that public
  entrypoint independently in the same native corporation state.
  Non-corporate scripts, real browser focus, other autopilot tasks,
  physical background uptime, and actual process admission alongside
  other running scripts are **not** modeled. The checkpoint's saved
  private state may be used for fair strategy evaluation but does not
  imply a live game reached IPO.

## Pilot evidence

Pin: baseline `6ffa42b8defcdafa2c52ba10d7fad8d29fe6f491`; public candidate
`1dda165882ab9154f16d4b281145d77dd96c618a`.

The private baseline script researched Market-TA.II,
called the actual game `goPublic(0)`, retained the starting 20% share
ownership, and handed off to the public entrypoint. This took 24,018
state transitions (48,036 game seconds), about 21 seconds of private
script processing in the pilot; no share, research, or funds value was
manually altered. The next 1,000 public states produced actual dividend
income in the native player money ledger and 18 verified material routes.

Matched public tests from the same official-engine-derived IPO state,
three RNG seeds, 1,000 market cycles per run:

| Metric | Baseline mean | Candidate mean |
|---|---:|---:|
| Average revenue/sec | $612.9M | $797.5M |
| Average expenses/sec | $202.1M | $63.2M |
| Average profit/sec | $410.7M | $734.3M |
| Actual player dividends | $5.65B | $18.85B |
| Loss-making market cycles | 111.7 | 4 |
| Ending corporate cash | $114.3B | $18.57T |
| Static public script RAM | 729.85 GB | 707.25 GB |

These are matched accelerated-engine findings, not measured browser
uptime or an unconditional growth forecast. Cash differences include
capital expenditure policy, so retained cash alone does not measure
the economic value of all assets. The separate public candidate was not
deployed to the original live benchmark. Longer fresh-BN early-round
tests and live handoff verification remain separate work.

A regression rerun with uniquely timestamped route diagnostics enabled
reproduced every paired financial metric. Across 3,000 observed public
diagnostics per strategy, all 18 routes were verified and the minimum
observed Tobacco effective/base rating was 1.0 (floating-point tolerance).
The peak sampled warehouse utilization was 100.0% on baseline versus
81.1% on candidate, not merely an ending snapshot.

Extended stress (one matched seed, 5,000 market cycles, 50,000 game
seconds): mean profit $611.3M/sec baseline versus $999.3M/sec candidate
(+63.5%), player dividends $37.59B versus $123.08B (3.27x), final
profit $707.4M/sec versus $1.332B/sec, final cash $275.9B versus $43.76T.
Every one of 5,000 sampled route diagnostics per strategy was ready.
Candidate had 0 product-city under-sell observations versus 13,640 for
baseline, and 4 loss-making market cycles versus 106. Both strategies
had a transient zero effective/base observation during the extended
run; all ending product ratios were 1.0. These diagnostics are
observations, not a proof of every API interaction outside the
isolated harness.

## Fresh BN3 stage benchmark (separate fresh-run branch)

```bash
./tools/corp-engine-harness/run-fresh.sh /private/path/checkpoint-for-sourcefiles.json.gz <expected-sha256>
```

The checkpoint is used **only** as the verified source-file profile.
The official test environment enters a fresh BN3, using the specified
1 TB home test infrastructure, standard BitNode options, and actual
new-game cash/seed-funding mechanics. No corporate balance, offers,
research, ownership or product properties are copied from the old
checkpoint. Each original stage is executed against the engine in
turn. One-shot auxiliary price/research/morale/product/debug workers
are admitted using actual script RAM, queued on the stage's next
cooperative yield and executed through their actual entrypoints.
The harness checks native investment amounts, equity surrendered and
capital per share, and captures stage handoffs and observed peaks.
Non-corporate automation and UI behavior are excluded.

The first fresh run revealed a real scope error at the end of the Round
2 buildout: the outer handoff helper called a resolver declared only
inside its main-body function. Moving that resolver to the outer scope
is a narrow control-flow fix; investment strategy and targets are
unchanged. Fresh R1 raised $435.837B for 100M shares using actual
native seed financing. The initial (unfixed) run then reproduced the
scope error before R2 wait. Fresh runs stop on the explicit state limit
rather than lowering the acceptance target or inventing a settlement.

Optional fresh parameters:
- `CORP_FRESH_MAX_STATES` (default 150000, fail if the required milestone is not reached)
- `CORP_FRESH_STOP_AFTER_ROUND` (1, 2 or 3 for a bounded stage test; otherwise IPO)
- `CORP_FRESH_R2_GOAL` (default 7.5T, an assertion rather than a strategy change)

The fixed phase-3 handoff was verified twice by the actual game engine:
the deterministic fresh BN3 run raised $435.837B in R1 and
$7.506639T in R2 (strict $7.5T goal unchanged), handing off to phase 5
with $7.606576T and 550M/1.5B player shares. R2 spent 92,325 states after
R1, about 51.3 simulated game-hours; this validates the target but
motivates a later time-efficiency improvement. The forced spike cash
gate was latched at state 14,976; minimum actual R2 corporate cash
remained positive ($250M), so the debt permission did not become
actual negative cash in this run. The same run used 27,691 actual
auxiliary worker entrypoints with zero RAM admission failures. R1
borrowed up to about $46.5B before settling with $390.674B.
Set `CORP_FRESH_STOP_BEFORE_R3=1` to preserve an exact derived R3
comparison fixture after the fixed Round 2 handoff; the default run
continues to IPO. No fixture is a live game save.

## Matched Round 3 funding strategy pilot

Replay the verified native R2→R3 fixture (uncompressed SHA256 checked by
the wrapper) with two separate repository checkouts:

```bash
./tools/corp-engine-harness/run-r3.sh /private/path/r3-start.json <expected-sha256> /path/baseline /path/candidate
```

The current R3 harness is deliberately scoped to strategy changes in
`corp-round3.js` plus its local imported source. It executes the native R3
entrypoint, records offer/peak, cash before and after acceptance, native
share count, operating profit, and elapsed game time. It stops directly
after the native R3 sale; it does not assert IPO or later dividends.
For arbitrary changes to other scripts, use the full fresh-run harness.
Optional environment parameters on the candidate: `CORP_R3_RESERVE_PCT`
(10–75, default 65), `CORP_R3_PEAK_PCT` (90–100, default 98.5),
`CORP_R3_READY_STAGNATION` (0–100, default 6). `CORP_R3_SEED_OFFSET`
applies identically to both strategies; default 0.
The fixture is a derived serialized native test state, not a game save.

Identical R2 starting state; fixed seed; same 250M-share R3 financing:

| Strategy | R3 game time | Accepted | Peak | Corporate funds after |
|---|---:|---:|---:|---:|
| Original | 22m | $8.514T | $12.951T | $8.560T |
| 35% protected reserve, 95% high-water gate (exploratory) | 20m 10s | $12.309T | $12.951T | $15.107T |
| 35% protected reserve, ready-local stagnation and 98.5% peak gate | 75m 50s | $15.285T | $15.333T | $17.962T |
| 50% protected reserve, same gate | 67m | $15.092T | $15.245T | $19.001T |
| 65% protected reserve, same gate | 40m 20s | $15.374T | $15.588T | $20.374T |

All retain 300M/1.5B player shares (20%), all 18 routes ready.
The 65% reserve is the experimental default: same-seed funding is
80.6% higher and cash is 2.38x, at the expense of another 18m 20s.
Holdout random seeds confirm the direction:

| Initial RNG offset | Original accepted / game time | 65% reserve accepted / game time | Original / candidate cash after |
|---|---|---|---|
| 1 | $8.243T / 22m | $13.820T / 24m 40s | $8.289T / $18.772T |
| 42 | $8.412T / 22m | $15.056T / 59m 40s | $8.456T / $20.130T |

All six matched runs had 18 of 18 routes ready. The candidate operates
at $73.7–74.9M/s vs $75.9–77.7M/s baseline at acceptance, and needs
729.35 GB script RAM vs 726.95 GB. It remains experimental until
end-to-end milestones and actual live behavior are validated.
These are not time-to-player-wealth results. Do not equate funding
offers or corporate cash to the player's spendable money.

### Next milestone experiment

Compare complete end-to-end corporate strategies, controlling seed,
BitNode/SF multipliers, starting state and RAM, and measuring cumulative
native corporation-derived player income and the time it first crosses
$1T, $1q (10^15), and $1Q (10^18). Record corporate funds, profit,
equity, investment round offers, upgrade/research dates, debt excursion,
warehouse supply health, and milestone censoring if not reached.
Compare aggressive capital retention/offer waiting against faster IPO,
then reinvestment, product mix, high-quality supply routes, dividends
and growth. Screen candidate policies on paired seeds, validate winners
on held-out seeds and eventually check live behavior. Do not silently
lower the existing offer targets. Time-to-milestone, rather than a
single funding peak, should decide the tradeoffs.

## Player-wealth milestone harness (experimental)

```bash
./tools/corp-engine-harness/run-milestones.sh /private/path/r3-start.json <sha256> /path/corp-engine-harness /path/corp-fresh-run-pilot /path/corp-public-cycle-pilot
```

This compares private and public policies separately. The common R3 fixture
is the native output of the fresh BN3 R1/R2 run (92,591 states, 51.44 game
hours, $7.506639T R2 funding). It contains the exact earlier elapsed
time and native corporate stock; we do not regenerate or subtract the
common early investment time. Private-stage scripts are run through
native R3 acceptance, Market-TA.II and zero-new-shares IPO. Public scripts
are installed in the in-memory server from the selected source checkout
and executed against each serialized IPO state. Each comparison can
record native corporation-derived cumulative player income across $1T
(10^12), $1q (10^15), and $1Q (10^18) without counting corporate funds as
player income. The test assumes no outside player income or purchases,
a fixed 1 TB home, and no augmentation resets. Share ownership is held
at the ordinary 20% for these pilot comparisons. Native source code and
formula version are pinned; no economic state is invented.

Set `CORP_MILESTONE_COMBOS="baseline:baseline baseline:candidate candidate:baseline candidate:candidate"`
for the private/public factorial. Set `CORP_PUBLIC_MODE=income` to
compare the existing income-mode flag (otherwise auto-hybrid).
`CORP_MILESTONE_TARGET` (default 1e12) is a player-income stopping target,
not a script strategy rule. `CORP_PUBLIC_STATES` bounds work (default
125000 states, 69.44 game hours). Reaching the bound without crossing a
milestone is a censored result, not a failed implementation.
`CORP_SEED_OFFSET` varies seeded market activity. Native serialization
preserves each phase for restart/resume, but restarting a strategy script
can reset its own memory; a continuation is labeled as such rather than
claimed identical to one uninterrupted run. Keep the serialized fixtures
private; these are not browser save files.

Initial matched seed, actual fresh-derived start, default auto-hybrid:

| Private / public strategy | IPO from fresh, game h | First $1T from fresh, game h | Post-IPO game h | Profit/sec at crossing |
|---|---:|---:|---:|---:|
| Original / original | 57.226 | 96.301 | 39.075 | $17.272B |
| Protected R3 / cycle-safe public | 57.423 | 93.526 | 36.103 | $18.439B |

Both crossed $1T of native corporation income and retained 20% ownership.
Initial full comparison shows 2.775 game hours (2.88%) faster.
The original IPO had $10.077T corporate funds and $795.694M/s profit;
protected R3 IPO had $21.685T and $334.974M/s. Native Tobacco finished
product ratings explain a material part of the early disparity:
original 21.2–23.8K vs candidate 13.5–15.4K. At the $1T crossing,
original 7 AdVerts and level 10 SalesBots vs cycle-safe 88 and level 76.
Public route readiness passed every observed market cycle in both
strategies, but original had 68,826 under-selling observations and
max warehouse usage 100%; cycle-safe had none and max usage 80.98%.
Actual RAM 729.85 vs 707.25 GB. Further cross-factor and longer wealth
experiments should precede a strategy release.

Cross-factor results (same matched R3 start):
- Original private + cycle-safe public: $1T at 81.126h from fresh;
  23.900h after IPO, $21.147T corporate funds and $17.191B/s profit.
- Protected R3 + cycle-safe public forced income mode: $1T at 85.092h
  from fresh, 27.669h after IPO, $1.036T corporate funds and $5.968B/s
  profit. Higher immediate payout is not necessarily best for later milestones.
- The saved first T states are suitable for bounded native continuation.
  Label restarted runs, carry previous exact crossing records forward,
  and distinguish later censored results from reached goals. The
  milestone map, not a generic caught stop error, is authoritative.

Completed six-way first-$1T comparison (same native initial R3 state):

| Private / public strategy | Game hours from fresh | Game hours after IPO |
|---|---:|---:|
| Original / original | 96.301 | 39.075 |
| Protected R3 / original | 108.023 | 50.600 |
| Protected R3 / cycle-safe growth | 93.526 | 36.103 |
| Protected R3 / cycle-safe income | 85.092 | 27.669 |
| Original / cycle-safe growth | 81.126 | 23.900 |
| Original / cycle-safe income | 74.339 | 17.114 |

Original/cycle-safe income is 22.8% faster than original/original for
this seed, not a claimed global optimum. The strategy ordering for
first $1q or $1Q can differ because reinvestment changes later profit.
The actual native first-milestone map is authoritative even when a
manager catches the harness's stop sentinel; the runner now labels
goal-based termination correctly. Candidate growth and income modes
preserve route readiness; no real user save changes or main merge.

## Native $1q and $1Q continuation

See the experimental `corp-late-growth-pilot` branch documentation
(`docs/corporation-late-growth-pilot.md`) for the complete tested
multi-seed late strategy, source provenance, and next fresh-run
development directions. With native continuation at each $1T
checkpoint, original private + cycle-safe auto-hybrid reached $1q
at 136.923 game hours from fresh; original private + cycle-safe
income 169.178h; protected R3 + cycle-safe income 203.128h. The
original/original manager was censored after 235.189 game hours with
$125.943T of player income, not a $1q crossing.

At an identical native $1q state, the optional `--late-scale` policy
reached $1Q in 3.53–4.37 game hours in auto-hybrid mode across fresh
future RNG offsets 0,1,42; growth-mode override in 3.89–4.63h.
An unchanged public manager from the same q checkpoint and exact
7,005-state horizon had only $2.378q, versus $1.004Q for late scale
plus forced growth. This is a segmented actual-engine result, not a
live browser benchmark.

For `run-milestones.sh` set `CORP_LATE_CHECKOUT=/path/to/corp-late-growth-pilot`
and `CORP_MILESTONE_COMBOS="baseline:late"` to test late scaling from
the fresh-derived baseline IPO, and `CORP_MILESTONE_TARGET=1e18` for Q.
The runner automatically passes `--late-scale` for the late variant;
`CORP_PUBLIC_MODE=growth` optionally passes `--growth-mode`.
Set `CORP_MILESTONE_CHECKPOINT_EVERY=25000` and a private absolute
`CORP_MILESTONE_CHECKPOINT_PATH` for atomic rolling native state
checkpoints. Do not share the checkpoint outside authorized private
storage or import it into the browser. Resume from it using the
public test's `CORP_IPO_STATE` and checked digest, with prior milestone
history retained and restart boundary explicitly documented.

## R2 matched native stage benchmark

Run a fresh R1 and capture the native R2 buildout entry:
```bash
CORP_FRESH_STOP_BEFORE_R2=1 ./tools/corp-engine-harness/run-fresh.sh /private/sourcefile-profile-save.json.gz <sha256>
```
The resulting `r2-start.json` contains the fresh native $435.837B R1
settlement, $390.674B funds after, initial elapsed states 266, and
the actual next-stage launch arguments. It is not a browser save.
Hash and retain the fixture privately, then compare two code checkouts:
```bash
./tools/corp-engine-harness/run-r2.sh /private/r2-start.json <sha256> /path/reference /path/candidate
```
Both run the real R2 buildout and wait scripts, including auxiliary
workers and native script RAM admission, until R3 entry. The test
assertion requires $7.5T or more, 350M shares surrendered in R2, and
no unexpected worker-admission failures. It records native actual
minimum cash, funding, time, and sampled division/office data.
The default 150,000-state limit is approximately 83.33 game hours
beyond the R1 fixture; failure to meet $7.5T by that point is a
censored/failed strategy trial, never a reason to lower the goal.
The reference exactly reproduced $7.506639T R2 at native state 92,586.
A first experiment changing nominal high-budget HQ full target from
15 to 24 produced **identical** results; later post-v1/late office
rules already override the nominal target. Do not ship that change.

## Fresh R2 pricing and earlier public scaling

The `corp-r2-price-pilot` branch implements adaptive, pre-TA.II city
product price feedback only in R2 phases. All three repaired native
trials met $7.5T at 26.91–28.61h from fresh, zero auxiliary RAM
admission failures; same seed 0 as the original 51.44h path. Source
R2 native price RAM 111.60GB reference, 132.60GB first prototype,
122.60GB revised. Existing strict funding targets were not lowered.
The original reference seed42 took 83.46h and settled $9.736T,
which is higher than the faster candidate $7.552T; compare the
whole path and capital per equity rather than concealing that tradeoff.
Reference seed1 executor stopped (exit 137).
See `docs/corporation-r2-price-pilot.md` on that experimental branch.

The `corp-early-scale-pilot` branch allows the optional existing growth
rules earlier after IPO when cash, profit margin and full-throughput
TA.II evidence qualify. Set `CORP_EARLY_CHECKOUT=/path/to/corp-early-scale-pilot`
and `CORP_MILESTONE_COMBOS="baseline:early"` for baseline private + early
public strategy. Same native initial IPO: Q at 65.031, 65.073, 65.226h
across future RNG offsets 0,1,42 vs late-only 137.509/155.803/177.651h.
Faster R2 + original R3 + early public reached $1Q at 46.687h; faster R2
+ protected 65% R3 reached $1Q at 51.670h with $11.116T R3 accepted,
versus original R3 $6.015T. Actual milestone and native route results
are recorded in `docs/corporation-early-scale-pilot.md`.


### Investment target and research-gate experiments

Fresh R1: `CORP_FRESH_SEED_OFFSET`, `CORP_R1_MIN_OFFER`,
`CORP_R1_PREFERRED_OFFER` (enables adaptive stretch),
`CORP_R1_CASH_RECOVERY=1`, `CORP_R1_EXACT_FREEZE=1` and
`CORP_FRESH_STOP_BEFORE_R2=1`. Use a checkout with these optional flags.

R2: `CORP_R2_MIN_OFFER`, `CORP_R2_VARIANTS=candidate` with the
investment target checkout. The separate, unsuccessful R2-TA2 experiment
also supports `CORP_R2_REQUIRE_TA2=1` when the experimental source patch
is applied to the candidate; ordinary investment code intentionally
does not expose it.

R3: `CORP_R3_REQUIRE_TA2=1` with `CORP_R3_MIN_OFFER` and
`CORP_R3_RESERVE_PCT`. For candidate-only flags use
`CORP_PRIVATE_VARIANTS=candidate` and candidate-only milestone combos.
Do not pass a strict acceptance switch to an older baseline that does not
implement it.

Public matched-capital experiments: supply `CORP_SURGE_CHECKOUT`
for the experimental capital-surge script, set
`CORP_MILESTONE_COMBOS="candidate:early candidate:surge"`,
`CORP_CAPITAL_SURGE_MODE` to 1–6, `CORP_MILESTONE_TARGET=1e18`,
and the actual early-scale checkout through `CORP_EARLY_CHECKOUT`.
The surge variant uses the exact same serialized IPO fixture; mode 0
is the normal code path. Always preserve fixture and result hashes.

### Native cross-BitNode benchmark

`run-cross-bn.sh profile-save.json.gz sha256 corp-cross-bn-checkout 3 1 5 9 11`
uses the same source-file profile, fresh native BN prestige, deterministic
seed and 1 TB test home. BN3 takes native seed funding; other BNs are
given only the personal cash required to fund a native $150B creation.
The pre-founding income grind is excluded, actual personal startup
expense is included in net corporation player income. R1 preferred/min,
R2/R3 additional minimums are scaled by valuation; existing script
working-capital safety gates remain. BN8 disabled, BN12 needs matching
level-specific valuation. The observed result includes native multipliers.
Both private and public runs record bounded horizon outcomes; a censored
result is not an estimate of time to target. Use CORP_FRESH_SEED_OFFSET,
CORP_FRESH_MAX_STATES, CORP_PUBLIC_STATES and CORP_MILESTONE_TARGET for
matched repeats. Do not import the derived fixtures into a live game.

### Integrated opt-in strategy native tests

Use `run-integrated-bn.sh profile-save.gz sha256 checkout 1 3 9` with
the exact corp-integrated-growth-pilot checkout. Set
`CORP_Q_FOCUSED=1` (default) for the delayed-payout Q-focused variant
or 0 for ordinary payout. Low-valuation optional adaptation requires
`CORP_LOW_PILOT=1` for representative nodes such as BN9/11.
The actual corp-setup entry point expands its profile and supplies
private/public flags; no flag injection into stage workers. Public tests
assert the real IPO handoff includes the growth switches and expected
timing policy. Source and native profile checks remain as above.
The optional low route may exhibit public losses; don't infer global
fitness from a single matched seed.

### Native concurrent worker workload pilot

`run-native-workload.sh profile.gz sha256 script-checkout BN entrypoint '[]'`
uses the official engine's `startWorkerScript`, script compiler, native NS APIs,
and actual `Engine.updateGame(1)` on a 200ms virtual clock. It uses the official
Jest ESM bridge, changing only the test Blob URL encoding to base64 to avoid
nested import quoting errors with real scripts. Native target processes,
script RAM admission, script sleeps, gang/sleeve/hacknet/stock engine updates,
and income counters remain intact. Auto-save UI is disabled in the isolated
run. It does not implement browser UI automation (casino/infiltration).
`HACK_HOME_RAM` optionally supplies test-only infrastructure; omit for native
fresh home RAM. `HACK_DURATION_SECONDS`, `HACK_SAMPLE_SECONDS`,
`HACK_SEED` configure a bounded matched experiment.
`HACK_REQUIRE_HACKING_INCOME=1` ensures actual money earned for hacking tests.
The native state is a **derived test fixture** and does not belong in a live save.

For direct gang process checks, `HACK_GANG_ELIGIBLE=1` creates the same
explicit eligibility fixture (Slum Snakes membership, and threshold karma
outside BN2) without creating or gifting a gang, members, money, stats or
respect. Set entrypoint `gangs/gangs.js`. This intentionally excludes
time to earn faction eligibility. Native result trace contains gang
member count, wanted multiplier, respect, power, territory and net/gross
money source data. The full native worker smoke tests include real
generated helper scripts, not just direct API expression evaluation.
