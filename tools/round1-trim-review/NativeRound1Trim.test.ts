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
    if(!c.createCorporation("TrimFixture",true))throw Error("actual fixture founding failed");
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
function txt(p:string){return root().textFiles.get(p as TextFilePath)?.text??""}
async function until(pred:()=>boolean,ms:number){for(let i=0;i<ms;i+=100){if(pred())return true;await jest.advanceTimersByTimeAsync(100);}return pred()}
async function init(){
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    await installWorkerClock();
    setupBasicTestingEnvironment();resetPidCounter();
    Player.sourceFiles.clear();for(const [n,l] of [[1,3],[3,3],[4,3],[5,1]])Player.sourceFiles.set(n,l);
    enterBitNode(true,Player.bitNodeN,5,getDefaultBitNodeOptions());
    Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
    Engine.Counters.autoSaveCounter=Number.MAX_SAFE_INTEGER;
    installRepo();root().maxRam=32768;
    root().writeToScriptFile("fixture-create.js" as ScriptFilePath,initScript);
    root().writeToScriptFile("fixture-infra.js" as ScriptFilePath,infraScript);
    // Invented test-only initial cash and setup budget. Native corporation
    // founding/industry/warehouses are real; no user save and no progression
    // victory claim. The actual recovery begins only AFTER debt is assigned.
    Player.money=400e9;launch("fixture-create.js");
    if(!await until(()=>txt("fixture-created.txt")==="yes",5000))throw Error("native founding failed "+JSON.stringify(ErrorState.Errors));
    const corp=Player.corporation!;corp.funds=1e15;launch("fixture-infra.js");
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
test("actual Round1 native recovery from a full synthetic boost warehouse and negative company cash",async()=>{
    let timer:any;const oldConsole=console.error,consoleErrors:string[]=[];
    console.error=(...args:any[])=>{consoleErrors.push(args.map(String).join(" "));oldConsole(...args)};
    try{
        const {corp,div}=await init();
        const initial=Object.fromEntries(CITIES.map(c=>[c,snapshot(div,c)]));
        expect(Object.values(initial).every((x:any)=>x.used/x.size>.99999&&x.water===0&&x.chem===0)).toBe(true);
        const observations:any[]=[],orders:any[]=[],sales:any[]=[],inputs:any[]=[],products:any[]=[],conflicts:any[]=[],stops:any[]=[];
        let previous={...initial};
        const start=Date.now();
        // Native engine game updates at its real 200 ms cycle, no financial
        // injection or warehouse manipulation after this point.
        timer=setInterval(()=>{
            Engine.updateGame(1);Player.lastUpdate=Date.now();
            if(GameCycleEvents.hasSubscribers())GameCycleEvents.emit();
            for(const city of CITIES){
                const row=snapshot(div,city),p=previous[city],at=(Date.now()-start)/1000;
                for(const n of BOOST){
                    const b=row.boost[n],old=p.boost[n],active=String(b.order)!=="0"&&String(b.order)!=="";
                    if(b.order!==old.order){orders.push({city,n,at,order:b.order,stored:b.stored,buy:b.buy});if(!active&&String(old.order).includes("MAX"))stops.push({city,n,at,stored:b.stored});}
                    if(b.stored<old.stored-1e-6)sales.push({city,n,at,before:old.stored,after:b.stored,actual:b.sale,order:b.order,usedBefore:p.used,usedAfter:row.used,funds:row.funds});
                    if(active&&b.buy>1e-9)conflicts.push({city,n,at,order:b.order,buy:b.buy});
                }
                if(row.water>p.water+1e-6||row.chem>p.chem+1e-6)inputs.push({city,at,water:row.water,chem:row.chem,funds:row.funds,used:row.used});
                if(row.foodProd>0||row.plantsProd>0||row.foodSell>0||row.plantsSell>0)products.push({city,at,foodProd:row.foodProd,plantsProd:row.plantsProd,foodSell:row.foodSell,plantsSell:row.plantsSell,revenue:row.revenue});
                previous[city]=row;
            }
        },200);
        const run=launch("corp/corp-round1.js",["--round1-only"]);
        let firstRecoveryStopAt:number|null=null;
        for(let i=0;i<600;i++){
            await jest.advanceTimersByTimeAsync(1000);
            if(i%20===19)observations.push({at:(Date.now()-start)/1000,funds:corp.funds,cities:CITIES.map(c=>({city:c,...snapshot(div,c)}))});
            if(!workerScripts.has(run.pid))break;
            if(ErrorState.Errors.length)break;
            const recovered=sales.some(s=>inputs.some(q=>q.city===s.city&&q.at>s.at)&&products.some(p=>p.city===s.city&&p.at>s.at&&(p.foodSell>0||p.plantsSell>0)));
            if(recovered&&stops.length>0&&i>=60&&firstRecoveryStopAt===null)firstRecoveryStopAt=i;
            if(firstRecoveryStopAt!==null&&i>=firstRecoveryStopAt+20)break;
        }
        const target=sales.find(s=>inputs.some(q=>q.city===s.city&&q.at>s.at)&&products.some(p=>p.city===s.city&&p.at>s.at&&(p.foodSell>0||p.plantsSell>0)));
        const final=Object.fromEntries(CITIES.map(c=>[c,snapshot(div,c)]));
        const logs=workerScripts.get(run.pid)?.scriptRef.logs.slice(-20)??[];
        console.log("ROUND1_NATIVE_RECOVERY "+JSON.stringify({initialFunds:-50e9,initial,final,elapsed:(Date.now()-start)/1000,orders:orders.slice(0,20),saleCount:sales.length,firstSales:sales.slice(0,12),firstInputAfterTrim:target&&inputs.find(q=>q.city===target.city&&q.at>target.at),firstProductSaleAfterTrim:target&&products.find(p=>p.city===target.city&&p.at>target.at&&(p.foodSell>0||p.plantsSell>0)),target,stopCount:stops.length,firstStops:stops.slice(0,8),conflicts:conflicts.slice(0,10),round:corp.fundingRound,funds:corp.funds,logs,consoleErrors,errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))}));
        expect(orders.some(x=>String(x.order).includes("MAX*(INV-")&&x.buy===0)).toBe(true);
        expect(sales.some(x=>x.actual>0&&x.usedAfter<x.usedBefore)).toBe(true);
        expect(target).toBeDefined();expect(conflicts).toEqual([]);expect(stops.length).toBeGreaterThan(0);
        expect(firstRecoveryStopAt).not.toBeNull();
        expect((Date.now()-start)/1000).toBeGreaterThanOrEqual(firstRecoveryStopAt!+20);
        // Observe two further native SALE cycles after the first stop. Every
        // actual boost sale must have a live bounded formula and retain its floor.
        for(const x of sales){const order=String(x.order);expect(order.startsWith("MAX*(INV-")).toBe(true);const floor=Number(order.split("INV-")[1].split(")")[0]);expect(x.after).toBeGreaterThanOrEqual(floor-1e-6);}
        expect(corp.fundingRound).toBe(0);expect(corp.funds).toBeLessThan(0);
        noErrors();expect(consoleErrors).toEqual([]);
    }finally{console.error=oldConsole;if(timer)clearInterval(timer);killAll();jest.useRealTimers()}
},90000);
test("native SALE formula respects floor across repeated batched cycles and zero inventory",async()=>{
    try{
        const {corp,div}=await init();
        const city="Sector-12",w=div.warehouses[city]!,m=w.materials["Hardware"];
        // Separate native engine sale-state fixture. Synthetic high quality
        // makes demand nonbinding so the exact floor can be asserted.
        m.stored=1000;m.quality=100000;
        div.updateWarehouseSizeUsed(w);
        root().writeToScriptFile("fixture-order.js" as ScriptFilePath,`
            export async function main(ns){ns.corporation.buyMaterial("Agriculture","Sector-12","Hardware",0);ns.corporation.sellMaterial("Agriculture","Sector-12","Hardware","MAX*(INV-900)/(INV+0.000000001)","MP");ns.write("fixture-order.txt","yes","w")}
        `);
        launch("fixture-order.js");expect(await until(()=>txt("fixture-order.txt")==="yes",5000)).toBe(true);
        const office=div.offices[city]!;
        const before=m.stored,revenue=div.processSaleState(3,m,corp,office,w),after=m.stored;
        const secondRevenue=div.processSaleState(4,m,corp,office,w),second=m.stored;
        m.stored=0;const zeroRevenue=div.processSaleState(2,m,corp,office,w),zero=m.stored;
        console.log("ROUND1_NATIVE_FLOOR "+JSON.stringify({before,after,second,zero,revenue,secondRevenue,zeroRevenue,order:m.desiredSellAmount,actual:m.actualSellAmount}));
        expect(before).toBe(1000);expect(after).toBeGreaterThanOrEqual(900-1e-6);expect(after).toBeLessThan(900.001);
        expect(second).toBeGreaterThanOrEqual(900-1e-6);expect(second).toBeLessThanOrEqual(after);
        expect(revenue).toBeGreaterThan(0);expect(zero).toBe(0);expect(zeroRevenue).toBe(0);noErrors()
    }finally{killAll();jest.useRealTimers()}
},30000);
