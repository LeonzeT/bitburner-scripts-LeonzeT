import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installThresholds,readyToInstall,makeInstallSnapshot,validInstallSnapshot,measureInstallIncome,batchEta,purchaseCost,candidateBatches,planNextInstall,markRejectedCompany,companyRejected,companySpecificRaidFailure } from "../Infil/install-eta-policy.js";

const close=(v,n)=>assert.ok(Math.abs(v-n)<.01,v+" !== "+n)
const batch={price:1e9,repGoals:{A:30000},donationGoals:{},donationRates:{}};
const context={budget:0,reps:{A:0},passive:{cash:5e6,rep:{A:20}},raidRates:{cash:15e6,rep:120},allowRep:true};
close(batchEta(batch,context),30000/140); // $1B is naturally earned during rep pursuit
close(batchEta({...batch,price:2e9},context),255.5555556); // both raid resources matter
close(batchEta({...batch,price:0,repGoals:{A:30000,B:12000}},{...context,reps:{A:0,B:0},passive:{cash:0,rep:{}}}),350); // one shared raid stream
assert.equal(batchEta({...batch,price:0},{...context,allowRep:false,passive:{cash:0,rep:{}}}),Infinity);
close(batchEta({...batch,price:0},{...context,allowRep:false}),1500);
close(batchEta({price:0,repGoals:{},donationGoals:{A:100},donationRates:{A:1e6}},
    {...context,passive:{cash:5e6,rep:{A:0}},raidRates:{cash:15e6,rep:120}}),5);

const opts={"install-at-aug-count":8,"install-at-aug-plus-nf-count":12,"reduced-aug-requirement-per-hour":0.5,"install-for-augs":["The Red Pill"]};
const early=installThresholds(opts,{node:2,ageMs:60000,sf11Level:2,playerInGang:false});
assert.deepEqual([early.unique,early.total,early.quick,early.quickWindow],[10,14,4,1140]);
const gang=installThresholds(opts,{node:2,ageMs:60000,playerInGang:true});
assert.equal(gang.quick,6);
assert.equal(installThresholds(opts,{node:9,firstBN9:true,ageMs:60000}).quickWindow,0);
assert.equal(installThresholds(opts,{node:2,ageMs:3*3600000}).unique,7);
assert.equal(readyToInstall({affordable_count_ex_nf:3,awaiting_install_count_nf:1},early),true);
assert.equal(readyToInstall({affordable_count_ex_nf:3,awaiting_install_count_nf:1},gang),false);
assert.equal(readyToInstall({affordable_augs:["The Red Pill"]},gang),true);

const joined={name:"A",joined:true,donationsUnlocked:true}, unjoined={name:"B",joined:false,donationsUnlocked:true};
const aug=(name,desired,owned=false)=>({name,desired,owned,joinedFactionsWithAug:()=>[joined]});
const snapshot=makeInstallSnapshot({time:50000,reset:0,multiplier:1.9,priorities:["Desired"],
    nfReserve:26e9,augs:[aug("Desired",true),aug("Undesired",false),aug("Owned",true,true),aug("Ignored",true)],
    factions:[joined,unjoined],omit:["Ignored"],disableDonations:false,donationRate:2e6,
    purchaseable:[{name:"NeuroFlux Governor",price:10, reputation:5,getFromJoined:()=>"A"}], stockAllowed:false});
assert.deepEqual(snapshot.augs,[{name:"Desired",providers:["A"]}]);
assert.deepEqual(snapshot.factions,{A:{donationRate:2e6}});
assert.equal(snapshot.nf.length,1);assert.equal(snapshot.nfReserve,26e9);assert.equal(snapshot.stockAllowed,false);
assert.ok(validInstallSnapshot({infiltration_eta:snapshot},50001,0));
assert.ok(!validInstallSnapshot({infiltration_eta:snapshot},180001,0));
assert.ok(!validInstallSnapshot({infiltration_eta:snapshot},50001,1));
assert.ok(!validInstallSnapshot({},50001,0));

const sample1=measureInstallIncome(null,{time:1000,reset:0,budget:100,reps:{A:100},moneySources:{hacking:0}});
assert.equal(sample1.rates,null);
const during=measureInstallIncome(sample1.sample,{time:5000,reset:0,budget:200,reps:{A:100},moneySources:{hacking:100}});
assert.equal(during.sample,sample1.sample);
const sample2=measureInstallIncome(sample1.sample,{time:11000,reset:0,budget:5000100+1e10+500,
    reps:{A:1500},moneySources:{hacking:1000,infiltration:5000000,casino:1e10},
    telemetry:{completed:1,reward:"rep",faction:"A",rep:1000,ended:10000}});
close(sample2.rates.cash,45); // net wealth increased by only $500 outside casino/raid
close(sample2.rates.rep.A,36);
const rapid1=measureInstallIncome(sample1.sample,{time:3000,reset:0,budget:100,reps:{A:1100},moneySources:{},
    telemetry:{pid:1,completed:1,reward:"rep",faction:"A",rep:1000,ended:2000}});
const rapid2=measureInstallIncome(rapid1.sample,{time:7000,reset:0,budget:100,reps:{A:2120},moneySources:{},
    telemetry:{pid:2,completed:1,reward:"rep",faction:"A",rep:1000,ended:6000}});
const rapid3=measureInstallIncome(rapid2.sample,{time:11000,reset:0,budget:100,reps:{A:2150},moneySources:{},
    telemetry:{pid:2,completed:1,reward:"rep",faction:"A",rep:1000,ended:6000}});
close(rapid3.rates.rep.A,4.5); // both fast redemptions removed; last PID not double counted

assert.equal(measureInstallIncome(sample2.sample,{time:21000,reset:1,budget:0,reps:{A:0},moneySources:{}}).rates,null);

const a=(name,price,required,faction="A",prereqs=[])=>({name,price,required,prereqs,
    providers:[{faction,work:true,raid:true}]});
const r=(gross,rate)=>({city:"Sector-12",travelCost:0,target:{name:"Example",gross,floors:5,duration:20,optimal:{
    rate,targetFloors:15,minimumActualDemand:.775}},rate});
const base={augs:[a("a",1e9,30000)],nf:[],owned:[],thresholds:{unique:1,total:1,quick:4,quickWindow:0,milestones:[]},
    queued:{unique:0,total:0},multiplier:1.9,priorities:[],budget:0,reps:{A:0},passive:{cash:5e6,rep:{A:20}},
    allowRep:true,raids:{money:[r(3e8,15e6)],rep:[r(2400,120)]},marketFloors:0};
assert.equal(planNextInstall(base).action,"rep","cash shortfall is passively filled while reputation is earned");
assert.equal(planNextInstall({...base,reps:{A:30000}}).action,"money");
assert.equal(planNextInstall({...base,budget:1e9,reps:{A:29900}}).action,"wait");
assert.equal(planNextInstall({...base,budget:1e9,reps:{A:30000}}).action,"ready");
assert.equal(planNextInstall({...base,marketFloors:Infinity}).action,"wait");
assert.equal(planNextInstall({...base,passive:null}).action,"wait");
assert.equal(planNextInstall({...base,allowRep:false,reps:{A:30000}}).action,"money");
assert.equal(planNextInstall({...base,allowRep:false,passive:{cash:0,rep:{}}}).action,"wait");
const switchState={...base,augs:[a("a",2e9,30000)]};
const first=planNextInstall(switchState);assert.ok(["rep","money"].includes(first.action));
assert.equal(planNextInstall({...switchState,budget:2e9}).action,"rep");
assert.equal(planNextInstall({...switchState,reps:{A:30000}}).action,"money");

const ordinary1=a("cheap",10,10), ordinary2=a("expensive",100,200,"A",["cheap"]);
close(purchaseCost([ordinary2,ordinary1],1.9),200); // prereq purchase first, then escalated expensive aug
close(purchaseCost([a("one",100,10),a("two",20,10)],1.9),138);
const nf0={...a("NeuroFlux Governor",50,10),id:"NF0",level:0};
const nf1={...a("NeuroFlux Governor",57,12),id:"NF1",level:1};
close(purchaseCost([a("one",100,10),a("two",20,10),nf0,nf1],1.9),100+50*1.9+57*1.9**2+20*1.9**3);
const common={...base,augs:[ordinary1,ordinary2],thresholds:{...base.thresholds,unique:2,total:2},budget:1e9,reps:{A:0}};
const planned=candidateBatches({...common,context:{...context,budget:1e9,reps:{A:0}},priorities:[]});
assert.ok(planned.length);assert.equal(planned[0].repGoals.A,200,"same-faction requirements take maximum, not sum");
assert.equal(planned[0].records.length,2);
assert.equal(planned[0].price,200);
const noPrereq=candidateBatches({...common,augs:[ordinary2],context});
assert.equal(noPrereq.length,0);
const nfBatch=candidateBatches({...common,augs:[ordinary1],nf:[nf0,nf1],thresholds:{...common.thresholds,unique:99,total:2},nfReserve:26e9,
    context:{...context,budget:100e9,reps:{A:100}}});
assert.ok(nfBatch.length&&nfBatch[0].nfReserve===26e9&&nfBatch[0].records.some(a=>a.name==="NeuroFlux Governor"));
const quick=candidateBatches({...common,augs:[ordinary1],thresholds:{...early,quick:4},queued:{unique:2,total:3},
    context:{...context,budget:1e9,reps:{A:0}}});
assert.equal(quick[0].records.length,1,"already queued augs count toward actual quick installs");

const alternate={...ordinary1,required:500,providers:[{faction:"A",work:true,raid:true},{faction:"B",work:true,raid:true}]};
const readyViaB=planNextInstall({...base,augs:[alternate],reps:{A:0,B:500},budget:10});
assert.equal(readyViaB.action,"ready");
const reject=new Map();
assert.ok(companySpecificRaidFailure("Current infiltration reward is below the required minimum"));
assert.ok(!companySpecificRaidFailure("Timed out waiting for infiltration"));
assert.ok(!companySpecificRaidFailure("Timed out waiting for infiltration (blocked by game dialog)"));
assert.ok(companySpecificRaidFailure("Company infiltration did not open after verified selection"));
assert.ok(companySpecificRaidFailure("Navigation did not converge; stopped"));
assert.ok(!companySpecificRaidFailure("Infiltration closed before victory; stopped"));
const firstReject=markRejectedCompany(reject,"Sector-12","Joe's Guns","money",0,"preview rejection");
assert.equal(firstReject.until,300000);
assert.ok(companyRejected(reject,"Sector-12","Joe's Guns","money",1));
assert.ok(!companyRejected(reject,"Sector-12","Joe's Guns","rep",1));
assert.ok(!companyRejected(reject,"Sector-12","Joe's Guns","money",300000));
const secondReject=markRejectedCompany(reject,"Sector-12","Joe's Guns","money",300001,"preview rejection");
assert.equal(secondReject.until,900001);
assert.equal(secondReject.streak,2);
const fmSource=readFileSync(new URL("../faction-manager.js",import.meta.url),"utf8");
const apSource=readFileSync(new URL("../autopilot.js",import.meta.url),"utf8");
assert.ok(fmSource.includes("infiltration_eta: makeInstallSnapshot("));
assert.ok(apSource.includes("const thresholds=installThresholds(options,{node:resetInfo.currentNode"));
console.log("Shared manager policy, thresholds, stale snapshot, conservative rates, budget/price/prerequisites, multiple providers/factions, market waits, and rep↔cash decision tests passed.");
