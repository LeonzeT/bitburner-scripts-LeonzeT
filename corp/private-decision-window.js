// Optional bounded R3 decision observation window. Never decides acceptance:
// caller retains native threshold/required readiness/peak/stagnation guards.
// Suppresses ONLY optional stretch/surplus scaling, not base operations.
export function privateDecisionWindow(previous, { enabled=false, round, missing, offer, threshold, best, peakFraction=.985, readyStagnation=6 }) {
    const normal={remaining:0,cooldown:0};
    if(!enabled||round!==3)return {holdOptional:false,state:normal,reason:"disabled"};
    const finite=[offer,threshold,best,peakFraction,readyStagnation].every(Number.isFinite);
    const feasible=finite&&threshold>0&&offer>=threshold&&best>=0&&peakFraction>0&&peakFraction<=1&&readyStagnation>=0&&Array.isArray(missing)&&missing.length===0;
    const remaining=Math.max(0,Number(previous?.remaining)||0),cooldown=Math.max(0,Number(previous?.cooldown)||0);
    // Loss of required readiness, profitability (represented by missing) or
    // economic threshold releases the pause immediately.
    if(!feasible)return {holdOptional:false,state:normal,reason:"required readiness or threshold lost"};
    if(remaining>0)return {holdOptional:true,state:{remaining:remaining-1,cooldown:1},reason:"bounded decision window"};
    // One ordinary optional-scaling opportunity between expired windows.
    if(cooldown>0)return {holdOptional:false,state:{remaining:0,cooldown:cooldown-1},reason:"expired; normal scaling opportunity"};
    if(offer<Math.max(threshold,best*peakFraction))return {holdOptional:false,state:normal,reason:"quote below existing peak gate"};
    const length=Math.max(12,Math.min(120,Math.ceil(readyStagnation)+8));
    return {holdOptional:true,state:{remaining:length-1,cooldown:1},reason:"qualifying near-peak quote; observe without optional scaling"};
}
