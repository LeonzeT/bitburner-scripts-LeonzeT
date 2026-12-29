// Guarded optional native runner index port. Requires single-scan baseline.
const fs=require("node:fs"),path=require("node:path");
if(process.env.HACK_TIMER_INDEXED_QUEUE!=="1")throw Error("Indexed queue was not explicitly enabled");
if(process.env.HACK_HOST_YIELD_IMMEDIATE!=="1"||process.env.HACK_TIMER_SINGLE_SCAN!=="1")throw Error("Indexed queue expects validated single-scan/immediate controls");
const pkg="node_modules/@sinonjs/fake-timers/package.json";
if(JSON.parse(fs.readFileSync(pkg,"utf8")).version!=="10.3.0")throw Error("Unexpected fake-timers version");
const file="node_modules/@sinonjs/fake-timers/src/fake-timers-src.js";
let source=fs.readFileSync(file,"utf8");
const once=(needle,replacement)=>{
    if(source.split(needle).length!==2)throw Error("Unexpected fake-timers mutation anchor: "+needle);
    source=source.replace(needle,replacement);
};
const indexSource=fs.readFileSync(path.join(__dirname,"runner-timer-index-source.js"),"utf8");
once("    function firstTimerInRange(clock, from, to) {",
    indexSource+"\n    function firstTimerInRange(clock, from, to) {return runnerRangeQuery(clock,from,to);}\n    function firstTimerInRangeScan(clock, from, to) {");
once("        clock.timers[timer.id] = timer;\n\n        if (addTimerReturnsObject)",
     "        clock.timers[timer.id] = timer;\n        runnerRangeUpdate(clock,timer.id,timer);\n\n        if (addTimerReturnsObject)");
once("                    clock.timers[timer.id] = timer;\n\n                    return res;",
     "                    clock.timers[timer.id] = timer;\n                    runnerRangeUpdate(clock,timer.id,timer);\n\n                    return res;");
once("            clock.timers[timer.id].callAt += timer.interval;\n        } else {\n            delete clock.timers[timer.id];\n        }",
     "            clock.timers[timer.id].callAt += timer.interval;\n            runnerRangeUpdate(clock,timer.id,clock.timers[timer.id]);\n        } else {\n            delete clock.timers[timer.id];\n            runnerRangeUpdate(clock,timer.id,null);\n        }");
once("                delete clock.timers[id];\n            } else {",
     "                delete clock.timers[id];\n                runnerRangeUpdate(clock,id,null);\n            } else {");
once("            clock.timers = {};\n            clock.jobs = [];",
     "            clock.timers = {};\n            runnerRangeForget(clock);\n            clock.jobs = [];");
once("                    timer.callAt += difference;\n                }\n            }\n        };",
     "                    timer.callAt += difference;\n                }\n            }\n            runnerRangeForget(clock);\n        };");
once("            }\n            clock.tick(ms);\n        };",
     "            }\n            runnerRangeForget(clock);\n            clock.tick(ms);\n        };");
// Independent diagnostic counters match the baseline single-scan instrumentation
// without counting the shadow oracle as a real range query.
if(process.env.HACK_TIMER_INDEX_NATIVE_COUNTERS==="1"){
    once("    function callTimer(clock, timer) {\n", "    function callTimer(clock, timer) {\n        if(clock.__runnerQueueStats)clock.__runnerQueueStats.fired++;\n");
    once("        runnerRangeUpdate(clock,timer.id,timer);\n\n        if (addTimerReturnsObject)", "        runnerRangeUpdate(clock,timer.id,timer);\n        if(clock.__runnerQueueStats){clock.__runnerQueueStats.adds++;if(timer.delay===25)clock.__runnerQueueStats.delay25Adds=(clock.__runnerQueueStats.delay25Adds||0)+1;}\n\n        if (addTimerReturnsObject)");
    once("                            originalSetTimeout(nextPromiseTick);", "                            if(clock.__runnerQueueStats)clock.__runnerQueueStats.hostYields++;\n                            originalSetTimeout(nextPromiseTick);");
}
fs.writeFileSync(file,source);
console.log("HOST_TIMER_INDEX_PATCH pinned inclusive AVL query; add/refresh/interval/clear/reset/systemTime/jump hooks applied");
