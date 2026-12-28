import {test} from "node:test";
import assert from "node:assert/strict";
import {EARLY_AUG_BUDGET, nextEarlyBudget, readEarlyAugBudget, programAllowed, protectEarlyReserve} from "../../../policies/early-aug-budget.js";
const now=1000000,reset=900000;
const ns=value=>({read:path=>{assert.equal(path,EARLY_AUG_BUDGET);return value;}});
test("savings retains attainable plan progress and working capital",()=>{
 const p=nextEarlyBudget({cash:100e6,quotedCost:80e6,reset,time:now});
 assert.equal(p.floor,80e6);
 assert.equal(nextEarlyBudget({cash:100e6,quotedCost:110e6,reset,time:now}).floor,90e6);
 assert.equal(nextEarlyBudget({cash:50e6,previous:80e6,reset,time:now}).floor,80e6);
 assert.equal(nextEarlyBudget({cash:100e6,quotedCost:95e6,ready:true,reset,time:now}).floor,95e6);
 assert.equal(nextEarlyBudget({cash:100e6,reservedPurchase:99e6,reset,time:now}).floor,99e6);
});
test("program admission uses real cost and protects quote; productive crackers prioritized",()=>{
 const p={floor:80e6};
 assert.equal(programAllowed(p,"HTTPWorm.exe",30e6,100e6),false);
 assert.equal(programAllowed(p,"FTPCrack.exe",1.5e6,100e6),true);
 assert.equal(programAllowed(p,"DarkscapeNavigator.exe",50e6,140e6),false);
 assert.equal(programAllowed(p,"ServerProfiler.exe",500000,100e6),true);
 assert.equal(programAllowed(p,"BruteSSH.exe",-1,100e6),false);
 assert.equal(programAllowed(null,"DarkscapeNavigator.exe",50e6,100e6),true);
});
test("budget expires and inactive policy preserves explicit settings",()=>{
 const p=nextEarlyBudget({cash:100e6,reset,time:now});
 assert.equal(readEarlyAugBudget(ns(JSON.stringify(p)),now).floor,70e6);
 assert.equal(readEarlyAugBudget(ns(JSON.stringify({...p,time:now+1})),now),null);
 assert.equal(readEarlyAugBudget(ns(JSON.stringify({...p,time:now-120001})),now),null);
 assert.equal(readEarlyAugBudget(ns("malformed"),now),null);
 assert.equal(protectEarlyReserve(ns(""),-100),-100);
});
