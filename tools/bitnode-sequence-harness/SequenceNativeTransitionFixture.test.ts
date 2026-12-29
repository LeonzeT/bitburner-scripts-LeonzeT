// Synthetic transition plumbing regression ONLY. The real progression lane
// does NOT load this fixture or grant any money, hacking, RAM, admin rights, or SF.
// This verifies actual compiled-worker native destruction and callbacks with
// the proven engine Map realm binding, including genuine 3→3 native resets.
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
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
import * as api from "./SequencePlanUnderTest.js";
import { makeSequenceObserver } from "./SequenceObserverUnderTest.js";
import { ErrorState } from "../../src/ErrorHandling/ErrorState";
import { workerScripts } from "../../src/Netscript/WorkerScripts";
import { killWorkerScript } from "../../src/Netscript/killWorkerScript";
import { Settings } from "../../src/Settings/Settings";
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

test.each(["legacy","reordered"])("actual compiled native transition plumbing fixture: %s",async(name)=>{
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    const boot=(globalThis as any).__runnerSeedControl;
    expect(boot?.installed()).toBe(true);
    boot.reset(12345678);
    try{
        expect(process.env.HACK_WORKER_MAP_REALM).toBe("1");
        await installWorkerClock();
        setupBasicTestingEnvironment();
        Player.sourceFiles.clear();
        for(const [k,v] of Object.entries(api.COMMON_PREFIX))Player.sourceFiles.set(Number(k),Number(v));
        const plan=api.planFor(name),start=api.nextTarget(plan,api.COMMON_PREFIX).node;
        enterBitNode(true,Player.bitNodeN,start,getDefaultBitNodeOptions());
        Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
        expect(api.sameInventory(Object.fromEntries(Player.sourceFiles),api.COMMON_PREFIX)).toBe(true);
        // Gifted fixture-only persistent skill value to prove native carryover.
        Player.gainIntelligenceExp(1234);
        const initialExp=Player.exp.intelligence;
        expect(initialExp).toBeGreaterThan(0);
        const snapshot=()=>({node:Player.bitNodeN,nodeReset:Player.lastNodeReset,owned:Object.fromEntries(Player.sourceFiles),observedAt:Date.now()});
        const observer=makeSequenceObserver(api,plan,api.TIER1_COMMON,snapshot());
        const expectedSteps=api.expandToInventory(plan,api.COMMON_PREFIX,api.TIER1_COMMON);
        const cb="sequence-fixture-callback.js" as ScriptFilePath;
        const script="sequence-fixture-destroy.js" as ScriptFilePath;
        const marker="Temp/sequence-fixture-callback.txt" as TextFilePath;
        const pre="Temp/sequence-fixture-pre.txt" as TextFilePath;
        const cfg="autopilot.js.config.txt" as TextFilePath;
        Player.getHomeComputer().writeToScriptFile(cb,
            'export async function main(ns){const r=ns.getResetInfo();ns.write("/Temp/sequence-fixture-callback.txt",JSON.stringify({node:r.currentNode,reset:r.lastNodeReset,owned:Object.fromEntries(ns.singularity.getOwnedSourceFiles().map(sf=>[sf.n,sf.lvl])),engineMapIsMap:r.bitNodeOptions.sourceFileOverrides instanceof Map}),"w");}');
        Player.getHomeComputer().writeToScriptFile(script,
            'export async function main(ns){const r=ns.getResetInfo(),m=new Map();ns.write("/Temp/sequence-fixture-pre.txt",JSON.stringify({node:r.currentNode,engineMapIsMap:r.bitNodeOptions.sourceFileOverrides instanceof Map,workerMapIsMap:m instanceof Map}),"w");ns.singularity.destroyW0r1dD43m0n(Number(ns.args[0]),"sequence-fixture-callback.js",{sourceFileOverrides:m});}');
        Player.getHomeComputer().writeToTextFile(cfg,JSON.stringify({"bn-sequence-pilot":name}));
        for(let i=0;i<expectedSteps.length;i++){
            // Fixture-only synthetic eligibility. Never count fixture time or
            // this artificially rooted daemon as a real competitive victory.
            const wd=GetServerOrThrow(SpecialServers.WorldDaemon) as any;
            expect(wd.requiredHackingSkill).toBeGreaterThan(0);
            Player.skills.hacking=wd.requiredHackingSkill;
            wd.hasAdminRights=true;
            const before=Object.fromEntries(Player.sourceFiles),from=Player.bitNodeN;
            const dest=api.nextTarget(plan,before,from).node;
            const h=Player.getHomeComputer(),file=h.scripts.get(script)!;
            const ram=file.getRamUsage(h.scripts)!;
            expect(ram).toBeGreaterThan(0);
            h.setMaxRam(128); // named fixture-only; real Tier1 starts native 32 GB.
            expect(h.maxRam-h.ramUsed).toBeGreaterThanOrEqual(ram);
            await jest.advanceTimersByTimeAsync(200);
            Player.lastUpdate=Date.now();
            expect(startWorkerScript(new RunningScript(file,ram,[dest]),h)).toBeGreaterThan(0);
            await jest.advanceTimersByTimeAsync(1800);
            const event=observer.observe(snapshot());
            expect(event?.verified).toBe(true);
            expect(event?.credit).toBe(expectedSteps[i]);
            expect(event?.goalReached).toBe(i===4);
            const actual=Player.getHomeComputer();
            expect(JSON.parse(actual.textFiles.get(cfg)?.text??"null")).toEqual({"bn-sequence-pilot":name});
            const preValue=JSON.parse(actual.textFiles.get(pre)?.text??"null");
            expect(preValue).toEqual({node:from,engineMapIsMap:true,workerMapIsMap:true});
            const cbValue=JSON.parse(actual.textFiles.get(marker)?.text??"null");
            expect(cbValue?.node).toBe(dest);
            expect(cbValue?.reset).toBe(Player.lastNodeReset);
            expect(cbValue?.engineMapIsMap).toBe(true);
            expect(api.sameInventory(cbValue?.owned,snapshot().owned)).toBe(true);
            expect(Player.exp.intelligence).toBeGreaterThanOrEqual(initialExp);
            console.log("NATIVE_SEQUENCE_FIXTURE_EVENT "+JSON.stringify({name,...event,preValue,callback:cbValue,intelligenceExp:Player.exp.intelligence,fixtureOnly:true}));
        }
        expect(api.sameInventory(Object.fromEntries(Player.sourceFiles),api.TIER1_COMMON)).toBe(true);
        expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))).toEqual([]);
        console.log("NATIVE_SEQUENCE_FIXTURE_GATE "+name+" five actual compiled native API reset/credit/callback observations; gifted fixture only");
    }finally{
        for(const ws of [...workerScripts.values()])killWorkerScript(ws);
        jest.useRealTimers();
    }
},90000);
