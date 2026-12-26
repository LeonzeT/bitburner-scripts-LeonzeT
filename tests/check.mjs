import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createHash} from 'node:crypto';
const read = f => fs.readFileSync(f, 'utf8');
const index = JSON.parse(read('manifest.json'));
const modules = new Map();
for (const [file, hash] of Object.entries(index)) {
    assert.equal(createHash('sha256').update(read(file)).digest('hex'), hash, file);
    if (!file.endsWith('.js')) continue;
    const hooks = {'stocks/stockmaster.js':'marketSnapshot','daemon/daemon.js':'liveClaims','hacking/hwgw-batcher.js':'scheduleBatch,resolveScripts'};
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
    wget:async(url,f)=>{downloads.push(f); disk.set(f,read(f.includes('sync-manifest')?'manifest.json':f));return true;}};
const sync = await load('sync.js');
await sync.main(ns);
assert(disk.has('Remote/weak-target.js'));
disk.delete('Remote/weak-target.js');
downloads.length=0;
await sync.main(ns);
assert.deepEqual(downloads,['/Temp/sync-manifest.json','Remote/weak-target.js']);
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
for(const [phase,done,expected] of [[6,'false','setup'],[9,'','setup'],[10,'','autopilot'],[6,'true','autopilot']]) {
    disk.set('/corp-setup-phase.txt',String(phase));disk.set('/corp-setup-done.txt',done);
    let launched;
    await corp.main({...ns,corporation:{hasCorporation:()=>true},isRunning:()=>false,getScriptRam:()=>5,
        getServerMaxRam:()=>128,getServerUsedRam:()=>0,run:f=>launched=f});
    assert.equal(launched,'/corp/corp-'+expected+'.js');
}
const batch = await load('hacking/hwgw-batcher.js');
const killed = [], ids = [21,0,23,24];
const mock = {...ns, serverExists:()=>true,getServerMaxRam:()=>64,getServerUsedRam:()=>0,
    getScriptRam:()=>2,exec:()=>ids.shift(),kill:id=>killed.push(id)};
batch.resolveScripts(mock);
assert.equal(batch.scheduleBatch(mock,'n00dles',1,0,Date.now(),{ramPerBatch:8,baseDelays:{w1:0,w2:0,g:0,h:0},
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
    if(f==='Remote/share.js')return false;
    return ns.wget(url,f);
}});
assert(requested.endsWith('/bb-stable-302/Remote/share.js'));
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
await trader.link(()=>stub);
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
