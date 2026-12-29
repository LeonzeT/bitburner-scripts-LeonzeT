// Synthetic native eligibility test only; never part of competitive progression.
// Execute actual compiled Netscript worker, not a mocked NS call in engine realm.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Player } from "../../src/Player";
import { enterBitNode } from "../../src/RedPill";
import { getDefaultBitNodeOptions } from "../../src/BitNode/BitNodeUtils";
import { GetServerOrThrow } from "../../src/Server/AllServers";
import { SpecialServers } from "../../src/Server/data/SpecialServers";
import { RunningScript } from "../../src/Script/RunningScript";
import { config as compilerConfig } from "../../src/NetscriptJSEvaluator";
import { startWorkerScript } from "../../src/NetscriptWorker";
import { killWorkerScript } from "../../src/Netscript/killWorkerScript";
import { workerScripts } from "../../src/Netscript/WorkerScripts";
import { ErrorState } from "../../src/ErrorHandling/ErrorState";
import { Settings } from "../../src/Settings/Settings";
import type { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import type { TextFilePath } from "../../src/Paths/TextFilePath";
import { fixDoImportIssue, initGameEnvironment, setupBasicTestingEnvironment } from "./Utilities";
fixDoImportIssue();
initGameEnvironment();
const mode=process.env.MAP_REALM_FIXTURE??"host-map";
const patched=mode!=="host-map";
const dir=mkdtempSync(resolve(tmpdir(),"bb-map-realm-fixture-"));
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
    // A worker-side reference to the actual game's realm constructor, not a
    // relaxed engine validator or a substitute Map implementation.
    const imports='import {ClockDate as Date,ClockMath as Math,ClockPerformance as performance'+(patched?',ClockMap as Map':'')+'} from "'+clockUrl+'";\n';
    global.URL.createObjectURL=(blob)=>dataModule(imports+String((blob as unknown as {code:string}).code));
}
const read=(path:string)=>Player.getHomeComputer().textFiles.get(path as TextFilePath)?.text;
test("native worker realm Map validation and destruction ("+mode+")",async()=>{
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    const boot=(globalThis as any).__runnerSeedControl;
    expect(boot?.installed()).toBe(true);
    boot.reset(12345678);
    try{
        await installWorkerClock();
        setupBasicTestingEnvironment();
        Player.sourceFiles.clear();
        for(const n of [1,4,10])Player.sourceFiles.set(n,3);
        enterBitNode(true,Player.bitNodeN,2,getDefaultBitNodeOptions());
        Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
        const initial={node:Player.bitNodeN,reset:Player.lastNodeReset,source:Player.sourceFiles.get(2)??0};
        expect(initial.node).toBe(2);expect(initial.source).toBe(0);
        // Gifted fixture-only daemon eligibility, not completion benchmark evidence.
        const wd=GetServerOrThrow(SpecialServers.WorldDaemon) as any;
        wd.hasAdminRights=true;Player.skills.hacking=wd.requiredHackingSkill;
        expect(Player.skills.hacking).toBeGreaterThan(0);
        const home=Player.getHomeComputer();
        const cb="realm-callback.js" as ScriptFilePath;
        home.writeToScriptFile(cb,'export async function main(ns){const r=ns.getResetInfo();ns.write("/Temp/realm-callback.txt",JSON.stringify({node:r.currentNode,reset:r.lastNodeReset,source:ns.singularity.getOwnedSourceFiles().find(x=>x.n===2)?.lvl,engineMapIsMap:r.bitNodeOptions.sourceFileOverrides instanceof Map}),"w");}');
        const path="realm-destroy.js" as ScriptFilePath;
        const arg=mode==="bad-nonmap"?"{}":mode==="bad-entry"?"new Map([[99,1]])":"new Map()";
        // Exact production argument structure, plus probe of native returned
        // Map identity. The real API sees the worker's new Map().
        const source='export async function main(ns){ const m='+arg+'; const r=ns.getResetInfo(); ns.write("/Temp/realm-probe.txt",JSON.stringify({workerConstructedMap:m instanceof Map,engineMapIsMap:r.bitNodeOptions.sourceFileOverrides instanceof Map,tag:Object.prototype.toString.call(m)}),"w"); ns.singularity.destroyW0r1dD43m0n(1,"realm-callback.js",{sourceFileOverrides:m}); }';
        home.writeToScriptFile(path,source);
        await jest.advanceTimersByTimeAsync(200);Player.lastUpdate=Date.now();
        const file=home.scripts.get(path)!;
        const ram=file.getRamUsage(home.scripts)!;
        expect(ram).toBeGreaterThan(0);
        // Fixture-only launch admission: destroyW0r1dD43m0n itself costs
        // 32 GB at SF4.3, so native fresh home 32 GB cannot load this worker
        // with its additional APIs. Actual progression receives no RAM gift.
        home.setMaxRam(128);
        console.log("NATIVE_MAP_REALM_FIXTURE_RAM "+JSON.stringify({ram,homeRam:home.maxRam,fixtureOnly:true}));
        expect(home.maxRam-home.ramUsed).toBeGreaterThanOrEqual(ram);
        expect(startWorkerScript(new RunningScript(file,ram,[]),home)).toBeGreaterThan(0);
        await jest.advanceTimersByTimeAsync(2000);
        const marker=JSON.parse(read("Temp/realm-probe.txt")??"null");
        const callback=JSON.parse(read("Temp/realm-callback.txt")??"null");
        const final={node:Player.bitNodeN,reset:Player.lastNodeReset,source:Player.sourceFiles.get(2)??0};
        const errors=ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}));
        console.log("NATIVE_MAP_REALM_EVIDENCE "+JSON.stringify({mode,patched,initial,marker,final,callback,errors,fixtureOnly:true}));
        expect(marker).not.toBeNull();
        if(mode==="engine-map"){
            expect(marker.workerConstructedMap).toBe(true);expect(marker.engineMapIsMap).toBe(true);
            expect(final.node).toBe(1);expect(final.source).toBe(1);expect(final.reset).toBeGreaterThan(initial.reset);
            expect(callback).toEqual({node:1,reset:final.reset,source:1,engineMapIsMap:true});
            expect(errors).toEqual([]);
        }else{
            expect(final).toEqual(initial);expect(callback).toBeNull();
            expect(errors).toHaveLength(1);
            if(mode==="host-map"){
                expect(marker.workerConstructedMap).toBe(true);expect(marker.engineMapIsMap).toBe(false);
                expect(errors[0].message).toContain("sourceFileOverrides must be a Map.");
            }else if(mode==="bad-nonmap")expect(errors[0].message).toContain("sourceFileOverrides must be a Map.");
            else expect(errors[0].message).toContain("sourceFileOverrides is invalid.");
        }
    }finally{
        for(const ws of [...workerScripts.values()])killWorkerScript(ws);
        jest.useRealTimers();
    }
},90000);
