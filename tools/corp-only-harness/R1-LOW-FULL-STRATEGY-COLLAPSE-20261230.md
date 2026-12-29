# Long R1 comparative rejection and native warehouse saturation

Run52628370061 current safety c9780c0 versus cumulative0562225, eight native independent arms. SHA256 raw read-only audit52631769617; same native v3.0.2. No rollout. Actual live BN6 seed0/42 accepted and handed off16350/21290s. Both live BN11 and all four cumulative arms censored43200s. Native accepted observed post-R1 balance ≥100B (harness gate), terminal *handoff* cash lower due legitimate next-stage spending, not acceptance violation.

| Arm | Final actual sales units/s | Reported native prod (stale when jammed) | Pinned warehouses (>99.9%) | Final offer |
|---|---:|---:|---:|---:|
| BN6 s0 live |1664.20|1719.05|0|235.815B (after handoff)|
| BN6 s42 live |1839.22|1874.14|0|232.940B (after handoff)|
| BN11 s0 live |0|1654.90|6|392.64M|
| BN11 s42 live |334.97|1904.32|5|9.779B|
| BN6/11 s0 cumulative |0|988.68|6|695.76M/347.88M|
| BN6/11 s42 cumulative |59|1226.28|5|14.940B/7.470B|

BN11 live seed0 final active city: sampled30430s warehouse663.37/840 (boost590.593, water+chem72.777), sales286.24/s; sampled30610s same exact boost590.593, inputs249.387, warehouse839.98/840, actual sales0 and no output stock. Previous five already pinned at30250s. Full storage and no output remain at30790/30970, terminal43200. Native debug30932–30998 shows START→PURCHASE, PURCHASE→PRODUCTION, EXPORT→SALE same inputs, zero revenue, actual sales0, trimRequested0, freeze off, 100% warehouse. Not evidence of real productive 1654.9/s: number remains stale without new output. Final pinned storage composition live BN11 boost68.5–70.8%, actual Water/Chem29.2–31.5%; cumulative boost67.1–70.9% and inputs29.1–32.9%. No output stock; all boost buy/sell orders zero. Productive live BN6 warehouse peak before/at handoff <89%, phase2 actual sales1559.8/1670.8. No collapse. Aggregate collapse may fluctuate across snapshots; do not infer exact first native purchase time. Prior refillTrace records no entries around live BN11s0 collapse because it observes boost changes and active boost purchases only, not input-only order transitions. Distinguish actual observed stock growth and zero sale from source-specific causal hypothesis; next native observer must capture input-only PURCHASE and actual production/sale deltas. Root and parent informed.
