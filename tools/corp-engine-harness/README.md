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
