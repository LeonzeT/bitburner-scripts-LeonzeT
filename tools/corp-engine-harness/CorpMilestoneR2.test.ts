import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { Player, loadPlayer, setPlayer } from "../../src/Player";
import { initBitNodeMultipliers } from "../../src/BitNode/BitNode";
import { GetServerOrThrow, saveAllServers, loadAllServers } from "../../src/Server/AllServers";
import { Replacer } from "../../src/utils/GenericReviver";
import { gameCyclesPerCorpStateCycle } from "../../src/Corporation/data/Constants";
import { RunningScript } from "../../src/Script/RunningScript";
import { WorkerScript } from "../../src/Netscript/WorkerScript";
import { NetscriptFunctions } from "../../src/NetscriptFunctions";
import type { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import type { TextFilePath } from "../../src/Paths/TextFilePath";
import { generateNextPid } from "../../src/Netscript/Pid";
import { initGameEnvironment, setupBasicTestingEnvironment } from "./Utilities";
initGameEnvironment();
const originalNow=Date.now, originalRandom=Math.random;
afterEach(()=>{Date.now=originalNow;Math.random=originalRandom;});

test("matched R2 staffing experiment using native corporation engine", async () => {
  setupBasicTestingEnvironment();
  const raw=readFileSync(process.env.CORP_R2_START!);
  const fixtureSha=createHash("sha256").update(raw).digest("hex");
  expect(fixtureSha).toBe(process.env.CORP_EXPECTED_R2_SHA);
  const fixture=JSON.parse(raw.toString());
  expect(fixture.role).toBe("official-engine-derived-r2-start");
  setPlayer(loadPlayer(fixture.playerSave));loadAllServers(fixture.allServersSave);initBitNodeMultipliers();
  expect(Player.bitNodeN).toBe(3);expect(Player.corporation!.fundingRound).toBe(1);
  const initialStates=fixture.initialStates;
  const variant=["candidate","advert","tempo","price","price-ram","target","ta2"].includes(process.env.CORP_R2_STRATEGY||"")?process.env.CORP_R2_STRATEGY!:"baseline";
  const scriptDir="r2-"+variant+"-scripts";
  const root=resolve(__dirname,scriptDir);
  const home=GetServerOrThrow("home");
  let now=fixture.virtualNow,seed=(fixture.seed+Number(process.env.CORP_SEED_OFFSET||0))>>>0;
  const seedInitial=seed,startNow=now;
  Date.now=()=>now;
  Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  for(const entry of readdirSync(resolve(root,"corp"))){
    if(entry.endsWith(".js")) {
      const p=("corp/"+entry) as ScriptFilePath;
      home.writeToScriptFile(p,readFileSync(resolve(root,p),"utf8"));
    }
  }
  home.writeToScriptFile("helpers.js" as ScriptFilePath,readFileSync(resolve(root,"helpers.js"),"utf8"));
  home.writeToTextFile("script-paths.json" as TextFilePath,readFileSync(process.env.CORP_PATHS!,"utf8"));
  const start=fixture.sourceProfile; const playerCorpBefore=Player.moneySourceA.corporation;
  let states=initialStates,ticks=0,carry=0,stopped=false,handoff:any=null;
  const maxStates=initialStates+Number(process.env.CORP_R2_MAX_STATES||150000);
  const stop=Error("FRESH_HARNESS_LIMIT");
  const targetStop=Error("FRESH_TARGET_REACHED");
  const stopRound=0;
  const stages:any[]=[], offers:any[]=[...fixture.offers], peaks:Record<number,number>={...fixture.peaks}, minFunds:Record<number,number>={...fixture.minFunds}, partial:any[]=[];
  const log:string[]=[];
  const keyEvents:{states:number,message:string}[]=[];
  let createdFunds:number|null=null;
  const auxiliaryNames = new Set(["corp/corp-price-worker.js","corp/corp-research-worker.js","corp/corp-morale-worker.js","corp/corp-debug-worker.js","corp/corp-product-worker.js"]);
  const pending:{filename:string,args:any[],pid:number,ram:number}[]=[];
  let reservedRam=0, auxRuns=0, auxLaunchFailures=0;
  const auxFailures:any[]=[];
  const auxRam=Object.fromEntries([...auxiliaryNames].map(name=>[name,home.scripts.get(name as ScriptFilePath)?.getRamUsage(home.scripts)]));
  async function flushAux(){
    while(pending.length){
      const job=pending.shift()!;
      reservedRam-=job.ram;
      const proc=worker(job.filename,job.args,job.pid,true);
      try {
        await require("./"+scriptDir+"/"+job.filename).main(proc.ns);
        auxRuns++;
      } finally {
        for(const f of proc.ws.atExit?.values()??[])f();
        home.ramUsed-=proc.ram;
      }
    }
  }
  const health={marketSamples:0,maxWarehousePctByDivision:{} as Record<string,number>,
    tobaccoSaleSamples:0,tobaccoProduced:0,tobaccoSold:0,tobaccoUnderSell:0,tobaccoMaxBacklogCycles:0,tobaccoRevenueSum:0,tobaccoRevenueSamples:0};
  function observe(state?:string) {
    const c=Player.corporation;
    if(!c)return;
    const o=c.getInvestmentOffer();
    peaks[o.round]=Math.max(peaks[o.round]||0,o.funds);
    minFunds[o.round]=Math.min(minFunds[o.round]??Infinity,c.funds);
    if(state==="START"&&o.round===2){
      health.marketSamples++;
      for(const [name,division] of c.divisions){
        for(const wh of Object.values(division.warehouses))if(wh&&wh.size>0)
          health.maxWarehousePctByDivision[name]=Math.max(health.maxWarehousePctByDivision[name]||0,wh.sizeUsed/wh.size);
        if(name==="Tobacco"){
          health.tobaccoRevenueSum+=division.lastCycleRevenue;health.tobaccoRevenueSamples++;
          for(const product of division.products.values())if(product.finished)for(const row of Object.values(product.cityData)){
            const prod=Math.max(0,row.productionAmount),sale=Math.max(0,row.actualSellAmount);
            if(prod>0){
              health.tobaccoSaleSamples++;health.tobaccoProduced+=prod;health.tobaccoSold+=sale;
              if(sale<prod*.98)health.tobaccoUnderSell++;
              health.tobaccoMaxBacklogCycles=Math.max(health.tobaccoMaxBacklogCycles,row.stored/(prod*10));
            }
          }
        }
      }
    }
  }
  function tick(){
    if(stopRound>0&&offers.length>=stopRound){stopped=true;throw targetStop;}
    if(states>=maxStates||ticks>=maxStates*12){stopped=true;throw stop;}
    now+=200-carry;carry=0;ticks++;
    const c=Player.corporation;
    if(!c)return false;
    c.storeCycles(1);
    const advanced=c.storedCycles>=gameCyclesPerCorpStateCycle;
    const state=advanced?c.getNextState():undefined;
    c.process();
    if(advanced){
      states++;observe(state);
      if(states%10000===0){
        const o=c.getInvestmentOffer();
        const p={states,round:o.round,offer:o.funds,peak:peaks[o.round],funds:c.funds,profit:c.revenue-c.expenses,shares:c.numShares,
          divisions:[...c.divisions].map(([name,d])=>({name,research:d.researchPoints,adverts:d.numAdVerts,offices:Object.fromEntries(Object.entries(d.offices).map(([city,office])=>[city,office?.size]))}))};
        partial.push(p); console.log("FRESH_PROGRESS "+JSON.stringify(p));
      }
    }
    return advanced;
  }
  function worker(filename:string,args:(string|number)[],pid=generateNextPid(),auxiliary=false){
    const script=home.scripts.get(filename as ScriptFilePath)!;
    const ram=script.getRamUsage(home.scripts)!;
    expect(ram).toBeGreaterThan(0);expect(ram).toBeLessThanOrEqual(home.maxRam);
    if(auxiliary)home.ramUsed+=ram; else home.ramUsed=ram;
    const ws=new WorkerScript(new RunningScript(script,ram,args),pid,NetscriptFunctions);
    const native=ws.vars!;
    const realApi=native.corporation;
    const api=new Proxy({}, {get(_t,k){
      if(k==="nextUpdate")return async()=>{
        if(stopped)throw stop;
        await flushAux();
        const p=realApi.nextUpdate();while(!tick()){};return p;
      };
      if(k==="createCorporation")return(...args:any[])=>{
        const result=(realApi.createCorporation as Function)(...args);
        if(result)createdFunds=Player.corporation!.funds;
        console.log("FRESH_CREATION "+JSON.stringify({result,createdFunds,args}));
        return result;
      };
      if(k==="acceptInvestmentOffer")return()=>{
        const c=Player.corporation!;
        const o=c.getInvestmentOffer();
        const before={...o,corpFunds:c.funds,playerShares:c.numShares,atStates:states,ta2:c.divisions.get("Tobacco")?.researched.has("Market-TA.II" as any)??false};
        const ok=realApi.acceptInvestmentOffer();
        if(ok){offers.push({...before,peak:peaks[o.round]||o.funds,sharesAfter:c.numShares,fundsAfter:c.funds,capitalPerShare:o.funds/o.shares});console.log("FRESH_ACCEPT "+JSON.stringify(offers.at(-1)));}
        return ok;
      };
      return Reflect.get(realApi,k);
    }});
    const ns=new Proxy({}, {get(_t,k){
      if(k==="corporation")return api;
      if(k==="ui")return{openTail(){}};
      if(k==="print"||k==="tprint")return(m:unknown)=>{
        const s=String(m);log.push(s);if(log.length>1200)log.splice(0,600);
        if(/Forced Round 2 spike cash gate reached|late-spike.*debt|qualified spike banking|material-fill authorization/.test(s)){if(keyEvents.length<500)keyEvents.push({states,message:s});}
        if(/Phase [0-9]|Round [123] accepted|Went public|sequential handoff|Creating|investment accepted|strict.*goal/.test(s))console.log("FRESH_LOG "+s);
      };
      if(k==="spawn")return(target:string,_opts:unknown,...args:unknown[])=>{handoff={target,args};return 1;};
      if(k==="run")return (target:string,threads:number,...args:any[])=>{
        const path=target.replace(/^\//,"");
        if(!auxiliaryNames.has(path)||threads!==1)throw Error("Unsupported auxiliary worker "+target);
        const script=home.scripts.get(path as ScriptFilePath);
        const ram=script?.getRamUsage(home.scripts)||0;
        if(!ram||home.ramUsed+reservedRam+ram>home.maxRam){auxLaunchFailures++;if(auxFailures.length<100)auxFailures.push({states,filename:path,requestRam:ram,activeRam:home.ramUsed,reservedRam,homeRam:home.maxRam});return 0;}
        const pid=generateNextPid();
        pending.push({filename:path,args,pid,ram});reservedRam+=ram;
        return pid;
      };
      if(k==="isRunning")return (target:any,host?:string,...args:any[])=>{
        if((!host||host==="home")&&pending.some(x=>typeof target==="number"?x.pid===target:x.filename===String(target).replace(/^\//,"")))return true;
        return (native.isRunning as Function)(target,host,...args);
      };
      if(k==="sleep"||k==="asleep")return async(ms:number)=>{
        if(stopped)throw stop;
        await flushAux();
        let left=Math.max(0,ms);while(left>=200-carry){left-=200-carry;tick();}
        now+=left;carry+=left;return true;
      };
      return Reflect.get(native,k);
    }});
    return{ns,native,ws,ram};
  }
  const realStarted=performance.now();
  let next=fixture.next as {target:string,args:(string|number)[]};
  let reason="complete";
  try{
    for(let i=0;i<20;i++){
      const name=next.target.replace(/^\//,"");
      if(name==="corp/corp-round3.js"){
        if(process.env.CORP_R3_STATE_OUT)writeFileSync(process.env.CORP_R3_STATE_OUT,JSON.stringify({
          role:"official-engine-derived-r3-start",playerSave:JSON.stringify(Player,Replacer),
          allServersSave:saveAllServers(),virtualNow:now,seed,initialStates:states,
          offers,minFunds,peaks,sourceProfile:start
        }));
        break;
      }
      handoff=null;
      const stageArgs=[...next.args];
      if(name==="corp/corp-round2-wait.js"&&process.env.CORP_R2_MIN_OFFER)stageArgs.push("--round2-min-offer",String(process.env.CORP_R2_MIN_OFFER));
      if(name==="corp/corp-round2-wait.js"&&process.env.CORP_R2_REQUIRE_TA2==="1")stageArgs.push("--round2-require-ta2");
      const proc=worker(name,stageArgs);
      stages.push({name,ram:proc.ram,states,phase:proc.native.read("/corp-setup-phase.txt")});
      const module=require("./"+scriptDir+"/"+name);await module.main(proc.ns);
      await flushAux();
      for(const f of proc.ws.atExit?.values()??[])f();
      home.ramUsed=0;
      if(!handoff){reason="stage returned without handoff";break;}
      next=handoff;
    }
  }catch(e){if(e===targetStop)reason="requested round reached";else if(e===stop)reason="bounded state limit";else{reason=String(e);console.log("FRESH_ERROR "+String(e));}}
  const c=Player.corporation;
  const result={fixtureSha,variant,seed:seedInitial,start,initialStates,states,ticks, gameSeconds:states*2, stageGameSeconds:(states-initialStates)*2, simulatedWallMs:now-startNow,reason,auxRuns,auxLaunchFailures,auxFailures,auxRam,elapsedMs:Math.round(performance.now()-realStarted),stages,offers,peaks,minFunds,partial,keyEvents,health,tail:log.slice(-18),ending:c&&{funds:c.funds,public:c.public,round:c.fundingRound+1,profit:c.revenue-c.expenses,shares:c.numShares,totalShares:c.totalShares}};
  console.log("FRESH_BN_RESULT "+JSON.stringify(result));
  if(process.env.CORP_FRESH_RESULT)writeFileSync(process.env.CORP_FRESH_RESULT,JSON.stringify(result,null,2));
  expect(reason).toBe("complete");
  expect(next.target.replace(/^\//,"")).toBe("corp/corp-round3.js");
  expect(c?.public).toBe(false);
  expect(c?.numShares).toBe(550_000_000);
  expect(offers.length).toBe(2);
  expect(offers.find(x=>x.round===2)?.funds).toBeGreaterThanOrEqual(Math.max(7.5e12,Number(process.env.CORP_R2_MIN_OFFER||0)));
  expect(auxLaunchFailures).toBe(0);
  if(process.env.CORP_R2_REQUIRE_TA2==="1")expect(offers.find(x=>x.round===2)?.ta2).toBe(true);
},600000);
