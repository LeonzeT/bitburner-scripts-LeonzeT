// node tests/early-income.mjs
import {managedMode,readAugReserve} from "../Infil/reputation-policy.js";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ap=read('autopilot.js'),hw=read('hacking/hwgw-manager.js');
function fn(src,name,pad='    '){
    const token='function '+name+'(';
    const at=src.indexOf(token);
    assert.ok(at>=0,name);
    return src.slice(src.lastIndexOf('\n',at)+1,src.indexOf('\n'+pad+'}',at)+pad.length+2);
}
// Exercise actual mainLoop order with the non-casino policy calls stubbed.
function boot({money=1000,city='Sector-12',sf=true,free=32,work=null,earned=0,disabled=false,ram=4,chances=[.5,.1,.01,.01]}={}) {
    const player={money,city}, events=[],noop=()=>{};
    const ns={read:()=>'',write:(k,n)=>events.push([k,n]),sleep:noop,getScriptName:()=>'autopilot.js',
        singularity:{getCurrentWork:()=>work,getCrimeChance:n=>chances[['Shoplift','Mug','Deal Drugs','Homicide'].indexOf(n)],
        commitCrime:(crime,focus)=>{assert.equal(focus,false);events.push(crime);work={type:'CRIME',crimeType:crime};return 2000},
        stopAction:()=>{events.push('stop');work=null}}};
    const ctx={readLease:()=>null,installCountdown:0,backgroundRecord:()=>null,backgroundOptions:()=>[],backgroundFaction:()=>null,beginRaidBackground:()=>null,bindRaidBackground:()=>{},clearRaidBackground:()=>false,retainRaidBackground:()=>false,backgroundHolding:()=>false,sameBackgroundWork:()=>false,forgetChangedBackground:()=>false,backgroundNeedsChange:()=>false,selectFactionWorkType:()=>null,ns,player,events,managedMode,readAugReserve,options:{'disable-casino':disabled},unlockedSFs:sf?{4:3}:{},resetInfo:{currentNode:2},
        installedAugmentations:[],reservedPurchase:0,reservingMoneyForDaedalus:false,bitNodeMults:{CrimeMoney:1},
        getPlayerInfo:()=>player,getStocksValue:()=>0,getTimeInAug:()=>1000,getTimeInBitnode:()=>1000,
        getPlayerMoneySources:()=>({sinceInstall:{casino:earned}}),getFreeHomeRam:()=>free,
        helperRam:(ns,...f)=>1.6+f.reduce((n,k)=>n+(k.endsWith('getCurrentWork')?.5:5),0),
        getNsDataThroughFile:(ns,cmd,file,args=[])=>new Function('ns','return '+cmd)({...ns,args}),
        checkOnRunningScripts:()=>events.push('scripts'),getRunningScripts:()=>[],findScriptHelper:noop,
        resolveScript:x=>x,getScriptRamSafe:()=>ram,killScript:(ns,k)=>events.push('kill '+k),
        launchScriptHelper:(ns,k,args)=>{events.push(k);return 1},waitForProcessToComplete:noop,
        checkOnDaedalusStatus:noop,checkIfBnIsComplete:noop,maybeAcceptStaneksGift:noop,maybeInstallAugmentations:noop,
        log:noop,log_once:(ns,s)=>{if(s.includes('deferred'))throw Error(s)},formatMoney:String,updateCachedData:noop,
        corporationBudget:(p,s,f)=>f,shouldWeKeepRunning:()=>true};
    const step=new Function(...Object.keys(ctx),'"use strict";let ranCasino=false,seedActive=false,seedRetry=0,seedInfilPid=0,adaptiveRaidIntent=null;'+
        ['mainLoop','earnCasinoSeed','maybeDoCasino','manageReservedMoney'].map(n=>fn(ap,n)).join('\n')+
        ';return async()=>{seedRetry=0;await mainLoop(ns)}')(...Object.values(ctx));
    return {player,events,step};
}
const b=boot();
await b.step();await b.step();
assert.equal(b.events.filter(x=>x==='Shoplift').length,1);
assert.deepEqual(b.events.slice(0,3),['Shoplift',['reserve.txt',300000],'scripts']);
b.player.money=300000;
await b.step();
assert.ok(b.events.includes('casino.js') && b.events.indexOf('stop')<b.events.indexOf('casino.js'));
for(const scenario of [{sf:false},{free:3},{disabled:true},{earned:1e10},{work:{type:'GRAFTING'}}]) {
    const x=boot(scenario);await x.step();
    assert.ok(x.events.includes('scripts'));
    assert.ok(!x.events.includes('Shoplift')&&!x.events.includes('stop'));
}
const rich=boot({money:300000,ram:0});await rich.step();assert.ok(!rich.events.includes('kill daemon'));
const local=boot({money:100000,city:'Aevum'});await local.step();assert.ok(local.events.includes('casino.js'));
const skilled=boot({chances:[1,1,1,1]});await skilled.step();assert.ok(skilled.events.includes('Homicide'));
const root=new Function('getAllRootedHosts',fn(hw,'crackAllServers','')+';return crackAllServers')(()=>['a','b','c','d']);
const calls=[],owned=new Set();
const mock={fileExists:f=>f==='BruteSSH.exe',hasRootAccess:h=>owned.has(h),
    getServer:h=>({numOpenPortsRequired:{a:0,b:1,c:2,d:2}[h],openPortCount:h==='d'?1:0,ftpPortOpen:h==='d'}),
    brutessh:h=>calls.push('ssh '+h),nuke:h=>{calls.push('nuke '+h);owned.add(h)},print:s=>{throw Error(s)}};
assert.equal(root(mock),3);
assert.deepEqual(calls,['nuke a','ssh b','nuke b','ssh d','nuke d']);
console.log('Early income, casino handoff and HWGW checks passed.');
