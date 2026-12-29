import { readFileSync, writeFileSync, appendFileSync, readdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { Session } from "node:inspector";
import { createHook } from "node:async_hooks";
// Capture host time before Jest installs simulated clocks.
const hostNow=process.hrtime.bigint.bind(process.hrtime);
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { resolve, relative } from "node:path";
import { Player } from "../../src/Player";
import { getSellTransactionGain } from "../../src/StockMarket/StockMarketHelpers";
import { FactionName, PositionType, CodingContractName } from "../../src/Enums";
import { CodingContract, CodingContractRewardType } from "../../src/CodingContract/Contract";
import { enterBitNode } from "../../src/RedPill";
import { getDefaultBitNodeOptions } from "../../src/BitNode/BitNodeUtils";
import { GetServer, GetServerOrThrow, GetAllServers, saveAllServers } from "../../src/Server/AllServers";
import { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import { TextFilePath } from "../../src/Paths/TextFilePath";
import { RunningScript } from "../../src/Script/RunningScript";
import { config as compilerConfig } from "../../src/NetscriptJSEvaluator";
import { startWorkerScript } from "../../src/NetscriptWorker";
import { workerScripts } from "../../src/Netscript/WorkerScripts";
import { killWorkerScript } from "../../src/Netscript/killWorkerScript";
import { resetPidCounter } from "../../src/Netscript/Pid";
import { Engine } from "../../src/engine";
import { GameCycleEvents } from "../../src/GameCycleEvents";
import { ErrorState } from "../../src/ErrorHandling/ErrorState";
import { Factions } from "../../src/Faction/Factions";
import { StockMarket } from "../../src/StockMarket/StockMarket";
import { Stock } from "../../src/StockMarket/Stock";
import { Settings } from "../../src/Settings/Settings";
import { Replacer } from "../../src/utils/GenericReviver";
import { initGameEnvironment, setupBasicTestingEnvironment, fixDoImportIssue } from "./Utilities";
import * as sequenceApi from "./SequencePlanUnderTest.js";
import { makeSequenceObserver } from "./SequenceObserverUnderTest.js";
fixDoImportIssue();
// Native modules are imported by Jest's external-runtime hook. Their global
// Date/Math/performance otherwise belong to the real host realm, not Jest.
// Bind the actual compiled modules to the same virtual clock and RNG as Engine.
// Do not mutate the host realm or production source files.
const clockSource = `
let hooks;
export let ClockMap;
export function install(h){hooks=h;ClockMap=h.mapCtor}
export function ClockTrace(label,name){hooks.trace?.(label,name)}
export function ClockUiCash(...args){if(!hooks.uiCash)throw Error('UI cash model disabled');return hooks.uiCash(...args)}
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
// The native browser compiler uses compact blob IDs. The historical Jest
// adapter embeds dependency code into data URLs, which can make native
// error-stack regex processing extremely expensive. Use actual ESM files
// as an optional compact URL adapter; do not mock native APIs or catches.
const esmDir=process.env.HACK_FILE_MODULES==="1"?mkdtempSync(resolve(tmpdir(),"bb-native-esm-")):null;
let esmCounter=0;
const perfDir=process.env.HACK_PERF_DIR;
const moduleOrigins:Record<string,{name:string,bytes:number}>={};
const dataModule=(source:string)=>{
    if(!esmDir)return "data:text/javascript;base64,"+Buffer.from(source).toString("base64");
    const filename=resolve(esmDir,"module-"+(++esmCounter)+".mjs");
    writeFileSync(filename,source,"utf8");
    const url=pathToFileURL(filename).href;
    if(perfDir)moduleOrigins[url]={name:source.match(/\/\/# sourceURL=([^\r\n]+)/)?.[1]??"(no source URL)",bytes:Buffer.byteLength(source)};
    return url;
};
const clockUrl=dataModule(clockSource);
async function installWorkerClock(timeOrigin:number,uiCash?:any){
    const bridge=await compilerConfig.doImport(clockUrl as any) as unknown as {install:(hooks:any)=>void};
    bridge.install({now:()=>Date.now(),random:()=>Math.random(),performanceNow:()=>Date.now()-timeOrigin,timeOrigin,mapCtor:Map,uiCash,trace:(label:string,name:string)=>startupDiagnostic(label,{name})});
    // The proven compiled-worker Map realm bridge retains native validation.
    const mapImport=process.env.HACK_WORKER_MAP_REALM==="1"?',ClockMap as Map':'';
    const clockImport='import {ClockDate as Date,ClockMath as Math,ClockPerformance as performance'+mapImport+(uiCash?',ClockUiCash as __bbUiCash':'')+'} from "'+clockUrl+'";\n';
    if(!process.env.HACK_IMPORT_PROBE){
        global.URL.createObjectURL=(blob)=>dataModule(clockImport+String((blob as unknown as {code:string}).code));
        return;
    }
    const names=new Map<string,string>();
    const traceImport='import {ClockTrace as __bb_ci_trace} from "'+clockUrl+'";\n';
    global.URL.createObjectURL=(blob)=>{
        const code=String((blob as unknown as {code:string}).code);
        const name=code.match(/\/\/# sourceURL=([^\r\n]+)/)?.[1]??"(unknown)";
        startupDiagnostic("module:encode:begin",{name,sourceBytes:Buffer.byteLength(code)});
        const tag=JSON.stringify(name);
        const url=dataModule(clockImport+traceImport+'__bb_ci_trace("module:evaluate:begin",'+tag+');\n'+code+'\n;__bb_ci_trace("module:evaluate:end",'+tag+');\n');
        names.set(url,name);
        startupDiagnostic("module:encode:end",{name,urlBytes:Buffer.byteLength(url)});
        return url;
    };
    const nativeImport=compilerConfig.doImport;
    compilerConfig.doImport=(url)=>{
        const name=names.get(url)??"(unknown)";
        startupDiagnostic("import:begin",{name,urlBytes:Buffer.byteLength(url)});
        return nativeImport(url).then(mod=>{
            startupDiagnostic("import:resolved",{name,hasMain:typeof mod.main==="function"});
            const main=mod.main;
            if(typeof main!=="function")return mod;
            // Diagnostic wrapper only: the native loader still imports/evaluates the actual module.
            // Static imports use native ESM namespace objects, not this returned wrapper.
            return {...mod,main:(...args:Parameters<typeof main>)=>{
                startupDiagnostic("worker:main:entry",{name});
                try{
                    const result=Reflect.apply(main,undefined,args);
                    startupDiagnostic("worker:main:returned",{name});
                    return result;
                }catch(e){startupDiagnostic("worker:main:threw",{name,message:String(e).slice(0,200)});throw e;}
            }} as typeof mod;
        },e=>{startupDiagnostic("import:rejected",{name,message:String(e).slice(0,200)});throw e;});
    };
}
initGameEnvironment();
const skipDirs=new Set([".git","node_modules","tests","docs","analysis","deploy","tools","Temp",".github"]);
function installRepo(root:string,home:ReturnType<typeof GetServerOrThrow>){
    let count=0;
    function traceAnalyzer(source:string){
        // Only instrument the disposable native test copy, never the production script.
        const edits:[string,string][]=[
            ["const options = getConfiguration(ns, argsSchema);",'__bb_ci_trace("analyzer:config:begin","analyze-hack"); const options = getConfiguration(ns, argsSchema); __bb_ci_trace("analyzer:config:end","analyze-hack");'],
            ["serverNames = scanAllServers(ns);",'__bb_ci_trace("analyzer:scan:begin","analyze-hack"); serverNames = scanAllServers(ns); __bb_ci_trace("analyzer:scan:end",String(serverNames.length));'],
            ["let servers = serverNames.map(ns.getServer);",'__bb_ci_trace("analyzer:getServers:begin","analyze-hack"); let servers = serverNames.map(ns.getServer); __bb_ci_trace("analyzer:getServers:end",String(servers.length));'],
            ["const weakenCost = weaken_ram * ns.formulas.hacking.weakenTime(server, player);",'__bb_ci_trace("analyzer:formulas:begin",server.hostname); const weakenCost = weaken_ram * ns.formulas.hacking.weakenTime(server, player); __bb_ci_trace("analyzer:formulas:weakenTime:returned",server.hostname);'],
            ["catch { // Formulas API unavailable?",'catch { // Formulas API unavailable?\n                __bb_ci_trace("analyzer:formulas:catch",server.hostname);'],
            ["if (!useFormulas) {",'if (!useFormulas) {\n            __bb_ci_trace("analyzer:fallback:begin",server.hostname);'],
            ["return [theoreticalGainRate, cappedGainRate, expRate];",'__bb_ci_trace("analyzer:rates:complete",server.hostname); return [theoreticalGainRate, cappedGainRate, expRate];'],
            ["ns.write('/Temp/analyze-hack.txt',",'__bb_ci_trace("analyzer:output:begin",String(server_eval.length)); ns.write(\'/Temp/analyze-hack.txt\',']
        ];
        for(const [a,b] of edits){
            if(source.split(a).length!==2)throw Error("Analyzer diagnostic anchor not unique: "+a);
            source=source.replace(a,b);
        }
        return source;
    }
    function scan(dir:string){
        for(const entry of readdirSync(dir,{withFileTypes:true})){
            const path=resolve(dir,entry.name);
            if(entry.isDirectory()){if(!skipDirs.has(entry.name))scan(path);}
            else if(entry.isFile()&&entry.name.endsWith(".config.txt")){
                home.writeToTextFile(relative(root,path) as TextFilePath,readFileSync(path,"utf8"));
            }else if(entry.isFile()&&entry.name.endsWith(".js")){
                const name=relative(root,path);
                const source=readFileSync(process.env.HACK_ANALYZER_PROBE&&name==="analyze-hack.js"&&process.env.HACK_ANALYZER_ORIGINAL?process.env.HACK_ANALYZER_ORIGINAL:path,"utf8");
                home.writeToScriptFile(name as ScriptFilePath,process.env.HACK_ANALYZER_PROBE&&name==="analyze-hack.js"?traceAnalyzer(source):source);count++;
            }
        }
    }
    scan(root);
    home.writeToTextFile("script-paths.json" as TextFilePath,readFileSync(resolve(root,"script-paths.json"),"utf8"));
    return count;
}
function startupDiagnostic(label:string,detail:Record<string,unknown>={}){
    const path=process.env.HACK_DIAG_JSONL;
    if(!path)return;
    const line=JSON.stringify({label,virtualNow:Date.now(),...detail});
    appendFileSync(path,line+"\n");
    process.stdout.write("BN_STARTUP_DIAG "+line+"\n");
}
function runNative(name:string,args:(number|string|boolean)[]=[]){
    startupDiagnostic("runNative:begin",{name});
    const home=GetServerOrThrow("home");const file=home.scripts.get(name as ScriptFilePath);if(!file)throw Error("missing script "+name);
    startupDiagnostic("runNative:beforeRAM",{name});
    const ram=file.getRamUsage(home.scripts);
    startupDiagnostic("runNative:afterRAM",{name,ram});
    if(ram===null||ram<=0)throw Error("script RAM invalid: "+name+" "+ram);
    startupDiagnostic("runNative:beforeStartWorker",{name,ram});
    const pid=startWorkerScript(new RunningScript(file,ram,args),home);
    startupDiagnostic("runNative:afterStartWorker",{name,pid});
    if(pid<=0)throw Error("native worker launch refused "+name+" RAM="+ram);
    return {pid,ram};
}
test("Native BitNode sequence pilot: exact earned SF inventory and continuous game",async()=>{
    // This real progression lane must never enable unrelated gifted fixtures,
    // serialized player restores, or diagnostic changes to native game APIs.
    for(const key of ["HACK_GANG_ELIGIBLE","HACK_HOME_RAM","HACK_ANALYZER_PRESENT","HACK_ANALYZER_PROBE","HACK_CONTRACT_PROBE","HACK_IMPORT_PROBE","HACK_STATE","BN_STOP_RESET_COUNT","BN_STOP_AFTER_AUG_SECONDS","BN_STOP_GANG_MEMBERS","HACK_REQUIRE_GANG"]) {
        expect(process.env[key]).toBeUndefined();
    }
    expect(process.env.HACK_SEED_PREIMPORT).toBe("1");
    expect(process.env.HACK_HOST_YIELD_IMMEDIATE).toBe("1");
    expect(process.env.HACK_WORKER_MAP_REALM).toBe("1");
    expect(process.env.BN_OBSERVE_COMPLETION).toBe("1");
    expect(process.env.HACK_STRATEGY).toBe("autopilot.js");
    const sequenceName=process.env.HACK_SEQUENCE_NAME!;
    const sequencePlan=sequenceApi.planFor(sequenceName);
    const sequenceExpected=sequenceApi.expandToInventory(sequencePlan,sequenceApi.COMMON_PREFIX,sequenceApi.TIER1_COMMON);
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    // Opt-in Jest setupFiles bootstrap installs a stable RNG before native
    // dependency imports, so retained Math.random references share this state.
    // The test-body reset keeps initial gameplay RNG seed unchanged.
    const boot=(globalThis as any).__runnerSeedControl as undefined | {
        original:()=>number; reset:(value:number)=>void;
        snapshot:()=>{state:number;calls:number}; installed:()=>boolean;
    };
    if(process.env.HACK_SEED_PREIMPORT==="1") {
        expect(boot).toBeDefined();
        expect(boot?.installed()).toBe(true);
    } else expect(boot).toBeUndefined();
    const originalRandom=boot?.original??Math.random;
    let seed=(12345678+Number(process.env.HACK_SEED||0))>>>0;
    if(boot) boot.reset(seed);
    else Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const currentSeed=()=>boot?.snapshot().state??seed;
    const frontloadObserve=process.env.HACK_FRONTLOAD_OBSERVE==="1";
    const firstCreditStopEnabled=process.env.HACK_FRONTLOAD_STOP_FIRST_CREDIT==="1";
    let firstCreditStop:any=null;
    if(firstCreditStopEnabled&&(!frontloadObserve||process.env.HACK_SEQUENCE_NAME!=="legacy"))throw Error("first-credit stop limited to explicit BN3 benchmark");
    const frontloadRecords:any[]=[];
    let frontloadPrefixRng:number|null=null;
    const r3Observe=process.env.HACK_R3_TRIAL_OBSERVE==='1';
    const r3PrefixCutoff=Number(process.env.HACK_R3_PREFIX_CUTOFF||0);
    const r3HistoryLines=r3Observe&&process.env.HACK_R3_HIST_SAMPLES?readFileSync(process.env.HACK_R3_HIST_SAMPLES,'utf8').trimEnd().split('\n'):[];
    let r3PrefixCompared=0;
    if(r3Observe&&(!r3HistoryLines.length||r3PrefixCutoff<8100||r3PrefixCutoff%180!==0||!process.env.HACK_R3_EVENTS))throw Error('missing exact R3 historical prefix evidence');
    const modeled=process.env.HACK_UI_CASH_MODEL==="1";
    const modelWorkerFixture=process.env.HACK_UI_MODEL_WORKER_FIXTURE==="1";
    const modelResetFixture=process.env.HACK_UI_MODEL_RESET_FIXTURE==="1";
    const modelStaleFixture=process.env.HACK_UI_MODEL_STALE_FIXTURE==="1";
    if((modelWorkerFixture||modelResetFixture||modelStaleFixture)&&(!modeled||process.env.HACK_UI_MODEL_VALIDATION!=='1'||Number(process.env.HACK_DURATION_SECONDS)>900))throw Error("model reset fixture restricted to bounded test");
    const modelEvents:any[]=[];
    const modelModule=modeled?await import("./UiCashModel"):null;
    const uiModel=modelModule?.createUiCashModel(v=>{modelEvents.push(v);console.log("MODELED_UI_EVENT "+JSON.stringify(v));});
    await installWorkerClock(Date.now(),uiModel?.invoke);
    setupBasicTestingEnvironment();
    resetPidCounter();
    const raw=readFileSync(process.env.HACK_PROFILE!);
    const sha=createHash("sha256").update(raw).digest("hex");
    expect(sha).toBe(process.env.HACK_PROFILE_SHA);
    const prev=JSON.parse(JSON.parse(gunzipSync(raw).toString()).data.PlayerSave).data;
    Player.sourceFiles.clear();for(const [n,l] of prev.sourceFiles.data)Player.sourceFiles.set(n,l);
    const node=Number(process.env.HACK_NODE||1);
    expect(sequenceApi.sameInventory(Object.fromEntries(Player.sourceFiles),sequenceApi.COMMON_PREFIX)).toBe(true);
    expect(sequenceApi.nextTarget(sequencePlan,sequenceApi.COMMON_PREFIX)?.node).toBe(node);
    // Initial *common synthetic SF inventory only*: this first flume credits no
    // victory; every subsequent credit must originate from actual gameplay.
    enterBitNode(true,Player.bitNodeN,node,getDefaultBitNodeOptions());
    expect(sequenceApi.sameInventory(Object.fromEntries(Player.sourceFiles),sequenceApi.COMMON_PREFIX)).toBe(true);
    expect(Player.bitNodeN).toBe(node);
    if(process.env.HACK_GANG_ELIGIBLE==="1"){
        // Explicit eligibility fixture: no gang members, cash, respect or
        // stat gifts. Karma acquisition is outside this benchmark.
        const gangFaction=process.env.HACK_GANG_FACTION==="hacking"?FactionName.TheBlackHand:FactionName.SlumSnakes;
        if(!Player.factions.includes(gangFaction))Player.factions.push(gangFaction);
        if(node!==2)Player.karma=-54000;
    }
    let home=GetServerOrThrow("home");
    const nativeHome=home.maxRam;
    // Explicit, isolated analyzer regression fixture only; never grant a program
    // to the actual progression smoke or matched benchmark.
    if(process.env.HACK_ANALYZER_PRESENT==="1"){
        if(!process.env.HACK_ANALYZER_PROBE||process.env.HACK_STRATEGY!=="analyze-hack.js")
            throw Error("Program-present fixture is restricted to analyzer regression");
        home.pushProgram("Formulas.exe" as (typeof home.programs)[number]);
    }
    if(process.env.HACK_ANALYZER_PROBE)
        expect(home.programs.includes("Formulas.exe" as (typeof home.programs)[number])).toBe(process.env.HACK_ANALYZER_PRESENT==="1");
    if(process.env.HACK_HOME_RAM)home.maxRam=Number(process.env.HACK_HOME_RAM);
    const startingCash=Player.money, startingHack=Player.skills.hacking,startingHome=home.maxRam,startingAugReset=Player.lastAugReset;
    const startingProfile={cash:startingCash,skills:{...Player.skills},experience:{...Player.exp},karma:Player.karma,homeRam:startingHome,nativeHome,sleeves:Player.sleeves.map(s=>({sync:s.sync,shock:s.shock,memory:s.memory})),factions:[...Player.factions],sourceFiles:[...Player.sourceFiles]};
    console.log("NATIVE_SEQUENCE_INITIAL "+JSON.stringify({sequenceName,sequenceExpected,startingProfile,node,sourceInventory:Object.fromEntries(Player.sourceFiles),nodeReset:Player.lastNodeReset}));
    const fixture={gangEligible:process.env.HACK_GANG_ELIGIBLE==="1",homeRamOverride:process.env.HACK_HOME_RAM?Number(process.env.HACK_HOME_RAM):null,sleeveCashTarget:process.env.BN_SLEEVE_CASH_TARGET?Number(process.env.BN_SLEEVE_CASH_TARGET):0};
    const mode=process.env.HACK_STRATEGY||"smoke";
    const errors:any[]=[];const consoleErrors:string[]=[];const originalConsoleError=console.error;console.error=(...a:any[])=>{consoleErrors.push(a.map(v=>String(v)).join(" ").slice(0,500));originalConsoleError(...a.map(v=>String(v).slice(0,1500)));};const unsubscribe=ErrorState.ErrorUpdate.subscribe((x:any)=>{errors.push(String(x?.message??x));console.log("NATIVE_ERROR "+x.scriptName+" "+String(x.message??x).slice(0,300));});
    Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
    Engine.Counters.autoSaveCounter=Number.MAX_SAFE_INTEGER;
    const duration=Number(process.env.HACK_DURATION_SECONDS||60),sampleSec=Number(process.env.HACK_SAMPLE_SECONDS||30);
    const profileEnabled=process.env.HACK_CPU_PROFILE==="1";
    const timerTrace=process.env.HACK_HOST_TIMER_TRACE==="1";
    const timerStart=Number(process.env.HACK_HOST_TIMER_START??10620);
    const timerEnd=Number(process.env.HACK_HOST_TIMER_END??11520);
    // Observe real Node async resources, not fake timer objects. Stack sampling
    // is bounded to the first occurrence and every 256th call per delay class.
    // Wait sums can overlap; do not treat them as independent elapsed durations.
    function traceHostTimers(label:string){
        if(!timerTrace)return null;
        const h0=hostNow(),v0=Date.now();
        const active=new Map<number,{created:bigint,virtual:number,key:string,callbackStart?:bigint}>();
        const buckets:Record<string,{created:number,fired:number,hostWaitMs:number,maxWaitMs:number,callbackMs:number,zeroVirtualAdvance:number,virtualWaitMs:number}>={};
        const origins:Record<string,number>={};
        const hook=createHook({
            init(id,type,_trigger,resource:any){
                if(type!=="Timeout"&&type!=="Immediate")return;
                const delay=type==="Timeout"?Number(resource?._idleTimeout??-1):0;
                const key=type+":"+delay;
                const b=buckets[key]??={created:0,fired:0,hostWaitMs:0,maxWaitMs:0,callbackMs:0,zeroVirtualAdvance:0,virtualWaitMs:0};
                b.created++;
                if(b.created===1||b.created%256===0){
                    const stack=(new Error().stack??"").split("\n").slice(1,13).map(l=>l.trim()).join(" <- ");
                    const k=key+" "+stack;origins[k]=(origins[k]??0)+1;
                }
                active.set(id,{created:hostNow(),virtual:Date.now(),key});
            },
            before(id){
                const t=active.get(id);if(!t)return;
                const now=hostNow(),v=Date.now(),b=buckets[t.key];
                const ms=Number(now-t.created)/1e6;
                b.fired++;b.hostWaitMs+=ms;b.maxWaitMs=Math.max(b.maxWaitMs,ms);b.virtualWaitMs+=v-t.virtual;
                if(v===t.virtual)b.zeroVirtualAdvance++;
                t.callbackStart=now;
            },
            after(id){
                const t=active.get(id);if(!t?.callbackStart)return;
                const now=hostNow();buckets[t.key].callbackMs+=Number(now-t.callbackStart)/1e6;
                // Handle a repeating native timer without counting its lifetime repeatedly.
                t.created=now;t.virtual=Date.now();delete t.callbackStart;
            },
            destroy(id){active.delete(id);}
        });
        hook.enable();
        return ()=>{
            hook.disable();
            const row={window:label,hostMs:Number(hostNow()-h0)/1e6,virtualMs:Date.now()-v0,buckets,pending:active.size,
                origins:Object.entries(origins).sort((a,b)=>b[1]-a[1]).slice(0,20).map(([stack,count])=>({stack,count}))};
            if(perfDir)appendFileSync(resolve(perfDir,"host-timers.jsonl"),JSON.stringify(row)+"\n");
            console.log("HOST_TIMER_TRACE "+JSON.stringify(row));
        };
    }
    // Same native strategy, time steps and telemetry in the timed control.
    // Profile only selected windows; no simulated time is advanced by the profiler.
    const windows=JSON.parse(process.env.HACK_PROFILE_WINDOWS||"[]") as [number,number][];
    let activeProfile:{session:Session,label:string,start:bigint}|null=null;
    const post=(session:Session,method:string,params:Record<string,unknown>={})=>new Promise<any>((res,rej)=>{
        (session as any).post(method,params,(err:Error|null,value:any)=>err?rej(err):res(value));
    });
    const beginProfile=async(label:string)=>{
        if(!profileEnabled||!perfDir)return;
        const session=new Session();session.connect();
        await post(session,"Profiler.enable");
        await post(session,"Profiler.setSamplingInterval",{interval:5000});
        await post(session,"Profiler.start");
        activeProfile={session,label,start:hostNow()};
    };
    const stopProfile=async()=>{
        if(!activeProfile||!perfDir)return;
        const {session,label,start}=activeProfile;activeProfile=null;
        const wallMs=Number(hostNow()-start)/1e6;
        try{
            const {profile}=await post(session,"Profiler.stop");
            writeFileSync(resolve(perfDir,label+".cpuprofile"),JSON.stringify(profile));
            writeFileSync(resolve(perfDir,"module-origins.json"),JSON.stringify(moduleOrigins));
            console.log("PERF_PROFILE "+JSON.stringify({window:label,wallMs,samples:profile.samples?.length??0}));
        }finally{session.disconnect();}
    };
    if(profileEnabled)expect(windows.every(([a,b])=>a%sampleSec===0&&b%sampleSec===0&&b<=duration&&a<b)).toBe(true);
    const started=Date.now();const trace:any[]=[];let stopAt=Infinity;const milestones:Record<string,number>={};const mark=(k:string,condition:boolean)=>{if(condition&&milestones[k]===undefined)milestones[k]=(Date.now()-started)/1000;};const workerLog:Record<number,any>={};let cycleCount=0,gangDeaths=0;let firstPurchaseAt:number|null=null,firstResetAt:number|null=null;let firstPurchaseNames:string[]=[];let firstResetSnapshot:any=null;
    // Multi-cycle observations only; never drive purchase or reset decisions.
    const resetHistory:any[]=[];
    const targetResets=0, trackNode=true, observeResets=true;
    const sequenceSnapshot=()=>({node:Player.bitNodeN,nodeReset:Player.lastNodeReset,
        owned:Object.fromEntries(Player.sourceFiles),observedAt:Date.now()});
    const sequenceObserver=makeSequenceObserver(sequenceApi,sequencePlan,sequenceApi.TIER1_COMMON,sequenceSnapshot());
    const sequenceTransitions:any[]=sequenceObserver.events;
    let nodeTransition:any=null, sequenceFailure:any=null, terminalPersistent:any=null,terminalNativeError:any=null;
    const sharedRamProof=process.env.HACK_SHARED_RAM_PROOF==="1";
    const sharedRamEvents:any[]=[];
    const getShared=()=>{try{return JSON.parse(GetServerOrThrow("home").textFiles.get("Temp/startup-helper-ram-reserve.txt" as TextFilePath)?.text??"null");}catch{return null;}};
    const homeAllocation=()=>[...workerScripts.values()].filter(w=>w.hostname==="home").map(w=>({name:w.name,pid:w.pid,ram:w.scriptRef.ramUsage,threads:w.scriptRef.threads,logs:[...(w.scriptRef.logs??[])].slice(-8)}));
    if(sharedRamProof){
        const relevant=(name:string)=>/faction-manager|contractor|scanAllServers|contract-(types|data)-safe|getPlayer|hwgw-manager|hwgw-prep|hwgw-batcher|ram-manager|fleet|stockmaster|work-for-factions/.test(name);
        const push=(event:string,pid:number,w:any)=>{if(!w||!relevant(w.name))return;
            const h=GetServerOrThrow("home");sharedRamEvents.push({event,pid,name:w.name,host:w.hostname,ram:w.scriptRef.ramUsage,threads:w.scriptRef.threads,seconds:(Date.now()-started)/1000,homeRam:h.maxRam,homeUsed:h.ramUsed,budget:getShared(),logs:event==="end"?[...(w.scriptRef.logs??[])]:undefined});};
        const originalSet=workerScripts.set.bind(workerScripts),originalDelete=workerScripts.delete.bind(workerScripts);
        workerScripts.set=(pid,w)=>{const r=originalSet(pid,w);push("start",pid,w);return r;};
        workerScripts.delete=(pid)=>{push("end",pid,workerScripts.get(pid));return originalDelete(pid);};
    }
    const captureNativeError=()=>{
        if(nodeTransition||sequenceFailure||terminalNativeError||!ErrorState.Errors.length)return false;
        const seconds=(Date.now()-started)/1000,cycleEquivalentSeconds=cycleCount/5;
        const clockValid=Number.isFinite(seconds)&&seconds>=0&&seconds<=duration&&Math.abs(seconds-cycleEquivalentSeconds)<=0.201;
        terminalNativeError={seconds:clockValid?seconds:null,rawSeconds:seconds,clockValid,cycles:cycleCount,cycleEquivalentSeconds,
            errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message.slice(0,500)})),lastTick,
            ...(sharedRamProof?{homeRam:GetServerOrThrow('home').maxRam,homeUsed:GetServerOrThrow('home').ramUsed,homeWorkers:homeAllocation(),budget:getShared()}:{})};
        console.log("NATIVE_TERMINAL_ERROR "+JSON.stringify(terminalNativeError));
        if(process.env.HACK_TERMINAL_JSONL)appendFileSync(process.env.HACK_TERMINAL_JSONL,JSON.stringify(terminalNativeError)+"\n");
        stopAt=clockValid?seconds:cycleEquivalentSeconds;
        return true;
    };
    const captureNodeTransition=()=>{
        if(firstCreditStop||nodeTransition||sequenceFailure||terminalNativeError)return false;
        const prior=sequenceObserver.current();
        // Fast path: avoid allocating an inventory per 200-ms native tick.
        // Every sampled checkpoint also independently checks exact inventory.
        if(Player.bitNodeN===prior.node&&Player.lastNodeReset===prior.nodeReset)return false;
        const event=sequenceObserver.observe(sequenceSnapshot());
        if(!event)return false;
        const expectedCredit=sequenceExpected[event.index-1];
        const fromTick=lastTick;
        Object.assign(event,{
            seconds:(event.actualNodeReset-started)/1000,observedSeconds:(Date.now()-started)/1000,
            elapsedNodeSeconds:(event.actualNodeReset-event.previousNodeReset)/1000,
            expectedCredit,fromTick,persistent:{intelligence:Player.skills.intelligence,intelligenceExp:Player.exp.intelligence,
                sleeves:Player.sleeves.map(s=>({memory:s.memory,sync:s.sync,shock:s.shock}))}
        });
        if(event.credit!==expectedCredit)event.verified=false;
        if(!event.verified||!Number.isFinite(event.seconds)||event.seconds<0){
            sequenceFailure={...event,reason:"unexpected native transition, reset, credit or destination"};
            stopAt=(Date.now()-started)/1000;
        }else{
            // The native reset owns every game-state mutation and callback.
            // Refresh reference, and distinguish node resets from aug resets.
            home=GetServerOrThrow("home");
            lastSeenReset=Player.lastAugReset;pendingPurchaseAt=null;pendingPurchaseNames=[];
            priorInstalled=new Map(Player.augmentations.map(a=>[a.name,a.level]));
            lastTick=tickSnapshot();
            if(firstCreditStopEnabled&&event.index===1){
                firstCreditStop={...event,verified:true};
                terminalPersistent={...event.persistent,sourceFiles:Object.fromEntries(Player.sourceFiles)};
                stopAt=(Date.now()-started)/1000;
            }
            if(event.goalReached){
                terminalPersistent={...event.persistent,sourceFiles:Object.fromEntries(Player.sourceFiles)};
                nodeTransition={...event,verified:true};
                stopAt=(Date.now()-started)/1000;
            }
        }
        console.log("NATIVE_SEQUENCE_TRANSITION "+JSON.stringify(event));
        if(process.env.HACK_SEQUENCE_EVENTS)appendFileSync(process.env.HACK_SEQUENCE_EVENTS,JSON.stringify(event)+"\n");
        return true;
    };
    let lastSeenReset=startingAugReset, pendingPurchaseAt:number|null=null, pendingPurchaseNames:string[]=[];
    let priorInstalled=new Map(Player.augmentations.map(a=>[a.name,a.level]));
    const tickSnapshot=()=>{
        const wd=GetServer("w0r1d_d43m0n") as any;
        return {seconds:(Date.now()-started)/1000,node:Player.bitNodeN,cash:Player.money,hack:Player.skills.hacking,
            homeRam:home.maxRam,gangMembers:Player.gang?.members.length??0,cycleHacking:Player.moneySourceA.hacking,
            nodeHacking:Player.moneySourceB.hacking,nodeTotal:Player.moneySourceB.total,
            redPill:Player.augmentations.some(a=>a.name==="The Red Pill"),daemonRooted:!!wd?.hasAdminRights,
            daemonRequired:wd?.requiredHackingSkill??null};
    };
    let lastTick=observeResets?tickSnapshot():null;
    // Read-only finance observer: no native state writes, API mutations, random
    // calls, additional virtual timers or gameplay strategy decisions. Native
    // stage changes between ticks are bracketed, not falsely timed at samples.
    let r3Prior:any=null,r3DecisionRaw='',r3WorkerPid:number|null=null,r3WorkerEpoch:number|null=null;
    let r3DividendCount=0,r3DividendTotal=0,r3OtherLedgerTotal=0,r3EventCount=0,r3FirstWorkerAt:number|null=null;
    const r3Emit=(event:any)=>{
        if(!r3Observe)return;
        r3EventCount++;appendFileSync(process.env.HACK_R3_EVENTS!,JSON.stringify(event)+"\n");
    };
    const r3FinancePeek=(where:string,engineBefore?:number)=>{
        if(!r3Observe)return;
        const c=Player.corporation;
        if(!c)return;
        const at=(Date.now()-started)/1000,ledger=Player.moneySourceB.corporation;
        const round=c.fundingRound,pub=c.public,rate=c.dividendRate;
        // getInvestmentOffer() in pinned native source is a pure calculation
        // from cached valuation; no RNG, valuation mutation or offer acceptance.
        const offer=r3Prior&&r3Prior.round===round&&r3Prior.public===pub&&r3Prior.valuation===c.valuation
            ?r3Prior.offer:c.getInvestmentOffer();
        const now={at,where,node:Player.bitNodeN,epoch:Player.lastAugReset,round,public:pub,rate,ledger,
            funds:c.funds,revenue:c.revenue,expenses:c.expenses,valuation:c.valuation,offer,
            shares:c.numShares,totalShares:c.totalShares,investorShares:c.investorShares,issuedShares:c.issuedShares};
        if(!r3Prior||r3Prior.round!==round||r3Prior.public!==pub||r3Prior.rate!==rate)
            r3Emit({kind:!r3Prior?'corp_created':r3Prior.round!==round?'funding_round':r3Prior.public!==pub?'public_transition':'dividend_rate',
                previous:r3Prior,current:now});
        if(engineBefore!==undefined){
            // Engine.updateGame(1) is synchronous. Native Corporation.process
            // calls Player.gainMoney(...,"corporation") for actual dividends.
            // Separate that ledger delta from share-sale/other script revenue.
            const delta=ledger-engineBefore;
            if(delta>0&&pub&&rate>0){
                r3DividendCount++;r3DividendTotal+=delta;
                r3Emit({kind:'native_engine_dividend',at,epoch:Player.lastAugReset,delta,ledger,rate,total:r3DividendTotal,count:r3DividendCount});
            }else if(delta!==0){
                r3OtherLedgerTotal+=delta;r3Emit({kind:'other_engine_corp_ledger',at,delta,ledger});
            }
        }else if(r3Prior&&ledger!==r3Prior.ledger){
            const delta=ledger-r3Prior.ledger;r3OtherLedgerTotal+=delta;
            r3Emit({kind:'between_tick_corp_ledger',previousAt:r3Prior.at,at,delta,ledger});
        }
        // Only scan until the real R3 child is found per native aug epoch.
        if(round>=2&&!pub&&(r3WorkerEpoch!==Player.lastAugReset||r3WorkerPid===null||!workerScripts.has(r3WorkerPid))){
            const worker=[...workerScripts.values()].find(w=>w.name.endsWith('corp/corp-round3.js')||w.name==='corp-round3.js');
            if(worker){
                r3WorkerPid=worker.pid;r3WorkerEpoch=Player.lastAugReset;
                if(r3FirstWorkerAt===null)r3FirstWorkerAt=at;
                r3Emit({kind:'actual_r3_worker',previousAt:r3Prior?.at??null,at,epoch:r3WorkerEpoch,pid:r3WorkerPid,name:worker.name,args:[...worker.scriptRef.args]});
            }
        }
        if(round>=2&&!pub){
            const raw=home.textFiles.get('Temp/corp-r3-decision-window.txt' as TextFilePath)?.text??'';
            if(raw&&raw!==r3DecisionRaw){
                r3DecisionRaw=raw;
                const decision=JSON.parse(raw);
                r3Emit({kind:'private_decision',at,decisionAt:(decision.time-started)/1000,epoch:Player.lastAugReset,decision});
            }
        }
        r3Prior=now;
    };
    const cycle=setInterval(()=>{
        captureNodeTransition();captureNativeError();
        if(firstCreditStop||nodeTransition||sequenceFailure||terminalNativeError){cycleCount++;return;}
        r3FinancePeek('before_engine');
        const r3DividendBefore=r3Observe?Player.moneySourceB.corporation:undefined;
        const gangMembersBefore=Player.gang?.members.length??0;
        if(cycleCount===0)startupDiagnostic("engine:firstTick:begin");
        Engine.updateGame(1);Player.lastUpdate=Date.now();
        r3FinancePeek('after_engine',r3DividendBefore);
        const changedDuringTick=captureNodeTransition();captureNativeError();
        if(firstCreditStop||nodeTransition||sequenceFailure||terminalNativeError){cycleCount++;return;}
        if(cycleCount===0)startupDiagnostic("engine:firstTick:updateComplete");
        if(firstPurchaseAt===null&&Player.queuedAugmentations.length>0){
            firstPurchaseAt=(Date.now()-started)/1000;firstPurchaseNames=Player.queuedAugmentations.map(a=>a.name);
        }
        if(firstResetAt===null&&Player.lastAugReset>startingAugReset){
            firstResetAt=(Date.now()-started)/1000;
            firstResetSnapshot={installed:Player.augmentations.map(a=>({name:a.name,level:a.level})),cash:Player.money,hack:Player.skills.hacking,homeRam:home.maxRam,gangMembers:Player.gang?.members.length??0};
        }
        if(observeResets){
            if(Player.lastAugReset>lastSeenReset){
                const installed=Player.augmentations.map(a=>({name:a.name,level:a.level}));
                const added=installed.map(a=>({name:a.name,levels:a.level-(priorInstalled.get(a.name)??0)})).filter(a=>a.levels>0);
                const record={index:resetHistory.length+1,node:Player.bitNodeN,sequenceStep:sequenceTransitions.length+1,nodeAgeSeconds:(Player.lastAugReset-Player.lastNodeReset)/1000,gameResetAt:(Player.lastAugReset-started)/1000,
                    observedAt:(Date.now()-started)/1000,firstQueueObservedAt:pendingPurchaseAt,largestObservedQueue:[...pendingPurchaseNames],
                    installed,added,preResetLastTick:lastTick,postResetFirstTick:tickSnapshot()};
                resetHistory.push(record);
                console.log("NATIVE_AUG_RESET "+JSON.stringify(record));
                priorInstalled=new Map(installed.map(a=>[a.name as (typeof Player.augmentations)[number]["name"],a.level]));
                lastSeenReset=Player.lastAugReset;
                pendingPurchaseAt=null;pendingPurchaseNames=[];
            }
            if(Player.queuedAugmentations.length>0){
                if(pendingPurchaseAt===null)pendingPurchaseAt=(Date.now()-started)/1000;
                if(Player.queuedAugmentations.length>pendingPurchaseNames.length)pendingPurchaseNames=Player.queuedAugmentations.map(a=>a.name);
            }
            lastTick=tickSnapshot();
        }
        const gangMembersAfter=Player.gang?.members.length??0;
        if(!changedDuringTick&&gangMembersAfter<gangMembersBefore)gangDeaths+=gangMembersBefore-gangMembersAfter;
        if(GameCycleEvents.hasSubscribers())GameCycleEvents.emit();
        cycleCount++;
        if(cycleCount===1)startupDiagnostic("engine:firstTick:end");
    },200);
    const observe=()=>{
        captureNodeTransition();captureNativeError();
        if(!firstCreditStop&&!nodeTransition&&!sequenceFailure&&!terminalNativeError&&!sequenceApi.sameInventory(Object.fromEntries(Player.sourceFiles),sequenceObserver.current().owned)){
            sequenceFailure={reason:"Source-File inventory changed without native node reset",actual:Object.fromEntries(Player.sourceFiles)};
            stopAt=(Date.now()-started)/1000;
            console.log("NATIVE_SEQUENCE_FAILURE "+JSON.stringify(sequenceFailure));
        }
        if(firstCreditStop||nodeTransition||sequenceFailure||terminalNativeError){trace.push({seconds:(Date.now()-started)/1000,cycles:cycleCount,nodeTransition,sequenceFailure,terminalNativeError,postTransition:!!nodeTransition||!!firstCreditStop,postError:!!terminalNativeError});return;}
        let frontloadRecord:any=null;
        if(frontloadObserve){
            try{frontloadRecord=JSON.parse(home.textFiles.get("frontload-home-pilot.txt" as TextFilePath)?.text??"null");}catch{}
            if(frontloadRecord&&JSON.stringify(frontloadRecord)!==JSON.stringify(frontloadRecords.at(-1)?.record)){
                const observed={seconds:(Date.now()-started)/1000,record:frontloadRecord,homeRam:home.maxRam,homeCores:home.cpuCores,installed:Player.augmentations.map(x=>({name:x.name,level:x.level})),queued:Player.queuedAugmentations.map(x=>({name:x.name,level:x.level}))};
                frontloadRecords.push(observed);console.log("FRONTLOAD_HOME_OBSERVED "+JSON.stringify(observed));
            }
        }
        // Bound diagnostic memory over multi-day game horizons. Keep only the
        // latest 40 worker logs; the gameplay and transition journal remains.
        for(const key of Object.keys(workerLog))delete workerLog[Number(key)];
        for(const [pid,w] of [...workerScripts].slice(0,40))workerLog[pid]={name:w.name,host:w.hostname,args:w.scriptRef.args,ram:w.scriptRef.ramUsage,logs:[...(w.scriptRef.logs??[])].slice(-5)};
        const all=GetAllServers();
        const handoff=home.textFiles.get("Temp/gang-handoff-status.txt" as TextFilePath)?.text;
        let handoffStatus=null,affordableAugs=null,earlyBudget=null;
        try{earlyBudget=JSON.parse(home.textFiles.get("Temp/early-aug-budget.txt" as TextFilePath)?.text??"null");}catch{}
        if(handoff)try{handoffStatus=JSON.parse(handoff);}catch{}
        const affordable=home.textFiles.get("Temp/affordable-augs.txt" as TextFilePath)?.text;
        if(affordable)try{const a=JSON.parse(affordable);affordableAugs={names:a.affordable_augs,count:a.affordable_count,unique:a.affordable_count_ex_nf,totalCost:a.total_aug_cost,withinCurrentCash:Number(a.total_aug_cost??Infinity)<=Player.money,queued:a.awaiting_install_augs};}catch{}
        if(process.env.BN_STOP_AFTER_AUG_SECONDS&&firstResetAt!==null&&stopAt===Infinity)stopAt=firstResetAt+Number(process.env.BN_STOP_AFTER_AUG_SECONDS);
        if(targetResets&&resetHistory.length>=targetResets&&stopAt===Infinity)stopAt=resetHistory[targetResets-1].observedAt+Number(process.env.BN_POST_RESET_SECONDS||900);
        if(process.env.BN_STOP_GANG_MEMBERS && (Player.gang?.members.length??0)>=Number(process.env.BN_STOP_GANG_MEMBERS)
            && (!process.env.BN_REQUIRE_HOME_RAM || home.maxRam>=Number(process.env.BN_REQUIRE_HOME_RAM)) && stopAt===Infinity)stopAt=(Date.now()-started)/1000+Number(process.env.BN_POST_GANG_SECONDS||0);
        for(const n of [300000,1e6,1e7,1e8,1e9,1e10,1e11,1e12])mark("wallet:"+n,Player.money>=n);
        mark("gang:created",!!Player.gang);mark("gang:full",Player.gang?.members.length===12);
        mark("first-augs-owned",Player.augmentations.length>0);mark("first-augmentation-reset",Player.lastAugReset>startingAugReset);mark("NMI",Player.augmentations.some(a=>a.name==="Neuroreceptor Management Implant"));
        mark("RedPill",Player.augmentations.some(a=>a.name==="The Red Pill"));mark("4S",Player.has4SDataTixApi);
        const worldDaemon=all.find(s=>s.hostname==="w0r1d_d43m0n");
        const daemonRequired=(worldDaemon as any)?.requiredHackingSkill;
        const currentInventory=Object.fromEntries(Player.sourceFiles);
        let selection:any=null;
        try{selection=JSON.parse(home.textFiles.get("Temp/bn-sequence-selection.txt" as TextFilePath)?.text??"null");}catch{}
        if(selection&&(selection.name!==sequenceName||selection.current!==Player.bitNodeN||selection.nodeReset!==Player.lastNodeReset||
            !sequenceApi.sameInventory(selection.owned,currentInventory)||
            selection.next?.node!==sequenceApi.nextTarget(sequencePlan,currentInventory,Player.bitNodeN)?.node)){
            sequenceFailure={reason:"actual autopilot selection disagrees with native inventory or route",selection,currentInventory};
            console.log("NATIVE_SEQUENCE_FAILURE "+JSON.stringify(sequenceFailure));
            stopAt=(Date.now()-started)/1000;
        }
        const c=Player.corporation;
        const corporationState=c?{funds:c.funds,revenue:c.revenue,expenses:c.expenses,divisions:c.divisions.size,public:c.public,fundingRound:c.fundingRound}:null;
        const nodeProgress=trackNode?{node:Player.bitNodeN,sourceLevel:Player.sourceFiles.get(Player.bitNodeN)??0,
            daedalusInvited:Player.factionInvitations.includes("Daedalus" as FactionName),
            daedalusJoined:Player.factions.includes("Daedalus" as FactionName),
            daedalusRep:Factions["Daedalus" as FactionName]?.playerReputation??0,
            installedUnique:Player.augmentations.length,
            daemonPresent:!!worldDaemon,daemonRooted:!!worldDaemon?.hasAdminRights,
            daemonRequired:Number.isFinite(daemonRequired)?daemonRequired:null,
            daemonHackReady:!!worldDaemon&&Number.isFinite(daemonRequired)&&Player.skills.hacking>=daemonRequired,
            redPill:Player.augmentations.some(a=>a.name==="The Red Pill"),
            nmi:Player.augmentations.some(a=>a.name==="Neuroreceptor Management Implant")}:undefined;
        if(nodeProgress){
            mark("Daedalus:invited",nodeProgress.daedalusInvited);
            mark("Daedalus:joined",nodeProgress.daedalusJoined);
            mark("Daedalus:hack2500",Player.skills.hacking>=2500);
            mark("Daemon:present",nodeProgress.daemonPresent&&nodeProgress.redPill);
            mark("Daemon:ready",nodeProgress.daemonRooted&&nodeProgress.daemonHackReady&&nodeProgress.redPill);
        }
        mark("slum-snakes:invited",Player.factionInvitations.includes(FactionName.SlumSnakes));
        mark("slum-snakes:joined",Player.factions.includes(FactionName.SlumSnakes));
        mark("karma:-54000",Player.karma<=-54000);mark("home:64GB",home.maxRam>=64);mark("home:128GB",home.maxRam>=128);
        const stocks=Object.values(StockMarket).filter((x):x is Stock=>x instanceof Stock);
        const grossLong=stocks.reduce((v,s)=>v+s.playerShares*s.price,0);
        const grossShort=stocks.reduce((v,s)=>v+s.playerShortShares*(2*s.playerAvgShortPx-s.price),0);
        // Native bid/ask and commissions: liquidation proceeds, not realized income.
        const liquidatable=stocks.reduce((v,s)=>v+(getSellTransactionGain(s,s.playerShares,PositionType.Long)??0)+(getSellTransactionGain(s,s.playerShortShares,PositionType.Short)??0),0);
        trace.push({...(frontloadObserve?{homeCores:home.cpuCores,frontloadRecord}:{}),seconds:(Date.now()-started)/1000,cycles:cycleCount,cash:Player.money,hack:Player.skills.hacking,hackingIncome:Player.moneySourceA.hacking,
            skills:{...Player.skills},karma:Player.karma,factions:Player.factions.map(f=>({name:f,rep:Factions[f]?.playerReputation??0})),
            factionInvitations:[...Player.factionInvitations],installed:Player.augmentations.map(a=>({name:a.name,level:a.level})),queued:Player.queuedAugmentations.map(a=>({name:a.name,level:a.level})),lastAugReset:Player.lastAugReset,
            sequence:{sequenceName,step:sequenceTransitions.length+1,completed:sequenceTransitions.length,sourceFiles:currentInventory,
                nodeAgeSeconds:(Date.now()-Player.lastNodeReset)/1000,intelligence:Player.skills.intelligence,intelligenceExp:Player.exp.intelligence,
                selection,corporation:corporationState,resetCount:resetHistory.length,lastAugResetEvent:resetHistory.at(-1)??null},
            nodeProgress,pendingPurchaseAt:observeResets?pendingPurchaseAt:undefined,activeWork:Player.currentWork?.type??null,workDetail:Player.currentWork?{type:Player.currentWork.type,crime:(Player.currentWork as any).crimeType,faction:(Player.currentWork as any).factionName,focus:Player.focus}:null,affordableAugs,earlyBudget,firstPurchaseAt,firstPurchaseNames,firstResetAt,firstResetSnapshot,sleeves:Player.sleeves.map(s=>({sync:s.sync,shock:s.shock,work:s.currentWork?.type??null,skills:{...s.skills}})),
            nodeIncome:{...Player.moneySourceB},stock:{wse:Player.hasWseAccount,tix:Player.hasTixApiAccess,full:Player.has4SDataTixApi,grossLong,grossShort,liquidatable,walletPlusLiquidation:Player.money+liquidatable},hashes:Player.hashManager.hashes,purchasedServers:Player.purchasedServers.length,bladeburner:!!Player.bladeburner,corporation:!!Player.corporation,homePrograms:[...home.programs],
            handoff:handoffStatus,homeRamUpgradeCost:Player.getUpgradeHomeRamCost(),gang:Player.gang?{deathsObservedDuringEngineUpdates:gangDeaths,members:Player.gang.members.length,territory:Player.gang.getTerritory(),power:Player.gang.getPower(),respect:Player.gang.respect,wantedPenalty:Player.gang.getWantedPenalty()}:null,workers:workerScripts.size,rooted:all.filter(s=>s.hasAdminRights).length,homeRam:home.maxRam,homeUsed:home.ramUsed,cashSources:{...Player.moneySourceA},
            running:[...workerScripts.values()].map(w=>({name:w.name,host:w.hostname,threads:w.scriptRef.threads})).slice(0,30)});
    };
    const contractFixtures:CodingContract[]=[];
    let launch:any;const ramCatalog:Record<string,number|null>={};
    try{
        startupDiagnostic("initial:beforeObserve",{startingHome,startingCash,startingHack,mode});
        observe();
        startupDiagnostic("initial:afterObserve",{initial:trace.at(-1)});
        if(process.env.HACK_DIAG_JSONL&&process.env.HACK_TRACE_JSONL)
            appendFileSync(process.env.HACK_TRACE_JSONL,JSON.stringify(trace.at(-1))+"\n");
        if(mode==="smoke"){
            home.writeToScriptFile("native-child.js" as ScriptFilePath,'export async function main(ns){const start=Date.now();const perf=performance.now();await ns.sleep(1000); ns.write("/Temp/native-child.txt", JSON.stringify({start,end:Date.now(),constructed:new Date().getTime(),perfDelta:performance.now()-perf,random:Math.random()}), "w");}');
            home.writeToScriptFile("native-parent.js" as ScriptFilePath,'export async function main(ns){const p=ns.run("native-child.js");ns.write("/Temp/native-parent.txt",String(p),"w");await ns.sleep(2000);}');
            launch=runNative("native-parent.js");
        }else{
            const count=installRepo(process.env.HACK_SCRIPTS!,home);
            if(modeled&&modelModule){
                for(const [name,kind] of [["casino.js","casino"],["Infil/direct-infil.js","infiltration"]] as const){
                    const file=home.scripts.get(name as ScriptFilePath)!;
                    const before=file.getRamUsage(home.scripts);
                    const original=readFileSync(resolve(process.env.HACK_SCRIPTS!,name),"utf8");
                    home.writeToScriptFile(name as ScriptFilePath,modelModule.modeledUiSource(original,kind));
                    const after=home.scripts.get(name as ScriptFilePath)!.getRamUsage(home.scripts);
                    expect(after).toBe(before);
                    console.log("MODELED_UI_RAM "+JSON.stringify({name,before,after}));
                }
                if(modelWorkerFixture)home.writeToScriptFile("autopilot.js" as ScriptFilePath,'export async function main(ns){ns.write("Temp/model-callback-sentinel.txt",String(Date.now()),"w");await ns.sleep(999999);}');
                if(modelResetFixture||modelStaleFixture)home.writeToScriptFile("modeled-reset-fixture.js" as ScriptFilePath,'export async function main(ns){ns.singularity.softReset("autopilot.js");}');
            }
            console.log("HACK_INSTALLED",count);
            for(const name of ["autopilot.js","daemon/daemon.js","gangs/gangs.js","sleeve/sleeve.js","work-for-factions.js","stocks/stockmaster.js","hacking/hwgw-manager.js","hacking/hwgw-prep.js","Tasks/contractor.js","faction-manager.js"]){
                const file=home.scripts.get(name as ScriptFilePath);if(file)ramCatalog[name]=file.getRamUsage(home.scripts);
            }
            console.log("NATIVE_RAM_CATALOG "+JSON.stringify(ramCatalog));
            startupDiagnostic("catalog:complete",{ramCatalog});
            let args=JSON.parse(process.env.HACK_ARGS_JSON||"[]");
            if(process.env.HACK_CONTRACT_PROBE){
                // Native, fixed test contracts only in isolated regression runs.
                expect(["Tasks/contractor.js.solver.js","coding-contracts.js"]).toContain(mode);
                const inputs=["25525511135","0000","101023","2252215287","999999999999"];
                for(const [i,input] of inputs.entries()){
                    const contract=new CodingContract("ip-regression-"+i+".cct",CodingContractName.GenerateIPAddresses,{type:CodingContractRewardType.Money});
                    contract.state=input;
                    home.addContract(contract);
                    contractFixtures.push(contract);
                }
                if(mode==="Tasks/contractor.js.solver.js")args=[JSON.stringify(contractFixtures.map(c=>({contract:c.fn,hostname:"home",type:c.type,dataJson:JSON.stringify(c.getData())})))];
                startupDiagnostic("contract:fixture",{mode,inputs,expected:contractFixtures.map(c=>c.getAnswer())});
            }
            // Persist the test's chosen options so the actual native reset
            // callback (which launches a bare entrypoint) retains the policy.
            startupDiagnostic("config:beforeAutopilot");
            if(process.env.BN_AUTOPILOT_CONFIG_JSON){
                const path="autopilot.js.config.txt" as TextFilePath;
                const current=JSON.parse(home.textFiles.get(path)?.text??"{}");
                home.writeToTextFile(path,JSON.stringify({...Array.isArray(current)?Object.fromEntries(current):current,...JSON.parse(process.env.BN_AUTOPILOT_CONFIG_JSON)}));
            }
            // This is a native engine, not a DOM. Disable the existing optional stock HUD
            // without changing its trading rules or worker RAM cost.
            startupDiagnostic("config:afterAutopilot:beforeStock");
            const stockConfig="stocks/stockmaster.js.config.txt" as TextFilePath;
            const rawStockConfig=home.textFiles.get(stockConfig)?.text;
            const stockOverrides=rawStockConfig?JSON.parse(rawStockConfig):{};
            home.writeToTextFile(stockConfig,JSON.stringify({...Array.isArray(stockOverrides)?Object.fromEntries(stockOverrides):stockOverrides,disableHud:true}));
            startupDiagnostic("config:afterStock:beforeSleeve");
            if(fixture.sleeveCashTarget>0){
                const path="sleeve/sleeve.js.config.txt" as TextFilePath;
                const before=home.textFiles.get(path)?.text;
                const overrides=before?Object.fromEntries(Array.isArray(JSON.parse(before))?JSON.parse(before):Object.entries(JSON.parse(before))):{};
                home.writeToTextFile(path,JSON.stringify({...overrides,"startup-cash-target":fixture.sleeveCashTarget}));
            }
            startupDiagnostic("config:afterSleeve",{mode});
            if(process.env.HACK_ANALYZER_PROBE)startupDiagnostic("analyzer:fixture",{programs:[...home.programs],args});
            if(process.env.HACK_IMPORT_PROBE){
                const body='export async function main(ns){ns.write("/Temp/ci-entry.txt","entered","w");await ns.sleep(1000);ns.write("/Temp/ci-entry.txt","slept","w");await ns.sleep(3000);}';
                if(mode==="native-noimport-probe.js")home.writeToScriptFile(mode as ScriptFilePath,body);
                if(mode==="native-import-probe.js")home.writeToScriptFile(mode as ScriptFilePath,'import "./autopilot.js";\n'+body);
            }
            if(mode==="multi"){
                const launched=args.map((entry:any)=>({name:entry.name,...runNative(entry.name,entry.args??[])}));
                launch={pid:launched[0].pid,workers:launched};
            }else launch=runNative(mode,args);
        }
        startupDiagnostic("launch:complete",{launch});
        for(let elapsed=0;elapsed<duration;elapsed+=sampleSec){
            if(modelWorkerFixture){
                const epoch=Player.lastAugReset;
                const startedInfil=modelEvents.some(v=>v.kind==="infiltration"&&v.event==="start"&&v.augReset===epoch);
                const startedCasino=modelEvents.some(v=>v.kind==="casino"&&v.event==="start"&&v.augReset===epoch);
                const goal=Player.city==="Aevum"?100000:300000;
                if(!startedInfil&&Player.money<goal){
                    const company=Player.city==="Aevum"?"NetLink Technologies":"Joe\'s Guns";
                    runNative("Infil/direct-infil.js",["--bootstrap","--start","--reward","money","--company",company,"--runs",1,"--min-cash",Math.ceil(goal-Player.money),"--wait",90]);
                }
                if(!startedCasino&&Player.money>=goal&&Player.getCasinoWinnings()<1e10)runNative("casino.js",["--kill-all-scripts","--on-completion-script","autopilot.js"]);
                if(elapsed===240&&!modelStaleFixture){
                    expect(Player.getCasinoWinnings()).toBe(1e10);
                    runNative("casino.js",["--kill-all-scripts","--on-completion-script","autopilot.js"]);
                }
            }
            if(modelStaleFixture&&elapsed===60){
                expect(modelEvents.filter(x=>x.kind==="casino"&&x.event==="start")).toHaveLength(1);
                expect(modelEvents.filter(x=>x.kind==="casino"&&x.event==="finish")).toHaveLength(0);
                console.log("MODELED_UI_INFLIGHT_RESET_FIXTURE "+JSON.stringify({at:Date.now(),epoch:Player.lastAugReset}));
                runNative("modeled-reset-fixture.js");
            }
            if(modelResetFixture&&elapsed===300){
                expect(modelEvents.filter(x=>x.kind==="casino"&&x.event==="finish"&&x.payout>0)).toHaveLength(1);
                console.log("MODELED_UI_SOFT_RESET_FIXTURE "+JSON.stringify({at:Date.now(),epoch:Player.lastAugReset}));
                runNative("modeled-reset-fixture.js");
            }
            const window=windows.find(([a])=>a===elapsed);
            if(window)await beginProfile(window.join("-"));
            const finishTimerTrace=timerTrace&&elapsed>=timerStart&&elapsed<timerEnd?traceHostTimers(elapsed+"-"+(elapsed+sampleSec)):null;
            const t0=hostNow(), cpu0=process.cpuUsage(), modules0=esmCounter, workers0=workerScripts.size;
            startupDiagnostic("advance:begin",{elapsed,step:Math.min(sampleSec,duration-elapsed),workers:[...workerScripts.values()].map(w=>({name:w.name,host:w.hostname,logs:[...(w.scriptRef.logs??[])].slice(-2)})).slice(0,20)});
            const stepMs=Math.round(Math.min(sampleSec,duration-elapsed)*1000);
            if(process.env.HACK_IMPORT_PROBE&&elapsed===0){
                startupDiagnostic("advance:zero:begin");
                await jest.advanceTimersByTimeAsync(0);
                startupDiagnostic("advance:zero:end");
                startupDiagnostic("advance:200ms:begin");
                await jest.advanceTimersByTimeAsync(200);
                startupDiagnostic("advance:200ms:end");
                await jest.advanceTimersByTimeAsync(stepMs-200);
            }else await jest.advanceTimersByTimeAsync(stepMs);
            const t1=hostNow();
            finishTimerTrace?.();
            startupDiagnostic("advance:complete",{elapsed,workers:workerScripts.size});
            observe();const sample=JSON.stringify(trace.at(-1));
            if(firstCreditStopEnabled&&trace.at(-1)?.seconds===8100&&!trace.at(-1)?.postError&&!trace.at(-1)?.postTransition){
                frontloadPrefixRng=currentSeed();console.log("FRONTLOAD_PREFIX_RNG "+JSON.stringify({seconds:8100,seed:frontloadPrefixRng}));
            }
            const t2=hostNow();
            startupDiagnostic("observe:complete",{seconds:trace.at(-1).seconds,workers:workerScripts.size});
            if(process.env.HACK_TRACE_JSONL)appendFileSync(process.env.HACK_TRACE_JSONL,sample+"\n");
            console.log("HACK_SAMPLE "+sample);
            if(r3Observe&&trace.at(-1)?.seconds<=r3PrefixCutoff){
                const row=trace.at(-1),idx=row.seconds/180-1,previous=r3HistoryLines[idx];
                if(row.postError||row.postTransition||!Number.isInteger(idx)||sample!==previous){
                    console.log('R3_PREFIX_MISMATCH '+JSON.stringify({seconds:row.seconds,index:idx,previous:previous?JSON.parse(previous):null,actual:row}));
                    throw Error('R3 candidate diverged from immutable historical raw checkpoint before permitted R3 boundary');
                }
                r3PrefixCompared++;
            }
            if(perfDir){
                const t3=hostNow(),usage=process.cpuUsage(cpu0);
                const row={from:elapsed,to:trace.at(-1).seconds,gameSeconds:trace.at(-1).seconds-elapsed,
                    advanceMs:Number(t1-t0)/1e6,observeMs:Number(t2-t1)/1e6,journalMs:Number(t3-t2)/1e6,
                    cpuMs:(usage.user+usage.system)/1000,compiledModules:esmCounter-modules0,
                    workersBefore:workers0,workersAfter:workerScripts.size,heapUsed:process.memoryUsage().heapUsed};
                appendFileSync(resolve(perfDir,"host-timing.jsonl"),JSON.stringify(row)+"\n");
                console.log("PERF_TIMING "+JSON.stringify(row));
            }
            if(windows.some(([,b])=>b===elapsed+sampleSec))await stopProfile();
            if((Date.now()-started)/1000>=stopAt)break;
        }
        if(mode==="smoke"){
            const probe=JSON.parse(home.textFiles.get("Temp/native-child.txt" as TextFilePath)?.text??"null");
            expect(probe.start).toBeGreaterThanOrEqual(started);
            expect(probe.start).toBeLessThanOrEqual(started+1000);
            expect(probe.end-probe.start).toBe(1000);
            expect(probe.constructed).toBe(probe.end);
            expect(probe.perfDelta).toBe(1000);
            expect(probe.random).toBeGreaterThanOrEqual(0);
            expect(probe.random).toBeLessThan(1);
            console.log("NATIVE_WORKER_CLOCK_PROBE "+JSON.stringify(probe));
        }
        else{
            expect(consoleErrors.filter(e=>/Error occurred while attempting to compile|Unexpected error|Script crashed/.test(e))).toEqual([]);
            if(process.env.HACK_ANALYZER_PROBE){
                const result=JSON.parse(home.textFiles.get("Temp/analyze-hack.txt" as TextFilePath)?.text??"null");
                expect(Array.isArray(result)).toBe(true);
                expect(result.length).toBeGreaterThan(0);
                startupDiagnostic("analyzer:output:raw",{count:result.length,sha:createHash("sha256").update(JSON.stringify(result)).digest("hex"),nonFinite:result.filter((v:any)=>typeof v.hostname!=="string"||!Number.isFinite(v.gainRate)||!Number.isFinite(v.expRate)).map((v:any)=>v.hostname)});
                expect(result.every((v:any)=>typeof v.hostname==="string"&&Number.isFinite(v.gainRate)&&Number.isFinite(v.expRate))).toBe(true);
                startupDiagnostic("analyzer:output:validated",{count:result.length,sha:createHash("sha256").update(JSON.stringify(result)).digest("hex"),rows:result});
            }else if(process.env.HACK_CONTRACT_PROBE){
                expect(contractFixtures.length).toBe(5);
                expect(contractFixtures.every(c=>!home.getContract(c.fn)&&c.tries===0)).toBe(true);
                expect(Player.money).toBeGreaterThan(startingCash);
                expect(consoleErrors).toEqual([]);
                startupDiagnostic("contract:allSolved",{mode,count:contractFixtures.length,reward:Player.money-startingCash,allFirstTry:true});
            }else expect(trace.some(t=>t.workers>0)).toBe(true);
            expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message.slice(0,300)}))).toEqual([]);
            if(process.env.HACK_IMPORT_PROBE&&["native-noimport-probe.js","native-import-probe.js"].includes(mode)){
                expect(home.textFiles.get("Temp/ci-entry.txt" as TextFilePath)?.text).toBe("slept");
            }
            if(process.env.HACK_REQUIRE_HACKING_INCOME==="1")expect(Player.moneySourceA.hacking).toBeGreaterThan(0);
            if(process.env.HACK_REQUIRE_GANG==="1")expect(trace.some(t=>(t.gang?.members??0)>0)).toBe(true);
            expect(sequenceFailure).toBeNull();expect(terminalNativeError).toBeNull();
            expect(sequenceTransitions.every(e=>e.verified)).toBe(true);
            if(!modelWorkerFixture)expect(trace.some(s=>s.sequence?.selection?.name===sequenceName)).toBe(true);
            if(nodeTransition){
                expect(nodeTransition.verified).toBe(true);
                expect(sequenceTransitions.map(e=>e.credit)).toEqual(sequenceExpected);
                expect(sequenceApi.sameInventory(terminalPersistent.sourceFiles,sequenceApi.TIER1_COMMON)).toBe(true);
            }
            if(process.env.BN_REQUIRE_AUTOPILOT==="1")expect(trace.some(t=>t.running?.some((w:any)=>w.name==="autopilot.js"))).toBe(true);
        }
        if(modeled&&process.env.HACK_UI_MODEL_VALIDATION==='1'){
            expect(modelEvents.filter(v=>v.kind==="casino"&&v.event==="finish"&&v.payout>0)).toHaveLength(modelResetFixture?2:1);
            expect(modelEvents.filter(v=>v.kind==="casino"&&v.event==="restart")).toHaveLength(modelResetFixture?2:1);
            const payouts=modelEvents.filter(v=>v.kind==="casino"&&v.event==="finish");
            for(const e of payouts){expect(e.sourceAfter).toBe(1e10);expect(e.sourceAfter-e.sourceBefore).toBe(e.payout);expect(e.sourceNodeAfter-e.sourceNodeBefore).toBe(e.payout);expect(e.cashAfter-e.cashBefore).toBeCloseTo(e.payout,2);}
            expect(new Set(payouts.map(v=>v.nodeReset+":"+v.augReset)).size).toBe(payouts.length);
            expect(modelEvents.some(v=>v.kind==="infiltration"&&v.event==="finish"&&v.success&&v.payout>0)).toBe(true);
            if(modelResetFixture||modelStaleFixture)expect(resetHistory.length).toBeGreaterThanOrEqual(1);
            if(modelWorkerFixture&&!modelStaleFixture)expect(modelEvents.some(v=>v.kind==="casino"&&v.event==="denied"&&v.reason==="casino-cap")).toBe(true);
            if(modelStaleFixture){
                expect(modelEvents.filter(v=>v.kind==="casino"&&v.event==="cancelled-stale")).toHaveLength(1);
                expect(modelEvents.filter(v=>v.kind==="casino"&&v.event==="start")).toHaveLength(2);
                expect(payouts[0].augReset).not.toBe(modelEvents.find(v=>v.kind==="casino"&&v.event==="start").augReset);
            }
            console.log("MODELED_UI_GATE "+JSON.stringify({workerFixture:modelWorkerFixture,resetFixture:modelResetFixture,staleFixture:modelStaleFixture,events:modelEvents.length,payouts:payouts.length,resets:resetHistory.length,delay:uiModel?.delay,clock:(Date.now()-started)/1000}));
        }
        expect(cycleCount).toBe(((Date.now()-started)/1000)*5);
        if(process.env.BN_STOP_GANG_MEMBERS){expect(Player.gang?.members.length).toBeGreaterThanOrEqual(Number(process.env.BN_STOP_GANG_MEMBERS));if(process.env.BN_REQUIRE_HOME_RAM)expect(home.maxRam).toBeGreaterThanOrEqual(Number(process.env.BN_REQUIRE_HOME_RAM));}
        expect(launch.pid).toBeGreaterThan(0);
    }finally{
        await stopProfile();
        if(perfDir)writeFileSync(resolve(perfDir,"module-origins.json"),JSON.stringify(moduleOrigins));
        startupDiagnostic("cleanup:begin");
        clearInterval(cycle);
        const rawSeconds=(Date.now()-started)/1000,cycleEquivalentSeconds=cycleCount/5;
        const cleanupClock={rawSeconds,cycleEquivalentSeconds,valid:Number.isFinite(rawSeconds)&&rawSeconds>=0&&rawSeconds<=duration&&Math.abs(rawSeconds-cycleEquivalentSeconds)<=0.201,
            lastValidSampleSeconds:[...trace].reverse().find(s=>s.nodeProgress&&!s.postTransition&&!s.postError)?.seconds??null};
        if(cleanupClock.valid)observe();
        else console.log("NATIVE_CLEANUP_CLOCK_REJECTED "+JSON.stringify(cleanupClock));
        startupDiagnostic("cleanup:observed",{seconds:trace.at(-1).seconds,cleanupClock});
        const result={...(r3Observe?{r3Observation:{prefixCutoff:r3PrefixCutoff,prefixCompared:r3PrefixCompared,firstWorkerAt:r3FirstWorkerAt,eventCount:r3EventCount,dividendCount:r3DividendCount,dividendTotal:r3DividendTotal,otherLedgerTotal:r3OtherLedgerTotal}}:{}),...(frontloadObserve?{frontloadRecords,firstCreditStop,frontloadPrefixRng,frontloadFinal:{homeRam:home.maxRam,homeCores:home.cpuCores,record:frontloadRecords.at(-1)?.record??null}}:{}),...(sharedRamProof?{sharedRamEvents,sharedRamBudget:getShared()}:{}),...(modeled?{uiCashModel:{events:modelEvents,delays:uiModel?.delay,workerFixture:modelWorkerFixture,resetFixture:modelResetFixture,staleFixture:modelStaleFixture}}:{}),mode,node,sequenceName,sequenceExpected,sequenceTransitions,sequenceFailure,terminalPersistent,terminalNativeError,cleanupClock,workerMapRealm:process.env.HACK_WORKER_MAP_REALM==="1",
            commonGoal:sequenceApi.TIER1_COMMON,verifiedCommonGoal:!!nodeTransition?.verified&&!sequenceFailure,
            finalSourceFiles:Object.fromEntries(Player.sourceFiles),gameTimeAtCommonGoal:nodeTransition?.seconds??null,
            moduleAdapter:esmDir?"file-esm":"data-url",workerClock:"virtual Date/new Date/performance.now/seeded Math.random",initialSeed:(12345678+Number(process.env.HACK_SEED||0))>>>0,seed:currentSeed(),preimportRng:!!boot,sourceSha:sha,nativeHome,startingHome,startingCash,startingHack,startingProfile,fixture,milestones,firstPurchaseAt,firstPurchaseNames,firstResetAt,firstResetSnapshot,resetHistory,targetResets,ramCatalog,launch,duration,cycleCount,trace,workers:workerLog,errors,consoleErrors,nativeErrors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message.slice(0,500)})),nodeTransition,ending:{cash:Player.money,hack:Player.skills.hacking,corporation:!!Player.corporation}};
        if(process.env.HACK_RESULT)writeFileSync(process.env.HACK_RESULT,JSON.stringify(result,null,2));
        if(process.env.HACK_STATE)writeFileSync(process.env.HACK_STATE,JSON.stringify({role:"native-hacking-state",node,seed:currentSeed(),playerSave:JSON.stringify(Player,Replacer),allServersSave:saveAllServers(),virtualNow:Date.now(),result}));
        for(const ws of [...workerScripts.values()])killWorkerScript(ws);
        unsubscribe();console.error=originalConsoleError;jest.useRealTimers();Math.random=originalRandom;
    }
},Math.max(600000,Number(process.env.HACK_WALL_TIMEOUT_MS)||600000));
