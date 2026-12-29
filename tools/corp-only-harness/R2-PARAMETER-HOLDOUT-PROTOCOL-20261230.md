# R2 numeric sweep: independent holdout stage

Stage A native run [52637888464](https://github.com/LeonzeT/bitburner-scripts-LeonzeT/actions/runs/52637888464), all12 actual investment acceptance + handoff, effective profile receipts matched, BN3 baseline historical full raw exact; zero unknown errors. Native phase4 time to actual credit (seconds) / settled actual investment capital, not peak quote:

| Profile | BN3 seed7 | BN5 seed7 |
|---|---:|---:|
| balanced |22520 / 4.150T|36130 / 3.843T|
| flow-drive |19420 / 4.460T|37150 / 3.756T|
| cash-tight |22060 / 4.491T|—|
| product-drive |23640 / 4.572T|35970 / 3.782T|
| price-fast |23680 / 4.434T|—|
| price-patient |—|34380 / 3.538T|
| demand-first |—|35630 / 3.867T|
| reinvest |—|36160 / 3.920T|
| staff-first |—|36080 / 3.760T|

Strong BN3 screen result flow-drive (−3100s, +7.47% credit); cash-tight smaller time benefit (−460s, +8.21%). BN5 price-patient −1750s but −7.94% credit; demand-first −500s and +0.62%; reinvest +30s and +2.01%; no universal winner. Price feedback logs did not persist for instant worker (zero count); actual terminal per-city native price orders provide evidence of exercised factors. No attribution of the effect to any single axis in multivariate bundles.

## New predeclared profiles
Exact source ffc3a66a40ff478218ef083402453dab608c66ed parent dc6be5b1eccb81b952d5a14fe33fbbef53854a4c, only pure profile-map extension. All previous nine profiles byte-equivalent effective configs by deep comparison. New profiles combine intermediate values rather than repeatedly testing extremes; existing guards and acceptance formula unchanged. Precisely these overrides; all other fields identical balanced.

```json
{
  "flow-cash": {
    "sfCap": 20,
    "employeeCap": 8,
    "agriShare": 0.62,
    "agriWeight": 1.2,
    "tobWeight": 0.95,
    "factoryWeight": 1.15,
    "classicReservePct": 0.35,
    "classicExtraReserve": 6000000000,
    "classicPaybackHours": 8,
    "priceCadenceMs": 40000,
    "priceUp": 1.12,
    "freeSlotDemand": 0.93
  },
  "patient-demand": {
    "agriShare": 0.76,
    "agriWeight": 0.95,
    "tobWeight": 1.15,
    "freeSlotDemand": 0.95,
    "freeSlotStockCycles": 1.25,
    "freeSlotCap": 3500000000,
    "freeSlotFraction": 0.45,
    "priceCadenceMs": 75000,
    "priceUp": 1.1,
    "priceDown": 0.82,
    "priceMax": 48
  },
  "classic-moderate": {
    "sfCap": 18,
    "employeeCap": 9,
    "agriShare": 0.6,
    "agriWeight": 1.15,
    "tobWeight": 0.95,
    "employeeWeight": 1.15,
    "factoryWeight": 1.15,
    "classicReservePct": 0.3,
    "classicExtraReserve": 6000000000,
    "classicPaybackHours": 10
  }
}
```

## Next independent 18-arm matrix (stage B)
- BN3 seed77: balanced, flow-drive, cash-tight, flow-cash, classic-moderate.
- BN5 seed77: balanced, demand-first, price-patient, reinvest, patient-demand.
- BN9 seed314: balanced, flow-drive, cash-tight, classic-moderate.
- BN10 seed314: balanced, demand-first, reinvest, classic-moderate.

Seeds chosen independently before results, confirm not used in earlier experiments on these profiles. Same fresh native R1/phase3 path, same pinned native engine and runner, 36h or actual R2 investment credit/handoff, no gifts or artificial quote. Preserve actual exact initial script/job/cash/worker prefix and receipts, explicit censor if R1 itself doesn't reach phase4; no ranking R2 strategy on such censor. 18 native concurrent maximum across research tracks plus two lightweight orchestration slots; prior release regression capacity may require stagger of final arm, no paid resources. Prior exact R3 source unmodified in sweep, no production rollout or stable/main edits. Holdout matched within each BN+seed with balanced control; rank genuine elapsed and exit capital, cash/working cap/native net/production, no peak-based winner. Distinguish repeated profiles from new variants that have not yet been independently confirmed. Select at most 1–2 coherent finalists per profile for next untouched seed(s), actual R3-to-IPO lifecycle with narrow fixed-readiness candidate applied equally, and eventual full native package only after holdout. No whole BitNode runs in this stage. No new profile if a genuine R2 safety or credit regression revealed by native state.
