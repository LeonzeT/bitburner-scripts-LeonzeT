# BN3 frontload Round2 read-only diagnosis

Audited [52597793472 / 162755542849](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52597793472/job/162755542849) successfully, reading exact SHA256 verified artifact18174844364 from native R3-window trial52593479870. All pre-R3 raw rows (589) are exactly identical to unmodified original two-payout hardware-first seed0 run, so these observed R2 samples represent both. Actual R1 and R2 accepted transition times are from the read-only native tick journal. No further gameplay run.

## Material division buildout is fast; growth and waiting dominate

R1 accepted between1048.4–1048.6s, native $435.05523B accepted offer; funds from −$43.8341B to $391.2211B. The **next native R2 quote** at this moment was already $1.01512887T, but this is not evidence that it qualified under R2 targets or prerequisites.

Only 31.4 seconds later, 1080s snapshot shows three divisions (aggregate division count only, not names), funds $63.7233B, prior-cycle revenue0 and expense rate $1.76397B/s. The sudden cash outlay and division count support substantial buildout immediately after R1. At 1800s, revenue is already positive and meaningful.

| Node seconds | Corp funds B | Revenue M/s | Expense M/s |
|---:|---:|---:|---:|
|1080|63.7233|0|1763.967|
|1800|6.70655|16.0289|5.12395|
|3600|5.02526|18.8349|5.92454|
|7200|2.57607|20.2021|6.30894|
|10800|6.80579|23.7064|7.36154|
|18000|21.6372|25.5803|7.74249|
|36000|3.79991|25.2315|7.70278|
|54000|35.1895|26.3370|8.16623|
|72000|37.1785|27.4497|8.22178|
|90000|9.33606|32.5515|7.70634|
|106020|94.3506|38.3107|7.18178|

All these R2 samples show three divisions, private, fundingRound1. These are sample point observations, not continuously measured revenue or expense integrations. Repeated cash drawdowns prove recurring net spending, not which optional policy caused it. At 106028.4–106028.6s actual R2 investment accepted $7.52144904T, funds $94.6521B→$7.61608222T, preceding native rev37.3186M/s expense7.17364M/s. Subsequent first R3 worker106039.4–106039.6. Duration since R1 acceptance104980s=29h9m40s (observational 200ms bracket). 106200s sample shows round2 funds$7.393995T, 3 divisions, rev49.321M/s expense845.923M/s.

## What remains unobserved

The sample schema records corporation funds, revenue, expenses, division count, public and fundingRound. Actual per-division names/types, research points and unlocks, export routes, products, per-city/warehouse buildout, per-decision missing prerequisite checks, optional scaling actions and live quote trajectory are absent for R2. The runner.log regex hits are sampled HACK_SAMPLE records, not continuous internal R2 controller stdout. R3 specialized decision journal is present but starts after R2. Native finance journal records R1 and R2 transition offers, not intermediate offers. Thus neither first qualifying R2 quote, prerequisite wait versus deliberate stretch duration, nor specific upgrade bottleneck can be established from retained data.

The evidence warrants inspecting R2 policy and planning a read-only targeted observer for actual requirement/action/quote state if separately approved; it does not justify blaming offer timing alone, assuming early R2 availability, or cutting the target without controlled evidence. No re-execution or production change in this audit.


## Frozen source policy diagnosis (not a measured hold duration)

Frozen source e0af79e88678133156dc7bbc2f2f11762d7bbd96:

- `corp/round2-route.js` locks high-budget mode for an expanded profile when post-R1 actual funds are at least300B (`corp/corp-constants.js`). The actual391.2211B post-R1 suggests high route eligibility; actual saved route marker is not captured in R2 samples. `corp/economics.js` profile defines expanded for valuation≥.75 and division capability≥15; BN3 nominal1/20. Classic route otherwise. This policy avoids silently changing routes merely because construction consumes cash.
- `corp/corp-round2-wait.js` normal nominal offer floor 5T and **actual working-capital floor300B post-settlement**, checked by `confirmOffer(c,2,Math.max(offer.funds,highBudgetAcceptTarget,300e9-c.getCorporation().funds))`. The unmodified `corp/economics.js:accept` rechecks actual live round and funds before native acceptance and confirms actual round increase.
- High-budget forced spike is a separate branch, not merely normal $5T waiting. Once native $4.5T quote qualifies (postfill unlocked, Agriculture/Chemical/Tobacco available), `advanceRound2Spike` persists qualified status then armed status once funds≥25B. `getBn3HighBudgetReserve` protects 25B banking and pauses optional late scaling until spike operational. `getBn3HighBudgetPostTargetAcceptDecision` returns hold indefinitely while eligible and not yet force-ready, independently of prior normal hold timeout; after readiness it applies bounded prep and post-spike settle checks. Effective high-budget target7.5T, with actual live quote and working-capital revalidation. The native accepted7.521449T is consistent with this high-budget forced-spike target, not evidence that force qualification occurred early or banking lasted29h.
- The source already has controls for sustainable buildout, actual throughput, targeted product HQ prioritization, product quality and price/sale feedback, limited boost debt and dynamic reserve. Raw R2 data cannot isolate a specific product/research/warehouse/cash gate. The observed R2 operating revenue grows from16.029M/s at1800s to38.311M/s at106020s, with expense snapshots5–8M/s after early large buildout and repeated cash drawdowns. This is slow net growth with recurring expenditures, not observed total wait at a single acceptance gate. Real R2 time is104980s (29h9m40s), about72.8% of historical entire144147.876s first credit. Most of two-payout run occurred in R2, but ordinary hacking progressed concurrently: shortening corporate R2 does not necessarily shorten node elapsed at all.
- An optional earlier economically meaningful R2 acceptance variant could consider the already-established 5T nominal target (not arbitrary below it) plus actual native post-settlement300B buffer, positive operating finance and specified product/material readiness. It would be a different hypothesis: how earlier sufficient investment compares with the high-budget 7.5T valuation route, not a bug fix. Before any such trial, capture actual per-cycle quotes/qualified/armed, missing gate reasons, funds/profit, product maturity, sold/stock and actions; acceptance must still use the actual native predicate and confirm transaction. Historical data cannot establish when $5T first became available or estimate its counterfactual time savings.

## Most informative next strategy experiment (proposed, not launched)

For **node completion elapsed** as primary objective, first isolate corporation itself. Prior actual two-payout hardware-first native seed0 finished in144147.876s, private throughout and $0 direct corporation income. The protected R3 candidate matched all589 pre-R3 rows, then genuinely IPO'd and paid $13.865516932B in929 native events, but finished153389.825s, **9241.949s (6.4114%) slower**. Last valid candidate hacking ledger22.516385T, corporation13.805654B; same sampled point direct corp income about0.0613% of hacking income. Original normal modeled arm paid15.803B direct native corp income by last sample and took153832.526s; not a controlled corp-only comparison. BN3 native free seed consumes no player150B founding fee; corporate workers and their coordination nevertheless occupy real home RAM, and different scheduling/productive actions can change downstream gameplay. Neither observational payout arithmetic nor the R3 result proves that corp-off wins. 

Recommend ONE bounded fresh matched seed0 treatment `corp-mode=off` using exact frozen successful two-payout auto reference e0af79e... and its immutable raw artifact18168597840/summary18168327690, no new R3 protected window, same native clock/model assumptions/hardware bootstrap/SF1.2/4.3/5.1/threshold12/budget off and all other policies. Verify actual route flag persists across every reset, no corp created or direct corp income in treatment, exact shared source/config except flag, same actual native clock and true SF3.1 BN3→BN3 completion inventory, strict zero errors, same horizon120h/150m processing limit. Exact raw prefix before corporation can launch (not 8100s, because corp is the intended early divergence); compare native startup transaction receipts, true reset and payout ledger, first pre-divergence checkpoint and immutable baseline provenance. No duplicate control if actual historical gate can prove source/settings. Record real host worker/compute separately, actual cash/hacking/aug spending and install progression, native completion elapsed including modeled delays and all resets; if any censored/unverified, no completion winner. Explicitly one seed and modeled casino/infiltration. User approval required before launching; no further gameplay or production change here. A positive corp-off trial would support separate objective-aware corp enablement policy, not universal disabling; stable currently has different strategy code and latest Round1 fix, so any eventual live deployment needs its own native validation.
