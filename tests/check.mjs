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
    const hooks = {'daemon/daemon.js':'liveClaims','hacking/hwgw-batcher.js':'scheduleBatch,resolveScripts'};
    modules.set(file, new vm.SourceTextModule(read(file) + (hooks[file] ? '\nexport {'+hooks[file]+'}' : ''), {identifier:file}));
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
