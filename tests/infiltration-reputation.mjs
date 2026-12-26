import { countdownWindow,fitsCountdown,planCountdownRaid } from "../Infil/countdown-policy.js";
import { BACKGROUND,backgroundFaction,backgroundOptions,backgroundRecord,beginRaidBackground,bindRaidBackground,clearRaidBackground,retainRaidBackground,backgroundHolding,sameBackgroundWork,forgetChangedBackground,backgroundNeedsChange } from "../Infil/background-work.js";
import { raidSafety,sampleRaidTraining } from "../Infil/bootstrap-policy.js";
import { installThresholds,readyToInstall,validInstallSnapshot,measureInstallIncome,raidChoices,planNextInstall,raidCompanyKey,markRejectedCompany,companyRejected,companySpecificRaidFailure,gameplayRaidFailure,forecastTraining } from "../Infil/install-eta-policy.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NMI,PRIORITY_AUGS,AUG_RESERVE,managedMode,readAugReserve,chooseAugGoal,extraAugTargets,chooseRaid,isManagedFactionWorker,inactiveBladeburner,safeBackgroundWork,selectFactionWorkType,extendNmiPriority } from "../Infil/reputation-policy.js";
import { estimateMarket } from "../Infil/adaptive-policy.js";
import { LEASE,TELEMETRY,readLease,releaseLease,incompatibleController,classifyRaidBlockers } from "../Infil/ui-lease.js";
import { previewRep,runSession } from "../Infil/direct-infil.js";
const skill={hacking:359,strength:24,defense:24,dexterity:24,agility:24,charisma:150,intelligence:1137};
const player={city:"New Tokyo",money:705e6,skills:skill,factions:["Slum Snakes","Tian Di Hui","CyberSec"]};
const base={owned:[],installed:[],providers:{"Slum Snakes":[NMI],"Tian Di Hui":[NMI],"CyberSec":["BitWire"]},
    priority:PRIORITY_AUGS,prices:{[NMI]:550e6,BitWire:1e7},requirements:{[NMI]:75000,BitWire:1500},
    prereqs:{[NMI]:[],BitWire:[]},reps:{"Slum Snakes":4.14,"Tian Di Hui":1874,"CyberSec":100},
    workTypes:{"Slum Snakes":[],"Tian Di Hui":["Hacking"],"CyberSec":["Hacking"]},money:player.money};
let goal=chooseAugGoal(base);
assert.equal(goal.faction,"Tian Di Hui");
const success={completed:1,error:null,reward:"rep",faction:"Tian Di Hui",rep:1200};
assert.equal(extendNmiPriority(1200000,3600000,1140000,goal,success),1440000);
assert.equal(extendNmiPriority(3500000,3600000,3490000,goal,success),3600000);
assert.equal(extendNmiPriority(1200000,3600000,1140000,goal,{...success,faction:"CyberSec"}),1200000);assert.equal(goal.need,73126);assert.equal(goal.action,"rep");
const raid=chooseRaid({player,goal,marketFloors:0,repMultiplier:1,moneyMultiplier:1});
assert.ok(raid.target.difficulty<=3.35);assert.equal(raid.city,"Volhaven");assert.equal(raid.target.name,"CompuTek");
assert.equal(raid.travelCost,200000,"cross-city selection preserves travel cost");
assert.equal(chooseRaid({player,goal,marketFloors:0,repMultiplier:1,moneyMultiplier:1,stayInCity:true}).city,"New Tokyo");
assert.equal(selectFactionWorkType(["Hacking","Security"],skill),"hacking");
assert.equal(chooseAugGoal({...base,reps:{...base.reps,"Tian Di Hui":75000}}).action,"buy");
assert.equal(chooseAugGoal({...base,reps:{...base.reps,"Tian Di Hui":75000},money:1e6}).action,"money");
assert.equal(chooseAugGoal({...base,owned:[NMI]}).action,"install");
assert.equal(chooseAugGoal({...base,owned:[NMI],installed:[NMI]}).aug,"BitWire");
assert.equal(chooseAugGoal({...base,owned:[NMI],installed:[NMI],money:1}),null);
assert.deepEqual(extraAugTargets({...base,names:["BitWire"],stats:{BitWire:{hacking:1.05}}}),["BitWire"]);
assert.deepEqual(extraAugTargets({...base,names:["BitWire"],stats:{BitWire:{crime_success:1.05}}}),[]);
assert.equal(chooseAugGoal({...base,skip:["Tian Di Hui"]}),null);
assert.equal(chooseAugGoal({...base,prereqs:{[NMI]:["Prereq"]}}),null);
assert.equal(chooseRaid({player,goal,marketFloors:Infinity,repMultiplier:1,moneyMultiplier:1}),null);
assert.equal(previewRep({querySelectorAll:()=>[{textContent:"Reputation: 4.491k"}]}),4491);
assert.equal(previewRep({querySelectorAll:()=>[{textContent:"Reputation: 4,491.3"}]}),4491.3);
assert.equal(previewRep({querySelectorAll:()=>[]}),null);
const ap=readFileSync(new URL("../autopilot.js",import.meta.url),"utf8");
const fn=name=>{let at=ap.indexOf("function "+name+"(");return ap.slice(ap.lastIndexOf("\n",at)+1,ap.indexOf("\n    }",at)+6);};
function fixture({work={type:"CRIME",crimeType:"Homicide"},factionRep=1874,owned=[],money=705e6,node=2,managed=true,
    liveBB=false,mode="reputation",stockHold=false,travel=true,launch=true,factions=player.factions,installed=[],price=550e6,ordinaryReserved=0,daemonAge=999000,transient=false,crimeFocus=false,curatedOnly=true,cyberRep=100,etaSnapshot=null,raceLease=false,killCountdownFails=false}={}){
    let now=1e6,alive=true,actions=[],disk=new Map(),normalPasses=0;
    const p={...player,money,factions};
    let processes=[{filename:"daemon/daemon.js",args:["--infiltration-ui-lease"],pid:2},
        {filename:"stocks/stockmaster.js",args:[],pid:3},{filename:"hacking/hwgw-manager.js",args:[],pid:4},
        {filename:"work-for-factions.js",args:managed?["--infiltration-managed",...(crimeFocus?["--crime-focus"]:[])]:[],pid:5},
        {filename:"bladeburner/bladeburner.js",args:[],pid:6}];
    if(transient)processes.push({filename:"Tasks/backdoor-all-servers.js",args:[],pid:7});
    if(ordinaryReserved)disk.set("reserve.txt",String(ordinaryReserved));
    if(etaSnapshot)disk.set("/Temp/affordable-augs.txt",JSON.stringify({
        total_aug_cost:ordinaryReserved,total_rep_cost:0,
        purchased_augs:owned.slice(),affordable_augs:[],affordable_count_ex_nf:0,affordable_count_nf:0,
        awaiting_install_count_ex_nf:0,awaiting_install_count_nf:0,
        infiltration_eta:{version:1,time:now,reset:0,priceMultiplier:1.9,augs:[{name:"BitWire",providers:["CyberSec"]}],
            priorities:[],factions:{CyberSec:{donationRate:0}},nf:[],...etaSnapshot}
    }));
    const ns={pid:1,fileExists:()=>false,read:k=>disk.get(k)||"",write:(k,v)=>{if(k===BACKGROUND&&v){let r=JSON.parse(v);if(r.start>now+86400000){r.start=now;r.hardUntil=now+180000;r.keepUntil=now+90000;}v=JSON.stringify(r);}disk.set(k,v);},sleep:async n=>{now+=n;},getServerMaxRam:()=>1024,isRunning:n=>n===1||n===8&&alive||processes.some(p=>p.pid===n),getScriptName:()=>"autopilot.js"};
    const singularity={getOwnedAugmentations:()=>owned,getAugmentationsFromFaction:f=>base.providers[f],
        getAugmentationPrice:a=>a===NMI?price:base.prices[a],getAugmentationRepReq:a=>base.requirements[a],
        getAugmentationPrereq:a=>base.prereqs[a],getAugmentationStats:a=>({hacking:1.05}),getFactionRep:f=>f==="Tian Di Hui"?factionRep:f==="CyberSec"?cyberRep:base.reps[f],
        getFactionWorkTypes:f=>base.workTypes[f],getCurrentWork:()=>work,
        getCrimeStats:c=>({time:c==="Homicide"?3000:2000,strength_exp:c==="Homicide"?8:1,defense_exp:c==="Homicide"?8:1,money:1e3}),getCrimeChance:()=>.5,commitCrime:(c,focus)=>{assert.equal(focus,false);actions.push(["crime-background",c]);work={type:"CRIME",crimeType:c,cyclesWorked:0};return 3000;},stopAction:()=>{actions.push(["stop-background"]);work=null;return true;},workForFaction:(f,t,focus)=>{assert.equal(focus,false);actions.push(["background",f,t]);work={type:"FACTION",factionName:f,factionWorkType:t,cyclesWorked:0};return true;},purchaseAugmentation:(f,a)=>{
            actions.push(["purchase",f,a]);if(factionRep>=75000&&money>=price){owned.push(a);return true;}return false;},
        travelToCity:city=>{actions.push(["travel",city]);if(travel)p.city=city;return travel}};
    const ctx={BACKGROUND,backgroundFaction,backgroundOptions,backgroundRecord,beginRaidBackground,bindRaidBackground,clearRaidBackground:(ns,opt)=>clearRaidBackground(ns,{...opt,now}),retainRaidBackground,backgroundHolding,sameBackgroundWork,forgetChangedBackground,backgroundNeedsChange,ns,player:p,NMI,chooseAugGoal,extraAugTargets,chooseRaid,estimateMarket,safeBackgroundWork,isManagedFactionWorker,inactiveBladeburner,
        AUG_RESERVE,LEASE,TELEMETRY,readLease,releaseLease,incompatibleController,classifyRaidBlockers,countdownWindow,fitsCountdown,planCountdownRaid,installThresholds,readyToInstall,validInstallSnapshot,measureInstallIncome,raidChoices,planNextInstall,raidCompanyKey,markRejectedCompany,companyRejected,companySpecificRaidFailure,gameplayRaidFailure,forecastTraining,raidSafety,sampleRaidTraining,Date:{now:()=>now},managedMode,selectFactionWorkType,extendNmiPriority,
        options:{"infiltration-mode":mode,"infiltration-curated-only":curatedOnly,"infiltration-priority-augs":PRIORITY_AUGS,"skip-factions":[],"install-at-aug-count":1,"install-at-aug-plus-nf-count":1,"install-for-augs":[]},
        ranCasino:true,playerInGang:false,rushGang:crimeFocus,dictOwnedSourceFiles:{},resetInfo:{currentNode:node,lastAugReset:0},unlockedSFs:{4:3,7:1},reservingMoneyForDaedalus:false,
        prioritizeHackForWd:false,prioritizeHackForDaedalus:false,installedAugmentations:installed,daemonStartTime:1e6-daemonAge,
        reservedPurchase:ordinaryReserved,installCountdown:ordinaryReserved?1e6+300000:0,installCountdownResets:0,bitNodeMults:{InfiltrationRep:1,InfiltrationMoney:1},
        getNsDataThroughFile:(ns,cmd,file,args=[])=>{
            if(raceLease&&cmd.includes("getFactionWorkTypes")){disk.set(LEASE,JSON.stringify({pid:8,manual:true,until:now+120000}));raceLease=false;}
            return new Function("ns","return "+cmd)({args,singularity,bladeburner:{inBladeburner:()=>liveBB},kill:pid=>{actions.push(["stop-countdown",pid]);if(pid===8&&!killCountdownFails)alive=false;return !killCountdownFails;}});
        },
        getFactionManagerOutput:()=>JSON.parse(disk.get("/Temp/affordable-augs.txt")||"null"),getPlayerMoneySources:()=>({sinceInstall:{}}),getRunningScripts:()=>processes,shouldDelayInstall:()=>stockHold,findScriptHelper:()=>null,
        killScript:async(ns,file,all,proc)=>{actions.push(["pause",proc.pid]);processes=processes.filter(p=>p.pid!==proc.pid);return true;},
        getScriptRamSafe:()=>1.6,getFreeHomeRam:()=>100,helperRam:()=>3,
        launchScriptHelper:(ns,file,args)=>{actions.push(["launch",file,args]);alive=launch;return launch?8:0;},log:()=>{},log_once:()=>{},
        ensureInfiltrationHeadroom:()=>false,getPlayerInfo:()=>p,updateCachedData:()=>{},getStocksValue:()=>0,maybeDoCasino:()=>false,tryAdaptiveInfiltration:()=>{actions.push(["adaptive-cash"]);return false;},
        manageReservedMoney:()=>{},checkOnDaedalusStatus:()=>{},checkIfBnIsComplete:()=>{},maybeAcceptStaneksGift:()=>{},maybeInstallAugmentations:()=>actions.push(["ordinary-reset"]),
        shouldWeKeepRunning:()=>true};
    const code='const rejectedInstallCompanies=new Map();let countdownRaidFixedDeadline=0,adaptiveRaidIntent=null,raidRiskUntil=0,raidRiskFloors=15,raidTrainingSample=null,nextBackgroundCheck=0,backgroundRelinquishUntil=0,installIncomeSample=null,etaDataMissingSince=0,repNextCheck=0,priorityHoldUntil=0,priorityGoal=null,priorityCashFallback=false,priorityHoldStarted=false,managedWorkKey=null,seedInfilPid=0,lastScriptsCheck=0,nmiCampaignUntil=0,nmiCampaignRetry=0,nmiRaidPid=0,nmiDrainUntil=0,nmiPriorityUntil=0,nmiPriorityRetry=0,nmiPriorityMaxUntil=0,adaptiveNextCheck=0,seedRetry=0;'+
        fn("nmiCampaignActive")+fn("endNmiCampaign")+fn("nextInstallInfiltrationGoal")+fn("tryPriorityInfiltration")+fn("mainLoop")+
        ';return {api:()=>tryPriorityInfiltration(ns,player),loop:()=>mainLoop(ns),active:()=>nmiCampaignActive(ns),reserve:()=>reservedPurchase,priorityHold:()=>priorityHoldUntil};';
    // Represent the actual normal AP launch gate: no worker relaunch while AP
    // owns the NMI campaign lease, but ordinary background controllers run.
    assert.ok(ap.includes("!seedActive && !nmiCampaignActive(ns) && (4 in unlockedSFs)"));
    let api;
    ctx.checkOnRunningScripts=()=>{
        normalPasses++;
        if(!api.active()&&!backgroundHolding(ns,0,now)&&!processes.some(p=>p.pid===5)) {
            actions.push(["resume",5]);processes.push({filename:"work-for-factions.js",args:["--infiltration-managed"],pid:5});
        }
    };
    api=new Function(...Object.keys(ctx),code)(...Object.values(ctx));
    return {...api,ns,disk,actions,get normalPasses(){return normalPasses},
        advance:()=>{now+=10000;alive=false;releaseLease(ns,8);},
        finish:({success=true,elapsed=45000,demand=1,floors=15,repGain=4491,error="failure",reward="rep",faction="Tian Di Hui",cash=1000000}={})=>{
            now+=elapsed;alive=false;if(work&&Number.isFinite(work.cyclesWorked))work.cyclesWorked+=Math.floor(elapsed/200);
            if(success)factionRep+=repGain;
            disk.set(TELEMETRY,JSON.stringify({pid:8,completed:success?1:0,error:success?null:error,reward,faction,cash,rep:repGain,demand,floors,start:now-elapsed,ended:now}));
        },
        tick:(n)=>{now+=n;if(work&&Number.isFinite(work.cyclesWorked))work.cyclesWorked+=Math.floor(n/200);}, setWork:w=>work=w,finishTransient:()=>{processes=processes.filter(p=>p.pid!==7)},get worker(){return processes}};
}
let f=fixture();assert.equal(await f.api(),true);
assert.deepEqual(f.actions.filter(a=>a[0]==="pause").map(a=>a[1]),[5,6]);
assert.ok(f.worker.some(p=>p.pid===3)&&f.worker.some(p=>p.pid===4));
assert.deepEqual(f.actions.find(a=>a[0]==="travel"),["travel","Volhaven"]);
assert.deepEqual(f.actions.find(a=>a[0]==="background"),["background","Tian Di Hui","hacking"]);
let args=f.actions.find(a=>a[0]==="launch")[2];
assert.equal(args[args.indexOf("--faction")+1],"Tian Di Hui");assert.equal(args[args.indexOf("--reward")+1],"rep");
assert.equal(readAugReserve(f.ns,1e6),550e6);
assert.equal(JSON.parse(f.disk.get(LEASE)).pid,8);
f=fixture({factionRep:75000,owned:[]});assert.equal(await f.api(),true);
assert.deepEqual(f.actions[0],["purchase","Tian Di Hui",NMI]);f.advance();assert.equal(await f.api(),true);
assert.equal(f.actions[1][1],"ascend.js");
for(const opt of [{work:{type:"GRAFTING"}},{managed:false},{liveBB:true},{node:8},{travel:false},{launch:false}]){
    const t=fixture(opt);assert.equal(await t.api(),false,JSON.stringify(opt));assert.ok(!t.disk.get(LEASE));}
f=fixture({owned:[NMI],stockHold:true});assert.equal(await f.api(),false);
f=fixture({factionRep:76000,money:1e6});assert.equal(await f.api(),true);args=f.actions.find(a=>a[0]==="launch")[2];assert.equal(args[args.indexOf("--reward")+1],"money");
// Reproduce the user's observed BN2 state without their private save:
// ordinary reset has reserved a larger batch, daemon is still warming up,
// Tian Di Hui has already earned substantial rep, and cash can buy NMI.
let stuck=fixture({factionRep:46557,price:1045e6,money:1179e6,ordinaryReserved:6096e6,daemonAge:51000});
assert.equal(await stuck.api(),false);
assert.equal(stuck.reserve(),0,"NMI must cancel competing ordinary reset reservation");
assert.equal(stuck.disk.get("reserve.txt"),1045e6);
assert.ok(stuck.priorityHold()>1e6);
assert.equal(JSON.parse(stuck.disk.get("/Temp/infiltration-status.txt")).reason,"incompatible UI controller");
await stuck.loop();assert.ok(!stuck.actions.some(a=>a[0]==="ordinary-reset"),"must suppress normal reset while daemon warms up");
stuck.tick(12000);
assert.equal(await stuck.api(),true);
assert.equal(JSON.parse(stuck.disk.get("/Temp/infiltration-status.txt")).reason,"raid launched");
// Periodic UI blocker must be drained *after* obtaining a lease. Neither a
// manual controller nor a new backdoor task may seize control meanwhile.
let draining=fixture({transient:true});
assert.equal(await draining.api(),false);assert.equal(draining.active(),true);
assert.equal(JSON.parse(draining.disk.get("/Temp/infiltration-status.txt")).reason,"draining existing UI tasks");
assert.equal(JSON.parse(draining.disk.get(LEASE)).pid,1);
draining.finishTransient();draining.tick(5000);assert.equal(await draining.api(),true);
assert.equal(JSON.parse(draining.disk.get(LEASE)).pid,8);
// Post-NMI gang rush must not inhibit opportunistic adaptive cash raids.
let gangRush=fixture({mode:"adaptive",owned:[NMI],installed:[NMI],crimeFocus:true});
await gangRush.loop();
assert.equal(JSON.parse(gangRush.disk.get("/Temp/infiltration-status.txt")).cashFallback,true);
assert.ok(gangRush.actions.some(a=>a[0]==="adaptive-cash"));
assert.ok(!gangRush.actions.some(a=>a[0]==="background"));
await gangRush.loop();
assert.equal(gangRush.actions.filter(a=>a[0]==="adaptive-cash").length,2,"fallback persists during rep polling interval");
let regularRep=fixture({mode:"adaptive",owned:[NMI],installed:[NMI]});
await regularRep.loop();
assert.ok(!regularRep.actions.some(a=>a[0]==="adaptive-cash"),"ordinary reachable reputation goal retains priority");
// The actual post-NMI ETA scheduler uses manager data (not the curated list).
let etaRep=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI],etaSnapshot:{}});
assert.equal(await etaRep.api(),false);
assert.match(JSON.parse(etaRep.disk.get("/Temp/infiltration-status.txt")).reason,/collecting passive/);
etaRep.tick(11000);
assert.equal(await etaRep.api(),true);
assert.equal(etaRep.actions.find(a=>a[0]==="launch")[2].includes("rep"),true);
assert.equal(JSON.parse(etaRep.disk.get("/Temp/infiltration-install-eta.txt")).decision.action,"rep");
const rejectedName=JSON.parse(etaRep.disk.get("/Temp/infiltration-status.txt")).goal.raid.company;
etaRep.finish({success:false,error:"Current infiltration reward is below the required minimum"});await etaRep.loop();
let rejected=JSON.parse(etaRep.disk.get("/Temp/infiltration-install-rejected.txt"));
assert.equal(rejected[0].name,rejectedName);
assert.equal(rejected[0].streak,1);

const etaCash=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI],etaSnapshot:{},money:1e6,cyberRep:1500,crimeFocus:true});
assert.equal(await etaCash.api(),false);
etaCash.tick(11000);
assert.equal(await etaCash.api(),true,"money raid should advance real cash bottleneck despite gang-rush crime");
assert.equal(etaCash.actions.find(a=>a[0]==="launch")[2].includes("money"),true);
assert.equal(JSON.parse(etaCash.disk.get("/Temp/infiltration-install-eta.txt")).decision.action,"money");
// Production controller integration: an idle post-NMI rep raid starts
// useful background faction work, then stops only that owned temporary job.
const idleRep=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI],etaSnapshot:{},work:null});
assert.equal(await idleRep.api(),false);idleRep.tick(11000);assert.equal(await idleRep.api(),true);
assert.ok(idleRep.actions.some(a=>a[0]==="background"&&a[1]==="CyberSec"));
let idleClaim=JSON.parse(idleRep.disk.get(BACKGROUND));assert.equal(idleClaim.worker,8);assert.equal(idleClaim.work.type,"FACTION");
idleRep.finish({faction:"CyberSec",floors:5,elapsed:10000});await idleRep.loop();
assert.ok(!idleRep.actions.some(a=>a[0]==="stop-background"),"successful raid keeps current job");
assert.equal(JSON.parse(idleRep.disk.get(BACKGROUND)).worker,0);
assert.ok(!idleRep.actions.some(a=>a[0]==="resume"),"faction controller does not restart during retained work");
idleRep.tick(7000);
assert.equal(await idleRep.api(),true);
assert.equal(idleRep.actions.filter(a=>a[0]==="background").length,1,"same faction work wasn't restarted");
assert.equal(JSON.parse(idleRep.disk.get(BACKGROUND)).worker,8);
const idleCash=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI],etaSnapshot:{},money:1e6,cyberRep:1500,crimeFocus:true,work:null});
assert.equal(await idleCash.api(),false);idleCash.tick(11000);assert.equal(await idleCash.api(),true);
assert.ok(idleCash.actions.some(a=>a[0]==="crime-background"&&a[1]==="Homicide"));
idleCash.finish({success:false,error:"Missed guard distraction window",reward:"money"});await idleCash.loop();
assert.ok(!idleCash.actions.some(a=>a[0]==="stop-background"),"short recovery window retains useful training");
idleCash.tick(31000);await idleCash.loop();
assert.ok(idleCash.actions.some(a=>a[0]==="stop-background"));assert.equal(idleCash.disk.get(BACKGROUND),"");
const unchangedWork=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI],etaSnapshot:{},work:{type:"CRIME",crimeType:"Mug"}});
await unchangedWork.api();unchangedWork.tick(11000);assert.equal(await unchangedWork.api(),true);
assert.ok(!unchangedWork.disk.get(BACKGROUND));unchangedWork.finish({faction:"CyberSec"});await unchangedWork.loop();
assert.ok(!unchangedWork.actions.some(a=>a[0]==="stop-background"));
const failedLaunch=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI],etaSnapshot:{},work:null,launch:false});
await failedLaunch.api();failedLaunch.tick(11000);assert.equal(await failedLaunch.api(),false);
assert.ok(failedLaunch.actions.some(a=>a[0]==="stop-background"));assert.equal(failedLaunch.disk.get(BACKGROUND),"");
const etaReady=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI],etaSnapshot:{},cyberRep:1500});
const readyFm=JSON.parse(etaReady.disk.get("/Temp/affordable-augs.txt"));readyFm.affordable_augs=["BitWire"];readyFm.affordable_count_ex_nf=1;
etaReady.disk.set("/Temp/affordable-augs.txt",JSON.stringify(readyFm));
await etaReady.loop();
assert.match(JSON.parse(etaReady.disk.get("/Temp/infiltration-status.txt")).reason,/already affordable/);
assert.ok(etaReady.actions.some(a=>a[0]==="ordinary-reset"),"ordinary installer keeps its turn");
assert.ok(!etaReady.actions.some(a=>a[0]==="launch"||a[0]==="adaptive-cash"));
// Countdown bonus raid: original purchase is reserved, only current-city
// productive raid is allowed, and a stalled worker cannot overrun the cutoff.
const bonus=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI],etaSnapshot:{},ordinaryReserved:20000000,cyberRep:1450});
const bonusFm=JSON.parse(bonus.disk.get("/Temp/affordable-augs.txt"));bonusFm.affordable_augs=["Reserved Aug"];bonusFm.affordable_count_ex_nf=1;
bonus.disk.set("/Temp/affordable-augs.txt",JSON.stringify(bonusFm));
assert.equal(await bonus.api(),false);bonus.tick(11000);
assert.equal(await bonus.api(),true);
assert.equal(JSON.parse(bonus.disk.get("/Temp/infiltration-status.txt")).goal.countdown,true);
assert.ok(!bonus.actions.some(a=>a[0]==="travel"||a[0]==="background"),"countdown raids avoid spending on travel or new work");
bonus.tick(245000);await bonus.loop();
assert.ok(bonus.actions.some(a=>a[0]==="stop-countdown"&&a[1]===8),"stall canceled at final window");
assert.ok(bonus.actions.some(a=>a[0]==="ordinary-reset"),"ordinary installer keeps its turn");
assert.equal(JSON.parse(bonus.disk.get("/Temp/infiltration-install-window.txt")).deadline,1300000);
const stubborn=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI],etaSnapshot:{},ordinaryReserved:20000000,cyberRep:1450,killCountdownFails:true});
stubborn.disk.set("/Temp/affordable-augs.txt",JSON.stringify(bonusFm));
assert.equal(await stubborn.api(),false);stubborn.tick(11000);assert.equal(await stubborn.api(),true);
stubborn.tick(245000);await stubborn.loop();assert.ok(!stubborn.actions.some(a=>a[0]==="ordinary-reset"));
stubborn.tick(45000);await stubborn.loop();assert.ok(stubborn.actions.some(a=>a[0]==="ordinary-reset"),"failed worker cancellation cannot block due reset");
const race=fixture({raceLease:true});
assert.equal(await race.api(),false);
assert.equal(JSON.parse(race.disk.get(LEASE)).manual,true);
assert.equal(JSON.parse(race.disk.get(LEASE)).pid,8);
assert.ok(!race.actions.some(a=>a[0]==="launch"),"racing manual lease preserved during awaited AP planning");
const manual=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI],etaSnapshot:{},ordinaryReserved:20000000});
manual.disk.set(LEASE,JSON.stringify({pid:8,manual:true,until:1100000}));
await manual.loop();assert.equal(manual.actions.length,0,"manual lease prevents AP UI work");
manual.tick(300000);manual.disk.set(LEASE,JSON.stringify({pid:8,manual:true,until:1400000}));
await manual.loop();assert.ok(manual.actions.some(a=>a[0]==="ordinary-reset"),"due ordinary reset not blocked indefinitely by manual lease");
const etaStale=fixture({mode:"adaptive",curatedOnly:false,owned:[NMI],installed:[NMI]});
await etaStale.loop();
assert.match(JSON.parse(etaStale.disk.get("/Temp/infiltration-status.txt")).reason,/waiting for current/);
assert.ok(!etaStale.actions.some(a=>a[0]==="adaptive-cash"));
etaStale.tick(121000);await etaStale.loop();
assert.ok(etaStale.actions.some(a=>a[0]==="adaptive-cash"),"stale data may eventually fall back to bounded opportunistic cash");
// Reproduce a late-floor real minigame fault. Release UI, block the
// failed company for both rewards, then re-plan after 15s with shorter raids.
let failedGuard=fixture();assert.equal(await failedGuard.api(),true);
const failedCompany=failedGuard.actions.find(a=>a[0]==="launch")[2][failedGuard.actions.find(a=>a[0]==="launch")[2].indexOf("--company")+1];
failedGuard.finish({success:false,error:"Missed guard distraction window",elapsed:45000});
await failedGuard.loop();
const rejectedGuard=JSON.parse(failedGuard.disk.get("/Temp/infiltration-install-rejected.txt"));
assert.equal(rejectedGuard.length,2);assert.ok(rejectedGuard.every(x=>x.name===failedCompany));
assert.deepEqual(new Set(rejectedGuard.map(x=>x.reward)),new Set(["rep","money"]));
assert.equal(JSON.parse(failedGuard.disk.get("/Temp/infiltration-install-last-failure.txt")).raidRiskFloors,10);
assert.equal(await failedGuard.api(),false);
failedGuard.tick(16000);
assert.equal(await failedGuard.api(),true);
const alternate=JSON.parse(failedGuard.disk.get("/Temp/infiltration-status.txt")).plan;
assert.notEqual(alternate.target.name,failedCompany);assert.ok(alternate.target.floors<=10);
// Campaign regression: a successful raid returns the UI reservation to AP,
// conventional faction automation never relaunches in the between-raid pass,
// and the next raid uses the real updated reputation.
let c=fixture();
assert.equal(await c.api(),true);
c.finish();await c.loop();
assert.equal(c.active(),true);
assert.equal(JSON.parse(c.disk.get(LEASE)).pid,1);
assert.equal(c.normalPasses,1);
assert.ok(!c.actions.some(a=>a[0]==="resume"));
c.tick(5000);
assert.equal(await c.api(),true);
assert.equal(c.actions.filter(a=>a[0]==="pause"&&a[1]===5).length,1);
assert.equal(c.actions.filter(a=>a[0]==="background").length,1);
assert.equal(c.actions.filter(a=>a[0]==="launch").length,2);
assert.equal(JSON.parse(c.disk.get(LEASE)).pid,8);
// Market cooldown preserves ownership across normal AP passes without
// starting another raid prematurely or reassigning the background work.
let wait=fixture();assert.equal(await wait.api(),true);
wait.finish({elapsed:10000,demand:.75,floors:15});await wait.loop();wait.tick(5000);
assert.equal(await wait.api(),false);assert.equal(wait.active(),true);
assert.equal(wait.actions.filter(a=>a[0]==="launch").length,1);
await wait.loop();assert.ok(!wait.actions.some(a=>a[0]==="resume"));
wait.tick(60000);assert.equal(await wait.api(),true);
assert.equal(wait.actions.filter(a=>a[0]==="pause"&&a[1]===5).length,1);
let training=fixture({work:{type:"CLASS",classType:"Study Computer Science"}});
assert.equal(await training.api(),true);assert.ok(training.actions.some(a=>a[0]==="background"));
// Failure releases AP control and permits the worker to resume.
c.finish({success:false});await c.loop();
assert.equal(c.active(),false);
assert.ok(c.actions.some(a=>a[0]==="resume"));
assert.ok(!c.actions.some(a=>a[0]==="ordinary-reset"),"failed raid must not trigger unrelated reset");
// Expiry also releases the lease and allows normal operations.
c=fixture();assert.equal(await c.api(),true);c.finish({elapsed:21*60000});await c.loop();
assert.equal(c.active(),false);assert.ok(c.actions.some(a=>a[0]==="resume"));
// A completed target purchases without running another raid.
c=fixture({factionRep:74000});assert.equal(await c.api(),true);c.finish({repGain:2000});await c.loop();c.tick(5000);
assert.equal(await c.api(),true);assert.ok(c.actions.some(a=>a[0]==="purchase"));
c.tick(5000);assert.equal(await c.api(),true);assert.equal(c.actions.at(-1)[1],"ascend.js");
// Simulate real victory UI with initial none selection, popup, exact option,
// and controlled selection; verify no premature trade and no accidental sell.
let time=0, selected="none", open=false, closed=false, traded=0,sold=0;
const state={location:{name:"LexoCorp"},level:1,maxLevel:1,results:"✓",gameStartTimestamp:0,gameIds:[1,2,3],stage:{onKey(){}},startInfiltration(){},onSuccess(){},onFailure(){},cancel(){}};
const display={get textContent(){return selected;},"__reactProps$test":{onMouseDown:()=>open=true}};
const button=(text,handler)=>({textContent:text,disabled:false,isConnected:true,"__reactProps$test":{onClick:handler}});
const doc={querySelector:q=>q==='[role="listbox"]'&&open?{}:null,querySelectorAll(q){
    if(closed)return [];
    if(q==="h1,h2,h3,h4,h5,h6")return [{textContent:"Infiltration successful!","__reactFiber$test":{memoizedProps:{state}}}];
    if(q===".MuiSelect-select,[role=combobox]")return [display];
    if(q==='[role="option"]')return open?[{textContent:"Tian Di Hui",click:()=>{selected="Tian Di Hui";open=false;}},{textContent:"CyberSec",click:()=>{throw Error("wrong faction")}}]:[];
    if(q==="button")return [button("Trade for 4491 reputation",()=>{assert.equal(selected,"Tian Di Hui");traded++;closed=true;}),button("Sell for $1m",()=>sold++)];
    return []; }};
const out=await runSession(doc,{sleep:async n=>time+=n,now:()=>time,log:()=>{},reward:"rep",faction:"Tian Di Hui",company:"LexoCorp",priority:true,bootstrap:true});
assert.equal(out.completed,1);assert.equal(traded,1);assert.equal(sold,0);
console.log("NMI priority, live-rep goal, cash reserve, travel, UI lease, exact redemption, purchase + install handoff tests passed.");
