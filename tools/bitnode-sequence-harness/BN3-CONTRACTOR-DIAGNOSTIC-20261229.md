# BN3 contractor/early bootstrap native diagnostic, 2026-12-29

Original sequence reported contractor startup scan admission error at 7,839s native BN3; [bounded natural replay](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52441719974) natural job162226133948, summary162226963638 reproduced exactly same event at same native 7,839s, 32GB home, 4.5GB free. Exact error wrapper, script Tasks/contractor.js, temp /Temp/scanAllServers.txt.js, args[], scanAllServers(ns) command, not generic insufficient RAM. Diagnostic retained native error objects and observed normal actual daemon retry, with no changes to gameplay scripts.

**Nine subsequent native contractor PIDs** 60432,60607,60788,60959,61119,61296,61459,61632,61805 launched from 7,864.972s to 8,088.976s (27–30s cadence), leaving only1.5GB free after each admission. No successful scan/contract enumeration seen from those PIDs. ErrorState retains one exact entry (deduplicates identical messages), but raw console records ten matching failures. No unrelated native errors. At 8,100s valid clock, cash1,262, hack113, home32GB, homeUsed27.5GB, node cumulative incomes all zero. Thus a real persistent contention/starvation pattern over this observed window, not a single harmless failure. Doesn't prove never recover. Natural test correctly failed strict console gate; release/hold fixture jobs skipped. They are NOT claimed tested.

## Earlier starvation, rooted in scheduling rather than contractor crash

Raw native RAM catalog: autopilot4.85GB, daemon4.25, manager9.65, prep3.8, contractor3.0, work-for-factions3.1, stocks3.05. At samples7,380–7,740s home22.55GB exactly autopilot+daemon+manager+prep; 9.45GB free before contractor and 6.45GB with contractor. Contractor actually enumerated 70 servers, 11–12 contracts, but repeatedly logged "Deferring contract scan until helper RAM becomes available" in the contract-type/data stage. At sample7,920s 31.25GB used by autopilot/daemon/manager/batcher/prep/backdoor; at8,100s 27.5GB used without backdoor, i.e. new persistent controller 4.95GB. Only remote grow/weaken workers, player work null, no earned money and no RAM upgrades. At 4.5GB free contractor's 3GB admission leaves1.5GB, less than a native script's minimum RAM, so scan cannot even begin.

Frozen daemon Tool minRamReq14.2 (planned total admission envelope), but tryRunTool's actual fitsHome check runs only if other scratch>0, while actual ns.exec only admits contractor's 3GB static script at >=32GB home. Thus metadata is not enforced here. Contractor startup immediately launches scan helper, then separate contract type/data helpers; first helper unguarded while later RAM errors caught. Exact child RAM costs require measuring generated helper files through actual engine; first admission is mathematically impossible at1.5GB residual, and field-stage failure with6.45 residual directly observed. Do not claim the metadata14.2 is measured child RAM.

HWGW manager claims rooted world servers early and daemon suppresses its normal Remote hack scheduling while claims active. Optional manager launches once 8GB rooted server and controller+child initial fit; no BN3 low-home bootstrap deferral. Its prep/batcher overlap crowds out productive work on 32GB, and idle crime fallback is conditioned on rushGang rather than general BN3. The likely high-value fix is enabling ordinary daemon earning and reclaiming controller RAM first, not waiving contractor errors or artificially giving cash.

## Candidate, isolated and default-off

`bitnode-sequence-bn3-bootstrap-pilot` adds a single opt-in flag `bn3-bootstrap-pilot`, default false. When true, actual autopilot on BN3 with home<64GB defers initial optional HWGW manager admission, leaving ordinary daemon scheduling and existing faction/contract helper operation eligible. At >=64GB original manager launch logic resumes. No changes to individual worker logic, no hidden grants, no generic RAM waiver. Existing sequences remain frozen. Fresh seed0/no-gift same SF1.2/4.3/5.1 prefix, same original native sequence RNG/host immediate/Map adapter and 8,100s observation horizon; strict native and console errors, actual contractor scan + contract enumeration and meaningful accrued earned income/cash/RAM gates. Generated helper RAM recorded if available. A clean actual candidate progression is the initial comparison, not a full five-credit benchmark. If another blockage appears, record and diagnose; do not claim permanently resolved or roll out to production.

## Candidate native success, same-seed bounded gate

[52445560974](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52445560974) candidate162238828987 completed success, strict errors0 and clean valid native clock8,100s. Actual measured generated helper RAM: scan1.8GB, type6.6GB, data6.6GB, validating both earlier observed admission gaps (1.5<1.8 and6.45<6.6 after contractor start). The planned14.2GB tool envelope was not measured helper requirement.

| Identical fresh seed0 at 8100 native seconds | Original natural replay | Opt-in BN3 bootstrap |
|---|---:|---:|
| Player cash | 1,262 | 310,554,725.91 |
| Hacking skill | 113 | 268 |
| Home RAM | 32GB | 128GB |
| Earned node hacking | 0 | 313,605,675.61 |
| Earned node coding contracts | 0 | 180,555,555.56 |
| Earned node darknet | 0 | 54,775,142.18 |
| Known exact scan error console records | 10 | 0 |
| Actual scan/enum after prior fault | No | 297 total successful scans and enumerations, 6 field collections |
| Player work at 8100 | idle | Tian Di Hui faction |

First scan+enum0.032s (no contracts initially), first actual field collection603.056s (2/2 contracts), first sampled positive earned income720s (coding contract30.556M, cash17.309M). First sampled home64GB4320s; home128GB by8100, actual HWGW manager and batcher/ prep controllers back online, remote actual HWGW hack/grow/weaken. The condition defers precisely during low-RAM BN3 bootstrap, not permanently. At the same observation horizon the candidate resolves both measured child admission gaps, creates actual income and upgrades rather than merely suppressing error. The comparison is one bounded seed with altered gameplay strategy, not an eventual BN3 victory or cross-seed proof. No production change.

Next: seed42 same fresh actual baseline/candidate holdout, identical frozen candidate source except default-off flag value. Baseline diagnostic only retains narrowly identified contractor error object and exact console entries to observe real recovery/recurrence; unrelated errors remain terminal and any known error/deferral is reported. Candidate strict zero native/console error, actual scan/enum, earned income and HWGW relaunch after home>=64GB. Sample-aligned comparison at8100s on both; no synthetic release/hold occupancy needed to validate this strategy if natural baseline/candidate demonstrate genuine admission/resource outcomes, and skipped controls remain skipped. No full sequence relaunch until native holdout and isolated accelerated runner preflight verify.
