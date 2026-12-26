import assert from 'node:assert/strict';
import { mergeDashboardData, readSnapshot, tickWorker } from '../dashboard/dashboard-health.js';
import { main as dashMain } from '../dashboard/dashboard.js';
import { main as coreMain } from '../dashboard/dashboard-data.js';
import { main as stocksMain } from '../dashboard/dashboard-stocks.js';
import { main as sleeveMain } from '../dashboard/dashboard-sleeves.js';
import { main as gangMain } from '../dashboard/dashboard-gangs.js';
import { main as corpMain } from '../dashboard/dashboard-corp.js';
import { main as factionsMain } from '../dashboard/dashboard-factions.js';
import { main as shortcutsMain } from '../dashboard/dashboard-shortcuts.js';

const NOW = 1_000_000;
const file = new Map(), put = (path, data) => file.set(path, JSON.stringify(data));
const read = path => file.get(path) ?? '';
put('/Temp/dashboard-data.txt', {dataTimestamp:NOW, dashboardResetAt:NOW-1000, player:{money:42}, sleevesUnlocked:false});
file.set('/Temp/dashboard-stocks.txt','{bad json');
put('/Temp/dashboard-shortcuts.txt',{shortcutsTimestamp:NOW,player:{money:0}});
let data = mergeDashboardData(read,'HWGW',NOW,NOW-1000,NOW-1000);
assert.equal(data.player.money,42,'another tab must not clobber fresh core player data');
data = mergeDashboardData(read,'Stocks',NOW,NOW-1000,NOW-1000);
assert.equal(data.player.money,42);
assert.equal(data.dashboardHealth.tabReady,false);
assert.match(data.dashboardHealth.messages.join(),/invalid/);
assert.equal(readSnapshot(read,['/Temp/dashboard-data.txt','dataTimestamp',8000],NOW,NOW+1).status,'waiting for fresh data');
assert.equal(readSnapshot(read,['/Temp/dashboard-data.txt','dataTimestamp',8000],NOW+9000).status,'waiting for fresh data');
put('/Temp/dashboard-sleeves.txt',{_ts:NOW,sleevesLoaded:true,sleevesUnlocked:true,sleeves:[{index:0}]});
data=mergeDashboardData(read,'Sleeves',NOW,NOW-1000,NOW-1000);
assert.equal(data.sleevesUnlocked,true,'fresh sleeve collector must override base inference');
put('/Temp/dashboard-gangs.txt',{gangsTimestamp:NOW-10_000,inGang:true,gangsLoaded:true});
put('/Temp/dashboard-gang-status.txt',{gangStatusTimestamp:NOW,gangMembership:false});
data=mergeDashboardData(read,'Gang',NOW,NOW-1000,NOW-1000);
assert.equal(data.gangsLoaded,true);
assert.equal(data.inGang,false,'old reset gang snapshot must not override explicit no membership');
put('/Temp/dashboard-data.txt',{dataTimestamp:NOW,dashboardResetAt:NOW-1000,singularityAvailable:false});
data=mergeDashboardData(read,'Factions',NOW,NOW-1000,NOW-1000);
assert.equal(data.factionsAvailable,false);
assert.equal(data.dashboardHealth.tabReady,true);
let launches=0;
let state=tickWorker({running:false,retryAt:0,now:NOW,launch:()=>{launches++;return 0;}});
assert.equal(launches,1);
assert.match(state.message,/blocked/);
state=tickWorker({running:false,retryAt:state.retryAt,now:NOW+1000,launch:()=>{launches++;return 0;}});
assert.equal(launches,1);
state=tickWorker({running:false,retryAt:state.retryAt,now:NOW+5000,launch:()=>{launches++;return 7;}});
assert.equal(launches,2);
assert.equal(state.message,'starting collector');
state=tickWorker({running:true,retryAt:state.retryAt,now:NOW+6000,launch:()=>{throw Error('must not launch duplicate');}});
assert.equal(state.retryAt,0);

const halt = Error('test completed');
const originalNow=Date.now;
let now=NOW;
Date.now=()=>now;
const callbacks=[];
const stop = async promise => { try {await promise;} catch(e) {if(e!==halt) throw e;} };
const port = {isEmpty:()=>true,read:()=>null,tryWrite:()=>true};
function collectorFixture(name,tab,api={},simulateExecFailure=false) {
    const disk=new Map(), written=[], exit=[], errors=[];
    if(tab) disk.set('/Temp/dashboard-active-tab.txt',tab);
    let tries=0, outerSleeps=0;
    const ns={
        disableLog(){}, print(){}, getScriptName:()=>'/dashboard/'+name+'.js',
        port:{getHandle:()=>port}, read:f=>disk.get(f)??'',
        write(f,v){disk.set(f,v);written.push([f,v]);},
        isRunning:p=>typeof p==='string'&&p==='/dashboard/dashboard.js',
        atExit(fn){exit.push(fn);},
        exec(script){tries++; if(typeof simulateExecFailure==='function' ? simulateExecFailure(script) : simulateExecFailure && tries===1)return 0;
            const source=disk.get(script);
            try {
                const f=new Function(source.replace('export async function main','async function main')+'\nreturn main;')();
                f(ns).catch(e=>errors.push(e));
            } catch(e) {errors.push(e);}
            return 17;
        },
        sleep:async n=>{now+=n; await Promise.resolve(); if(n===1000||n===2000){outerSleeps++;if(outerSleeps>=(simulateExecFailure===true?2:1)) throw halt;}},
        ...api,
    };
    return {ns,disk,written,exit,errors};
}
try {
    const core=collectorFixture('dashboard-data','HWGW',{
        getPlayer:()=>({money:10}),getResetInfo:()=>({lastAugReset:NOW-500,currentNode:2,ownedSF:new Map([[4,3]])}),
        getServerMaxRam:()=>128,getServerUsedRam:()=>64,serverExists:()=>false,ps:()=>[],
        corporation:{hasCorporation:()=>false},getMoneySources:()=>({sinceInstall:{}}),
    });
    await stop(coreMain(core.ns));
    assert.deepEqual(core.errors,[]);
    const base=JSON.parse(core.disk.get('/Temp/dashboard-data.txt'));
    assert.equal(base.player.money,10);
    assert.equal(base.dashboardResetAt,NOW-500);
    assert.equal(base.singularityAvailable,true);

    const stocks=collectorFixture('dashboard-stocks','Stocks',{
        stock:{hasWseAccount:()=>false,hasTixApiAccess:()=>false,has4SData:()=>false,has4SDataTixApi:()=>false},
    },true);
    stocks.disk.set('/Temp/dash-stocks-gathered.txt',JSON.stringify({stocksLoaded:true,stocksTimestamp:NOW-90000,old:true}));
    await stop(stocksMain(stocks.ns));
    assert.deepEqual(stocks.errors,[]);
    const result=JSON.parse(stocks.disk.get('/Temp/dashboard-stocks.txt'));
    assert.equal(result.stocksLoaded,true);
    assert.equal(result.hasTix,false);
    assert.equal(result.old,undefined);
    assert.equal(stocks.written.filter(([p,v])=>p==='/Temp/dashboard-stocks.txt' && v).length,1,'failed gather must not copy previous intermediate');

    const sleeves=collectorFixture('dashboard-sleeves','Sleeves',{
        sleeve:{getNumSleeves(){throw Error('unavailable');}},
    });
    await stop(sleeveMain(sleeves.ns));
    assert.deepEqual(sleeves.errors,[]);
    assert.equal(JSON.parse(sleeves.disk.get('/Temp/dashboard-sleeves.txt')).sleevesUnlocked,false);
    const unlocked=collectorFixture('dashboard-sleeves','Sleeves',{
        sleeve:{getNumSleeves:()=>1,getSleeve:()=>({shock:20,sync:80}),getTask:()=>null},
    });
    await stop(sleeveMain(unlocked.ns));
    assert.equal(JSON.parse(unlocked.disk.get('/Temp/dashboard-sleeves.txt')).sleeves[0].shock,20);
    assert.equal(JSON.parse(unlocked.disk.get('/Temp/dashboard-sleeves.txt')).sleevesUnlocked,true);

    const gang=collectorFixture('dashboard-gangs','Gang',{gang:{inGang:()=>false}});
    gang.disk.set('/Temp/dashboard-gangs.txt','manager snapshot');
    await stop(gangMain(gang.ns));
    assert.deepEqual(gang.errors,[]);
    assert.equal(JSON.parse(gang.disk.get('/Temp/dashboard-gang-status.txt')).gangMembership,false);
    gang.exit.forEach(fn=>fn());
    assert.equal(gang.disk.get('/Temp/dashboard-gangs.txt'),'manager snapshot','UI never clears manager data');
    const corp=collectorFixture('dashboard-corp','Corp',{corporation:{hasCorporation:()=>false},ps:()=>[]});
    await stop(corpMain(corp.ns));
    assert.deepEqual(corp.errors,[]);
    assert.equal(JSON.parse(corp.disk.get('/Temp/dashboard-corp-ui.txt')).corpExists,false);
    assert.ok(JSON.parse(corp.disk.get('/Temp/dashboard-corp-ui.txt')).corpTimestamp>=NOW);

    let statsCalls=0;
    const facApi={getPlayer:()=>({money:1000, factions:Array.from({length:21},(_,i)=>'Faction '+i)}),
        singularity:{getCurrentWork:()=>null,getOwnedAugmentations:()=>[],
            getFactionRep:()=>100,getFactionFavor:()=>160,getFactionWorkTypes:()=>['hacking'],
            getAugmentationsFromFaction:()=>['Aug 1'],getAugmentationRepReq:()=>50,
            getAugmentationPrice:()=>100,getAugmentationPrereq:()=>[],getAugmentationStats:()=>{statsCalls++;return {hacking:1.01};}}};
    const factions=collectorFixture('dashboard-factions','Factions',facApi);
    await stop(factionsMain(factions.ns));
    assert.deepEqual(factions.errors,[]);
    const details=JSON.parse(factions.disk.get('/Temp/dashboard-factions.txt'));
    assert.equal(details.factionData.length,21,'all joined factions visible, not limited to 20');
    assert.equal(details.factionAugDetailsLoaded,true);
    assert.equal(details.factionData[0].augs[0].canBuy,true);
    assert.equal(statsCalls,1,'shared augment metadata fetched only once per gather');
    assert.equal(details._money,undefined);
    const partial=collectorFixture('dashboard-factions','Factions',facApi,script=>script.endsWith('dash-factions-details.js'));
    await stop(factionsMain(partial.ns));
    assert.deepEqual(partial.errors,[]);
    const overview=JSON.parse(partial.disk.get('/Temp/dashboard-factions.txt'));
    assert.equal(overview.factionData[0].rep,100);
    assert.equal(overview.factionAugDetailsLoaded,false);
    assert.equal(overview.factionData[0].augs.length,0);

    const shortcut=collectorFixture('dashboard-shortcuts','Shortcuts',{
        stock:{hasWseAccount:()=>false,hasTixApiAccess:()=>false,has4SData:()=>false,has4SDataTixApi:()=>false},
        ps:()=>[{filename:'/Infil/direct-infil.js',args:['--company','Joe\'s Guns','--reward','rep','--faction','CyberSec']}],
        infiltration:{getPossibleLocations:()=>[{city:'Sector-12',name:"Joe's Guns"}],getInfiltration:()=>({reward:{sellCash:10,tradeRep:20}})},
        getServerMaxRam:()=>128,getServer:()=>({cpuCores:1}),hasTorRouter:()=>false,
    });
    shortcut.disk.set('/Temp/dashboard-player.txt',JSON.stringify({city:'Sector-12',skills:{hacking:100}}));
    await stop(shortcutsMain(shortcut.ns));
    assert.deepEqual(shortcut.errors,[]);
    const inf=JSON.parse(shortcut.disk.get('/Temp/dashboard-shortcuts.txt'));
    assert.equal(inf.infilRunning,true);assert.equal(inf.infilManaged,true);
    assert.equal(inf.infilReward,'rep');assert.equal(inf.infilFaction,'CyberSec');
    assert.equal(inf.infilCity,'Sector-12');

    // Drive actual dashboard entrypoint with deterministic React/NS adapters:
    // startup blocked by RAM, recover automatically, avoid overlap on a tab
    // switch, and propagate an active status tab without using command port.
    now=NOW;
    let hook=0, tree, snapshots=[], step=0;
    const states=[];
    const doc={getElementById:()=>null,head:{appendChild(){}},body:{appendChild(){}},createElement:()=>({}),
        addEventListener(){},removeEventListener(){}};
    globalThis.window={document:doc,innerWidth:1000,innerHeight:900,
        React:{
            createElement:(type,props,...children)=>({type,props,children}),
            Component:class{},Fragment:Symbol('Fragment'),
            useState(initial){const i=hook++;states[i]=initial;return [initial,v=>{
                states[i]=typeof v==='function'?v(states[i]):v;if(i===0)snapshots.push(states[i]);
            }];},
            useRef:current=>({current}),
            useEffect(fn){const cleanup=fn();if(typeof cleanup==='function')callbacks.push(cleanup);},
        },
        ReactDOM:{render(el){tree=el.type();},unmountComponentAtNode(){}},
    };
    doc.defaultView=globalThis.window;
    globalThis.document=doc;
    const tabs=[];
    function click(name){
        const search=node=>{
            if(Array.isArray(node))return node.some(search);
            if(!node||typeof node!=='object')return false;
            if(node.type==='button'&&node.children?.includes(name)){node.props.onClick();return true;}
            return search(node.children);
        };
        assert.ok(search(tree),'button not found '+name);
    }
    const dashDisk=new Map(), calls=[], running=new Set();
    const dashboardNs={disableLog(){}, tprint(m){throw Error(m);},print(){},getScriptName:()=>'/dashboard/dashboard.js',
        atExit(){},port:{getHandle:()=>port},write:(p,v)=>{dashDisk.set(p,v);if(p.endsWith('active-tab.txt'))tabs.push(v);},
        read:p=>dashDisk.get(p)??'',isRunning:p=>running.has(p),
        run(p){calls.push([step,p]);
            if(p.endsWith('/dashboard-data.js')&&step<5)return 0;
            running.add(p);
            if(p.endsWith('/dashboard-data.js'))dashDisk.set('/Temp/dashboard-data.txt',JSON.stringify({dataTimestamp:now,player:{money:99}}));
            if(p.endsWith('/dashboard-servers.js'))dashDisk.set('/Temp/dashboard-servers.txt',JSON.stringify({serversTimestamp:now,serversLoaded:true}));
            return 1;},
        sleep:async n=>{now+=n;step++;
            if(step===1){running.add('/dashboard/dashboard-factions.js');click('Servers');}
            if(step===2)running.delete('/dashboard/dashboard-factions.js');
            if(step===6)click('Player');
            if(step>=8)throw halt;
        },
    };
    await stop(dashMain(dashboardNs));
    assert.deepEqual(calls.filter(([,p])=>p.endsWith('/dashboard-data.js')).map(([n])=>n),[0,5]);
    assert.deepEqual(calls.filter(([,p])=>p.endsWith('/dashboard-servers.js')).map(([n])=>n),[2]);
    assert.equal(tabs[0],'HWGW');assert.equal(tabs.at(-1),'Player');
    assert.ok(snapshots.some(s=>s.dashboardHealth.messages.join().includes('previous tab collector')));
    assert.ok(snapshots.some(s=>s.player?.money===99),'base recovers after RAM is available');
    assert.ok(snapshots.some(s=>s.serversLoaded===true),'tab details recovered');
    assert.ok(snapshots.at(-1).serversLoaded===undefined,'inactive server data must not overwrite player tab');
} finally {
    callbacks.forEach(fn=>fn());
    Date.now=originalNow;
    delete globalThis.window;
    delete globalThis.document;
}
console.log('Nexus snapshot isolation, launch recovery, stale/reset rejection, tab switching, gang/sleeve availability and stock/corp gather tests passed.');
