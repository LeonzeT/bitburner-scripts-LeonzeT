import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { Player, loadPlayer, setPlayer } from "../../src/Player";
import { initBitNodeMultipliers } from "../../src/BitNode/BitNode";
import { loadAllServers, saveAllServers } from "../../src/Server/AllServers";
import { gameCyclesPerCorpStateCycle, secondsPerMarketCycle } from "../../src/Corporation/data/Constants";
import { initGameEnvironment, setupBasicTestingEnvironment } from "./Utilities";
import { Replacer } from "../../src/utils/GenericReviver";

initGameEnvironment();

test("restore real disposable checkpoint in official engine and advance normal cycles", () => {
  setupBasicTestingEnvironment();
  const raw = readFileSync(process.env.CORP_CHECKPOINT!);
  expect(createHash("sha256").update(raw).digest("hex")).toBe(process.env.CORP_EXPECTED_SHA256);
  const save = JSON.parse(gunzipSync(raw).toString()).data;
  setPlayer(loadPlayer(save.PlayerSave));
  loadAllServers(save.AllServersSave);
  initBitNodeMultipliers();
  const corp = Player.corporation!;
  const tobacco = corp.divisions.get("Tobacco")!;
  const savedCorp=JSON.parse(save.PlayerSave).data.corporation.data;
  const savedTobacco=savedCorp.divisions.data.find(([n]:[string,unknown])=>n==="Tobacco")[1].data;
  expect(corp.name).toBe(savedCorp.name);
  expect(corp.fundingRound).toBe(3);
  expect(corp.public).toBe(false);
  expect(corp.numShares).toBe(savedCorp.numShares);
  expect(tobacco.researchPoints).toBeCloseTo(savedTobacco.researchPoints);
  const rp = tobacco.researchPoints;
  const funds = corp.funds;
  for (let i=0;i<25;i++){
    corp.storeCycles(gameCyclesPerCorpStateCycle);
    corp.process();
  }
  console.log(JSON.stringify({ kind:"official-engine-smoke",marketCycles:5, gameSeconds:5*secondsPerMarketCycle,rpBefore:rp,rpAfter:tobacco.researchPoints,rpPerGameSecond:(tobacco.researchPoints-rp)/(5*secondsPerMarketCycle),fundsBefore:funds,fundsAfter:corp.funds,profit:corp.revenue-corp.expenses}));
  expect(tobacco.researchPoints).toBeGreaterThan(rp);
  expect(Number.isFinite(corp.funds)).toBe(true);
});

import { GetServerOrThrow } from "../../src/Server/AllServers";
import { RunningScript } from "../../src/Script/RunningScript";
import { WorkerScript } from "../../src/Netscript/WorkerScript";
import { NetscriptFunctions } from "../../src/NetscriptFunctions";
import type { ScriptFilePath } from "../../src/Paths/ScriptFilePath";
import { generateNextPid } from "../../src/Netscript/Pid";

test("run pinned private and public corporation scripts on unmodified official game engine", async () => {
  setupBasicTestingEnvironment();
  const data = JSON.parse(gunzipSync(readFileSync(process.env.CORP_CHECKPOINT!)).toString()).data;
  setPlayer(loadPlayer(data.PlayerSave));
  loadAllServers(data.AllServersSave);
  initBitNodeMultipliers();
  const corp = Player.corporation!;
  const tobacco = corp.divisions.get("Tobacco")!;
  const home = GetServerOrThrow("home");
  const saveHash = createHash("sha256").update(readFileSync(process.env.CORP_CHECKPOINT!)).digest("hex");
  expect(saveHash).toBe(process.env.CORP_EXPECTED_SHA256);
  expect(corp.public).toBe(false);
  const initialFunds = corp.funds;
  const initialShares = corp.numShares;
  const totalSharesBeforeIpo = corp.totalShares;
  expect(corp.fundingRound).toBe(3);
  expect(tobacco.researched.has("Market-TA.II" as any)).toBe(false);
  const initialRp = tobacco.researchPoints;
  const initialStoredCycles = corp.storedCycles;
  let virtualNow = Number(JSON.parse(data.PlayerSave).data.lastUpdate);
  const startTime = virtualNow;
  let states = 0, targetStates = Number(process.env.CORP_MAX_PRIVATE_STATES || 100000);
  let timerCarry = 0;
  let randomSeed = 12345678;
  // Fixed reproducible market randomness; no economic values are rewritten.
  jest.spyOn(Math,"random").mockImplementation(() => {
    randomSeed = (Math.imul(randomSeed,1664525) + 1013904223) >>> 0;
    return randomSeed / 4294967296;
  });
  jest.spyOn(Date,"now").mockImplementation(() => virtualNow);
  const stop = new Error("HARNESS_LIMIT");
  let handoff: {target:string,args:unknown[]} | null = null;
  let stopped = false;
  const log: string[] = [];
  const trace: unknown[] = [];
  const summaries = [];
  function tick() {
    if (states >= targetStates) { stopped = true; throw stop; }
    virtualNow += 200-timerCarry;
    timerCarry=0;
    corp.storeCycles(1);
    const advanced = corp.storedCycles >= gameCyclesPerCorpStateCycle;
    corp.process();
    if (advanced) {
      states++;
      if (states % 2500 === 0) {
        const sample = {states, simulatedGameSeconds:states*2,rp:tobacco.researchPoints,funds:corp.funds,profit:corp.revenue-corp.expenses,public:corp.public};
        trace.push(sample); console.log("ENGINE_PROGRESSION "+JSON.stringify(sample));
      }
    }
    return advanced;
  }
  function report(kind: string, ns: any) {
    const snapshot = JSON.parse(ns.read("/Temp/corp-supply-chain.txt") || "null");
    const fundsSource = ns.getMoneySources().sinceInstall.corporation;
    return {kind,states,simulatedGameSeconds:states*2, simulatedWallMs:virtualNow-startTime, rp:tobacco.researchPoints,ta2:tobacco.researched.has("Market-TA.II" as any),public:corp.public,funds:corp.funds,profit:corp.revenue-corp.expenses,shares:corp.numShares,totalShares:corp.totalShares,dividendRate:corp.dividendRate,playerDividends:fundsSource, routes:snapshot && {stage:snapshot.stage,expected:snapshot.expected,ready:snapshot.ready,rows:snapshot.rows?.length,allOK:snapshot.rows?.every((x:any)=>x.ok)}, products:snapshot?.rows?.filter((x:any)=>x.to==="Tobacco").map((x:any)=>({city:x.city, products:x.products?.map((p:any)=>({name:p.name,base:p.baseRating,effective:p.effectiveRating,produced:p.produced,sold:p.sold}))}))};
  }
  function nativeWorker(filename:string, args:string[]) {
    const script = home.scripts.get(filename as ScriptFilePath)!;
    const ram = script.getRamUsage(home.scripts)!;
    expect(ram).toBeGreaterThan(0);
    expect(home.maxRam).toBeGreaterThanOrEqual(ram);
    home.ramUsed = ram;
    const running = new RunningScript(script,ram,args);
    const worker = new WorkerScript(running,generateNextPid(),NetscriptFunctions);
    const actual = worker.vars!;
    const realApi = actual.corporation;
    const capProxy = new Proxy({}, {get(_t,k) {
      if (k === "nextUpdate") return async () => {
        if (stopped) throw stop;
        const p = realApi.nextUpdate(); // native promise resolved by native Corporation.process
        while(!tick()) { /* advance ordinary 200 ms engine ticks */ }
        return p;
      };
      return Reflect.get(realApi,k);
    }});
    const ns = new Proxy({}, {get(_t,k) {
      if (k === "corporation") return capProxy;
      if (k === "ui") return {openTail() { /* display-only in headless harness */ }};
      if (k === "print" || k === "tprint") return (m:unknown) => {
        const s=String(m);log.push(s);
        if(/Researched "Market-TA.II"|Went public|Setup complete|Corp manager started|Corp sequential handoff|already running|handoff waiting/.test(s)) console.log("SCRIPT "+s);
      };
      if(k === "spawn") return (target:string,_opts:unknown,...args:unknown[]) => {handoff={target,args};return 1;};
      if(k === "sleep" || k === "asleep") return async (ms:number) => {
        if(stopped)throw stop;
        let remaining=Math.max(0,ms);
        while(remaining>=200-timerCarry){remaining-=200-timerCarry;tick();}
        virtualNow+=remaining;timerCarry+=remaining;
        return true;
      };
      return Reflect.get(actual,k);
    }});
    return {ns,actual,worker,ram};
  }
  const priv = nativeWorker("corp/corp-round3.js",["--no-tail"]);
  const privateMain = require("./checkpoint-scripts/corp/corp-round3.js").main;
  const realStarted = performance.now();
  await privateMain(priv.ns);
  const privateResult = report("private-handoff",priv.actual);
  console.log("OFFICIAL_ENGINE_PRIVATE "+JSON.stringify({initialFunds,initialRp,initialStoredCycles,actualRam:priv.ram,handoff,result:privateResult,durationMs:Math.round(performance.now()-realStarted)}));
  expect(corp.public).toBe(true);
  expect(tobacco.researched.has("Market-TA.II" as any)).toBe(true);
  expect(corp.issuedShares).toBe(0);
  expect(corp.numShares).toBe(initialShares);
  expect(corp.totalShares).toBe(totalSharesBeforeIpo);
  expect(handoff).not.toBeNull();
  expect(handoff!.target.replace(/^\//,"")).toBe("corp/corp-autopilot.js");
  // Release private worker exactly as the production handoff does, while running
  // the public worker in the same engine state. Actual game actions remain native.
  for(const f of priv.worker.atExit?.values() ?? []) f();
  home.ramUsed=0;
  if (process.env.CORP_IPO_STATE_OUT) {
    // Official runtime serialization: private generated test fixture only, not a game save.
    writeFileSync(process.env.CORP_IPO_STATE_OUT, JSON.stringify({
      role:"official-engine-derived-ipo-fixture", sourceCheckpointSha:saveHash,
      playerSave:JSON.stringify(Player,Replacer), allServersSave:saveAllServers(),
      virtualNow, seed:randomSeed, initialStates:states, privateResult
    }));
  }
  const publicStart=states;
  const divBefore = Number(priv.actual.getMoneySources().sinceInstall.corporation);
  targetStates=publicStart+1000; // 200 complete market cycles / 33.3 minutes game-time
  const pub = nativeWorker("corp/corp-autopilot.js",handoff!.args as string[]);
  const publicMain = require("./checkpoint-scripts/corp/corp-autopilot.js").main;
  try { await publicMain(pub.ns); } catch (e) { if(e!==stop)throw e; }
  const publicResult=report("public-run",pub.actual);
  const dividends=Number(publicResult.playerDividends)-divBefore;
  console.log("OFFICIAL_ENGINE_PUBLIC "+JSON.stringify({actualRam:pub.ram,publicStates:states-publicStart,dividends,result:publicResult,durationMs:Math.round(performance.now()-realStarted),trace,tail:log.slice(-10)}));
  expect(corp.public).toBe(true);
  expect(dividends).toBeGreaterThan(0);
  expect(publicResult.routes?.ready).toBe(true);
  expect(publicResult.routes?.allOK).toBe(true);
}, 180000);
