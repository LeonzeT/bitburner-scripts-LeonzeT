// Explicit persistent opt-in. No experimental Temp file or arbitrary profile override.
const PROFILES = Object.freeze({
  "balanced": {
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
  "reinvest": {
    "sfCap": 24,
    "employeeCap": 10,
    "agriShare": 0.7,
    "agriWeight": 1,
    "tobWeight": 1,
    "employeeWeight": 1.2,
    "factoryWeight": 1.2,
    "classicReservePct": 0.25,
    "classicExtraReserve": 5000000000,
    "classicPaybackHours": 12,
    "priceCadenceMs": 40000,
    "priceUp": 1.18,
    "priceDown": 0.8,
    "priceMax": 48,
    "freeSlotCap": 4000000000,
    "freeSlotFraction": 0.55,
    "freeSlotDemand": 0.9,
    "freeSlotStockCycles": 1.5,
    "creatorMin": 24
  },
  "flow-drive": {
    "sfCap": 24,
    "employeeCap": 9,
    "agriShare": 0.55,
    "agriWeight": 1.35,
    "tobWeight": 0.85,
    "employeeWeight": 1,
    "factoryWeight": 1.25,
    "classicReservePct": 0.25,
    "classicExtraReserve": 5000000000,
    "classicPaybackHours": 12,
    "priceCadenceMs": 40000,
    "priceUp": 1.12,
    "priceDown": 0.8,
    "priceMax": 32,
    "freeSlotCap": 2500000000,
    "freeSlotFraction": 0.4,
    "freeSlotDemand": 0.9,
    "freeSlotStockCycles": 1.5,
    "creatorMin": 24
  }
});
const NODE_PROFILE = Object.freeze({3:"balanced",5:"reinvest",9:"flow-drive",10:"balanced"});
export function parseR2AdaptivePolicy(raw) {
    try {
        const v=JSON.parse(String(raw||""));
        let values;
        if(Array.isArray(v)) values=v.filter(p=>Array.isArray(p)&&p[0]==="corp-r2-policy").map(p=>p.length===2?p[1]:null);
        else if(v&&typeof v==="object") values=Object.prototype.hasOwnProperty.call(v,"corp-r2-policy")?[v["corp-r2-policy"]]:[];
        else return "off";
        return values.length===1&&values[0]==="adaptive"?"adaptive":"off";
    } catch { return "off"; }
}
function profileForNode(node,name) {
    // Experimental classic route only. Native spending/payback/flow and acceptance gates unchanged.
    return {name,explicit:true,...PROFILES[name],...([9,10].includes(node)?{sfCap:32,employeeCap:12}: {})};
}
export function getR2AdaptiveProfile(ns) {
    try {
        if(parseR2AdaptivePolicy(ns.read("autopilot.js.config.txt"))!=="adaptive") return null;
        const node=Number(ns.getResetInfo().currentNode);
        const name=NODE_PROFILE[node];
        return name?profileForNode(node,name):null;
    } catch { return null; }
}
export function getR2AdaptiveWorkerProfile(ns) {
    // The stage selects configuration once. Only accept its matching native node profile.
    try {
        const node=Number(ns.getResetInfo().currentNode),name=NODE_PROFILE[node];
        if(ns.args.length!==1||ns.args[0]!==name||!name)return null;
        return profileForNode(node,name);
    } catch { return null; }
}
export function r2PriorityWeight(profile,id) {
    if (id.startsWith('agri-')) return profile.agriWeight;
    if (id.startsWith('tob-')||id==='advert'||id==='wilson') return profile.tobWeight;
    if (id.startsWith('employee-')) return profile.employeeWeight;
    if (id==='smart-factories') return profile.factoryWeight;
    return 1;
}
