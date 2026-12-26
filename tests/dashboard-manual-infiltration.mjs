import assert from 'node:assert/strict';
import {main, safeManualWork, pauseCandidate} from '../dashboard/dashboard-infiltration.js';
import {MANUAL_STATUS, MANUAL_STOP, INSTALL_WINDOW, launchManualInfiltration, readManualStatus,
    requestManualStop, validateManualRequest} from '../dashboard/infiltration-manual-policy.js';
import {LEASE,TELEMETRY,readLease} from '../Infil/ui-lease.js';

const realNow=Date.now;
let now=1000000;
Date.now=()=>now;
const ap={pid:1,filename:'/autopilot.js',args:[]};
const wff={pid:2,filename:'/work-for-factions.js',args:['--infiltration-managed']};
const daemon={pid:3,filename:'/daemon/daemon.js',args:['--infiltration-ui-lease']};
const req={company:"Joe's Guns",city:'Sector-12',reward:'money',faction:''};
const rep={company:'Noodle Bar',city:'New Tokyo',reward:'rep',faction:'CyberSec'};

function makeFixture({request=req,nmi=true,sf4=true,work={type:'FACTION',factionName:'CyberSec'},focused=false,
    processes=[ap,wff,daemon],apRaid=false,apRelease=750,install=false,travelOk=true,launchOk=true,
    workerRuntime=1000,stopAfter=null,telemetry=true,factions=['CyberSec']}={}){
    now=1000000;
    const began=now, disk=new Map(), proc=new Map(processes.map(p=>[p.pid,p])), killed=[], launched=[], history=[], callbacks=[];
    let city='Sector-12', workerDoneAt=Infinity, workerStart=null, travelCount=0, nextPid=40;
    const id='manual-fixture';
    proc.set(10,{pid:10,filename:'/dashboard/dashboard-infiltration.js',args:[]});
    const save=(p,v)=>{disk.set(p,v);history.push([p,v,now]);};
    if(apRaid){
        proc.set(8,{pid:8,filename:'/Infil/direct-infil.js',args:[]});
        save(LEASE,JSON.stringify({pid:8,until:now+120000}));
    }
    if(install)save(INSTALL_WINDOW,JSON.stringify({pid:1,time:now,reset:900000,deadline:now+300000,reserve:100}));
    const ns={
        pid:10,args:[JSON.stringify({id,request})],disableLog(){},print(){},toast(){},atExit:fn=>callbacks.push(fn),
        read:p=>disk.get(p)??'',write:save,
        isRunning:pid=>proc.has(pid),ps:()=>[...proc.values()],
        getResetInfo:()=>({lastAugReset:900000,currentNode:2,ownedAugs:new Map(nmi?[['Neuroreceptor Management Implant',1]]:[]),ownedSF:new Map(sf4?[[4,3]]:[])}),
        getPlayer:()=>({city,money:1e9,factions,skills:{strength:200,defense:200,dexterity:200,agility:200}}),
        singularity:{getCurrentWork:()=>work,isFocused:()=>focused,travelToCity:c=>{travelCount++;if(travelOk)city=c;return travelOk;}},
        bladeburner:{inBladeburner:()=>false},
        infiltration:{getPossibleLocations:()=>[{name:req.company,city:req.city},{name:rep.company,city:rep.city}]},
        kill:pid=>{killed.push(pid);return proc.delete(pid);},
        exec(path,host,threads,...args){
            launched.push({path,args,time:now});
            const pid=nextPid++;
            if(path.endsWith('travel.js')){
                const source=disk.get(path);
                const f=new Function(source.replace('export async function main','async function main')+'\nreturn main;')();
                f({...ns,args,pid});
                return pid;
            }
            if(!launchOk)return 0;
            assert.equal(path,'/Infil/direct-infil.js');
            assert.equal(readLease(ns)?.pid,10);
            assert.equal(readLease(ns)?.manual,true);
            proc.set(pid,{pid,filename:path,args});
            workerStart=now;
            workerDoneAt=now+workerRuntime;
            return pid;
        },
        sleep:async n=>{
            now+=n;
            if(apRaid&&now-began>=apRelease&&proc.has(8)){
                proc.delete(8);disk.delete(LEASE);
            }
            const direct=launched.find(l=>l.path==='/Infil/direct-infil.js');
            if(direct&&workerStart!==null){
                const w=[...proc.values()].find(p=>p.filename===direct.path);
                if(stopAfter!==null&&now-workerStart>=stopAfter)
                    save(MANUAL_STOP,JSON.stringify({id,pid:10,time:now}));
                if(w&&now>=workerDoneAt){
                    proc.delete(w.pid);
                    if(telemetry)save(TELEMETRY,JSON.stringify({pid:w.pid,company:request.company,reward:request.reward,
                        faction:request.faction,completed:1,cash:1000,rep:200,error:null}));
                }
            }
        },
    };
    return {ns,disk,proc,launched,killed,history,run:async()=>{await main(ns);callbacks.forEach(f=>f());},
        status:()=>JSON.parse(disk.get(MANUAL_STATUS)),finishedCity:()=>city,travelCount:()=>travelCount};
}

try{
    assert.equal(validateManualRequest({city:'Sector-12',company:'x',reward:'rep'}),null);
    assert.deepEqual(validateManualRequest({...req,faction:'unused'}),req);
    assert.equal(safeManualWork({type:'GRAFTING'},false,true,wff,'X','X').ok,false);
    assert.equal(pauseCandidate([ap,wff,{...wff,pid:4}],true),null);
    let f=makeFixture();
    await f.run();
    assert.equal(f.status().phase,'complete');
    assert.deepEqual(f.killed,[2],'pause only AP tagged faction controller, not underlying work');
    const cashArgs=f.launched.at(-1).args;
    assert.deepEqual(cashArgs.slice(0,7),['--bootstrap','--priority','--start','--reward','money','--company',"Joe's Guns"]);
    assert.ok(cashArgs.includes('--min-cash'));assert.ok(!cashArgs.includes('--port'));
    assert.equal(readLease(f.ns),null,'release manual lease after one raid');
    assert.equal(f.launched.length,1);
    f=makeFixture({request:rep});
    await f.run();
    assert.equal(f.status().phase,'complete');assert.equal(f.finishedCity(),'New Tokyo');assert.equal(f.travelCount(),1);
    const args=f.launched.at(-1).args;
    assert.equal(args[args.indexOf('--reward')+1],'rep');
    assert.equal(args[args.indexOf('--faction')+1],'CyberSec');
    assert.equal(args[args.indexOf('--company')+1],'Noodle Bar');
    assert.ok(args.includes('--min-rep'));assert.ok(!args.includes('--min-cash'));
    f=makeFixture({request:rep,processes:[ap,daemon]});
    await f.run();assert.equal(f.status().phase,'complete','NMI faction work without tagged controller permits selected cross-city raid');
    assert.equal(f.travelCount(),1);assert.deepEqual(f.killed,[]);
    assert.equal(safeManualWork({type:'COMPANY'},false,true,null,'Ishima','Sector-12').ok,false);
    f=makeFixture({request:rep,travelOk:false});
    await f.run();assert.equal(f.status().phase,'failed');assert.equal(f.launched.length,1);assert.equal(readLease(f.ns),null);
    f=makeFixture({apRaid:true,apRelease:1000});
    await f.run();assert.equal(f.status().phase,'complete');
    assert.ok(f.launched[0].time>=1001000,'wait for previous AP raid to end');
    assert.ok(!f.killed.includes(8),'do not stop AP worker');
    assert.ok(f.history.some(([p,v])=>p===MANUAL_STATUS&&v.includes('Queued: waiting')));
    f=makeFixture({apRaid:true,apRelease:130000});
    await f.run();assert.equal(f.status().phase,'blocked');assert.equal(f.launched.length,0);assert.equal(f.killed.length,0);
    f=makeFixture({install:true});
    await f.run();assert.match(f.status().message,/installation is scheduled/);assert.equal(f.launched.length,0);assert.equal(f.killed.length,0);
    f=makeFixture({nmi:false});
    await f.run();assert.equal(f.status().phase,'blocked');assert.equal(f.killed.length,0);
    f=makeFixture({nmi:false,work:null});
    await f.run();assert.equal(f.status().phase,'complete','pre-NMI idle player may make one explicit raid');
    f=makeFixture({focused:true});
    await f.run();assert.equal(f.status().phase,'blocked');assert.equal(f.killed.length,0);
    f=makeFixture({processes:[ap,{...wff,args:[]},daemon]});
    await f.run();assert.equal(f.status().phase,'blocked');assert.equal(f.killed.length,0);
    f=makeFixture({request:rep,factions:[]});
    await f.run();assert.match(f.status().message,/faction is no longer joined/);assert.equal(f.launched.length,0);
    f=makeFixture({request:{...req,company:'not an exact company'}});
    await f.run();assert.equal(f.status().phase,'blocked');assert.equal(f.launched.length,0);
    f=makeFixture({sf4:false});
    await f.run();assert.match(f.status().message,/Singularity/);assert.equal(f.launched.length,0);
    f=makeFixture({workerRuntime:10000,stopAfter:500});
    await f.run();assert.equal(f.status().phase,'stopped');assert.deepEqual(f.killed,[2,40]);
    assert.equal(readLease(f.ns),null);
    f=makeFixture({workerRuntime:125000});
    await f.run();assert.equal(f.status().phase,'complete');
    const leases=f.history.filter(([p,v])=>p===LEASE&&v.includes('"manual":true'));
    assert.ok(leases.length>=5,'long raid renews bounded lease while it remains owned');
    f=makeFixture({launchOk:false});
    await f.run();assert.equal(f.status().phase,'failed');assert.match(f.status().message,/could not launch/);
    f=makeFixture({telemetry:false});
    await f.run();assert.equal(f.status().phase,'failed');assert.match(f.status().message,/matching result/);

    // Router exposes failed launches, accepted requests and exact cancel
    // tokens rather than silently firing the old WebSocket controller.
    now=1000000;
    const disk=new Map(),live=new Set(),execs=[];
    const router={pid:20,read:p=>disk.get(p)??'',write:(p,v)=>disk.set(p,v),isRunning:p=>live.has(p),
        exec:(path,host,threads,...args)=>{execs.push([path,args]);live.add(21);return 21;},print(){}};
    const accepted=launchManualInfiltration(router,req,'/dashboard/dashboard-infiltration.js');
    assert.equal(accepted.ok,true);
    assert.equal(execs[0][0],'/dashboard/dashboard-infiltration.js');
    assert.deepEqual(JSON.parse(execs[0][1][0]).request,req);
    assert.equal(readManualStatus(router).active,true);
    assert.equal(launchManualInfiltration(router,rep,'/dashboard/dashboard-infiltration.js').ok,false);
    assert.equal(execs.length,1);
    assert.equal(requestManualStop(router),true);
    assert.equal(JSON.parse(disk.get(MANUAL_STOP)).pid,21);
    live.clear();
    assert.equal(readManualStatus(router).active,false);
    assert.equal(requestManualStop(router),false);
    router.exec=()=>0;
    assert.equal(launchManualInfiltration(router,req,'/dashboard/dashboard-infiltration.js').ok,false);
    assert.match(readManualStatus(router).message,/free home RAM/);
} finally {Date.now=realNow;}
console.log('Dashboard manual native solver, exact selections, AP queue, lease, protected work, travel, reset safety, cancellation and status tests passed.');
