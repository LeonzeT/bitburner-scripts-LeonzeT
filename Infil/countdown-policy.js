import { decayedFloors,demandFromFloors,marketWait } from "./adaptive-policy.js";

// Leave time for the daemon's 31-second faction-manager refresh, ordinary
// reset arbitration and worker cleanup. Never extend the countdown for a raid.
export const COUNTDOWN_FINAL_MS=45000;
export const COUNTDOWN_OVERHEAD_MS=10000;
export function countdownWindow(now,deadline,reserve) {
    return reserve>0&&Number.isFinite(deadline)&&deadline>now+COUNTDOWN_FINAL_MS?
        {deadline,cutoff:deadline-COUNTDOWN_FINAL_MS,seconds:(deadline-COUNTDOWN_FINAL_MS-now)/1000}:null;
}
export function fitsCountdown(now,raidWindow,plan) {
    return !!raidWindow&&plan?.action==="run"&&plan.travelCost===0&&
        Number.isFinite(plan.target?.duration)&&
        now+(plan.target.duration*1000)+COUNTDOWN_OVERHEAD_MS<=raidWindow.cutoff;
}
const finite=v=>Number.isFinite(v)?Math.max(0,v):0;

// Once a worthwhile batch is reserved, look for a bonus desired aug that can
// be added in ONE safe raid, preserving the whole current purchase order.
// Append-cost upper bound is intentionally conservative; real manager may
// optimize purchase order and fit more. No purchases/donations or travel here.
export function planCountdownRaid({augs,owned,affordable,baseCost,reservedPurchase,budget,reps,passive,allowRep,raids,marketFloors,raidWindow,now,multiplier,priorities=[],nfAvailable=false}){
    if(!raidWindow||!Number.isFinite(budget)||!Number.isFinite(baseCost)||!Number.isFinite(reservedPurchase)||
        !(multiplier>=1)||!Array.isArray(affordable)||!passive)return null;
    const reserve=Math.max(baseCost,reservedPurchase);
    if(budget<reserve)return null; // never risk or spend the committed batch
    const base=new Set([...owned,...affordable]),appendFactor=multiplier**affordable.length;
    const choices=[];let extraReachable=false;
    for(const a of augs){
        if(!a||base.has(a.name)||!Number.isFinite(a.price)||!Number.isFinite(a.required)||
            !a.prereqs.every(p=>base.has(p)))continue;
        const cost=reserve+a.price*appendFactor;
        if(!Number.isFinite(cost))continue;
        for(const p of a.providers){
            const f=p.faction,rep=reps[f];
            if(!Number.isFinite(rep))continue;
            extraReachable=true;
            const repGap=Math.max(0,a.required-rep);
            const repNatural=finite(passive.rep?.[f])*raidWindow.seconds;
            const cashNatural=finite(passive.cash)*raidWindow.seconds;
            const consider=(mode,deficit,totalCost)=>{
                if(!(deficit>0))return;
                for(const c of raids[mode]){
                    // No travel, no training cost, and no market-wait lease.
                    if(c.travelCost!==0)continue;
                    const wait=marketWait(marketFloors,c.target.optimal.targetFloors);
                    if(wait>.01)continue;
                    const expected=c.target.gross*demandFromFloors(decayedFloors(marketFloors,wait));
                    const plan={action:"run",city:c.city,travelCost:0,target:c.target,wait:0,expected};
                    if(!fitsCountdown(now,raidWindow,plan)||expected*.9<deficit)continue;
                    const priority=priorities.indexOf(a.name);
                    choices.push({action:mode,faction:f,aug:a.name,need:deficit,price:totalCost,plan,
                        cutoff:raidWindow.cutoff,deadline:raidWindow.deadline,priority:priority<0?Infinity:priority});
                }
            };
            // Rep raid when the existing budget can buy the extra, and passive
            // rep will not reach the requirement before reserve refresh.
            if(allowRep&&p.raid&&repGap>repNatural&&budget>=cost)consider("rep",repGap,cost);
            // Cash raid when rep already qualifies, or the real donation rules
            // permit purchase for a known additional cost. Don't farm money for
            // a rep-gated aug whose requirements still won't be met.
            const donation=repGap>0?(p.donationRate>0?Math.ceil(repGap*p.donationRate):Infinity):0;
            const totalCost=cost+donation,cashGap=totalCost-budget;
            if(Number.isFinite(totalCost)&&cashGap>cashNatural)consider("money",cashGap,totalCost);
        }
    }
    // Preserve strategic priorities, then choose the shortest useful raid.
    const selected=choices.sort((a,b)=>a.priority-b.priority||a.plan.target.duration-b.plan.target.duration||
        b.plan.expected/a.need-a.plan.expected/b.need)[0];
    if(selected)return selected;
    // A worthwhile local cash raid can still expand the ordinary manager's
    // budget for subsequent NF or eligible desired augs. Don't raid when the
    // manager has nothing further to buy, the reserve isn't covered, or
    // passive earnings dwarf the extra cash.
    if(!extraReachable&&!nfAvailable)return null;
    const fallback=[];
    for(const c of raids.money){
        if(c.travelCost!==0||marketWait(marketFloors,c.target.optimal.targetFloors)>.01||
            c.target.optimal.rate<finite(passive.cash)*.2)continue;
        const expected=c.target.gross*demandFromFloors(marketFloors),plan={action:"run",city:c.city,travelCost:0,target:c.target,wait:0,expected};
        const minimum=Math.max(1e6,finite(passive.cash)*.2*c.target.duration);
        if(!fitsCountdown(now,raidWindow,plan)||expected<minimum)continue;
        fallback.push({action:"money",faction:null,aug:"additional install budget",need:minimum,price:reserve,plan,
            cutoff:raidWindow.cutoff,deadline:raidWindow.deadline,fallback:true});
    }
    return fallback.sort((a,b)=>b.plan.expected/b.plan.target.duration-a.plan.expected/a.plan.target.duration)[0]??null;
}
