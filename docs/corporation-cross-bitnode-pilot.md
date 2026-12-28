# Cross-BitNode corporation pilot (native v3.0.2)

Experimental branch derived from adaptive R3 pilot. No changes to main or a live game. BN3's existing acceptance goals are preserved; other nodes have scenario-specific additional offer thresholds scaled by the native valuation multiplier and remain subject to the original safety/working-capital gates.

## R2 route-selection correction

Legacy R1 and R3 duplicated mistakes like:
`funds >= policy.expanded ? HIGH_BUDGET_TRIGGER : 0`.
JavaScript evaluates the comparison to the boolean first, not against the intended cash threshold. A similar conditional in the lock path admitted the wrong route and swallowed the inferred-shell condition. Legacy explicit force flags remain in place; automatic admission now requires the expanded profile **and** at least $300B.

The ordinary R2 buildout/wait stages had a second inconsistency: they selected the high-budget buildout on the profile alone, with no actual post-R1 cash check, and wrote a high-route marker unconditionally. They now share a pure selector (corp/round2-route.js):
- Expanded valuation/division profile and at least $300B actual funds → high at entry.
- Otherwise → classic, preserving the conservative existing path (not activating old disabled lean code).
- Persisted classic remains classic; persisted high remains high on eligible nodes even after spending.
- An obsolete high marker on a non-expanded node is not allowed to override the profile.
- Exact threshold, invalid cash, restoration and non-expanded rules covered by 11 focused assertions. Existing six corporation test suites pass.

Native phase handoff testing is independent of the new research and funding-model experiments. Use the exact official v3.0.2 engine, same source-file profile, 1 TB home, deterministic seed offsets, and actual scripts rather than approximate market equations.

## Benchmark accounting

BN3 is seeded by the native game. For non-BN3 cases the hypothetical start is when the player has saved $150B; native createCorporation pays that full price from player cash and records it as corporation expense. Pre-founding time to earn $150B and 1 TB RAM is **not** part of the reported from-founding times, so end-to-end BitNode results require a calibrated startup income forecast (separate experiment). No economic state is transferred between different BNs. Non-BN3 self-funding avoids BN3's extra 500M investor shares; after R1–R3, 300M shares = 30%, vs 20% in BN3.

For the comparative screen, the preferred R1 offer = $480B × valuation and minimum = $435B × valuation; R2 floor = $7.5T × valuation, R3 floor = $11.1159083T × valuation. Existing native-script working capital floors and readiness checks are also enforced. These are test conditions, not global autopilot defaults. For severe BNs, native safety gates may prevent acceptance; a bounded no-IPO or no-$1Q outcome is evidence, not grounds to reduce goals.

Same public strategy: --late-scale --early-scale --capital-surge-mode 7 with tested public-specific helper aliases. Report T/q/Q as cumulative native corporation player income, not corporate treasury or company valuation. Native valuation/softcap/division multipliers sourced from the engine, not guessed. Fresh node profile source and input save hash are recorded; no user save imported into live browser/game.

### First matched native outcomes: BN1 vs BN3 (seed 0)

Both reached R1 $470.35797B, R2 $7.52421642T, R3 $12.13647475T and IPO at 37.7338889 game-hours, with high route persisted from $428.254B R2 entry. BN1 native self-funding charged $150B and retained 30% equity; BN3 seed funding retained 20%. Both public mode7 paths passed, zero loss cycles, 18/18 routes. BN1 reached $1T/$1q/$1Q in 40.064/41.203/43.953h vs BN3 40.120/41.248/44.114h. These are same starting profile/seed and post-founding times, not complete BitNode clears. Prior benchmark from a slightly different staged harness was adaptive seed0 44.078h; this fresh end-to-end replay is within 0.036h.

### Lower-valuation screen and launcher reconciliation

BN5 (0.75 valuation, 1.0 dividend exponent) completed: R1 $352.768B, R2 $5.652T, R3 $8.445T; IPO42.923h, T/q/Q45.623/47.151/49.537h; no public loss cycles, all supply routes ready, 30% retained.

BN9 (0.5 valuation, 0.75 dividend exponent) accepted R1 $240.071B and took the classic route; censored at 83.333h in R2, peak $2.172T below additional $3.75T floor, operating cash $1.167T. BN11 (0.1 valuation) censored at 83.333h in R1, peak $79.727B under gross $100B working-capital buffer even with $1.680T cash. These results expose low-valuation growth limitations rather than just longer time to wealth. Do not apply the BN3 policy unmodified.

An independent optional net-floor experiment recalculated the R1 working-capital threshold from actual cash while retaining the normalized investment minimum and native final $100B post-settlement check. BN11 accepted $67.990B at 7.751h with $100.024B net capital. The first attempt exposed a launcher/buildup ping-pong: the launcher incorrectly required the high-budget six-employee/product shell for the already-reconciled classic phase 4. The corrected launcher now uses the route's actual shell criteria (Chemical, Tobacco, Export for classic; existing strict checker for high), and all four reconciliation assertions pass. Repeating the exact low-valuation case progressed through phase 4 without the loop and was censored in R2 at 83.333h, peak $426.652B vs $750B floor and $2.031T cash. Net-floor is a separate opt-in prototype, not a default reduction of BN3's goals.

`--round1-net-floor` is included but disabled by default; it is a bounded low-valuation experiment, not a policy recommendation for high-valuation BN3 or proof of completion in BN11.

### Low-valuation cash promotion, opt-in

`--round2-cash-promotion` starts the normal classic route, and once a private R2 corporation has at least $400B operating cash and a BitNode division capacity of at least 15, permits exactly one promotion to the high-budget route. It persists the high marker; restarts with the same explicit flag retain the decision. Without the flag the earlier route selection is unchanged. No acceptance floor is lowered.

- BN9: classic-only censored at 83.333h in R2. Promotion accepted $3.782109T R2 at 33.542h, $14.582832T R3, IPO49.478h, Q68.603h; $1T/q56.089/57.076h. 30% equity, 18/18 routes; four public loss cycles, so robustness is not established.
- BN11: original censored in R1; net-floor classic-only censored in R2. Net-floor plus cash promotion accepted R1 $67.989819B at7.751h, R2 $775.765949B at37.381h, R3 $2.477720T at57.126h, IPO57.134h with 30% equity. Public performance is measured separately.
