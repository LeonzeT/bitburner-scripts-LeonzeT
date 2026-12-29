// Synthetic high-worker workload only, NOT a progression/completion result.
// Actual frozen HWGW workers, native APIs, native engine and real timer callbacks.
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Session } from "node:inspector";
import { createHook } from "node:async_hooks";
import { setImmediate as realImmediate } from "node:timers";
import { Player } from "../../src/Player";
import { enterBitNode } from "../../src/RedPill";
import { getDefaultBitNodeOptions } from "../../src/BitNode/BitNodeUtils";
import { GetAllServers } from "../../src/Server/AllServers";
import { RunningScript } from "../../src/Script/RunningScript";
import { config as compilerConfig } from "../../src/NetscriptJSEvaluator";
import { startWorkerScript } from "../../src/NetscriptWorker";
import { killWorkerScript, killWorkerScriptByPid } from "../../src/Netscript/killWorkerScript";
import { workerScripts } from "../../src/Netscript/WorkerScripts";
import { resetPidCounter } from "../../src/Netscript/Pid";
import { ErrorState } from "../../src/ErrorHandling/ErrorState";
import { Engine } from "../../src/engine";
import { GameCycleEvents } from "../../src/GameCycleEvents";
import { Settings } from "../../src/Settings/Settings";
import { calculateHackingTime, calculateGrowTime, calculateWeakenTime } from "../../src/Hacking";
import type { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import type { TextFilePath } from "../../src/Paths/TextFilePath";
import { fixDoImportIssue, initGameEnvironment, setupBasicTestingEnvironment } from "./Utilities";
const hostNow=process.hrtime.bigint.bind(process.hrtime);
fixDoImportIssue();
initGameEnvironment();
const dir=mkdtempSync(resolve(tmpdir(),"bb-real-hwgw-queue-"));
let compiled=0;
const dataModule=(source:string)=>{
    const file=resolve(dir,"module-"+(++compiled)+".mjs");
    writeFileSync(file,source,"utf8");
    return pathToFileURL(file).href;
};
const clockSource=`
let hooks;
export let ClockMap;
export function install(h){hooks=h;ClockMap=h.mapCtor}
const RealDate=globalThis.Date, RealMath=globalThis.Math, RealPerformance=globalThis.performance;
export function ClockDate(...args){
    if(!new.target)return new RealDate(hooks.now()).toString();
    return Reflect.construct(RealDate,args.length?args:[hooks.now()],new.target);
}
Object.setPrototypeOf(ClockDate,RealDate);
ClockDate.prototype=RealDate.prototype;
ClockDate.now=()=>hooks.now();
export const ClockMath=Object.create(RealMath,{random:{value:()=>hooks.random()}});
export const ClockPerformance=new Proxy(RealPerformance,{get(target,key){
    if(key==="now")return ()=>hooks.performanceNow();
    if(key==="timeOrigin")return hooks.timeOrigin;
    const value=Reflect.get(target,key,target);
    return typeof value==="function"?value.bind(target):value;
}});
`;
const clockUrl=dataModule(clockSource);
async function installWorkerClock(){
    const timeOrigin=Date.now();
    const bridge=await compilerConfig.doImport(clockUrl as any) as unknown as {install:(x:any)=>void};
    bridge.install({now:()=>Date.now(),random:()=>Math.random(),performanceNow:()=>Date.now()-timeOrigin,timeOrigin,mapCtor:Map});
    const imports='import {ClockDate as Date,ClockMath as Math,ClockPerformance as performance,ClockMap as Map} from "'+clockUrl+'";\n';
    global.URL.createObjectURL=(blob)=>dataModule(imports+String((blob as unknown as {code:string}).code));
}
const counters=()=>({scans:0,visits:0,eligible:0,comparisons:0,maxVisited:0,fired:0,adds:0,hostYields:0});
const out=process.env.HACK_QUEUE_OUT!;
const size=Number(process.env.HACK_QUEUE_WORKERS??128);
const stress=process.env.HACK_QUEUE_PRESSURE==="1";
const pressureBurst=stress?Math.min(size,Number(process.env.HACK_QUEUE_PRESSURE_BURST||1024)):0;
const instrument=process.env.HACK_TIMER_SCAN_COUNTERS==="1";
const profile=process.env.HACK_QUEUE_PROFILE==="1";
const singleScan=process.env.HACK_TIMER_SINGLE_SCAN==="1";
const indexed=process.env.HACK_TIMER_INDEXED_QUEUE==="1";
const shadowEvery=indexed?(process.env.HACK_TIMER_INDEX_SHADOW==="1"?1:Number(process.env.HACK_TIMER_INDEX_SHADOW_EVERY||0)):0;
const seed=Number(process.env.HACK_SEED??0);
const durationCapMs=60000;

test("actual compiled HWGW worker queue fixture",async()=>{
    expect([128,1024,6144,12288]).toContain(size);
    expect(singleScan).toBe(true);
    expect(size%4).toBe(0);
    if(stress)expect([128,256,1024]).toContain(pressureBurst);
    expect(out).toBeTruthy();
    expect(process.env.HACK_WORKER_MAP_REALM).toBe("1");
    mkdirSync(out,{recursive:true});
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    const boot=(globalThis as any).__runnerSeedControl;
    expect(boot?.installed()).toBe(true);
    boot.reset((12345678+seed)>>>0);
    const clock=(globalThis.setTimeout as any).clock;
    expect(clock).toBeDefined();
    let interval:any;
    let hook:any;
    let session:Session|undefined;
    const origSet=workerScripts.set,origDelete=workerScripts.delete;
    let workerEvents:any[]=[];
    const post=async(method:string,params:any={})=>new Promise<any>((res,rej)=>session!.post(method as any,params,(err,data)=>err?rej(err):res(data)));
    async function beginProfile(){
        if(!profile)return;
        if(!session){session=new Session();session.connect();await post("Profiler.enable");await post("Profiler.setSamplingInterval",{interval:1000});}
        await post("Profiler.start");
    }
    async function endProfile(name:string){
        if(!profile)return;
        const {profile:result}=await post("Profiler.stop");
        writeFileSync(resolve(out,name+".cpuprofile"),JSON.stringify(result));
    }
    try{
        await installWorkerClock();
        setupBasicTestingEnvironment();
        resetPidCounter();
        Player.sourceFiles.clear();
        for(const n of [1,4,10])Player.sourceFiles.set(n,3);
        enterBitNode(true,Player.bitNodeN,2,getDefaultBitNodeOptions());
        Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
        Engine.Counters.autoSaveCounter=Number.MAX_SAFE_INTEGER;
        // Fixture-only high-worker capacity and late-range hacking skill.
        // No real save, no competitive progression time/augmentation claims.
        Player.mults.hacking*=64;Player.gainHackingExp(1e10);
        const home=Player.getHomeComputer();
        home.setMaxRam(2**Math.ceil(Math.log2(size*4+128)));
        const targets=GetAllServers().filter((s:any)=>Number.isFinite(s.moneyMax)&&s.moneyMax>0&&
            typeof s.requiredHackingSkill==="number"&&s.requiredHackingSkill<=Player.skills.hacking&&s.hostname!=="home")
            .sort((a:any,b:any)=>a.requiredHackingSkill-b.requiredHackingSkill||a.hostname.localeCompare(b.hostname)).slice(0,16) as any[];
        expect(targets.length).toBe(16);
        for(const t of targets){t.hasAdminRights=true;t.moneyAvailable=t.moneyMax;t.hackDifficulty=t.minDifficulty;}
        const scripts={H:"hacking/hwgw-hack.js",W1:"hacking/hwgw-weaken.js",G:"hacking/hwgw-grow.js",W2:"hacking/hwgw-weaken.js"} as const;
        const root=process.env.HACK_SCRIPTS!;
        for(const name of new Set(Object.values(scripts)))home.writeToScriptFile(name as ScriptFilePath,readFileSync(resolve(root,name),"utf8"));
        const drainer="queue-fixture-drain.js" as ScriptFilePath;
        home.writeToScriptFile(drainer,
            'export async function main(ns){const end=Number(ns.args[0]),port=ns.port.getHandle(1),events=[];const drain=()=>{while(port.peek()!=="NULL PORT DATA")events.push({at:Date.now(),message:port.read()});};while(Date.now()<end){drain();await ns.sleep(100);}drain();ns.write("/Temp/queue-fixture-events.txt",JSON.stringify(events),"w");}');
        const roles=["H","W1","G","W2"] as const;
        const time=(target:any,role:typeof roles[number])=>
            1000*(role==="H"?calculateHackingTime(target,Player):role==="G"?calculateGrowTime(target,Player):calculateWeakenTime(target,Player));
        const start=Date.now();
        // At very high worker count pressure is a bounded 1024-producer burst
        // within the full native pending queue, not an unbounded all-port storm.
        const offsetFor=(i:number)=>!stress?Math.floor(i/targets.length)*200:size<=1024?Math.floor(i/targets.length)*20:
            i<pressureBurst/4?Math.floor(i/targets.length)*20:1000+Math.floor((i-pressureBurst/4)/targets.length)*200;
        const maxAction=Math.max(...targets.flatMap(t=>roles.map(role=>time(t,role))));
        const base=Math.ceil(maxAction)+1000;
        const lastOffset=offsetFor(size/4-1)+150;
        const totalMs=Math.ceil((base+lastOffset+3400)/100)*100;
        expect(totalMs).toBeLessThanOrEqual(durationCapMs);
        const targetState=()=>targets.map(t=>({host:t.hostname,money:t.moneyAvailable,maxMoney:t.moneyMax,security:t.hackDifficulty,minSecurity:t.minDifficulty}));
        const initial={seed,size,stress,pressureBurstWorkers:pressureBurst,nativeNode:Player.bitNodeN,nodeReset:Player.lastNodeReset,sources:[...Player.sourceFiles],
            playerHack:Player.skills.hacking,playerExp:{...Player.exp},cash:Player.money,homeRam:home.maxRam,start,base,totalMs,targets:targetState()};
        // Exact actual worker Map events, delegated untouched. Measurement
        // instrumentation is enabled only in the counted (not speed) lane.
        if(instrument){
            (workerScripts as any).set=function(pid:number,w:any){if(!this.has(pid))workerEvents.push({kind:"start",pid,name:w.name,at:Date.now()});return origSet.call(this,pid,w);};
            (workerScripts as any).delete=function(pid:number){const w=this.get(pid);if(w)workerEvents.push({kind:"stop",pid,name:w.name,at:Date.now()});return origDelete.call(this,pid);};
            clock.__runnerQueueStats=counters();
            if(indexed)clock.__runnerIndexStats={};
        }
        const launch=(name:string,args:(string|number|boolean)[])=>{
            const file=home.scripts.get(name as ScriptFilePath)!;
            const ram=file.getRamUsage(home.scripts)!;
            expect(ram).toBeGreaterThan(0);
            const pid=startWorkerScript(new RunningScript(file,ram,args),home);
            expect(pid).toBeGreaterThan(0);
            return pid;
        };
        let startHost=hostNow(),startCpu=process.cpuUsage();
        await beginProfile();
        const drainerPid=launch(drainer,[start+totalMs-200]);
        const pids:number[]=[];
        for(let i=0;i<size/4;i++){
            const t=targets[i%targets.length],offset=offsetFor(i);
            for(let j=0;j<roles.length;j++){
                const role=roles[j],delay=Math.max(0,Math.round(base+offset+j*50-time(t,role)));
                pids.push(launch(scripts[role],[t.hostname,delay,i+1,role,0]));
            }
        }
        // Allow real native ESM imports and NS calls to register their actual
        // pending virtual sleeps while the fixture's game clock stays fixed.
        const ready=()=>[...workerScripts.values()].filter(w=>!!w.runningFn).length;
        for(let i=0;i<2000&&ready()<size+1&&Number(hostNow()-startHost)/1e9<30;i++)await new Promise<void>(r=>realImmediate(r));
        expect(workerScripts.size).toBe(size+1);
        expect(ready()).toBe(size+1);
        const startupMs=Number(hostNow()-startHost)/1e6,startupCpu=process.cpuUsage(startCpu);
        const startupCompiled=compiled, startupStats=instrument?{...clock.__runnerQueueStats}:null;
        const startupIndexStats=instrument&&indexed?{...clock.__runnerIndexStats}:null;
        const pendingAtStart=clock.countTimers();
        await endProfile("startup");
        if(instrument){clock.__runnerQueueStats=counters();if(indexed)clock.__runnerIndexStats={};}
        let ticks=0,workerTickVisits=0,engineMs=0;
        interval=setInterval(()=>{
            const a=instrument?hostNow():0n;
            workerTickVisits+=workerScripts.size;
            Engine.updateGame(1);Player.lastUpdate=Date.now();
            if(GameCycleEvents.hasSubscribers())GameCycleEvents.emit();
            ticks++;
            if(instrument)engineMs+=Number(hostNow()-a)/1e6;
        },200);
        // Native lifecycle cancellation, not timer table surgery; preserves
        // the actual killWorkerScript and clearTimeout code path.
        const killed:number[]=[];
        setTimeout(()=>{
            for(let i=0;i<pids.length;i+=97)if(killWorkerScriptByPid(pids[i]))killed.push(pids[i]);
        },Math.floor(base/2));
        let hostImmediateCreated=0,hostImmediateFired=0;
        const immediate=new Set<number>(),originSamples:string[]=[];
        if(instrument){
            hook=createHook({
                init(id,type){if(type==="Immediate"){immediate.add(id);hostImmediateCreated++;if(hostImmediateCreated===1||hostImmediateCreated%512===0){const st=new Error().stack??"";if(originSamples.length<40)originSamples.push(st);}}},
                before(id){if(immediate.has(id))hostImmediateFired++;},
                destroy(id){immediate.delete(id);}
            });hook.enable();
        }
        const advanceCpu=process.cpuUsage(),advanceStart=hostNow();
        await beginProfile();
        await jest.advanceTimersByTimeAsync(totalMs);
        clearInterval(interval);interval=undefined;
        await jest.advanceTimersByTimeAsync(0);
        const advanceMs=Number(hostNow()-advanceStart)/1e6,advanceCpuUsed=process.cpuUsage(advanceCpu);
        hook?.disable();
        const timerStats=instrument?{...clock.__runnerQueueStats}:null;
        const indexStats=instrument&&indexed?{...clock.__runnerIndexStats}:null;
        await endProfile("advance");
        const events=JSON.parse(home.textFiles.get("Temp/queue-fixture-events.txt" as TextFilePath)?.text??"null");
        expect(Array.isArray(events)).toBe(true);
        expect(events.length).toBeGreaterThan(0);
        expect(workerScripts.size).toBe(0);
        expect(ticks).toBe(Math.floor(totalMs/200));
        expect(Date.now()-start).toBe(totalMs);
        expect(ErrorState.Errors.map(e=>({script:e.scriptName,message:e.message}))).toEqual([]);
        expect(Player.bitNodeN).toBe(initial.nativeNode);expect(Player.lastNodeReset).toBe(initial.nodeReset);
        const state={initial,events,killed,ticks,finalClock:Date.now(),finalNode:Player.bitNodeN,finalReset:Player.lastNodeReset,
            sources:[...Player.sourceFiles],cash:Player.money,skills:{...Player.skills},exp:{...Player.exp},
            nodeIncome:{...Player.moneySourceB},cycleIncome:{...Player.moneySourceA},finalRng:boot.snapshot().state,
            targets:targetState(),workers:[...workerScripts].map(([pid,w])=>({pid,name:w.name})),
            pendingTimers:clock.countTimers()};
        const evidence={singleScan,indexed,shadowEvery,seed,size,stress,instrument,profile,fixtureOnly:true,drainerPid,gameMs:totalMs,startupMs,startupCpuMs:(startupCpu.user+startupCpu.system)/1000,
            startupCompiled,startupStats,startupIndexStats,pendingAtStart,advanceMs,advanceCpuMs:(advanceCpuUsed.user+advanceCpuUsed.system)/1000,
            advanceCompiled:compiled-startupCompiled,workerTickVisits,engineMs:instrument?engineMs:null,timerStats,indexStats,
            hostImmediateCreated:instrument?hostImmediateCreated:null,hostImmediateFired:instrument?hostImmediateFired:null,
            originSamples,workerEvents:instrument?workerEvents:null,state};
        writeFileSync(resolve(out,"queue-fixture.json"),JSON.stringify(evidence));
        console.log("NATIVE_QUEUE_FIXTURE "+JSON.stringify({...evidence,state:{initial,eventCount:events.length,killedCount:killed.length,ticks,finalClock:state.finalClock,finalRng:state.finalRng},
            originSamples:originSamples.slice(0,2),workerEvents:undefined,workerEventCount:workerEvents.length}));
    }finally{
        hook?.disable();
        if(interval!==undefined)clearInterval(interval);
        if(session){try{session.disconnect();}catch{}}
        (workerScripts as any).set=origSet;(workerScripts as any).delete=origDelete;
        for(const ws of [...workerScripts.values()])killWorkerScript(ws);
        jest.useRealTimers();
    }
},150000);
