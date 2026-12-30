// Corporation-only native multi-stage harness. Independent case process; no other gameplay loops.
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
import { Engine } from "../../src/engine";
import { GameCycleEvents } from "../../src/GameCycleEvents";
import { MaterialInfo } from "../../src/Corporation/MaterialInfo";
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

const CITIES=["Aevum","Chongqing","Sector-12","New Tokyo","Ishima","Volhaven"];
const BOOST=["Real Estate","AI Cores","Hardware"];
const ROOT_PHASE="corp-setup-phase.txt" as TextFilePath;
const initScript=`
export async function main(ns){
    const c=ns.corporation;
    const seed=Number(ns.args[0])===3;
    if(!c.createCorporation("CorpBenchFixture",!seed))throw Error("actual fixture founding failed");
    const r=ns.getResetInfo();ns.write("/Temp/corp-policy.txt",JSON.stringify({node:r.currentNode,reset:r.lastNodeReset,live:ns.getBitNodeMultipliers(),level:1}),"w");
    ns.write("fixture-created.txt","yes","w");
}
`;
const infraScript=`
export async function main(ns){
 const c=ns.corporation,div="Agriculture";
 for(const name of ["Office API","Warehouse API"])if(!c.hasUnlock(name))c.purchaseUnlock(name);
 c.expandIndustry("Agriculture",div);
 for(const city of ["Aevum","Chongqing","Sector-12","New Tokyo","Ishima","Volhaven"]){
    if(!c.getDivision(div).cities.includes(city))c.expandCity(div,city);
    if(!c.hasWarehouse(div,city))c.purchaseWarehouse(div,city);
    const need=6-c.getWarehouse(div,city).level;
    if(need>0)c.upgradeWarehouse(div,city,need);
    const n=4-c.getOffice(div,city).size;
    if(n>0)c.upgradeOfficeSize(div,city,n);
    while(c.getOffice(div,city).numEmployees<4)c.hireEmployee(div,city);
    for(const job of ["Operations","Engineer","Business","Management","Research & Development","Intern"])c.setJobAssignment(div,city,job,0);
    for(const job of ["Operations","Engineer","Business","Management"])c.setJobAssignment(div,city,job,1);
 }
 while(c.getUpgradeLevel("Smart Storage")<4)c.levelUpgrade("Smart Storage");
 while(c.getHireAdVertCount(div)<5)c.hireAdVert(div);
 while(c.getUpgradeLevel("ABC SalesBots")<4)c.levelUpgrade("ABC SalesBots");
 ns.write("fixture-infra.txt","yes","w");
}
`;
const root=()=>Player.getHomeComputer();
function txt(p:string){return root().textFiles.get(p.replace(/^\//,"") as TextFilePath)?.text??""}
async function until(pred:()=>boolean,ms:number){for(let i=0;i<ms;i+=100){if(pred())return true;await jest.advanceTimersByTimeAsync(100);}return pred()}
async function init(node:number,scenario:string){
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    (globalThis as any).__runnerSeedControl.reset(12345678+Number(process.env.HACK_SEED||0));
    await installWorkerClock();
    setupBasicTestingEnvironment();resetPidCounter();
    Player.sourceFiles.clear();for(const [n,l] of [[1,3],[3,3],[4,3],[5,1]])Player.sourceFiles.set(n,l);
    enterBitNode(true,Player.bitNodeN,node,getDefaultBitNodeOptions());
    Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
    Engine.Counters.autoSaveCounter=Number.MAX_SAFE_INTEGER;
    installRepo();root().maxRam=32768;
    root().writeToScriptFile("fixture-create.js" as ScriptFilePath,initScript);
    root().writeToScriptFile("fixture-infra.js" as ScriptFilePath,infraScript);
    // Invented test-only initial cash and setup budget. Native corporation
    // founding/industry/warehouses are real; no user save and no progression
    // victory claim. The actual recovery begins only AFTER debt is assigned.
    Player.money=400e9;launch("fixture-create.js",[node]);
    if(!await until(()=>txt("fixture-created.txt")==="yes",5000))throw Error("native founding failed "+JSON.stringify(ErrorState.Errors));
    const corp=Player.corporation!;
    if(scenario==="fresh")return {corp,div:null};
    corp.funds=1e15;launch("fixture-infra.js");
    if(!await until(()=>txt("fixture-infra.txt")==="yes",10000))throw Error("native infra failed "+JSON.stringify(ErrorState.Errors));
    const div=corp.divisions.get("Agriculture")!;div.researchPoints=55;
    for(const city of CITIES){
        const w=div.warehouses[city as any]!;
        for(const [name,frac] of [["Real Estate",.45],["AI Cores",.35],["Hardware",.2]] as [string,number][]){
            const m=w.materials[name as any];m.stored=w.size*frac/MaterialInfo[name as any].size;m.quality=1;m.averagePrice=m.marketPrice;
        }
        div.updateWarehouseSizeUsed(w);
    }
    corp.funds=-50e9;
    // Establish the synthetic balance-sheet baseline using actual native
    // asset calculation; no fictitious first-cycle asset injection/offer spike.
    corp.updateTotalAssets();corp.updateTotalAssets();
    root().writeToTextFile(ROOT_PHASE,"2");
    return {corp,div};
}
function snapshot(div:any,city:string){
    const w=div.warehouses[city],m=w.materials;
    return {size:w.size,used:w.sizeUsed,boost:Object.fromEntries(BOOST.map(n=>[n,{stored:m[n].stored,order:m[n].desiredSellAmount,price:m[n].desiredSellPrice,buy:m[n].buyAmount,sale:m[n].actualSellAmount}])),
        water:m.Water.stored,chem:m.Chemicals.stored,food:m.Food.stored,plants:m.Plants.stored,
        foodProd:m.Food.productionAmount,plantsProd:m.Plants.productionAmount,foodSell:m.Food.actualSellAmount,plantsSell:m.Plants.actualSellAmount,
        funds:Player.corporation!.funds,round:Player.corporation!.fundingRound,revenue:div.lastCycleRevenue,expenses:div.lastCycleExpenses};
}
function noErrors(){expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))).toEqual([])}
// Bind the host monotonic clock before Jest installs fake game time.
const hostHrtime=process.hrtime.bigint.bind(process.hrtime);
const cases:[number,string][]=[[3,"fresh"],[5,"fresh"],[5,"seller"],[6,"fresh"],[9,"fresh"],[10,"fresh"],[11,"fresh"]];
const selected=cases.filter(([n,s])=>process.env.CORP_CASE===n+"-"+s);
if(selected.length!==1)throw Error("One independent CORP_CASE required per process");
test.each(selected)("native staged corporation BN%s %s",async(node,scenario)=>{
 let timer:any; const originalSet=workerScripts.set,oldConsole=console.error,consoleErrors:string[]=[];
 console.error=(...args:any[])=>{consoleErrors.push(args.map(String).join(" "));oldConsole(...args)};
 let restoreGain:(()=>void)|undefined;
 const oldLog=RunningScript.prototype.log;
 const dividendReceipts:any[]=[];
 try{
  const {corp}=await init(node,scenario);
  const profile=JSON.parse(txt("/Temp/corp-policy.txt"));
  expect(profile.node).toBe(node);expect(Number(profile.live.CorporationValuation)).toBeGreaterThan(0);
  const horizon=Number(process.env.CORP_HORIZON||7200), goal=process.env.CORP_GOAL||"round1",start=Date.now(),hostStart=hostHrtime(), rows:any[]=[],workers:any[]=[],events:any[]=[],logJournal:any[]=[],cashEvents:any[]=[];
  expect(["round1","round2","round3","ipo"].includes(goal)).toBe(true);
  const goalRound=goal==="ipo"?null:Number(goal.slice(5));
  const ledger=()=>Number((Player as any).moneySourceA?.corporation??0);
  const at=()=> (Date.now()-start)/1000;
  const dividendMilestones:Record<string,number|null>={first:null,billion:null,tenBillion:null};
  let previous:any=null, bestByRound:Record<string,number>={}, firstPublic:number|null=null, dividendEvents=0,dividendTotal=0, lastLedger=ledger(), dividendOther=0, endReason="censored";
  RunningScript.prototype.log=function(line){oldLog.call(this,line);const s=String(line);if(s.includes('PUBLIC_DIVIDEND_POLICY '))dividendReceipts.push({at:at(),filename:this.filename,line:s,nativeRate:corp.dividendRate,nativeIssued:corp.issuedShares,nativeShares:corp.numShares,nativeTotal:corp.totalShares,nativeFunds:corp.funds});};
  const stage=(includeRng=true)=>({seconds:at(),phase:txt(ROOT_PHASE),round:corp.fundingRound,public:corp.public,funds:corp.funds,revenue:corp.revenue,expenses:corp.expenses,valuation:corp.valuation,offer:corp.getInvestmentOffer(),shares:corp.numShares,investorShares:corp.investorShares,issuedShares:corp.issuedShares,totalShares:corp.totalShares,dividendRate:corp.dividendRate,ledger:ledger(),...(includeRng?{rng:(globalThis as any).__runnerSeedControl.snapshot()}:{})});
  const spend:Record<string,{credit:number,debit:number,events:number}>={};
  // Native accounting observer: calls original gainFunds unchanged, records actual applied amount.
  // Never supplies funds or changes return value. Separate exact R1 parity gate required before use.
  const originalGain=corp.gainFunds;
  corp.gainFunds=function(...args:Parameters<typeof originalGain>){const before=this.funds;const ret=originalGain.apply(this,args);const delta=this.funds-before;const source=String(args[1]), rec=spend[source]??={credit:0,debit:0,events:0};rec.events++;if(delta>=0)rec.credit+=delta;else rec.debit-=delta;
   if(source==="private equity"||source==="dividends"||Math.abs(delta)>=1e9)cashEvents.push({at:at(),source,round:this.fundingRound,before,after:this.funds,delta,requested:args[0]});
   return ret;};
  restoreGain=()=>{corp.gainFunds=originalGain;};
  const observe=(w:any)=>workers.push({name:w.name,pid:w.pid,at:at(),args:w.scriptRef.args});
  const optOut=process.env.CORP_HARVEST_OPTOUT==='1';
  const explicitIncome=process.env.CORP_HARVEST_INCOME==='1';
  // Test-only actual entry argument selection, before native worker begins.
  // No changes to native corporation state, clock, worker schedule or policy source.
  workerScripts.set=function(pid,w){if(w.name==='corp/corp-autopilot.js'){for(const a of [w.scriptRef.args,w.vars!.args]){if(optOut&&!a.includes('--legacy-dividends'))a.push('--legacy-dividends');if(explicitIncome&&!a.includes('--income-mode'))a.push('--income-mode');}}observe(w);return originalSet.call(this,pid,w)};
  const publicEconomic=()=>{if(!corp.public)return null;try{const dash=JSON.parse(txt('Temp/dashboard-corp.txt'));return {mode:dash.economicMode,at:dash._ts};}catch{return null;}};
  const snap=()=>({...stage(),publicEconomic:publicEconomic(),nativeDividendTotal:dividendTotal,nativeDividendEvents:dividendEvents,assets:corp.totalAssets,maxDivisions:corp.maxDivisions,unlocks:[...corp.unlocks],upgrades:Object.fromEntries(Object.entries(corp.upgrades).map(([k,v])=>[k,v.level])),spend:JSON.parse(JSON.stringify(spend)),
    divisions:[...corp.divisions.values()].map(d=>({name:d.name,industry:d.industry,rp:d.researchPoints,research:[...d.researched],ads:d.numAdVerts,awareness:d.awareness,popularity:d.popularity,productionMult:d.productionMult,revenue:d.lastCycleRevenue,expenses:d.lastCycleExpenses,
      cities:CITIES.map(city=>{const w=d.warehouses[city as any],o=d.offices[city as any];return {city,warehouse:w?{size:w.size,used:w.sizeUsed,level:w.level,materials:Object.entries(w.materials).map(([name,m]:any)=>({name,stored:m.stored,prod:m.productionAmount,sale:m.actualSellAmount,buy:m.buyAmount,order:m.desiredSellAmount,price:m.desiredSellPrice,quality:m.quality,marketPrice:m.marketPrice,exports:JSON.parse(JSON.stringify(m.exports??[])),imports:m.importAmount}))}:null,office:o?{size:o.size,num:o.numEmployees,jobs:{...o.employeeJobs},energy:o.avgEnergy,morale:o.avgMorale}:null}}),
      products:[...d.products.values()].map(p=>({name:p.name,finished:p.finished,progress:p.developmentProgress,design:p.designInvestment,advertising:p.advertisingInvestment,rating:p.rating,demand:p.demand,competition:p.competition,ta1:p.marketTa1,ta2:p.marketTa2,cityData:JSON.parse(JSON.stringify(p.cityData))}))}))});
  previous=stage();rows.push(snap());let lastLog=new Map<number,string>();
  timer=setInterval(()=>{
    const before=stage(false),beforeLedger=ledger();
    if(beforeLedger!==lastLedger)dividendOther+=beforeLedger-lastLedger;
    Engine.updateGame(1);Player.lastUpdate=Date.now();if(GameCycleEvents.hasSubscribers())GameCycleEvents.emit();
    const after=stage(false), d=after.ledger-beforeLedger;
    if(d>0){dividendEvents++;dividendTotal+=d;if(dividendMilestones.first===null)dividendMilestones.first=after.seconds;if(dividendTotal>=1e9&&dividendMilestones.billion===null)dividendMilestones.billion=after.seconds;if(dividendTotal>=1e10&&dividendMilestones.tenBillion===null)dividendMilestones.tenBillion=after.seconds;}
    lastLedger=after.ledger;
    if(previous.round!==after.round||previous.public!==after.public||previous.dividendRate!==after.dividendRate){events.push({previous,current:after});if(after.public&&firstPublic===null)firstPublic=after.seconds;}
    bestByRound[after.round]=Math.max(bestByRound[after.round]??0,after.offer.funds);
    previous=after;
    if(process.env.CORP_JOURNAL!=="0")for(const w of workerScripts.values()){
      const ls=w.scriptRef.logs,old=lastLog.get(w.pid),last=ls[ls.length-1];
      if(last&&last!==old){const i=old?ls.lastIndexOf(old):-1;for(const line of ls.slice(i+1))if(/Round [1234] (offer|debug|scaling)|Round-1 route|Accepted Round|Phase [345678]|INFO:.*(product|research|launch|upgrade|waiting|hold|export|warehouse|office|investment|public|dividend)|R2_SWEEP_ACTIVE/i.test(String(line)))logJournal.push({at:at(),pid:w.pid,name:w.name,line});lastLog.set(w.pid,last)}
    }
  },200);
  const sweepProfile=String(process.env.CORP_R2_PROFILE||'baseline');
  const mode=String(process.env.CORP_CONFIG_MODE||'array'), restart=process.env.CORP_ADAPTIVE_RESTART==='1';
  const baseConfig=[["corp-mode","self"],["disable-auto-destroy-bn",true],["no-tail-windows",true]];
  const policyValue=sweepProfile==='none'?'off':'adaptive';
  const configValue=mode==='dict'?Object.fromEntries([...baseConfig,["corp-r2-policy",policyValue]]):[...baseConfig,["corp-r2-policy",policyValue]];
  const configBytes=JSON.stringify(configValue);
  root().writeToTextFile(CONFIG,configBytes);
  // A stale research-only file must not drive production selection.
  root().writeToTextFile('Temp/r2-sweep-profile.txt' as TextFilePath,'price-fast');
  const dividendProfile=String(process.env.CORP_DIVIDEND_PROFILE||'control');
  root().writeToTextFile('Temp/corp-dividend-profile.txt' as TextFilePath,dividendProfile);
  const ramReceipt=Object.fromEntries(['corp/corp-round2-wait.js','corp/corp-price-worker.js','corp/corp-price-worker-adaptive.js'].map(name=>[name,root().scripts.get(name as ScriptFilePath)?.getRamUsage(root().scripts)]));
  const restartReceipts:any[]=[];let restartedAt:number|null=null, offAt:number|null=null;
  launch("corp/corp-round1.js",["--no-tail"]);
  for(let i=0;i<horizon;i+=10){
    await jest.advanceTimersByTimeAsync(10000);
    if(i%180===0||at()%3600===0)rows.push(snap());
    if(restart){
      const worker=[...workerScripts.values()].find(w=>w.name==='corp/corp-round2-wait.js');
      if(worker&&restartedAt===null&&logJournal.some(e=>e.pid===worker.pid&&e.line.includes('R2_SWEEP_ACTIVE '))){
         const args=worker.scriptRef.args,oldPid=worker.pid;killWorkerScript(worker);
         expect(txt(CONFIG)).toBe(configBytes);expect(Player.corporation).toBe(corp);expect(corp.fundingRound).toBe(1);
         const next=launch('corp/corp-round2-wait.js',args);
         restartedAt=at();restartReceipts.push({kind:'adaptive',oldPid,newPid:next.pid,at:at(),round:corp.fundingRound,config:txt(CONFIG)});
      }else if(worker&&restartedAt!==null&&offAt===null&&at()>=restartedAt+60&&logJournal.some(e=>e.pid===worker.pid&&e.line.includes('R2_SWEEP_ACTIVE '))){
         const args=worker.scriptRef.args,oldPid=worker.pid;killWorkerScript(worker);
         const offConfig=JSON.stringify([...baseConfig,["corp-r2-policy","off"]]);root().writeToTextFile(CONFIG,offConfig);
         expect(Player.corporation).toBe(corp);expect(corp.fundingRound).toBe(1);
         const next=launch('corp/corp-round2-wait.js',args);
         offAt=at();restartReceipts.push({kind:'off',oldPid,newPid:next.pid,at:at(),round:corp.fundingRound,config:txt(CONFIG)});
      }else if(offAt!==null&&at()>=offAt+60){
         expect(Player.corporation).toBe(corp);expect(corp.fundingRound).toBe(1);endReason='restart-observed';break;
      }
    }
    if(ErrorState.Errors.length||consoleErrors.length){endReason="error";break}
    if(goalRound!==null&&corp.fundingRound>=goalRound){
      const worker=goalRound===1?"corp/corp-round2-buildout.js":goalRound===2?"corp/corp-round3.js":"corp/corp-autopilot.js";
      if(workers.some(w=>w.name===worker&&w.at>=(events.find(e=>e.current.round>=goalRound)?.previous.seconds??0))){endReason="accepted-and-handoff";break}
    }
    if(at()>=horizon&&firstPublic!==null){endReason='fixed-horizon-public';break}
  }
  const last=snap(),result={node,scenario,seed:Number(process.env.HACK_SEED||0),goal,horizon,sweepProfile,dividendProfile,optOut,explicitIncome,dividendReceipts,dividendMilestones,ramReceipt,restartReceipts,configBytes,finalConfig:txt(CONFIG),firstPublic,profile:profile.live,terminal:endReason,last:stage(),hostSeconds:Number(hostHrtime()-hostStart)/1e9,bestByRound,events,cashEvents,spend,workers,dividendEvents,dividendTotal,dividendOther,errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message})),consoleErrors};
  writeFileSync(resolve(process.env.CORP_RESULT_DIR!,node+"-"+scenario+".json"),JSON.stringify({result,rows,last,logJournal}));
  console.log("CORP_STAGE_RESULT "+JSON.stringify({...result,cashEvents:cashEvents.filter(x=>x.source==="private equity"),workers:workers.filter(x=>/corp-round|corp-setup|corp-autopilot/.test(x.name)),last:result.last}));
  expect(Player.corporation).toBe(corp);noErrors();expect(consoleErrors).toEqual([]);
  if(endReason==="accepted-and-handoff")expect(cashEvents.filter(x=>x.source==="private equity").length).toBeGreaterThanOrEqual(goalRound!);
  else if(endReason==="public-dividends-observed")expect(dividendTotal).toBeGreaterThan(0);
  else if(endReason==='restart-observed')expect(restartReceipts).toHaveLength(2);
  else expect(at()).toBeGreaterThanOrEqual(horizon);
 }finally{if(restoreGain)restoreGain();workerScripts.set=originalSet;RunningScript.prototype.log=oldLog;console.error=oldConsole;if(timer)clearInterval(timer);killAll();jest.useRealTimers()}
},1500000);
