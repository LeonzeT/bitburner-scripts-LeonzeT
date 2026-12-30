# Phase9 research priority first result and common-clock sweep

## Native proof and audit
[52642327739 summarize162908087604](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52642327739/job/162908087604): strict PASS exact pre-R3 native raw matched rows223/253 respectively, actual R3 credit and timing equal within each pair. Control/source live66299fe4 vs76fa8b5 BN3 seed2718 and frozen integrated81c2977 (reinvest) vs1ecf148 BN5 seed2718. All real IPO and three native public hours. The measured matched controls differ from older same-seed historical trajectories, so use these actual fresh matched arms, not old baseline timing.

| Profile | Native R3 credit | R3 time | TA2 first native sampled s control→priority | IPO s control→priority | Three public hours personal dividends control→priority |
|---|---:|---:|---:|---:|---:|
| BN3 seed2718 |9.5762901T|39883|88210→71650|88142.2→71556.2|42.616474B→17.623467B|
| BN5 seed2718 reinvest |7.0909443375T|45263|92890→72370|93172.2→72260.2|6.357286B→0.744414B|

Actual native PI end3→20 and1→20. Candidate actual PI after-credit cumulative spend188.903B and199.977B; native budgets530.073B and356.329B based actual postcredit entry cash10.601461T and7.126574T, well below cap. IPO gains16586s and20912s. Personal dividends at same public-age endpoint lower, but THIS IS NOT common total elapsed comparison. Common measured terminal time is earlier candidate end82360/83070s, before baseline public88142.2/93172.2. At those actual common elapsed times candidate earned17.623467B/0.744414B and baseline zero (not public yet). Neither run measured a common endpoint sufficiently after both IPOs, no extrapolated relative winner.

Direct SHA256 verified raw artifact downloads and local read-only native rows/ledger:
- phase9-research-natural-control-2718-5-fresh ff3a945c905333a03d6cec49813189895cbe854bcdd7a477c56bcf1519241c9c
- phase9-research-natural-priority-2718-5-fresh c087489c115913315fe339b11ea648813be6948fbea6b566566ed4c0ba58f324
- phase9-research-natural-control-2718-3-fresh e46912feed0071da08a2f68eb2454c8cd96f27679afce248d9529eb2aab03c35
- phase9-research-natural-priority-2718-3-fresh 8e8a50e50c3dcc06a219d8fc82963679045108fdc1bc8773ca6d629f6db0f1a3

| Arm | R3 s | IPO s | First sampled public operating cash B | R3→IPO actual upgrade debits T | Player ownership at IPO | Finished native products / ratings at IPO | FocusWires | Smart Storage | End cash B | End profit M/s |
|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|
| control-2718-5-fresh | 45263 | 93172.2 | 624.928 | 14.448 | 30% | Tobac-v23:51806; Tobac-v24:54539 | 75 | 66 | 9.762 | 117.33125708666387 |
| priority-2718-5-fresh | 45263 | 72260.2 | 233.325 | 9.465 | 30% | Tobac-v10:28631; Tobac-v11:34967 | 56 | 57 | 0.008 | 8.295997752757092 |
| control-2718-3-fresh | 39883 | 88142.2 | 501.395 | 19.081 | 20% | Tobac-v22:50904; Tobac-v23:56745 | 79 | 71 | 89.655 | 653.7968571940438 |
| priority-2718-3-fresh | 39883 | 71556.2 | 197.977 | 13.544 | 20% | Tobac-v12:30095; Tobac-v13:37241 | 56 | 75 | 60.168 | 1698.7775333315901 |

Ownership unchanged within pair, 20% BN3 and30% BN5. Dividend-rate policy unchanged: sampled 0.10 initial public both, BN3 ends0.10 both, BN5 ends0.05 both; no share sales or different issued shares. Earlier public has less mature products and lower employee/sales upgrade levels. Candidate spent far less on overall phase9 upgrades, not simply losing capital to small PI cost; shorter pre-public trajectory had less actual operating net (BN3 phase9 revenue9.323→3.114T, BN5 9.047→2.574T), cash at first sampled public much lower, and actual very different subsequent public growth/warehouse spend. BN5 priority Aevum energy/morale end~13% vs~34%, native profit collapses to8.30M/s vs117.33M/s; both have missing third product sale orders (separate public maintenance defect being tested; not changed here). BN3 earlier priority final instant profit actually higher1.699B/s vs653.8M/s, despite lower cumulative same-public-age dividends, reinforces importance of real common-clock data. These are trajectory associations, not isolated single-factor causal estimates.

## Numeric screen: common absolute native clock
Source da2ed27d4aa5d784aab0307772ffc604f42df67d on exact frozen integrated81c2977, one corp-round3.js file only. Context source and isolation verified, both arms same R1/R2 and uninvolved public strategy. No public maintenance patch while its independent natural proof remains incomplete. Six experimental named configs plus same source control; 14 arms across two fresh profiles, optionally two direct pristine integrated original controls (16 total) to prove exact off parity. Independent untouched seeds predeclared BN3 seed314159 balanced R2 and BN5 seed271828 reinvest R2 (validate unused). Same native R2 profile fixed within each group. Prior exact integrated public and R3 fixes unchanged.

```json
{
  "control": {
    "priority": false,
    "cap": 0,
    "budgetFraction": 0,
    "staffing": false,
    "cashFloorFraction": 0
  },
  "rp-only": {
    "priority": true,
    "cap": 0,
    "budgetFraction": 0,
    "staffing": false,
    "cashFloorFraction": 0
  },
  "pi8": {
    "priority": true,
    "cap": 8,
    "budgetFraction": 0.02,
    "staffing": false,
    "cashFloorFraction": 0
  },
  "pi12": {
    "priority": true,
    "cap": 12,
    "budgetFraction": 0.02,
    "staffing": false,
    "cashFloorFraction": 0
  },
  "pi20": {
    "priority": true,
    "cap": 20,
    "budgetFraction": 0.05,
    "staffing": false,
    "cashFloorFraction": 0
  },
  "pi16-staff": {
    "priority": true,
    "cap": 16,
    "budgetFraction": 0.025,
    "staffing": true,
    "cashFloorFraction": 0
  },
  "pi12-cash": {
    "priority": true,
    "cap": 12,
    "budgetFraction": 0.03,
    "staffing": false,
    "cashFloorFraction": 0.15
  }
}
```

Profile set only by named Temp/phase9-research-profile.txt before R1, strict valid map, default control; real parsed receipt PHASE9_SWEEP_ACTIVE after genuine R3 credit. Original control no behavior changes. For research profiles preserve true R3 offer/acceptance/readiness, only post-credit ownership-max phase9; TA2 queue reserve, PI exact actual capped level/native quote ≤budget fraction of witnessed postcredit cash, current reserve and ≥180s expenses, native actual debit and receipt matches; no budget reinitialization on restart. pi16-staff changes existing positive-profit phase9 Tobacco support R&D80→90% (engineering10→5% with operations residual) and HQ engineering40→30% (R&D residual) while preserving original other roles; revert naturally outside actual positive profit/TA2-missing phase. pi12-cash applies additional reserve15% entry cash only to optional scaling when TA2 sole missing and true readiness satisfied, plus native expense buffer, no constraint on mandatory production/input/normal product upkeep. This is a strategy floor on discretionary scaling only, not guarantee funds remain above it. pi20 equals prior research strategy values. rp-only isolates RP queue with no PI purchases. Syntax passed; actual native results pending.

All arms use fixed 129600s (36h) common total game horizon, DO NOT stop early after IPO; genuine native R3 credit/IPO/first public hour, actual cumulative personal dividend ledger at common time markers 24h/30h/36h, actual post-public age receipts as secondary; also real final corporation funds and sustained net, product maturity/actual sale/stock, ownership and dividend rate, RP/TA2, PI native cost, employee allocation and mandatory readiness. Explicit right-censor phase if no genuine credit/IPO, no ranking by peak or hypothetical payout. Compare each actual same-seed pristine control to explicit control if run, candidate exact pre-R3 raw rows/events/credits, profile receipt and no native errors. No extrapolation. Standard free public GH only, ≤18 native concurrent across all tracks, no paid resources, private user data, main/stable or deployment. Independent untuned seed holdout and possible further numerical tuning only when actual common-clock evidence justifies.
