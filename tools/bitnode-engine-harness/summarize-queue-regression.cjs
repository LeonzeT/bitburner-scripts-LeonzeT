// Exact same-seed full checkpoint parity; historical fingerprints guard workload drift.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=process.argv[2];
const reference=require("./queue-regression-reference.json");
const canon=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
function hash(x){let h=14695981039346656037n;let s=canon(x);for(let i=0;i<s.length;i++)h=BigInt.asUintN(64,(h^BigInt(s.charCodeAt(i)))*1099511628211n);return h.toString(16).padStart(16,"0")}
function read(seed,variant){
    const dir=path.join(root,`s${seed}-v${variant}`);
    const result=JSON.parse(fs.readFileSync(path.join(dir,"workload.json"),"utf8"));
    const rows=fs.readFileSync(path.join(dir,"samples.jsonl"),"utf8").trim().split("\n").map(JSON.parse);
    const log=fs.readFileSync(path.join(dir,"runner.log"),"utf8");
    const logs=tag=>log.split("\n").filter(l=>l.includes(tag+" {")).map(l=>JSON.parse(l.slice(l.indexOf(tag+" {")+tag.length+1)));
    assert.equal(rows.length,70);
    assert.deepEqual(rows,logs("HACK_SAMPLE"));
    const resets=logs("NATIVE_AUG_RESET");
    assert.equal(resets.length,1);
    assert.deepEqual(resets,result.resetHistory);
    assert.equal(result.seed,reference.seeds[seed].rng);
    assert.equal(result.duration,12600);
    assert.equal(result.cycleCount,63000);
    assert.equal(result.preimportRng,true);
    assert.equal(result.workerMapRealm,true);
    assert.equal(result.terminalNativeError,null);
    assert.equal(result.nodeTransition,null);
    for(const k of ["errors","consoleErrors","nativeErrors"])assert.equal(result[k].length,0,k);
    assert.deepEqual(rows.map(x=>({seconds:x.seconds,digest:hash(x)})),reference.seeds[seed].checkpoints,"Historical checkpoint fingerprint disagreement");
    assert.equal(hash(resets[0]),reference.seeds[seed].resetDigest);
    const perf=logs("PERF_TIMING");
    assert.equal(perf.length,70);
    let elapsed=perf.reduce((s,x)=>s+x.advanceMs+x.observeMs+x.journalMs,0);
    return {rows,resets,result,elapsed};
}
for(const seed of [0,42]){
    const a=read(seed,0),b=read(seed,1);
    assert.deepEqual(a.rows,b.rows);
    assert.deepEqual(a.resets,b.resets);
    assert.equal(a.result.seed,b.result.seed);
    console.log("QUEUE_REGRESSION_PAIR "+JSON.stringify({seed,checkpoints:70,resets:1,rng:a.result.seed,baselineHostMs:a.elapsed,candidateHostMs:b.elapsed,speedup:a.elapsed/b.elapsed,endCash:a.result.ending.cash,endHack:a.result.ending.hack,exact:true,historicalFingerprintsMatch:true}));
}
console.log("QUEUE_REGRESSION_GATE "+JSON.stringify({status:"exact-parity",pairs:2,rowsPerArm:70,historicalRun:reference.historicRun}));
