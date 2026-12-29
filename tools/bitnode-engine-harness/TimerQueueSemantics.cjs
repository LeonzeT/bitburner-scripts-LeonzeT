// Standalone pinned Sinon semantic fixture; no game/progression claims.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const FakeTimers=require("@sinonjs/fake-timers");
const counters=()=>({scans:0,visits:0,eligible:0,comparisons:0,maxVisited:0,fired:0,adds:0,hostYields:0});
async function scenario(seed,stress){
    const clock=FakeTimers.createClock(1767225600000);
    clock.__runnerQueueStats=counters();
    const events=[];
    let state=(12345678+seed)>>>0;
    const record=label=>{
        state=(Math.imul(state,1664525)+1013904223)>>>0;
        events.push({label,now:clock.now,state});
    };
    const canceled=clock.setTimeout(()=>record("must-not-fire"),10);
    clock.setTimeout(()=>{record("cancel-before-tie");clock.clearTimeout(canceled);},1);
    clock.setImmediate(()=>{record("immediate");clock.nextTick(()=>record("nextTick-from-immediate"));});
    const refresh=clock.setTimeout(()=>record("refreshed"),4);
    clock.setTimeout(()=>{record("refresh");if(refresh.refresh)refresh.refresh();},2);
    clock.setTimeout(()=>{
        record("tieA");clock.setTimeout(()=>record("nested-zero-delay"),0);
        Promise.resolve().then(()=>{record("native-promise");clock.setTimeout(()=>record("promise-scheduled-zero"),0);});
    },5);
    clock.setTimeout(()=>record("tieB"),5);
    let count=0;
    const repeating=clock.setInterval(()=>{record("interval"+(++count));if(count===3)clock.clearInterval(repeating);},3);
    clock.nextTick(()=>record("nextTick-initial"));
    if(typeof clock.queueMicrotask==="function")clock.queueMicrotask(()=>record("queued-microtask"));
    clock.setTimeout(()=>{record("clock-forward");clock.setSystemTime(clock.now+20);record("clock-forward-after");},12);
    clock.setTimeout(()=>{record("clock-back");clock.setSystemTime(clock.now-7);record("clock-back-after");},18);
    if(stress){
        const handles=[];
        for(let i=0;i<512;i++){
            // Mostly same due times, creation-order ties, cancellation and refresh.
            const h=clock.setTimeout(()=>{record("stress:"+i);if(i%23===0)clock.setTimeout(()=>record("stress-nested:"+i),0);},25+i%8);
            handles.push(h);
        }
        clock.setTimeout(()=>{
            record("stress-cancel-refresh");
            for(let i=0;i<handles.length;i++){
                if(i%11===0)clock.clearTimeout(handles[i]);
                else if(i%17===0&&handles[i].refresh)handles[i].refresh();
            }
        },21);
    }
    clock.tick(1); // sync path remains native and unchanged
    await clock.tickAsync(80);
    clock.setTimeout(()=>{record("throws");throw new Error("fixture-error");},1);
    clock.setTimeout(()=>record("after-throw"),2);
    try{await clock.tickAsync(10);}catch(e){record("caught:"+e.message);}
    await clock.runToLastAsync();
    assert(events.length>10);
    assert(!events.some(e=>e.label==="must-not-fire"));
    return {seed,stress,events,finalNow:clock.now,finalRng:state,pending:clock.countTimers(),stats:clock.__runnerQueueStats};
}
(async()=>{
    const result=[];
    for(const seed of [0,42])for(const stress of [false,true])result.push(await scenario(seed,stress));
    fs.writeFileSync(process.env.HACK_SEMANTICS_OUT,JSON.stringify(result,null,2));
    console.log("QUEUE_SEMANTICS",JSON.stringify(result.map(x=>({seed:x.seed,stress:x.stress,events:x.events.length,finalNow:x.finalNow,finalRng:x.finalRng,pending:x.pending,stats:x.stats}))));
})().catch(err=>{console.error(err);process.exitCode=1;});
