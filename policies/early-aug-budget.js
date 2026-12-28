// Opt-in first-install savings policy. It neither purchases augmentations nor
// changes the ordinary manager's install thresholds.
export const EARLY_AUG_BUDGET='/Temp/early-aug-budget.txt';
export const CRACKERS=Object.freeze(['BruteSSH.exe','FTPCrack.exe','relaySMTP.exe','HTTPWorm.exe','SQLInject.exe']);
const finite=x=>Number.isFinite(x)&&x>=0;
export function readEarlyAugBudget(ns,now=Date.now()){
    try{const p=JSON.parse(ns.read(EARLY_AUG_BUDGET)||'null');
        return p?.version===1&&finite(p.floor)&&finite(p.time)&&p.time<=now&&now-p.time<=120000&&
            finite(p.maxPayoffSeconds)?p:null;
    }catch{return null;}
}
export const earlyAugFloor=(ns)=>readEarlyAugBudget(ns)?.floor??0;
export const protectEarlyReserve=(ns,value)=>{const p=readEarlyAugBudget(ns);return p?Math.max(p.floor,value):value;};
// Keep 70% of liquid cash as a growing savings bank, plus the real quoted plan
// up to 90% until ready. Never let a transient dip in wallet erase the bank.
// 10%+ remains for growth; actual purchase admission checks live cash.
export function nextEarlyBudget({cash,previous=0,quotedCost=0,ready=false,reservedPurchase=0,reset,time}){
    if(!finite(cash)||!finite(time)||!finite(reset))return null;
    const quote=finite(quotedCost)?quotedCost:0;
    const quoteFloor=ready?quote:Math.min(quote,.90*cash);
    const floor=Math.max(finite(previous)?previous:0,.70*cash,quoteFloor,finite(reservedPurchase)?reservedPurchase:0);
    return{version:1,time,reset,floor,quotedCost:quote,ready:!!ready,maxPayoffSeconds:1800};
}
// Actual program costs are queried from the game. Port crackers are productive
// infrastructure; convenience programs are deferred until surplus is large.
export function programAllowed(policy,name,cost,cash){
    if(!policy)return true;
    if(!finite(cost)||!finite(cash))return false;
    const surplus=Math.max(0,cash-policy.floor);
    if(cost>surplus)return false;
    return CRACKERS.includes(name)||cost<=surplus*.05;
}
