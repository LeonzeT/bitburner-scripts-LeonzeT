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
