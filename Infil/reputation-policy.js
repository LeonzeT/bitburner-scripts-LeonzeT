// Targeted, opt-in augmentations. No automatic membership changes or donations.
import { CITY, raidSafety } from "./bootstrap-policy.js";
import { candidates, chooseAdaptivePlan } from "./adaptive-policy.js";
export const NMI = "Neuroreceptor Management Implant";
export const PRIORITY_AUGS = ["The Red Pill","CashRoot Starter Kit","Neuregen","BitWire","Synaptic Enhancement Implant",
    "Neurotrainer I","Neural-Retention Enhancement","Cranial Signal Processors - Gen I","DataJack"];
export const AUG_RESERVE = "/Temp/infiltration-aug-reserve.txt";
export const managedMode = mode => mode === "reputation" || mode === "adaptive";
export function readAugReserve(ns,now=Date.now()) {
    try {const x=JSON.parse(ns.read(AUG_RESERVE));return x.until>now&&x.until<=now+120000&&
        Number.isFinite(x.price)&&x.price>0&&ns.isRunning(x.pid)?x.price:0;}catch{return 0;}
}
// Only joined providers; work-types excludes the gang, so prefer a normal
// faction for trading. A gang can still sell an aug if its current rep suffices.
export function chooseAugGoal({owned,installed,providers,priority,prices,requirements,prereqs,reps,workTypes,money,skip=[]}) {
    if(!Array.isArray(owned)||!Array.isArray(installed))return null;
    if(owned.includes(NMI)&&!installed.includes(NMI))return {action:"install",aug:NMI};
    const names=installed.includes(NMI)?priority:[NMI];
    for(const aug of names){
        if(owned.includes(aug)||!Number.isFinite(prices[aug])||prices[aug]<0||
           !Number.isFinite(requirements[aug])||!Array.isArray(prereqs[aug])||
           !prereqs[aug].every(p=>owned.includes(p)))continue;
        const factions=Object.keys(providers).filter(f=>!skip.includes(f)&&providers[f]?.includes(aug)&&
            Number.isFinite(reps[f]));
        const eligible=factions.filter(f=>reps[f]>=requirements[aug]||workTypes[f]?.length);
        if(!eligible.length)continue;
        eligible.sort((a,b)=>reps[b]-reps[a]);
        const faction=eligible[0], price=prices[aug], need=Math.max(0,requirements[aug]-reps[faction]);
        // Other augs are rep targets only, and use the normal purchase/install
        // planner. Don't hoard cash or farm rep for presently unaffordable extras.
        if(aug!==NMI && (money<price||need<=0))continue;
        return {action:need>0?"rep":money>=price?"buy":"money",aug,faction,price,need,
            required:requirements[aug],rep:reps[faction],workTypes:workTypes[faction]||[]};
    }
    return null;
}
// Expand curated goals with useful, currently affordable hacking/faction-rep
// upgrades. NeuroFlux is intentionally excluded because it never ends.
export function extraAugTargets({names,stats,prices,requirements,prereqs,providers,reps,workTypes,money,owned,skip=[]}){
    return names.filter(a=>a!=="NeuroFlux Governor"&&!owned.includes(a)&&prices[a]<=money&&
        Number.isFinite(prices[a])&&Number.isFinite(requirements[a])&&
        Array.isArray(prereqs[a])&&prereqs[a].every(p=>owned.includes(p))&&
        Object.entries(stats[a]||{}).some(([k,v])=>Number(v)>1&&(/^(hacking|faction_rep)/.test(k))))
        .map(a=>{
            const valid=Object.keys(providers).filter(f=>!skip.includes(f)&&providers[f]?.includes(a)&&
                Number.isFinite(reps[f])&&(workTypes[f]?.length||reps[f]>=requirements[a]));
            const gap=valid.length?Math.max(0,requirements[a]-Math.max(...valid.map(f=>reps[f]))):Infinity;
            return {a,gap};
        }).filter(x=>x.gap>0&&Number.isFinite(x.gap)).sort((a,b)=>a.gap-b.gap||prices[a.a]-prices[b.a]).map(x=>x.a);
}
export function chooseRaid({player,goal,marketFloors,repMultiplier,moneyMultiplier,stayInCity=false,maxFloors=15,exclude=()=>false,damageMultiplier=1}) {
    if(!goal||!["rep","money"].includes(goal.action))return null;
    const mode=goal.action==="rep"?"rep":"money";
    const multiplier=mode==="rep"?repMultiplier:moneyMultiplier;
    const choices=[];
    for(const city of Object.keys(CITY)){
        if(stayInCity&&city!==player.city)continue;
        const travelCost=city===player.city?0:200000;
        if(travelCost && (player.money<1000000||player.money<travelCost))continue;
        // Prefer a conservative difficulty margin and keep each run bounded.
        const targets=candidates({city,skills:player.skills,multiplier,mode,maxFloors,navigationSeconds:city===player.city?3:6})
            .map(t=>({...t,safety:raidSafety(player,t,{damageMultiplier})})).filter(t=>t.safety.safe&&!exclude(city,t.name,mode));
        const plan=chooseAdaptivePlan({targets,marketFloors,currentWork:null,mode,idleSeconds:75,minCash:1,
            remainingReputation:goal.need});
        if(plan.action==="run"||plan.action==="wait")choices.push({...plan,city,travelCost});
    }
    choices.sort((a,b)=>b.score-a.score || a.travelCost-b.travelCost);
    return choices[0]||null;
}
export function isManagedFactionWorker(p) {
    return /(?:^|\/)work-for-factions\.js$/i.test(p.filename)&&
        (p.args||[]).includes("--infiltration-managed");
}
export function inactiveBladeburner(p, inDivision, skills) {
    return /(?:^|\/)bladeburner\.js$/i.test(p.filename)&&!(p.args||[]).length&&!inDivision&&
        ["strength","defense","dexterity","agility"].some(k=>skills?.[k]<100);
}
export function safeBackgroundWork(work,ownedWorker,installedNmi,priorityNmi=false) {
    if(work===null)return true;
    return !!(ownedWorker && (["FACTION","CRIME","COMPANY"].includes(work?.type) || (priorityNmi||installedNmi)&&work?.type==="CLASS") ||
        installedNmi && ["FACTION","CRIME","COMPANY"].includes(work?.type));
}

// Hacking is the natural choice for a hacking-heavy build, otherwise choose a
// permitted mixed or combat work type. The raid dominates rep earnings; this
// fallback deliberately avoids expensive best-work probing and focus changes.
export function selectFactionWorkType(types,skills={}){
    const choices=(types||[]).map(t=>String(t).toLowerCase()).filter(t=>["hacking","field","security"].includes(t));
    const hackingSkill=Number(skills.hacking)||0;
    const combat=["strength","defense","dexterity","agility"].reduce((s,k)=>s+(Number(skills[k])||0),0)/4;
    const order=hackingSkill>=combat?["hacking","field","security"]:["security","field","hacking"];
    return order.find(x=>choices.includes(x))||null;
}

// Successful verified raids renew the ordinary-reset hold, but never beyond
// a finite window. Slow fresh nodes shouldn't discard tens of thousands of
// useful reputation just because the original 20-minute timer expired.
export function extendNmiPriority(until,hardLimit,now,goal,telemetry){
    if(!goal||goal.aug!==NMI||telemetry?.completed!==1||telemetry.error||
        telemetry.reward!==(goal.action==="rep"?"rep":"money")||
        (goal.action==="rep"&&(telemetry.faction!==goal.faction||!(telemetry.rep>0)))||
        (goal.action==="money"&&!(telemetry.cash>0)))return until;
    return Math.max(until,Math.min(hardLimit,now+5*60000));
}
