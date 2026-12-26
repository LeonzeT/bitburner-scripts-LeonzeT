import assert from "node:assert/strict";
import {BACKGROUND,backgroundFaction,rankFactionWork,estimatedFactionRows,rankCrimeWork,rankGymWork,beginRaidBackground,bindRaidBackground,clearRaidBackground,retainRaidBackground,backgroundHolding,backgroundNeedsChange,sameBackgroundWork,forgetChangedBackground,backgroundOptions} from "../Infil/background-work.js";
const player={city:"Sector-12",money:1e9,hp:{max:10},skills:{hacking:100,strength:1,defense:1,dexterity:1,agility:1,charisma:80,intelligence:1137},factions:["A","B"]};
const stats={time:3000,strength_exp:8,defense_exp:8,dexterity_exp:8,agility_exp:8,money:1000};
assert.equal(rankCrimeWork(player,[{name:"Homicide",chance:.1,stats},{name:"Mug",chance:.8,stats:{...stats,time:2000,strength_exp:1,defense_exp:1,dexterity_exp:1,agility_exp:1}}])[0].crimeType,"Homicide");
assert.equal(rankCrimeWork(player,[{name:"Long",chance:1,stats:{...stats,time:20000}}]).length,0);
const ordinaryFaction=rankFactionWork(player,"A",[{type:"hacking",gains:{reputation:1}},{type:"field",gains:{reputation:.8,strExp:1,defExp:1}}],["hacking","field"],"hacking");
assert.equal(ordinaryFaction[0].factionWorkType,"field");
assert.equal(rankFactionWork(player,"A",[{type:"hacking",gains:{reputation:1}},{type:"field",gains:{reputation:.1,defExp:10}}],["hacking","field"],"field")[0].factionWorkType,"hacking");
assert.equal(estimatedFactionRows(player,["hacking","field"]).length,2);
assert.equal(rankGymWork(player,[{location:"Powerhouse Gym",stat:"def",gains:{defExp:4,money:-100}}],100000,120)[0].classType,"def");
assert.equal(rankGymWork(player,[{location:"Powerhouse Gym",stat:"def",gains:{defExp:4,money:-100}}],1000,120).length,0);
assert.deepEqual(backgroundFaction({faction:"B",batch:{repGoals:{A:100,B:50}}},{A:0,B:0},{A:["field"],B:["security"]}),{faction:"B",need:50,workTypes:["security"]});
assert.equal(backgroundFaction({batch:{repGoals:{A:100}}},{A:200},{A:["hacking"]}),null);
function fixture({initial=null,formulas=false}={}){
    let work=initial,events=[],disk=new Map(),live=new Set([1]),immutable=new Map();
    const ns={pid:1,read:k=>disk.get(k)||"",write:(k,v)=>disk.set(k,v),fileExists:()=>formulas,isRunning:p=>live.has(p)};
    const query=async(_ns,command,file,args=[])=>{
        assert.ok(!immutable.has(file)||immutable.get(file)===command,"immutable temp filename reused for another operation: "+file);
        immutable.set(file,command);
        return new Function("ns","return "+command)({
        args,getPlayer:()=>player,getSharePower:()=>1,
        formulas:{work:{factionGains:(p,type,favor)=>({reputation:1,defExp:type==="field"?1:0}),
            gymGains:(p,type,location)=>({defExp:type==="def"?100:1,money:-1})}},
        singularity:{getCurrentWork:()=>work,getFactionFavor:()=>0,getCrimeStats:c=>c==="Homicide"?stats:{...stats,strength_exp:1,defense_exp:1,dexterity_exp:1,agility_exp:1},
            getCrimeChance:()=>.5,
            workForFaction:(f,t,focus)=>{assert.equal(focus,false);events.push(["faction",f,t]);work={type:"FACTION",factionName:f,factionWorkType:t,cyclesWorked:0};return true;},
            commitCrime:(c,focus)=>{assert.equal(focus,false);events.push(["crime",c]);work={type:"CRIME",crimeType:c,cyclesWorked:0};return 3000;},
            gymWorkout:(l,t,focus)=>{assert.equal(focus,false);events.push(["gym",l,t]);work={type:"CLASS",location:l,classType:t,cyclesWorked:0};return true;},
            stopAction:()=>{events.push(["stop"]);work=null;return true;}
        }});};
    const options={player,goal:null,city:"Sector-12",reset:42,duration:20,freeRam:()=>128,requiredRam:()=>8,query,chooseWorkType:()=>"hacking"};
    return {ns,disk,events,options,setWork:w=>work=w,live,work:()=>work,start:over=>beginRaidBackground(ns,{...options,...over}),clear:over=>clearRaidBackground(ns,{...options,...over})};
}
let f=fixture();assert.equal((await f.start()).work.crimeType,"Homicide");
bindRaidBackground(f.ns,8,42);f.live.add(8);assert.equal(await f.clear(),false);assert.equal(f.work().crimeType,"Homicide");
f.live.delete(8);assert.equal(await f.clear(),true);assert.equal(f.work(),null);assert.equal(f.disk.get(BACKGROUND),"");
f=fixture({initial:{type:"CRIME",crimeType:"Mug"}});assert.equal(await f.start(),null);assert.equal(f.events.length,0);
f=fixture({formulas:true});const chosen=await f.start({goal:{action:"rep",faction:"A",need:100,workTypes:["hacking","field"]}});
assert.equal(chosen.work.factionWorkType,"field");f.setWork({type:"FACTION",factionName:"B",factionWorkType:"hacking"});
assert.equal(await f.clear(),false);assert.equal(f.work().factionName,"B");
f=fixture({formulas:true});assert.equal((await f.start()).work.type,"CLASS");assert.equal(f.work().classType,"def");assert.equal(await f.clear(),true);
f=fixture();assert.equal(await f.start({noCrime:true,noGym:true}),null);
f=fixture();await f.start();f.live.delete(1);f.ns.pid=2;assert.equal(await f.clear(),true,"new AP can clean abandoned job record");
f=fixture();await f.start();const record=JSON.parse(f.disk.get(BACKGROUND));f.setWork({type:"CRIME",crimeType:"Homicide",cyclesWorked:0});
assert.equal(await f.clear({now:record.start+40000}),false,"do not stop possibly restarted same-named manual activity");
f=fixture();await f.start();assert.equal(await f.clear({reset:43}),false);assert.equal(f.disk.get(BACKGROUND),"");
// Retain the same work after the first raid, rebind to the next worker,
// and expire a campaign even if repeated raids succeed.
f=fixture();let rec1=await f.start();bindRaidBackground(f.ns,8,42);
assert.equal(retainRaidBackground(f.ns,8,42,true,rec1.start+20000),true);
assert.equal(backgroundHolding(f.ns,42,rec1.start+25000),true);
assert.equal(JSON.parse(f.disk.get(BACKGROUND)).worker,0);
assert.equal(await f.start(),null,"existing job is not restarted");
bindRaidBackground(f.ns,9,42);
assert.equal(retainRaidBackground(f.ns,9,42,true,rec1.start+170000),true);
assert.equal(backgroundHolding(f.ns,42,rec1.start+180001),false);
assert.equal(backgroundNeedsChange(rec1,{backgroundOptions:[]}),false);
assert.equal(backgroundNeedsChange(rec1,{backgroundOptions:[{faction:"A",need:100,workTypes:["field"]}]}),true);
const previousFaction={work:{type:"FACTION",factionName:"A",factionWorkType:"field"}};
assert.equal(backgroundNeedsChange(previousFaction,{backgroundOptions:[{faction:"A",need:50,workTypes:["field"]},{faction:"B",need:200,workTypes:["hacking"]}]}),false);
assert.equal(backgroundNeedsChange(previousFaction,{backgroundOptions:[{faction:"B",need:50,workTypes:["hacking"]}]}),true);
assert.ok(sameBackgroundWork(rec1,f.work()));
assert.equal(forgetChangedBackground(f.ns,{type:"CRIME",crimeType:"Mug"},42),true);
assert.equal(f.disk.get(BACKGROUND),"");
console.log("Crime expected XP, faction tradeoff, immutable temp scripts, retained campaign, goal changes and bounded cleanup passed.");
