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
