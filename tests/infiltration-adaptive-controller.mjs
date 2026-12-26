import { raidSafety,sampleRaidTraining } from "../Infil/bootstrap-policy.js";
import { raidCompanyKey,markRejectedCompany,companyRejected,companySpecificRaidFailure,gameplayRaidFailure,forecastTraining } from "../Infil/install-eta-policy.js";
import {NMI,managedMode,isManagedFactionWorker,inactiveBladeburner,safeBackgroundWork} from "../Infil/reputation-policy.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { candidates as adaptiveCandidates, chooseAdaptivePlan, estimateMarket, sampleIncome } from "../Infil/adaptive-policy.js";
import { LEASE,TELEMETRY,readLease,releaseLease,incompatibleController,validLease,sensitiveScript,classifyRaidBlockers } from "../Infil/ui-lease.js";
import { previewMarket } from "../Infil/direct-infil.js";
assert.equal(previewMarket({querySelectorAll:()=>[{textContent:"Market demand: 82.372%"}]}),.82372);
assert.equal(previewMarket({querySelectorAll:()=>[{textContent:"Market demand: 0% (-25.00%)"}]}),0);
assert.equal(previewMarket({querySelectorAll:()=>[]}),null);
const time=100000;
assert.ok(validLease({pid:1,until:time+60000},time,()=>true));
assert.ok(!validLease({pid:1,until:time-1},time,()=>true));
assert.ok(!validLease({pid:1,until:time+60000},time,()=>false));
assert.ok(!validLease({pid:1,until:time+300000},time,()=>true));
assert.ok(incompatibleController([{filename:"daemon/daemon.js",args:[]}],true));
assert.ok(!incompatibleController([{filename:"daemon/daemon.js",args:["--infiltration-ui-lease"]}],true));
assert.ok(incompatibleController([{filename:"daemon/daemon.js",args:["--infiltration-ui-lease"]}],false));
assert.ok(incompatibleController([{filename:"Tasks/backdoor-all-servers.js"}],true));
assert.deepEqual(classifyRaidBlockers([{filename:"/Temp/ns-singularity-workForFaction.txt.js"}],true),{soft:["/Temp/ns-singularity-workForFaction.txt.js"],hard:[]});
assert.deepEqual(classifyRaidBlockers([{filename:"faction-manager.js",args:["--purchase"]}],true),{soft:[],hard:["faction-manager.js"]});
assert.ok(!incompatibleController([{filename:"hacking/hwgw-hack.js"}],true));
let est=estimateMarket({start:time-1000,demand:.75,completed:1,floors:5},time,0);
assert.ok(Math.abs(est.floors-(Math.sqrt(250)+5)*Math.exp(-.02))<1e-8);
assert.equal(estimateMarket({start:time-1000,demand:0,completed:0},time,0).floors,Infinity);
assert.equal(estimateMarket({start:1,demand:.5,completed:1,floors:5},time,2).known,false);
let s=sampleIncome(null,{hacking:50},time);
assert.equal(s.rate,null);
s=sampleIncome(s.sample,{hacking:350,casino:1e10,infiltration:5e6},time+30000);
assert.equal(s.rate,10);
const ap=readFileSync(new URL("../autopilot.js",import.meta.url),"utf8"),
    daemon=readFileSync(new URL("../daemon/daemon.js",import.meta.url),"utf8");
const fn=(source,name)=>{const at=source.indexOf('function '+name+'(');assert.ok(at>=0,name);return source.slice(source.lastIndexOf('\n',at)+1,source.indexOf('\n    }',at)+6);};
function fixture({work=null,afterLeaseWork=work,free=32,homeRam=64,sf=true,running=[],mature=true,node=2,mode="adaptive",
    income=30000,moneyMult=3,reservedPurchase=0,installCountdown=0,prioritizeHackForWd=false,launch=true,
    telemetry=null, nmi=true, transientFinishes=false, managedWorker=false, playerOverride=null, cityChanged=false}={}) {
    let now=time+600000, checks=0, alive=false, launched=0, cash=0, playerReads=0;
    const disk=new Map(),events=[];let processReads=0;let liveRunning=running.slice();
    if(telemetry)disk.set(TELEMETRY,JSON.stringify(telemetry));
    const fakeDate={now:()=>now}, noop=()=>{};
    const ns={pid:4,getServerMaxRam:()=>homeRam,read:f=>disk.get(f)||"",
        write:(f,v)=>disk.set(f,v),sleep:async n=>{now+=n;},isRunning:p=>p===4||p===8&&alive};
    const player=playerOverride??{city:"Sector-12",money:1e9,skills:{strength:1,defense:1,dexterity:1,agility:1,charisma:1,intelligence:0}};
    const ctx={backgroundRecord:()=>null,backgroundOptions:()=>[],backgroundFaction:()=>null,beginRaidBackground:()=>null,bindRaidBackground:()=>{},clearRaidBackground:()=>false,retainRaidBackground:()=>false,backgroundHolding:()=>false,sameBackgroundWork:()=>false,forgetChangedBackground:()=>false,backgroundNeedsChange:()=>false,selectFactionWorkType:()=>null,ns,player,Date:fakeDate,NMI,managedMode,isManagedFactionWorker,inactiveBladeburner,safeBackgroundWork,installedAugmentations:nmi?[NMI]:[],tryPriorityInfiltration:()=>false,ensureInfiltrationHeadroom:()=>false,killScript:async(ns,file,all,p)=>{if(!managedWorker)return false;liveRunning=liveRunning.filter(x=>x.pid!==p.pid);return true;},options:{"infiltration-mode":mode,"disable-casino":false},
        resetInfo:{currentNode:node,lastAugReset:0},bitNodeMults:{InfiltrationMoney:moneyMult},unlockedSFs:sf?{4:3}:{},
        reservedPurchase,reservingMoneyForDaedalus:false,installCountdown,prioritizeHackForWd,prioritizeHackForDaedalus:false,
        getTimeInAug:()=>now,getScriptRamSafe:()=>1.6,getFreeHomeRam:()=>free,helperRam:()=>2.1,
        getPlayerMoneySources:()=>({sinceInstall:{hacking:cash}}),
        getNsDataThroughFile:()=>checks++?afterLeaseWork:work,getRunningScripts:()=>{processReads++;if(transientFinishes&&processReads>1)liveRunning=liveRunning.filter(p=>!p.filename.includes("faction-manager.js")&&!p.filename.includes("backdoor-all-servers.js"));return liveRunning;},
        adaptiveCandidates,chooseAdaptivePlan,estimateMarket,sampleIncome,raidCompanyKey,markRejectedCompany,companyRejected,companySpecificRaidFailure,gameplayRaidFailure,forecastTraining,raidSafety,sampleRaidTraining,LEASE,TELEMETRY,readLease:(ns,t)=>readLease(ns,t),
        releaseLease,incompatibleController,classifyRaidBlockers,daemonStartTime:mature?time:now,
        launchScriptHelper:(ns,k,args,convert)=>{events.push({k,args,convert});launched++;alive=launch;return launch?8:0;},
        log:noop,formatMoney:String,log_once:noop,
        getPlayerInfo:()=>{playerReads++;return cityChanged?{...player,city:"Ishima"}:player;},updateCachedData:noop,getStocksValue:()=>0,
        maybeDoCasino:noop,manageReservedMoney:noop,checkOnDaedalusStatus:noop,checkIfBnIsComplete:noop,
        maybeAcceptStaneksGift:noop,checkOnRunningScripts:noop,maybeInstallAugmentations:noop,shouldWeKeepRunning:()=>true};
    const api=new Function(...Object.keys(ctx),'const rejectedInstallCompanies=new Map();let countdownRaidFixedDeadline=0,adaptiveRaidIntent=null,raidRiskUntil=0,raidRiskFloors=15,raidTrainingSample=null,nextBackgroundCheck=0,backgroundRelinquishUntil=0,ranCasino=true,seedInfilPid=0,seedRetry=0,adaptiveNextCheck=0,adaptiveSample=null,repNextCheck=0,priorityHoldUntil=0,priorityGoal=null,priorityCashFallback=false,nmiCampaignUntil=0,nmiCampaignRetry=0,nmiRaidPid=0,lastScriptsCheck=0;'+
        fn(ap,"tryAdaptiveInfiltration")+'\n'+fn(ap,"endNmiCampaign")+'\n'+fn(ap,"mainLoop")+'\nreturn {attempt:()=>tryAdaptiveInfiltration(ns,player),loop:()=>mainLoop(ns)};')(...Object.values(ctx));
    return {ns,disk,events,api,get launched(){return launched},get playerReads(){return playerReads},
        advance(){now+=31000;cash+=income;},finish(result=null){alive=false;if(result)disk.set(TELEMETRY,JSON.stringify(result));}};
}
let f=fixture({running:[{filename:"daemon/daemon.js",args:["--infiltration-ui-lease"]}]});
assert.equal(await f.api.attempt(),false); // initial sample
f.advance();assert.equal(await f.api.attempt(),true);
assert.equal(f.launched,1);
assert.ok(f.events[0].args.includes("--min-demand"));
assert.equal(JSON.parse(f.disk.get(LEASE)).pid,8);
// Reproduce a valid cash plan colliding with the daemon's periodic planner.
// The short cooperative drain allows the existing job to finish, rather
// than treating every read-only faction-manager run as a hard failure.
const drain=fixture({running:[{filename:"daemon/daemon.js",args:["--infiltration-ui-lease"]},
    {filename:"faction-manager.js",args:["--verbose","false"]}],transientFinishes:true});
await drain.api.attempt();drain.advance();assert.equal(await drain.api.attempt(),true);
assert.equal(JSON.parse(drain.disk.get("/Temp/infiltration-adaptive.txt")).reason,"cash raid launched");
const alpha=fixture({income:1062081*31,playerOverride:{city:"Sector-12",money:1e9,
    hp:{current:12,max:12},skills:{strength:10,defense:20,dexterity:10,agility:10,charisma:800,intelligence:30}},
    transientFinishes:true,running:[{filename:"daemon/daemon.js",args:["--infiltration-ui-lease"]},
        {filename:"faction-manager.js",args:["--verbose","false"]}]});
await alpha.api.attempt();alpha.advance();assert.equal(await alpha.api.attempt(),true);
assert.equal(JSON.parse(alpha.disk.get("/Temp/infiltration-adaptive.txt")).plan.target.name,"Alpha Enterprises");
const moved=fixture({cityChanged:true});
await moved.api.attempt();moved.advance();assert.equal(await moved.api.attempt(),false);
assert.equal(JSON.parse(moved.disk.get("/Temp/infiltration-adaptive.txt")).reason,"player city changed while preparing cash raid");

const hard=fixture({running:[{filename:"faction-manager.js",args:["--purchase"]}]});
await hard.api.attempt();hard.advance();assert.equal(await hard.api.attempt(),false);
assert.deepEqual(JSON.parse(hard.disk.get("/Temp/infiltration-adaptive.txt")).blockers,["faction-manager.js"]);
const managed=fixture({work:{type:"FACTION",factionName:"Sector-12"},managedWorker:true,
    running:[{pid:5,filename:"work-for-factions.js",args:["--infiltration-managed"]}]});
await managed.api.attempt();managed.advance();assert.equal(await managed.api.attempt(),true);
assert.equal(JSON.parse(managed.disk.get("/Temp/infiltration-adaptive.txt")).work.factionName,"Sector-12");
const waiting=fixture({running:[{filename:"Tasks/backdoor-all-servers.js",args:[]}]});
await waiting.api.attempt();waiting.advance();assert.equal(await waiting.api.attempt(),false);
assert.equal(JSON.parse(waiting.disk.get("/Temp/infiltration-adaptive.txt")).reason,"waiting for periodic UI controllers to finish");
assert.ok(!waiting.disk.get(LEASE));

const rejectedFallback=fixture({running:[{filename:"daemon/daemon.js",args:["--infiltration-ui-lease"]}]});
await rejectedFallback.api.attempt();rejectedFallback.advance();assert.equal(await rejectedFallback.api.attempt(),true);
const chosen=rejectedFallback.events[0].args[rejectedFallback.events[0].args.indexOf("--company")+1];
rejectedFallback.finish({pid:8,completed:0,error:"Current infiltration reward is below the required minimum",reward:"money"});
await rejectedFallback.api.loop();
assert.equal(JSON.parse(rejectedFallback.disk.get("/Temp/infiltration-install-rejected.txt"))[0].name,chosen);
assert.equal(JSON.parse(rejectedFallback.disk.get("/Temp/infiltration-adaptive.txt")).reason,"cash raid did not complete");
assert.equal(JSON.parse(rejectedFallback.disk.get("/Temp/infiltration-adaptive.txt")).result.error,"Current infiltration reward is below the required minimum");

const playerReads=f.playerReads;await f.api.loop();
assert.equal(f.playerReads,playerReads); // no work, resetting, or casino while worker alive
f.finish();await f.api.loop();assert.equal(f.disk.get(LEASE),"");assert.ok(f.playerReads>playerReads);
for (const options of [{sf:false},{homeRam:8},{node:8,moneyMult:0},{mode:"bootstrap"},{work:{type:"GRAFTING"}},{afterLeaseWork:{type:"GRAFTING"}},{nmi:false},
    {running:[{filename:"daemon/daemon.js",args:[]}]},{running:[{filename:"daemon/daemon.js",args:["--infiltration-ui-lease"]}],mature:false},
    {running:[{filename:"work-for-factions.js"}]},{running:[{filename:"Tasks/backdoor-all-servers.js"}]},{free:1},{reservedPurchase:1},{installCountdown:1},
    {prioritizeHackForWd:true},{income:1e13},{launch:false},{telemetry:{start:time+600000,demand:0,completed:0}}]){
    const x=fixture(options);await x.api.attempt();x.advance();assert.equal(await x.api.attempt(),false,JSON.stringify(options));
    assert.equal(x.launched,options.launch===false?1:0,JSON.stringify(options));assert.ok(!x.disk.get(LEASE));
}
// Actual daemon source guard at optional scheduling and inside delayed exec retry.
const blockedRead=()=>({pid:9,until:time+60000}), options={"infiltration-ui-lease":true,"disable-script":[]};
const blocked=new Function('options','sensitiveScript','readLease',fn(daemon,'tryRunTool')+';return tryRunTool;')(options,sensitiveScript,blockedRead);
assert.equal(await blocked({}, {name:"/Tasks/backdoor-all-servers.js"}),false);
let executions=0;
const exec=new Function('options','sensitiveScript','readLease','daemonHost','hackTools','autoRetry','verbose',
    fn(daemon,'exec')+';return exec;')(options,sensitiveScript,blockedRead,"home",[{name:"Remote/hack-target.js"}],async(ns,fun)=>await fun(),false);
const ns={exec:()=>{executions++;return 5;}};
assert.equal(await exec(ns,"Tasks/backdoor-all-servers.js"),0);assert.equal(executions,0);
assert.equal(await exec(ns,"Remote/hack-target.js"),5);assert.equal(executions,1);
console.log("Adaptive income sampling, market estimation, idle work, lease transfer and daemon race guards passed");
