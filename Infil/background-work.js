// One bounded background job during a managed post-NMI infiltration.
// This never starts work outside a raid or replaces an existing player job.
export const BACKGROUND="/Temp/infiltration-background.txt";
export const CRIMES=["Shoplift","Mug","Rob Store","Larceny","Deal Drugs","Bond Forgery","Traffick Arms","Homicide","Grand Theft Auto","Kidnap"];
const GYMS={"Sector-12":["Powerhouse Gym","Iron Gym"],Aevum:["Snap Fitness Gym","Crush Fitness Gym"],Volhaven:["Millenium Fitness Gym"]};
const combatKeys=[["strength","strExp","strength_exp"],["defense","defExp","defense_exp"],
    ["dexterity","dexExp","dexterity_exp"],["agility","agiExp","agility_exp"],["charisma","chaExp","charisma_exp"]];
const n=x=>Math.max(0,Number(x)||0);
// Prefer XP in underdeveloped stats; defense improves HP, all listed stats
// reduce infiltration difficulty. Actual crime XP includes current multipliers.
export function statScore(player,gains,perSecond=1) {
    return combatKeys.reduce((total,[stat,f,k])=>{
        const weight=(stat==="defense"&&n(player?.hp?.max)<15?2:stat==="charisma" ? .35 : 1)/(1+n(player?.skills?.[stat])/100);
        return total+weight*n(gains?.[f]??gains?.[k])*perSecond;
    },0);
}
export function rankCrimeWork(player,rows,maxDuration=10000){
    return (rows||[]).filter(x=>Number.isFinite(x.chance)&&x.chance>=0&&x.chance<=1&&
        Number.isFinite(x.stats?.time)&&x.stats.time>0&&x.stats.time<=maxDuration)
        .map(x=>({type:"CRIME",crimeType:x.name,xpRate:statScore(player,x.stats,1000/x.stats.time*(.25+.75*x.chance)),
            chance:x.chance,moneyRate:n(x.stats.money)*x.chance*1000/x.stats.time}))
        .filter(x=>x.xpRate>0||x.moneyRate>0)
        .sort((a,b)=>b.xpRate-a.xpRate||b.moneyRate-a.moneyRate);
}
// The common reputation factors (favor, faction rep multiplier, BitNode
// multiplier, intelligence bonus) cancel when comparing work types. Approximate
// their ratios from the v3.0.2 game formulas when Formulas.exe is unavailable;
// this still avoids blindly treating hacking as the only worthwhile work.
export function estimatedFactionRows(player,types,shareMultiplier=1,hasSF15=false){
    const s=player.skills??{},m=player.mults??{};
    const hackingSkill=n(s.hacking),int=n(s.intelligence),cha=n(s.charisma);
    const combat=n(s.strength)+n(s.defense)+n(s.dexterity)+n(s.agility);
    const sharePower=Math.max(1,n(shareMultiplier));
    const rep={hacking:(hackingSkill+int/3+(hasSF15?cha*.1:0))*sharePower,
        security:.9*(combat+(hasSF15?cha*.3:0)+(hackingSkill+int)*sharePower)/4.5,
        field:.9*(combat+cha+(hackingSkill+int+(hasSF15?cha*.3:0))*sharePower)/5.5};
    return types.map(t=>String(t).toLowerCase()).filter(t=>t in rep).map(type=>{
        const statExp=type==="field"?1:type==="security"?1.5:0;
        const gains={reputation:rep[type],strExp:statExp*(m.strength_exp??1)/5,defExp:statExp*(m.defense_exp??1)/5,
            dexExp:statExp*(m.dexterity_exp??1)/5,agiExp:statExp*(m.agility_exp??1)/5,chaExp:(type==="field"?1:0)*(m.charisma_exp??1)/5};
        return {type,gains,estimated:true};
    });
}
export function rankFactionWork(player,faction,rows,types,fallback){
    const allowed=(types||[]).map(t=>String(t).toLowerCase()).filter(x=>["hacking","field","security"].includes(x));
    const valid=(rows||[]).filter(x=>allowed.includes(x.type)&&Number.isFinite(x.gains?.reputation)&&x.gains.reputation>0)
        .map(x=>({type:"FACTION",factionName:faction,factionWorkType:x.type,repRate:x.estimated?null:x.gains.reputation*5,repScore:x.gains.reputation*5,estimated:!!x.estimated,xpRate:statScore(player,x.gains,5)}));
    const peak=Math.max(0,...valid.map(x=>x.repScore));
    // Keep at least 75% of peak reputation. Among near-competitive work,
    // take the one that develops the player as well as that faction's rep.
    if(valid.length)return valid.filter(x=>x.repScore>=peak*.75).sort((a,b)=>b.xpRate-a.xpRate||b.repScore-a.repScore);
    return allowed.sort((a,b)=>Number(b===fallback)-Number(a===fallback)).map(t=>({type:"FACTION",factionName:faction,factionWorkType:t}));
}
export function rankGymWork(player,rows,budget,duration){
    if(!(budget>0&&duration>0))return [];
    return (rows||[]).filter(r=>r.gains&&Number.isFinite(r.gains.money))
        .map(r=>({type:"CLASS",location:r.location,classType:r.stat,xpRate:statScore(player,r.gains,5),
            cost:Math.abs(r.gains.money)*5*duration}))
        .filter(r=>r.xpRate>0&&r.cost<=budget).sort((a,b)=>b.xpRate-a.xpRate||a.cost-b.cost);
}
export function backgroundOptions(decision,reps,workTypes) {
    if(!decision?.batch)return [];
    const gaps=Object.entries(decision.batch.repGoals||{}).map(([f,req])=>({faction:f,need:Math.max(0,req-(reps[f]??0)),workTypes:workTypes[f]??[]}))
        .filter(x=>x.need>0&&x.workTypes.length>0)
        .sort((a,b)=>Number(b.faction===decision.faction)-Number(a.faction===decision.faction)||b.need-a.need);
    return gaps;
}
export const backgroundFaction=(decision,reps,workTypes)=>backgroundOptions(decision,reps,workTypes)[0]??null;
export function backgroundRecord(ns){
    try{const r=JSON.parse(ns.read(BACKGROUND));return r?.version===1&&r.work&&Number.isInteger(r.owner)?r:null;}catch{return null;}
}
// Helpers use the same RAM-dodging transport as AutoPilot. The check and
// start/stop happen in one Netscript expression to avoid a UI race.
const current="ns.singularity.getCurrentWork()";
const callFor={
    FACTION:"ns.singularity.workForFaction(ns.args[0],ns.args[1],false)",
    CRIME:"ns.singularity.commitCrime(ns.args[0],false)",
    CLASS:"ns.singularity.gymWorkout(ns.args[0],ns.args[1],false)",
};
const signature={FACTION:["factionName","factionWorkType"],CRIME:["crimeType"],CLASS:["location","classType"]};
const argumentsFor=w=>signature[w.type].map(k=>w[k]);
export async function beginRaidBackground(ns,{player,goal,city,reset,duration=75,noCrime=false,noGym=false,crimePriority=false,
    freeRam,requiredRam,query,chooseWorkType,hasSF15=false,log=()=>{}}){
    if(backgroundRecord(ns))return null;
    const fetch=async(tag,command,args=[])=>query(ns,command,"/Temp/infil-bg-"+tag+".txt",args);
    const enough=(...methods)=>freeRam()>=requiredRam(ns,...methods);
    const get=async(tag,command,args,methods)=>{
        if(!enough(...methods))return undefined;
        try{return await fetch(tag,command,args);}catch{return undefined;}
    };
    const tryStart=async(w)=>{
        if(!w||!enough("singularity.getCurrentWork",w.type==="FACTION"?"singularity.workForFaction":w.type==="CRIME"?"singularity.commitCrime":"singularity.gymWorkout"))return null;
        const actual=await get("start-"+w.type.toLowerCase(),"(()=>{if("+current+"!==null)return null; const ok="+callFor[w.type]+";return ok?"+current+":null;})()",argumentsFor(w),
            ["singularity.getCurrentWork",w.type==="FACTION"?"singularity.workForFaction":w.type==="CRIME"?"singularity.commitCrime":"singularity.gymWorkout"]);
        if(!actual||actual.type!==w.type||!signature[w.type].every(k=>actual[k]===w[k]))return null;
        const work={type:w.type,...Object.fromEntries(signature[w.type].map(k=>[k,actual[k]])),cyclesWorked:actual.cyclesWorked??0};
        const now=Date.now(),rec={version:1,owner:ns.pid,worker:0,reset,start:now,hardUntil:now+180000,keepUntil:now+90000,work,choice:w};
        ns.write(BACKGROUND,JSON.stringify(rec),"w");log("INFO: Infiltration background: "+(w.type==="FACTION"?w.factionName+" ("+w.factionWorkType+")":w.type==="CRIME"?w.crimeType:w.location+" ("+w.classType+")"));
        return rec;
    };
    const idle=await get("current",current,[],["singularity.getCurrentWork"]);
    // Only an explicitly verified null means idle. A query failure is not idle.
    // The following fresh atomic check is the authoritative one.
    if(idle!==null)return null;
    const faction=goal?.background??(goal?.action==="rep"?{faction:goal.faction,need:goal.need,workTypes:goal.workTypes}:null);
    if(!crimePriority&&faction?.need>0&&faction.workTypes?.length&&player.factions?.includes(faction.faction)){
        let rows=null;
        if(ns.fileExists("Formulas.exe","home"))rows=await get("faction-rates",
            '(()=>{const p=ns.getPlayer(),f=ns.singularity.getFactionFavor(ns.args[0]);return ns.args.slice(1).map(type=>({type,gains:ns.formulas.work.factionGains(p,type,f)}));})()',
            [faction.faction,...faction.workTypes.map(t=>String(t).toLowerCase())],["getPlayer","singularity.getFactionFavor","formulas.work.factionGains"]);
        if(!Array.isArray(rows)){
            const shareMultiplier=await get("share-power","ns.getSharePower()",[],["getSharePower"]);
            rows=estimatedFactionRows(player,faction.workTypes,shareMultiplier??1,hasSF15);
        }
        for(const candidate of rankFactionWork(player,faction.faction,rows,faction.workTypes,chooseWorkType(faction.workTypes,player.skills))){
            const rec=await tryStart(candidate);if(rec)return rec;
        }
    }
    const limit=Math.min(10000,Math.max(2000,duration*1000/2));
    const crimeRows=noCrime?[]:await get("crime-rates","ns.args.map(name=>({name,stats:ns.singularity.getCrimeStats(name),chance:ns.singularity.getCrimeChance(name)}))",CRIMES,
        ["singularity.getCrimeStats","singularity.getCrimeChance"]);
    const crimes=rankCrimeWork(player,crimeRows,limit);
    let gyms=[];
    // Gym only where the actual raid takes place: no mid-work travel, and
    // only with measured Formulas gains and a small unreserved cash budget.
    // Prefer combat training before a high-risk company; never spend to train
    // when the game cannot afford its existing strategic cash reservation.
    if(!crimePriority&&!noGym&&GYMS[city]&&ns.fileExists("Formulas.exe","home")&&combatKeys.slice(0,4).some(([s])=>n(player.skills[s])<100)){
        const gymRows=await get("gym-rates",'(()=>{const p=ns.getPlayer();return ns.args.flatMap(location=>["str","def","dex","agi"].map(stat=>({location,stat,gains:ns.formulas.work.gymGains(p,stat,location)})));})()',
            GYMS[city],["getPlayer","formulas.work.gymGains"]);
        const budget=Math.min(1e6,Math.max(0,player.money-n(ns.read("reserve.txt")))*.001);
        gyms=rankGymWork(player,gymRows,budget,180);
    }
    // Require at least 20% better XP rate to justify a paid gym versus free
    // crime. The fallback always has a chance to earn some money too.
    const all=[...crimes,...gyms.filter(g=>g.xpRate>=(crimes[0]?.xpRate??0)*1.2)].sort((a,b)=>b.xpRate-a.xpRate);
    for(const candidate of all.slice(0,3)){const rec=await tryStart(candidate);if(rec)return rec;}
    return null;
}
// Keep work across raids; only an AP-owned, same-reset job can reserve
// a continuation window. Each uninterrupted campaign is bounded to 3 minutes.
export function backgroundHolding(ns,reset,now=Date.now()){
    const rec=backgroundRecord(ns);
    return !!(rec?.owner===ns.pid&&rec.reset===reset&&rec.hardUntil>now&&
        (rec.worker&&ns.isRunning(rec.worker)||rec.keepUntil>now));
}
export function retainRaidBackground(ns,worker,reset,success,now=Date.now()){
    const rec=backgroundRecord(ns);
    if(rec?.owner!==ns.pid||rec.worker!==worker||rec.reset!==reset)return false;
    const hardUntil=rec.hardUntil??rec.start+180000,keepUntil=Math.min(hardUntil,now+(success?90000:30000));
    ns.write(BACKGROUND,JSON.stringify({...rec,worker:0,hardUntil,keepUntil}),"w");
    return keepUntil>now;
}
export function sameBackgroundWork(rec,work){
    return !!(rec?.work&&work&&rec.work.type===work.type&&signature[work.type]?.every(k=>rec.work[k]===work[k]));
}
export function forgetChangedBackground(ns,work,reset){
    const rec=backgroundRecord(ns);
    if(rec?.owner===ns.pid&&rec.reset===reset&&rec.worker===0&&!sameBackgroundWork(rec,work)){
        ns.write(BACKGROUND,"","w");return true;
    }
    return false;
}
export function backgroundNeedsChange(rec,goal){
    if(!rec?.work||!goal)return false; // no new authoritative target: keep until grace ends
    const options=goal.backgroundOptions??(goal.background?[goal.background]:goal.action==="rep"?[{faction:goal.faction,need:goal.need,workTypes:goal.workTypes}]:null);
    if(options===null)return false;
    const useful=options.filter(x=>x.need>0&&x.workTypes?.length);
    if(rec.work.type==="FACTION"){
        return !useful.some(x=>x.faction===rec.work.factionName);
    }
    return useful.length>0;
}
export function bindRaidBackground(ns,worker,reset){
    const rec=backgroundRecord(ns);if(rec?.owner===ns.pid&&rec.reset===reset&&rec.worker===0)ns.write(BACKGROUND,JSON.stringify({...rec,worker}),"w");
}
export async function clearRaidBackground(ns,{reset,query,freeRam,requiredRam,ownerOnly=false,now=Date.now(),log=()=>{}}){
    const rec=backgroundRecord(ns);if(!rec)return false;
    if(rec.reset!==reset){ns.write(BACKGROUND,"","w");return false;}
    if(rec.owner!==ns.pid&&(ownerOnly||ns.isRunning(rec.owner)))return false;
    if(rec.worker&&ns.isRunning(rec.worker))return false;
    // Do not stop a possibly manual replacement of the same crime after a
    // long absence. This record never authorizes intervention across resets.
    if(now-rec.start>(rec.owner===ns.pid?210000:180000)){ns.write(BACKGROUND,"","w");return false;}
    if(freeRam()<requiredRam(ns,"singularity.getCurrentWork","singularity.stopAction"))return false;
    try{
        const elapsed=Math.max(0,now-rec.start);
        const minCycles=(rec.work.cyclesWorked??0)+Math.max(0,Math.floor(elapsed/200-Math.max(25,elapsed/400)));
        const result=await query(ns,
            '(()=>{const target=JSON.parse(ns.args[0]),w=ns.singularity.getCurrentWork();if(!w||w.type!==target.type)return false;'+
            'const keys={FACTION:["factionName","factionWorkType"],CRIME:["crimeType"],CLASS:["location","classType"]}[target.type];'+
            'if(!keys||!keys.every(k=>w[k]===target[k])||Number.isFinite(w.cyclesWorked)&&w.cyclesWorked<ns.args[1])return false;return ns.singularity.stopAction();})()',
            "/Temp/infil-bg-stop-v2.txt",[JSON.stringify(rec.work),minCycles]);
        if(result===undefined||result===null)return false;
        ns.write(BACKGROUND,"","w");if(result)log("INFO: Released infiltration-only background work.");
        return !!result;
    }catch{return false;}
}
