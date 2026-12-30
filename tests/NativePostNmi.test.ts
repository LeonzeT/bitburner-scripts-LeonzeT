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
import { FactionName } from "../../src/Faction/Enums";
import { Factions } from "../../src/Faction/Factions";
import { BladeburnerContractName } from "../../src/Bladeburner/Enums";
import { Crimes } from "../../src/Crime/Crimes";
import { CrimeType } from "../../src/Crime/Enums";
import { calculateReward } from '../../src/Infiltration/formulas/game';
import { calculateTradeInformationRepReward, calculateSellInformationCashReward } from '../../src/Infiltration/formulas/victory';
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
// Actual compiled AP and native engine. The UI-only solver and unrelated
// resident launches are observed and stopped at their headless boundary. No
// personal save, no claimed browser win; fixture state/credits are synthetic.
const NMI=AugmentationName.NeuroreceptorManager;
const postFile='Temp/post-nmi-infiltration.txt' as TextFilePath;
const goalsFile='Temp/post-nmi-aug-goals.txt' as TextFilePath;
const readPost=()=>JSON.parse(root().textFiles.get(postFile)?.text||'null');
const readGoals=()=>JSON.parse(root().textFiles.get(goalsFile)?.text||'null');
const args=(mode='post-nmi')=>['--infiltration-mode',mode,'--disable-casino','--corp-mode','off','--disable-auto-destroy-bn','--disable-hacknet','--disable-bladeburner','--disable-rush-gangs','--no-tail-windows'];
function postObserve(allowAscend=false,holdRaid=false){const orig=RunningScript.prototype.log,raids:any[]=[],logs:string[]=[],other:any[]=[],ascends:any[]=[];
 RunningScript.prototype.log=function(t){orig.call(this,t);if(this.filename!=='autopilot.js')return;const line=String(t);if(logs.length<500)logs.push(line);const m=line.match(/Launched .*?\(pid: (\d+)\)/);if(!m)return;
 const w=workerScripts.get(Number(m[1]));if(!w)return;
 if(w.name.replace(/^\//,'')==='Infil/direct-infil.js'){raids.push({pid:w.pid,args:[...w.scriptRef.args],at:Date.now(),work:Player.currentWork,focus:Player.focus});if(!holdRaid)killWorkerScript(w);}
 else if(w.name==='ascend.js'||w.name==='/ascend.js'){ascends.push({pid:w.pid,args:[...w.scriptRef.args]});if(!allowAscend)killWorkerScript(w);}
 else if(!w.name.startsWith('Temp/')&&!w.name.startsWith('/Temp/')){other.push(w.name);killWorkerScript(w);}
 };return {raids,logs,other,ascends,restore:()=>RunningScript.prototype.log=orig};}
function debugPost(obs:any){return JSON.stringify({post:readPost(),goals:readGoals(),logs:obs.logs.slice(-50),other:obs.other,errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))})}
async function advancePost(pred:()=>boolean,ms:number){for(let i=0;i<ms;i+=250){if(pred())return true;await jest.advanceTimersByTimeAsync(250);}return pred()}
async function initPost({installed=false,queued=false,joined=true,money=6e9,focused=false,work=true,goal=NMI,node=3,combat=100}:any={}){
 await init(node,{noSeed:true,home:2048});Player.money=money;
 for(const k of ['strength','defense','dexterity','agility','charisma'] as const)Player.skills[k]=combat;
 Player.hp.max=100;Player.hp.current=100;
 if(installed)Player.augmentations.push(new PlayerOwnedAugmentation(NMI));if(queued)Player.queuedAugmentations.push(new PlayerOwnedAugmentation(NMI));
 const faction=goal===NMI?FactionName.TianDiHui:FactionName.CyberSec;
 if(joined){Player.factions.push(faction);Factions[faction].isMember=true;Factions[faction].playerReputation=0;}
 // Quote via actual native APIs; fixture explicitly supplies starting membership.
 root().writeToScriptFile('fixture-post-goal.js' as ScriptFilePath,`export async function main(ns){const [f,a]=ns.args;const r=ns.singularity.getFactionRep(f);ns.write('Temp/post-nmi-aug-goals.txt',JSON.stringify({time:Date.now(),epoch:ns.getResetInfo().lastAugReset,rows:[{aug:a,faction:f,price:ns.singularity.getAugmentationPrice(a),required:ns.singularity.getAugmentationRepReq(a),rep:r,priority:true}]}),'w')}`);
 launch('fixture-post-goal.js',[faction,goal]);expect(await advancePost(()=>!!readGoals(),5000)).toBe(true);
 if(work){root().writeToScriptFile('fixture-post-work.js' as ScriptFilePath,`export async function main(ns){ns.singularity.commitCrime('Shoplift',ns.args[0])}`);launch('fixture-post-work.js',[focused]);expect(await advancePost(()=>!!Player.currentWork,5000)).toBe(true);}
 return {faction,work:Player.currentWork,goal:readGoals().rows[0]};
}
async function waitPost(obs:any,count=1){if(!(await advancePost(()=>obs.raids.length>=count,125000)))throw Error('post raid missing '+debugPost(obs));const x=obs.raids[count-1];expect(x.args).toContain('--priority');expect(x.args).toContain('--bootstrap');expect(x.args).toContain('--min-demand');return x;}
function postGate(kind:string,obs:any){noErrors();console.log('POST_NMI_NATIVE_GATE '+JSON.stringify({kind,raids:obs.raids.map((x:any)=>({pid:x.pid,args:x.args,at:x.at,focus:x.focus,work:x.work?.type})),otherStopped:obs.other,record:readPost(),actualHome:root().maxRam,focus:Player.focusPenalty(),installed:Player.augmentations.some(a=>a.name===NMI),queued:Player.queuedAugmentations.some(a=>a.name===NMI)}))}
test('native post-install AP loop with real installed NMI and same unfocused crime, rep goal then bounded recheck',async()=>{
 let obs:any;try{const f=await initPost({installed:true,goal:AugmentationName.BitWire});expect(Player.focusPenalty()).toBe(1);obs=postObserve();const ap=launch('autopilot.js',args());expect(ap.ram).toBe(3.35);const x=await waitPost(obs);expect(x.work).toBe(f.work);expect(x.focus).toBe(false);expect(x.args).toContain('rep');expect(x.args).toContain(FactionName.CyberSec);expect(Player.currentWork).toBe(f.work);
 // No real UI payout: synthetic native rep ledger progression only.
 Factions[f.faction].playerReputation+=200;expect(await advancePost(()=>readPost()?.phase==='closed',5000)).toBe(true);expect(readPost().nativeGain).toBe(200);expect(Player.currentWork).toBe(f.work);expect(readPost().next-readPost().ended).toBe(60000);launch('fixture-post-goal.js',[f.faction,AugmentationName.BitWire]);const y=await waitPost(obs,2);expect(y.pid).not.toBe(x.pid);expect(y.work).toBe(f.work);expect(y.at-x.at).toBeGreaterThanOrEqual(60000);postGate('installed-repeated-rep',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native reachable pre-NMI Tian Di Hui priority with actual discounted unfocused crime and native quote',async()=>{
 let obs:any;try{const f=await initPost();expect(Player.focusPenalty()).toBeLessThan(1);expect(f.goal.price).toBeGreaterThan(0);expect(f.goal.required).toBeGreaterThan(0);obs=postObserve();launch('autopilot.js',args());const x=await waitPost(obs);expect(readPost().goal).toBe(NMI);expect(x.args).toContain('rep');expect(x.args).toContain(FactionName.TianDiHui);expect(x.work).toBe(f.work);expect(Player.currentWork).toBe(f.work);postGate('pre-nmi-rep',obs)}finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test.each([{name:'queued-not-installed-focused',queued:true,joined:true,focused:true},{name:'unavailable-nmi-focused',queued:false,joined:false,focused:true},{name:'manual-focused',queued:false,joined:true,focused:true},{name:'disabled',installed:true,joined:true,mode:'off'},{name:'bootstrap-only',installed:true,joined:true,mode:'bootstrap'}])('native post raid negative $name',async c=>{
 let obs:any;try{const f=await initPost(c);obs=postObserve();launch('autopilot.js',args(c.mode||'post-nmi'));await advancePost(()=>false,80000);expect(obs.raids).toHaveLength(0);expect(Player.currentWork).toBe(f.work);if(c.focused)expect(Player.focus).toBe(true);postGate(c.name,obs)}finally{obs?.restore();killAll();jest.useRealTimers()}
},90000);
// Real faction-manager quote/purchase path. Test membership, available money,
// and reputation are synthetic fixture prerequisites; game prices, purchase
// calls, and actual install callback remain native.
async function prepareNmiBatch(onlyNmi=false){
 await init(3,{noSeed:true,home:2048});Player.money=6e9;
 const factions=[FactionName.TianDiHui,FactionName.CyberSec];for(const f of factions){Player.factions.push(f);Factions[f].isMember=true;Factions[f].playerReputation=1e6;}
 const keep=onlyNmi?[NMI]:[NMI,AugmentationName.BitWire,AugmentationName.Neurotrainer1];
 const omit=[...new Set(factions.flatMap(f=>Factions[f].augmentations))].filter(a=>!keep.includes(a));
 root().writeToTextFile(CONFIG,JSON.stringify([['infiltration-mode','post-nmi'],['disable-casino',true],['corp-mode','off'],['disable-auto-destroy-bn',true],['disable-hacknet',true],['disable-bladeburner',true],['disable-rush-gangs',true],['disable-wait-for-4s',true],['install-countdown',0],['install-at-aug-count',9],['install-at-aug-plus-nf-count',12],['no-tail-windows',true]]));
 root().writeToTextFile('faction-manager.js.config.txt' as TextFilePath,JSON.stringify([['neuroflux-disabled',true],['omit-aug',omit],['aug-desired',keep],['priority-aug',keep],['verbose',false]]));
 const x=launch('faction-manager.js');expect(await advancePost(()=>!workerScripts.has(x.pid),20000)).toBe(true);
 const fm=JSON.parse(root().textFiles.get('Temp/affordable-augs.txt' as TextFilePath)?.text||'null');expect(fm).toBeTruthy();expect(fm.affordable_augs.sort()).toEqual(keep.slice().sort());expect(fm.affordable_count_ex_nf).toBe(keep.length);expect(readGoals()?.rows.some((r:any)=>r.aug===NMI)).toBe(true);noErrors();return {keep,fm};
}
test('native NMI plus two useful augs invokes real ascend and purchases/installs them through native APIs',async()=>{
 let obs:any;try{const f=await prepareNmiBatch();const epoch=Player.lastAugReset,node=Player.lastNodeReset;obs=postObserve(true);launch('autopilot.js');
 if(!(await advancePost(()=>Player.lastAugReset>epoch,100000)))throw Error('real NMI batch reset missing '+debugPost(obs)+' ascend='+JSON.stringify(obs.ascends)+' workers='+JSON.stringify([...workerScripts.values()].map(w=>({name:w.name,logs:w.scriptRef.logs.slice(-5)}))));
 expect(obs.ascends).toHaveLength(1);expect(Player.lastNodeReset).toBe(node);expect(Player.augmentations.map(a=>a.name)).toEqual(expect.arrayContaining(f.keep));expect(Player.queuedAugmentations).toHaveLength(0);expect(Player.focusPenalty()).toBe(1);expect(currentConfig()['infiltration-mode']).toBe('post-nmi');
 // The native reset really restarted AP. Supply explicitly synthetic new-epoch
 // membership/skills/funds, then ask the real faction manager for a fresh goal.
 Player.money=6e9;for(const k of ['strength','defense','dexterity','agility','charisma'] as const)Player.skills[k]=100;Player.hp.max=100;Player.hp.current=100;
 if(!Player.factions.includes(FactionName.CyberSec))Player.factions.push(FactionName.CyberSec);Factions[FactionName.CyberSec].isMember=true;Factions[FactionName.CyberSec].playerReputation=0;
 const next=AugmentationName.SynapticEnhancement,omit=Factions[FactionName.CyberSec].augmentations.filter(a=>a!==next);
 root().writeToTextFile('faction-manager.js.config.txt' as TextFilePath,JSON.stringify([['neuroflux-disabled',true],['omit-aug',omit],['aug-desired',[next]],['priority-aug',[next]],['verbose',false]]));
 const fm=launch('faction-manager.js');expect(await advancePost(()=>!workerScripts.has(fm.pid),15000)).toBe(true);expect(readGoals()?.epoch).toBe(Player.lastAugReset);expect(readGoals()?.rows.some((r:any)=>r.aug===next)).toBe(true);
 root().writeToScriptFile('fixture-post-work.js' as ScriptFilePath,`export async function main(ns){ns.singularity.commitCrime('Shoplift',false)}`);launch('fixture-post-work.js');expect(await advancePost(()=>!!Player.currentWork,5000)).toBe(true);const work=Player.currentWork;
 const raid=await waitPost(obs);expect(raid.args).toContain('rep');expect(readPost().goal).toBe(next);expect(readPost().epoch).toBe(Player.lastAugReset);expect(raid.work).toBe(work);postGate('actual-nmi-batch-install-and-post-reset-loop',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},150000);

test('native NMI alone ready to buy does not force premature reset or unnecessary infiltration',async()=>{
 let obs:any;try{await prepareNmiBatch(true);const epoch=Player.lastAugReset;obs=postObserve();launch('autopilot.js');await advancePost(()=>false,75000);expect(Player.lastAugReset).toBe(epoch);expect(obs.ascends).toHaveLength(0);postGate('nmi-alone-no-forced-reset',obs)}finally{obs?.restore();killAll();jest.useRealTimers()}
},90000);
test('native pre-NMI cash deficit chooses money and observes only actual native ledger delta',async()=>{
 let obs:any;try{const f=await initPost({money:1e6});Factions[f.faction].playerReputation=f.goal.required;launch('fixture-post-goal.js',[f.faction,NMI]);expect(await advancePost(()=>readGoals()?.rows[0]?.rep===f.goal.required,5000)).toBe(true);
 obs=postObserve();launch('autopilot.js',args());const x=await waitPost(obs);expect(x.args).toContain('money');expect(x.args).toContain('--min-cash');expect(readPost().goal).toBe(NMI);expect(x.work).toBe(f.work);
 Player.gainMoney(4.7e6,'infiltration');expect(await advancePost(()=>readPost()?.phase==='closed',5000)).toBe(true);expect(readPost().nativeGain).toBe(4.7e6);expect(Player.currentWork).toBe(f.work);postGate('pre-nmi-money',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native post-NMI watchdog kills exact hanging managed worker and not existing crime',async()=>{
 let obs:any;try{const f=await initPost({installed:true,goal:AugmentationName.BitWire});root().writeToScriptFile('Infil/direct-infil.js' as ScriptFilePath,'export async function main(ns){while(true)await ns.sleep(1000)}');
 obs=postObserve(false,true);launch('autopilot.js',args());const x=await waitPost(obs);expect(workerScripts.has(x.pid)).toBe(true);const r=readPost();expect(r.until-r.started).toBe(90000);jest.setSystemTime(r.until+1);expect(await advancePost(()=>!workerScripts.has(x.pid)&&readPost()?.phase==='closed',15000)).toBe(true);expect(Player.currentWork).toBe(f.work);expect(readPost().next-readPost().ended).toBe(60000);postGate('timeout-owned-worker-only',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);
test('native real faction worker respects bounded UI lease while existing unfocused crime remains intact',async()=>{
 let obs:any;try{const f=await initPost({installed:true,goal:AugmentationName.BitWire});const now=Date.now();root().writeToTextFile(postFile,JSON.stringify({version:1,phase:'active',pid:99999,epoch:Player.lastAugReset,nodeReset:Player.lastNodeReset,started:now,until:now+90000}));
 const wff=launch('work-for-factions.js',['--post-nmi-ui-cooperative','--no-tail-windows','--no-bladeburner-check']);await advancePost(()=>false,20000);expect(workerScripts.has(wff.pid)).toBe(true);expect(Player.currentWork).toBe(f.work);expect(Player.focus).toBe(false);noErrors();obs=postObserve();postGate('real-faction-worker-preserves-native-background',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},60000);
// Native work-cycle benefit, not a headless claim of simultaneous UI payout.
test('native 10-second equivalent background crime benefits with and without installed NMI',async()=>{
 const results:any[]=[];
 for(const installed of [false,true]){try{await initPost({installed,joined:false,work:true});
 // Actual crime success rate is derived from experience-backed skills, which
 // otherwise fall on the first earned XP update. Guarantee native chance 1
 // throughout; reset the fixture RNG to the same seed before each arm.
 Player.exp.dexterity=1e9;Player.exp.agility=1e9;Player.updateSkillLevels();
 expect(Crimes[CrimeType.shoplift].successRate(Player)).toBe(1);
 (globalThis as any).__runnerSeedControl.reset(42123);
 const work=Player.currentWork;expect(work?.type).toBe('CRIME');expect(Player.focus).toBe(false);const before={money:Player.money,karma:Player.karma,dex:Player.exp.dexterity,agi:Player.exp.agility};
 Player.processWork(50); // 50 native 200 ms cycles, i.e. five guaranteed-success 2s Shoplift attempts.
 expect(Crimes[CrimeType.shoplift].successRate(Player)).toBe(1);
 const after={money:Player.money,karma:Player.karma,dex:Player.exp.dexterity,agi:Player.exp.agility};expect(Player.currentWork).toBe(work);const gain={installed,focus:Player.focusPenalty(),money:after.money-before.money,karma:before.karma-after.karma,dex:after.dex-before.dex,agi:after.agi-before.agi};expect(gain.karma).toBeGreaterThan(0);expect(gain.dex).toBeGreaterThan(0);expect(gain.agi).toBeGreaterThan(0);expect(gain.money).toBeGreaterThan(0);results.push(gain);noErrors();
 }finally{killAll();jest.useRealTimers()}}
 const [a,b]=results;expect(a.focus).toBe(.8);expect(b.focus).toBe(1);expect(b.dex/a.dex).toBeCloseTo(1.25);expect(b.karma/a.karma).toBeCloseTo(1.25);expect(b.money/a.money).toBeCloseTo(1);console.log('POST_NMI_BACKGROUND_BENEFIT '+JSON.stringify(results));
},60000);

test('native static AP/daemon/faction-manager/faction-worker RAM is unchanged from integrated release',async()=>{
 const candidate=process.env.HACK_SCRIPTS!,prior=process.env.BASE_SCRIPTS!;expect(prior).toBeTruthy();const names=['autopilot.js','daemon/daemon.js','faction-manager.js','work-for-factions.js','Infil/direct-infil.js','bladeburner/bladeburner.js'];const rows:any[]=[];
 for(const source of [prior,candidate]){try{process.env.HACK_SCRIPTS=source;await init(3,{noSeed:true,home:2048});rows.push(Object.fromEntries(names.map(name=>[name,root().scripts.get(name as ScriptFilePath)!.getRamUsage(root().scripts)])));noErrors();}finally{killAll();jest.useRealTimers();}}
 process.env.HACK_SCRIPTS=candidate;expect(rows[1]).toEqual(rows[0]);console.log('POST_NMI_NATIVE_RAM_PARITY '+JSON.stringify(rows));
},60000);

test.each([{name:'reachable',joined:true,expectFocus:false},{name:'unavailable',joined:false,expectFocus:true},{name:'unsafe',joined:true,unsafe:true,expectFocus:true},{name:'queued',joined:true,queued:true,expectFocus:true},{name:'ready',joined:true,ready:true,expectFocus:true},{name:'omitted',joined:true,omitted:true,expectFocus:true}])('native tagged faction worker first new action before AP snapshot: $name',async c=>{
 let obs:any;try{const f=await initPost({joined:c.joined,queued:c.queued,work:false});if(c.unsafe)Player.hp.current=1;if(c.ready)Factions[f.faction].playerReputation=f.goal.required;
 root().writeToTextFile(goalsFile,c.omitted?JSON.stringify({time:Date.now(),epoch:Player.lastAugReset,rows:[]}):'');root().writeToTextFile('Temp/post-nmi-background-request.txt' as TextFilePath,'');expect(Player.currentWork).toBeNull();
 const wff=launch('work-for-factions.js',['--post-nmi-ui-cooperative','--crime-focus','--fast-crimes-only','--no-tail-windows','--no-bladeburner-check','--no-studying','--no-coding-contracts']);
 if(!(await advancePost(()=>!!Player.currentWork,45000)))throw Error('real WFF new work missing '+JSON.stringify([...workerScripts.values()].map(w=>({name:w.name,logs:w.scriptRef.logs.slice(-20)}))));
 expect(workerScripts.has(wff.pid)).toBe(true);expect(Player.focus).toBe(c.expectFocus);const work=Player.currentWork;expect(work).not.toBeNull();const before=work!.cyclesWorked;Player.processWork(5);expect(Player.currentWork).toBe(work);expect(work!.cyclesWorked).toBeGreaterThan(before);noErrors();obs=postObserve();console.log('POST_NMI_FIRST_ACTION_NATIVE_GATE '+JSON.stringify({kind:c.name,focus:Player.focus,type:work!.type,cycles:work!.cyclesWorked,nmiInstalled:false,hadSnapshot:!!c.omitted}));
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},90000);

test.each([{kind:'high-int',int:1200},{kind:'low-int',int:0}])('native game quote and AP minimum match $kind',async c=>{
 let obs:any;try{
 const f=await initPost();Player.skills.intelligence=c.int;
 Player.city='New Tokyo' as any;
 for(const k of ['strength','defense','dexterity','agility','charisma'] as const)Player.skills[k]=60;
 Player.hp.max=20;Player.hp.current=20;
 obs=postObserve();launch('autopilot.js',args());const x=await waitPost(obs);
 expect(x.args[x.args.indexOf('--company')+1]).toBe('Noodle Bar');
 expect(x.args).toContain('rep');
 const actual=calculateTradeInformationRepReward(calculateReward(2.5),5,2.5,Date.now());
 const minimum=x.args[x.args.indexOf('--min-rep')+1];
 expect(minimum).toBe(Math.floor(.75*actual));
 expect(minimum).toBeLessThan(actual);
 console.log('IDLE_NATIVE_REWARD_GATE '+JSON.stringify({kind:c.kind,actual,minimum}));postGate('quote-'+c.kind,obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test.each([{kind:'queued',queued:true,joined:true},{kind:'absent',queued:false,joined:false},{kind:'post-install',installed:true,joined:false}])('native idle cash when NMI goal $kind',async c=>{
 let obs:any;try{
 await initPost({...c,work:false});obs=postObserve();launch('autopilot.js',[...args(),'--disable-casino-crimes']);
 const x=await waitPost(obs);expect(x.args).toContain('money');expect(readPost().goal).toBeNull();expect(x.focus).toBe(false);postGate('idle-cash-'+c.kind,obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);
test('native high-int money goal AP minimum uses native cash reward',async()=>{
 let obs:any;try{
 const f=await initPost({money:1e6});
 Player.skills.intelligence=1250;Player.city='New Tokyo' as any;
 for(const k of ['strength','defense','dexterity','agility','charisma'] as const)Player.skills[k]=60;
 Player.hp.max=20;Player.hp.current=20;Factions[f.faction].playerReputation=f.goal.required;
 launch('fixture-post-goal.js',[f.faction,NMI]);expect(await advancePost(()=>readGoals()?.rows[0]?.rep===f.goal.required,5000)).toBe(true);
 obs=postObserve();launch('autopilot.js',args());const x=await waitPost(obs);
 expect(x.args[x.args.indexOf('--company')+1]).toBe('Noodle Bar');expect(x.args).toContain('money');
 const actual=calculateSellInformationCashReward(calculateReward(2.5),5,2.5,Date.now());
 const minimum=x.args[x.args.indexOf('--min-cash')+1];
 expect(minimum).toBe(Math.floor(.75*actual));expect(minimum).toBeLessThan(actual);
 console.log('IDLE_NATIVE_CASH_GATE '+JSON.stringify({actual,minimum}));postGate('high-int-cash-quote',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native pre-NMI unavailable but unfocused crime remains productive during idle UI cash',async()=>{
 let obs:any;try{
 const f=await initPost({joined:false,work:true});obs=postObserve();launch('autopilot.js',args());
 const x=await waitPost(obs);expect(x.args).toContain('money');expect(readPost().goal).toBeNull();expect(x.focus).toBe(false);expect(x.work).toBe(f.work);expect(Player.currentWork).toBe(f.work);postGate('idle-cash-same-crime',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native pre-NMI ordinary rep fallback uses real faction-manager publication',async()=>{
 let obs:any;try{
 const goal=AugmentationName.BitWire;await initPost({joined:true,goal});
 expect(Player.factions).not.toContain(FactionName.TianDiHui);
 const omit=Factions[FactionName.CyberSec].augmentations.filter(a=>a!==goal);
 root().writeToTextFile(CONFIG,JSON.stringify([['infiltration-mode','post-nmi'],['disable-casino',true],['corp-mode','off'],['disable-auto-destroy-bn',true],['disable-hacknet',true],['disable-bladeburner',true],['disable-rush-gangs',true],['no-tail-windows',true]]));
 root().writeToTextFile('faction-manager.js.config.txt' as TextFilePath,JSON.stringify([['neuroflux-disabled',true],['omit-aug',omit],['aug-desired',[goal]],['priority-aug',[goal]],['verbose',false]]));
 const fm=launch('faction-manager.js');expect(await advancePost(()=>!workerScripts.has(fm.pid),20000)).toBe(true);
 expect(readGoals()?.rows.map((r:any)=>r.aug)).toEqual([goal]);expect(readGoals()?.rows[0].faction).toBe(FactionName.CyberSec);
 obs=postObserve();launch('autopilot.js',args());const x=await waitPost(obs);
 expect(x.args).toContain('rep');expect(readPost().goal).toBe(goal);expect(x.args).toContain(FactionName.CyberSec);postGate('pre-nmi-real-ordinary-rep',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

const bbTag=['--post-nmi-ui-cooperative','--disable-spending-hashes'];
const bbRequestFile='Temp/post-nmi-background-request.txt' as TextFilePath;
const installMode=()=>root().writeToTextFile(CONFIG,JSON.stringify([['infiltration-mode','post-nmi'],['disable-casino',true],['corp-mode','off'],['disable-auto-destroy-bn',true],['disable-hacknet',true],['disable-bladeburner',true],['disable-rush-gangs',true],['no-tail-windows',true]]));
const writeRequest=(age=0)=>root().writeToTextFile(bbRequestFile,JSON.stringify({epoch:Player.lastAugReset,goal:NMI,time:Date.now()-age,until:Date.now()-age+90000}));
const setCombat=(n:number)=>{for(const k of ['strength','defense','dexterity','agility'] as const)Player.skills[k]=n;};
test.each([85,95])('native BN11 AP dispatches with inactive actual BB controller at combat %s',async combat=>{
 let obs:any;try{
 const f=await initPost({node:11,combat});installMode();
 const bb=launch('bladeburner/bladeburner.js',bbTag);expect(await advancePost(()=>workerScripts.has(bb.pid),1000)).toBe(true);
 obs=postObserve();launch('autopilot.js',args());const x=await waitPost(obs);
 expect(Player.bladeburner).toBeNull();expect(workerScripts.has(bb.pid)).toBe(true);
 expect(x.work).toBe(f.work);expect(readPost().goal).toBe(NMI);
 postGate('inactive-bb-'+combat,obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native BN11 AP continues five managed raids and defers optional BB join at 100+ while NMI remains reachable',async()=>{
 let obs:any;try{
 const f=await initPost({node:11,combat:95});installMode();
 const bb=launch('bladeburner/bladeburner.js',bbTag);
 // Keep the synthetic WFF fixture on its joined NMI faction rather than
 // allowing unrelated city invitation travel to make all local companies unsafe.
 root().writeToTextFile('work-for-factions.js.config.txt' as TextFilePath,JSON.stringify([['skip',Object.values(FactionName).filter(f=>f!==FactionName.TianDiHui)]]));
 // Real cooperative faction worker remains alive throughout; no UI solver in headless harness.
 const wf=launch('work-for-factions.js',['--post-nmi-ui-cooperative','--no-focus','--no-studying','--no-bladeburner-check','--no-coding-contracts','--no-tail-windows']);
 obs=postObserve();launch('autopilot.js',args());
 for(let i=1;i<=5;i++){
   const x=await waitPost(obs,i);expect(x.focus).toBe(false);expect(Player.bladeburner).toBeNull();expect(workerScripts.has(bb.pid)).toBe(true);expect(workerScripts.has(wf.pid)).toBe(true);expect(readPost().goal).toBe(NMI);
   if(i===1)setCombat(115);
   // Each success is an explicitly synthetic native rep/telemetry boundary.
   const ticket=readPost();Factions[f.faction].playerReputation+=2500;
   root().writeToTextFile('Temp/infiltration-last.json' as TextFilePath,JSON.stringify({pid:x.pid,start:ticket.started,ended:Date.now(),completed:1,successes:5,demand:1,floors:5}));
   expect(await advancePost(()=>readPost()?.phase==='closed',10000)).toBe(true);
   expect(readPost().uiReportedSuccess).toBe(true);expect(readPost().nativeGain).toBeGreaterThan(0);
   launch('fixture-post-goal.js',[f.faction,NMI]);expect(await advancePost(()=>readGoals()?.rows[0]?.rep>=2500*i,5000)).toBe(true);
 }
 postGate('five-raids-across-bb-join-threshold',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},150000);

test('native BN11 AP admits joined but genuinely idle cooperative Bladeburner while work remains active',async()=>{
 let obs:any;try{
 const f=await initPost({node:11,combat:120});installMode();
 root().writeToScriptFile('fixture-bb-join.js' as ScriptFilePath,'export async function main(ns){ns.bladeburner.joinBladeburnerDivision()}');
 launch('fixture-bb-join.js');expect(await advancePost(()=>!!Player.bladeburner,10000)).toBe(true);
 const bb=launch('bladeburner/bladeburner.js',bbTag);
 obs=postObserve();launch('autopilot.js',args());const x=await waitPost(obs);
 expect(x.work).toBe(f.work);expect(Player.currentWork).toBe(f.work);expect(Player.bladeburner!.action).toBeNull();expect(workerScripts.has(bb.pid)).toBe(true);
 postGate('joined-idle-bb-native-work-preserved',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test.each([6,7])('native BB-primary BN%s joins despite fresh NMI request, but never inside current raid lease',async node=>{
 let obs:any;try{
 await initPost({node,combat:120});installMode();writeRequest();
 const stamp=Date.now();root().writeToTextFile(postFile,JSON.stringify({version:1,phase:'active',pid:42,epoch:Player.lastAugReset,nodeReset:Player.lastNodeReset,started:stamp,until:stamp+90000}));
 const bb=launch('bladeburner/bladeburner.js',bbTag);await advancePost(()=>false,15000);expect(Player.bladeburner).toBeNull();
 root().writeToTextFile(postFile,'');expect(await advancePost(()=>!!Player.bladeburner,20000)).toBe(true);expect(workerScripts.has(bb.pid)).toBe(true);
 noErrors();obs=postObserve();postGate('primary-bb-'+node,obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native stale or old-epoch NMI request cannot prevent eligible optional BB join',async()=>{
 let obs:any;try{
 await initPost({node:11,combat:120});installMode();writeRequest(91000);
 const bb=launch('bladeburner/bladeburner.js',bbTag);expect(await advancePost(()=>!!Player.bladeburner,20000)).toBe(true);expect(workerScripts.has(bb.pid)).toBe(true);
 noErrors();obs=postObserve();postGate('expired-bb-request',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native BN11 startup before first NMI request preserves reachable NMI against eligible automatic BB join',async()=>{
 let obs:any;try{
 const f=await initPost({node:11,combat:115});installMode();
 obs=postObserve();launch('autopilot.js',args());
 // Use actual AP-produced multiplier cache and actual native BB startup before the 60s raid gate.
 expect(await advancePost(()=>!!root().textFiles.get('Temp/bitNode-multipliers.txt' as TextFilePath)?.text,15000)).toBe(true);
 expect(root().textFiles.get(bbRequestFile)?.text||'').toBe('');
 const bb=launch('bladeburner/bladeburner.js',bbTag);
 await advancePost(()=>false,15000);expect(Player.bladeburner).toBeNull();expect(workerScripts.has(bb.pid)).toBe(true);
 const x=await waitPost(obs);expect(readPost().goal).toBe(NMI);expect(x.work).toBe(f.work);
 postGate('pre-request-bb-startup-race',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native BN11 explicitly disabled Bladeburner joining does not block eligible NMI raid',async()=>{
 let obs:any;try{
 await initPost({node:11,combat:115});Player.bitNodeOptions.disableBladeburner=true;installMode();
 const bb=launch('bladeburner/bladeburner.js',bbTag);obs=postObserve();launch('autopilot.js',args());
 await waitPost(obs);expect(Player.bladeburner).toBeNull();expect(workerScripts.has(bb.pid)).toBe(true);
 postGate('native-bb-disabled',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native exact guarded helper paths keep travel and crime immutable, defer during lease',async()=>{
 let obs:any;try{
 await initPost({work:false});const stamp=Date.now();
 root().writeToTextFile(postFile,JSON.stringify({version:1,phase:'active',pid:42,epoch:Player.lastAugReset,nodeReset:Player.lastNodeReset,started:stamp,until:stamp+90000}));
 root().writeToScriptFile('fixture-guarded-calls.js' as ScriptFilePath,`import {getNsDataThroughFile} from '/helpers.js';import {guardedUiFile,guardedUiCommand} from '/Infil/post-install-policy.js';
 export async function main(ns){const a='ns.singularity.commitCrime(ns.args[0], ns.args[1])',b='ns.singularity.travelToCity(ns.args[0])';
 const call=async(c,op,args)=>await getNsDataThroughFile(ns,guardedUiCommand(op),guardedUiFile(c,op),args);
 const out=[await call('wff',a,['Shoplift',false]),await call('wff',b,['Aevum']),await call('daemon',b,['Sector-12'])];
 ns.write('Temp/guarded-before.txt',JSON.stringify(out),'w');while(ns.read('Temp/post-nmi-infiltration.txt'))await ns.sleep(50);
 const after=[await call('wff',b,['Aevum']),await call('wff',a,['Shoplift',false]),await call('daemon',b,['Sector-12'])];ns.write('Temp/guarded-after.txt',JSON.stringify(after),'w');}`);
 const run=launch('fixture-guarded-calls.js');expect(await advancePost(()=>!!root().textFiles.get('Temp/guarded-before.txt' as TextFilePath)?.text,15000)).toBe(true);
 expect(JSON.parse(root().textFiles.get('Temp/guarded-before.txt' as TextFilePath)!.text)).toEqual([false,false,false]);expect(Player.currentWork).toBeNull();
 const paths=['Temp/wff-singularity-commitCrime.txt.js','Temp/wff-singularity-travelToCity.txt.js','Temp/daemon-singularity-travelToCity.txt.js'];
 const source=paths.map(f=>root().scripts.get(f as ScriptFilePath)?.code);expect(source.every(Boolean)).toBe(true);expect(new Set(source).size).toBe(3);
 root().writeToTextFile(postFile,'');expect(await advancePost(()=>!workerScripts.has(run.pid),15000)).toBe(true);
 const after=JSON.parse(root().textFiles.get('Temp/guarded-after.txt' as TextFilePath)!.text);expect(after[0]).toBe(true);expect(after[1]).toBeGreaterThan(0);expect(after[2]).toBe(true);
 expect(paths.map(f=>root().scripts.get(f as ScriptFilePath)?.code)).toEqual(source);expect(root().scripts.has('Temp/ns-read.txt.js' as ScriptFilePath)).toBe(false);
 noErrors();obs=postObserve();postGate('immutable-native-guarded-ui-calls',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native actual daemon recognizes existing canonical sleeve and gang paths despite distinct args',async()=>{
 const originalLog=RunningScript.prototype.log;const daemonLogs:string[]=[];
 try{
 RunningScript.prototype.log=function(t){originalLog.call(this,t);if(this.filename==='daemon/daemon.js')daemonLogs.push(String(t));};
 await init(3,{noSeed:true,home:2048});Player.money=6e9;
 // Intentional inert resident fixtures at the genuine script paths exercise
 // native ps/daemon admission without running unrelated resource strategies.
 for(const path of ['gangs/gangs.js','other/unique-monitor.js','Tasks/unique-monitor.js'])root().writeToScriptFile(path as ScriptFilePath,'export async function main(ns){while(true)await ns.sleep(5000)}');
 const remote=GetServerOrThrow('n00dles');remote.hasAdminRights=true;remote.maxRam=8;
 remote.writeToScriptFile('sleeve/sleeve.js' as ScriptFilePath,'export async function main(ns){while(true)await ns.sleep(5000)}');
 const sf=remote.scripts.get('sleeve/sleeve.js' as ScriptFilePath)!;
 const sleevePid=startWorkerScript(new RunningScript(sf,sf.getRamUsage(remote.scripts)!,['existing-sleeve-args']),remote);
 expect(sleevePid).toBeGreaterThan(0);
 // Home has the actual script; remote resident lookup must still avoid launching another.
 root().writeToScriptFile('sleeve/sleeve.js' as ScriptFilePath,'export async function main(ns){while(true)await ns.sleep(5000)}');
 const gang=launch('gangs/gangs.js',['existing-gang-args']),different=launch('other/unique-monitor.js',['different-path']);
 const d=launch('daemon/daemon.js',['--verbose','--no-tail-windows','--initial-study-time',0,'--initial-hack-xp-time',0,'--disable-hacknet','--disable-stock-manipulation','--disable-script','/work-for-factions.js','--disable-script','/stocks/stockmaster.js','--disable-script','bladeburner/bladeburner.js','--disable-script','go.js','--disable-script','stats.js','--disable-script','spend-hacknet-hashes.js','--run-script','/Tasks/unique-monitor.js']);
 const seen=()=>{return daemonLogs.some(s=>s.includes('sleeve/sleeve.js is already running'))&&daemonLogs.some(s=>s.includes('gangs/gangs.js is already running'))};
 if(!(await advancePost(()=>seen()&&[...workerScripts.values()].some(w=>w.name.replace(/^\//,'')==='Tasks/unique-monitor.js'),60000)))throw Error(JSON.stringify({logs:daemonLogs.filter(s=>s.includes('sleeve')||s.includes('gangs')||s.includes('unique-monitor')).slice(-150),workers:[...workerScripts.values()].map(w=>({name:w.name,host:w.hostname,pid:w.pid})),errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))}));
 expect([...workerScripts.values()].filter(w=>w.name.replace(/^\//,'')==='sleeve/sleeve.js').map(w=>w.pid)).toEqual([sleevePid]);
 expect([...workerScripts.values()].filter(w=>w.name.replace(/^\//,'')==='gangs/gangs.js').map(w=>w.pid)).toEqual([gang.pid]);
 expect(workerScripts.has(different.pid)).toBe(true);console.log('DAEMON_CANONICAL_RUNNING_GATE '+JSON.stringify({sleeve:sleevePid,sleeveHost:remote.hostname,gang:gang.pid,recognized:true,differentPathLaunched:true}));noErrors();
 }finally{RunningScript.prototype.log=originalLog;killAll();jest.useRealTimers()}
},120000);

test('native WFF crime lease race returns bounded deferral then resumes without invalid sleep',async()=>{
 let h:any,original:any,obs:any;try{
 await initPost({work:false});h=root();original=h.writeToScriptFile;
 let armed=false;
 h.writeToScriptFile=function(name:any,...args:any[]){
   const result=original.call(this,name,...args);
   if(!armed&&String(name).replace(/^\//,'')==='Temp/wff-singularity-commitCrime-bb-safe.txt.js'){
     armed=true;const stamp=Date.now();h.writeToTextFile(postFile,JSON.stringify({version:1,phase:'active',pid:42,epoch:Player.lastAugReset,nodeReset:Player.lastNodeReset,started:stamp,until:stamp+90000}));
   }
   return result;
 };
 const wf=launch('work-for-factions.js',['--post-nmi-ui-cooperative','--crime-focus','--fast-crimes-only','--no-tail-windows','--no-bladeburner-check','--no-studying','--no-coding-contracts']);
 const resultFile='Temp/wff-singularity-commitCrime-bb-safe.txt' as TextFilePath;
 expect(await advancePost(()=>armed&&h.textFiles.get(resultFile)?.text==='false',45000)).toBe(true);
 expect(Player.currentWork).toBeNull();await advancePost(()=>false,7000);expect(workerScripts.has(wf.pid)).toBe(true);expect(Player.currentWork).toBeNull();
 h.writeToTextFile(postFile,'');expect(await advancePost(()=>Player.currentWork?.type==='CRIME',45000)).toBe(true);expect(workerScripts.has(wf.pid)).toBe(true);
 expect(workerScripts.get(wf.pid)?.scriptRef.logs?.some(s=>s.includes('NaN')&&s.includes('sleep'))).toBe(false);noErrors();
 obs=postObserve();postGate('wff-commit-lease-race-bounded',obs);
 }finally{if(h&&original)h.writeToScriptFile=original;obs?.restore();killAll();jest.useRealTimers()}
},120000);

async function joinNativeBb(){
 root().writeToScriptFile('fixture-bb-join.js' as ScriptFilePath,'export async function main(ns){ns.bladeburner.joinBladeburnerDivision()}');
 launch('fixture-bb-join.js');expect(await advancePost(()=>!!Player.bladeburner,10000)).toBe(true);
}
async function startNativeTracking(){
 root().writeToScriptFile('fixture-bb-track.js' as ScriptFilePath,'export async function main(ns){ns.bladeburner.startAction("Contracts","Tracking")}');
 launch('fixture-bb-track.js');expect(await advancePost(()=>Player.bladeburner?.action?.name==='Tracking',10000)).toBe(true);
}
test('native actual BB contract preserved without controller, naturally exhausts then AP raids then BB resumes',async()=>{
 let obs:any;try{
 await initPost({installed:true,node:11,combat:120,goal:AugmentationName.BitWire,work:false});installMode();await joinNativeBb();
 const bb=Player.bladeburner!;
 // Native fixture has one real remaining contract; completion is engine-owned.
 bb.contracts[BladeburnerContractName.Tracking].count=1;await startNativeTracking();
 const before=bb.action,remaining=bb.actionTimeToComplete;expect(remaining).toBeGreaterThan(0);
 obs=postObserve();launch('autopilot.js',args());await advancePost(()=>false,75000);
 expect(obs.raids).toHaveLength(0);expect(bb.action).toEqual(before);expect(obs.logs.some((s:string)=>s.includes('active Bladeburner Tracking'))).toBe(true);
 bb.processAction(remaining+1);bb.processAction(1);expect(bb.contracts[BladeburnerContractName.Tracking].count).toBeLessThanOrEqual(0);expect(bb.action).toBeNull();
 const x=await waitPost(obs);expect(x.work).toBeNull();expect(x.args).toContain('--managed-ui');expect(Player.currentWork).toBeNull();
 const controller=launch('bladeburner/bladeburner.js',bbTag);
 expect(await advancePost(()=>readPost()?.phase==='closed',10000)).toBe(true);
 expect(await advancePost(()=>bb.action!==null,45000)).toBe(true);expect(workerScripts.has(controller.pid)).toBe(true);
 postGate('native-contract-exhaust-raid-bb-resume',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},150000);

test('native installed NMI and joined idle BB sustain three successive raids while same crime progresses',async()=>{
 let obs:any;try{
 const f=await initPost({installed:true,node:11,combat:120,goal:AugmentationName.BitWire,work:true});installMode();await joinNativeBb();
 const bb=launch('bladeburner/bladeburner.js',bbTag);obs=postObserve();launch('autopilot.js',args());
 for(let i=1;i<=3;i++){
  const x=await waitPost(obs,i);expect(x.work).toBe(f.work);expect(Player.bladeburner!.action).toBeNull();expect(workerScripts.has(bb.pid)).toBe(true);
  const oldCycles=f.work!.cyclesWorked;Player.processWork(5);expect(f.work!.cyclesWorked).toBeGreaterThan(oldCycles);
  // Synthetic headless observer boundary; browser fixture validates actual UI payouts.
  const ticket=readPost();Factions[f.faction].playerReputation+=200;
  root().writeToTextFile('Temp/infiltration-last.json' as TextFilePath,JSON.stringify({pid:x.pid,start:ticket.started,ended:Date.now(),completed:1,successes:5,demand:1,floors:5}));
  expect(await advancePost(()=>readPost()?.phase==='closed',10000)).toBe(true);
  launch('fixture-post-goal.js',[f.faction,AugmentationName.BitWire]);expect(await advancePost(()=>readGoals()?.rows[0]?.rep>=200*i,5000)).toBe(true);
 }
 postGate('post-nmi-joined-idle-bb-three-raids',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},150000);

test('native manual BB action appearing inside a lease cancels owned raid only',async()=>{
 let obs:any;try{
 await initPost({installed:true,node:11,combat:120,goal:AugmentationName.BitWire,work:false});installMode();await joinNativeBb();
 // Explicit hanging worker fixture isolates exact managed PID cancellation.
 root().writeToScriptFile('Infil/direct-infil.js' as ScriptFilePath,'export async function main(ns){while(true)await ns.sleep(1000)}');
 obs=postObserve(false,true);launch('autopilot.js',args());const x=await waitPost(obs);expect(workerScripts.has(x.pid)).toBe(true);expect(Player.bladeburner!.action).toBeNull();
 await startNativeTracking();const actual=Player.bladeburner!.action;
 expect(await advancePost(()=>!workerScripts.has(x.pid),10000)).toBe(true);expect(Player.bladeburner!.action).toEqual(actual);
 postGate('manual-native-bb-during-lease-owned-raid-stopped',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test.each([6,7])('native BB-primary BN%s preserves idle actual membership over infiltration',async node=>{
 let obs:any;try{
 await initPost({node,combat:120,work:true});installMode();await joinNativeBb();
 obs=postObserve();launch('autopilot.js',args());await advancePost(()=>false,95000);
 expect(obs.raids).toHaveLength(0);expect(Player.bladeburner).toBeTruthy();expect(obs.logs.some((s:string)=>s.includes('Bladeburner-primary BitNode'))).toBe(true);
 postGate('primary-member-idle-preserved-'+node,obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native AP relocates from impossible Chongqing once, costs actual $200k, preserves crime',async()=>{
 let obs:any;const original=Player.travel;const moves:any[]=[];
 try{
 const f=await initPost({node:11,combat:90,work:true});installMode();Player.city='Chongqing' as any;
 Player.travel=function(city:any){const before=this.money,work=this.currentWork,from=this.city;const ok=original.call(this,city);if(ok)moves.push({from,to:city,cost:before-this.money,sameWork:work===this.currentWork});return ok;};
 obs=postObserve();launch('autopilot.js',args());const x=await waitPost(obs);
 expect(moves).toHaveLength(1);expect(moves[0].from).toBe('Chongqing');expect(moves[0].to).not.toBe('Chongqing');expect(moves[0].cost).toBe(200000);expect(moves[0].sameWork).toBe(true);expect(x.work).toBe(f.work);
 const firstCity=Player.city;const receipt=JSON.parse(root().textFiles.get('Temp/post-nmi-travel.txt' as TextFilePath)!.text);expect(receipt.success).toBe(true);expect(receipt.to).toBe(firstCity);
 // Synthetic user movement back to unavailable city tests the cooldown;
 // do not manufacture a second game travel charge.
 Player.city='Chongqing' as any;await advancePost(()=>false,120000);expect(moves).toHaveLength(1);expect(Player.city).toBe('Chongqing');
 console.log('NATIVE_TRAVEL_GATE '+JSON.stringify(moves));postGate('native-chongqing-paid-travel-cooldown',obs);
 }finally{Player.travel=original;obs?.restore();killAll();jest.useRealTimers()}
},150000);

test.each([{kind:'surplus-insufficient',money:300000,optOut:false},{kind:'explicit-opt-out',money:6e9,optOut:true},{kind:'focus-control',money:6e9,focused:true,optOut:false}])('native no unsafe travel: $kind',async c=>{
 let obs:any;try{
 await initPost({node:11,combat:90,work:true,money:c.money,focused:!!c.focused});installMode();Player.city='Chongqing' as any;
 obs=postObserve();launch('autopilot.js',[...args(),...(c.optOut?['--disable-infiltration-travel']:[])]);await advancePost(()=>false,95000);
 expect(Player.city).toBe('Chongqing');expect(obs.raids).toHaveLength(0);expect(root().textFiles.get('Temp/post-nmi-travel.txt' as TextFilePath)?.text||'').toBe('');
 postGate('no-unsafe-travel-'+c.kind,obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native guarded WFF travel hold refuses city conflict then releases on expiry',async()=>{
 try{
 await initPost({work:false});const stamp=Date.now();
 root().writeToTextFile('Temp/post-nmi-travel.txt' as TextFilePath,JSON.stringify({epoch:Player.lastAugReset,nodeReset:Player.lastNodeReset,from:'Chongqing',to:'Sector-12',time:stamp,success:true}));
 root().writeToScriptFile('fixture-wff-travel-held.js' as ScriptFilePath,`import {getNsDataThroughFile} from '/helpers.js';import {guardedWffTravelCommand} from '/Infil/post-install-policy.js';export async function main(ns){const x=await getNsDataThroughFile(ns,guardedWffTravelCommand(),'/Temp/wff-singularity-travelToCity-held.txt',[ns.args[0],ns.args[1]]);ns.write('Temp/travel-hold-control.txt',JSON.stringify(x),'w')}`);
 const epoch=Player.lastAugReset,p=launch('fixture-wff-travel-held.js',['Aevum',epoch]);expect(await advancePost(()=>!workerScripts.has(p.pid),10000)).toBe(true);expect(root().textFiles.get('Temp/travel-hold-control.txt' as TextFilePath)!.text).toBe('false');
 jest.setSystemTime(stamp+120001);const q=launch('fixture-wff-travel-held.js',['Aevum',epoch]);expect(await advancePost(()=>!workerScripts.has(q.pid),10000)).toBe(true);expect(Player.city).toBe('Aevum');expect(root().textFiles.get('Temp/travel-hold-control.txt' as TextFilePath)!.text).toBe('true');noErrors();
 console.log('NATIVE_TRAVEL_HOLD_GATE passed');
 }finally{killAll();jest.useRealTimers()}
},120000);

function startCoopDaemon(){
 return launch('daemon/daemon.js',['--post-nmi-ui-cooperative','--no-tail-windows','--initial-study-time',5,'--initial-hack-xp-time',0,'--disable-hacknet','--disable-stock-manipulation','--disable-script','/work-for-factions.js','--disable-script','/stocks/stockmaster.js','--disable-script','bladeburner/bladeburner.js','--disable-script','go.js','--disable-script','stats.js','--disable-script','spend-hacknet-hashes.js','--disable-script','/sleeve/sleeve.js','--disable-script','/gangs/gangs.js']);
}
test.each(['native-crime','native-bb-action'])('native cooperative daemon fresh startup preserves %s and city',async kind=>{
 const originalLog=RunningScript.prototype.log;const logs:string[]=[];
 try{
 await initPost({node:11,combat:120,work:kind==='native-crime'});
 if(kind==='native-bb-action'){await joinNativeBb();await startNativeTracking();}
 const work=Player.currentWork,action=Player.bladeburner?.action,city=Player.city;
 RunningScript.prototype.log=function(t){originalLog.call(this,t);if(this.filename==='daemon/daemon.js')logs.push(String(t));};
 const d=startCoopDaemon();expect(await advancePost(()=>logs.some(s=>s.includes('Skipping cooperative initial study')),45000)).toBe(true);
 await advancePost(()=>false,10000);expect(Player.currentWork).toBe(work);expect(Player.bladeburner?.action).toEqual(action);expect(Player.city).toBe(city);expect(workerScripts.has(d.pid)).toBe(true);
 noErrors();console.log('NATIVE_COOP_KICKSTART_GATE '+JSON.stringify({kind,city,work:work?.type,bb:action?.name,preserved:true}));
 }finally{RunningScript.prototype.log=originalLog;killAll();jest.useRealTimers()}
},120000);

test.each([false,true])('native cooperative idle startup actually studies, preserves user switch=%s',async manualSwitch=>{
 const originalLog=RunningScript.prototype.log;const logs:string[]=[];
 try{
 await initPost({node:11,combat:90,work:false});expect(Player.currentWork).toBeNull();
 RunningScript.prototype.log=function(t){originalLog.call(this,t);if(this.filename==='daemon/daemon.js')logs.push(String(t));};
 const d=startCoopDaemon();expect(await advancePost(()=>Player.currentWork?.type==='CLASS',45000)).toBe(true);
 expect(Player.city).toBe('Volhaven');expect(Player.focus).toBe(false);const classWork=Player.currentWork;
 let switched:any=null;
 if(manualSwitch){root().writeToScriptFile('fixture-manual-switch.js' as ScriptFilePath,'export async function main(ns){ns.singularity.commitCrime("Shoplift",false)}');launch('fixture-manual-switch.js');expect(await advancePost(()=>Player.currentWork?.type==='CRIME',5000)).toBe(true);switched=Player.currentWork;}
 expect(await advancePost(()=>logs.some(s=>s.includes('Skipping XP cycle')||s.includes('Running Hack XP-focused cycles'))||(!manualSwitch&&Player.currentWork===null),20000)).toBe(true);
 await advancePost(()=>false,10000);
 if(manualSwitch)expect(Player.currentWork).toBe(switched);else expect(Player.currentWork).toBeNull();
 expect(Player.currentWork).not.toBe(classWork);expect(workerScripts.has(d.pid)).toBe(true);noErrors();
 console.log('NATIVE_COOP_KICKSTART_GATE '+JSON.stringify({kind:'idle-study',manualSwitch,city:Player.city,finalWork:Player.currentWork?.type||null}));
 }finally{RunningScript.prototype.log=originalLog;killAll();jest.useRealTimers()}
},120000);

test.each([false,true])('native tagged WFF protects actual active BB without Simulacrum, permits both with=%s',async simulacrum=>{
 let obs:any;try{
 await initPost({node:11,combat:120,work:false});installMode();await joinNativeBb();
 if(simulacrum)Player.augmentations.push(new PlayerOwnedAugmentation(AugmentationName.BladesSimulacrum));
 await startNativeTracking();const nativeAction=Player.bladeburner!.action;
 const wf=launch('work-for-factions.js',['--post-nmi-ui-cooperative','--crime-focus','--fast-crimes-only','--no-tail-windows','--no-studying','--no-coding-contracts']);
 if(simulacrum){expect(await advancePost(()=>Player.currentWork!==null,45000)).toBe(true);expect(Player.bladeburner!.action).toEqual(nativeAction);}
 else{await advancePost(()=>false,25000);expect(Player.currentWork).toBeNull();expect(Player.bladeburner!.action).toEqual(nativeAction);}
 expect(workerScripts.has(wf.pid)).toBe(true);noErrors();obs=postObserve();postGate('wff-active-bb-simulacrum-'+simulacrum,obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test('native WFF atomic guard defers new work if actual BB action begins before call',async()=>{
 let obs:any;try{
 await initPost({node:11,combat:120,work:false});installMode();await joinNativeBb();await startNativeTracking();
 root().writeToScriptFile('fixture-wff-bb-work.js' as ScriptFilePath,`import {getNsDataThroughFile} from '/helpers.js';import {guardedWffWorkCommand} from '/Infil/post-install-policy.js';export async function main(ns){const result=await getNsDataThroughFile(ns,guardedWffWorkCommand("ns.singularity.commitCrime(ns.args[0],false)",ns.args[1]),'/Temp/wff-singularity-commitCrime-bb-safe.txt',[ns.args[0]]);ns.write('Temp/wff-bb-work-result.txt',JSON.stringify(result),'w')}`);
 const action=Player.bladeburner!.action,p=launch('fixture-wff-bb-work.js',['Shoplift',false]);expect(await advancePost(()=>!workerScripts.has(p.pid),10000)).toBe(true);
 expect(root().textFiles.get('Temp/wff-bb-work-result.txt' as TextFilePath)!.text).toBe('false');expect(Player.currentWork).toBeNull();expect(Player.bladeburner!.action).toEqual(action);
 obs=postObserve();postGate('atomic-wff-active-bb-work-guard',obs);
 }finally{obs?.restore();killAll();jest.useRealTimers()}
},120000);

test.each([true,false])('native backdoor worker completes current child then yields only when tagged=%s',async cooperative=>{
 try{
 await initPost({node:11,combat:120,work:false});
 Player.exp.hacking=100000;Player.updateSkillLevels();
 const first=GetServerOrThrow('n00dles'),second=GetServerOrThrow('foodnstuff');
 for(const s of [first,second]){s.hasAdminRights=true;s.backdoorInstalled=false;}
 const logs:string[]=[];const logOld=RunningScript.prototype.log;RunningScript.prototype.log=function(t){logOld.call(this,t);if(this.filename.includes('backdoor'))logs.push(String(t));}; const worker=launch('Tasks/backdoor-all-servers.js',cooperative?['--post-nmi-ui-cooperative']:[]);
 const child=()=>[...workerScripts.values()].find(w=>w.name.endsWith('backdoor-all-servers.js.backdoor-one.js'));
 if(!(await advancePost(()=>!!child(),20000))){RunningScript.prototype.log=logOld;throw Error(JSON.stringify({logs,errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message})),neighbors:root().serversOnNetwork,first,second}));}RunningScript.prototype.log=logOld;
 const initial=child()!,target=String(initial.scriptRef.args[0]),server=GetServerOrThrow(target);
 expect(server.backdoorInstalled).toBe(false);expect(Player.currentServer).toBe(target);
 const now=Date.now();root().writeToTextFile(postFile,JSON.stringify({version:1,phase:'closed',pid:999,epoch:Player.lastAugReset,nodeReset:Player.lastNodeReset,started:now-5000,ended:now,next:now+30000,until:now+85000,backdoorWaiting:true}));
 expect(workerScripts.has(initial.pid)).toBe(true);
 expect(await advancePost(()=>!workerScripts.has(worker.pid),120000)).toBe(true);
 expect(server.backdoorInstalled).toBe(true);expect(Player.currentServer).toBe('home');
 const remain=target==='n00dles'?second:first;
 const receipt=root().textFiles.get('Temp/post-nmi-backdoor-yield.txt' as TextFilePath)?.text;
 if(cooperative){expect(remain.backdoorInstalled).toBe(false);expect(receipt).toBeTruthy();
  // The actual next native batch resumes after the short hold, rather
  // than permanently starving remaining faction/backdoor targets.
  jest.setSystemTime(Date.now()+45001);const resumed=launch('Tasks/backdoor-all-servers.js',['--post-nmi-ui-cooperative']);expect(await advancePost(()=>!workerScripts.has(resumed.pid),120000)).toBe(true);
 }
 else expect(receipt||'').toBe('');
 expect(remain.backdoorInstalled).toBe(true);expect(Player.currentServer).toBe('home');noErrors();
 console.log('NATIVE_BACKDOOR_YIELD_GATE '+JSON.stringify({cooperative,target,remaining:remain.hostname,completed:true,resumed:true}));
 }finally{killAll();jest.useRealTimers()}
},150000);
