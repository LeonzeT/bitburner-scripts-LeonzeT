import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { Player } from "../../src/Player";
import { enterBitNode } from "../../src/RedPill";
import { getDefaultBitNodeOptions } from "../../src/BitNode/BitNodeUtils";
import { GetServerOrThrow, saveAllServers } from "../../src/Server/AllServers";
import { Replacer } from "../../src/utils/GenericReviver";
import { gameCyclesPerCorpStateCycle } from "../../src/Corporation/data/Constants";
import { RunningScript } from "../../src/Script/RunningScript";
import { WorkerScript } from "../../src/Netscript/WorkerScript";
import { NetscriptFunctions } from "../../src/NetscriptFunctions";
import type { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import type { TextFilePath } from "../../src/Paths/TextFilePath";
import { generateNextPid } from "../../src/Netscript/Pid";
import { currentNodeMults } from "../../src/BitNode/BitNodeMultipliers";
import { initGameEnvironment, setupBasicTestingEnvironment } from "./Utilities";
initGameEnvironment();
const originalNow=Date.now, originalRandom=Math.random;
afterEach(()=>{Date.now=originalNow;Math.random=originalRandom;});

test("fresh cross-BitNode funding benchmark using actual stage scripts", async () => {
  setupBasicTestingEnvironment();
  const raw=readFileSync(process.env.CORP_CHECKPOINT!);
  expect(createHash("sha256").update(raw).digest("hex")).toBe(process.env.CORP_EXPECTED_SHA256);
  const old=JSON.parse(JSON.parse(gunzipSync(raw).toString()).data.PlayerSave).data;
  // Same source-file profile, fresh official bitnode prestige; no inherited corp cash or research.
  Player.sourceFiles.clear();
  for(const [n,level] of old.sourceFiles.data)Player.sourceFiles.set(n,level);
  let now=Date.UTC(2026,0,1);
  const initialSeed=(12345678+Number(process.env.CORP_FRESH_SEED_OFFSET||0))>>>0;
  let seed=initialSeed;
  // Direct scoped clock/RNG functions avoid Jest storing millions of mock call records.
  Date.now=()=>now;
  Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const node=Number(process.env.CORP_FRESH_NODE||3);
  enterBitNode(true,Player.bitNodeN,node,getDefaultBitNodeOptions());
  expect(Player.bitNodeN).toBe(node);
  if(process.env.CORP_EXPECTED_BN_VALUATION)expect(currentNodeMults.CorporationValuation).toBeCloseTo(Number(process.env.CORP_EXPECTED_BN_VALUATION),10);
  // Isolate the corporation strategy from pre-founding hacking/casino income.
  // Non-BN3 starts at the point of affordability; native createCorporation
  // pays the full personal startup cost and records it in native income.
  const preFundingCash=Player.money;
  const suppliedStartupCash=node===3?0:Math.max(0,150e9-Player.money);
  if(suppliedStartupCash>0)Player.gainMoney(suppliedStartupCash,"other");
  expect(Player.corporation).toBeNull();
  const home=GetServerOrThrow("home");
  // Explicit test starting infrastructure, following Gary's 1 TB home assumption.
  home.maxRam=1024;
  const root=resolve(__dirname,"cross-bn-scripts");
  for(const entry of readdirSync(resolve(root,"corp"))){
    if(entry.endsWith(".js")) {
      const p=("corp/"+entry) as ScriptFilePath;
      home.writeToScriptFile(p,readFileSync(resolve(root,p),"utf8"));
    }
  }
  home.writeToScriptFile("helpers.js" as ScriptFilePath,readFileSync(resolve(root,"helpers.js"),"utf8"));
  home.writeToTextFile("script-paths.json" as TextFilePath,readFileSync(process.env.CORP_PATHS!,"utf8"));
  const start={cash:Player.money,preFundingCash,suppliedStartupCash,valuationMultiplier:currentNodeMults.CorporationValuation,dividendSoftcap:currentNodeMults.CorporationSoftcap,divisionMultiplier:currentNodeMults.CorporationDivisions,homeRam:home.maxRam,bitNode:Player.bitNodeN,sourceFiles:[...Player.sourceFiles],initialSeed};
  let states=0,ticks=0,carry=0,stopped=false,handoff:any=null;
  const maxStates=Number(process.env.CORP_FRESH_MAX_STATES||150000);
  const stop=Error("FRESH_HARNESS_LIMIT");
  const targetStop=Error("FRESH_TARGET_REACHED");
  const stopRound=Number(process.env.CORP_FRESH_STOP_AFTER_ROUND||0);
  const stages:any[]=[], offers:any[]=[], peaks:Record<number,number>={}, minFunds:Record<number,number>={}, partial:any[]=[];
  const log:string[]=[];
  const keyEvents:{states:number,message:string}[]=[];
  let createdFunds:number|null=null;
  const auxiliaryNames = new Set(["corp/corp-price-worker.js","corp/corp-research-worker.js","corp/corp-morale-worker.js","corp/corp-debug-worker.js","corp/corp-product-worker.js"]);
  const pending:{filename:string,args:any[],pid:number,ram:number}[]=[];
  let reservedRam=0, auxRuns=0, auxLaunchFailures=0;
  async function flushAux(){
    while(pending.length){
      const job=pending.shift()!;
      reservedRam-=job.ram;
      const proc=worker(job.filename,job.args,job.pid,true);
      try {
        await require("./cross-bn-scripts/"+job.filename).main(proc.ns);
        auxRuns++;
      } finally {
        for(const f of proc.ws.atExit?.values()??[])f();
        home.ramUsed-=proc.ram;
      }
    }
  }
  function observe() {
    const c=Player.corporation;
    if(!c)return;
    const o=c.getInvestmentOffer();
    peaks[o.round]=Math.max(peaks[o.round]||0,o.funds);
    minFunds[o.round]=Math.min(minFunds[o.round]??Infinity,c.funds);
  }
  function tick(){
    if(stopRound>0&&offers.length>=stopRound){stopped=true;throw targetStop;}
    if(states>=maxStates||ticks>=maxStates*12){stopped=true;throw stop;}
    now+=200-carry;carry=0;ticks++;
    const c=Player.corporation;
    if(!c)return false;
    c.storeCycles(1);
    const advanced=c.storedCycles>=gameCyclesPerCorpStateCycle;
    c.process();
    if(advanced){
      states++;observe();
      if(states%Number(process.env.CORP_FRESH_SAMPLE_INTERVAL||10000)===0){
        const o=c.getInvestmentOffer();
        const p={states,round:o.round,offer:o.funds,peak:peaks[o.round],funds:c.funds,profit:c.revenue-c.expenses,shares:c.numShares};
        partial.push(p); console.log("FRESH_PROGRESS "+JSON.stringify(p));
      }
    }
    return advanced;
  }
  function worker(filename:string,args:string[],pid=generateNextPid(),auxiliary=false){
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
        const before={...o,corpFunds:c.funds,playerShares:c.numShares,atStates:states};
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
        if(!ram||home.ramUsed+reservedRam+ram>home.maxRam){auxLaunchFailures++;return 0;}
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
  let next={target:"corp/corp-setup.js",args:["--no-tail"] as string[]};
  let reason="complete";
  try{
    for(let i=0;i<20;i++){
      const name=next.target.replace(/^\//,"");
      if(name==="corp/corp-autopilot.js")break;
      if(name==="corp/corp-round2-buildout.js" && process.env.CORP_R2_START_OUT){
        writeFileSync(process.env.CORP_R2_START_OUT,JSON.stringify({
          role:"official-engine-derived-r2-start",playerSave:JSON.stringify(Player,Replacer),
          allServersSave:saveAllServers(),virtualNow:now,seed,initialStates:states,
          offers,minFunds,peaks,sourceProfile:start,next
        }));
        if(process.env.CORP_FRESH_STOP_BEFORE_R2==="1"){reason="R2 start fixture saved";break;}
      }
      if(name==="corp/corp-round3.js" && process.env.CORP_R3_START_OUT){
        writeFileSync(process.env.CORP_R3_START_OUT,JSON.stringify({
          role:"official-engine-derived-r3-start",playerSave:JSON.stringify(Player,Replacer),allServersSave:saveAllServers(),virtualNow:now,seed,
          initialStates:states,offers,minFunds,peaks,sourceProfile:start
        }));
        if(process.env.CORP_FRESH_STOP_BEFORE_R3==="1"){reason="R3 start fixture saved";break;}
      }
      handoff=null;
      const stageArgs=[...next.args];
      if(name==="corp/corp-round1.js"&&process.env.CORP_R1_MIN_OFFER)stageArgs.push("--round1-min-offer",String(process.env.CORP_R1_MIN_OFFER));
      if(name==="corp/corp-round1.js"&&process.env.CORP_R1_HIGH_GROWTH==="1")stageArgs.push("--round1-high-growth");
      if(name==="corp/corp-round1.js"&&process.env.CORP_R1_CASH_RECOVERY==="1")stageArgs.push("--round1-cash-recovery");
      if(name==="corp/corp-round1.js"&&process.env.CORP_R1_EXACT_FREEZE==="1")stageArgs.push("--round1-exact-freeze");
      if(name==="corp/corp-round1.js"&&process.env.CORP_R1_PREFERRED_OFFER)stageArgs.push("--round1-preferred-offer",String(process.env.CORP_R1_PREFERRED_OFFER),"--round1-adaptive");
      if(name==="corp/corp-round2-wait.js"&&process.env.CORP_FRESH_R2_GOAL)stageArgs.push("--round2-min-offer",String(process.env.CORP_FRESH_R2_GOAL));
      if(name==="corp/corp-round3.js"){
        if(process.env.CORP_R3_MIN_OFFER)stageArgs.push("--r3-min-offer",Number(process.env.CORP_R3_MIN_OFFER) as any);
        if(process.env.CORP_R3_RESERVE_PCT)stageArgs.push("--r3-capital-reserve-pct",Number(process.env.CORP_R3_RESERVE_PCT) as any);
        if(process.env.CORP_R3_ADAPTIVE_TA2==="1")stageArgs.push("--r3-adaptive-ta2");
      }
      const proc=worker(name,stageArgs);
      stages.push({name,ram:proc.ram,states,phase:proc.native.read("/corp-setup-phase.txt"),route:proc.native.read("/corp-setup-route.txt"),args:stageArgs});
      const module=require("./cross-bn-scripts/"+name);await module.main(proc.ns);
      await flushAux();
      for(const f of proc.ws.atExit?.values()??[])f();
      home.ramUsed=0;
      if(!handoff){reason="stage returned without handoff";break;}
      next=handoff;
    }
  }catch(e){if(e===targetStop)reason="requested round reached";else if(e===stop)reason="bounded state limit";else{reason=String(e);console.log("FRESH_ERROR "+String(e));}}
  const c=Player.corporation;
  const result={start,createdFunds,states,ticks,playerCorpIncome:Player.moneySourceA.corporation, gameSeconds:states*2, simulatedWallMs:now-Date.UTC(2026,0,1),reason,auxRuns,auxLaunchFailures,elapsedMs:Math.round(performance.now()-realStarted),stages,offers,peaks,minFunds,partial,keyEvents,tail:log.slice(-18),ending:c&&{funds:c.funds,public:c.public,round:c.fundingRound+1,profit:c.revenue-c.expenses,shares:c.numShares,totalShares:c.totalShares}};
  console.log("FRESH_BN_RESULT "+JSON.stringify(result));
  if(process.env.CORP_FRESH_RESULT)writeFileSync(process.env.CORP_FRESH_RESULT,JSON.stringify(result,null,2));
  expect(createdFunds).toBeGreaterThan(0);
  expect(reason).not.toMatch(/Error:/);
  expect(auxLaunchFailures).toBe(0);
  if(reason==="bounded state limit"&&process.env.CORP_ALLOW_CENSORED==="1")return;
  if(c?.public&&process.env.CORP_IPO_STATE_OUT)writeFileSync(process.env.CORP_IPO_STATE_OUT,JSON.stringify({
      role:"official-engine-derived-ipo-fixture",fixtureSha:process.env.CORP_EXPECTED_SHA256,variant:"cross-bn",
      playerSave:JSON.stringify(Player,Replacer),allServersSave:saveAllServers(),virtualNow:now,seed,initialStates:states,
      privateResult:{...result,shares:c.numShares,totalShares:c.totalShares,playerCorporationIncome:Player.moneySourceA.corporation},
      publicArgs:next.args
  }));
  const beforeR3=process.env.CORP_FRESH_STOP_BEFORE_R3==="1";
  const beforeR2=process.env.CORP_FRESH_STOP_BEFORE_R2==="1";
  const required=beforeR2?1:beforeR3?2:stopRound||3;
  expect(offers.length).toBeGreaterThanOrEqual(required);
  if(process.env.CORP_R1_MIN_OFFER)expect(offers.find(x=>x.round===1)?.funds).toBeGreaterThanOrEqual(Number(process.env.CORP_R1_MIN_OFFER));
  if(required>=2)expect(offers.find(x=>x.round===2)?.funds).toBeGreaterThanOrEqual(Number(process.env.CORP_FRESH_R2_GOAL||7.5e12));
  if(!stopRound&&!beforeR3&&!beforeR2){expect(c?.public).toBe(true);expect(c?.numShares).toBe(300_000_000);expect(c?.totalShares).toBe(node===3?1_500_000_000:1_000_000_000);
  if(process.env.CORP_R3_MIN_OFFER)expect(offers.find(x=>x.round===3)?.funds).toBeGreaterThanOrEqual(Number(process.env.CORP_R3_MIN_OFFER));}
  if(beforeR2)expect(reason).toBe("R2 start fixture saved");
  if(beforeR3)expect(reason).toBe("R3 start fixture saved");
},600000);
