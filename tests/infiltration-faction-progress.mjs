import assert from "node:assert/strict";
import { factionProviders,etaRepGoals,selectRepTarget,managedIdleDecision,rankIdleCrime } from "../Infil/faction-progress.js";
import { LEASE } from "../Infil/ui-lease.js";
import {readFileSync} from "node:fs";
// Reproduce the user's 98 gang-provided augmentations masking alternate
// providers. These are not actually owned merely because the gang sells them.
const gangAugs=Array.from({length:98},(_,i)=>"Aug "+i);
const original={"Slum Snakes":gangAugs,Netburners:gangAugs.slice(0,30),CyberSec:gangAugs.slice(30,60),Tian:["NMI"]};
const all=Object.keys(original),owned=gangAugs.slice(0,22);
const legacy=factionProviders(original,all,"Slum Snakes",false);
assert.deepEqual(legacy.Netburners,[]);
const managed=factionProviders(original,all,"Slum Snakes",true);
assert.equal(managed.Netburners.filter(a=>!owned.includes(a)).length,8);
assert.equal(managed.CyberSec.filter(a=>!owned.includes(a)).length,30);
assert.equal(original.Netburners.length,30);
assert.deepEqual(factionProviders(original,all,"Slum Snakes",false,true),managed);
assert.equal(factionProviders({Netburners:[]},all,"Slum Snakes",true),null);
const snapshot={time:100000,decision:{action:"money",faction:"CyberSec",batch:{repGoals:{Netburners:5000,CyberSec:3000,"Slum Snakes":1000}}}};
const context={now:110000,reset:90000,joined:["Netburners","CyberSec","Slum Snakes"],gang:"Slum Snakes",skip:[]};
const goals=etaRepGoals(snapshot,context);assert.equal(goals.length,2);
assert.equal(etaRepGoals(snapshot,{...context,reset:100001}).length,0,"previous augmentation reset snapshot rejected");
assert.equal(etaRepGoals(snapshot,{...context,now:300000}).length,0);
assert.equal(selectRepTarget(goals,{CyberSec:1000,Netburners:4700},{CyberSec:["hacking"],Netburners:["field"]}).faction,"CyberSec");
assert.equal(selectRepTarget(goals,{CyberSec:3000,Netburners:5000},{CyberSec:["hacking"],Netburners:["field"]}),null);
const player={skills:{hacking:50,strength:1,defense:1,dexterity:1,agility:1,charisma:50,intelligence:100},hp:{max:10}};
const stats={time:3000,strength_exp:8,defense_exp:8,dexterity_exp:8,agility_exp:8,money:1000};
assert.equal(rankIdleCrime(player,[{name:"Homicide",chance:.1,stats},{name:"Mug",chance:.8,stats:{...stats,time:2000,strength_exp:1,defense_exp:1,dexterity_exp:1,agility_exp:1}}])[0].crimeType,"Homicide");
function fixture(initial=null){
    let work=initial,events=[],disk=new Map(),paths=new Map(),reps={Netburners:2000,CyberSec:1000};
    const ns={read:k=>disk.get(k)||"",isRunning:pid=>pid===8,fileExists:()=>false};
    const query=async(_ns,command,file,args=[])=>{
        assert.ok(!paths.has(file)||paths.get(file)===command,"immutable temp scripts");paths.set(file,command);
        return new Function("ns","return "+command)({args,read:ns.read,isRunning:ns.isRunning,getSharePower:()=>1,singularity:{
            getCurrentWork:()=>work,getFactionRep:f=>reps[f],getFactionWorkTypes:f=>f==="Netburners"?["field"]:["hacking"],
            getCrimeStats:c=>c==="Homicide"?stats:{...stats,strength_exp:1,defense_exp:1,dexterity_exp:1,agility_exp:1},
            getCrimeChance:()=>.5,
            workForFaction:(f,t,focus)=>{assert.equal(focus,false);events.push(["faction",f,t]);work={type:"FACTION",factionName:f,factionWorkType:t};return true;},
            commitCrime:(c,focus)=>{assert.equal(focus,false);events.push(["crime",c]);work={type:"CRIME",crimeType:c};return 3000;}
        }});
    };
    return {ns,disk,events,reps,setWork:w=>work=w,work:()=>work,call:opt=>managedIdleDecision(ns,{player,query,...opt})};
}
let f=fixture();
let d=await f.call({allowCrime:true,now:1000});assert.equal(d.handled,true);assert.equal(d.work.crimeType,"Homicide");
d=await f.call({allowCrime:true,owned:d.work,now:2000});assert.equal(f.events.length,1,"do not restart same crime while periodically rechecking");
d=await f.call({allowCrime:true,owned:d.work,now:40000});assert.equal(f.events.length,1,"reevaluated rate still prefers same crime");
d=await f.call({goals,owned:d.work,now:45000});assert.equal(d.work.factionName,"CyberSec","new productive rep target replaces managed idle crime");
d=await f.call({goals,owned:d.work});assert.equal(f.events.length,2,"already working for useful faction");
f.reps.CyberSec=3000;
d=await f.call({goals,owned:d.work});assert.equal(d.work.factionName,"Netburners","when rep target met, shift to other real deficit");
f.reps.Netburners=8000;
d=await f.call({goals,owned:d.work,allowCrime:true});assert.equal(d.work.type,"CRIME","all real gaps satisfied, use stat/money income");
f=fixture({type:"CLASS",classType:"Leadership"});d=await f.call({goals,allowCrime:true});assert.equal(d.handled,false);assert.equal(f.events.length,0);
f=fixture();f.disk.set(LEASE,JSON.stringify({pid:8,until:Date.now()+10000}));d=await f.call({goals,allowCrime:true});assert.equal(d.handled,true);assert.equal(f.events.length,0);
f=fixture();d=await f.call({allowCrime:false});assert.equal(d.handled,false);assert.equal(f.events.length,0);
const wff=readFileSync(new URL("../work-for-factions.js",import.meta.url),"utf8"),ap=readFileSync(new URL("../autopilot.js",import.meta.url),"utf8");
assert.match(wff,/dictFactionAugs=factionProviders\(dictFactionAugs,allKnownFactions,playerGang,options\['infiltration-managed'\]/);
assert.match(wff,/Managed idle progression|managedIdleDecision/);
assert.match(ap,/workForFactionsArgs\.push\('--infiltration-managed','--disable-treating-gang-as-sole-provider-of-its-augs'\)/);
console.log("98-aug gang provider regression, live ETA rep gaps, sustained short-crime fallback, useful goal switching and managed UI safeguards passed.");
