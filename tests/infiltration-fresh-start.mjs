import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {readAugReserve} from "../Infil/reputation-policy.js";
import {runSession} from "../Infil/direct-infil.js";
const ap=readFileSync(new URL("../autopilot.js",import.meta.url),"utf8");
const fn=(source,name)=>{const at=source.indexOf('function '+name+'(');assert.ok(at>=0,name);return source.slice(source.lastIndexOf('\n',at)+1,source.indexOf('\n    }',at)+6);};
function fixture({homeRam=32,cash=10.082e9,sf=true,casino=true,node=2,free=25,reserve=300000}={}){
    let ram=homeRam,actions=[];
    const ns={getServerMaxRam:()=>ram,read:()=>String(reserve)};
    const player={money:cash};
    const ctx={ns,player,Date:{now:()=>1e6},unlockedSFs:sf?{4:3}:{},ranCasino:casino,options:{'disable-casino':false},
        resetInfo:{currentNode:node},reservedPurchase:0,reservingMoneyForDaedalus:false,readAugReserve,getFreeHomeRam:()=>free,
        getScriptRamSafe:()=>6.25,launchScriptHelper:(ns,file,args)=>{actions.push({file,args});ram=512;return 5;},
        waitForProcessToComplete:()=>{},log:()=>{}};
    const call=new Function(...Object.keys(ctx),'let nextInfilRamCheck=0;'+fn(ap,"ensureInfiltrationHeadroom")+';return ()=>ensureInfiltrationHeadroom(ns,player);')(...Object.values(ctx));
    return {call,actions};
}
let f=fixture();assert.equal(await f.call(),true);assert.deepEqual(f.actions[0],{file:"Tasks/ram-manager.js",args:["--budget",.1,"--reserve",550e6,"--max-ram",512]});
assert.equal(await f.call(),false);
for(const scenario of [{sf:false},{casino:false},{node:8},{homeRam:512},{cash:1e6},{free:3},{reserve:11e9}]){
    const t=fixture(scenario);assert.equal(await t.call(),false,JSON.stringify(scenario));assert.equal(t.actions.length,0);
}
assert.ok(ap.indexOf('await ensureInfiltrationHeadroom(ns,player)')<ap.indexOf('await checkOnRunningScripts(ns, player)'));
assert.ok(ap.includes("const priorityScratch=preparingNmi?16:0"));
// Test the actual ram-manager cap with actual-cost progression (mocked API).
let ram=32,spent=0;
const managerSource=readFileSync(new URL("../Tasks/ram-manager.js",import.meta.url),"utf8").replace(/^import.*\n/gm,'').replace(/export /g,'');
const ns={getServerMoneyAvailable:()=>10.082e9-spent,getServerMaxRam:()=>ram,read:()=>"",sleep:()=>{},singularity:{
    getUpgradeHomeRamCost:()=>Math.round(10083000*(ram/32)**Math.log2(3.16)),
    upgradeHomeRam:()=>{spent+=ns.singularity.getUpgradeHomeRamCost();ram*=2;return true;}
}};
const manager=new Function("getConfiguration","formatMoney","formatRam","log",managerSource+";return main;")(
    ()=>({budget:.1,reserve:550e6,"max-ram":512}),String,String,()=>{});
await manager(ns);assert.equal(ram,512);assert.ok(spent<550e6);
// Only the precise faction-invitation defer button is clicked, no join.
let time=0,invited=true,deferred=0,city=0;
const button=(text,handler)=>({textContent:text,disabled:false,isConnected:true,"__reactProps$test":{onClick:handler}});
const doc={querySelector:q=>q==="#terminal-input"&&!invited?{}:null,querySelectorAll(q){
    if(q==="h1,h2,h3,h4,h5,h6")return invited?[{textContent:"You received a faction invitation."}]:[];
    if(q==="button")return invited?[button("Decide later",()=>{invited=false;deferred++;}),button("Join",()=>{throw Error("must not join")})]:[];
    if(q==='button,[role="button"]')return !invited?[button("City",()=>city++)]:[];
    return [];
}};
await runSession(doc,{sleep:async n=>time+=n,now:()=>time,log:()=>{},company:"Joe's Guns",bootstrap:true,priority:true,waitMs:500});
assert.equal(deferred,1);assert.equal(city,1);
console.log("Fresh BN headroom, capped real ram-manager control function, invitation deferral, and prior startup behavior passed.");
