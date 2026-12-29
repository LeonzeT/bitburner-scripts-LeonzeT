// Corporation-only synthetic scenario harness. Actual native engine, actual production scripts; no other gameplay loops.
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
        const fill = scenario==="inputlock" ? [["Real Estate",.40],["AI Cores",.18],["Hardware",.12],["Water",.22],["Chemicals",.08]] : [["Real Estate",.45],["AI Cores",.35],["Hardware",.2]];
        for(const [name,frac] of fill as [string,number][]){
            const m=w.materials[name as any];m.stored=w.size*frac/MaterialInfo[name as any].size;m.quality=1;m.averagePrice=m.marketPrice;
        }
        div.updateWarehouseSizeUsed(w);
    }
    corp.funds=scenario==='inputlock'?5e9:-50e9;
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
const cases:[number,string][]=[[3,"fresh"],[5,"fresh"],[5,"seller"],[6,"fresh"],[9,"fresh"],[11,"fresh"],[11,"inputlock"]];
const selected=process.env.CORP_CASE?cases.filter(([n,s])=>process.env.CORP_CASE===n+"-"+s):cases;
test.each(selected)("native R1 BN%s %s",async(node,scenario)=>{
 let timer:any; const originalSet=workerScripts.set,oldConsole=console.error,consoleErrors:string[]=[];
 console.error=(...args:any[])=>{consoleErrors.push(args.map(String).join(" "));oldConsole(...args)};
 try{
  const {corp}=await init(node,scenario);
  const profile=JSON.parse(txt("/Temp/corp-policy.txt"));
  expect(profile.node).toBe(node);expect(Number(profile.live.CorporationValuation)).toBeGreaterThan(0);
  const horizon=Number(process.env.CORP_HORIZON||7200),start=Date.now(),rows:any[]=[],workers:any[]=[];
  let accepted:any=null,best=0,previousRound=corp.fundingRound,prev:any=null;
  const dense:any[]=[],logJournal:any[]=[],logTail=new Map<number,string>(),refillTrace:any[]=[];
  const traceRefill=process.env.CORP_REFILL_TRACE==='1';let priorOrders='';
  const flowTrace:any[]=[];const traceFlow=process.env.CORP_INPUT_FLOW==='1';
  const flowObserve=()=>{const d=corp.divisions.get('Agriculture');if(!d)return null;return {seconds:(Date.now()-start)/1000,phase:txt(ROOT_PHASE),state:corp.getNextState(),funds:corp.funds,cities:CITIES.flatMap(city=>{const w=d.warehouses[city as any];if(!w)return [];const m=w.materials;return [{city,size:w.size,used:w.sizeUsed,materials:['Water','Chemicals','Food','Plants'].map(n=>{const q=m[n as any];return [n,q.stored,q.buyAmount,q.desiredSellAmount,q.desiredSellPrice,q.actualSellAmount,q.productionAmount];})}]})};};
  const denseOn=process.env.CORP_DENSE==='1',journalOn=process.env.CORP_JOURNAL==='1';
  const observe=(w:any)=>workers.push({name:w.name,pid:w.pid,at:(Date.now()-start)/1000,args:w.scriptRef.args});
  workerScripts.set=function(pid,w){observe(w);return originalSet.call(this,pid,w)};
  const snap=()=>{const d=corp.divisions.get("Agriculture"), offer=corp.getInvestmentOffer();return {seconds:(Date.now()-start)/1000,phase:txt(ROOT_PHASE),offer:offer.funds,round:offer.round,funds:corp.funds,valuation:corp.valuation,revenue:corp.revenue,expenses:corp.expenses,divisions:[...corp.divisions.keys()],
   ...(d?{agri:CITIES.map(city=>d.warehouses[city as any]?snapshot(d,city):null),rp:d.researchPoints}:{}),rng:(globalThis as any).__runnerSeedControl.snapshot()}};
  const refillObserve=()=>{const d=corp.divisions.get('Agriculture');if(!d)return null;return {seconds:(Date.now()-start)/1000,phase:txt(ROOT_PHASE),state:corp.getNextState(),funds:corp.funds,offer:corp.getInvestmentOffer().funds,valuationBackedDebtCapacity:Math.max(0,435e9*Number(profile.live.CorporationValuation)-100e9),cities:CITIES.flatMap(city=>{const w=d.warehouses[city as any];if(!w)return [];return [{city,used:w.sizeUsed,size:w.size,materials:Object.fromEntries([...BOOST,'Water','Chemicals'].map(n=>{const m=w.materials[n as any];return [n,{stored:m.stored,buy:m.buyAmount,quote:m.marketPrice,average:m.averagePrice,sale:m.actualSellAmount}]}))}]})};};
  const boostOrders=(x:any)=>x.cities.flatMap((c:any)=>BOOST.map(n=>[c.city,n,c.materials[n].buy]));
  prev=snap();rows.push(prev);
  const initialFunds=corp.funds; let minFunds=initialFunds,minFundsAt=0;
  const observeFunds=()=>{if(corp.funds<minFunds){minFunds=corp.funds;minFundsAt=(Date.now()-start)/1000;}};
  timer=setInterval(()=>{
    const before={seconds:(Date.now()-start)/1000,offer:corp.getInvestmentOffer().funds,funds:corp.funds,round:corp.fundingRound};
    observeFunds();
    const traceBefore=traceRefill&&['1','2'].includes(txt(ROOT_PHASE))?refillObserve():null;
    const flowBefore=traceFlow&&['1','2'].includes(txt(ROOT_PHASE))&&['PURCHASE','PRODUCTION','SALE'].includes(corp.getNextState())?flowObserve():null;
    if(traceBefore){const sig=JSON.stringify(boostOrders(traceBefore));if(sig!==priorOrders){refillTrace.push({kind:"boost_order_change",...traceBefore});priorOrders=sig;}}
    Engine.updateGame(1);Player.lastUpdate=Date.now();if(GameCycleEvents.hasSubscribers())GameCycleEvents.emit();observeFunds();
    if(flowBefore&&flowBefore.state!==corp.getNextState())flowTrace.push({kind:flowBefore.state,before:flowBefore,after:flowObserve()});
    if(traceBefore?.state==="PURCHASE"&&corp.getNextState()!=="PURCHASE"){
      const after=refillObserve();
      if(after&&boostOrders(traceBefore).some((x:any)=>x[2]>0))refillTrace.push({kind:"actual_boost_purchase_pass",before:traceBefore,after});
    }
    const offer=corp.getInvestmentOffer();
    if(!accepted&&corp.fundingRound!==previousRound){accepted={prior:prev,observed:snap(),before};previousRound=corp.fundingRound;}
    else if(!accepted) {best=Math.max(best,offer.funds);prev={seconds:(Date.now()-start)/1000,offer:offer.funds,funds:corp.funds,round:corp.fundingRound};}
    if(denseOn||journalOn){
      const at=(Date.now()-start)/1000;
      if(denseOn&&(Date.now()-start)%1000===0) dense.push(snap());
      for(const w of workerScripts.values()){
        const ls=w.scriptRef.logs,old=logTail.get(w.pid),last=ls[ls.length-1];
        if(last&&last!==old){const i=old?ls.lastIndexOf(old):-1;for(const line of ls.slice(i+1))if(/Round 1 debug:|Round-1 route pressure relief|Round-1 route spend|Round-1 route waiting|Accepted Round 1|budgeted.*refill|refill.*budget|optional.*refill|input.*headroom|input.*relief|input.*lock|R1_JOINT_BOOST|R1_STRATEGY_ACTIVE/i.test(String(line)))logJournal.push({at,pid:w.pid,line});logTail.set(w.pid,last)}
      }
    }
  },200);
  const strategy=String(process.env.CORP_STRATEGY||'baseline');
  expect(['baseline','lean','infrastructure','balanced']).toContain(strategy);
  launch('corp/corp-round1.js',['--no-tail','--round1-strategy',strategy]);
  expect(workers.find(w=>w.name==='corp/corp-round1.js')?.args).toEqual(['--no-tail','--round1-strategy',strategy]);
  let handoffAt:number|null=null;
  for(let i=0;i<horizon;i+=10){
    await jest.advanceTimersByTimeAsync(10000);
    if(i%180===0)rows.push(snap());
    if(ErrorState.Errors.length||consoleErrors.length)break;
    if(accepted&&workers.some(w=>w.name==="corp/corp-setup.js")){handoffAt=(Date.now()-start)/1000;break;}
  }
  const last=snap(), logs=[...workerScripts.values()].map(w=>({name:w.name,logs:w.scriptRef.logs.slice(-20)}));
  const result={node,scenario,seed:Number(process.env.HACK_SEED||0),profile:profile.live.CorporationValuation,initialFunds,minFunds,minFundsAt,strategy,horizon,terminal:accepted&&handoffAt!==null?"accepted-and-handoff":ErrorState.Errors.length||consoleErrors.length?"error":accepted?"accepted-no-handoff":"censored",accepted,handoffAt,best,last,workers,logs,errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message})),consoleErrors};
  writeFileSync(resolve(process.env.CORP_RESULT_DIR!,node+"-"+scenario+".json"),JSON.stringify({result,rows,dense,logJournal,refillTrace,flowTrace}));
  console.log("CORP_R1_RESULT "+JSON.stringify({...result,last:{...last,agri:undefined},accepted:accepted?{...accepted,observed:{...accepted.observed,agri:undefined}}:null,logs:logs.map(x=>({name:x.name,logs:x.logs.slice(-4)}))}));
  expect(Player.corporation).toBe(corp);noErrors();expect(consoleErrors).toEqual([]);
  if(accepted){expect(accepted.observed.round).toBe(2);expect(accepted.observed.funds).toBeGreaterThanOrEqual(100e9-1);expect(handoffAt).not.toBeNull();}
  else expect((Date.now()-start)/1000).toBeGreaterThanOrEqual(horizon);
 }finally{workerScripts.set=originalSet;console.error=oldConsole;if(timer)clearInterval(timer);killAll();jest.useRealTimers()}
},900000);
