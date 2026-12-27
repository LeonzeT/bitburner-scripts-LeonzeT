import assert from 'node:assert/strict';
import {workerLease,handoff} from '../corp/lifecycle.js';
import {phaseWorker,stageRamNeed,reserveGap,readCorpRamGap,corpRamFile} from '../corp/ram-policy.js';
const phaseFiles=['corp-round1','corp-round2-buildout','corp-round2-wait','corp-round3','corp-autopilot'];
for(const name of phaseFiles){
 const path='corp/'+name+'.js',file='/Temp/'+name+'.lock.txt';
 let disk={},procs=[],exits=[];
 const ns=pid=>({pid,getHostname:()=> 'home',getScriptName:()=>path,
    ps:()=>procs,read:k=>disk[k]||'',write:(k,v)=>disk[k]=v,rm:k=>delete disk[k]});
 // Exact restart: saved lock points at current process' reused PID.
 disk[file]=JSON.stringify({pid:11,host:'home',file:path,started:1});
 procs=[{pid:11,filename:'/ '+path}];procs[0].filename='/'+path;
 const first=workerLease(ns(11),file);assert.ok(first.acquireLock(),name+' self-reused PID');
 // A real duplicate with different args or slash variation cannot claim it.
 procs.push({pid:12,filename:path,args:['--debug']});
 const second=workerLease(ns(12),file);assert.equal(second.acquireLock(),false);
 const firstRecord=disk[file];
 first.releaseLock();assert.equal(disk[file],undefined);
 procs=[{pid:12,filename:path}];assert.ok(second.acquireLock());
 first.releaseLock();assert.ok(disk[file] && disk[file]!==firstRecord,'late cleanup must not erase newer lease');
 second.releaseLock();
 // Actual peer with no lock, and cross-stage mutation conflict.
 procs=[{pid:10,filename:path},{pid:11,filename:path}];
 assert.equal(workerLease(ns(11),file).acquireLock(),false);
 assert.equal(workerLease(ns(10),file).acquireLock(),true);
 procs=[{pid:12,filename:'corp/corp-round2-wait.js'},{pid:11,filename:path}];
 if(name!=='corp-round2-wait')assert.equal(workerLease(ns(11),file).acquireLock(),false);
}
let calls=[],processes=[];
const ns={pid:8,getHostname:()=> 'home',getScriptName:()=> 'corp/corp-setup.js',
  ps:()=>processes,getScriptRam:f=>f.includes('setup')?75:465,
  getServerMaxRam:()=>512,getServerUsedRam:()=>100,tprint:x=>calls.push(x),
  spawn:(f,opts,...args)=>calls.push({f,opts,args})};
assert.equal(handoff(ns,'corp/corp-round1.js',['--debug']),true);
assert.deepEqual(calls.at(-1),{f:'corp/corp-round1.js',opts:{threads:1,spawnDelay:0,preventDuplicates:true},args:['--debug']});
calls=[];assert.equal(handoff({...ns,getServerUsedRam:()=>140},'corp/corp-round1.js'),false);
assert.ok(calls[0].includes('waiting'));
processes=[{pid:9,filename:'corp/corp-round2-wait.js'}];
assert.equal(handoff(ns,'corp/corp-round1.js'),false);
let ram=n=>({'corp':4,'corp-setup':75,'corp-round1':465,'corp-round2-buildout':600,'corp-round2-wait':800,'corp-round3':700,'corp-autopilot':500})[n];
assert.equal(stageRamNeed('corp-round1',ram),497);
assert.equal(stageRamNeed('corp-round2-wait',ram),832);
assert.equal(stageRamNeed('corp-autopilot',ram),532);
assert.equal(reserveGap(497,0,512),496);
assert.equal(reserveGap(497,465,512),31);
assert.equal(reserveGap(497,0,256),0);
assert.deepEqual([0,1,2,3,4,5,10].map(p=>phaseWorker(p,false)),['corp-round1','corp-round1','corp-round1','corp-round2-buildout','corp-round2-wait','corp-round3','corp-autopilot']);
const now=1234567;
for (const [record,expect] of [[{time:now,gap:200},200],[{time:now-180000,gap:200},0],[{time:now+1,gap:200},0],[{time:now,gap:-4},0],[null,0]])assert.equal(readCorpRamGap({read:()=>JSON.stringify(record)},now),expect);
console.log('Corporation recovery: all five locks, true duplicates, cross-stage conflict, stale owner, late cleanup, non-overlapping handoffs, RAM policy passed.');

const {planAgriSupply}=await import('../corp/round1-supply.js');
// Live-like 100% warehouse: 68% boosters, 32% Water/Chemicals.
const inputs=[{name:'Water',coeff:.5,size:.05,stored:3908,target:4000},
              {name:'Chemicals',coeff:.2,size:.05,stored:1425,target:1600}];
const blocked=planAgriSupply({capacity:840,used:840,prod:114,cycle:10,refresh:20,inputs,outputSize:.08});
assert.ok(blocked.pressured&&blocked.reserve>=114*10*(.08-(.5*.05+.2*.05)));
assert.ok(blocked.orders.every(x=>x.buy===0&&x.sell));
assert.ok(blocked.orders[0].keep>=114*.5*10);
assert.ok(blocked.orders[1].keep>=114*.2*10);
const freed=blocked.orders.reduce((s,x,i)=>s+(inputs[i].stored-x.keep)*inputs[i].size,0);
assert.ok(freed+1e-6>=Math.min(blocked.reserve,inputs.reduce((s,x)=>s+x.stored*x.size,0)-114*10*1.25*(.5*.05+.2*.05)));
const healthy=planAgriSupply({capacity:840,used:500,prod:114,cycle:10,refresh:20,inputs:inputs.map(x=>({...x,stored:0})),outputSize:.08});
assert.ok(!healthy.pressured&&healthy.orders.every(x=>!x.sell));
assert.ok(healthy.orders.reduce((s,x,i)=>s+x.buy*20*inputs[i].size,0)<=healthy.buySpace+1e-6);
const tiny=planAgriSupply({capacity:100,used:90,prod:1000,cycle:10,refresh:20,inputs:inputs.map(x=>({...x,stored:1})),outputSize:.08});
assert.ok(tiny.orders.every(x=>Number.isFinite(x.buy)&&x.buy>=0&&x.keep>=0));
console.log('Full warehouse recovery and input reservation regression passed.');

const {boundedSellOrder}=await import('../corp/round1-supply.js');
assert.deepEqual(boundedSellOrder(1000,250,10),{amount:'MAX-75',keep:750});
assert.equal(boundedSellOrder(750,0,10).amount,'0');
// 84% boost-only saturation: observed 49/s per product/city vs earlier
// about 122/s; calculate the actual input and NET growth budget.
const liveInputs=inputs.map(x=>({...x,stored:0,target:122*x.coeff*10}));
const live=planAgriSupply({capacity:840,used:706,prod:122,cycle:10,refresh:10,inputs:liveInputs,outputSize:.08});
const rates=live.orders.map((x,i)=>x.buy/liveInputs[i].coeff);
assert.ok(Math.min(...rates)>100,'supply should support over 100 units/s per product');
const purchase=live.orders.reduce((s,x,i)=>s+x.buy*10*liveInputs[i].size,0);
const netGrowth=Math.min(...rates)*10*(.08-(.5*.05+.2*.05));
assert.ok(purchase+netGrowth<=840-706+1e-6,'one purchase plus production must fit');
console.log('Round 1 net-space and bounded boost trimming tests passed.');

const {agriProductionPotential}=await import('../corp/round1-supply.js');
assert.equal(agriProductionPotential({},10,4),0);
assert.ok(agriProductionPotential({Operations:100,Engineer:100,Management:100},100,0)>40);
assert.ok(agriProductionPotential({Operations:100,Engineer:100,Management:100},100,4)>agriProductionPotential({Operations:100,Engineer:100,Management:100},100,0));

// Test each resume state, including after PURCHASE. Only a fresh START
// is a valid inventory sampling window for the following purchase.
const {awaitSupplyWindow}=await import('../corp/round1-supply.js');
const cycleStates=['START','PURCHASE','PRODUCTION','EXPORT','SALE'];
for(let start=0;start<cycleStates.length;start++){
    let index=start, count=0;
    await awaitSupplyWindow(async()=>{assert.ok(++count<=5);return cycleStates[index++%5];});
    assert.equal(cycleStates[(index-1)%5],'START');
}
// If a post-purchase inventory of 100 units is sampled for the next order,
// current-cycle consumption makes that subtraction stale. Aligning with
// START instead sees zero and supplies a full cycle rather than alternation.
let stateIndex=2, stored=100;
await awaitSupplyWindow(async()=>{const state=cycleStates[stateIndex++%5];if(state==='PRODUCTION')stored=0;return state});
assert.equal(stored,0);
const aligned=planAgriSupply({capacity:840,used:660,prod:20,inputs:[{name:'Water',coeff:.5,size:.05,stored,target:100},{name:'Chemicals',coeff:.2,size:.05,stored,target:40}],outputSize:.08});
assert.equal(aligned.orders[0].buy,10);
assert.equal(aligned.orders[1].buy,4);
console.log('Purchase-aligned supply sampling passes every restart-state test.');

// Phase 4 native telemetry: 96.2% average fill with 90,828 Water and
// 25,769 Chemicals across 6 cities. Model a saturated city and ensure
// inherited Round 1 supply logic sells only surplus and preserves inputs.
const r2Inputs=[
    {name:'Water',coeff:.5,size:.05,stored:90828/6,target:285*.5*10},
    {name:'Chemicals',coeff:.2,size:.05,stored:25769/6,target:285*.2*10},
];
const r2Plan=planAgriSupply({capacity:2000,used:2000,prod:285,cycle:10,refresh:10,inputs:r2Inputs,outputSize:.08});
assert.ok(r2Plan.pressured && r2Plan.orders.every(o=>o.buy===0));
assert.ok(r2Plan.orders.some(o=>o.sell));
assert.ok(r2Plan.orders.every((o,i)=>o.keep>=285*r2Inputs[i].coeff*10));
console.log('Phase 4 saturated Agriculture input recovery passed.');
