import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const original=readFileSync(new URL("../corp/corp-round3.js",import.meta.url),"utf8");
const snippet=original.slice(original.indexOf("    function adaptiveR3Decision("),original.indexOf("    function shouldAcceptPrivateOffer("));
assert.ok(snippet.length>100);
function fixture({rp=49500,rate=2,now=600,ta2=false,release=false,cash=3e12}={}){
 // ETA tests directly execute the exact function text used by native script.
 const research=new Set(["Hi-Tech R&D Laboratory","Market-TA.I",...(ta2?["Market-TA.II"]:[])]);
 let r3Updates=now/2,adaptiveRelease=release,adaptiveWaitDeadline=null;
 const researchSamples=[{gameSeconds:now-600,earned:rp+30000-600*rate},{gameSeconds:now,earned:rp+30000}];
 const C={DIV_TOBACCO:"Tobacco",CYCLE_SECS:10};
 const c={hasResearched:(_,name)=>research.has(name),getResearchCost:(_,name)=>name==="Market-TA.II"?50000:20000,getDivision:()=>({researchPoints:rp})};
 const adaptiveR3Decision=eval("("+snippet.trim()+")"); 
 return {decision:()=>adaptiveR3Decision(12e12,{funds:cash,revenue:1e8,expenses:1e7},2.5e12),
  advance:(seconds,remainingRp=rp)=>{r3Updates+=seconds/2; rp=remainingRp;
   const t=r3Updates*2;
   researchSamples.splice(0,researchSamples.length,{gameSeconds:t-600,earned:rp+30000-600*rate},{gameSeconds:t,earned:rp+30000});},
  buyTa2:()=>research.add("Market-TA.II"),release:()=>adaptiveRelease=true};
}
const h=fixture();const d=h.decision();assert.equal(d.hold,true); assert.ok(d.eta<d.waitBudget); assert.ok(d.incremental<d.benefit);
h.advance(d.waitBudget+1);const expired=h.decision();assert.equal(expired.hold,false);assert.match(expired.reason,/bounded hold budget exhausted/);
h.release();assert.match(h.decision().reason,/previously released/);
const acquired=fixture();assert.equal(acquired.decision().hold,true);acquired.buyTa2();assert.equal(acquired.decision().hold,false);assert.equal(acquired.decision().reason,"TA2 already researched");
const distant=fixture({rp:10000});assert.equal(distant.decision().hold,false);assert.match(distant.decision().reason,/research delay exceeds/);
const insolvent=fixture({cash:2e12});assert.equal(insolvent.decision().hold,false);assert.match(insolvent.decision().reason,/liquidity/);
// The experimental decision executes only after existing acceptance gates;
// acceptance itself continues to use same threshold confirmation.
const branch=original.slice(original.indexOf('if ((offer.round ?? 0) === round && shouldAcceptPrivateOffer'),original.indexOf('waitChecks++;',original.indexOf('if ((offer.round ?? 0) === round && shouldAcceptPrivateOffer')));
assert.ok(branch.indexOf('shouldAcceptPrivateOffer')<branch.indexOf('adaptiveR3Decision'));
assert.ok(branch.indexOf('adaptiveR3Decision')<branch.indexOf('confirmOffer(c,round,threshold)'));
console.log("Positive wait, TA2 acquired, deadline release, distant research, liquidity, invariant acceptance threshold: PASS");
console.log({hold:d,expired});
