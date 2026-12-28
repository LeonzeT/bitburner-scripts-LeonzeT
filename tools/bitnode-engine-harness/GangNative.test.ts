import {readFileSync,writeFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {resolve} from "node:path";
import {Player} from "../../src/Player";
import {enterBitNode} from "../../src/RedPill";
import {getDefaultBitNodeOptions} from "../../src/BitNode/BitNodeUtils";
import {GetServerOrThrow} from "../../src/Server/AllServers";
import {RunningScript} from "../../src/Script/RunningScript";
import {WorkerScript} from "../../src/Netscript/WorkerScript";
import {NetscriptFunctions} from "../../src/NetscriptFunctions";
import {generateNextPid} from "../../src/Netscript/Pid";
import {GangPromise} from "../../src/Gang/Gang";
import {FactionName} from "../../src/Enums";
import type {ScriptFilePath} from "../../src/Paths/ScriptFilePath";
import {initGameEnvironment,setupBasicTestingEnvironment} from "./Utilities";
initGameEnvironment();
test("native gang manager post-eligibility benchmark",async()=>{
  setupBasicTestingEnvironment();
  const raw=readFileSync(process.env.GANG_PROFILE!);
  const old=JSON.parse(JSON.parse(gunzipSync(raw).toString()).data.PlayerSave).data;
  Player.sourceFiles.clear();
  for(const [n,l] of old.sourceFiles.data)Player.sourceFiles.set(n,l);
  let now=Date.UTC(2026,0,1), seed=Number(process.env.GANG_SEED||12345678)>>>0, cycles=0,carry=0;
  const originalNow=Date.now,originalRandom=Math.random;
  Date.now=()=>now;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const hours=Number(process.env.GANG_HOURS||8),maxCycles=hours*18000;
  try {
    const node=Number(process.env.GANG_NODE||2);
    enterBitNode(true,Player.bitNodeN,node,getDefaultBitNodeOptions());
    const baseCash=Player.money;
    const extra=Number(process.env.GANG_CASH||0);
    if(extra)Player.gainMoney(extra,"other");
    // Eligibility fixture: faction membership and access prerequisite. No gang, members, respect, or xp gifted.
    const faction=process.env.GANG_FACTION==="hacking"?FactionName.TheBlackHand:FactionName.SlumSnakes;
    if(!Player.factions.includes(faction))Player.factions.push(faction);
    if(node!==2)Player.karma=-54000;
    const home=GetServerOrThrow("home");
    home.maxRam=1024;
    const variant=process.env.GANG_VARIANT||"baseline";
    const path="gang-manager.js" as ScriptFilePath;
    home.writeToScriptFile(path,readFileSync(resolve(__dirname,"gang-native-scripts",variant+".js"),"utf8"));
    const script=home.scripts.get(path)!;
    const ws=new WorkerScript(new RunningScript(script,1024,[]),generateNextPid(),NetscriptFunctions);
    const native=ws.vars!,gapi=native.gang;
    const logs:string[]=[], milestones:any={}, samples:any[]=[], memberSet=new Set<string>();
    let known=0,deaths=0,recruits=0,ascensions=0,updates=0;
    const startCash=Player.money;
    const thresholds=[1e6,1e7,1e8,1e9,1e10,150e9];
    const snap=()=>{const info=gapi.getGangInformation(),names=gapi.getMemberNames();const members=names.map(n=>gapi.getMemberInformation(n));return {hours:cycles/18000,cash:Player.money,gross:Player.moneySourceA.gang,expense:Player.moneySourceA.gang_expenses,net:Player.money-startCash,members:names.length,rep:info.respect,territory:info.territory,power:info.power,wantedPenalty:info.wantedPenalty,rate:info.moneyGainRate*5,ascensions,deaths,averageDef:members.reduce((a,m)=>a+m.def,0)/Math.max(members.length,1),factionRep:native.singularity.getFactionRep(faction)}};
    let nextSample=0;
    function tick(){now+=200-carry;carry=0;cycles++;if(!Player.gang)return;
      const prev=Player.gang.members.length;
      Player.gang.process(1);
      if(Player.gang.members.length<prev)deaths+=prev-Player.gang.members.length;
      const net=Player.money-startCash;
      for(const target of thresholds)if(net>=target&&milestones[target]==null)milestones[target]=cycles/18000;
      if(cycles>=nextSample){samples.push(snap());nextSample=cycles+4500;console.log("GANG_PROGRESS "+JSON.stringify(samples.at(-1)));}
    }
    const gang=new Proxy({}, {get(_t,k){
      if(k==="nextUpdate")return async()=>{const p=gapi.nextUpdate();do{tick()}while(GangPromise.promise!==null);updates++;return p};
      if(k==="recruitMember")return(n:string)=>{const r=gapi.recruitMember(n);if(r)recruits++;return r};
      if(k==="ascendMember")return(n:string)=>{const r=gapi.ascendMember(n);if(r)ascensions++;return r};
      return Reflect.get(gapi,k);
    }});
    const ns=new Proxy({}, {get(_t,k){
      if(k==="__end")return cycles>=maxCycles||Player.money-startCash>=Number(process.env.GANG_STOP_NET||Infinity);
      if(k==="gang")return gang;
      if(k==="print"||k==="tprint")return(x:unknown)=>{logs.push(String(x));if(String(x).startsWith("WARNING: Gang cycle"))console.log("GANG_WARNING "+String(x));if(logs.length>1000)logs.splice(0,500)};
      if(k==="sleep"||k==="asleep")return async(ms:number)=>{let left=Math.max(0,ms);while(left>=200-carry){left-=200-carry;tick()}now+=left;carry+=left;return true};
      return Reflect.get(native,k);
    }});
    const entry=require("./gang-native-scripts/"+variant+".js");
    await entry.main(ns);
    const out={variant,node,faction,hours,seedInitial:Number(process.env.GANG_SEED||12345678),seedFinal:seed,baseCash,extra,startCash,sourceFiles:[...Player.sourceFiles],milestones,final:snap(),samples,recruits,updates,logs,latencyMs:Number(process.env.GANG_HELPER_LATENCY_MS||0),stopNet:Number(process.env.GANG_STOP_NET||0),options:JSON.parse(process.env.GANG_OPTIONS||'{}')};
    writeFileSync(process.env.GANG_OUTPUT!,JSON.stringify(out,null,2));
    console.log("GANG_FINAL "+JSON.stringify({milestones,final:out.final,recruits,updates}));
    expect(recruits).toBeGreaterThan(2);
    expect(Player.gang?.facName).toBe(faction);
  } finally { Date.now=originalNow; Math.random=originalRandom; }
},180000);
