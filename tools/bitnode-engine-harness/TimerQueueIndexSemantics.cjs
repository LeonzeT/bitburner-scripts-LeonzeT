// Bounded pinned Sinon differential test; real callback/promise semantics.
const assert=require("node:assert/strict"),fs=require("node:fs"),FakeTimers=require("@sinonjs/fake-timers");
const out=process.env.HACK_INDEX_OUT;
function rng(seed){let state=(12345678+seed)>>>0;return {next(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state;},state:()=>state};}
async function mutation(seed){
    const random=rng(seed),clock=FakeTimers.createClock(1767225600000);
    clock.__runnerIndexStats={};const events=[],handles=[],intervals=[];
    let eventState=seed>>>0;
    const record=label=>{eventState=(Math.imul(eventState,1664525)+1013904223)>>>0;events.push({label,at:clock.now,eventState});};
    const make=(i,d)=>clock.setTimeout(()=>{
        record("timeout:"+i);
        if(i%19===0)clock.setTimeout(()=>record("nested:"+i),0);
        if(i%23===0)Promise.resolve().then(()=>{record("promise:"+i);clock.setImmediate(()=>record("promise-immediate:"+i));});
        if(i%31===0)clock.nextTick(()=>record("nexttick:"+i));
        if(i%37===0&&handles.length)clock.clearTimeout(handles[(i*7)%handles.length]);
    },d);
    for(let i=0;i<1200;i++)handles.push(make(i,i%5===0?40:random.next()%200));
    for(let i=0;i<40;i++)clock.setImmediate(()=>record("immediate:"+i));
    for(let i=0;i<12;i++){
        let n=0;const h=clock.setInterval(()=>{record("interval:"+i+":"+n);if(++n===4)clock.clearInterval(h);},3+i);
        intervals.push(h);
    }
    // Build index; a mix of removals, rekeys and adding timers between ticks.
    await clock.tickAsync(1);
    for(let j=0;j<120;j++){
        const i=random.next()%handles.length;
        if(j%4===0)clock.clearTimeout(handles[i]);
        if(j%4===1&&handles[i]?.refresh)handles[i].refresh();
        if(j%4===2)handles.push(make(2000+j,random.next()%80));
        if(j%4===3)clock.setImmediate(()=>record("mutating-immediate:"+j));
        if(j%17===0){clock.setSystemTime(clock.now+(j%2===0?17:-11));record("shift:"+j);}
        if(j%29===0){clock.jump(3);record("jump:"+j);}
        if(j%3===0){clock.tick(random.next()%4);await Promise.resolve();}
        else await clock.tickAsync(random.next()%5);
    }
    for(const h of intervals)clock.clearInterval(h);
    await clock.runToLastAsync();
    await Promise.resolve();await clock.runToLastAsync();
    // Expired handle revival, canceled handle revival, and reset/revival.
    let revived=0;
    const fire=clock.setTimeout(()=>{revived++;record("revive-fired");},2);
    await clock.tickAsync(2);if(fire.refresh)fire.refresh();
    await clock.tickAsync(2);
    const canceled=clock.setTimeout(()=>record("revive-canceled"),3);
    clock.clearTimeout(canceled);if(canceled.refresh)canceled.refresh();
    await clock.tickAsync(3);
    const stale=clock.setTimeout(()=>record("revive-reset"),4);
    clock.reset();record("reset");if(stale.refresh)stale.refresh();
    await clock.tickAsync(4);
    // jump coalesces old timestamps; immediate/createdAt/id still order ties.
    clock.setTimeout(()=>record("jump-old"),1);
    clock.tick(0);clock.setTimeout(()=>record("jump-new"),2);
    clock.setImmediate(()=>record("jump-immediate"));
    clock.jump(10);await Promise.resolve();
    // Explicit clock.now move makes a prior timer out-of-range. Never discard it.
    const overdue=clock.setTimeout(()=>record("overdue"),1);
    clock.setTimeout(()=>record("eligible"),10);
    clock.now+=5;await clock.tickAsync(5);
    clock.now-=10;await clock.tickAsync(10);
    clock.clearTimeout(overdue);
    // Negative/throw behavior and type mismatch must remain native.
    const wrong=clock.setTimeout(()=>record("wrong-type-kept"),3);
    try{clock.clearImmediate(wrong);}catch(e){record("typeerror:"+e.message);}
    clock.setTimeout(()=>{record("throw");throw Error("fixture-error");},1);
    clock.setTimeout(()=>record("after-error"),2);
    try{await clock.tickAsync(5);}catch(e){record("caught:"+e.message);}
    await clock.runToLastAsync();
    assert(events.length>700);
    assert(events.some(e=>e.label==="eligible")&&events.some(e=>e.label==="overdue"));
    assert.equal(clock.countTimers(),0);
    return {seed,events,finalNow:clock.now,random:random.state(),eventState,revived,pending:clock.countTimers(),stats:clock.__runnerIndexStats};
}
(async()=>{
    const result=[];
    for(const seed of [0,42,126])result.push(await mutation(seed));
    fs.writeFileSync(out,JSON.stringify(result));
    console.log("INDEX_SEMANTICS "+JSON.stringify(result.map(x=>({seed:x.seed,eventCount:x.events.length,finalNow:x.finalNow,eventState:x.eventState,random:x.random,stats:x.stats}))));
})().catch(e=>{console.error(e);process.exitCode=1;});
