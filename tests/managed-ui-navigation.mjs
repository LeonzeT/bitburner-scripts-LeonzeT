import assert from "node:assert/strict";
import {runSession} from "../Infil/direct-infil.js";
const company="Noodle Bar";
function fixture({wrongLocation=false,stuckIntro=false,stuckMap=false,unrelatedModal=false,initial="terminal",startingDifficulty=2.5}={}){
    let now=0,page=initial,cityClicks=0,mapClicks=0,infilClicks=0,starts=0,cancels=0,focusClicks=0;
    const btn=(text,onClick)=>({textContent:text,disabled:false,isConnected:true,"__reactProps$test":{onClick}});
    const marker={getAttribute:()=>company,click:()=>{mapClicks++;if(!stuckMap)page="company";}};
    const state={location:{name:wrongLocation?"Joe's Guns":company},level:1,maxLevel:5,startingDifficulty,results:"",
        gameStartTimestamp:-1,gameIds:[-1,-1,-1],stage:{onKey(){}},startInfiltration(){starts++},onSuccess(){},onFailure(){},cancel(){cancels++;}};
    const doc={querySelector(q){return q==="#terminal-input"&&page==="terminal"||q.includes("MuiModal-root")&&unrelatedModal?{}:null;},
        querySelectorAll(q){
            if(q==="h1,h2,h3,h4,h5,h6")return page==="intro"?[{textContent:"Infiltrating "+company,"__reactFiber$test":{memoizedProps:{state}}}]:
                page==="company"?[{textContent:"Toodlu Bar"}]:[];
            if(q==="[aria-label]")return page==="city"?[marker]:[];
            if(q==='button,[role="button"]')return [btn("City",()=>{cityClicks++;page="city";})];
            if(q==="button")return page==="focused"?[btn("Do something else simultaneously",()=>{focusClicks++;page="terminal";})]:page==="company"?[btn("Infiltrate Company",()=>{infilClicks++;if(!stuckIntro)page="intro";}),btn("Return to World",()=>page="city")]:
                page==="intro"?[btn("Start",()=>state.startInfiltration())]:[];
            if(q==="li")return page==="intro"?[{textContent:"Money: $1.000k"},{textContent:"Market demand: 100%"}]:[];
            return [];
        }};
    return {doc,params:{sleep:async n=>now+=n,now:()=>now,log:()=>{},bootstrap:true,priority:true,
        company,minCash:299000,autoStart:true,reward:"money",waitMs:15000},stats:()=>({page,cityClicks,mapClicks,infilClicks,starts,cancels}),focusClicks:()=>focusClicks};
}
let f=fixture(), result=await runSession(f.doc,f.params);
assert.match(result.error,/below the required minimum/);
assert.deepEqual(f.stats(),{page:"intro",cityClicks:1,mapClicks:1,infilClicks:1,starts:0,cancels:0});
f=fixture({initial:"company"});result=await runSession(f.doc,f.params);
assert.match(result.error,/below the required minimum/);assert.equal(f.stats().cityClicks,1);
f=fixture({startingDifficulty:3.3});result=await runSession(f.doc,{...f.params,maxFinalDifficulty:3.35});
assert.match(result.error,/late-floor difficulty exceeds/);assert.equal(f.stats().starts,0);
f=fixture({wrongLocation:true});result=await runSession(f.doc,f.params);
assert.match(result.error,/Unexpected company: Joe's Guns/);assert.equal(f.stats().starts,0);assert.equal(f.stats().cancels,1);
f=fixture({stuckIntro:true});result=await runSession(f.doc,f.params);
assert.match(result.error,/did not open/);assert.equal(f.stats().infilClicks,1);assert.equal(f.stats().cityClicks,1);
f=fixture({stuckMap:true});result=await runSession(f.doc,f.params);
assert.match(result.error,/did not converge/);assert.equal(f.stats().mapClicks,7);
f=fixture({unrelatedModal:true});result=await runSession(f.doc,{...f.params,waitMs:1000});
assert.match(result.error,/blocked by game dialog/);assert.equal(f.stats().cityClicks,0);
console.log("Animated company titles, wrong-location guard, bounded navigation, and unrelated modal safeguards passed.");

// A managed AP worker must not adopt a manual raid, even same-company,
// or background work which became focused after the native admission check.
f=fixture({initial:"intro"});result=await runSession(f.doc,{...f.params,managedUi:true});
assert.match(result.error,/Existing manual infiltration; left untouched/);
assert.equal(f.stats().starts,0);assert.equal(f.stats().cancels,0);
f=fixture({initial:"focused"});result=await runSession(f.doc,{...f.params,managedUi:true});
assert.match(result.error,/Focused work appeared; left untouched/);
assert.equal(f.focusClicks(),0);assert.equal(f.stats().cityClicks,0);
f=fixture();result=await runSession(f.doc,{...f.params,managedUi:true});
assert.match(result.error,/below the required minimum/);assert.equal(f.stats().infilClicks,1);
console.log("Managed UI ownership/focus controls preserve manual state and still navigate the worker-owned model.");
// A native hospitalization alert is recognized and closed only by exact text;
// an unrelated modal never gets dismissed by the solver.
let t=0,room="active",closed=0;
const guard={phase:0,guardingEndTime:1000,onKey(){throw Error("must not attack guarding");}};
const hospitalState={location:{name:company},level:13,maxLevel:15,results:"✓".repeat(12),gameStartTimestamp:1,
    gameIds:[1,2,3],stage:guard,startInfiltration(){},onSuccess(){},onFailure(){},cancel(){}};
const close={textContent:"",disabled:false,querySelector:q=>q.includes("CloseIcon")?{}:null,
    "__reactProps$test":{onClick:()=>{closed++;room="closed";}}};
const hospitalDoc={querySelector:q=>q.includes("MuiModal-root")&&room==="hospital"?{}:null,querySelectorAll(q){
    if(q===".MuiModal-root")return room==="hospital"?[{textContent:"Infiltration was cancelled because you were hospitalized",querySelectorAll:()=>[close]}]:[];
    if(q==="h1,h2,h3,h4,h5,h6")return room==="active"?[{textContent:"Level 13 / 15","__reactFiber$test":{memoizedProps:{state:hospitalState}}}]:[];
    return [];
}};
result=await runSession(hospitalDoc,{sleep:async n=>{t+=n;if(room==="active"){hospitalState.results+="✗";room="hospital";}},now:()=>t,
    log:()=>{},bootstrap:true,priority:true,company,autoStart:true,reward:"money",waitMs:1000});
assert.match(result.error,/hospitalized/);assert.equal(result.failedLevel,13);assert.match(result.failedStage,/guard distraction/);assert.equal(closed,1);
console.log("Actual closed-raid hospitalization regression, floor/stage diagnostics and exact notice dismissal passed.");
