import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NMI,PRIORITY_AUGS,AUG_RESERVE,managedMode,readAugReserve,chooseAugGoal,extraAugTargets,chooseRaid,isManagedFactionWorker,inactiveBladeburner,safeBackgroundWork } from "../Infil/reputation-policy.js";
import { estimateMarket } from "../Infil/adaptive-policy.js";
import { LEASE,TELEMETRY,readLease,releaseLease,incompatibleController } from "../Infil/ui-lease.js";
import { previewRep,runSession } from "../Infil/direct-infil.js";
const skill={hacking:359,strength:24,defense:24,dexterity:24,agility:24,charisma:150,intelligence:1137};
const player={city:"New Tokyo",money:705e6,skills:skill,factions:["Slum Snakes","Tian Di Hui","CyberSec"]};
const base={owned:[],installed:[],providers:{"Slum Snakes":[NMI],"Tian Di Hui":[NMI],"CyberSec":["BitWire"]},
    priority:PRIORITY_AUGS,prices:{[NMI]:550e6,BitWire:1e7},requirements:{[NMI]:75000,BitWire:1500},
    prereqs:{[NMI]:[],BitWire:[]},reps:{"Slum Snakes":4.14,"Tian Di Hui":1874,"CyberSec":100},
    workTypes:{"Slum Snakes":[],"Tian Di Hui":["Hacking"],"CyberSec":["Hacking"]},money:player.money};
let goal=chooseAugGoal(base);
assert.equal(goal.faction,"Tian Di Hui");assert.equal(goal.need,73126);assert.equal(goal.action,"rep");
const raid=chooseRaid({player,goal,marketFloors:0,repMultiplier:1,moneyMultiplier:1});
assert.ok(raid.target.difficulty<=3.35);assert.equal(raid.city,"Volhaven");assert.equal(raid.target.name,"LexoCorp");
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
    liveBB=false,mode="reputation",stockHold=false,travel=true,launch=true,factions=player.factions,installed=[]}={}){
    let now=1e6,alive=true,actions=[],disk=new Map();
    const p={...player,money,factions};
    let processes=[{filename:"daemon/daemon.js",args:["--infiltration-ui-lease"],pid:2},
        {filename:"stocks/stockmaster.js",args:[],pid:3},{filename:"hacking/hwgw-manager.js",args:[],pid:4},
        {filename:"work-for-factions.js",args:managed?["--infiltration-managed"]:[],pid:5},
        {filename:"bladeburner/bladeburner.js",args:[],pid:6}];
    const ns={pid:1,read:k=>disk.get(k)||"",write:(k,v)=>disk.set(k,v),sleep:async n=>{now+=n;},getServerMaxRam:()=>1024,isRunning:n=>n===1||n===8&&alive||processes.some(p=>p.pid===n),getScriptName:()=>"autopilot.js"};
    const singularity={getOwnedAugmentations:()=>owned,getAugmentationsFromFaction:f=>base.providers[f],
        getAugmentationPrice:a=>base.prices[a],getAugmentationRepReq:a=>base.requirements[a],
        getAugmentationPrereq:a=>base.prereqs[a],getAugmentationStats:a=>({hacking:1.05}),getFactionRep:f=>f==="Tian Di Hui"?factionRep:base.reps[f],
        getFactionWorkTypes:f=>base.workTypes[f],getCurrentWork:()=>work,purchaseAugmentation:(f,a)=>{
            actions.push(["purchase",f,a]);if(factionRep>=75000&&money>=550e6){owned.push(a);return true;}return false;},
        travelToCity:city=>{actions.push(["travel",city]);if(travel)p.city=city;return travel}};
    const ctx={ns,player:p,NMI,chooseAugGoal,extraAugTargets,chooseRaid,estimateMarket,safeBackgroundWork,isManagedFactionWorker,inactiveBladeburner,
        AUG_RESERVE,LEASE,TELEMETRY,readLease,releaseLease,incompatibleController,Date:{now:()=>now},managedMode,
        options:{"infiltration-mode":mode,"infiltration-priority-augs":PRIORITY_AUGS,"skip-factions":[]},
        ranCasino:true,resetInfo:{currentNode:node,lastAugReset:0},unlockedSFs:{4:3,7:1},reservingMoneyForDaedalus:false,
        prioritizeHackForWd:false,prioritizeHackForDaedalus:false,installedAugmentations:installed,daemonStartTime:1000,
        reservedPurchase:0,installCountdown:0,bitNodeMults:{InfiltrationRep:1,InfiltrationMoney:1},
        getNsDataThroughFile:(ns,cmd,file,args=[])=>new Function("ns","return "+cmd)({args,singularity,bladeburner:{inBladeburner:()=>liveBB}}),
        getRunningScripts:()=>processes,shouldDelayInstall:()=>stockHold,findScriptHelper:()=>null,
        killScript:async(ns,file,all,proc)=>{actions.push(["pause",proc.pid]);processes=processes.filter(p=>p.pid!==proc.pid);return true;},
        getScriptRamSafe:()=>1.6,getFreeHomeRam:()=>100,helperRam:()=>3,
        launchScriptHelper:(ns,file,args)=>{actions.push(["launch",file,args]);return launch?8:0;},log:()=>{}};
    const api=new Function(...Object.keys(ctx),'let repNextCheck=0,priorityHoldUntil=0,priorityGoal=null,priorityHoldStarted=false,managedWorkKey=null,seedInfilPid=0,lastScriptsCheck=0;'+fn("tryPriorityInfiltration")+';return ()=>tryPriorityInfiltration(ns,player);')(...Object.values(ctx));
    return {api,ns,disk,actions,advance:()=>{now+=10000;alive=false;releaseLease(ns,8);},get worker(){return processes}};
}
let f=fixture();assert.equal(await f.api(),true);
assert.deepEqual(f.actions.filter(a=>a[0]==="pause").map(a=>a[1]),[5,6]);
assert.ok(f.worker.some(p=>p.pid===3)&&f.worker.some(p=>p.pid===4));
assert.deepEqual(f.actions.find(a=>a[0]==="travel"),["travel","Volhaven"]);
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
