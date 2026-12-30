// Experimental economic model for Bitburner 3.0.2, not a live controller.
// The official Infiltration state timestamps market change at game start, not
// reward collection. All time inputs here are seconds unless stated otherwise.
import { CITY, cashAtFullDemand } from "./bootstrap-policy.js";
export const DECAY = .02;
export const MARKET_FACTOR = .001;
export function decayedFloors(floors,elapsed) {
    return Math.max(0,floors)*Math.exp(-DECAY*Math.max(0,elapsed));
}
export function demandFromFloors(floors) {
    return Math.max(0,1-MARKET_FACTOR*Math.max(0,floors)**2);
}
export function fullDemandRep(security,floors,multi=1,augmentationMultiplier=1,intelligence=0) {
    const reward=Math.max(0,Math.min(3,security-465**.9/250-intelligence/1600));
    const balance=security<4?.45:security<5?.4:security<7?.35:security<12?.3:security<14?.26:security<15?.25:.2;
    return (reward+1)**1.1 * security**1.1 * balance * 30 * floors * 1.005**floors * multi * augmentationMultiplier;
}
// Before each regularly spaced infiltration, the exact stationary demand
// accumulator is n/(exp(lambda*period)-1). At very large periods it tends to 0.
export function steadyRate(gross,floors,period) {
    if (!(period>0)) return 0;
    const before=floors/Math.expm1(DECAY*period);
    return gross*demandFromFloors(before)/period;
}
export function optimalPeriod(gross,floors,minDuration) {
    if (!(gross>0&&floors>0&&minDuration>0)) return null;
    // Unimodal positive branch; dense coarse search followed by local refinement.
    // Upper bound (>= 300 s): all ordinary scenarios have no benefit from waiting that long.
    const maxPeriod=Math.max(300,minDuration*2);
    let bestPeriod=minDuration,bestRate=steadyRate(gross,floors,minDuration);
    for(let i=0;i<=Math.ceil((maxPeriod-minDuration)*10);i++){
        const t=minDuration+i/10;
        const r=steadyRate(gross,floors,t);
        if(r>bestRate){bestPeriod=t;bestRate=r;}
    }
    const coarse=bestPeriod;
    for(let i=-100;i<=100;i++){
        const t=Math.max(minDuration,coarse+i/1000);
        const r=steadyRate(gross,floors,t);
        if(r>bestRate){bestPeriod=t;bestRate=r;}
    }
    const targetFloors=floors/Math.expm1(DECAY*bestPeriod);
    return {period:bestPeriod,rate:bestRate,minimumActualDemand:demandFromFloors(targetFloors),targetFloors};
}
export function marketWait(floors,targetFloors){
    if (floors<=targetFloors)return 0;
    if (!(targetFloors>0))return Infinity;
    return Math.log(floors/targetFloors)/DECAY;
}
export function candidates({city,skills,multiplier=1,mode="money",maxFloors=25,secondsPerFloor=2.5,navigationSeconds=3}){
    if(!skills || !(multiplier>0) || !Number.isFinite(multiplier))return [];
    const names=["strength","defense","dexterity","agility","charisma"];
    if(names.some(k=>!Number.isFinite(skills[k])||skills[k]<0)||!(Number.isFinite(skills.intelligence??0)))return [];
    const reduction=(names.reduce((a,k)=>a+skills[k],0))**.9/250+(skills.intelligence??0)/1600;
    return (CITY[city]||[]).map(([name,security,floors])=>({name,security,floors,difficulty:Math.max(0,security-reduction)}))
        .filter(x=>x.difficulty<3.5&&x.floors<=maxFloors)
        .map(x=>{
            const gross=mode==="money"?cashAtFullDemand(x.security,x.floors,multiplier,skills.intelligence??0):fullDemandRep(x.security,x.floors,multiplier,1,skills.intelligence??0);
            const duration=navigationSeconds+secondsPerFloor*x.floors;
            return {...x,gross,duration,optimal:optimalPeriod(gross,x.floors,duration)};
        });
}
// Cash mode uses measured passive income only as a significance threshold, not as
// a loss: background income remains running. Reputation is evaluated separately
// in rep/s, never converted to an arbitrary dollar value.
export function chooseAdaptivePlan({targets,marketFloors=0,idleSeconds=Infinity,currentWork,uiBusy=false,
    mode="money",incomeRate=0,minCash=1e6,minIncomeFraction=.2,remainingReputation=Infinity}){
    if(uiBusy||currentWork!==null||!Array.isArray(targets)||!(idleSeconds>0))return {action:"defer",reason:"not confirmed idle"};
    if(mode==="money"&&(!Number.isFinite(incomeRate)||incomeRate<0))return {action:"defer",reason:"income not measured"};
    const viable=targets.flatMap(target=>{
        if(!target.optimal||target.duration>idleSeconds)return [];
        const wait=marketWait(marketFloors,target.optimal.targetFloors);
        const expected=target.gross*demandFromFloors(decayedFloors(marketFloors,wait));
        if(wait+target.duration>idleSeconds || (mode==="money"&&(expected<minCash||target.optimal.rate<incomeRate*minIncomeFraction)))
            return [];
        if(mode==="rep"&&!(remainingReputation>0))return [];
        // If a rep goal is close, count only the rep actually needed. No overshoot reward.
        const effective=mode==="rep"?Math.min(expected,remainingReputation):expected;
        return [{target,wait,expected,score:effective/(wait+target.duration)}];
    });
    viable.sort((a,b)=>b.score-a.score);
    if(!viable.length)return {action:"defer",reason:"no feasible worthwhile company"};
    const best=viable[0];
    return {action:best.wait>.01?"wait":"run",...best};
}

// Infer the market accumulator from an observed nonnegative preview. If market
// demand displayed zero, the exact accumulator is unknowable; skip for at least
// one decay half-life instead of underestimating it.
export function estimateMarket(telemetry,now,reset) {
    if(!telemetry||!Number.isFinite(telemetry.start)||telemetry.start<reset||
       telemetry.start>now||!Number.isFinite(telemetry.demand))return {floors:0,known:false};
    if(telemetry.demand<=0 && now-telemetry.start<60000)return {floors:Infinity,known:false};
    const before=Math.sqrt(Math.max(0,1-Math.min(1,telemetry.demand))/MARKET_FACTOR);
    const added=telemetry.completed===1?Math.max(0,Number(telemetry.floors)||0):0;
    return {floors:decayedFloors(before+added,(now-telemetry.start)/1000),known:telemetry.demand>0};
}
const INCOME_KEYS=["hacking","gang","corporation","stock","darknet","bladeburner","hacknet","crime","sleeves","work","codingcontract"];
export function sampleIncome(previous,current,time) {
    if(!current||!Number.isFinite(time))return {sample:null,rate:null};
    const sample={time,values:Object.fromEntries(INCOME_KEYS.map(k=>[k,Number(current[k]||0)]))};
    const dt=(time-(previous?.time??time))/1000;
    if(!(dt>=10) || dt>300 || INCOME_KEYS.some(k=>!Number.isFinite(sample.values[k])||!Number.isFinite(previous?.values?.[k])))
        return {sample,rate:null};
    const rate=INCOME_KEYS.reduce((a,k)=>a+Math.max(0,sample.values[k]-previous.values[k]),0)/dt;
    return {sample,rate};
}
