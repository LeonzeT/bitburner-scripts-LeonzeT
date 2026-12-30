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
    Player.sourceFiles.clear();for(const [n,l] of [[1,3],[2,3],[3,3],[4,3],[5,3],[7,1],[8,2],[9,1],[10,1],[13,1],[14,2]])if(!(opts.noSF4&&n===4))Player.sourceFiles.set(n,l);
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
    else Player.money=1262;
}
function noErrors(){expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))).toEqual([]);}
function capture(stageHook?:(r:any)=>void,holdSeed=false){
    const original=RunningScript.prototype.log,casino:any[]=[],stages:any[]=[],apLogs:string[]=[],seeds:any[]=[];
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
        // Capture ACTUAL compiled UI worker launch synchronously before the
        // headless model can return. Production writes its native PID ticket
        // immediately after launch; the test subsequently observes that ticket.
        const infiltration=[...workerScripts.values()].find(w=>w.name.replace(/^\//,'')==='Infil/direct-infil.js');
        if(infiltration&&line.includes('Launched /Infil/direct-infil.js')){
            seeds.push({w:infiltration,epoch:Player.lastAugReset});
            if(!holdSeed)killWorkerScript(infiltration);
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
    return {casino,stages,apLogs,seeds,restore:()=>RunningScript.prototype.log=original};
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
// The production UI worker is launched and compiled but stopped before using
// a browser. The fixture, not production, supplies explicitly synthetic native
// game money-source credits to isolate admission, fallback and native reset.
const seedPath='Temp/casino-infiltration-attempt.txt' as TextFilePath;
const seedWorker=()=>[...workerScripts.values()].find(w=>w.name.replace(/^\//,'')==='Infil/direct-infil.js');
function seedTicket(){const t=root().textFiles.get(seedPath)?.text;return t?JSON.parse(t):null;}
const modeArgs=['--infiltration-mode','bootstrap','--disable-auto-destroy-bn','--disable-hacknet','--no-tail-windows'];
const bothArgs=['--infiltration-mode','post-nmi','--disable-auto-destroy-bn','--disable-hacknet','--no-tail-windows','--frontload-home-pilot','--corp-mode','self','--corp-liquidity-pilot'];
async function waitSeed(obs:any){
    if(!(await until(()=>obs.seeds.some((x:any)=>x.epoch===Player.lastAugReset&&x.w.pid===seedTicket()?.pid),30000)))throw Error('actual seed launch missing '+JSON.stringify(diagnostics(obs)));
    const t=seedTicket(),w=obs.seeds.find((x:any)=>x.epoch===Player.lastAugReset&&x.w.pid===t.pid).w;expect(t.pid).toBe(w.pid);expect(t.epoch).toBe(Player.lastAugReset);expect(t.nodeReset).toBe(Player.lastNodeReset);
    expect(w.scriptRef.args).toContain('--bootstrap');expect(w.scriptRef.args).toContain('--start');expect(w.scriptRef.args).toContain('--min-cash');expect(w.scriptRef.args).toContain('money');
    expect(t.company).toBe("Joe's Guns");expect(t.deadline-t.started).toBe(210000);
    return {w,t};
}
function syntheticPaySeed(w:any){if(workerScripts.has(w.pid))killWorkerScript(w);Player.gainMoney(4.7e6,'infiltration');}
async function waitCrime(obs:any){
    if(!(await until(()=>Player.currentWork?.type==='CRIME',30000)))throw Error('native crime fallback missing '+JSON.stringify(diagnostics(obs)));
    expect(seedWorker()).toBeUndefined();
}
function markCase(kind:string,obs:any){noErrors();console.log('INFIL_NATIVE_GATE '+JSON.stringify({kind,ram:root().maxRam,cores:root().cpuCores,wallet:Player.money,record:record(),ticket:seedTicket(),crime:Player.currentWork?.type||null,casino:obs?.casino,synthetic:true}));}

test('native managed infiltration then casino twice, actual RAM purchases, one actual reset, two cores',async()=>{
 let obs:any;
 try{
    await init(3,{noSeed:true});const epoch=Player.lastAugReset,node=Player.lastNodeReset;
    expect(root().maxRam).toBe(32);expect(root().cpuCores).toBe(1);expect(Player.money).toBe(1262);
    obs=capture();expect(launch('autopilot.js',bothArgs).ram).toBe(3.35);
    const a=await waitSeed(obs);expect(record().stage).toBe('first-armed');expect(a.t.ledger).toBe(0);syntheticPaySeed(a.w);
    const first=await waitCasino(obs,1);expect(first.record.firstSeedInfiltration.gain).toBe(4.7e6);expect(first.record.firstSeedInfiltration.pid).toBe(a.t.pid);await verifyCasinoArgs(first);payAndCallback(first);
    if(!(await until(()=>Player.lastAugReset>epoch,30000)))throw Error('missing actual reset '+JSON.stringify(diagnostics(obs)));
    expect(Player.lastNodeReset).toBe(node);expect(root().maxRam).toBe(2048);expect(root().cpuCores).toBe(1);
    const secondEpoch=Player.lastAugReset,b=await waitSeed(obs);expect(b.t.epoch).toBe(secondEpoch);expect(b.t.ledger).toBe(0);expect(record().stage).toBe('second-armed');syntheticPaySeed(b.w);
    const second=await waitCasino(obs,2);expect(second.record.firstSeedInfiltration.gain).toBe(4.7e6);expect(second.record.secondSeedInfiltration.gain).toBe(4.7e6);expect(second.record.secondSeedInfiltration.pid).toBe(b.t.pid);payAndCallback(second);
    if(!(await until(()=>record()?.stage==='done',20000)))throw Error('missing second core '+JSON.stringify(diagnostics(obs)));
    const r=record();expect(r.ram.receipts.map((x:any)=>[x.before,x.after])).toEqual([[32,64],[64,128],[128,256],[256,512],[512,1024],[1024,2048]]);
    expect(r.ram.receipts.every((x:any)=>Math.abs(x.cashBefore-x.cashAfter-x.quote)<.01)).toBe(true);expect(r.core.quote).toBe(7.5e9);
    expect(root().cpuCores).toBe(2);expect(root().maxRam).toBe(2048);expect(Player.lastAugReset).toBe(secondEpoch);expect(Player.lastNodeReset).toBe(node);
    expect(obs.stages.filter((x:any)=>x.stage==='reset-pending')).toHaveLength(1);expect(obs.casino).toHaveLength(2);expect(currentConfig()['infiltration-mode']).toBe('post-nmi');
    expect(Player.augmentations).toHaveLength(0);expect(Player.queuedAugmentations).toHaveLength(0);markCase('two-managed-payouts',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},90000);

test.each(['false-worker-claim','worker-failed'])('managed %s falls back to native crime, no fabricated income',async kind=>{
 let obs:any;try{await init(3,{noSeed:true});obs=capture();launch('autopilot.js',modeArgs);const a=await waitSeed(obs);
 if(kind==='false-worker-claim')root().writeToTextFile('Temp/infiltration-last.json' as TextFilePath,JSON.stringify({completed:1,cash:4.7e6,success:true}));
 if(workerScripts.has(a.w.pid))killWorkerScript(a.w);await waitCrime(obs);expect(seedTicket().pid).toBe(a.t.pid);expect(seedTicket().finished).toBe(true);expect(Player.money).toBeLessThan(300000);expect(obs.casino).toHaveLength(0);markCase(kind,obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},60000);

test.each(['unsolicited','unmatched-cash','wrong-armed-receipt'])('frontload rejects %s native productive gain',async kind=>{
 let obs:any;try{await init(3,{noSeed:true});const epoch=Player.lastAugReset;
 if(kind==='unsolicited')Player.gainMoney(4.7e6,'infiltration');
 obs=capture();launch('autopilot.js',bothArgs);
 if(kind!=='unsolicited'){const a=await waitSeed(obs);if(kind==='wrong-armed-receipt')root().writeToTextFile(seedPath,JSON.stringify({...a.t,armedAt:a.t.armedAt-1}));syntheticPaySeed(a.w);if(kind==='unmatched-cash')Player.gainMoney(1000,'other');}
 if(!(await until(()=>record()?.stage==='aborted'||obs.apLogs.some((l:string)=>l.includes('FRONTLOAD_HOME skip:')),30000)))throw Error('missing admission rejection '+JSON.stringify(diagnostics(obs)));
 expect(root().maxRam).toBe(32);expect(root().cpuCores).toBe(1);expect(Player.lastAugReset).toBe(epoch);expect(record()?.seedInfiltration).toBeFalsy();expect(obs.casino).toHaveLength(0);markCase(kind,obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},60000);

test('mode off retains native crime startup with no seed worker',async()=>{
 let obs:any;try{await init(3,{noSeed:true});obs=capture();launch('autopilot.js',['--infiltration-mode','off','--disable-auto-destroy-bn','--no-tail-windows','--disable-hacknet']);await waitCrime(obs);expect(seedTicket()).toBeNull();markCase('off',obs)}finally{obs?.restore();killAll();jest.useRealTimers()}
},30000);

test('managed worker timeout kills only owned PID and falls back',async()=>{
 let obs:any;try{await init(3,{noSeed:true});root().writeToScriptFile('Infil/direct-infil.js' as ScriptFilePath,'export async function main(ns){while(true)await ns.sleep(1000)}');
 obs=capture(undefined,true);launch('autopilot.js',modeArgs);const a=await waitSeed(obs);jest.setSystemTime(a.t.deadline+500);await waitCrime(obs);expect(workerScripts.has(a.w.pid)).toBe(false);expect(seedTicket().pid).toBe(a.t.pid);expect(seedTicket().finished).toBe(true);markCase('timeout',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},60000);

test('native existing productive work is not interrupted by bootstrap',async()=>{
 let obs:any;try{await init(3,{noSeed:true});root().writeToScriptFile('fixture-work.js' as ScriptFilePath,'export async function main(ns){ns.singularity.commitCrime("Shoplift",false)}');launch('fixture-work.js');expect(await until(()=>!!Player.currentWork,5000)).toBe(true);const work=Player.currentWork;
 obs=capture();launch('autopilot.js',modeArgs);expect(await until(()=>obs.apLogs.some((l:string)=>l.includes('Keeping current work')),20000)).toBe(true);expect(Player.currentWork).toBe(work);expect(seedTicket()).toBeNull();expect(seedWorker()).toBeUndefined();markCase('existing-work',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},30000);

test.each(['adaptive','invalid'])('invalid legacy/unknown infiltration mode %s rejects native AP startup',async mode=>{
 let obs:any;try{await init(3,{noSeed:true});obs=capture();const ap=launch('autopilot.js',['--infiltration-mode',mode,'--no-tail-windows']);expect(await until(()=>!workerScripts.has(ap.pid),10000)).toBe(true);expect(seedTicket()).toBeNull();expect(seedWorker()).toBeUndefined();expect(Player.currentWork).toBeNull();markCase('invalid-'+mode,obs)}finally{obs?.restore();killAll();jest.useRealTimers()}
},30000);
