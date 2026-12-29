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

const STOCK="/stocks/stockmaster.js".replace(/^\//,"");
const REQ="/Temp/corp-liquidity.txt";
const seedScript=`
export async function main(ns){
    if(!ns.stock.hasWseAccount()&&!ns.stock.purchaseWseAccount())throw Error('WSE');
    if(!ns.stock.hasTixApiAccess()&&!ns.stock.purchaseTixApi())throw Error('TIX');
    const before=ns.getServerMoneyAvailable('home'),rows=[];
    for(const sym of ns.stock.getSymbols()){
        const money=ns.getServerMoneyAvailable('home');
        if(money<=65e9)break;
        const side=ns.args[0]==='short'?'S':'L';
        let lo=0,hi=ns.stock.getMaxShares(sym);
        while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(ns.stock.getPurchaseCost(sym,mid,side)<=money-65e9)lo=mid;else hi=mid-1}
        if(!lo)continue;
        const price=side==='L'?ns.stock.buyStock(sym,lo):ns.stock.buyShort(sym,lo);
        if(!price)throw Error('seed purchase '+sym);
        rows.push({sym,side,shares:lo,price,gain:ns.stock.getSaleGain(sym,lo,side)});
    }
    const after=ns.getServerMoneyAvailable('home');
    ns.write('/Temp/seed-receipt.txt',JSON.stringify({before,after,rows}),'w');
}
`;
const ownerScript='export async function main(ns){while(true)await ns.sleep(1000)}';
function txt(name:string){return Player.getHomeComputer().textFiles.get(name.replace(/^\//,"") as TextFilePath)?.text ||
Player.getHomeComputer().textFiles.get(name as TextFilePath)?.text || ""}
async function until(pred:()=>boolean,ms:number){for(let i=0;i<ms;i+=100){if(pred())return true;await jest.advanceTimersByTimeAsync(100);}return pred()}
async function init(wallet=400e9){
    jest.useFakeTimers({now:Date.UTC(2026,0,1)});
    await installWorkerClock();
    setupBasicTestingEnvironment();resetPidCounter();
    Player.sourceFiles.clear();for(const [n,l] of [[1,3],[3,3],[4,3],[5,1],[8,2]])Player.sourceFiles.set(n,l);
    enterBitNode(true,Player.bitNodeN,5,getDefaultBitNodeOptions());
    Settings.AutosaveInterval=0;Settings.SuppressAutosaveDisabledWarnings=true;
    installRepo();const home=Player.getHomeComputer();home.maxRam=32768;
    home.writeToScriptFile("fixture-seed.js" as ScriptFilePath,seedScript);
    home.writeToScriptFile("fixture-owner.js" as ScriptFilePath,ownerScript);
    // Invented synthetic wallet solely to open native stock positions; not a save,
    // a gameplay result, or a mid-run cash gift.
    Player.money=wallet;
    if(!isStockMarketInitialized())initStockMarket();
    initSymbolToStockMap();
    console.log("CORP_SEED_INIT "+JSON.stringify({node:Player.bitNodeN,money:Player.money,initialized:isStockMarketInitialized()}));
}
async function seedNative(side:string){
    const launchInfo=launch("fixture-seed.js",[side]);
    const seeded=await until(()=>!!txt("/Temp/seed-receipt.txt"),5000);
    if(!seeded)throw Error("Native seed fixture did not produce receipt "+JSON.stringify({launchInfo,side,money:Player.money,files:[...Player.getHomeComputer().textFiles.keys()],errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message})),workers:[...workerScripts.values()].map(w=>({name:w.name,logs:w.scriptRef.logs}))}));
    return JSON.parse(txt("/Temp/seed-receipt.txt"));
}
function noErrors(){expect(ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message}))).toEqual([])}
function stockArgs(pilot:boolean){return ["--disableHud","--reserve",0,"--buy-4s-budget",0,"--pre-4s-min-tick-history",999,...(pilot?["--corp-liquidity-pilot"]:[])]}
test.each(["long","short"])("native synthetic BN5 stock sale and actual autopilot corporation founding: %s",async side=>{
    try {
        await init();
        const seed=await seedNative(side);expect(seed.after).toBeLessThan(158e9);
        expect(seed.rows.reduce((s:number,p:any)=>s+p.gain,seed.after)).toBeGreaterThan(170e9);
        const saleLogs:any[]=[], allLogs:any[]=[]; const original=RunningScript.prototype.log;
        RunningScript.prototype.log=function(t){original.call(this,t);const line=String(t);
            if(line.includes("CORP_LIQUIDITY_SALE "))saleLogs.push(JSON.parse(line.slice(line.indexOf("CORP_LIQUIDITY_SALE ")+20)));
            if(/Funding changed|Creating|Could not create|ERROR/.test(line))allLogs.push({file:this.filename,line});
        };
        try{
            const stock=launch(STOCK,stockArgs(true));
            const ap=launch("autopilot.js",["--corp-mode","self","--corp-liquidity-pilot","--disable-casino","--disable-auto-destroy-bn","--disable-hacknet","--no-tail-windows"]);
            let req:any=null,afterSale:any=null;
            const done=await until(()=>{
                const raw=txt(REQ);if(raw){const r=JSON.parse(raw);if(r.state==="active")req=r}
                if(saleLogs.length)afterSale=saleLogs[saleLogs.length-1];
                return !!Player.corporation;
            },45000);
            console.log("CORP_NATIVE_FIXTURE "+JSON.stringify({side,done,seed,stock,ap,req,afterSale,saleLogs,plan:txt('/Temp/corp-funding.txt'),wallet:Player.money,corp:!!Player.corporation,remaining:txt(REQ),allLogs,errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message})),workers:[...workerScripts.values()].map(w=>({name:w.name,logs:w.scriptRef.logs.slice(-5)}))}));
            expect(done).toBe(true);expect(req).not.toBeNull();expect(req.floor).toBeGreaterThanOrEqual(158e9);
            expect(saleLogs.length).toBeGreaterThan(0);
            expect(saleLogs.every(x=>x.after-x.before===x.expected || Math.abs((x.after-x.before)-x.expected)<0.01)).toBe(true);
            expect(saleLogs.some(x=>x.shares<x.owned)).toBe(true);
            expect(afterSale.after).toBeGreaterThanOrEqual(req.floor);
            expect(Player.money).toBeGreaterThanOrEqual(req.protectedCash-1e7);
            expect(txt(REQ)).toBe("");noErrors();
        }finally{RunningScript.prototype.log=original}
    } finally {killAll();jest.useRealTimers()}
},90000);
test("corp off stock-only entrypoint does not liquidate for a fabricated stale request",async()=>{
    try{
        await init();await seedNative("long");
        const before=Player.money;
        const stock=launch(STOCK,stockArgs(false));
        Player.getHomeComputer().writeToTextFile(REQ.replace(/^\//,"") as TextFilePath,JSON.stringify({version:1,mode:"self",owner:999999,stockPid:stock.pid,node:5,aug:Player.lastAugReset,nodeReset:Player.lastNodeReset,now:Date.now(),protectedCash:8e9,floor:158e9,needed:64,state:"active"}));
        await jest.advanceTimersByTimeAsync(5000);
        console.log("CORP_OFF_NATIVE "+JSON.stringify({before,after:Player.money,stock,logs:workerScripts.get(stock.pid)?.scriptRef.logs.slice(-8)}));
        expect(Player.money).toBe(before);expect(!!Player.corporation).toBe(false);noErrors()
    }finally{killAll();jest.useRealTimers()}
},30000);

test("native guarded helper rejects inactive leases and prevents floor-breaking spending",async()=>{
    try{
        await init();await seedNative("long");
        const home=Player.getHomeComputer();
        const owner=launch("fixture-owner.js");
        home.writeToScriptFile("fixture-guards.js" as ScriptFilePath,`
            import {getNsDataThroughFile} from '/helpers.js';
            import {liquidationCommand,guardedBuyCommand,guardedAccessCommand,noLeaseCommand} from '/corp/liquidity.js';
            export async function main(ns){
                const epoch=ns.getResetInfo(),r={version:1,mode:'self',owner:ns.args[0],stockPid:ns.pid,node:epoch.currentNode,
                    aug:epoch.lastAugReset,nodeReset:epoch.lastNodeReset,now:Date.now(),protectedCash:8e9,floor:158e9,needed:64,state:'active'};
                const rows=[];
                for(const [kind,change] of [['hold',{state:'hold'}],['expired',{now:r.now-16000}],['wrongEpoch',{aug:r.aug-1}],['dead',{owner:999999}],['wrongStock',{stockPid:999999}],['ram',{needed:1e9}]]){
                    ns.write('/Temp/corp-liquidity.txt',JSON.stringify({...r,...change}),'w');
                    const before=ns.getServerMoneyAvailable('home'),result=await getNsDataThroughFile(ns,liquidationCommand(),'/Temp/fixture-guard-sale.txt',[ns.pid,'[]']);
                    rows.push({kind,before,after:ns.getServerMoneyAvailable('home'),result});
                }
                ns.write('/Temp/corp-liquidity.txt',JSON.stringify({...r,now:Date.now()}),'w');
                const sym=ns.stock.getSymbols()[0],before=ns.getServerMoneyAvailable('home');
                const buy=await getNsDataThroughFile(ns,guardedBuyCommand('buyStock'),'/Temp/fixture-guard-buy.txt',[sym,1]);
                const access=await getNsDataThroughFile(ns,guardedAccessCommand('purchase4SMarketData'),'/Temp/fixture-guard-access.txt',[1e9]);
                const noLease=await getNsDataThroughFile(ns,noLeaseCommand('buyStock'),'/Temp/fixture-no-lease.txt',[sym,1,JSON.stringify(epoch)]);
                rows.push({kind:'spend',before,after:ns.getServerMoneyAvailable('home'),buy,access,noLease});
                ns.write('/Temp/fixture-guard-receipt.txt',JSON.stringify(rows),'w');
            }
        `);
        launch("fixture-guards.js",[owner.pid]);
        const ok=await until(()=>!!txt('/Temp/fixture-guard-receipt.txt'),10000);
        if(!ok)throw Error("guard fixture failed "+JSON.stringify({errors:ErrorState.Errors.map(x=>({script:x.scriptName,message:x.message})),workers:[...workerScripts.values()].map(w=>({name:w.name,logs:w.scriptRef.logs.slice(-5)}))}));
        const rows=JSON.parse(txt('/Temp/fixture-guard-receipt.txt'));
        console.log("CORP_GUARD_NATIVE "+JSON.stringify(rows));
        expect(rows.slice(0,6).every((x:any)=>x.before===x.after&&x.result.status==='inactive')).toBe(true);
        expect(rows[6]).toMatchObject({kind:'spend',buy:-1,access:false,noLease:-1});
        expect(rows[6].before).toBe(rows[6].after);noErrors()
    }finally{killAll();jest.useRealTimers()}
},30000);

test("native valid self-funding request cannot force sales from insufficient total executable wealth",async()=>{
    try{
        await init(100e9);const seed=await seedNative("long");
        expect(seed.after+seed.rows.reduce((s:number,p:any)=>s+p.gain,0)).toBeLessThan(158e9);
        const owner=launch("fixture-owner.js");
        Player.getHomeComputer().writeToScriptFile("fixture-insufficient.js" as ScriptFilePath,`
            import {getNsDataThroughFile} from '/helpers.js';
            import {liquidationCommand} from '/corp/liquidity.js';
            export async function main(ns){
                const e=ns.getResetInfo();
                ns.write('/Temp/corp-liquidity.txt',JSON.stringify({version:1,mode:'self',owner:ns.args[0],stockPid:ns.pid,node:e.currentNode,aug:e.lastAugReset,nodeReset:e.lastNodeReset,now:Date.now(),protectedCash:8e9,floor:158e9,needed:64,state:'active'}),'w');
                const before=ns.getServerMoneyAvailable('home'),result=await getNsDataThroughFile(ns,liquidationCommand(),'/Temp/fixture-insufficient-sale.txt',[ns.pid,'[]']);
                ns.write('/Temp/fixture-insufficient-receipt.txt',JSON.stringify({before,after:ns.getServerMoneyAvailable('home'),result}),'w');
            }
        `);
        launch("fixture-insufficient.js",[owner.pid]);
        expect(await until(()=>!!txt('/Temp/fixture-insufficient-receipt.txt'),10000)).toBe(true);
        const row=JSON.parse(txt('/Temp/fixture-insufficient-receipt.txt'));
        console.log("CORP_INSUFFICIENT_NATIVE "+JSON.stringify({seed,row}));
        expect(row.result.status).toBe('insufficient');expect(row.before).toBe(row.after);noErrors()
    }finally{killAll();jest.useRealTimers()}
},30000);
