// Experimental isolated parameter sweep. Named immutable profiles only.
export const R2_SWEEP_DEFAULTS = Object.freeze({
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
});
const variations = {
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
  },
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
};
export const R2_SWEEP_PROFILES = Object.freeze(Object.fromEntries([['balanced',R2_SWEEP_DEFAULTS],...Object.entries(variations).map(([name,delta])=>[name,Object.freeze({...R2_SWEEP_DEFAULTS,...delta})])]));
export function readR2Sweep(ns) {
    const name=String(ns.read('/Temp/r2-sweep-profile.txt')||'').trim();
    if (!name) return {name:'balanced', explicit:false, ...R2_SWEEP_DEFAULTS};
    if (!Object.prototype.hasOwnProperty.call(R2_SWEEP_PROFILES,name)) throw new Error('Invalid R2 sweep profile: '+name);
    return {name, explicit:true, ...R2_SWEEP_PROFILES[name]};
}
export function r2PriorityWeight(profile,id) {
    if (id.startsWith('agri-')) return profile.agriWeight;
    if (id.startsWith('tob-')||id==='advert'||id==='wilson') return profile.tobWeight;
    if (id.startsWith('employee-')) return profile.employeeWeight;
    if (id==='smart-factories') return profile.factoryWeight;
    return 1;
}
