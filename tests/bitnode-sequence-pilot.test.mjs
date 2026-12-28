import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const fromFile=async path=>import("data:text/javascript;base64,"+Buffer.from(readFileSync(new URL(path,import.meta.url))).toString("base64"));
const api=await fromFile("../bitnode-sequence-pilot.js");
const {makeSequenceObserver}=await fromFile("../tools/bitnode-sequence-harness/sequence-observer.js");
const {planFor,parsePlan,nextTarget,projectVictory,expandToInventory,COMMON_PREFIX,TIER1_COMMON,sameInventory}=api;
const original=["4.3","1.2","5.1","3.3","1.3","2.1","10.1","8.2","13.1","7.1","9.1","14.2","2.3","5.3","11.3","14.3","13.3","9.2","9.3","10.3","6.3","7.3","8.3","12.*"];
assert.deepEqual(api.LEGACY_TARGETS,original);
assert.deepEqual(api.REORDERED_TARGETS.slice(0,11),["4.3","1.2","5.1","2.1","1.3","3.3","10.1","8.1","7.1","9.2","11.1"]);
assert.deepEqual(api.REORDERED_TARGETS.slice(11),["8.2","13.1","14.2","2.3","5.3","11.3","14.3","13.3","9.3","10.3","6.3","7.3","8.3","12.*"]);
assert.deepEqual(expandToInventory(planFor("legacy"),COMMON_PREFIX,TIER1_COMMON),["3.1","3.2","3.3","1.3","2.1"]);
assert.deepEqual(expandToInventory(planFor("reordered"),COMMON_PREFIX,TIER1_COMMON),["2.1","1.3","3.1","3.2","3.3"]);
assert.equal(nextTarget(planFor("legacy"),TIER1_COMMON).node,10);
assert.equal(nextTarget(planFor("reordered"),TIER1_COMMON).node,10);
// The legacy decimal representation collapses levels >= 10; this pilot must not.
assert.equal(Number("12.10"),Number("12.1"));
assert.equal(nextTarget(parsePlan("12.10,12.*"),{12:9}).level,10);
assert.equal(nextTarget(parsePlan("12.10,12.*"),{12:10}).forever,true);
assert.equal(nextTarget(parsePlan("12.*"),{12:999999}).forever,true);
assert.equal(projectVictory({12:999999},12)[12],1000000);
assert.throws(()=>parsePlan([12.1]));assert.throws(()=>parsePlan("15.1"));
assert.throws(()=>parsePlan("12.*,1.1"));assert.throws(()=>parsePlan("3.4"));
assert.throws(()=>parsePlan("8.2,8.1"));assert.throws(()=>parsePlan("8.*"));
assert.throws(()=>projectVictory({},15));
for(const name of ["legacy","reordered"]){
    const plan=planFor(name),start=nextTarget(plan,COMMON_PREFIX).node;
    let state={node:start,nodeReset:1000,owned:{...COMMON_PREFIX}};
    const observer=makeSequenceObserver(api,plan,TIER1_COMMON,state);
    assert.equal(observer.observe({...state,observedAt:1001}),null);
    const expected=expandToInventory(plan,COMMON_PREFIX,TIER1_COMMON);
    for(let i=0;i<expected.length;i++){
        const earned=projectVictory(state.owned,state.node),dest=nextTarget(plan,earned).node;
        state={node:dest,nodeReset:state.nodeReset+1000,owned:earned,observedAt:state.nodeReset+1001};
        const event=observer.observe(state);
        assert.equal(event.credit,expected[i]);assert.equal(event.verified,true);assert.equal(event.goalReached,i===4);
        if(name==="legacy"&&i<2)assert.equal(event.from,event.to); // real BN3 repeats must count.
    }
    assert.equal(sameInventory(state.owned,TIER1_COMMON),true);
    assert.equal(observer.events.length,5);
}
const p=planFor("legacy");
const initial={node:3,nodeReset:1000,owned:{...COMMON_PREFIX}};
const won=projectVictory(initial.owned,3);
for(const bad of [
    {node:3,nodeReset:2000,owned:initial.owned}, // no credit / flume
    {node:1,nodeReset:2000,owned:won}, // wrong destination
    {node:3,nodeReset:1000,owned:won}, // no native node reset
    {node:3,nodeReset:2000,owned:{...won,10:1}}, // fictitious extra credit
]){
    const o=makeSequenceObserver(api,p,TIER1_COMMON,initial);
    assert.equal(o.observe(bad).verified,false);
}
const autopilot=readFileSync(new URL("../autopilot.js",import.meta.url),"utf8");
assert.match(autopilot,/\['bn-sequence-pilot', ''\]/);
assert.match(autopilot,/sequenceNextTarget\(sequencePlanFor\(sequenceName\),dictOwnedSourceFiles,resetInfo.currentNode\)/);
assert.match(autopilot,/ns.write\('\/Temp\/bn-sequence-selection.txt'/);
assert.match(autopilot,/defaultBnOrder.find\(v => v - Math.floor\(v\)/); // untouched default fallback
console.log("SEQUENCE_STATIC_GATE exact target orders, common inventory, integer repeat, native observer positive/negative fixtures, opt-in wiring passed");
