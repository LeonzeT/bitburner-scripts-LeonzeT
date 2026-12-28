import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createHash} from 'node:crypto';
const read = f => fs.readFileSync(f, 'utf8');
const index = JSON.parse(read('manifest.json'));
const modules = new Map();
for (const [file, hash] of Object.entries(index)) {
    assert.equal(createHash('sha256').update(read(file).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')).digest('hex'), hash, file);
    if (!file.endsWith('.js')) continue;
    const hooks = {'stocks/stockmaster.js':'marketSnapshot','daemon/daemon.js':'liveClaims,fleetBudget','hacking/hwgw-batcher.js':'scheduleBatch,resolveScripts'};
    modules.set(file, new vm.SourceTextModule(read(file) + (file === 'stocks/stockmaster.js' ? '\nexport function symbols(xs) { allStockSymbols = xs; }' : '') + (hooks[file] ? '\nexport {'+hooks[file]+'}' : ''), {identifier:file}));
}
for (const m of modules.values()) if (m.status === 'unlinked') await m.link((name, parent) => {
    const file = path.posix.resolve('/',path.dirname(parent.identifier),name).slice(1);
    assert(modules.has(file), parent.identifier+' needs '+file);
    return modules.get(file);
});
async function load(file) {
    const m = modules.get(file);
    await m.evaluate();
    return m.namespace;
}
console.log('Linked', modules.size, 'scripts');
const disk = new Map(), downloads = [];
const noop = () => {};
const ns = {getHostname:()=> 'home', tprint:noop, print:noop, disableLog:noop,
    read:f=>disk.get(f)??disk.get(f.startsWith('/')?f.slice(1):f)??'', write:(f,v)=>disk.set(f,v), rm:f=>disk.delete(f),fileExists:f=>disk.has(f),
    wget:async(url,f)=>{const file=url.split('?')[0].split('/bb-stable-302/')[1];downloads.push(file); disk.set(f,read(file));return true;}};
const sync = await load('sync.js');
await sync.main(ns);
assert(disk.has('Remote/weak-target.js'));
disk.delete('Remote/weak-target.js');
downloads.length=0;
await sync.main(ns);
assert.deepEqual(downloads,['manifest.json','Remote/weak-target.js']);
const {liveClaims} = await load('daemon/daemon.js');
const manager = 'hacking/hwgw-manager.js';
const claims = (time,pid=8) => liveClaims(ns,[{pid,filename:manager}],'/'+manager,time).size;
disk.set('/Temp/hwgw-owner.txt','{"pid":8,"time":100}');
for(const [raw,n] of [['[]',0],['bad',0],['["a","a"]',1]]) {
    disk.set('/Temp/hwgw-exec-hosts.txt',raw);
    assert.equal(claims(200),n);
}
assert.equal(claims(70000),0);
assert.equal(claims(200,9),0);
const corp = await load('corp/corp.js');
for(const [phase,done,expected] of [[6,'false','setup'],[9,'','setup'],[10,'','setup'],[6,'true','setup']]) {
    disk.set('/corp-setup-phase.txt',String(phase));disk.set('/corp-setup-done.txt',done);
    let launched;
    await corp.main({...ns,corporation:{hasCorporation:()=>true},isRunning:()=>false,getScriptRam:()=>5,
        args:[],pid:99,ps:()=>[],getScriptName:()=>'/corp/corp.js',getServerMaxRam:()=>128,getServerUsedRam:()=>0,spawn:f=>launched=f});
    assert.equal(launched,'/corp/corp-'+expected+'.js');
}
const batch = await load('hacking/hwgw-batcher.js');
const killed = [], ids = [21,0,23,24];
const mock = {...ns, serverExists:()=>true,getServerMaxRam:()=>64,getServerUsedRam:()=>0,getWeakenTime:()=>1000,
    getScriptRam:()=>2,exec:()=>ids.shift(),kill:id=>killed.push(id)};
batch.resolveScripts(mock);
assert.equal(batch.scheduleBatch(mock,'n00dles',1,0,Date.now()+1000,{weakenTime:1000,ramPerBatch:8,baseDelays:{w1:0,w2:0,g:0,h:0},
    w1Threads:1,w2Threads:1,hackThreads:1,growThreads:1},0,new Set(['node']),0,noop),false);
assert.deepEqual(killed,[21]);
assert.deepEqual(ids,[23,24]);
let msg;
await (await load('hacking/hwgw-hack.js')).main({...ns,args:['n00dles',0,1,'H',0],hack:async()=>2,
    port:{getHandle:()=>({tryWrite:v=>msg=v})}});
assert.equal(msg,'H:1:2.00:n00dles');
console.log('Sync, claims, corporation, partial rollback and worker checks passed');
const help=[];
await (await load('autopilot.js')).main({...ns,getScriptName:()=> 'autopilot.js',args:['--help'],
    flags:()=>{throw Error('help')},tprint:s=>help.push(s)});
assert(help.join('').includes('next-bn'));
console.log('Autopilot help passed');
disk.delete('Remote/share.js');
let requested;
await sync.main({...ns,args:['bb-stable-302'],wget:async(url,f)=>{
    requested=url;
    if(url.includes('Remote/share.js'))return false;
    return ns.wget(url,f);
}});
assert(requested.includes('/bb-stable-302/Remote/share.js'));
assert(!disk.has('Remote/share.js'));
await sync.main(ns);
assert(disk.has('Remote/share.js'));
console.log('Alternate ref and failed download retry passed');

// Reproduce a 32 GB home with 27.45 GB occupied. Prices from v3.0.2 RamCostGenerator.
const costs = {baseCost:1.6,getPlayer:0.5,'singularity.getAugmentationsFromFaction':5,
    'stock.getAskPrice':2,'stock.getBidPrice':2,'stock.getPosition':2,'stock.getVolatility':2.5,
    'stock.getForecast':2.5,'stock.buyStock':2.5};
let free=4.55;
const messages=[];
const home={...ns, args:[], flags:schema=>Object.fromEntries(schema),print:m=>messages.push(m),
    getScriptName:()=> 'work-for-factions.js',getServerMaxRam:()=>32,getServerUsedRam:()=>32-free,
    getFunctionRamCost:k=>{assert(k in costs,k);return costs[k]}};
const helpers=await load('helpers.js');
assert.equal(helpers.factionRam(home),6.6);
assert.equal(helpers.fitsHome(10,4,helpers.factionRam(home)),false);
assert.equal(helpers.fitsHome(10.6,4,helpers.factionRam(home)),true);
await (await load('work-for-factions.js')).main(home);
assert(messages.some(m=>m.includes('Deferred faction')));
const stocks=await load('stocks/stockmaster.js');
free=3.9;
await stocks.main({...home,getScriptName:()=> 'stocks/stockmaster.js'});
assert(messages.some(m=>m.includes('Deferred trading')));
stocks.symbols(['ECP','MGCP']);
const calls=[];
let tick=false;
const fakeRead=async (ctx,code,file,args)=>{
    const api=[...code.matchAll(/ns\.((?:stock\.)?\w+)\(/g)].map(m=>m[1]);
    const ram=helpers.helperRam(ctx,...api);
    assert(ram<=free+1e-9,code);
    calls.push(ram);
    const stock={getAskPrice:()=>tick && calls.length>1?102:101,getBidPrice:()=>99,
        getPosition:()=>[1,95,0,0],getVolatility:()=>0.03,getForecast:()=>0.6};
    return vm.runInNewContext(code,{ns:{args,stock,getPlayer:()=>({money:123})}});
};
for(const fourS of [false,true]) {
    free=4.55;
    calls.length=0;
    const slow=await stocks.marketSnapshot(home,fourS,fakeRead);
    assert.equal(Math.max(...calls),fourS?4.1:3.6);
    free=16;
    calls.length=0;
    const fast=await stocks.marketSnapshot(home,fourS,fakeRead);
    assert.deepEqual(calls,[fourS?13.1:8.1]);
    assert.deepEqual(JSON.parse(JSON.stringify(slow)),JSON.parse(JSON.stringify(fast)));
}
free=4.55;
calls.length=0;
tick=true;
assert.equal(await stocks.marketSnapshot(home,false,fakeRead),null);
console.log('32 GB home: faction deferral, split quotes, 4S, full batches and tick rejection passed');

// Exercise the actual helper generator, including ns.run, rather than only the injected reader.
const spawned=[];
const runtime={...home,ui:{getGameInfo:()=>({versionNumber:44})},sleep:async()=>{},
    stock:{getAskPrice:()=>101,getBidPrice:()=>99,getPosition:()=>[1,95,0,0],
        getForecast:()=>0.6,getVolatility:()=>0.03},getPlayer:()=>({money:123})};
runtime.run=(file,opts,...args)=>{
    const code=runtime.read(file);
    const api=[...code.matchAll(/ns\.((?:stock\.)?\w+)\(/g)].map(m=>m[1]).filter(k=>!['read','write'].includes(k));
    const ram=helpers.helperRam(runtime,...api);
    assert(ram<=free+1e-9,file);
    spawned.push(ram);
    const body=code.slice(code.indexOf('export async function main(ns) {')+'export async function main(ns) {'.length,-1);
    vm.runInNewContext(body,{ns:{...runtime,args},jsonReplacer:helpers.jsonReplacer});
    return spawned.length;
};
const actual=await stocks.marketSnapshot(runtime,false);
assert.equal(actual[0].ECP.ask,101);
assert.equal(actual[1],123);
assert.deepEqual(spawned,[3.6,3.6,3.6,3.6,2.1]);
console.log('Generated stock scripts executed within 4.55 GB');

// Drive stockmaster.main through two rapid ticks and a 4S upgrade. Keep trades simulated.
const trader = new vm.SourceTextModule(read('stocks/stockmaster.js')+'\nexport {purchaseOrder}');
let day=0;
const warnings=[], published=[];
const fakeHelpers={...helpers,instanceCount:async()=>1,getActiveSourceFiles:async()=>({8:2}),
    getStockSymbols:async()=>['ECP','MGCP'],tryGetBitNodeMultipliers:async()=>({}),
    getConfiguration:(_,schema)=>({...Object.fromEntries(schema),mock:true,'pre-4s-min-tick-history':1}),
    getNsDataThroughFile:async(_,code,file,args)=>{
        const market={hasTixApiAccess:()=>true,has4SDataTixApi:()=>day>=2,getMaxShares:()=>1000,
            getAskPrice:()=>101+day,getBidPrice:()=>99+day,getVolatility:()=>0.03,getForecast:()=>0.6};
        return vm.runInNewContext(code,{ns:{args,stock:market,getPlayer:()=>({money:10000}),getResetInfo:()=>({lastNodeReset:0})}});
    }};
const stub=new vm.SyntheticModule(Object.keys(fakeHelpers),function(){
    for(const [key,value] of Object.entries(fakeHelpers))this.setExport(key,value);
});
await trader.link(name=>name.endsWith('/helpers.js')?stub:modules.get(path.posix.resolve('/stocks',name).slice(1)));
await trader.evaluate();
const end=Error('end of ticks');
await assert.rejects(trader.namespace.main({...home,getScriptName:()=> 'stocks/stockmaster.js',
    print:m=>{if(m.includes('unexpected error'))warnings.push(m)},toast:noop,
    write:(f,v)=>{if(f.endsWith('stock-probabilities.txt'))published.push(JSON.parse(v))},
    sleep:async()=>{if(++day>=3)throw end}}),e=>e===end);
assert.deepEqual(warnings,[]);
assert.equal(published.length,3);
console.log('Stockmaster main completed pre-4S, rapid tick and 4S transition');
const quick={timeToCoverTheSpread:()=>1,absReturn:()=>0.01};
const high={timeToCoverTheSpread:()=>8,absReturn:()=>0.03};
assert.equal([high,quick].sort(trader.namespace.purchaseOrder(true))[0],quick);
assert.equal([quick,high].sort(trader.namespace.purchaseOrder(false))[0],high);

// A stale sync receipt is not evidence that local content still matches.
disk.set('Remote/share.js','edited');
await sync.main({...ns,wget:async(url,file)=>{
    if (!url.includes('/Remote/share.js?')) return ns.wget(url,file);
    disk.set(file,'stale CDN response');return true;
}});
assert.equal(disk.get('Remote/share.js'),'edited');
await sync.main(ns);
assert.equal(disk.get('Remote/share.js'),read('Remote/share.js'));
console.log('Stale download rejected and local drift repaired');

const {fleetBudget}=await load('daemon/daemon.js');
assert.equal(fleetBudget(100e6,80e6,{hacking:0,servers:0},0.25),20e6);
assert.equal(fleetBudget(75e6,0,{hacking:0,servers:-25e6},0.25),0);
assert.equal(fleetBudget(1e9,1e9,{},0.25),0);
let cash=10000;
const servers=new Map();
const fleet=await load('fleet.js');
const cloud={getServerLimit:()=>2,getRamLimit:()=>128,getServerNames:()=>[...servers.keys()],
    getServerCost:r=>10*r,getServerUpgradeCost:(h,r)=>10*(r-servers.get(h)),
    purchaseServer:(_,r)=>{cash-=10*r;const h='d'+servers.size;servers.set(h,r);return h},
    upgradeServer:(h,r)=>{cash-=cloud.getServerUpgradeCost(h,r);servers.set(h,r);return true}};
const purchase=budget=>fleet.main({...ns,cloud,args:[budget,8000,JSON.stringify({
    limit:cloud.getServerLimit(),max:cloud.getRamLimit(),hosts:[...servers].map(([name,ram])=>({name,ram})),
    prices:{32:320,64:640,128:1280}})],getServerMoneyAvailable:()=>cash,getServerMaxRam:h=>servers.get(h)});
await purchase(320);await purchase(320);await purchase(320);
assert.deepEqual([...servers.values()],[64,32]);
await purchase(99999);
assert(cash>=8000);
console.log('Fleet bootstrap, incremental upgrade and protected cash passed');

// Recreate a three-member combat gang left on TW across a restart.
const gangScript=new vm.SourceTextModule(read('gangs/gangs.js')+
    '\nexport {wantedPolicy,needsIntervention,crimePhaseMaintenance,pressure}; export async function startup(ns){options=Object.fromEntries(argsSchema);ownedSourceFiles={2:1};await initialize(ns)}');
const members=['A','B','C'].map(name=>({name,task:'Territory Warfare',str:37,def:37,dex:37,agi:37,cha:12,hack:1}));
const gangInfo={faction:'Slum Snakes',isHacking:false,territory:1/7,respect:1,wantedLevel:1,
    wantedPenalty:0.5,wantedLevelGainRate:0,respectGainRate:0,moneyGainRate:0,respectForNextRecruit:5};
const tasks={'Mug People':{baseRespect:0.00005,baseWanted:0.00005,baseMoney:3.6,strWeight:25,defWeight:25,dexWeight:25,agiWeight:10,chaWeight:15,hackWeight:0,difficulty:1},
    'Vigilante Justice':{baseWanted:-0.001,hackWeight:20,strWeight:20,defWeight:20,dexWeight:20,agiWeight:20,chaWeight:0,difficulty:1}};
const gang={inGang:()=>true,getMemberNames:()=>members.map(m=>m.name),getGangInformation:()=>({...gangInfo}),
    getEquipmentNames:()=>[],getTaskNames:()=>Object.keys(tasks),getTaskStats:t=>tasks[t],
    getMemberInformation:n=>({...members.find(m=>m.name===n)}),getAscensionResult:()=>null,
    setMemberTask:(n,t)=>{members.find(m=>m.name===n).task=t;return true}};
const gangHelpers={...helpers,tryGetBitNodeMultipliers:async()=>({GangSoftcap:1}),
    getNsDataThroughFile:async(_,code,file,args)=>vm.runInNewContext(code,{ns:{gang,args,getResetInfo:()=>({currentNode:2})}})};
const gangStub=new vm.SyntheticModule(Object.keys(gangHelpers),function(){
    for(const [key,value] of Object.entries(gangHelpers))this.setExport(key,value);
});
await gangScript.link(name=>name.endsWith('/helpers.js')?gangStub:modules.get(path.posix.resolve('/gangs',name).slice(1)));
await gangScript.evaluate();
await gangScript.namespace.startup({...ns,sleep:async()=>{gangInfo.respect+=0.01}});
console.log('Starter gang',members.map(m=>m.task));
assert(members.every(m=>m.task!=='Territory Warfare'));
assert(members.some(m=>m.task==='Mug People'));

const hw=await load('hacking/hwgw-manager.js');
const state=new Map([['/Temp/pserv-list.txt','[]'],['/Temp/hackdata-cache.txt',JSON.stringify({n00dles:{hackPct:0.001,hackChance:1}})],
    ['/Temp/bitNode-multipliers.txt',JSON.stringify({ScriptHackMoney:1,ScriptHackMoneyGain:1,ServerWeakenRate:1,ServerGrowthRate:1})]]);
const launches=[];
let sleeps=0;
const sim={...ns,read:f=>state.get(f)||'',write:(f,v)=>state.set(f,v),pid:8,atExit:noop,flags:Object.fromEntries,args:[],ps:()=>[],
    fileExists:f=>f.endsWith('.js'),getScriptRam:()=>1.75,scan:h=>h==='home'?['n00dles']:['home'],
    getServerMaxRam:()=>64,getServerUsedRam:()=>0,hasRootAccess:()=>true,serverExists:()=>true,scp:()=>true,
    getPlayer:()=>({skills:{hacking:90}}),getHackingLevel:()=>90,getServerMaxMoney:h=>h==='home'?0:1750000,
    getServerRequiredHackingLevel:()=>1,getServerMinSecurityLevel:()=>1,getServerGrowth:()=>100,getWeakenTime:()=>10000,
    format:{ram:String,number:String},exec:(file,h,n,...args)=>{launches.push([file,...args]);return launches.length},
    isRunning:()=>false,sleep:async()=>{if(++sleeps>2)throw end}};
await assert.rejects(hw.main(sim),e=>e===end);
assert.deepEqual(JSON.parse(state.get('/Temp/hwgw-exec-hosts.txt')),['n00dles']);
const started=launches.find(([file])=>file.endsWith('hwgw-batcher.js'));
assert(started,JSON.stringify(launches));
assert(started[started.indexOf('--hack-percent')+1]<0.25);
console.log('HWGW manager started a smaller batch on rooted world RAM');

// A running XP grind must use newly purchased RAM, not just its start-up list.
let pass=0;
const xpRuns=[];
const xpFiles=new Map([['/Temp/pserv-list.txt','["d0"]']]);
const xp={...sim,args:['n00dles'],read:f=>xpFiles.get(f)??'',write:(f,v)=>xpFiles.set(f,v),
    getServerSecurityLevel:()=>1,getServerMaxRam:h=>h==='home'?0:32,scan:()=>[],
    exec:(file,h,n)=>{if(file.endsWith('xp-weaken-loop.js'))xpRuns.push(h);return 1},
    getServerUsedRam:h=>xpRuns.includes(h)?32:0,
    sleep:async()=>{
        if(pass++)throw end;
        xpFiles.set('/Temp/pserv-list.txt','["d0","d1"]');
        xpFiles.set('/Temp/fleet-change.txt','2');
    }};
await assert.rejects((await load('hacking/xp-grind.js')).main(xp),e=>e===end);
assert.deepEqual(xpRuns,['d0','d1']);
console.log('XP grind added the new server without replacing the existing worker');

// The home upgrader must complete without starting any temporary process.
const upgradeTask=await load('Tasks/ram-manager.js');
async function upgradeScenario(balance,reserve,prices,otherSpend=0) {
    let ram=32, purchases=0;
    await upgradeTask.main({...ns,args:[],getScriptName:()=> 'Tasks/ram-manager.js',
        flags:()=>({budget:0.5,reserve}),toast:noop,run:()=>assert.fail('unexpected temporary script'),
        getServerMoneyAvailable:()=>balance,getServerMaxRam:()=>ram,
        singularity:{getUpgradeHomeRamCost:()=>prices[purchases]??Infinity,
            upgradeHomeRam:()=>{balance-=prices[purchases++];ram*=2;return true}},
        sleep:async()=>{balance-=otherSpend}});
    return {ram,purchases,balance};
}
assert.deepEqual(await upgradeScenario(1000,0,[100,200,400]),{ram:128,purchases:2,balance:700});
assert.equal((await upgradeScenario(1000,950,[100])).purchases,0);
assert.equal((await upgradeScenario(1000,500,[100,200],250)).purchases,1);
assert.equal(helpers.fitsHome(4.55,6.25,0),false);
assert.equal(helpers.fitsHome(6.25,6.25,0),true);
console.log('Home RAM upgrades passed with no helper launches, including budget and reserve checks');

const policyTest=gangScript.namespace;
for (const [w,mode] of [[9,'productive'],[10,'gradual'],[29,'gradual'],[30,'active'],[50,'active'],[51,'aggressive']]) {
    const info={wantedLevel:w,respect:1000-w,wantedLevelGainRate:-0.0292,respectGainRate:0};
    assert.equal(policyTest.wantedPolicy(info).mode,mode);
    assert(!policyTest.needsIntervention(info));
}
assert.equal(policyTest.wantedPolicy({wantedLevel:1,respect:1}).mode,'productive');
const recoveryLogs=[];
const recoveryNS={...ns,print:m=>recoveryLogs.push(m)};
Object.assign(gangInfo,{wantedLevel:25.6,respect:200,wantedLevelGainRate:-0.0292,respectGainRate:0});
const jobs=()=>members.map(m=>m.task);
const beforeRecovery=jobs();
await policyTest.crimePhaseMaintenance(recoveryNS);
assert.deepEqual(jobs(),beforeRecovery);
assert.equal(recoveryLogs.length,0);
gangInfo.wantedLevelGainRate=0.1;
gangInfo.respectGainRate=2;
await policyTest.crimePhaseMaintenance(recoveryNS);
assert.deepEqual(jobs(),beforeRecovery);
assert.equal(recoveryLogs.length,0);
gangInfo.respectGainRate=0;
tasks['Mug People'].baseWanted=0.5;
await policyTest.crimePhaseMaintenance(recoveryNS);
assert.equal(jobs().filter(t=>t==='Vigilante Justice').length,1);
assert.equal(recoveryLogs.length,1);
for(const m of members)m.task='Train Combat';
await policyTest.crimePhaseMaintenance(recoveryNS);
assert.equal(recoveryLogs.length,1);
gangInfo.respect=3000;
assert(!policyTest.needsIntervention(gangInfo));
console.log('Wanted recovery thresholds, negative-rate replay, respect growth, single correction and no-candidate silence passed');
