// Synthetic transition plumbing regression ONLY. The real progression lane
// does NOT load this fixture or grant any money, hacking, admin rights, or SF.
// This verifies the actual native destroy+callback and observer semantics.
import { Player } from "../../src/Player";
import { enterBitNode } from "../../src/RedPill";
import { getDefaultBitNodeOptions } from "../../src/BitNode/BitNodeUtils";
import { GetServerOrThrow } from "../../src/Server/AllServers";
import { SpecialServers } from "../../src/Server/data/SpecialServers";
import type { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import type { TextFilePath } from "../../src/Paths/TextFilePath";
import { getNS, fixDoImportIssue, initGameEnvironment, setupBasicTestingEnvironment } from "./Utilities";
import * as api from "./SequencePlanUnderTest.js";
import { makeSequenceObserver } from "./SequenceObserverUnderTest.js";
import { ErrorState } from "../../src/ErrorHandling/ErrorState";
import { workerScripts } from "../../src/Netscript/WorkerScripts";
import { killWorkerScript } from "../../src/Netscript/killWorkerScript";

test.each(["legacy","reordered"])("native transition plumbing fixture: %s",async(name)=>{
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    fixDoImportIssue();
    const boot=(globalThis as any).__runnerSeedControl;
    expect(boot?.installed()).toBe(true);
    boot.reset(12345678);
    try{
        initGameEnvironment();
        setupBasicTestingEnvironment();
        Player.sourceFiles.clear();
        for(const [k,v] of Object.entries(api.COMMON_PREFIX))Player.sourceFiles.set(Number(k),Number(v));
        const plan=api.planFor(name),start=api.nextTarget(plan,api.COMMON_PREFIX).node;
        enterBitNode(true,Player.bitNodeN,start,getDefaultBitNodeOptions());
        expect(api.sameInventory(Object.fromEntries(Player.sourceFiles),api.COMMON_PREFIX)).toBe(true);
        // Gifted fixture-only persistent skill value to prove native carryover.
        Player.gainIntelligenceExp(1234);
        const initialExp=Player.exp.intelligence;
        expect(initialExp).toBeGreaterThan(0);
        const snapshot=()=>({node:Player.bitNodeN,nodeReset:Player.lastNodeReset,owned:Object.fromEntries(Player.sourceFiles),observedAt:Date.now()});
        const observer=makeSequenceObserver(api,plan,api.TIER1_COMMON,snapshot());
        const expectedSteps=api.expandToInventory(plan,api.COMMON_PREFIX,api.TIER1_COMMON);
        const cb="sequence-fixture-callback.js" as ScriptFilePath;
        const marker="Temp/sequence-fixture-callback.txt" as TextFilePath;
        const config="autopilot.js.config.txt" as TextFilePath;
        Player.getHomeComputer().writeToScriptFile(cb,
            'export async function main(ns){ns.write("/Temp/sequence-fixture-callback.txt",JSON.stringify({node:ns.getResetInfo().currentNode,owned:Object.fromEntries(ns.singularity.getOwnedSourceFiles().map(sf=>[sf.n,sf.lvl]))}),"w");}');
        Player.getHomeComputer().writeToTextFile(config,JSON.stringify({"bn-sequence-pilot":name}));
        for(let i=0;i<expectedSteps.length;i++){
            // Fixture-only synthetic eligibility. Never count fixture time or
            // this artificially rooted daemon as a real competitive victory.
            const ns=getNS(SpecialServers.Home);
            const wd=GetServerOrThrow(SpecialServers.WorldDaemon) as any;
            expect(wd.requiredHackingSkill).toBeGreaterThan(0);
            Player.skills.hacking=wd.requiredHackingSkill;
            wd.hasAdminRights=true;
            const before=Object.fromEntries(Player.sourceFiles), from=Player.bitNodeN;
            const dest=api.nextTarget(plan,before,from).node;
            await jest.advanceTimersByTimeAsync(200);
            Player.lastUpdate=Date.now();
            ns.singularity.destroyW0r1dD43m0n(dest,cb,{sourceFileOverrides:new Map()});
            const event=observer.observe(snapshot());
            expect(event?.verified).toBe(true);
            expect(event?.credit).toBe(expectedSteps[i]);
            expect(event?.goalReached).toBe(i===4);
            await jest.advanceTimersByTimeAsync(1200);
            const h=Player.getHomeComputer();
            expect(JSON.parse(h.textFiles.get(config)?.text??"null")).toEqual({"bn-sequence-pilot":name});
            const cbValue=JSON.parse(h.textFiles.get(marker)?.text??"null");
            expect(cbValue?.node).toBe(dest);
            expect(api.sameInventory(cbValue?.owned,snapshot().owned)).toBe(true);
            expect(Player.exp.intelligence).toBeGreaterThanOrEqual(initialExp);
            console.log("NATIVE_SEQUENCE_FIXTURE_EVENT "+JSON.stringify({name,...event,callback:cbValue,intelligenceExp:Player.exp.intelligence,fixtureOnly:true}));
        }
        expect(api.sameInventory(Object.fromEntries(Player.sourceFiles),api.TIER1_COMMON)).toBe(true);
        expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))).toEqual([]);
        console.log("NATIVE_SEQUENCE_FIXTURE_GATE "+name+" five actual API reset/credit/callback observations; gifted fixture only");
    }finally{
        for(const ws of [...workerScripts.values()])killWorkerScript(ws);
        jest.useRealTimers();
    }
},90000);
