# R2 parameter sweep: bounded native screen

Source dc6be5b1eccb81b952d5a14fe33fbbef53854a4c, base balanced f796227356ec5d178f1e74607ca18819676bceee (base live c9780c0). Only phase4 wait/price worker and a new pure immutable profile module; no Round1/buildout/R3/acceptance formula changes. No production changes. Native engine remains pinned v3.0.2 with tested timer runner. Fresh actual corp-only runs, real R1 and buildout/phase4 handoff, no poststart gifts or bypassing investments. Profile read from Temp/r2-sweep-profile.txt, invalid names fail closed, absent is original balanced behavior. Actual startup prints effective config when explicit; native phase4 feedback orders include active profile when price changes. A lane never exercised does not prove its benefit.

## Exact parameters
Units B=1e9, milliseconds, ratios. Defaults reproduce balanced existing arithmetic. Named overrides only; unspecified fields identical. This is predeclared purposeful multivariate coverage, not an exhaustive independent factorial or proof of effect of individual axes.

```json
{
  "defaults": {
    "sfCap": 16,
    "employeeCap": 7,
    "agriShare": 0.7,
    "agriWeight": 1,
    "tobWeight": 1,
    "employeeWeight": 1,
    "factoryWeight": 1,
    "classicReservePct": 0.25,
    "classicExtraReserve": 5000000000,
    "classicPaybackHours": 8,
    "priceCadenceMs": 60000,
    "priceUp": 1.15,
    "priceDown": 0.8,
    "priceMax": 32,
    "freeSlotCap": 2500000000,
    "freeSlotFraction": 0.4,
    "freeSlotDemand": 0.9,
    "freeSlotStockCycles": 1.5,
    "creatorMin": 24
  },
  "variations": {
    "flow-drive": {
      "sfCap": 24,
      "employeeCap": 9,
      "agriShare": 0.55,
      "agriWeight": 1.35,
      "tobWeight": 0.85,
      "factoryWeight": 1.25,
      "classicPaybackHours": 12,
      "priceCadenceMs": 40000,
      "priceUp": 1.12
    },
    "product-drive": {
      "sfCap": 12,
      "employeeCap": 8,
      "agriShare": 0.8,
      "agriWeight": 0.85,
      "tobWeight": 1.35,
      "freeSlotCap": 4000000000,
      "freeSlotFraction": 0.55,
      "freeSlotDemand": 0.95,
      "priceCadenceMs": 40000,
      "priceUp": 1.18,
      "priceMax": 48
    },
    "price-fast": {
      "priceCadenceMs": 20000,
      "priceUp": 1.25,
      "priceDown": 0.65,
      "priceMax": 64
    },
    "price-patient": {
      "priceCadenceMs": 90000,
      "priceUp": 1.08,
      "priceDown": 0.9,
      "priceMax": 64
    },
    "cash-tight": {
      "sfCap": 12,
      "employeeCap": 5,
      "classicReservePct": 0.4,
      "classicExtraReserve": 8000000000,
      "classicPaybackHours": 4,
      "freeSlotCap": 2000000000,
      "freeSlotFraction": 0.25,
      "freeSlotDemand": 0.95,
      "creatorMin": 30,
      "priceCadenceMs": 40000,
      "priceUp": 1.12
    },
    "reinvest": {
      "sfCap": 24,
      "employeeCap": 10,
      "classicPaybackHours": 12,
      "employeeWeight": 1.2,
      "factoryWeight": 1.2,
      "freeSlotCap": 4000000000,
      "freeSlotFraction": 0.55,
      "priceCadenceMs": 40000,
      "priceUp": 1.18,
      "priceMax": 48
    },
    "demand-first": {
      "agriShare": 0.8,
      "agriWeight": 0.9,
      "tobWeight": 1.25,
      "freeSlotDemand": 0.98,
      "freeSlotStockCycles": 1,
      "freeSlotCap": 3000000000,
      "freeSlotFraction": 0.45,
      "priceCadenceMs": 30000,
      "priceUp": 1.12,
      "priceDown": 0.7,
      "priceMax": 48
    },
    "staff-first": {
      "sfCap": 12,
      "employeeCap": 12,
      "employeeWeight": 1.45,
      "factoryWeight": 0.8,
      "creatorMin": 36,
      "freeSlotCap": 3000000000,
      "freeSlotFraction": 0.45,
      "priceCadenceMs": 40000,
      "priceUp": 1.12,
      "priceMax": 48
    }
  }
}
```

Actual native protections remain: flow expansion requires 3 distinct native cycles, positive realized profit, per-city actual sales/inventory/warehouse checks, live cash/reserve and native quote recheck, native affordability and worker readiness. Optional ranking weights do not mutate estimated economic gains/real cash; no new native debt. Classic portfolio reserve/payback bounds varied explicitly, but never below balanced reserve; expanded lane native spend floor unchanged. Free slots only (no extra slots beyond native capacity; no existing product retirement change); demand and staffing minimums never below balanced base. Native price feedback only phase4 without Market TA; all cities separately, exact observation-based decline and inventory conditions unchanged. No TA bypass.

## Stage A: fresh matched native 36-hour screen
BN3 seed7: balanced, flow-drive, product-drive, price-fast, cash-tight.
BN5 seed7: balanced, price-patient, reinvest, demand-first, staff-first, flow-drive, product-drive.
12 arms, 2 controls and 2 crossover profiles; seeds deliberately reused for screening comparisons given earlier corp records. Same actual start, native R1/phase3 prefix and current economic goals. Full native active count cap18 across independent R3+R2 tracks (standard public free runners only; no paid or upgrades), two spare orchestration/regression slots. Each arm actual R2 investment credit/handoff or right-censor after 129600s game time. Require actual parsed profile, native intended action receipts where exercised, no unknown native errors, real clock and actual thresholds/settlement. Compare exact current balanced controls to historical frozen source and matched raw prefix where possible; any provenance failure invalidates comparison. Do not rank censor by peak quote or claim winner absent actual endpoint. Record actual acceptance time, capital received, cash/expenses/realized output/net, purchase/settlement, product development and per-city price changes, max/min reserves. Censored arms show only measured trajectory and opportunity cost.

## Successive halving
After stage A, select at most two coherent finalists per profile by actual credit+handoff elapsed, settlement and sustained net, excluding unsafe/regressed candidates; ambiguous or all-censored arms remain inconclusive. Cross finalists into the other route and independent BN9/BN10 or BN6 where actual R1 reaches R2; fresh untuned seeds (e.g. 42/126 or independently predeclared first unused seed), same balanced controls, 24–36h cap; longer horizon only where measured trajectory justifies. A result improving one profile but regressing another supports profile-specific research, not a universal release. No selection by highest peak valuation. Actual R3/IPO natural chain verification with same strategies and identical R3 candidate required after independent holdout; no automatic production rollout. No full BitNode run or stable/main edits.

Pure JS syntax, finite bounds/nine configs, invalid inherited key rejection, default absent semantics, score weight identity all passed (14/14). Native gate pending.
