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
import { initStockMarket, isStockMarketInitialized, initSymbolToStockMap } from "../../src/StockMarket/StockMarket";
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

const RECORD="frontload-home-pilot.txt" as TextFilePath;
const pilotArgs=["--frontload-home-pilot","--disable-auto-destroy-bn","--disable-hacknet","--no-tail-windows"];
const root=()=>Player.getHomeComputer();
function record(){const raw=root().textFiles.get(RECORD)?.text;return raw?JSON.parse(raw):null;}
async function until(pred:()=>boolean,ms:number){for(let i=0;i<ms;i+=50){if(pred())return true;await jest.advanceTimersByTimeAsync(50);}return pred()}
async function init(node=3,opts:any={}){
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    await installWorkerClock();
    setupBasicTestingEnvironment();resetPidCounter();
    Player.sourceFiles.clear();for(const [n,l] of [[1,2],[4,3],[5,1]])if(!(opts.noSF4&&n===4))Player.sourceFiles.set(n,l);
    if(opts.stock)Player.sourceFiles.set(8,2);
    enterBitNode(true,Player.bitNodeN,node,{...getDefaultBitNodeOptions(),...(opts.restricted?{restrictHomePCUpgrade:true}:{})});
    Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
    installRepo();
    if(opts.home)root().maxRam=opts.home;
    if(opts.installed)Player.augmentations.push(new PlayerOwnedAugmentation(AugmentationName.NeuroFluxGovernor));
    if(opts.queued)Player.queuedAugmentations.push(new PlayerOwnedAugmentation(AugmentationName.NeuroFluxGovernor));
    if(opts.late)jest.setSystemTime(Date.now()+61000);
    // Explicit synthetic fixture seed: no claim about live crime/casino timing.
    // The production AP seed and original casino UI scripts remain unchanged.
    if(!opts.noSeed)Player.gainMoney(300000,"crime");
}
function noErrors(){expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))).toEqual([]);}
function capture(stageHook?:(r:any)=>void){
    const original=RunningScript.prototype.log,casino:any[]=[],stages:any[]=[],apLogs:string[]=[];
    RunningScript.prototype.log=function(t){
        original.call(this,t);const line=String(t);
        if(this.filename!=="autopilot.js")return;
        if(apLogs.length<300)apLogs.push(line);
        if(line.includes("FRONTLOAD_HOME ")){
            const msg=line.slice(line.indexOf("FRONTLOAD_HOME ")+15);
            try{const row=JSON.parse(msg);stages.push(row);stageHook?.(row);
                if(["done","aborted"].includes(row.stage)){const ap=workerScripts.get(this.pid);if(ap)killWorkerScript(ap);}
            }catch{if(msg.includes("skip:")||msg.includes("invalid record")){const ap=workerScripts.get(this.pid);if(ap)killWorkerScript(ap);}}
        }
        // Capture ACTUAL original casino worker launch. Headless boundary:
        // stop that real worker before its browser-only UI, and mimic only the
        // normal casino cleanup before separately supplying a synthetic ledger.
        const c=[...workerScripts.values()].find(w=>w.name.split("/").pop()==="casino.js");
        if(c&&line.includes("Launched")&&line.includes("casino.js")){
            const args=[...c.scriptRef.args];const row=record();
            casino.push({args,epoch:Player.lastAugReset,node:Player.bitNodeN,record:row,pid:c.pid,wallet:Player.money});
            killWorkerScript(c);
            const ap=workerScripts.get(this.pid);if(ap)killWorkerScript(ap);
        }
    };
    return {casino,stages,apLogs,restore:()=>RunningScript.prototype.log=original};
}
function diagnostics(obs:any){return {casino:obs.casino,stages:obs.stages,record:record(),apLogs:obs.apLogs,
    errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message})),workers:[...workerScripts.values()].map(w=>({name:w.name,logs:w.scriptRef.logs.slice(-5)}))};}
async function waitCasino(obs:any,n:number){
    if(!(await until(()=>obs.casino.length>=n,20000)))throw Error("actual casino launch missing "+JSON.stringify(diagnostics(obs)));
    const x=obs.casino[n-1];
    expect(x.node).toBe(3);expect(x.record.stage).toBe(n===1?"first-casino":"second-casino");
    expect(x.args).toEqual(["--kill-all-scripts","--on-completion-script","/policies/frontload-casino-return.js","--on-completion-script-args",x.record.token]);
    expect(x.record.nodeReset).toBe(Player.lastNodeReset);
    return x;
}
async function verifyCasinoArgs(c:any){
    root().writeToScriptFile('fixture-casino-args.js' as ScriptFilePath,`import {getConfiguration} from '/helpers.js'; export async function main(ns){const o=getConfiguration(ns,[['kill-all-scripts',false],['on-completion-script',null],['on-completion-script-args',[]]]);ns.write('fixture-casino-args.txt',JSON.stringify(o),'w')}`);
    launch('fixture-casino-args.js',c.args);
    expect(await until(()=>!!root().textFiles.get('fixture-casino-args.txt' as TextFilePath)?.text,5000)).toBe(true);
    const o=JSON.parse(root().textFiles.get('fixture-casino-args.txt' as TextFilePath)!.text);
    expect(o['kill-all-scripts']).toBe(true);expect(o['on-completion-script']).toBe('/policies/frontload-casino-return.js');expect(o['on-completion-script-args']).toEqual([c.record.token]);
}
function payAndCallback(c:any,spend=0,token=c.record.token){
    // Native ledger credit exclusively in this test fixture, never in shipped
    // AP/callback/policy. The actual casino UI is NOT tested headlessly.
    Player.gainMoney(1e10,"casino");
    if(spend)Player.loseMoney(spend,"other");
    launch("policies/frontload-casino-return.js",[token]);
}
test("native real AP launch/callback, two synthetic ledger payouts, six native RAM quotes, one soft reset, one native core",async()=>{
    let obs:any;
    try{
        await init();expect(root().maxRam).toBe(32);expect(root().cpuCores).toBe(1);
        const firstEpoch=Player.lastAugReset,nodeReset=Player.lastNodeReset;
        obs=capture();launch("autopilot.js",pilotArgs);
        const first=await waitCasino(obs,1);await verifyCasinoArgs(first);payAndCallback(first);
        if(!(await until(()=>Player.lastAugReset>firstEpoch,20000)))throw Error("actual soft reset missing "+JSON.stringify(diagnostics(obs)));
        expect(Player.lastNodeReset).toBe(nodeReset);expect(Player.bitNodeN).toBe(3);
        expect(root().maxRam).toBe(2048);expect(root().cpuCores).toBe(1);
        expect(Player.augmentations).toHaveLength(0);expect(Player.queuedAugmentations).toHaveLength(0);
        const secondEpoch=Player.lastAugReset;
        expect(currentConfig()["frontload-home-pilot"]).toBe(true);
        // Actual native reset genuinely removed first wallet; seed only the
        // second test casino launch, labeled synthetic just as the first.
        Player.gainMoney(300000,"crime");
        const second=await waitCasino(obs,2);expect(second.epoch).toBe(secondEpoch);payAndCallback(second);
        if(!(await until(()=>record()?.stage==="done",20000)))throw Error("actual second core missing "+JSON.stringify(diagnostics(obs)));
        const r=record();expect(r.ram.receipts).toHaveLength(6);expect(r.ram.end).toBe(2048);
        expect(r.ram.receipts.map((x:any)=>[x.before,x.after])).toEqual([[32,64],[64,128],[128,256],[256,512],[512,1024],[1024,2048]]);
        expect(r.ram.receipts.every((x:any)=>Math.abs(x.cashBefore-x.cashAfter-x.quote)<.01)).toBe(true);
        expect(r.core.quote).toBe(7.5e9);expect(r.core.cashBefore-r.core.cashAfter).toBe(7.5e9);
        expect(root().cpuCores).toBe(2);expect(root().maxRam).toBe(2048);
        expect(Player.lastAugReset).toBe(secondEpoch);expect(Player.lastNodeReset).toBe(nodeReset);
        expect(Player.augmentations).toHaveLength(0);expect(Player.queuedAugmentations).toHaveLength(0);
        expect(obs.casino).toHaveLength(2);expect(obs.stages.filter((x:any)=>x.stage==="reset-pending")).toHaveLength(1);
        expect(currentConfig()["frontload-home-pilot"]).toBe(true);noErrors();
        console.log("FRONTLOAD_NATIVE_SUCCESS "+JSON.stringify({first,second,record:r,config:currentConfig(),nodeReset,firstEpoch,secondEpoch,actualHome:root().maxRam,actualCores:root().cpuCores,wallet:Player.money,syntheticPayout:true}));
    }finally{obs?.restore();killAll();jest.useRealTimers()}
},90000);
test.each([{kind:"insufficient",spend:5e9},{kind:"no-callback",spend:0},{kind:"wrong-token",spend:0}])("native first payout negative control: $kind",async c=>{
    let obs:any;
    try{
        await init();const epoch=Player.lastAugReset;obs=capture();launch("autopilot.js",pilotArgs);
        const first=await waitCasino(obs,1);
        if(c.kind==="no-callback"){
            Player.gainMoney(1e10,"casino");launch("autopilot.js",[]);
        }else payAndCallback(first,c.spend,c.kind==="wrong-token"?"not-authorized":first.record.token);
        if(!(await until(()=>record()?.stage==="aborted",20000)))throw Error("negative control missing "+JSON.stringify(diagnostics(obs)));
        const r=record();expect(root().maxRam).toBe(32);expect(root().cpuCores).toBe(1);
        expect(Player.lastAugReset).toBe(epoch);expect(obs.casino).toHaveLength(1);
        if(c.kind==="insufficient"){expect(r.ram?.reason).toContain("preflight unaffordable");expect(r.ram.receipts).toEqual([]);}
        noErrors();console.log("FRONTLOAD_NEGATIVE_NATIVE "+JSON.stringify({kind:c.kind,record:r,epoch,wallet:Player.money,ram:root().maxRam,cores:root().cpuCores}));
    }finally{obs?.restore();killAll();jest.useRealTimers()}
},60000);
test.each([
    {kind:"late",node:3,opts:{late:true}},
    {kind:"already-expanded",node:3,opts:{home:64}},
    {kind:"queued",node:3,opts:{queued:true}},
    {kind:"installed",node:3,opts:{installed:true}},
    {kind:"restricted",node:3,opts:{restricted:true}},
    {kind:"no-SF4",node:3,opts:{noSF4:true}},
    {kind:"BN8",node:8,opts:{}},
    {kind:"casino-disabled",node:3,opts:{},args:["--disable-casino"]}
])("native initial admission rejects $kind",async c=>{
    let obs:any;
    try{
        await init(c.node,c.opts);const epoch=Player.lastAugReset,ram=root().maxRam,cores=root().cpuCores,wallet=Player.money;obs=capture();
        launch("autopilot.js",[...pilotArgs,...(c.args||[])]);
        if(!(await until(()=>record()?.stage==="aborted"||obs.apLogs.some((l:string)=>l.includes("FRONTLOAD_HOME skip:")),10000)))throw Error("initial guard missing "+JSON.stringify(diagnostics(obs)));
        expect(Player.lastAugReset).toBe(epoch);expect(root().maxRam).toBe(ram);expect(root().cpuCores).toBe(cores);expect(Player.money).toBe(wallet);expect(obs.casino).toHaveLength(0);noErrors();
        console.log("FRONTLOAD_INITIAL_REJECT "+JSON.stringify({kind:c.kind,node:c.node,ram,cores,record:record(),wallet}));
    }finally{obs?.restore();killAll();jest.useRealTimers()}
},30000);

test("default-off actual casino launch retains ordinary callback without any special record",async()=>{
    let obs:any;
    try{
        await init();obs=capture();launch("autopilot.js",["--disable-auto-destroy-bn","--disable-hacknet","--no-tail-windows"]);
        expect(await until(()=>obs.casino.length===1,15000)).toBe(true);
        expect(obs.casino[0].args).toEqual(["--kill-all-scripts","--on-completion-script","autopilot.js"]);
        expect(record()).toBeNull();expect(root().maxRam).toBe(32);expect(root().cpuCores).toBe(1);noErrors();
        console.log("FRONTLOAD_OFF_NATIVE "+JSON.stringify(obs.casino[0]));
    }finally{obs?.restore();killAll();jest.useRealTimers()}
},30000);
test("new actual worker after admission aborts special launch before original casino cleanup",async()=>{
    let obs:any,otherPid=0;
    try{
        await init();root().writeToScriptFile("fixture-other.js" as ScriptFilePath,'export async function main(ns){while(true)await ns.sleep(1000)}');
        obs=capture(row=>{if(row.stage==="first-armed")otherPid=launch("fixture-other.js").pid;});
        launch("autopilot.js",pilotArgs);
        if(!(await until(()=>record()?.stage==="aborted",15000)))throw Error("prelaunch abort missing "+JSON.stringify(diagnostics(obs)));
        expect(record().reason).toContain("prelaunch");expect(otherPid).toBeGreaterThan(0);expect(workerScripts.has(otherPid)).toBe(true);
        expect(obs.casino).toHaveLength(0);expect(root().maxRam).toBe(32);noErrors();
        console.log("FRONTLOAD_PRELAUNCH_ABORT "+JSON.stringify({record:record(),workerAlive:workerScripts.has(otherPid)}));
    }finally{obs?.restore();killAll();jest.useRealTimers()}
},30000);
test.each(["optout","wallet-changed"])("native reset boundary rejects %s after actual RAM without resetting",async kind=>{
    let obs:any;
    try{
        await init();const epoch=Player.lastAugReset;
        obs=capture(row=>{if(row.stage==="reset-pending"){
            if(kind==="optout"){
                const config=currentConfig();delete config["frontload-home-pilot"];
                root().writeToTextFile(CONFIG,JSON.stringify(Object.entries(config)));
            }else Player.gainMoney(1e6,"crime");
        }});
        launch("autopilot.js",pilotArgs);const first=await waitCasino(obs,1);payAndCallback(first);
        if(!(await until(()=>record()?.stage==="aborted",20000)))throw Error("reset guard missing "+JSON.stringify(diagnostics(obs)));
        const r=record();expect(r.ram.end).toBe(2048);expect(r.ram.receipts).toHaveLength(6);
        expect(r.reason).toContain("soft reset returned");expect(Player.lastAugReset).toBe(epoch);
        expect(root().maxRam).toBe(2048);expect(root().cpuCores).toBe(1);expect(obs.casino).toHaveLength(1);noErrors();
        console.log("FRONTLOAD_RESET_REJECT "+JSON.stringify({kind,record:r,epoch,wallet:Player.money}));
    }finally{obs?.restore();killAll();jest.useRealTimers()}
},60000);
test("second native payout insufficient cash refuses core with no further reset",async()=>{
    let obs:any;
    try{
        await init();const firstEpoch=Player.lastAugReset;obs=capture();launch("autopilot.js",pilotArgs);
        const first=await waitCasino(obs,1);payAndCallback(first);
        expect(await until(()=>Player.lastAugReset>firstEpoch,20000)).toBe(true);
        const secondEpoch=Player.lastAugReset;Player.gainMoney(300000,"crime");
        const second=await waitCasino(obs,2);payAndCallback(second,5e9);
        if(!(await until(()=>record()?.stage==="aborted",20000)))throw Error("core guard missing "+JSON.stringify(diagnostics(obs)));
        const r=record();expect(r.core.reason).toContain("unaffordable");expect(Player.lastAugReset).toBe(secondEpoch);
        expect(root().maxRam).toBe(2048);expect(root().cpuCores).toBe(1);expect(obs.casino).toHaveLength(2);noErrors();
        console.log("FRONTLOAD_CORE_REJECT "+JSON.stringify({record:r,secondEpoch,wallet:Player.money}));
    }finally{obs?.restore();killAll();jest.useRealTimers()}
},60000);
test("actual stock position prevents special fresh admission",async()=>{
    let obs:any;
    try{
        await init(3,{stock:true});
        if(!isStockMarketInitialized())initStockMarket();initSymbolToStockMap();
        root().writeToScriptFile("fixture-stock.js" as ScriptFilePath,`export async function main(ns){
            const sym=ns.stock.getSymbols()[0],price=ns.stock.buyStock(sym,1);
            ns.write('fixture-stock.txt',JSON.stringify({sym,price}),'w')
        }`);
        launch("fixture-stock.js");expect(await until(()=>!!root().textFiles.get("fixture-stock.txt" as TextFilePath)?.text,5000)).toBe(true);
        const pos=JSON.parse(root().textFiles.get("fixture-stock.txt" as TextFilePath)!.text);expect(pos.price).toBeGreaterThan(0);
        const cash=Player.money,epoch=Player.lastAugReset;
        obs=capture();launch("autopilot.js",pilotArgs);
        expect(await until(()=>record()?.stage==="aborted"||obs.apLogs.some((l:string)=>l.includes("FRONTLOAD_HOME skip:")),15000)).toBe(true);
        expect(Player.money).toBe(cash);expect(Player.lastAugReset).toBe(epoch);expect(root().maxRam).toBe(32);expect(obs.casino).toHaveLength(0);noErrors();
        console.log("FRONTLOAD_STOCK_REJECT "+JSON.stringify({pos,record:record(),cash}));
    }finally{obs?.restore();killAll();jest.useRealTimers()}
},30000);
