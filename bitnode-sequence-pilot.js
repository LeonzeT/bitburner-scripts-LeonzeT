// Experimental plan selector. All levels stay integers; never encode SF12.10 as 12.1.
export const LEGACY_TARGETS = Object.freeze("4.3,1.2,5.1,3.3,1.3,2.1,10.1,8.2,13.1,7.1,9.1,14.2,2.3,5.3,11.3,14.3,13.3,9.2,9.3,10.3,6.3,7.3,8.3,12.*".split(","));
export const REORDERED_PREFIX = Object.freeze("4.3,1.2,5.1,2.1,1.3,3.3,10.1,8.1,7.1,9.2,11.1".split(","));
export const COMMON_PREFIX = Object.freeze({1:2,4:3,5:1});
export const TIER1_COMMON = Object.freeze({1:3,2:1,3:3,4:3,5:1});

// BN15's ordinary daemon route is not presumed viable; a Labyrinth-specific
// completion strategy would need its own native acceptance test first.
export function parseTarget(token) {
    if(typeof token!=="string") throw Error("Source-file targets must be strings declaring integer levels, not decimals.");
    const m=/^([1-9]\d*)\.([1-9]\d*|\*)$/.exec(token);
    if(!m) throw Error("Invalid Source-File target: "+token);
    const node=Number(m[1]), forever=m[2]==="*", level=forever?null:Number(m[2]);
    if(!Number.isSafeInteger(node)||node<1||node>15||node===15) throw Error("Unsupported automatic BitNode: "+node);
    if(forever&&node!==12) throw Error("Only BN12 can repeat indefinitely.");
    if(!forever&&(!Number.isSafeInteger(level)||level<1||(node!==12&&level>3))) throw Error("Invalid finite level: "+token);
    return Object.freeze({node,level,forever,token});
}
export function normalizeInventory(owned) {
    const entries=owned instanceof Map?[...owned]:Object.entries(owned??{});
    const result={};
    for(const [key,value] of entries) {
        const node=Number(key),level=Number(value);
        if(!Number.isSafeInteger(node)||node<1||node>15||!Number.isSafeInteger(level)||level<0||(node!==12&&level>3)) throw Error("Invalid inventory entry: "+key+"="+value);
        if(level>0) result[node]=level;
    }
    return result;
}
export function parsePlan(tokens) {
    if(typeof tokens==="string") tokens=tokens.split(",");
    if(!Array.isArray(tokens)||tokens.length===0) throw Error("Empty sequence.");
    let previous={};
    return Object.freeze(tokens.map((token,i)=>{
        const target=parseTarget(token);
        if(target.forever&&i!==tokens.length-1) throw Error("Infinite repetition must be last.");
        if(!target.forever&&target.level<=(previous[target.node]??0)) throw Error("Repeated or decreasing target: "+token);
        if(!target.forever) previous[target.node]=target.level;
        return target;
    }));
}
function restoredTargets() {
    // The provisional prefix is followed by the remaining existing targets in
    // original relative order, skipping levels already reached by that prefix.
    const reached={};
    for(const token of REORDERED_PREFIX) {
        const t=parseTarget(token);
        reached[t.node]=t.level;
    }
    return [...REORDERED_PREFIX,...LEGACY_TARGETS.filter(token=>{
        const t=parseTarget(token);
        return t.forever||t.level>(reached[t.node]??0);
    })];
}
export const REORDERED_TARGETS=Object.freeze(restoredTargets());
export function planFor(name) {
    if(name==="legacy") return parsePlan(LEGACY_TARGETS);
    if(name==="reordered") return parsePlan(REORDERED_TARGETS);
    throw Error("Unknown sequence pilot: "+name);
}
export function projectVictory(owned,currentNode) {
    const result=normalizeInventory(owned),node=Number(currentNode);
    if(!Number.isSafeInteger(node)||node<1||node>14) throw Error("Cannot project unsupported automatic victory: "+node);
    const n=(result[node]??0)+1;
    result[node]=node===12?n:Math.min(3,n);
    return result;
}
// completingNode is supplied by autopilot when selecting its NEXT node. The
// runner selects the FIRST node with no projected (unearned) credit.
export function nextTarget(plan,owned,completingNode=null) {
    const levels=completingNode===null?normalizeInventory(owned):projectVictory(owned,completingNode);
    return plan.find(t=>t.forever||(levels[t.node]??0)<t.level)??null;
}
export function sameInventory(a,b) {
    const x=normalizeInventory(a),y=normalizeInventory(b);
    const keys=new Set([...Object.keys(x),...Object.keys(y)]);
    return [...keys].every(k=>(x[k]??0)===(y[k]??0));
}
export function expandToInventory(plan,initial,target,maxSteps=100) {
    let owned=normalizeInventory(initial),steps=[];
    while(!sameInventory(owned,target)) {
        const step=nextTarget(plan,owned);
        if(!step||step.forever||steps.length>=maxSteps) throw Error("No finite exact common inventory encountered");
        const level=(owned[step.node]??0)+1;
        steps.push(`${step.node}.${level}`);
        owned=projectVictory(owned,step.node);
        const wanted=normalizeInventory(target);
        if(Object.keys(owned).some(k=>owned[k]>(wanted[k]??0))) throw Error("Plan passed target inventory: "+JSON.stringify(owned));
    }
    return steps;
}
