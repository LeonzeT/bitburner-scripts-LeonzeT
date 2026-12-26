import assert from 'node:assert/strict';
import {main as managerMain} from '../hacking/hwgw-manager.js';
import {main as batcherMain} from '../hacking/hwgw-batcher.js';
import {main as prepMain} from '../hacking/hwgw-prep.js';
import {ensureTargetPrepped,reconcileTargetControllers,targetProcesses} from '../hacking/hwgw-lifecycle.js';

const manager='/hacking/hwgw-manager.js';
const paths={batcher:'/hacking/hwgw-batcher.js',prep:'/hacking/hwgw-prep.js',
    workers:['/hacking/hwgw-hack.js','/hacking/hwgw-grow.js','/hacking/hwgw-weaken.js']};
const rec=(pid,filename,args=[],threads=1,host='home')=>({pid,filename,args,threads,host});
const noop=()=>{};
const stop=new Error('simulation complete');
const flags=(schema,args=[])=>{
    const f=Object.fromEntries(schema);
    for(const k of Object.keys(f)){
        const i=args.indexOf('--'+k);
        if(i>=0) f[k]=typeof f[k]==='boolean'?true:Number(args[i+1]);
    }
    return f;
};
const fixture=(records=[],{force='n00dles',prior=[],args=[],onSleep=noop}={})=>{
    const files=new Map([
        ['/script-paths.json',JSON.stringify({'hwgw-manager':manager,'hwgw-batcher':paths.batcher,'hwgw-prep':paths.prep,
            'hwgw-hack':paths.workers[0],'hwgw-grow':paths.workers[1],'hwgw-weaken':paths.workers[2]})],
        ['/Temp/hwgw-force-target.txt',force],['/Temp/hwgw-status.txt',JSON.stringify({targets:prior})],
        ['/Temp/hwgw-exec-hosts.txt','["node"]'],['/Temp/pserv-list.txt','["node"]'],
        ['/Temp/bitNode-multipliers.txt',JSON.stringify({ScriptHackMoney:1,ScriptHackMoneyGain:1,ServerWeakenRate:1,ServerGrowthRate:1})],
    ]);
    const active=new Map(records.map(p=>[p.pid,p])), launched=[], killed=[], prints=[];
    let next=1000, tick=0;
    const ns={
        pid:100,args,flags:s=>flags(s,args),getHostname:()=> 'home',
        disableLog:noop,print:s=>prints.push(s),tprint:s=>prints.push(s),atExit:noop,
        read:f=>files.get(f)??'',write:(f,v)=>files.set(f,v),
        ps:host=>[...active.values()].filter(p=>p.host===host),isRunning:pid=>active.has(pid),
        kill:pid=>{killed.push(pid);return active.delete(pid);},
        scan:h=>h==='home'?['node','n00dles','foodnstuff']:['home'],
        hasRootAccess:()=>true,serverExists:()=>true,getServerMaxRam:()=>128,getServerUsedRam:()=>0,
        getScriptRam:()=>3,fileExists:f=>f.endsWith('.js'),scp:()=>true,getHackingLevel:()=>100,
        getPlayer:()=>({skills:{hacking:100},mults:{hacking_grow:1}}),
        exec:(file,h,opts,...args)=>{
            const pid=next++;
            launched.push({file,h,pid,opts,args});
            // Helper processes finish immediately; controllers stay alive until fixture releases them.
            if(file===paths.batcher||file===paths.prep)active.set(pid,rec(pid,file,args,1,h));
            return pid;
        },
        sleep:async()=>{onSleep(++tick,active,launched,files);if(tick>=4)throw stop;},
    };
    return {ns,active,killed,launched,files,prints};
};

// Startup: adopt a healthy singleton batcher + valid recovery prep. Ignore
// slash spelling, different flag sets, and a non-HWGW process with matching arg.
{
    const f=fixture([rec(1,paths.batcher.slice(1),['n00dles','--quiet']),
        rec(2,paths.prep,['n00dles','--for-batcher',1]),rec(3,paths.workers[1],['n00dles',0,-1,'PREP'],20,'node'),
        rec(9,'unrelated.js',['n00dles'],1,'node')]);
    await assert.rejects(managerMain(f.ns),e=>e===stop);
    assert.deepEqual(f.killed,[]);
    assert.equal(f.launched.filter(p=>p.file===paths.batcher||p.file===paths.prep).length,0);
    assert.equal(JSON.parse(f.files.get('/Temp/hwgw-status.txt')).batchers.n00dles.pid,1);
}

// Legacy process duplication plus orphan from a prior status. A restart
// quiesces all ambiguous jobs on the duplicate target only, does not kill
// unrelated scripts with the target outside args[0], then runs exactly one
// prep and one batcher. Repeated watchdog reconciliation never relaunches.
{
    const f=fixture([rec(1,paths.batcher,['n00dles']),rec(2,paths.batcher.slice(1),['n00dles','--quiet']),
        rec(3,paths.prep,['n00dles']),rec(4,paths.prep,['n00dles','--quiet']),
        rec(5,paths.workers[0],['n00dles',0,1,'H'],12,'node'),
        rec(6,paths.workers[2].slice(1),['n00dles',0,-1,'PREP'],8,'node'),
        rec(7,paths.workers[0],['foodnstuff',0,2,'H'],1,'node'),
        rec(8,'unrelated.js',['n00dles'],1,'node'),
        rec(9,paths.workers[1],['elsewhere','n00dles'],1,'node')],
        {prior:['foodnstuff'],onSleep:(n,active,launches)=>{if(n===1){
            const prep=launches.find(p=>p.file===paths.prep);
            if(prep)active.delete(prep.pid);
        }}});
    await assert.rejects(managerMain(f.ns),e=>e===stop);
    assert.deepEqual(new Set(f.killed),new Set([1,2,3,4,5,6,7]));
    assert(f.killed.indexOf(1)<f.killed.indexOf(5),'controllers must stop before workers');
    const prep=f.launched.filter(p=>p.file===paths.prep),batch=f.launched.filter(p=>p.file===paths.batcher);
    assert.equal(prep.length,1);assert.equal(batch.length,1);
    assert.equal(prep[0].opts.preventDuplicates,true);assert.equal(batch[0].opts.preventDuplicates,true);
    assert(f.active.has(8)&&f.active.has(9));
}

// No controller in live ps or prior status: newly selected target still
// has unowned workers; remove before starting the only new prep.
{
    const f=fixture([rec(10,paths.workers[0],['n00dles',0,3,'H'],6,'node'),
        rec(11,paths.workers[2],['foodnstuff',0,4,'W1'],4,'node')]);
    const orig=f.ns.exec;
    f.ns.exec=(...a)=>{if(a[0]===paths.prep)assert(!f.active.has(10));return orig(...a);};
    await assert.rejects(managerMain(f.ns),e=>e===stop);
    assert.deepEqual(f.killed,[10]);assert(f.active.has(11));
    assert.equal(f.launched.filter(p=>p.file===paths.prep).length,1);
}

// Force-target changes must not restart a healthy selected pipeline merely
// because user selected its target explicitly again. Other targets are
// removed with exactly their own workers.
{
    const f=fixture([rec(20,paths.batcher,['n00dles']),rec(21,paths.batcher,['foodnstuff']),
        rec(22,paths.workers[1],['foodnstuff',0,3,'G'],3,'node'),
        rec(23,paths.workers[1],['n00dles',0,4,'G'],3,'node')]);
    await assert.rejects(managerMain(f.ns),e=>e===stop);
    assert.deepEqual(new Set(f.killed),new Set([21,22]));assert(f.active.has(20)&&f.active.has(23));
    assert.equal(f.launched.filter(p=>p.file===paths.batcher||p.file===paths.prep).length,0);
}

// A changed manager configuration replaces only its previously-owned
// incompatible child, rather than silently retaining obsolete timing.
{
    const f=fixture([rec(20,paths.batcher,['n00dles','--delta',50,'--period',200]),
                     rec(21,paths.workers[1],['n00dles',0,3,'G'],3,'node')],
        {args:['--delta',80],prior:['n00dles'],onSleep:(n,active,launches)=>{
            if(n===1){const prep=launches.find(p=>p.file===paths.prep);if(prep)active.delete(prep.pid);}
        }});
    f.files.set('/Temp/hwgw-status.txt',JSON.stringify({targets:['n00dles'],batchers:{n00dles:{pid:20}}}));
    await assert.rejects(managerMain(f.ns),e=>e===stop);
    assert.deepEqual(new Set(f.killed),new Set([20,21]));
    const child=f.launched.filter(p=>p.file===paths.batcher);
    assert.equal(child.length,1);assert.equal(child[0].args[child[0].args.indexOf('--delta')+1],80);
}
// A duplicate manager can't overwrite live owner's host claims.
{
    const f=fixture([rec(23,manager,['--quiet'])]);
    f.files.set('/Temp/hwgw-owner.txt',JSON.stringify({pid:23,time:Date.now()}));
    await managerMain(f.ns);
    assert.equal(JSON.parse(f.files.get('/Temp/hwgw-owner.txt')).pid,23);
    assert.equal(f.launched.length,0);assert.equal(f.killed.length,0);
}

// Kill failure: no new singleton is launched while any duplicate controller
// survives. Later reconciliation retries only this quarantined target.
{
    const f=fixture([rec(1,paths.batcher,['n00dles']),rec(2,paths.batcher,['n00dles']),
                     rec(3,paths.workers[0],['n00dles',0,1,'H'],1,'node')]);
    const orig=f.ns.kill;let permit=false;
    f.ns.kill=pid=>pid===2&&!permit?false:orig(pid);
    const s={batchers:new Map(),preps:new Map(),quarantined:new Set()};
    const hosts=()=>['home','node'];
    assert(reconcileTargetControllers(f.ns,paths,null,s,0,hosts).blocked.has('n00dles'));
    assert(f.active.has(3),'do not stop workers before all controllers stopped');
    permit=true;
    const r=reconcileTargetControllers(f.ns,paths,['n00dles'],s,1,hosts);
    assert(!r.blocked.has('n00dles'));assert(!s.quarantined.size);assert(!f.active.size);
}

// Direct duplicate batcher/prep launches with other args exit before dispatch.
{
    const f=fixture([rec(1,paths.batcher,['n00dles']),rec(2,paths.prep,['n00dles'])],{args:['n00dles','--quiet']});
    await batcherMain(f.ns);await prepMain(f.ns);
    assert.equal(f.launched.length,0);
    assert(f.prints.filter(s=>s.includes('duplicate exiting')).length>=2);
    const g=fixture([rec(2,paths.batcher,['n00dles'])],{args:['n00dles','--reserve',32,'--manager-prep']});
    await prepMain(g.ns);assert.equal(g.launched.length,0);
}

// Batcher waits on actual live prep and remaining orphan prep workers, even
// when the target already briefly looks prepped. Never overwrite active signal.
{
    const f=fixture([rec(1,paths.prep,['n00dles']),rec(2,paths.workers[2],['n00dles',0,-1,'PREP'],10,'node')]);
    f.files.set('/Temp/hwgw-prep-n00dles.txt','DONE');
    const oldNow=Date.now;let time=1000,sleeps=0;Date.now=()=>time;
    try{
        Object.assign(f.ns,{getServerMinSecurityLevel:()=>1,getServerSecurityLevel:()=>1,
            getServerMaxMoney:()=>100,getServerMoneyAvailable:()=>100,sleep:async n=>{
                time+=n;if(++sleeps===1)f.active.delete(1);if(sleeps===2)f.active.delete(2);
            }});
        assert(await ensureTargetPrepped(f.ns,paths,'n00dles',32));
        assert.equal(sleeps,2);assert.equal(f.launched.length,0);
        assert.equal(f.files.get('/Temp/hwgw-prep-n00dles.txt'),'DONE');
    }finally{Date.now=oldNow;}
}

// New prep is launched once and observed until it actually finishes. Old
// stale FAILED status is not interpreted as a fresh failure.
{
    const f=fixture();f.files.set('/Temp/hwgw-prep-n00dles.txt','FAILED:old');
    let ready=false,sleeps=0,time=1000;const oldNow=Date.now;Date.now=()=>time;
    try{
        Object.assign(f.ns,{getServerMinSecurityLevel:()=>1,getServerSecurityLevel:()=>ready?1:2,
            getServerMaxMoney:()=>100,getServerMoneyAvailable:()=>ready?100:10,sleep:async n=>{
                time+=n;if(++sleeps===3){
                    ready=true;f.active.delete(f.launched.find(p=>p.file===paths.prep).pid);
                    f.files.set('/Temp/hwgw-prep-n00dles.txt','DONE');
                }
            }});
        assert(await ensureTargetPrepped(f.ns,paths,'n00dles',32));
        const jobs=f.launched.filter(p=>p.file===paths.prep);
        assert.equal(jobs.length,1);assert.deepEqual(jobs[0].args.slice(-2),['--for-batcher',100]);
    }finally{Date.now=oldNow;}
}

assert.equal(targetProcesses([rec(1,'different/hwgw-batcher.js',['n00dles'])],paths).size,0);
console.log('HWGW lifecycle: restart adoption, scoped duplicate/orphan cleanup, failed-kill quarantine, force target, duplicate launch guards, and direct prep coordination passed.');
