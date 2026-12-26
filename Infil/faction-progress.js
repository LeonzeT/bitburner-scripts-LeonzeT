import { rankCrimeWork,rankFactionWork,estimatedFactionRows,CRIMES } from "./background-work.js";
import { readLease } from "./ui-lease.js";

// A gang is an alternative provider, not proof the player owns its augs.
// Preserve all providers for the adaptive/managed planner. Legacy users may
// still opt into the original gang-only assumption.
export function factionProviders(raw,factions,gang,managed,keepGangAlternatives=false){
    if(!factions.every(f=>Array.isArray(raw?.[f])))return null;
    const dict=Object.fromEntries(factions.map(f=>[f,[...raw[f]]]));
    if(gang&&!managed&&!keepGangAlternatives){
        const gangAugs=new Set(dict[gang]??[]);
        for(const f of factions)if(f!==gang)dict[f]=dict[f].filter(a=>!gangAugs.has(a));
    }
    return dict;
}
export function etaRepGoals(snapshot,{now,reset,joined,gang,skip=[]}){
    if(!Number.isFinite(snapshot?.time)||snapshot.time<reset||now<snapshot.time||now-snapshot.time>120000||
        snapshot.decision?.action==="ready")return [];
    const decisions=snapshot.decision?.batch?.repGoals??{};
    return Object.entries(decisions).filter(([f,r])=>f!==gang&&joined.includes(f)&&!skip.includes(f)&&Number.isFinite(r)&&r>0)
        .map(([faction,required])=>({faction,required,priority:Number(faction===snapshot.decision?.faction)}));
}
export function selectRepTarget(goals,reps,workTypes){
    return goals.map(g=>({...g,need:g.required-(reps[g.faction]??Infinity),workTypes:workTypes[g.faction]??[]}))
        .filter(g=>g.need>0&&g.workTypes.length).sort((a,b)=>b.priority-a.priority||b.need-a.need)[0]??null;
}
const current="ns.singularity.getCurrentWork()";
const same=(a,b)=>!!a&&!!b&&a.type===b.type&&
    (a.type==="CRIME"?a.crimeType===b.crimeType:a.type==="FACTION"?a.factionName===b.factionName&&a.factionWorkType===b.factionWorkType:false);
export function rankIdleCrime(player,rows){
    const choices=rankCrimeWork(player,rows,10000);
    // Prioritize growth while post-reset combat and HP are weak. At mature
    // stats, favour actual expected money rather than grinding karma.
    if(["strength","defense","dexterity","agility"].every(k=>player.skills?.[k]>=100)&&player.hp?.max>=15)
        choices.sort((a,b)=>b.moneyRate-a.moneyRate||b.xpRate-a.xpRate);
    return choices;
}

// One bounded, optional WFF decision. Inline current-work checks make the
// job start atomic; it will neither restart an identical job nor overwrite
// a manually chosen different activity. No hardcoded 1000-karma target.
export async function managedIdleDecision(ns,{player,goals=[],allowCrime=false,owned=null,hasSF15=false,query,log=()=>{},now=Date.now()}){
    if(readLease(ns))return {handled:true,work:owned,reason:"infiltration owns UI"};
    const get=async(tag,command,args=[])=>{try{return await query(ns,command,"/Temp/wff-managed-"+tag+".txt",args);}catch{return undefined;}};
    const work=await get("current",current);
    if(work===undefined)return {handled:false,work:owned};
    const ours=same(owned,work);
    if(!ours)owned=null;
    let target=null;
    if(goals.length){
        const names=[...new Set(goals.map(g=>g.faction))];
        const reps=await get("reps","Object.fromEntries(ns.args.map(f=>[f,ns.singularity.getFactionRep(f)]))",names);
        const types=await get("types","Object.fromEntries(ns.args.map(f=>[f,ns.singularity.getFactionWorkTypes(f)]))",names);
        if(reps&&types)target=selectRepTarget(goals,reps,types);
    }
    if(target&&work?.type==="FACTION"&&work.factionName===target.faction)
        return {handled:true,work:owned,reason:"existing useful faction work"};
    // An externally assigned job is not ours to replace.
    if(work&&!ours)return {handled:false,work:null,reason:"existing external work"};
    if(target){
        let rows;
        if(ns.fileExists("Formulas.exe","home"))rows=await get("faction-rates",
            '(()=>{const p=ns.getPlayer(),f=ns.singularity.getFactionFavor(ns.args[0]);return ns.args.slice(1).map(type=>({type,gains:ns.formulas.work.factionGains(p,type,f)}));})()',
            [target.faction,...target.workTypes.map(t=>String(t).toLowerCase())]);
        if(!Array.isArray(rows)){
            const shareMultiplier=await get("share","ns.getSharePower()");
            rows=estimatedFactionRows(player,target.workTypes,shareMultiplier??1,hasSF15);
        }
        for(const candidate of rankFactionWork(player,target.faction,rows,target.workTypes,null)){
            if(readLease(ns))return {handled:true,work:owned,reason:"infiltration owns UI"};
            const actual=await get("singularity-workForFaction",'(()=>{let lease;try{lease=JSON.parse(ns.read("/Temp/infiltration-ui-lease.txt"));}catch{}if(lease&&lease.until>Date.now()&&ns.isRunning(lease.pid))return null;const expect=JSON.parse(ns.args[2]),w=ns.singularity.getCurrentWork();'+
                'if(w&&(!expect||w.type!==expect.type||(w.type==="CRIME"?w.crimeType!==expect.crimeType:w.type==="FACTION"?w.factionName!==expect.factionName||w.factionWorkType!==expect.factionWorkType:true)))return null;'+
                'return ns.singularity.workForFaction(ns.args[0],ns.args[1],false)?ns.singularity.getCurrentWork():null;})()',
                [candidate.factionName,candidate.factionWorkType,JSON.stringify(owned)]);
            if(same(candidate,actual)){
                log("INFO: Managed progression: "+candidate.factionName+" ("+candidate.factionWorkType+") until current augmentation rep target is met.");
                return {handled:true,work:candidate};
            }
        }
        // A missing faction work API or failed assignment should not make
        // the worker abandon its existing normal invite/faction strategies.
        return {handled:false,work:owned};
    }
    if(!allowCrime)return {handled:false,work:owned};
    // Keep an existing WFF-owned short crime between passes. Re-score it
    // periodically elsewhere as stats evolve, never restart an identical one.
    if(ours&&work.type==="CRIME"&&now-(owned.evaluatedAt??0)<30000)
        return {handled:true,work:owned,reason:"continuing stat/money crime"};
    const rows=await get("crime-rates","ns.args.map(name=>({name,stats:ns.singularity.getCrimeStats(name),chance:ns.singularity.getCrimeChance(name)}))",CRIMES);
    const ranked=rankIdleCrime(player,rows);
    if(ours&&work.type==="CRIME"){
        const currentChoice=ranked.find(x=>x.crimeType===work.crimeType),best=ranked[0];
        const mature=["strength","defense","dexterity","agility"].every(k=>player.skills?.[k]>=100)&&player.hp?.max>=15;
        const metric=x=>mature?x?.moneyRate??0:x?.xpRate??0;
        // Don't interrupt an ongoing crime for a marginal rate change.
        if(!best||best.crimeType===work.crimeType||metric(best)<=metric(currentChoice)*1.25)
            return {handled:true,work:{...owned,evaluatedAt:now},reason:"continuing stat/money crime"};
    }
    for(const choice of ranked.slice(0,3)){
        if(readLease(ns))return {handled:true,work:owned,reason:"infiltration owns UI"};
        const actual=await get("singularity-commitCrime",'(()=>{let lease;try{lease=JSON.parse(ns.read("/Temp/infiltration-ui-lease.txt"));}catch{}if(lease&&lease.until>Date.now()&&ns.isRunning(lease.pid))return null;const expect=JSON.parse(ns.args[1]),w=ns.singularity.getCurrentWork();'+
            'if(w&&(!expect||w.type!==expect.type||(w.type==="CRIME"?w.crimeType!==expect.crimeType:w.type==="FACTION"?w.factionName!==expect.factionName||w.factionWorkType!==expect.factionWorkType:true)))return null;'+
            'return ns.singularity.commitCrime(ns.args[0],false)?ns.singularity.getCurrentWork():null;})()',
            [choice.crimeType,JSON.stringify(owned)]);
        if(same(choice,actual)){
            log("INFO: Managed idle progression: "+choice.crimeType+" (stat XP and money); rechecking priorities shortly.");
            return {handled:true,work:{...choice,evaluatedAt:now}};
        }
    }
    return {handled:false,work:owned};
}
