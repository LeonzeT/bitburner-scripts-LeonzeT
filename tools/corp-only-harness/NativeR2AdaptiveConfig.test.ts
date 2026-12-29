// Synthetic startup/reset configuration plumbing fixture ONLY, not competitive gameplay evidence.
// Actual compiled production autopilot and helpers; native NS flags, native getResetInfo, native
// augmentation installation and daemon destruction callbacks. No live save.
import { writeFileSync, readFileSync, readdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { Player } from "../../src/Player";
import { enterBitNode } from "../../src/RedPill";
import { getDefaultBitNodeOptions } from "../../src/BitNode/BitNodeUtils";
import { GetServerOrThrow } from "../../src/Server/AllServers";
import { SpecialServers } from "../../src/Server/data/SpecialServers";
import type { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import type { TextFilePath } from "../../src/Paths/TextFilePath";
import { RunningScript } from "../../src/Script/RunningScript";
import { config as compilerConfig } from "../../src/NetscriptJSEvaluator";
import { startWorkerScript } from "../../src/NetscriptWorker";
import { fixDoImportIssue, initGameEnvironment, setupBasicTestingEnvironment } from "./Utilities";
import { ErrorState } from "../../src/ErrorHandling/ErrorState";
import { workerScripts } from "../../src/Netscript/WorkerScripts";
import { killWorkerScript } from "../../src/Netscript/killWorkerScript";
import { Settings } from "../../src/Settings/Settings";
import { PlayerOwnedAugmentation } from "../../src/Augmentation/PlayerOwnedAugmentation";
import { AugmentationName } from "../../src/Augmentation/Enums";
import { resetPidCounter } from "../../src/Netscript/Pid";
fixDoImportIssue();
initGameEnvironment();
const dir=mkdtempSync(resolve(tmpdir(),"bb-sequence-native-"));
let counter=0;
const dataModule=(source:string)=>{
    const filename=resolve(dir,"module-"+(++counter)+".mjs");
    writeFileSync(filename,source,"utf8");
    return pathToFileURL(filename).href;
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


const KEY="install-at-aug-plus-nf-count";
const CONFIG="autopilot.js.config.txt" as TextFilePath;
const retained={"corp-mode":"off","disable-casino":true,"disable-casino-crimes":true,"disable-auto-destroy-bn":true,"install-at-aug-count":9,"reduced-aug-requirement-per-hour":0.25};
const noLoadDirs=new Set([".git","node_modules","tests","docs","analysis","deploy","tools","Temp",".github"]);
function installRepo() {
    const root=process.env.HACK_SCRIPTS!;
    if(!root)throw Error("Missing actual script checkout");
    const home=Player.getHomeComputer();
    function load(dir:string){
        for(const e of readdirSync(dir,{withFileTypes:true})){
            const path=resolve(dir,e.name);
            if(e.isDirectory()){if(!noLoadDirs.has(e.name))load(path);}
            else if(e.isFile()&&e.name.endsWith(".js"))
                home.writeToScriptFile(relative(root,path) as ScriptFilePath,readFileSync(path,"utf8"));
        }
    }
    load(root);
    home.writeToTextFile("script-paths.json" as TextFilePath,readFileSync(resolve(root,"script-paths.json"),"utf8"));
    home.writeToScriptFile("fixture-reset.js" as ScriptFilePath,
        'export async function main(ns){ns.singularity.installAugmentations("autopilot.js");}');
    home.writeToScriptFile("fixture-destroy.js" as ScriptFilePath,
        'export async function main(ns){ns.singularity.destroyW0r1dD43m0n(Number(ns.args[0]),"autopilot.js",{sourceFileOverrides:new Map()});}');
}
function launch(name:string,args:(number|string|boolean)[]=[]){
    const h=Player.getHomeComputer(),file=h.scripts.get(name as ScriptFilePath)!;
    expect(file).toBeDefined();
    const ram=file.getRamUsage(h.scripts)!;
    expect(ram).toBeGreaterThan(0);
    expect(h.maxRam-h.ramUsed).toBeGreaterThanOrEqual(ram);
    const pid=startWorkerScript(new RunningScript(file,ram,args),h);
    expect(pid).toBeGreaterThan(0);
    return {pid,ram};
}
function killAll(){for(const w of [...workerScripts.values()])killWorkerScript(w);}
function currentConfig(){const raw=Player.getHomeComputer().textFiles.get(CONFIG)?.text;return raw?Object.fromEntries(JSON.parse(raw)):{};}
// This is intentionally a startup boundary test. Polling 100ms steps can run unrelated
// browser UI-based gameplay workers before the poll observes the threshold. Observe the
// actual native RunningScript log synchronously and stop that same real worker, via the
// native kill API, immediately after the production startup threshold line is written.
// No log is fabricated; no gameplay-runtime error is filtered or waived.
const observed:any[]=[];
const originalNativeLog=RunningScript.prototype.log;
function installBoundaryObserver(){
    RunningScript.prototype.log=function(txt){
        originalNativeLog.call(this,txt);
        if(this.filename!=="autopilot.js"||!String(txt).includes("NF-inclusive install base threshold:"))return;
        const auto=workerScripts.get(this.pid);
        if(!auto||auto.scriptRef!==this)throw Error("Actual startup worker missing");
        observed.push({lines:this.logs.map(String),args:[...this.args],node:Player.bitNodeN,config:currentConfig(),nativeHome:Player.getHomeComputer().maxRam,nodeReset:Player.lastNodeReset,augReset:Player.lastAugReset});
        killWorkerScript(auto);
    };
}
async function waitThreshold(expected:number,explicit:boolean,node:number,phase:string,expectedArgs?:any[]){
    const match=`NF-inclusive install base threshold: ${expected} (BN${node}, ${explicit?"explicit override":"automatic default"}).`;
    for(let i=0;i<600;i++){
        if(observed.length){
            expect(observed).toHaveLength(1);
            const row=observed.shift();
            expect(row.lines.some((s:string)=>s.includes(match))).toBe(true);
            expect(row.node).toBe(node);
            expect(Player.bitNodeN).toBe(node);
            if(expectedArgs)expect(row.args).toEqual(expectedArgs);
            const conf=row.config;
            expect(conf).toEqual({...retained,...(explicit?{[KEY]:expected}:{})});
            expect(row.lines.join("\n")).toContain("--install-at-aug-count = 9");
            expect(row.lines.join("\n")).toContain("--reduced-aug-requirement-per-hour = 0.25");
            expect([...workerScripts.values()].some(w=>w.name==="autopilot.js")).toBe(false);
            console.log("AUG_DEFAULT_NATIVE_CASE "+JSON.stringify({phase,node,expected,explicit,match,config:conf,args:row.args,nativeHome:row.nativeHome,nodeReset:row.nodeReset,augReset:row.augReset}));
            return;
        }
        await jest.advanceTimersByTimeAsync(100);
    }
    throw Error("Autopilot did not reach actual startup threshold observation: "+JSON.stringify({expected,explicit,node,phase,workers:[...workerScripts.values()].map(w=>({name:w.name,log:w.scriptRef.logs})),errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))}));
}

const cases=[
    {name:"automatic BN2 → aug reset → BN1 → BN2",node:2,config:undefined,args:[],wanted:16,explicit:false,transitions:true},
    {name:"CLI explicit 12 → aug reset → BN1 → BN2",node:2,config:undefined,args:["--"+KEY,12],wanted:12,explicit:true,transitions:true},
    {name:"CLI equals-form explicit 12",node:2,config:undefined,args:["--"+KEY+"=12"],wanted:12,explicit:true,transitions:false},
    {name:"object explicit 12",node:2,config:{[KEY]:12},args:[],wanted:12,explicit:true,transitions:true},
    {name:"array explicit 16",node:2,config:[[KEY,16]],args:[],wanted:16,explicit:true,transitions:false},
    {name:"CLI 12 wins saved 16",node:2,config:{[KEY]:16},args:["--"+KEY,12],wanted:12,explicit:true,transitions:true},
    {name:"CLI 16 wins saved 12",node:2,config:[[KEY,12]],args:["--"+KEY,16],wanted:16,explicit:true,transitions:false},
    {name:"positional lookalike after -- does not set",node:2,config:undefined,args:["--","--"+KEY,12],wanted:16,explicit:false,transitions:false},
    {name:"automatic BN1",node:1,config:undefined,args:[],wanted:12,explicit:false,transitions:false},
    {name:"automatic BN3",node:3,config:undefined,args:[],wanted:12,explicit:false,transitions:false},
    {name:"automatic BN8",node:8,config:undefined,args:[],wanted:12,explicit:false,transitions:false},
    {name:"automatic BN9",node:9,config:undefined,args:[],wanted:12,explicit:false,transitions:false},
    {name:"explicit 17 BN3",node:3,config:{[KEY]:17},args:[],wanted:17,explicit:true,transitions:false}
];
test.each(cases)("actual autopilot configuration and native callback: $name",async(c)=>{
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    try{
        await installWorkerClock();
        setupBasicTestingEnvironment();resetPidCounter();
        Player.sourceFiles.clear();for(const [n,l] of [[1,3],[4,3],[10,3]])Player.sourceFiles.set(n,l);
        enterBitNode(true,Player.bitNodeN,c.node,getDefaultBitNodeOptions());
        Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
        installRepo();
        expect(observed).toHaveLength(0);
        installBoundaryObserver();
        const initial=Array.isArray(c.config)?[...Object.entries(retained),...c.config]:{...retained,...c.config};
        Player.getHomeComputer().writeToTextFile(CONFIG,JSON.stringify(initial));
        const initialRam=Player.getHomeComputer().maxRam;
        const launched=launch("autopilot.js",c.args);
        await waitThreshold(c.wanted,c.explicit,c.node,c.name+":start",c.args);
        console.log("AUG_DEFAULT_START_RAM "+JSON.stringify({name:c.name,initialRam,autopilotRam:launched.ram}));
        if(c.transitions){
            killAll();
            // Explicit fixture-only queued valid augmentation, native install API must consume it.
            Player.queuedAugmentations.push(new PlayerOwnedAugmentation(AugmentationName.NeuroFluxGovernor));
            const beforeAug=Player.lastAugReset,beforeNodeReset=Player.lastNodeReset;
            await jest.advanceTimersByTimeAsync(200);
            Player.lastUpdate=Date.now();
            launch("fixture-reset.js");
            await waitThreshold(c.wanted,c.explicit,c.node,c.name+":aug callback",[]);
            expect(Player.lastAugReset).toBeGreaterThan(beforeAug);
            expect(Player.lastNodeReset).toBe(beforeNodeReset);
            expect(Player.queuedAugmentations).toHaveLength(0);
            expect(Player.augmentations.some(a=>a.name===AugmentationName.NeuroFluxGovernor)).toBe(true);
            for(const dest of [1,2]){
                killAll();
                // Test-only eligibility; not a real game victory measurement.
                const wd=GetServerOrThrow(SpecialServers.WorldDaemon) as any;
                expect(wd.requiredHackingSkill).toBeGreaterThan(0);
                Player.skills.hacking=wd.requiredHackingSkill;wd.hasAdminRights=true;
                const from=Player.bitNodeN,oldReset=Player.lastNodeReset,sf=Player.sourceFiles.get(from)??0;
                await jest.advanceTimersByTimeAsync(200);Player.lastUpdate=Date.now();
                // Only the synthetic eligibility destroy helper exceeds natural 32GB. Initial and callback
                // autopilot admission is observed at native RAM; gift helper RAM immediately before destroy.
                Player.getHomeComputer().setMaxRam(128);
                launch("fixture-destroy.js",[dest]);
                const wanted=c.explicit?c.wanted:(dest===2?16:12);
                await waitThreshold(wanted,c.explicit,dest,c.name+":node callback "+from+"→"+dest,[]);
                expect(Player.lastNodeReset).toBeGreaterThan(oldReset);
                expect(Player.sourceFiles.get(from)).toBe(from===1?sf:sf+1);
            }
        }
        expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))).toEqual([]);
    }finally{RunningScript.prototype.log=originalNativeLog;killAll();jest.useRealTimers();}
},180000);

const supplied=[["gang-handoff-pilot",true],["idle-crime-pilot",true],["corp-growth-pilot",true],["corp-q-focused",true],["corp-mode","self"],["disable-auto-destroy-bn",true],["infiltration-mode","adaptive"],["no-tail-windows",true]];
const unsupported=["gang-handoff-pilot","idle-crime-pilot","corp-growth-pilot","corp-q-focused","infiltration-mode"];
const reduced=supplied.filter(([k])=>!unsupported.includes(String(k)));
async function setupConfigCase(){
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    await installWorkerClock();
    setupBasicTestingEnvironment();resetPidCounter();
    Player.sourceFiles.clear();for(const [n,l] of [[1,3],[4,3],[10,3]])Player.sourceFiles.set(n,l);
    enterBitNode(true,Player.bitNodeN,2,getDefaultBitNodeOptions());
    Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
    installRepo();
}
test.each([{name:"supplied entry-array",value:supplied},{name:"equivalent dictionary",value:Object.fromEntries(supplied)}])("strict native invalid config rejection: $name",async(c)=>{
    try{
        await setupConfigCase();
        const raw=JSON.stringify(c.value),logs:string[]=[];
        Player.getHomeComputer().writeToTextFile(CONFIG,raw);
        RunningScript.prototype.log=function(txt){originalNativeLog.call(this,txt);if(this.filename==="autopilot.js")logs.push(String(txt));};
        const {pid}=launch("autopilot.js");
        for(let i=0;i<100&&workerScripts.has(pid);i++)await jest.advanceTimersByTimeAsync(100);
        expect(workerScripts.has(pid)).toBe(false);
        const diagnostic=logs.find(s=>s.includes("Unrecognized configuration keys:"))??"";
        for(const k of unsupported)expect(diagnostic.split("Supported options:")[0]).toContain(JSON.stringify(k));
        for(const [k] of reduced)expect(diagnostic.split("Supported options:")[0].split("Unrecognized configuration keys:")[1]).not.toContain(JSON.stringify(k));
        expect(logs.join("\n")).not.toContain("Cannot read properties of null");
        expect(logs.join("\n")).not.toContain("NF-inclusive install base threshold:");
        expect(Player.getHomeComputer().textFiles.get(CONFIG)?.text).toBe(raw);
        expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))).toEqual([]);
        console.log("CONFIG_REJECTION_NATIVE "+JSON.stringify({name:c.name,unsupported,exited:true,configUnchanged:true,diagnostic:diagnostic.split("Supported options:")[0].split("Unrecognized configuration keys:")[1]}));
    }finally{RunningScript.prototype.log=originalNativeLog;killAll();jest.useRealTimers();}
},180000);
test.each([{name:"reduced entry-array",value:reduced},{name:"reduced dictionary",value:Object.fromEntries(reduced)}])("actual reduced valid config startup: $name",async(c)=>{
    try{
        await setupConfigCase();expect(observed).toHaveLength(0);installBoundaryObserver();
        Player.getHomeComputer().writeToTextFile(CONFIG,JSON.stringify(c.value));launch("autopilot.js");
        for(let i=0;i<600&&!observed.length;i++)await jest.advanceTimersByTimeAsync(100);
        expect(observed).toHaveLength(1);const row=observed.shift();
        expect(row.config).toEqual(Object.fromEntries(reduced));
        expect(row.lines.join("\n")).toContain("NF-inclusive install base threshold: 16 (BN2, automatic default).");
        expect(row.lines.join("\n")).toContain('--corp-mode = "self"');
        expect(row.lines.join("\n")).toContain("--disable-auto-destroy-bn = true");
        expect(row.lines.join("\n")).toContain("--no-tail-windows = true");
        expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))).toEqual([]);
        console.log("CONFIG_VALID_NATIVE "+JSON.stringify({name:c.name,config:row.config,automaticBN2Threshold:16}));
    }finally{RunningScript.prototype.log=originalNativeLog;killAll();jest.useRealTimers();}
},180000);

test.each([
 {name:"CLI adaptive",value:{...retained},args:["--corp-r2-policy","adaptive"],wanted:"adaptive"},
 {name:"saved dictionary adaptive",value:{...retained,"corp-r2-policy":"adaptive"},args:[],wanted:"adaptive"},
 {name:"saved array adaptive",value:[...Object.entries(retained),["corp-r2-policy","adaptive"]],args:[],wanted:"adaptive"},
 {name:"CLI off overrides saved adaptive",value:{...retained,"corp-r2-policy":"adaptive"},args:["--corp-r2-policy","off"],wanted:"off"},
 {name:"invalid value fails closed",value:{...retained,"corp-r2-policy":"unknown"},args:[],wanted:"off"}
])("adaptive policy native autopilot persistence: $name",async(c)=>{
 try{
  await setupConfigCase();expect(observed).toHaveLength(0);installBoundaryObserver();
  Player.getHomeComputer().writeToTextFile(CONFIG,JSON.stringify(c.value));launch("autopilot.js",c.args);
  for(let i=0;i<600&&!observed.length;i++)await jest.advanceTimersByTimeAsync(100);
  expect(observed).toHaveLength(1);const row=observed.shift();
  const actual=row.config["corp-r2-policy"]??"off";
  expect(actual).toBe(c.wanted);
  for(const [k,v] of Object.entries(retained))expect(row.config[k]).toEqual(v);
  expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))).toEqual([]);
  console.log("ADAPTIVE_NATIVE_CONFIG "+JSON.stringify({name:c.name,args:row.args,config:row.config,actual}));
 }finally{RunningScript.prototype.log=originalNativeLog;killAll();jest.useRealTimers();}
},180000);
