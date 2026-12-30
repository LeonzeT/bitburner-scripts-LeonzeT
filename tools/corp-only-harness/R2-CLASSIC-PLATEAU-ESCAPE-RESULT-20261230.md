# Conditional classic R2 plateau escape: terminal results

Frozen current live control 5b634b4b02e572b265d7f9384b5605deb64432f3; isolated candidate d92af8b2023861d4895b1396736f51bef6c91e5e. Workflow [52657615020](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52657615020), summary job 162959315574; summary artifact 18201218625 (SHA256 f19e371b6970f9727a7d6d9e8ad038658cd1eb97d385d73c02139e6c2187d76e). All 18 native arms and strict comparison green. Actual native credits, exact pre-R2 and pre-intervention checkpoints, strict native purchase credit/debit/floor and timing, no errors. Common 72-hour native horizon; only adaptive classic R2 wait worker candidate changed. Numbers below are native simulated seconds, raw dollars for equity, and personal dividends in billions at common 72h. Corporate funds not personal dividends.

| case | policy | above-cap buys | first debit (s) | R2 time / capital | R3 time / capital | IPO time | dividends B |
|---|---|---:|---:|---|---|---:|---:|
| 223607-9-fresh | control | 0 | — | 181395 / 2513350035000 | 183643 / 3344944700000 | 232032.2 | 0.057271 |
| 223607-9-fresh | conditional | 14 | 53234 | 66775 / 2500126930000 | 115208 / 7390809200000 | 118402.2 | 1.943189 |
| 223607-9-fresh | always | 14 | 37900 | 48405 / 2510776065000 | 96229 / 14871246950000 | 98714.2 | 1.357367 |
| 244949-10-fresh | control | 0 | — | 139215 / 2514577835000 | 141593 / 3931124400000 | 189302.2 | 5.067708 |
| 244949-10-fresh | conditional | 11 | 58024 | 74425 / 2500522955000 | 114316 / 7494149850000 | 125492.2 | 9.129725 |
| 244949-10-fresh | always | 19 | 30469 | 42305 / 2516372390000 | 88561 / 10861921825000 | 93712.2 | 13.507531 |
| 100153-9-fresh | control | 0 | — | 36595 / 2501355710000 | 81844 / 7908590425000 | 86886.2 | 10.828038 |
| 100153-9-fresh | conditional | 0 | — | 36595 / 2501355710000 | 81844 / 7908590425000 | 86886.2 | 10.828038 |
| 100169-10-fresh | control | 0 | — | 111575 / 2506734790000 | 134919 / 5303760675000 | 161463.2 | 245.192439 |
| 100169-10-fresh | conditional | 15 | 79169 | 95515 / 2504424615000 | 130143 / 8130997425000 | 145358.2 | 53.715346 |
| 100291-9-fresh | control | 0 | — | 45685 / 2573410980000 | 94004 / 10092662950000 | 96346.2 | 2.011935 |
| 100291-9-fresh | conditional | 0 | — | 45685 / 2573410980000 | 94004 / 10092662950000 | 96346.2 | 2.011935 |
| 100297-9-fresh | control | 0 | — | 36825 / 2503002810000 | 84399 / 11263291875000 | 87692.2 | 0.508304 |
| 100297-9-fresh | conditional | 0 | — | 36825 / 2503002810000 | 84399 / 11263291875000 | 87692.2 | 0.508304 |
| 100313-10-fresh | control | 0 | — | — / — | — / — | censored | 0.000000 |
| 100313-10-fresh | conditional | 0 | — | — / — | — / — | censored | 0.000000 |
| 100333-10-fresh | control | 0 | — | 104975 / 2505259785000 | 134733 / 8529788100000 | 157806.2 | 343.923747 |
| 100333-10-fresh | conditional | 9 | 55024 | 99805 / 2506748475000 | 131223 / 7607153900000 | 152974.2 | 316.949220 |

## Findings
Conditional exercised four of eight; the remaining four had exact full native trajectories, including censor for BN10 seed100313. Prior stalls 223607 and244949 benefit on both IPO and paid dividend; the always arm is faster but not uniformly more profitable. Two otherwise successful BN10 trajectories accepted sooner but yielded less cumulative personal cash. Most striking 100169: conditional R2 95515 vs111575s and R3 capital 8.131T vs5.304T, yet common paid dividend 53.715B vs245.192B. At 48h conditional was ahead (2.785B vs0.620B), then native terminal net 11.307B/s vs65.467B/s and corporation funds1.499T vs2.362T despite both morale110. Not evidence of sale or tea defect: final Tobacco sales4484 vs3027/s, different product value and investment trajectories. 100333 conditional R2 earlier5170s, R3 capital7.607T vs8.530T, IPO earlier4832s but native terminal net59.813B/s vs77.178B/s, dividend316.949B vs343.924B; both morale approximately110. These are trajectory differences, not independently isolated causes.

## Censored BN10 100313 read-only raw audit
Artifact 18202975880, SHA256 a3dae4b5fd4df39d8287af9bb121ac3ff8f576845e2ce7164fd7f82e846dcedf verified materialization. 1513 native checkpoint rows, 47226 journal lines, actual conditional activation at967s, zero above-cap purchases. Actual first R1 credit214.109B @945s. Final native R2 offer2.246T, raw best2.40914009T, cash1.583T, sustained net13.681M/s, SF16, employee implant levels3/7/7/7, all static office9/smart10/warehouse2k/fill flags yes, Agriculture production5661/s sale5575/s final worker debug. The native worker's rounded offer journal (23,469 debug pairs) first sees best≥2.125T (85% of unchanged 2.5T target) only at224235.2s (~62h17m), maximum elapsed from approximate meaningful 0.5% high-water after crossing 8668s, fewer than the required9000s. Zero approximate time points meet both stagnation and quote<90% at once. These observations explain the nonintervention without asserting precise unsampled state: journal quotes rounded, three-city aggregate sampled signals do not reconstruct every native per-city gate. The worker did still make occasional original-cap Nuoptimal buys at216865.2 and228085.2s. Hence never enough measured plateau time once near target, not a bug that requires lowering the goal; no forced later purchase or seed-specific tuning justified.

## Decision
Reject universal rollout; archive candidate only. Conditional option addresses some stalled paths but two material common-time dividend regressions and an unaddressed slowly advancing censor preclude a robust recommendation. Repeated R2 cap tuning has diminishing value. Instead prioritize native post-IPO sustained shareholder cash per shared horizon (or corporation-versus-hacking opportunity cost in actual full-node comparison), independent of the currently successful narrow reserve repair and adaptive source. Test a genuine native productive/economic mechanism before any new matrix; no changes to current release. No claim of whole BitNode completion benefit from corp-only simulation.
