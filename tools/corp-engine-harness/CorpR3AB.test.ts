import { readFileSync, writeFileSync } from "node:fs";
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
const originalNow=Date.now,originalRandom=Math.random;
afterEach(()=>{Date.now=originalNow;Math.random=originalRandom;});

test("matched R3 capital and equity settlement benchmark",async()=>{
  setupBasicTestingEnvironment();
  const raw=readFileSync(process.env.CORP_R3_START!);
  const fixtureSha=createHash("sha256").update(raw).digest("hex");
  const fixture=JSON.parse(raw.toString());
  expect(fixture.role).toBe("official-engine-derived-r3-start");
  setPlayer(loadPlayer(fixture.playerSave));loadAllServers(fixture.allServersSave);initBitNodeMultipliers();
  const corp=Player.corporation!;const home=GetServerOrThrow("home");
  expect(corp.fundingRound).toBe(2); expect(corp.public).toBe(false);
  const variant=process.env.CORP_R3_VARIANT==="candidate"?"candidate":"baseline";
  const variantDir=variant==="candidate"?"r3-capital-scripts":"fresh-scripts";
  if(variant==="candidate"){
    const path="corp/corp-round3.js" as ScriptFilePath;
    home.writeToScriptFile(path,readFileSync(resolve(__dirname,variantDir,path),"utf8"));
  }
  let now=fixture.virtualNow,seed=(fixture.seed+Number(process.env.CORP_R3_SEED_OFFSET||0))>>>0,states=0,ticks=0,carry=0;
  let accepted:any=null,stopped=false,peak=0,minFunds=corp.funds;
  const start={funds:corp.funds,profit:corp.revenue-corp.expenses,shares:corp.numShares,totalShares:corp.totalShares,seed,now};
  const trace:any[]=[],log:string[]=[];
  Date.now=()=>now;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const filename="corp/corp-round3.js" as ScriptFilePath;
  const script=home.scripts.get(filename)!;
  const ram=script.getRamUsage(home.scripts)!;
  expect(ram).toBeGreaterThan(0);expect(ram).toBeLessThanOrEqual(home.maxRam);
  home.ramUsed=ram;
  const args:(string|number)[]=["--no-tail"];
  if(variant==="candidate")for(const [env,flag] of [["CORP_R3_RESERVE_PCT","--r3-capital-reserve-pct"],["CORP_R3_PEAK_PCT","--r3-offer-peak-pct"],["CORP_R3_READY_STAGNATION","--r3-ready-stagnation"]])if(process.env[env])args.push(flag,Number(process.env[env]));
  const ws=new WorkerScript(new RunningScript(script,ram,args),generateNextPid(),NetscriptFunctions);
  const native=ws.vars!;
  const stop=Error("R3_SETTLED"), limit=Error("R3_LIMIT");
  function tick(){
    if(accepted){stopped=true;throw stop;}
    if(states>=Number(process.env.CORP_R3_MAX_STATES||30000)){stopped=true;throw limit;}
    now+=200-carry;carry=0;ticks++;corp.storeCycles(1);
    const advanced=corp.storedCycles>=gameCyclesPerCorpStateCycle;corp.process();
    if(advanced){
      states++;const o=corp.getInvestmentOffer();
      peak=Math.max(peak,o.funds);minFunds=Math.min(minFunds,corp.funds);
      if(states%1000===0)trace.push({states,offer:o.funds,peak,funds:corp.funds,profit:corp.revenue-corp.expenses});
    }
    return advanced;
  }
  const capProxy=new Proxy({}, {get(_t,k){
    if(k==="nextUpdate")return async()=>{
      if(stopped)throw accepted?stop:limit;
      const p=native.corporation.nextUpdate();while(!tick()){};return p;
    };
    if(k==="acceptInvestmentOffer")return()=>{
      const o=corp.getInvestmentOffer();
      const f=corp.funds;
      const rpt={...o,corpFundsBefore:f,sharesBefore:corp.numShares,atStates:states};
      const ok=native.corporation.acceptInvestmentOffer();
      if(ok)accepted={...rpt,peak:Math.max(peak,o.funds),fundsAfter:corp.funds,sharesAfter:corp.numShares,capitalPerShare:o.funds/o.shares,profit:corp.revenue-corp.expenses};
      return ok;
    };
    return Reflect.get(native.corporation,k);
  }});
  const ns=new Proxy({}, {get(_t,k){
    if(k==="corporation")return capProxy;if(k==="ui")return{openTail(){}};
    if(k==="print"||k==="tprint")return(m:unknown)=>{
      log.push(String(m));if(log.length>1200)log.splice(0,600);
      if(/Protected R3 capital|Phase [5679]|Accepted Round 3|private stage spike fill/i.test(String(m)))console.log("R3_LOG "+String(m));
    };
    if(k==="spawn")return()=>1;
    if(k==="sleep"||k==="asleep")return async(ms:number)=>{
      if(stopped)throw accepted?stop:limit;
      let left=Math.max(0,ms);while(left>=200-carry){left-=200-carry;tick();}
      now+=left;carry+=left;return true;
    };
    return Reflect.get(native,k);
  }});
  const startPerf=performance.now();let reason="returned";
  const main=variant==="candidate"?require("./r3-capital-scripts/corp/corp-round3.js").main:require("./fresh-scripts/corp/corp-round3.js").main;
  try{await main(ns);}catch(e){if(e===stop)reason="settled";else if(e===limit)reason="bounded limit";else{reason=String(e);}}
  const diag=JSON.parse(native.read("/Temp/corp-supply-chain.txt")||"null");
  const result={fixtureSha,variant,args,start,ram,states,gameSeconds:states*2,ticks,simulatedWallMs:now-start.now,reason,
    peak,minFunds,accepted,capitalPlan:native.read("/corp-round3-capital.txt")||null,ending:{round:corp.fundingRound+1,funds:corp.funds,profit:corp.revenue-corp.expenses,shares:corp.numShares,totalShares:corp.totalShares},
    diag:diag&&{ready:diag.ready,expected:diag.expected,allOK:diag.rows?.every((x:any)=>x.ok)},trace,elapsedMs:Math.round(performance.now()-startPerf),tail:log.slice(-30)};
  console.log("MATCHED_R3 "+JSON.stringify(result));
  if(process.env.CORP_R3_RESULT)writeFileSync(process.env.CORP_R3_RESULT,JSON.stringify(result,null,2));
  expect(accepted).not.toBeNull();
  expect(accepted.round).toBe(3);
  expect(accepted.shares).toBe(250_000_000);
},180000);
