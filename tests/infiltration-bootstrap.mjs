import {managedMode,readAugReserve} from "../Infil/reputation-policy.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chooseBootstrapTarget, bootstrapAllowed, uiConflict, cashAtFullDemand } from "../Infil/bootstrap-policy.js";
import { previewCash, runSession } from "../Infil/direct-infil.js";
const skills={strength:1,defense:1,dexterity:1,agility:1,charisma:1,intelligence:0};
const player={city:"Sector-12",money:1000,skills};
const base=chooseBootstrapTarget(player,299000,1);
assert.equal(base.company,"Joe's Guns");
assert.ok(Math.abs(base.estimatedCash-4716761.192265709)<.01);
assert.equal(Math.round(cashAtFullDemand(3.13,5,3)),14150284);
assert.equal(chooseBootstrapTarget({...player,city:"Aevum"},99000,1).company,"NetLink Technologies");
assert.equal(chooseBootstrapTarget({...player,city:"Ishima"},299000,1).company,"Omega Software");
assert.equal(chooseBootstrapTarget({...player,city:"New Tokyo"},299000,1).company,"Noodle Bar");
assert.equal(chooseBootstrapTarget({...player,city:"Volhaven"},299000,1),null);
assert.equal(chooseBootstrapTarget({...player,city:"Chongqing"},299000,1),null);
assert.equal(chooseBootstrapTarget(player,299000,0),null);
assert.equal(chooseBootstrapTarget(player,299000,.001),null);
assert.ok(uiConflict([{filename:"/daemon/daemon.js"}]));
assert.ok(uiConflict([{filename:"/work-for-factions.js"}]));
assert.ok(!uiConflict([{filename:"hacking/hwgw-hack.js"}]));
const allow={mode:"bootstrap",node:1,moneyMult:1,player,goal:300000,attempted:false,elapsed:1000};
assert.ok(bootstrapAllowed(allow));
for(const overrides of [{mode:"off"},{node:8},{moneyMult:0},{attempted:true},{elapsed:901000},{reservedPurchase:1},{reservingMoneyForDaedalus:true}])
    assert.equal(bootstrapAllowed({...allow,...overrides}),false);
const preview=text=>({querySelectorAll:q=>q==="li"?[{textContent:text}]:[]});
assert.equal(previewCash(preview("Money: $4.717m")),4717000);
assert.equal(previewCash(preview("Money: $ 300.000k")),300000);
assert.equal(previewCash(preview("Money: $0.000")),0);
assert.equal(previewCash(preview("Money: N/A")),null);

// Actual Autopilot control functions, extracted as in the repository's existing early-income tests.
const src=readFileSync(new URL("../autopilot.js",import.meta.url),"utf8");
function fn(name){
    const at=src.indexOf('function '+name+'(');
    assert.ok(at>=0,name);
    return src.slice(src.lastIndexOf('\n',at)+1,src.indexOf('\n    }',at)+6);
}
function boot({mode="bootstrap",money=1000,city="Sector-12",sf=false,free=32,work=null,node=1,mult=1,ram=1.6,
    running=[],outcome=4.7e6,launch=true,cashExternal=false,elapsed=1000,reservedPurchase=0,disabled=false}={}){
    const p={money,city,skills}, events=[],noop=()=>{};
    let alive=false,reserve=0;
    const ns={read:k=>k==="reserve.txt"?String(reserve):"",write:(k,n)=>{reserve=n;events.push(["write",k,n])},
        sleep:noop,getScriptName:()=>"autopilot.js",isRunning:pid=>pid===17&&alive,
        singularity:{getCurrentWork:()=>work,getCrimeChance:()=>.5,
            commitCrime:(crime,focus)=>{events.push(["crime",crime,focus]);work={type:"CRIME",crimeType:crime};return 2000},
            stopAction:()=>events.push("stop")}};
    const ctx={readLease:()=>null,installCountdown:0,backgroundRecord:()=>null,backgroundOptions:()=>[],backgroundFaction:()=>null,beginRaidBackground:()=>null,bindRaidBackground:()=>{},clearRaidBackground:()=>false,retainRaidBackground:()=>false,backgroundHolding:()=>false,sameBackgroundWork:()=>false,forgetChangedBackground:()=>false,backgroundNeedsChange:()=>false,selectFactionWorkType:()=>null,ns,player:p,events,options:{"infiltration-mode":mode,"disable-casino":disabled},unlockedSFs:sf?{4:3}:{},
        resetInfo:{currentNode:node},installedAugmentations:[],reservedPurchase,reservingMoneyForDaedalus:false,
        bitNodeMults:{InfiltrationMoney:mult,CrimeMoney:1},
        chooseBootstrapTarget, bootstrapAllowed, uiConflict,managedMode,readAugReserve,
        getPlayerInfo:()=>p, getStocksValue:()=>0,getTimeInAug:()=>elapsed,getTimeInBitnode:()=>elapsed,
        getPlayerMoneySources:()=>({sinceInstall:{casino:0}}),getFreeHomeRam:()=>free,
        helperRam:(ns,...f)=>1.6+f.reduce((n,k)=>n+(k.endsWith("getCurrentWork")?.5:1),0),
        getNsDataThroughFile:(ns,cmd,file,args=[])=>new Function("ns","return "+cmd)({...ns,args}),
        checkOnRunningScripts:()=>events.push("scripts"),getRunningScripts:()=>running,
        findScriptHelper:(name,arr)=>arr.find(x=>x.filename.endsWith(name+".js")||x.filename===name),
        resolveScript:x=>x,getScriptRamSafe:k=>k.includes("direct-infil")?ram:4,killScript:(ns,k)=>events.push("kill "+k),
        launchScriptHelper:(ns,k,args,convert)=>{events.push(["launch",k,args,convert]);
            if(k.includes("direct-infil") && launch){alive=true; return 17;}return k.includes("direct-infil")?0:18;},waitForProcessToComplete:noop,
        checkOnDaedalusStatus:noop,checkIfBnIsComplete:noop,maybeAcceptStaneksGift:noop,maybeInstallAugmentations:()=>events.push("install"),
        log:noop,log_once:(ns,s)=>{if(s.includes("deferred"))throw Error(s)},formatMoney:String,updateCachedData:noop,
        corporationBudget:(p,s,f)=>f,shouldWeKeepRunning:()=>true};
    const step=new Function(...Object.keys(ctx),'"use strict";let ranCasino=false,seedActive=false,seedRetry=0,seedInfilAttempted=false,seedInfilPid=0,priorityHoldUntil=0,adaptiveRaidIntent=null;'+
        ["mainLoop","earnCasinoSeed","tryBootstrapInfiltration","maybeDoCasino","manageReservedMoney"].map(fn).join("\n")+
        ';return async()=>{seedRetry=0;return await mainLoop(ns)}')(...Object.values(ctx));
    return {player:p,events,step,finish(){alive=false;p.money=outcome},externalCash(){p.money=500000;}};
}
let b=boot();await b.step();
const start=b.events.find(x=>x[0]==="launch");
assert.equal(start[1],"Infil/direct-infil.js");assert.ok(start[2].includes("Joe's Guns"));
assert.ok(start[2].includes("--min-cash"));assert.equal(start[2][start[2].indexOf("--min-cash")+1],299000);
assert.ok(!b.events.includes("scripts")&&!b.events.includes("install"));
b.externalCash();await b.step(); // Home cash reached goal during an active infiltration: still no UI conflicts.
assert.equal(b.events.filter(x=>x[0]==="launch").length,1);assert.ok(!b.events.includes("scripts"));
b.finish();await b.step();
assert.ok(b.events.some(x=>x[0]==="launch"&&x[1]==="casino.js"));
const cramped=boot({money:300000,free:4.65});
assert.equal(await cramped.step(),false); // 3.40 GB casino plus initialization helper does not fit beside AP
assert.ok(cramped.events.some(x=>x[0]==="launch"&&x[1]==="casino.js"));
assert.ok(!cramped.events.includes("scripts"));

assert.equal(b.events.filter(x=>x[1]==="Infil/direct-infil.js").length,1);
b=boot({sf:true,outcome:1000});await b.step();b.finish();await b.step();await b.step();
assert.equal(b.events.filter(x=>x[1]==="Infil/direct-infil.js").length,1);
assert.ok(b.events.some(x=>x[0]==="crime"));
assert.ok(b.events.includes("scripts"));
for(const x of [{mode:"off"},{node:8,mult:0},{free:1},{sf:true,work:{type:"GRAFTING"}},{reservedPurchase:100},{elapsed:999999},{ram:0},{city:"Chongqing"},
    {running:[{filename:"daemon/daemon.js",pid:7}]},{disabled:true},{money:300000}]) {
    const s=boot(x);await s.step();assert.ok(!s.events.some(e=>Array.isArray(e)&&e[0]==="launch"&&e[1]==="Infil/direct-infil.js"),JSON.stringify(x));
}
b=boot({sf:true,launch:false});await b.step();await b.step();
assert.equal(b.events.filter(x=>x[1]==="Infil/direct-infil.js").length,1);
assert.ok(b.events.some(x=>x[0]==="crime"));
// Actual runSession: current cash below cutoff does not start, and managed navigation starts only from Terminal.
let now=0,clicks=0,page="terminal";
const state={location:{name:"Joe's Guns"},level:1,maxLevel:5,results:"",gameStartTimestamp:-1,gameIds:[-1,-1,-1],
    stage:{onKey(){}},startInfiltration(){clicks++},onSuccess(){},onFailure(){},cancel(){}};
const btn=(text,handler)=>({textContent:text,disabled:false,isConnected:true,"__reactProps$test":{onClick:handler}});
let payout="Money: $1.000k";
const doc={querySelector(q){return q==="#terminal-input"&&page==="terminal"?{}:null;},querySelectorAll(q){
    if(q==="h1,h2,h3,h4,h5,h6")return page==="intro"?[{textContent:"Infiltrating Joe's Guns","__reactFiber$test":{memoizedProps:{state}}}]:
        page==="company"?[{textContent:"Joe's Guns"}]:[];
    if(q==='button,[role="button"]')return page==="terminal"?[btn("City",()=>page="city")]:[];
    if(q==="button")return page==="company"?[btn("Infiltrate Company",()=>page="intro")]:page==="intro"?[btn("Start",()=>state.startInfiltration())]:[];
    if(q==="[aria-label]")return page==="city"?[{getAttribute:()=>"Joe's Guns",click:()=>page="company"}]:[];
    if(q==="li")return page==="intro"?[{textContent:payout}]:[];
    return [];
}};
const out=await runSession(doc,{sleep:async n=>{now+=n},now:()=>now,log:()=>{},bootstrap:true,company:"Joe's Guns",minCash:299000,autoStart:true,reward:"money"});
assert.equal(page,"intro");assert.equal(clicks,0);assert.ok(out.error.includes("below the required minimum"));
console.log("Infiltration seed decision, navigation, cash preview, PID exclusion and casino handoff checks passed");
