// Bitburner v3.0.2 only. Pure economic/admission policy; no game rewards are created.
import { CITY, raidSafety } from './bootstrap-policy.js';
import { candidates, chooseAdaptivePlan, estimateMarket, sampleIncome } from './adaptive-policy.js';
export const NMI='Neuroreceptor Management Implant';
export const POST_RAID='/Temp/post-nmi-infiltration.txt';
export const POST_GOALS='/Temp/post-nmi-aug-goals.txt';
export const POST_FOCUS_REQUEST='/Temp/post-nmi-background-request.txt';
export const POST_TRAVEL='/Temp/post-nmi-travel.txt';
export const RAID_TRAVEL_COST=200000;
export const POST_MODE='post-nmi';
export const seedMode=mode=>mode==='bootstrap'||mode===POST_MODE;
export const isPostNmi=(mode,installed)=>mode===POST_MODE&&Array.isArray(installed)&&installed.includes(NMI);
export function readJson(ns,path){try{return JSON.parse(ns.read(path)||'null')}catch{return null}}
export function savedPostMode(ns){try{const c=readJson(ns,'autopilot.js.config.txt');return (Array.isArray(c)?Object.fromEntries(c):c)?.['infiltration-mode']===POST_MODE}catch{return false}}
export function raidLeaseValid(r,now=Date.now()){
    return !!r&&r.version===1&&['arming','active'].includes(r.phase)&&Number.isInteger(r.pid)&&r.pid>0&&Number.isFinite(r.started)&&Number.isFinite(r.until)&&r.started<=now&&r.until>now&&r.until-r.started<=90000;
}
export function raidLeaseActive(ns){return raidLeaseValid(readJson(ns,POST_RAID))}
// A viable AP attempt that timed out behind a running backdoor gets a single
// bounded inter-server yield. Current native backdoor children finish normally.
export const POST_BACKDOOR_YIELD='/Temp/post-nmi-backdoor-yield.txt';
export function backdoorPending(row,now=Date.now()){
    return !!row&&row.version===1&&row.phase==='closed'&&row.backdoorWaiting===true&&Number.isFinite(row.ended)&&row.ended<=now&&now-row.ended<45000;
}
export function backdoorYieldHold(ns,now=Date.now()){
    const row=readJson(ns,POST_RAID),receipt=readJson(ns,POST_BACKDOOR_YIELD);
    return backdoorPending(row,now)&&receipt?.epoch===row.epoch&&receipt?.nodeReset===row.nodeReset&&receipt?.started===row.started&&Number.isFinite(receipt.time)&&receipt.time<=now&&now-receipt.time<45000;
}
export function backdoorShouldYield(ns,now=Date.now()){
    const row=readJson(ns,POST_RAID),prior=readJson(ns,POST_BACKDOOR_YIELD);
    return raidLeaseValid(row,now)||(backdoorPending(row,now)&&!(prior?.epoch===row.epoch&&prior?.nodeReset===row.nodeReset&&Number.isFinite(prior.time)&&prior.time<=now&&now-prior.time<120000));
}
export function recordBackdoorYield(ns,now=Date.now()){
    const row=readJson(ns,POST_RAID);
    if(row&&(raidLeaseValid(row,now)||backdoorPending(row,now)))ns.write(POST_BACKDOOR_YIELD,JSON.stringify({epoch:row.epoch,nodeReset:row.nodeReset,started:row.started,time:now}),'w');
}
// Check the lease again inside the temporary native helper, exactly before a UI-changing call.
// The wrapper starts with ns.read(), so default helper-name inference would
// alias all commands to /Temp/ns-read.txt. Explicit caller and operation
// paths make the temporary source immutable and detectable by the UI drain.
export function guardedUiFile(caller,command){
    const op=String(command).match(/^ns\.singularity\.([A-Za-z]+)\(/)?.[1];
    if(!['wff','daemon'].includes(caller)||!op)throw Error('Unknown cooperative UI helper');
    return '/Temp/'+caller+'-singularity-'+op+'.txt';
}
export function guardedUiCommand(command){return `(()=>{let r;try{r=JSON.parse(ns.read(${JSON.stringify(POST_RAID)})||'null')}catch{};if((${raidLeaseValid.toString()})(r))return false;return (${command})})()`}
// A delayed WFF native travel attempt must recheck the relocation hold at
// execution too, not just before RAM retries. args[0] destination, args[1] epoch.
// Starting singularity work without installed Simulacrum can cancel an
// actual native Bladeburner action. Check just before the new owned work.
export function guardedWffWorkCommand(command,simulacrum=false){
    return guardedUiCommand(`(()=>{if(!${!!simulacrum}&&ns.bladeburner.inBladeburner()&&ns.bladeburner.getCurrentAction()!==null)return false;return (${command})})()`);
}
export function guardedWffTravelCommand(){
    const body=`(()=>{const readJson=${readJson.toString()},postTravelHold=${postTravelHold.toString()},row=readJson(ns,${JSON.stringify(POST_TRAVEL)});if(postTravelHold(row,ns.args[1])&&row.to!==ns.args[0])return false;return ns.singularity.travelToCity(ns.args[0])})()`;
    return guardedUiCommand(body);
}
// Cooperative daemon startup may only acquire an otherwise idle player.
 // Native backup checks run immediately before both travel and starting class.
export function guardedKickstartCommand(command){
    return guardedUiCommand(`(()=>{if(ns.singularity.getCurrentWork()!==null||ns.singularity.isBusy()||ns.singularity.isFocused()||(ns.bladeburner.inBladeburner()&&ns.bladeburner.getCurrentAction()!==null))return false;return (${command})})()`);
}
export function guardedKickstartStop(){
    return guardedUiCommand('(()=>{const w=ns.singularity.getCurrentWork();if(!w||w.type!=="CLASS"||w.location!==ns.args[0]||w.classType!==ns.args[1]||ns.singularity.isFocused())return false;return ns.singularity.stopAction()})()');
}
export function validBackgroundRequest(r,epoch,now=Date.now()){return !!r&&r.epoch===epoch&&r.goal===NMI&&Number.isFinite(r.time)&&Number.isFinite(r.until)&&r.time<=now&&r.until>now&&r.until-r.time<=90000;}
// No join during a managed lease, or while a fresh reachable NMI raid is
// requested outside Bladeburner-primary BitNodes. Never stop active BB work.
export function bladeburnerJoinDeferred(ns,epoch,node,now=Date.now()){
    const lease=readJson(ns,POST_RAID);
    return (lease?.epoch===epoch&&raidLeaseValid(lease,now))||(![6,7].includes(node)&&validBackgroundRequest(readJson(ns,POST_FOCUS_REQUEST),epoch,now));
}
// Executed in the native temporary helper immediately before attempting join,
// so AP arming or refreshing the NMI request cannot slip through a stale check.
export function guardedBladeburnerCommand(command,deferred='false'){
    return `(()=>{const readJson=${readJson.toString()},raidLeaseValid=${raidLeaseValid.toString()},validBackgroundRequest=${validBackgroundRequest.toString()},NMI=${JSON.stringify(NMI)},POST_RAID=${JSON.stringify(POST_RAID)},POST_FOCUS_REQUEST=${JSON.stringify(POST_FOCUS_REQUEST)};if((${bladeburnerJoinDeferred.toString()})(ns,ns.args[0],ns.args[1]))return (${deferred});return (${command})})()`;
}
export function guardedBladeburnerJoin(){return guardedBladeburnerCommand('ns.bladeburner.joinBladeburnerDivision()');}
// Membership alone does not occupy UI. Native actions can cause damage or
// cancel background work; even idle membership is reserved in BB-primary BNs.
export function bladeburnerRaidBlocker(status,node){
    if(!Array.isArray(status)||typeof status[0]!=='boolean'||status.length!==2)return 'native Bladeburner action query unavailable';
    if(!status[0])return null;
    if(status[1]!==null)return 'active Bladeburner '+(status[1]?.name||'action');
    if([6,7].includes(node))return 'Bladeburner-primary BitNode';
    return null;
}
// Only used for a NEW action of the explicitly tagged faction worker. It
// never changes focus or stops an already running job. This closes the first
// startup race before AP and the faction manager have emitted a raid request.
export function reachableNmiProspect(player,quote,skip,mults,relocation=null){
    if(!player?.factions?.includes('Tian Di Hui')||skip?.includes('Tian Di Hui')||!Array.isArray(quote)||quote.length!==5)return false;
    const [owned,price,required,prereqs,rep]=quote;
    if(!Array.isArray(owned)||owned.includes(NMI)||!Array.isArray(prereqs)||!prereqs.every(a=>owned.includes(a))||![price,required,rep,player.money].every(Number.isFinite))return false;
    const moneyGap=price>player.money,repGap=required>rep;
    if((!moneyGap&&!repGap)||(moneyGap&&!(mults?.InfiltrationMoney>0))||(repGap&&!(mults?.InfiltrationRep>0)))return false;
    if(safeInCity(player,[]))return true;
    if(!relocation||!travelSurplus(player,relocation.reserve)||relocation.recent)return false;
    const now=Date.now(),alt=choosePostTravel({player,installed:[],rows:[{aug:NMI,faction:'Tian Di Hui',price,required,rep,priority:true}],telemetry:null,now,epoch:0,moneyMult:mults.InfiltrationMoney,repMult:mults.InfiltrationRep,incomeRate:null,idleFallback:true},{reserve:relocation.reserve,record:null,epoch:0,nodeReset:0,now,installedNmi:false});
    return alt?.plan?.goal?.aug===NMI;
}
export function safePostWork(work,focused,busy=false){return focused===false&&((work===null&&busy===false)||['CRIME','FACTION','COMPANY','CLASS'].includes(work?.type))}
export function postTravelCooldown(row,epoch,nodeReset,now=Date.now()){
    return !!row&&row.epoch===epoch&&row.nodeReset===nodeReset&&Number.isFinite(row.time)&&row.time<=now&&now-row.time<300000;
}
export function postTravelHold(row,epoch,now=Date.now()){
    return !!row&&row.epoch===epoch&&row.success===true&&typeof row.to==='string'&&Number.isFinite(row.time)&&row.time<=now&&now-row.time<120000;
}
// Do not farm intelligence by discretionary city hops while a real raid
// cadence or a reachable NMI request has priority. All holds expire naturally.
export function deferPostIntTrip(raid,request,relocation,epoch,now=Date.now()){
    return !!(raid?.epoch===epoch&&(raidLeaseValid(raid,now)||(raid.phase==='closed'&&raid.uiReportedSuccess===true&&raid.nativeGain>0&&Number.isFinite(raid.ended)&&raid.ended<=now&&now-raid.ended<90000)))||
        validBackgroundRequest(request,epoch,now)||postTravelHold(relocation,epoch,now);
}
export function travelSurplus(player,reserve){
    return Number.isFinite(player?.money)&&Number.isFinite(reserve)&&reserve>=0&&player.money-reserve>=2*RAID_TRAVEL_COST;
}
export function safeTravelWork(work,focused,busy){
    return safePostWork(work,focused,busy)&&(work===null||['CRIME','FACTION'].includes(work?.type));
}
function safeInCity(player,installed=[],city=player.city){
    const harm=installed.includes('SoA - phyzical WKS harmonizer');
    return (CITY[city]||[]).some(([name,security,floors])=>floors<=15&&raidSafety(player,{name,security,floors},{damageMultiplier:harm?.5:1}).safe);
}
export function hasSafeLocalRaid(player,installed,moneyMult,repMult){
    return (moneyMult>0||repMult>0)&&safeInCity(player,installed);
}
// Only relocate out of a genuinely unavailable city, not to chase marginal
// improvements. Travel costs are reserved and the same game/admission math
// evaluates an alternative; an anticipated market wait alone never relocates.
export function choosePostTravel(args,{reserve,record,epoch,nodeReset,now,installedNmi}){
    if(!travelSurplus(args.player,reserve)||postTravelCooldown(record,epoch,nodeReset,now)||hasSafeLocalRaid(args.player,args.installed,args.moneyMult,args.repMult))return null;
    const plans=[];
    for(const city of Object.keys(CITY)){
        if(city===args.player.city)continue;
        const player={...args.player,city,money:args.player.money-RAID_TRAVEL_COST};
        const planArgs={...args,player};
        const nmi=!installedNmi&&postPlan({...planArgs,rows:args.rows.filter(r=>r.aug===NMI&&r.faction==='Tian Di Hui'),idleFallback:false});
        const plan=nmi?.goal?.aug===NMI?nmi:postPlan(planArgs);
        if(plan.action!=='run'||!(plan.expected>0))continue;
        const harm=args.installed.includes('SoA - phyzical WKS harmonizer');
        const cash=candidates({city,skills:player.skills,multiplier:args.moneyMult*(harm?1.5:1),mode:'money',maxFloors:15}).find(x=>x.name===plan.target.name);
        // Rep is not assigned an invented dollar value: require the actual
        // alternative cash quote of the same target to cover twice the fare.
        const cashQuote=cash&&cash.gross*(plan.expected/plan.target.gross);
        if(!(cashQuote>=2*RAID_TRAVEL_COST))continue;
        plans.push({city,plan,cashQuote});
    }
    plans.sort((a,b)=>Number(b.plan.goal?.aug===NMI)-Number(a.plan.goal?.aug===NMI)||Number(!!b.plan.goal)-Number(!!a.plan.goal)||(a.plan.eta??Infinity)-(b.plan.eta??Infinity)||b.plan.score-a.plan.score);
    return plans[0]||null;
}
export function uiSensitiveTool(path){return /(?:^|\/)(?:casino|ascend|work-for-factions|faction-manager|backdoor-all-servers(?:\.js\.backdoor-one)?|bladeburner|stanek|graft(?:ing)?|direct-infil|infiltrator|autoinfil)(?:\.js)?$/i.test(String(path))}
export function classifyPostBlockers(running,{daemonMature=false,bladeburnerInactive=false,bladeburnerIdle=false}={}){
    const hard=[],soft=[];
    if(!Array.isArray(running))return {hard:['unavailable process list'],soft};
    for(const p of running){const f=String(p.filename??''),args=p.args??[];
        if(/(?:^|\/)daemon\.js$/i.test(f)){if(!daemonMature||!args.includes('--post-nmi-ui-cooperative'))hard.push(f);continue;}
        if(/(?:^|\/)work-for-factions\.js$/i.test(f)){if(!args.includes('--post-nmi-ui-cooperative'))hard.push(f);continue;}
        if(/(?:^|\/)bladeburner\.js$/i.test(f)&&(bladeburnerInactive||bladeburnerIdle)&&args.includes('--post-nmi-ui-cooperative'))continue;
        if(/(?:^|\/)(?:faction-manager|backdoor-all-servers(?:\.js\.backdoor-one)?)(?:\.js)?$/i.test(f)&&!args.includes('--purchase')){soft.push(f);continue;}
        if(uiSensitiveTool(f))hard.push(f);
        else if(/(?:^|\/)Temp\//i.test(f)&&/bladeburner-guarded-(?:start|switch|join)/i.test(f))soft.push(f);
        else if(/(?:^|\/)Temp\//i.test(f)&&/singularity.*(?:workForFaction|workForCompany|commitCrime|travelToCity|gymWorkout|universityCourse|installBackdoor|connect|stopAction|setFocus)/i.test(f))soft.push(f);
    }return {hard,soft};
}
export function freshGoals(snapshot,epoch,now,factions,skip=[]){
    if(!snapshot||snapshot.epoch!==epoch||!Number.isFinite(snapshot.time)||now-snapshot.time<0||now-snapshot.time>120000||!Array.isArray(snapshot.rows))return [];
    return snapshot.rows.filter(r=>typeof r.aug==='string'&&r.aug!=='NeuroFlux Governor'&&factions.includes(r.faction)&&!skip.includes(r.faction)&&Number.isFinite(r.price)&&r.price>=0&&Number.isFinite(r.required)&&r.required>=0&&Number.isFinite(r.rep)&&r.rep>=0);
}
export function postPlan({player,installed,rows,telemetry,now,epoch,moneyMult,repMult,incomeRate,idleFallback=false}){
    const harmonizer=installed.includes('SoA - phyzical WKS harmonizer');
    const market=estimateMarket(telemetry,now,epoch);
    const list=(mode,mult)=>candidates({city:player.city,skills:player.skills,multiplier:mult,mode,maxFloors:15})
        .map(t=>({...t,safety:raidSafety(player,t,{damageMultiplier:harmonizer?.5:1})})).filter(t=>t.safety.safe);
    const cash=list('money',moneyMult*(harmonizer?1.5:1)),rep=list('rep',repMult*(harmonizer?1.2:1));
    const choose=(targets,mode,remaining=Infinity,minCash=1,minIncomeFraction=0)=>chooseAdaptivePlan({targets,marketFloors:market.floors,currentWork:null,mode,idleSeconds:65,incomeRate:incomeRate??0,remainingReputation:remaining,minCash,minIncomeFraction});
    const cashPlan=choose(cash,'money');
    const feasible=p=>p&&['run','wait'].includes(p.action)&&p.expected>0;
    const candidatesForGoals=[];
    for(const row of rows){
        const moneyGap=Math.max(0,row.price-player.money),repGap=Math.max(0,row.required-row.rep);
        if(!moneyGap&&!repGap)continue;
        const rp=repGap>0?choose(rep,'rep',repGap):null;
        if(repGap&&!feasible(rp))continue;
        const repTime=repGap?rp.wait+Math.ceil(repGap/rp.expected)*rp.target.optimal.period:0;
        const projectedMoneyGap=Math.max(0,moneyGap-(incomeRate??0)*repTime);
        if(projectedMoneyGap&&!feasible(cashPlan))continue;
        // If existing income naturally covers an isolated monetary gap before
        // one raid would finish, simply let that productive work continue.
        if(!repGap&&moneyGap&&incomeRate>0&&moneyGap/incomeRate<=cashPlan.wait+cashPlan.target.duration)continue;
        const cashTime=projectedMoneyGap?cashPlan.wait+Math.ceil(projectedMoneyGap/cashPlan.expected)*cashPlan.target.optimal.period:0;
        const eta=repTime+cashTime;
        // Estimate time-to-ready, not an arbitrary cash/rep conversion. If background income covers cash while trading rep, trade first.
        const mode=repGap&&(!projectedMoneyGap||repTime>=cashTime)?'rep':'money';
        const plan=mode==='rep'?rp:cashPlan;
        if(feasible(plan))candidatesForGoals.push({row,mode,plan,eta,repGap,moneyGap});
    }
    candidatesForGoals.sort((a,b)=>Number(!!b.row.priority&&b.eta<=480)-Number(!!a.row.priority&&a.eta<=480)||a.eta-b.eta||a.row.price-b.row.price);
    const picked=candidatesForGoals[0];
    if(picked){const {row,mode,plan,eta,repGap,moneyGap}=picked;return {...plan,mode,goal:row,eta,minReward:Math.max(1,Math.floor(Math.min(mode==='rep'?repGap:moneyGap,plan.expected*.75))),market};}
    // Confirmed idle UI can earn any positive cash without interrupting background income.
    if(idleFallback)return feasible(cashPlan)?{...cashPlan,mode:"money",goal:null,minReward:Math.max(1,Math.floor(cashPlan.expected*.75)),market}:{...cashPlan,market};
    // Otherwise retain the original measured-income significance threshold.
    if(!Number.isFinite(incomeRate)||incomeRate<0)return {action:'defer',reason:'collecting passive income'};
    const fallback=choose(cash,'money',Infinity,1e6,.2);
    if(!feasible(fallback))return {...fallback,market};
    return {...fallback,mode:'money',goal:null,minReward:Math.max(1e6,Math.ceil(incomeRate*.2*fallback.target.duration)),market};
}
export { sampleIncome };
