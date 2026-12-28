import { readFileSync, readdirSync, writeFileSync, renameSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { Player, loadPlayer, setPlayer } from "../../src/Player";
import { initBitNodeMultipliers } from "../../src/BitNode/BitNode";
import { loadAllServers, GetServerOrThrow, saveAllServers } from "../../src/Server/AllServers";
import { gameCyclesPerCorpStateCycle } from "../../src/Corporation/data/Constants";
import { RunningScript } from "../../src/Script/RunningScript";
import { WorkerScript } from "../../src/Netscript/WorkerScript";
import { NetscriptFunctions } from "../../src/NetscriptFunctions";
import type { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import { generateNextPid } from "../../src/Netscript/Pid";
import { Replacer } from "../../src/utils/GenericReviver";
import { initGameEnvironment, setupBasicTestingEnvironment } from "./Utilities";
initGameEnvironment();
const originalNow=Date.now,originalRandom=Math.random;
afterEach(()=>{Date.now=originalNow;Math.random=originalRandom;});

test("matched official-engine public corporation comparison", async () => {
  setupBasicTestingEnvironment();
  const raw=readFileSync(process.env.CORP_IPO_STATE!);
  const fixtureSha=createHash("sha256").update(raw).digest("hex");
  const fixture=JSON.parse(raw.toString());
  expect(fixture.role).toBe("official-engine-derived-ipo-fixture");
  if(process.env.CORP_EXPECTED_IPO_SHA)expect(fixtureSha).toBe(process.env.CORP_EXPECTED_IPO_SHA);
  setPlayer(loadPlayer(fixture.playerSave));
  loadAllServers(fixture.allServersSave);
  initBitNodeMultipliers();
  const corp=Player.corporation!;
  const home=GetServerOrThrow("home");
  const variant=process.env.CORP_VARIANT==="surge"?"surge":process.env.CORP_VARIANT==="early"?"early":process.env.CORP_VARIANT==="late"?"late":process.env.CORP_VARIANT==="candidate"?"candidate":"baseline";
  const variantDir=variant==="surge"?"cross-bn-scripts":variant==="early"?"early-scripts":variant==="late"?"late-scripts":variant==="candidate"?"candidate-scripts":"checkpoint-scripts";
  {
    // Install only exact candidate source files in this in-memory server, not the live game.
    const root=resolve(__dirname,variantDir);
    for(const entry of readdirSync(resolve(root,"corp"))){
      if(entry.endsWith(".js")) {
        const path=("corp/"+entry) as ScriptFilePath;
        const code=readFileSync(resolve(root,path),"utf8");
        if(home.scripts.get(path)?.code!==code) home.writeToScriptFile(path,code);
      }
    }
    home.writeToScriptFile("helpers.js" as ScriptFilePath,readFileSync(resolve(root,"helpers.js"),"utf8"));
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
  Date.now=()=>now;
  Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const script=home.scripts.get("corp/corp-autopilot.js" as ScriptFilePath)!;
  const ram=script.getRamUsage(home.scripts)!;
  expect(ram).toBeGreaterThan(0);
  home.ramUsed=ram;
  const publicArgs:(string|number)[]=[...(fixture.publicArgs||[])];
  if(process.env.CORP_PUBLIC_MODE==="income"&&!publicArgs.includes("--income-mode")) publicArgs.push("--income-mode");
  if(process.env.CORP_PUBLIC_MODE==="auto"&&publicArgs.includes("--income-mode"))publicArgs.splice(publicArgs.indexOf("--income-mode"),1);
  if(variant==="late"||variant==="early"||variant==="surge"){
    publicArgs.push("--late-scale");
    if(variant==="early"||variant==="surge")publicArgs.push("--early-scale");
    if(variant==="surge")publicArgs.push("--capital-surge-mode",Number(process.env.CORP_CAPITAL_SURGE_MODE||3));
    if(process.env.CORP_PUBLIC_MODE==="growth")publicArgs.push("--growth-mode");
  }
  const publicMode=publicArgs.includes("--growth-mode")?"growth":publicArgs.includes("--income-mode")?"income":"auto-hybrid";
  const worker=new WorkerScript(new RunningScript(script,ram,publicArgs),generateNextPid(),NetscriptFunctions);
  const native=worker.vars!;
  let states=0, completedMarkets=0, stopped=false, rem=0;
  const target=Number(process.env.CORP_PUBLIC_STATES||125000);
  const goal=Number(process.env.CORP_MILESTONE_TARGET||1e12);
  const milestones:Record<string,any>={...fixture.history?.milestones};const trace:any[]=[];
  const thresholds=[1e12,1e15,1e18];
  const initialStates=Number(fixture.initialStates||0);
  const reach=Error("MILESTONE_REACHED");
  let minCash=corp.funds,maxCash=corp.funds,maxProfit=0;
  let goalReached=false;
  function metric(){return {states,fromFreshStates:initialStates+states,fromFreshGameSeconds:(initialStates+states)*2,publicGameSeconds:states*2,playerIncome:Player.moneySourceA.corporation,playerCash:Player.money,funds:corp.funds,profit:corp.revenue-corp.expenses,shares:corp.numShares,totalShares:corp.totalShares,dividendRate:corp.dividendRate,divisions:[...corp.divisions.keys()]};}
  function serializeState(path:string,termination:string){
    const payload=JSON.stringify({
      role:"official-engine-derived-ipo-fixture",fixtureSha,variant:fixture.variant,publicVariant:variant,
      playerSave:JSON.stringify(Player,Replacer),allServersSave:saveAllServers(),virtualNow:now,seed,
      initialStates:initialStates+states,privateResult:fixture.privateResult,publicArgs,
      history:{milestones,termination,ending:metric()}
    });
    writeFileSync(path+".tmp",payload);renameSync(path+".tmp",path);
  }
  function trackMilestone(){
    minCash=Math.min(minCash,corp.funds);maxCash=Math.max(maxCash,corp.funds);maxProfit=Math.max(maxProfit,corp.revenue-corp.expenses);
    for(const threshold of thresholds)if(Player.moneySourceA.corporation>=threshold&&!milestones[String(threshold)]){
      milestones[String(threshold)]=metric();console.log("MILESTONE_HIT "+JSON.stringify({threshold,...metric()}));
    }
    if(Player.moneySourceA.corporation>=goal)goalReached=true;
  }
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
    if(goalReached){stopped=true;throw reach;}
    if(states>=target){stopped=true;throw stop;}
    now+=200-rem;rem=0;
    corp.storeCycles(1);
    const advanced=corp.storedCycles>=gameCyclesPerCorpStateCycle;
    const state=advanced?corp.getNextState():null;
    corp.process();
    if(advanced){
      states++;
      trackMilestone();
      const every=Number(process.env.CORP_MILESTONE_CHECKPOINT_EVERY||0);
      if(every>0&&states%every===0&&process.env.CORP_MILESTONE_CHECKPOINT_PATH){
        serializeState(process.env.CORP_MILESTONE_CHECKPOINT_PATH,"periodic native checkpoint");
      }
      if(state==="START"){
        completedMarkets++;
        observeDiagnostic();
        revenues+=corp.revenue;expenses+=corp.expenses;
        losses+=(corp.revenue-corp.expenses<0)?1:0;
        if(completedMarkets%1000===0){const m=metric();trace.push(m);console.log("MILESTONE_PROGRESS "+JSON.stringify(m));}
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
    if(k==="print"||k==="tprint")return(m:unknown)=>{log.push(String(m));if(log.length>1000)log.splice(0,500);};
    if(k==="sleep"||k==="asleep")return async(ms:number)=>{
      if(stopped)throw stop;
      let remaining=Math.max(0,ms);
      while(remaining>=200-rem){remaining-=200-rem;tick();}
      now+=remaining;rem+=remaining;return true;
    };
    return Reflect.get(native,k);
  }});
  const main=variant==="surge"?require("./cross-bn-scripts/corp/corp-autopilot.js").main:variant==="early"?require("./early-scripts/corp/corp-autopilot.js").main:variant==="late"?require("./late-scripts/corp/corp-autopilot.js").main:variant==="candidate"?require("./candidate-scripts/corp/corp-autopilot.js").main:require("./checkpoint-scripts/corp/corp-autopilot.js").main;
  trackMilestone();
  let termination="script returned";
  try {await main(ns);}catch(e){if(e===stop)termination="bounded horizon";else if(e===reach)termination="milestone reached";else throw e;}
  if(goalReached)termination="milestone reached"; // script catch may rethrow the generic stopped sentinel
  const result={fixtureSha,privateVariant:fixture.variant,privateStates:initialStates,variant,publicMode,seed:initialSeed,termination,milestones,trace,minCash,maxCash,maxProfit,ending:metric(),initial:{funds:startFunds,playerCorporationIncome:startFundsSources,storedCycles:startingStoredCycles},result:sample(),actualElapsedMs:Math.round(performance.now()-startTime),tail:log.slice(-8)};
  console.log("MATCHED_PUBLIC_AB "+JSON.stringify(result));
  if(process.env.CORP_AB_RESULT)writeFileSync(process.env.CORP_AB_RESULT,JSON.stringify(result,null,2));
  expect(["bounded horizon","milestone reached"]).toContain(termination);
  expect(corp.public).toBe(true);
  expect(result.result.dividends).toBeGreaterThan(0);
  expect(result.result.routes?.ready).toBe(true);
  expect(result.result.routes?.allOK).toBe(true);
  if(process.env.CORP_MILESTONE_STATE_OUT)serializeState(process.env.CORP_MILESTONE_STATE_OUT,termination);
},600000);
