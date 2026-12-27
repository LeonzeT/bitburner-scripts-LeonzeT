// node tests/corp-startup.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const url = s => 'data:text/javascript;base64,' + Buffer.from(s).toString('base64');
const read = path => readFileSync(new URL('..'+path,import.meta.url),'utf8');
const moduleSources=new Map();
function bundle(path) {
    if(moduleSources.has(path))return moduleSources.get(path);
    const code=path==='/helpers.js' ? 'export const formatMoney=String' : read(path);
    const result=url(code.replace(/^(import .*? from )(['"])([./][^'"]+\.js)\2/gm,(match,prefix,q,file) => {
        const child=file.startsWith('/')?file:new URL(file,'https://test'+path).pathname;
        return prefix+q+bundle(child)+q;
    }));
    moduleSources.set(path,result);return result;
}
async function script(path) {return (await import(bundle(path))).main;}
const setup=await script('/corp/corp-setup.js'), round1=await script('/corp/corp-round1.js');
for (const mode of ['self','seed','declined','cash-drop','existing']) {
    let owned=mode==='existing', calls=[], invalid=[], materials=[], launched=false,routed=false;
    const node=mode==='seed'?3:2;
    const files={'/Temp/corp-funding.txt':JSON.stringify({node,launch:true,now:Date.now(),protectedCash:8e9})};
    const corporation=new Proxy({
        hasCorporation:()=>owned,
        createCorporation:(name,self)=>{ calls.push(self); return owned=mode!=='declined'; },
        getCorporation:()=>({name:'Test',funds:150e9,divisions:[]}),
        getInvestmentOffer:()=>({round:1,funds:0}),nextUpdate:()=> 'START',
        hasUnlock:()=>false,
        getIndustryData:()=>({}),
        getMaterialData:m=>{materials.push(m);return {size:.05}}
    },{get:(obj,key)=>(...args)=>{
        if (!owned && !['hasCorporation','createCorporation'].includes(key)) {
            invalid.push(key); throw Error(key+': Must own a corporation');
        }
        return obj[key](...args);
    }});
    const noop=()=>{},stop=Error('phase zero reached');
    const ns={corporation,args:node===3?[]:['--self-fund','--auto-funded'],ui:{openTail:noop},
        getResetInfo:()=>({currentNode:node}),getServerMoneyAvailable:()=>mode==='cash-drop'?100e9:180e9,
        read:k=>files[k]||'',write:(k,v)=>files[k]=v,rm:k=>delete files[k],
        tprint:noop,print:s=>{if(s.includes('" active. Funds:'))throw stop},
        getScriptName:()=>'corp/corp-setup.js',getHostname:()=>'home',getScriptRam:()=>50,getServerMaxRam:()=>1024,getServerUsedRam:()=>0,atExit:noop,disableLog:noop,clearLog:noop,sleep:noop,ps:()=>[],isRunning:()=>false,
        spawn:(p,t,...args)=>{assert.ok(p.endsWith('corp-round1.js'));routed=true;ns.args=args;return 1}};
    await setup(ns);
    assert.ok(routed);
    try {await round1(ns)} catch(e){if(e!==stop)throw e;launched=true}
    assert.deepEqual(invalid,[]);
    assert.deepEqual(calls,['existing','cash-drop'].includes(mode)?[]:[node!==3]);
    assert.equal(launched,owned);
    assert.equal(materials.includes('Plants'),owned);
    console.log(mode,'passed');
}

// Resume the actual launcher with an already-built Agriculture shell.
for(const quote of [0,440e9]) {
    const cities=['Aevum','Chongqing','Sector-12','New Tokyo','Ishima','Volhaven'];
    const price={'Real Estate':80000,Hardware:8000,Robots:75000,'AI Cores':15000};
    const size={'Real Estate':.005,Hardware:.06,Robots:.5,'AI Cores':.1};
    const stored={},orders={},end=Error('end of funding test');
    let funds=5e8, pending=0,updates=0,routed=false;
    const c={
        getCorporation:()=>({funds,divisions:['Agriculture'],nextState:'SALE'}),
        hasCorporation:()=>true,hasUnlock:name=>name!=='Export',
        getInvestmentOffer:()=>({funds:quote,round:1}),
        getIndustryData:()=>({}),getMaterialData:m=>({size:size[m]}),
        getDivision:()=>({cities,researchPoints:60}),hasWarehouse:()=>true,
        getWarehouse:()=>({level:6,size:840,sizeUsed:0}),
        getOffice:()=>({size:4,numEmployees:4}),
        getUpgradeLevel:()=>4,getHireAdVertCount:()=>5,
        getMaterial:(d,city,m)=>({stored:stored[city+m]||0,marketPrice:price[m]}),
        buyMaterial:(d,city,m,q)=>{if(price[m]) orders[city+m]={q,m}},
        nextUpdate:()=>{
            if(++updates>30) throw Error('repeated purchase');
            if(updates%2===0){funds-=pending; pending=0;return 'START'}
            for (const [key,{q,m}] of Object.entries(orders)) {
                stored[key]=(stored[key]||0)+q*10;
                pending+=q*10*price[m];
            }
            return 'PURCHASE';
        }
    };
    const noop=()=>{};
    const ns={corporation:c,args:[],getResetInfo:()=>({currentNode:2}),
        read:k=>k.endsWith('phase.txt')?'2':'',write:noop,rm:noop,
        spawn:p=>{routed=p.endsWith('corp-round1.js');return 1},
        ui:{openTail:noop},getScriptName:()=>'corp/corp-setup.js',getHostname:()=>'home',getScriptRam:()=>50,getServerMaxRam:()=>1024,getServerUsedRam:()=>0,
        tprint:noop,print:s=>{if(s.includes('Waiting for round-1 offer'))throw end},
        disableLog:noop,atExit:noop,clearLog:noop,ps:()=>[],sleep:noop,isRunning:()=>false};
    await setup(ns);
    assert.ok(routed);
    await assert.rejects(round1(ns),e=>{if(e!==end)throw e;return true});
    assert.ok(Object.values(orders).every(x=>x.q===0));
    if(quote) assert.equal(funds,5e8);
    else assert.ok(funds<0 && funds>=-50e9);
    console.log('Phase 2 recovery',quote,funds,updates);
}

// Real router: manually re-created private corporation with stale IPO flags,
// and legitimate public corporation with stale early phase. Routes from live state.
for(const [pub,phase,done,divisions,expected] of [
 [false,10,true,[],'corp-round1.js'],
 [false,10,true,['Agriculture'],'corp-round1.js'],
 [true,1,false,['Agriculture'],'corp-autopilot.js']]){
 let files={'/corp-setup-phase.txt':String(phase),'/corp-setup-done.txt':String(done),'/corp-setup-route.txt':'old'},next;
 const ns={pid:7,args:[],getHostname:()=> 'home',getScriptName:()=> 'corp/corp-setup.js',
  getServerMaxRam:()=>1024,getServerUsedRam:()=>50,getScriptRam:()=>50,ps:()=>[],atExit:()=>{},tprint:()=>{},print:()=>{},
  corporation:{hasCorporation:()=>true,getCorporation:()=>({public:pub,divisions,funds:1e11}),hasUnlock:()=>false,getInvestmentOffer:()=>({round:pub?5:1})},
  read:k=>files[k]||'',fileExists:k=>k in files,write:(k,v)=>files[k]=v,rm:k=>delete files[k],
  spawn:f=>next=f,sleep:()=>{}};
 await setup(ns);
 assert.ok(next.endsWith(expected));
 if(!pub)assert.equal(files['/corp-setup-done.txt'],undefined);
}
console.log('Live router rejects stale IPO flags and recognizes actual public corp.');

// Real phase-4 entrypoint: regress the live ReferenceError before lock acquisition.
// The warehouse-relief and product callbacks must share the strategy scope.
{
    const round2Wait=await script('/corp/corp-round2-wait.js');
    const stop=Error('round 2 worker reached live lock');
    let reached=false,files={'/Temp/corp-setup-phase.txt':'4'};
    const noop=()=>{};
    const corporation={
        hasCorporation:()=>true,
        getCorporation:()=>({name:'Test',funds:105e9,divisions:['Agriculture','Chemical','Tobacco'],public:false}),
        getInvestmentOffer:()=>({round:2,funds:1.47e12}),
        getIndustryData:()=>({}),getMaterialData:()=>({size:.05})
    };
    const ns={corporation,pid:17,args:['--no-tail'],ui:{openTail:noop},
        getResetInfo:()=>({currentNode:3}),read:k=>files[k]||'',write:(k,v)=>files[k]=v,
        rm:k=>delete files[k],fileExists:k=>k in files,ps:()=>[],atExit:noop,
        tprint:s=>{if(s.includes('Worker lock acquired')){reached=true;throw stop;}},
        print:noop,getScriptName:()=>'corp/corp-round2-wait.js',getHostname:()=>'home',disableLog:noop,clearLog:noop};
    try{await round2Wait(ns)}catch(e){if(e!==stop)throw e;}
    assert.ok(reached,'round 2 actual main reached its worker lock');
}
console.log('Round 2 live private entrypoint regression passed.');

// A newly mature product or a new sales city bypasses the wall-time refresh
// interval; a failed launch must leave the prior signature unchanged.
const {priceWorkerDue}=await import(bundle('/corp/corp-round2-wait.js'));
const sig1=JSON.stringify([['Tobac-v1'],['Sector-12']]);
const sig2=JSON.stringify([['Tobac-v1'],['Aevum','Sector-12']]);
const sig3=JSON.stringify([['Tobac-v1','Tobac-v2'],['Aevum','Sector-12']]);
assert.equal(priceWorkerDue('', '', 100000, 0),false);
assert.equal(priceWorkerDue(sig1,'',100001,100000),true);
assert.equal(priceWorkerDue(sig1,sig1,100001,100000),false);
assert.equal(priceWorkerDue(sig2,sig1,100001,100000),true);
assert.equal(priceWorkerDue(sig3,sig2,100002,100001),true);
assert.equal(priceWorkerDue(sig3,sig2,100003,100001),true);
assert.equal(priceWorkerDue(sig3,sig3,160001,100001),true);
console.log('Round 2 price worker completion, new-city, retry and periodic refresh passed.');

// Live case: receiving seven Plants per second while consuming 0.5/s
// filled the Tobacco warehouse. Once stocked, stop imports and drain
// naturally; zero-production recipients still receive seed stock.
const {boundExportRate,stepLateOffice,prioritizeProductHQ}=await import(bundle('/corp/corp-round2-wait.js'));
assert.equal(boundExportRate(2799,0.5,400,7,10),0);
assert.equal(boundExportRate(400,0.5,400,7,10),0.5);
assert.equal(boundExportRate(0,0,400,10,10),10);
let stock=395;
for(let i=0;i<100;i++){
    stock=Math.max(0,stock-5)+boundExportRate(stock,.5,400,7,10)*10;
    assert.ok(stock<=400+1e-9);
}
assert.equal(stock,400);
assert.equal(stepLateOffice(9,54,3),12);
assert.equal(stepLateOffice(52,54,6),54);
const generic={id:'employee-FocusWires',affordable:true,relGain:.006,cost:1e9};
const hq={id:'tob-hq-office',affordable:false,waitSeconds:660,cost:5.646e9};
assert.deepEqual(prioritizeProductHQ([generic,hq],true),{mode:'wait',bestBlocked:hq});
assert.equal(prioritizeProductHQ([generic,hq],false),null);
assert.equal(prioritizeProductHQ([generic,{...hq,waitSeconds:Infinity}],true),null);
assert.equal(prioritizeProductHQ([generic,{...hq,waitSeconds:1500}],true),null);
assert.equal(prioritizeProductHQ([generic,{...hq,affordable:true}],true).candidate.id,'tob-hq-office');
console.log('Round 2 bounded export, incremental HQ growth and protected savings passed.');

// Newly opened city without warehouse must not prevent another city from
// getting its price/sale order. Once the warehouse exists it becomes eligible.
const priceWorker=await script('/corp/corp-price-worker.js');
const priceCalls=[];let openWarehouse=false;
const mockPrice={disableLog(){},corporation:{
    hasCorporation:()=>true,getCorporation:()=>({divisions:['Tobacco']}),
    getDivision:()=>({products:['Tobac-v1'],cities:['Aevum','Sector-12']}),
    hasResearched:()=>false,getProduct:()=>({developmentProgress:100}),
    hasWarehouse:(_div,city)=>city==='Sector-12'||openWarehouse,
    sellProduct:(_div,city,name,amount)=>priceCalls.push([city,name,amount]),
}};
await priceWorker(mockPrice);
assert.deepEqual(priceCalls,[['Sector-12','Tobac-v1','MAX']]);
openWarehouse=true;priceCalls.length=0;
await priceWorker(mockPrice);
assert.deepEqual(priceCalls,[['Aevum','Tobac-v1','MAX'],['Sector-12','Tobac-v1','MAX']]);
console.log('Price worker handles a newly built warehouse independently.');

// Pricing uses observed completed cycle inventory and the native markup
// limit, not a guessed absolute multiplier. Simulate sale capacity from
// Bitburner 3.0.2's markup penalty, with 4x excess demand at MP.
const {stepMaterialPrice}=await import(bundle('/corp/corp-round2-wait.js'));
let priceState, stockSale=0, priorSale=100, accRevenue=0, maxStock=0;
for(let i=0;i<100;i++){
    priceState=stepMaterialPrice(priceState,{marketPrice:1000,quality:300,productionAmount:100,actualSellAmount:priorSale,stored:stockSale},3,.46,10);
    const prem=priceState.premium;
    const cap=400*Math.min(1,prem>0?(100/prem)**2:1);
    priorSale=Math.min(cap,100+stockSale/10);
    stockSale=Math.max(0,stockSale+(100-priorSale)*10);
    accRevenue+=priorSale*(1000+prem);
    maxStock=Math.max(maxStock,stockSale);
}
assert.ok(accRevenue>100*100*1000*1.1,'unlocked demand improves realized revenue');
assert.ok(stockSale<1000 && maxStock<1000,'price probes cannot accumulate multiple cycles of stock');
assert.equal(stepMaterialPrice(priceState,{marketPrice:1000,quality:300,productionAmount:100,actualSellAmount:1,stored:10000},3,.9).premium,0);
assert.equal(stepMaterialPrice(priceState,{marketPrice:1000,quality:300,productionAmount:100,actualSellAmount:1,stored:10000},3,.46).premium,0);
assert.equal(stepMaterialPrice(priceState,{marketPrice:1000,quality:300,productionAmount:100,actualSellAmount:0,stored:0},3,.46).premium,0);
assert.equal(stepMaterialPrice(undefined,{marketPrice:1000,quality:300,productionAmount:100,actualSellAmount:100,stored:0},undefined,.46).premium,0);
console.log('Round 2 adaptive material price finds premium, bounds stock, and restores MP under pressure.');

// Real BN3 crisis: 9-person Agriculture offices have morale27.5 and energy43.
// Budget actual per-employee fees and service fresh game cycles, not 30s
// wall time. Check that crisis recovery receives a measured spend.
const {planCycleUpkeep}=await import(bundle('/corp/corp-morale-worker.js'));
const crisis=['Sector-12','Aevum','Chongqing','New Tokyo','Ishima','Volhaven'].map(city=>({div:'Agriculture',city,n:9,energy:43,morale:27.5}));
const plan=planCycleUpkeep(crisis,1.35e9,8.3e6,2.45e6);
assert.ok(plan.actions.length>=6);
assert.equal(plan.actions.find(a=>a.type==='tea').cost,4.5e6);
assert.ok(plan.actions.reduce((n,a)=>n+a.cost,0)<=plan.budget+1e-6);
assert.ok(1.35e9-plan.budget>=plan.floor);
assert.equal(planCycleUpkeep(crisis,100e6,8.3e6,2.45e6).actions.length,0);
assert.equal(planCycleUpkeep(crisis.map(o=>({...o,energy:100,morale:100})),1.35e9,8.3e6,2.45e6).actions.length,0);
const moraleWorker=await script('/corp/corp-morale-worker.js');
let fund=1.35e9, snapshots={}, partyOps=0, teaOps=0;
const cMock={hasCorporation:()=>true,getCorporation:()=>({funds:fund,revenue:8.3e6,expenses:2.45e6,divisions:['Agriculture']}),
    getOffice:()=>({numEmployees:9,avgEnergy:43,avgMorale:27.5}),
    buyTea:()=>{teaOps++;fund-=4.5e6;return true},
    throwParty:(_div,_city,unit)=>{partyOps++;fund-=9*unit;return 1+unit/1e7}};
const mock={args:['--phase','4','--cycle-upkeep','--div','Agriculture'],corporation:cMock,write:(f,v)=>snapshots[f]=v};
await moraleWorker(mock);
let report=JSON.parse(snapshots['/Temp/corp-morale-last.txt']);
assert.ok(teaOps+partyOps>=6);
assert.ok(Math.abs(1.35e9-fund-report.tea-report.party)<1);
console.log('Phase4 cycle-based morale prioritization and exact per-head spend verified.');

// Live baseline had 9-person offices, 3 business employees, zero output
// backlog and ~45% warehouse occupancy. No new purchase required.
const { stepAgriJobs, AGRI_JOB_TRIALS }=await import(bundle('/corp/corp-round2-wait.js'));
const sample={production:770,sold:755,stock:0,capacityUsed:.44,morale:98.6,energy:99};
let jobs;
for(let i=0;i<5;i++)jobs=stepAgriJobs(jobs,sample);
assert.equal(jobs.level,1);
for(let i=0;i<5;i++)jobs=stepAgriJobs(jobs,{...sample,production:816,sold:800});
assert.equal(jobs.level,2);
for(let i=0;i<5;i++)jobs=stepAgriJobs(jobs,{...sample,production:860,sold:845});
assert.equal(jobs.level,2);assert.equal(jobs.done,true);
jobs=stepAgriJobs(jobs,{...sample,stock:6000});
assert.equal(jobs.level,1);
jobs=stepAgriJobs(jobs,{...sample,stock:6000});
assert.equal(jobs.level,0);
let blocked;
for(let i=0;i<5;i++)blocked=stepAgriJobs(blocked,sample);
for(let i=0;i<5;i++)blocked=stepAgriJobs(blocked,{...sample,production:780,sold:755});
assert.equal(blocked.level,0);assert.equal(blocked.done,true);
assert.ok(AGRI_JOB_TRIALS.every(j=>Object.values(j).reduce((a,b)=>a+b,0)===9));
console.log('Phase4 workforce trials increase realized sales or roll back; delayed samples, backlog, and fixed staffing verified.');

// Actual BN3 phase4 prices and base inventories show large unrealized
// productivity in cash-funded Hardware/AI/Robots, not expensive RE.
const {planProductiveBoost}=await import(bundle('/corp/corp-round2-wait.js'));
const mats=[{name:'Hardware',stored:2520,price:7910,size:.06,factor:.20,cap:6300},
    {name:'Robots',stored:86,price:74609,size:.50,factor:.30,cap:600},
    {name:'AI Cores',stored:2268,price:16104,size:.10,factor:.30,cap:5670}];
const boost=planProductiveBoost(mats,2750*.62-1064,1e8);
assert.ok(boost.cost<=1e8+1&&boost.space<=2750*.62-1064+1e-6);
assert.ok(boost.gain>.30,'native formula predicts useful productive gain at observed prices');
for(const o of boost.orders){const m=mats.find(m=>m.name===o.name);assert.ok(o.qty+m.stored<=m.cap);}
assert.equal(planProductiveBoost(mats,0,1e8).orders.length,0);
assert.equal(planProductiveBoost(mats,1000,0).orders.length,0);
assert.equal(planProductiveBoost(mats.map(m=>({...m,price:0})),1000,1e8).orders.length,0);
console.log('Cash/space constrained native production multiplier planner:',JSON.stringify(boost));

// Force-spike qualification and cash admission remain valid after market
// dips/actual material spending and restart, without transferring to a
// different corporation or investment round.
const {advanceRound2Spike,recoveredAgriTrial}=await import(bundle('/corp/corp-round2-wait.js'));
const spikeInput={round:2,offer:4.6e12,funds:8e9,trigger:4.5e12,cashTarget:25e9,ready:true};
let sp=advanceRound2Spike(null,'node/corp',spikeInput);
assert.equal(sp.qualified,true);assert.equal(sp.armed,false);
sp=advanceRound2Spike(JSON.parse(JSON.stringify(sp)),'node/corp',{...spikeInput,offer:4.4e12,funds:25e9});
assert.equal(sp.armed,true);
sp=advanceRound2Spike(sp,'node/corp',{...spikeInput,offer:4e12,funds:-15e9});
assert.equal(sp.armed,true);
assert.equal(advanceRound2Spike(sp,'other',{...spikeInput,offer:4e12,funds:1e9}).qualified,false);
assert.equal(advanceRound2Spike(sp,'node/corp',{...spikeInput,round:3}).armed,false);
const liveJobs={Operations:3,Engineer:2,Business:1,Management:3};
assert.equal(recoveredAgriTrial(liveJobs,sample).level,2);
assert.equal(recoveredAgriTrial(liveJobs,{...sample,stock:6000}),null);
assert.equal(recoveredAgriTrial(liveJobs,{...sample,sold:0}),null);
console.log('Forced-spike stage latches and healthy native office resume verified.');

// Round 3 must size plans for actual hired staff, not an unfilled future target.
const {getPrivateStageOfficeJobs}=await import(bundle('/corp/corp-round3.js'));
assert.deepEqual(getPrivateStageOfficeJobs('Agriculture','Sector-12',20),{ops:6,eng:8,biz:1,mgmt:3,rnd:2});
assert.deepEqual(getPrivateStageOfficeJobs('Tobacco','Aevum',20),{ops:2,eng:2,biz:0,mgmt:0,rnd:16});
const tobaccoRecovery=[{div:'Tobacco',city:'Sector-12',n:90,energy:82,morale:89}];
assert.equal(planCycleUpkeep(tobaccoRecovery,1e12,1e6,2e6).actions.length,0);
const r3Plan=planCycleUpkeep(tobaccoRecovery,1e12,1e6,2e6,{recoverAll:true,recoveryThreshold:95});
assert.equal(r3Plan.actions.length,2);
assert.equal(r3Plan.actions.find(a=>a.type==='tea').cost,45e6);
assert.ok(r3Plan.actions.reduce((n,a)=>n+a.cost,0)<=r3Plan.budget);
assert.equal(planCycleUpkeep(tobaccoRecovery,1e6,1e6,2e6,{recoverAll:true,recoveryThreshold:95}).actions.length,0);
console.log('R3 actual-staff plans and all-division bounded recovery verified.');

const {privateStageRequiredUpgrade}=await import(bundle('/corp/corp-round3.js'));
assert.equal(privateStageRequiredUpgrade('post-r3','Smart Factories'),14);
assert.equal(privateStageRequiredUpgrade('post-r3','Smart Storage'),16);
assert.equal(privateStageRequiredUpgrade('post-r3','ABC SalesBots'),8);
assert.equal(privateStageRequiredUpgrade('pre-ipo','Smart Factories'),16);
assert.equal(privateStageRequiredUpgrade('pre-ipo','Smart Storage'),18);
assert.equal(privateStageRequiredUpgrade('pre-ipo','Wilson Analytics'),4);
console.log('R3 mandatory upgrade floors remain fixed even when optional ROI signals recommend more.');
