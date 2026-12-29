// Guarded runner-only patch of disposable fake-timers 10.3.0.
// No engine APIs, strategy, callback batching, or default timing changed.
const fs=require("node:fs");
const pkg="node_modules/@sinonjs/fake-timers/package.json";
if(JSON.parse(fs.readFileSync(pkg,"utf8")).version!=="10.3.0")throw Error("Unexpected fake-timers version");
const file="node_modules/@sinonjs/fake-timers/src/fake-timers-src.js";
let source=fs.readFileSync(file,"utf8");
const once=(needle,replacement)=>{
    if(source.split(needle).length!==2)throw Error("Unexpected fake-timers anchor: "+needle);
    source=source.replace(needle,replacement);
};
if(process.env.HACK_TIMER_SINGLE_SCAN==="1"){
    // postTimerCall() in nextPromiseTick only scans into timer and assigns
    // previous=tickFrom. doTickInner() immediately overwrites timer by
    // searching from tickFrom. Keep the previous update; remove ONE
    // unused search. Sync path, range, ordering, host yield remain unchanged.
    once("                        compensationCheck();\n                        postTimerCall();\n                        doTickInner();",
         "                        compensationCheck();\n                        previous = tickFrom;\n                        doTickInner();");
    console.log("HOST_TIMER_SINGLE_SCAN_PATCH exact async-only duplicate scan removed");
}
if(process.env.HACK_TIMER_SCAN_COUNTERS==="1"){
    // Instrumented counting runs only, NOT ordinary performance measurements.
    // The test sets this clock-local counter object after bootstrap.
    const original=`    function firstTimerInRange(clock, from, to) {
        const timers = clock.timers;
        let timer = null;
        let id, isInRange;

        for (id in timers) {
            if (timers.hasOwnProperty(id)) {
                isInRange = inRange(from, to, timers[id]);

                if (
                    isInRange &&
                    (!timer || compareTimers(timer, timers[id]) === 1)
                ) {
                    timer = timers[id];
                }
            }
        }

        return timer;
    }`;
    const instrumented=`    function firstTimerInRange(clock, from, to) {
        const timers = clock.timers;
        let timer = null;
        let id, isInRange, visited=0, eligible=0, comparisons=0;

        for (id in timers) {
            if (timers.hasOwnProperty(id)) {
                visited++;
                isInRange = inRange(from, to, timers[id]);
                if(isInRange){eligible++;if(timer)comparisons++;}
                if (
                    isInRange &&
                    (!timer || compareTimers(timer, timers[id]) === 1)
                ) {
                    timer = timers[id];
                }
            }
        }
        const stats=clock.__runnerQueueStats;
        if(stats){
            stats.scans++;stats.visits+=visited;stats.eligible+=eligible;stats.comparisons+=comparisons;
            if(visited>stats.maxVisited)stats.maxVisited=visited;
        }

        return timer;
    }`;
    once(original,instrumented);
    once("    function callTimer(clock, timer) {\n", "    function callTimer(clock, timer) {\n        if(clock.__runnerQueueStats)clock.__runnerQueueStats.fired++;\n");
    once("        clock.timers[timer.id] = timer;\n\n        if (addTimerReturnsObject)", "        clock.timers[timer.id] = timer;\n        if(clock.__runnerQueueStats){clock.__runnerQueueStats.adds++;if(timer.delay===25)clock.__runnerQueueStats.delay25Adds=(clock.__runnerQueueStats.delay25Adds||0)+1;}\n\n        if (addTimerReturnsObject)");
    once("                            originalSetTimeout(nextPromiseTick);", "                            if(clock.__runnerQueueStats)clock.__runnerQueueStats.hostYields++;\n                            originalSetTimeout(nextPromiseTick);");
    console.log("HOST_TIMER_SCAN_COUNTERS installed only on disposable instrumented fixture");
}
fs.writeFileSync(file,source);
