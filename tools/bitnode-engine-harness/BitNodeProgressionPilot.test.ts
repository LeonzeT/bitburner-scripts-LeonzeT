import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { resolve, relative } from "node:path";
import { Player } from "../../src/Player";
import { getSellTransactionGain } from "../../src/StockMarket/StockMarketHelpers";
import { FactionName, PositionType } from "../../src/Enums";
import { enterBitNode } from "../../src/RedPill";
import { getDefaultBitNodeOptions } from "../../src/BitNode/BitNodeUtils";
import { GetServerOrThrow, GetAllServers, saveAllServers } from "../../src/Server/AllServers";
import { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import { TextFilePath } from "../../src/Paths/TextFilePath";
import { RunningScript } from "../../src/Script/RunningScript";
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
fixDoImportIssue();
// The official test hook uses encodeURIComponent data URLs, which leave
// apostrophes unescaped in nested import strings. Base64 resolves that
// Node-only quoting defect without replacing the native compiler.
global.URL.createObjectURL=(blob)=>"data:text/javascript;base64,"+Buffer.from(String((blob as unknown as {code:string}).code)).toString("base64");
initGameEnvironment();
const skipDirs=new Set([".git","node_modules","tests","docs","analysis","deploy","tools","Temp",".github"]);
function installRepo(root:string,home:ReturnType<typeof GetServerOrThrow>){
    let count=0;
    function scan(dir:string){
        for(const entry of readdirSync(dir,{withFileTypes:true})){
            const path=resolve(dir,entry.name);
            if(entry.isDirectory()){if(!skipDirs.has(entry.name))scan(path);}
            else if(entry.isFile()&&entry.name.endsWith(".config.txt")){
                home.writeToTextFile(relative(root,path) as TextFilePath,readFileSync(path,"utf8"));
            }else if(entry.isFile()&&entry.name.endsWith(".js")){
                home.writeToScriptFile(relative(root,path) as ScriptFilePath,readFileSync(path,"utf8"));count++;
            }
        }
    }
    scan(root);
    home.writeToTextFile("script-paths.json" as TextFilePath,readFileSync(resolve(root,"script-paths.json"),"utf8"));
    return count;
}
function runNative(name:string,args:(number|string|boolean)[]=[]){
    const home=GetServerOrThrow("home");const file=home.scripts.get(name as ScriptFilePath);if(!file)throw Error("missing script "+name);
    const ram=file.getRamUsage(home.scripts);if(ram===null||ram<=0)throw Error("script RAM invalid: "+name+" "+ram);
    const pid=startWorkerScript(new RunningScript(file,ram,args),home);
    if(pid<=0)throw Error("native worker launch refused "+name+" RAM="+ram);
    return {pid,ram};
}
test("BitNode progression pilot: native autopilot, worker scheduling, and game economy",async()=>{
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    const originalRandom=Math.random;
    let seed=(12345678+Number(process.env.HACK_SEED||0))>>>0;
    Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    setupBasicTestingEnvironment();
    resetPidCounter();
    const raw=readFileSync(process.env.HACK_PROFILE!);
    const sha=createHash("sha256").update(raw).digest("hex");
    expect(sha).toBe(process.env.HACK_PROFILE_SHA);
    const prev=JSON.parse(JSON.parse(gunzipSync(raw).toString()).data.PlayerSave).data;
    Player.sourceFiles.clear();for(const [n,l] of prev.sourceFiles.data)Player.sourceFiles.set(n,l);
    const node=Number(process.env.HACK_NODE||1);
    enterBitNode(true,Player.bitNodeN,node,getDefaultBitNodeOptions());
    expect(Player.bitNodeN).toBe(node);
    if(process.env.HACK_GANG_ELIGIBLE==="1"){
        // Explicit eligibility fixture: no gang members, cash, respect or
        // stat gifts. Karma acquisition is outside this benchmark.
        const gangFaction=process.env.HACK_GANG_FACTION==="hacking"?FactionName.TheBlackHand:FactionName.SlumSnakes;
        if(!Player.factions.includes(gangFaction))Player.factions.push(gangFaction);
        if(node!==2)Player.karma=-54000;
    }
    const home=GetServerOrThrow("home");
    const nativeHome=home.maxRam;
    if(process.env.HACK_HOME_RAM)home.maxRam=Number(process.env.HACK_HOME_RAM);
    const startingCash=Player.money, startingHack=Player.skills.hacking,startingHome=home.maxRam,startingAugReset=Player.lastAugReset;
    const startingProfile={cash:startingCash,skills:{...Player.skills},karma:Player.karma,homeRam:startingHome,nativeHome,sleeves:Player.sleeves.map(s=>({sync:s.sync,shock:s.shock,memory:s.memory})),factions:[...Player.factions],sourceFiles:[...Player.sourceFiles]};
    const fixture={gangEligible:process.env.HACK_GANG_ELIGIBLE==="1",homeRamOverride:process.env.HACK_HOME_RAM?Number(process.env.HACK_HOME_RAM):null,sleeveCashTarget:process.env.BN_SLEEVE_CASH_TARGET?Number(process.env.BN_SLEEVE_CASH_TARGET):0};
    const mode=process.env.HACK_STRATEGY||"smoke";
    const errors:any[]=[];const consoleErrors:string[]=[];const originalConsoleError=console.error;console.error=(...a:any[])=>{consoleErrors.push(a.map(v=>String(v)).join(" ").slice(0,500));originalConsoleError(...a.map(v=>String(v).slice(0,1500)));};const unsubscribe=ErrorState.ErrorUpdate.subscribe((x:any)=>{errors.push(String(x?.message??x));console.log("NATIVE_ERROR "+x.scriptName+" "+String(x.message??x).slice(0,300));});
    Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
    Engine.Counters.autoSaveCounter=Number.MAX_SAFE_INTEGER;
    const duration=Number(process.env.HACK_DURATION_SECONDS||60),sampleSec=Number(process.env.HACK_SAMPLE_SECONDS||30);
    const started=Date.now();const trace:any[]=[];const milestones:Record<string,number>={};const mark=(k:string,condition:boolean)=>{if(condition&&milestones[k]===undefined)milestones[k]=(Date.now()-started)/1000;};const workerLog:Record<number,any>={};let cycleCount=0;
    const cycle=setInterval(()=>{
        Engine.updateGame(1);Player.lastUpdate=Date.now();
        if(GameCycleEvents.hasSubscribers())GameCycleEvents.emit();
        cycleCount++;
    },200);
    const observe=()=>{
        for(const [pid,w] of workerScripts)workerLog[pid]={name:w.name,host:w.hostname,args:w.scriptRef.args,ram:w.scriptRef.ramUsage,logs:[...(w.scriptRef.logs??[])].slice(-5)};
        const all=GetAllServers();
        for(const n of [300000,1e6,1e7,1e8,1e9,1e10,1e11,1e12])mark("wallet:"+n,Player.money>=n);
        mark("gang:created",!!Player.gang);mark("gang:full",Player.gang?.members.length===12);
        mark("first-augs-owned",Player.augmentations.length>0);mark("first-augmentation-reset",Player.lastAugReset>startingAugReset);mark("NMI",Player.augmentations.some(a=>a.name==="Neuroreceptor Management Implant"));
        mark("RedPill",Player.augmentations.some(a=>a.name==="The Red Pill"));mark("4S",Player.has4SDataTixApi);
        mark("slum-snakes:invited",Player.factionInvitations.includes(FactionName.SlumSnakes));
        mark("slum-snakes:joined",Player.factions.includes(FactionName.SlumSnakes));
        mark("karma:-54000",Player.karma<=-54000);mark("home:64GB",home.maxRam>=64);mark("home:128GB",home.maxRam>=128);
        const stocks=Object.values(StockMarket).filter((x):x is Stock=>x instanceof Stock);
        const grossLong=stocks.reduce((v,s)=>v+s.playerShares*s.price,0);
        const grossShort=stocks.reduce((v,s)=>v+s.playerShortShares*(2*s.playerAvgShortPx-s.price),0);
        // Native bid/ask and commissions: liquidation proceeds, not realized income.
        const liquidatable=stocks.reduce((v,s)=>v+(getSellTransactionGain(s,s.playerShares,PositionType.Long)??0)+(getSellTransactionGain(s,s.playerShortShares,PositionType.Short)??0),0);
        trace.push({seconds:(Date.now()-started)/1000,cycles:cycleCount,cash:Player.money,hack:Player.skills.hacking,hackingIncome:Player.moneySourceA.hacking,
            skills:{...Player.skills},karma:Player.karma,factions:Player.factions.map(f=>({name:f,rep:Factions[f]?.playerReputation??0})),
            factionInvitations:[...Player.factionInvitations],installed:Player.augmentations.map(a=>({name:a.name,level:a.level})),queued:Player.queuedAugmentations.map(a=>({name:a.name,level:a.level})),lastAugReset:Player.lastAugReset,
            activeWork:Player.currentWork?.type??null,sleeves:Player.sleeves.map(s=>({sync:s.sync,shock:s.shock,work:s.currentWork?.type??null,skills:{...s.skills}})),
            nodeIncome:{...Player.moneySourceB},stock:{wse:Player.hasWseAccount,tix:Player.hasTixApiAccess,full:Player.has4SDataTixApi,grossLong,grossShort,liquidatable,walletPlusLiquidation:Player.money+liquidatable},hashes:Player.hashManager.hashes,purchasedServers:Player.purchasedServers.length,bladeburner:!!Player.bladeburner,corporation:!!Player.corporation,homePrograms:[...home.programs],
            gang:Player.gang?{members:Player.gang.members.length,territory:Player.gang.getTerritory(),power:Player.gang.getPower(),respect:Player.gang.respect,wantedPenalty:Player.gang.getWantedPenalty()}:null,workers:workerScripts.size,rooted:all.filter(s=>s.hasAdminRights).length,homeRam:home.maxRam,homeUsed:home.ramUsed,cashSources:{...Player.moneySourceA},
            running:[...workerScripts.values()].map(w=>({name:w.name,host:w.hostname,threads:w.scriptRef.threads})).slice(0,30)});
    };
    let launch:any;
    try{
        observe();
        if(mode==="smoke"){
            home.writeToScriptFile("native-child.js" as ScriptFilePath,'export async function main(ns){await ns.sleep(1000); ns.write("/Temp/native-child.txt", "child-complete", "w");}');
            home.writeToScriptFile("native-parent.js" as ScriptFilePath,'export async function main(ns){const p=ns.run("native-child.js");ns.write("/Temp/native-parent.txt",String(p),"w");await ns.sleep(2000);}');
            launch=runNative("native-parent.js");
        }else{
            const count=installRepo(process.env.HACK_SCRIPTS!,home);
            console.log("HACK_INSTALLED",count);
            const args=JSON.parse(process.env.HACK_ARGS_JSON||"[]");
            // This is a native engine, not a DOM. Disable the existing optional stock HUD
            // without changing its trading rules or worker RAM cost.
            const stockConfig="stocks/stockmaster.js.config.txt" as TextFilePath;
            const rawStockConfig=home.textFiles.get(stockConfig)?.text;
            const stockOverrides=rawStockConfig?JSON.parse(rawStockConfig):{};
            home.writeToTextFile(stockConfig,JSON.stringify({...Array.isArray(stockOverrides)?Object.fromEntries(stockOverrides):stockOverrides,disableHud:true}));
            if(fixture.sleeveCashTarget>0){
                const path="sleeve/sleeve.js.config.txt" as TextFilePath;
                const before=home.textFiles.get(path)?.text;
                const overrides=before?Object.fromEntries(Array.isArray(JSON.parse(before))?JSON.parse(before):Object.entries(JSON.parse(before))):{};
                home.writeToTextFile(path,JSON.stringify({...overrides,"startup-cash-target":fixture.sleeveCashTarget}));
            }
            if(mode==="multi"){
                const launched=args.map((entry:any)=>({name:entry.name,...runNative(entry.name,entry.args??[])}));
                launch={pid:launched[0].pid,workers:launched};
            }else launch=runNative(mode,args);
        }
        for(let elapsed=0;elapsed<duration;elapsed+=sampleSec){
            await jest.advanceTimersByTimeAsync(Math.min(sampleSec,duration-elapsed)*1000);
            observe();console.log("HACK_SAMPLE "+JSON.stringify(trace.at(-1)));
        }
        if(mode==="smoke")expect(home.textFiles.get("Temp/native-child.txt" as TextFilePath)?.text).toBe("child-complete");
        else{
            expect(consoleErrors.filter(e=>/Error occurred while attempting to compile|Unexpected error|Script crashed/.test(e))).toEqual([]);
            expect(trace.some(t=>t.workers>0)).toBe(true);
            expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message.slice(0,300)}))).toEqual([]);
            if(process.env.HACK_REQUIRE_HACKING_INCOME==="1")expect(Player.moneySourceA.hacking).toBeGreaterThan(0);
            if(process.env.HACK_REQUIRE_GANG==="1")expect(Player.gang?.members.length).toBeGreaterThan(0);
            if(process.env.BN_REQUIRE_AUTOPILOT==="1")expect(trace.some(t=>t.running.some((w:any)=>w.name==="autopilot.js"))).toBe(true);
        }
        expect(cycleCount).toBe(duration*5);
        expect(launch.pid).toBeGreaterThan(0);
    }finally{
        clearInterval(cycle);observe();
        const result={mode,node,initialSeed:(12345678+Number(process.env.HACK_SEED||0))>>>0,seed,sourceSha:sha,nativeHome,startingHome,startingCash,startingHack,startingProfile,fixture,milestones,launch,duration,cycleCount,trace,workers:workerLog,errors,consoleErrors,nativeErrors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message.slice(0,500)})),ending:{cash:Player.money,hack:Player.skills.hacking,corporation:!!Player.corporation}};
        if(process.env.HACK_RESULT)writeFileSync(process.env.HACK_RESULT,JSON.stringify(result,null,2));
        if(process.env.HACK_STATE)writeFileSync(process.env.HACK_STATE,JSON.stringify({role:"native-hacking-state",node,seed,playerSave:JSON.stringify(Player,Replacer),allServersSave:saveAllServers(),virtualNow:Date.now(),result}));
        for(const ws of [...workerScripts.values()])killWorkerScript(ws);
        unsubscribe();console.error=originalConsoleError;jest.useRealTimers();Math.random=originalRandom;
    }
},600000);
