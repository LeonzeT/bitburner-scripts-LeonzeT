import assert from "node:assert/strict";
import {frontloadHomeBootstrap,FRONTLOAD_HOME_RECORD} from "../../policies/frontload-home.js";
function fixture({cash=10e9,ram=32,cores=1,installed=[],queued=[],casino=1e10}={}){
 const files=new Map(),reports=[],calls=[];let epoch=0,resetCount=0,nodeCasino=casino;
 const native={args:[],getResetInfo:()=>({currentNode:3,lastNodeReset:0,lastAugReset:epoch}),getMoneySources:()=>({sinceInstall:{casino},sinceStart:{casino:nodeCasino}}),getServerMaxRam:()=>ram,getServerMoneyAvailable:()=>cash,getServer:()=>({maxRam:ram,cpuCores:cores}),singularity:{
    getOwnedAugmentations:p=>p?[...installed,...queued]:[...installed],
    getUpgradeHomeRamCost:()=>1e9,upgradeHomeRam:()=>{calls.push("ram");cash-=1e9;ram*=2;return true;},
    getUpgradeHomeCoresCost:()=>7.5e9,upgradeHomeCores:()=>{calls.push("core");cash-=7.5e9;cores++;return true;},
    softReset:()=>{calls.push("reset");resetCount++;epoch+=100;cash=1262;casino=0;}
 }};
 const ns={read:k=>files.get(k)||"",write:(k,v)=>files.set(k,v),getScriptName:()=>"autopilot.js"};
 const invoke=(over={})=>frontloadHomeBootstrap(ns,{enabled:true,resetInfo:native.getResetInfo(),ranCasino:true,
   query:async(command,path,args)=>{native.args=args;return Function("ns","return "+command)(native)},
   run:async(command,path,args)=>{native.args=args;Function("ns",command)(native);return 123;},
   wait:async()=>{throw Error("actual AP stopped by simulated fixture reset");},
   helperRam:()=>3,freeRam:()=>32,report:v=>reports.push(v),...over});
 return {files,reports,calls,invoke,state:()=>({cash,ram,cores,epoch,resetCount}),pay:()=>{cash=10e9;casino=1e10;nodeCasino+=casino;}};
}
let f=fixture();assert.equal(await f.invoke({enabled:false}),false);assert.equal(f.files.size,0);assert.equal(f.calls.length,0);
f=fixture({cash:2e9});assert.equal(await f.invoke(),false);assert.equal(f.state().ram,128);assert.equal(f.state().resetCount,0);assert.equal(JSON.parse(f.files.get(FRONTLOAD_HOME_RECORD)).stage,"aborted");
f=fixture({queued:["queued"]});assert.equal(await f.invoke(),false);assert.equal(f.calls.length,0);
f=fixture({casino:0});assert.equal(await f.invoke(),false);assert.equal(f.calls.length,0);
f=fixture({installed:["existing"]});await assert.rejects(f.invoke(),/stopped/);assert.equal(f.state().ram,2048);assert.equal(f.state().resetCount,1);assert.equal(JSON.parse(f.files.get(FRONTLOAD_HOME_RECORD)).stage,"reset-pending");
f.pay();assert.equal(await f.invoke(),false);assert.equal(f.state().cores,2);assert.equal(f.state().cash,2.5e9);assert.equal(f.state().resetCount,1);assert.equal(JSON.parse(f.files.get(FRONTLOAD_HOME_RECORD)).stage,"done");await f.invoke();assert.equal(f.state().resetCount,1);assert.equal(f.calls.filter(v=>v==="core").length,1);
f=fixture({installed:["existing"]});
await assert.rejects(f.invoke({thirdPayout:true}),/stopped/);f.pay();
await assert.rejects(f.invoke({thirdPayout:true}),/stopped/);assert.equal(f.state().cores,2);assert.equal(f.state().ram,2048);assert.equal(f.state().resetCount,2);
assert.equal(JSON.parse(f.files.get(FRONTLOAD_HOME_RECORD)).stage,"third-reset-pending");
f.pay();assert.equal(await f.invoke({thirdPayout:true}),false);assert.equal(f.state().cash,1e10);
const third=JSON.parse(f.files.get(FRONTLOAD_HOME_RECORD));assert.equal(third.stage,"done");assert.equal(third.third.nodeCasino,3e10);assert.equal(third.third.cores,2);assert.equal(third.third.ram,2048);
await f.invoke({thirdPayout:true});assert.equal(f.state().resetCount,2);
console.log("FRONTLOAD_POLICY_GATE opt-in, affordability, zero queue, installed list, one-reset state machine mock only");
