import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { Player, loadPlayer, setPlayer } from "../../src/Player";
import { initBitNodeMultipliers } from "../../src/BitNode/BitNode";
import { loadAllServers, GetServerOrThrow } from "../../src/Server/AllServers";
import { gameCyclesPerCorpStateCycle } from "../../src/Corporation/data/Constants";
import { RunningScript } from "../../src/Script/RunningScript";
import { WorkerScript } from "../../src/Netscript/WorkerScript";
import { NetscriptFunctions } from "../../src/NetscriptFunctions";
import type { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import { generateNextPid } from "../../src/Netscript/Pid";
import { initGameEnvironment, setupBasicTestingEnvironment } from "./Utilities";
initGameEnvironment();

test("matched official-engine public corporation comparison", async () => {
  setupBasicTestingEnvironment();
  const raw=readFileSync(process.env.CORP_IPO_STATE!);
  const fixtureSha=createHash("sha256").update(raw).digest("hex");
  const fixture=JSON.parse(raw.toString());
  expect(fixture.role).toBe("official-engine-derived-ipo-fixture");
  setPlayer(loadPlayer(fixture.playerSave));
  loadAllServers(fixture.allServersSave);
  initBitNodeMultipliers();
  const corp=Player.corporation!;
  const home=GetServerOrThrow("home");
  const variant=process.env.CORP_VARIANT==="candidate"?"candidate":"baseline";
  const variantDir=variant==="candidate"?"candidate-scripts":"checkpoint-scripts";
  if(variant==="candidate"){
    // Install only exact candidate source files in this in-memory server, not the live game.
    const root=resolve(__dirname,variantDir);
    for(const entry of readdirSync(resolve(root,"corp"))){
      if(entry.endsWith(".js")) {
        const path=("corp/"+entry) as ScriptFilePath;
        const code=readFileSync(resolve(root,path),"utf8");
        if(home.scripts.get(path)?.code!==code) home.writeToScriptFile(path,code);
      }
    }
  }
  expect(corp.public).toBe(true);
  expect(corp.numShares).toBe(fixture.privateResult.shares);
  expect(corp.totalShares).toBe(fixture.privateResult.totalShares);
  const playerBefore=Player.moneySourceA.corporation;
  const startFunds=corp.funds;
  const startingStoredCycles=corp.storedCycles;
  let now=fixture.virtualNow;
  const startNow=now;
  let seed=(fixture.seed+(Number(process.env.CORP_SEED_OFFSET)||0))>>>0;
  const initialSeed=seed;
  jest.spyOn(Date,"now").mockImplementation(()=>now);
  jest.spyOn(Math,"random").mockImplementation(()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296});
  const script=home.scripts.get("corp/corp-autopilot.js" as ScriptFilePath)!;
  const ram=script.getRamUsage(home.scripts)!;
  expect(ram).toBeGreaterThan(0);
  home.ramUsed=ram;
  const worker=new WorkerScript(new RunningScript(script,ram,[]),generateNextPid(),NetscriptFunctions);
  const native=worker.vars!;
  let states=0, completedMarkets=0, stopped=false, rem=0;
  const target=Number(process.env.CORP_PUBLIC_STATES||5000);
  let revenues=0,expenses=0,losses=0;
  let startTime=performance.now();
  const stop=Error("HARNESS_LIMIT");
  const diagnosticEvidence={samples:0, failedSamples:0, minTobaccoEffectiveRatio:1, maxWarehousePct:0, tobaccoUnderSellObservations:0};
  let lastDiagTime=-1;
  function observeDiagnostic(){
    const d=JSON.parse(native.read("/Temp/corp-supply-chain.txt")||"null");
    if(!d||d.stage!=="corp-autopilot"||d.time===lastDiagTime)return;
    lastDiagTime=d.time;diagnosticEvidence.samples++;
    if(!d.ready||d.expected!==d.rows?.length||!d.rows?.every((x:any)=>x.ok))diagnosticEvidence.failedSamples++;
    for(const row of d.rows||[]){
      diagnosticEvidence.maxWarehousePct=Math.max(diagnosticEvidence.maxWarehousePct,row.warehousePct||0);
      if(row.to!=="Tobacco")continue;
      for(const p of row.products||[]){
        if(p.baseRating>0)diagnosticEvidence.minTobaccoEffectiveRatio=Math.min(diagnosticEvidence.minTobaccoEffectiveRatio,p.effectiveRating/p.baseRating);
        if(p.produced>0&&p.sold/p.produced<0.999)diagnosticEvidence.tobaccoUnderSellObservations++;
      }
    }
  }
  const log:string[]=[];
  const startFundsSources = Player.moneySourceA.corporation;
  function sample() {
    const diag=JSON.parse(native.read("/Temp/corp-supply-chain.txt")||"null");
    return {variant,states,completedMarkets,simulatedGameSeconds:states*2,simulatedWallMs:now-startNow,
      avgRevenue:revenues/completedMarkets,avgExpenses:expenses/completedMarkets,avgProfit:(revenues-expenses)/completedMarkets,
      lossCycles:losses, funds:corp.funds,fundsDelta:corp.funds-startFunds,profit:corp.revenue-corp.expenses,
      dividends:Player.moneySourceA.corporation-playerBefore, dividendRate:corp.dividendRate,shareOwnership:corp.numShares/corp.totalShares,ram,
      routes:diag && {stage:diag.stage,ready:diag.ready,expected:diag.expected,allOK:diag.rows?.every((x:any)=>x.ok),rows:diag.rows?.length},
      products:diag?.rows?.filter((x:any)=>x.to==="Tobacco").flatMap((x:any)=>x.products.map((p:any)=>({city:x.city,effectiveRatio:p.effectiveRating/p.baseRating,sellRatio:p.produced>0?p.sold/p.produced:1}))),
      endMaxWarehousePct:Math.max(...(diag?.rows||[]).map((x:any)=>x.warehousePct||0)), diagnosticEvidence};
  }
  function tick(){
    if(states>=target){stopped=true;throw stop;}
    now+=200-rem;rem=0;
    corp.storeCycles(1);
    const advanced=corp.storedCycles>=gameCyclesPerCorpStateCycle;
    const state=advanced?corp.getNextState():null;
    corp.process();
    if(advanced){
      states++;
      if(state==="START"){
        completedMarkets++;
        observeDiagnostic();
        revenues+=corp.revenue;expenses+=corp.expenses;
        losses+=(corp.revenue-corp.expenses<0)?1:0;
      }
    }
    return advanced;
  }
  const capProxy=new Proxy({}, {get(_t,k){
    if(k==="nextUpdate")return async()=>{
      if(stopped)throw stop;
      const p=native.corporation.nextUpdate();
      while(!tick()){}
      return p;
    };
    return Reflect.get(native.corporation,k);
  }});
  const ns=new Proxy({}, {get(_t,k){
    if(k==="corporation")return capProxy;
    if(k==="ui")return{openTail(){}};
    if(k==="print"||k==="tprint")return(m:unknown)=>{log.push(String(m));};
    if(k==="sleep"||k==="asleep")return async(ms:number)=>{
      if(stopped)throw stop;
      let remaining=Math.max(0,ms);
      while(remaining>=200-rem){remaining-=200-rem;tick();}
      now+=remaining;rem+=remaining;return true;
    };
    return Reflect.get(native,k);
  }});
  const main=variant==="candidate"?require("./candidate-scripts/corp/corp-autopilot.js").main:require("./checkpoint-scripts/corp/corp-autopilot.js").main;
  try {await main(ns);}catch(e){if(e!==stop)throw e;}
  const result={fixtureSha,seed:initialSeed,variant,initial:{funds:startFunds,playerCorporationIncome:startFundsSources,storedCycles:startingStoredCycles},result:sample(),actualElapsedMs:Math.round(performance.now()-startTime),tail:log.slice(-8)};
  console.log("MATCHED_PUBLIC_AB "+JSON.stringify(result));
  if(process.env.CORP_AB_RESULT)writeFileSync(process.env.CORP_AB_RESULT,JSON.stringify(result,null,2));
  expect(corp.public).toBe(true);
  expect(result.result.dividends).toBeGreaterThan(0);
  expect(result.result.routes?.ready).toBe(true);
  expect(result.result.routes?.allOK).toBe(true);
},180000);
