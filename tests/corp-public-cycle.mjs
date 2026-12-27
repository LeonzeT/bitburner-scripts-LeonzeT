import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planBoostRefills,ta2SalesIncrement,eligibleDiscretionary,surplusAfterExport,materialSaleQuote} from '../corp/corp-public-policy.js';
import {planCycleUpkeep} from '../corp/corp-morale-worker.js';
const mats=[
    {name:'Real Estate',size:.005,factor:.72,price:8e4,stored:0},
    {name:'Hardware',size:.06,factor:.2,price:8e3,stored:0},
    {name:'Robots',size:.5,factor:.3,price:7.5e4,stored:0},
    {name:'AI Cores',size:.1,factor:.3,price:1.5e4,stored:0},
];
for(let i=0;i<1000;i++){
    const fs=Array.from({length:18},(_,j)=>({div:'d',city:String(j),mats:mats.map(m=>({...m,stored:(i*j)%500})),size:10000,used:3000+i*6,cycleSpace:i*5,enabled:(i+j)%3!==0}));
    const budget=i*1e7, p=planBoostRefills(fs,budget);
    assert.ok(p.spend<=budget+1e-3);
    for(const f of fs){
        const buys=p.rows.filter(x=>x.city===f.city);
        assert.equal(buys.length,4);
        const volume=buys.reduce((s,x)=>s+x.qty*x.size,0);
        const headroom=Math.max(f.size*.22,f.cycleSpace*1.15);
        assert.ok(volume<=Math.max(0,f.size-f.used-headroom)+1e-7);
        if(!f.enabled)assert.ok(buys.every(x=>x.rate===0));
        assert.ok(buys.every(x=>Number.isFinite(x.rate)&&x.rate>=0));
    }
}
assert.equal(planBoostRefills([{div:'a',city:'x',mats,size:100,used:100,cycleSpace:0,enabled:true}],1e10).spend,0);
assert.ok(planBoostRefills([{div:'a',city:'x',mats,size:10000,used:0,cycleSpace:0,enabled:true}],1e10).spend>0);
assert.equal(ta2SalesIncrement(100,50,4),50);
assert.equal(ta2SalesIncrement(100,100,4),0);
assert.ok(eligibleDiscretionary(1e9,1e6,1e12));
assert.equal(eligibleDiscretionary(1e9,1e3,1e12),false);
assert.equal(eligibleDiscretionary(1e9,1e6,1e10),false);
assert.equal(surplusAfterExport(100),'MAX-105');
assert.equal(surplusAfterExport(0),'MAX');
const quoteArgs={stored:5000,amount:'MAX',quality:800,marketPrice:5000,markup:3,demand:80,competition:60,businessProduction:1000,awareness:1000,popularity:1000,advertisingFactor:.04,salesBots:10};
const quote=materialSaleQuote(quoteArgs);assert.ok(quote.price>5000&&quote.qty===500);
assert.ok(quote.potential*(quoteArgs.quality/quoteArgs.markup/quote.premium)**2>=quote.qty);
assert.equal(materialSaleQuote({...quoteArgs,amount:'MAX-100'}).qty,400);
for(const bad of [{amount:'0'},{demand:undefined},{stored:1e12},{markup:0}])assert.equal(materialSaleQuote({...quoteArgs,...bad}),null);
const raised=planCycleUpkeep([{div:'Tobacco',city:'Aevum',n:60,morale:105,energy:105,maxMorale:110,maxEnergy:110}],1e12,1e9,1e8,{recoverAll:true,recoveryThreshold:95});
assert.equal(raised.actions.length,2,'researched max energy/morale must not be capped at 100');
console.log('Public cycle model: 1000 × 18 warehouses, aggregate cash/space bounds, TA2 premium math, raised morale caps.');

const bundleCache=new Map();
function bundle(path){
    if(bundleCache.has(path))return bundleCache.get(path);
    const code=readFileSync(new URL('..'+path,import.meta.url),'utf8').replace(/^import\s+([\s\S]*?)\s+from\s+(['"])([./][^'"]+\.js)\2;?/gm,(whole,imports,q,file)=>{
        const child=file.startsWith('/')?file:new URL(file,'https://test'+path).pathname;
        return 'import '+imports+' from '+q+bundle(child)+q+';';
    });
    let result='data:text/javascript;base64,'+Buffer.from(code).toString('base64');
    bundleCache.set(path,result);return result;
}
const {main}=await import(bundle('/corp/corp-autopilot.js'));
const cities=['Aevum','Chongqing','Sector-12','New Tokyo','Ishima','Volhaven'];
const divs=['Agriculture','Chemical','Tobacco'];
const sizes=Object.fromEntries([...mats.map(m=>[m.name,m.size]),['Plants',.05],['Chemicals',.05],['Water',.05],['Food',.03]]);
const prod={Agriculture:{Plants:500,Food:500,Water:-250,Chemicals:-100},Chemical:{Chemicals:100,Plants:-100,Water:-50},Tobacco:{Plants:-200}};
const req={Agriculture:{Water:.5,Chemicals:.2},Chemical:{Plants:1,Water:.5},Tobacco:{Plants:1}};
for(const scenario of ['positive','advert','temporary-loss','no-market','disable-pricing','private']){
    const stop=Error('end simulation'), events=[], files={}, materials=new Map(), warehouse=new Map(), orders=new Map();
    const publicCorp=scenario!=='private', profit=scenario==='temporary-loss'?-1e8:9e8;
    let salesLevel=25, ticks=0, funds=1e12, fakeNow=Date.now();
    const realNow=Date.now;Date.now=()=>fakeNow;
    const key=(d,c,m)=>[d,c,m].join('|');
    const material=(d,c,m)=>materials.get(key(d,c,m));
    for(const d of divs)for(const city of cities){
        warehouse.set(key(d,city,''),{size:10000,sizeUsed:3500,level:12,smartSupplyEnabled:true});
        for(const [name,size] of Object.entries(sizes))materials.set(key(d,city,name),{stored:mats.some(m=>m.name===name)?100:1000,productionAmount:prod[d]?.[name]??0,actualSellAmount:Math.max(0,prod[d]?.[name]??0),marketPrice:8000,quality:200,demand:80,competition:60,desiredSellAmount:"0",desiredSellPrice:"MP",exports:[],buyAmount:0});
        for(const m of mats)orders.set(key(d,city,m.name),50); // stale inherited orders
    }
    const corp={
        hasCorporation:()=>true,getCorporation:()=>({name:'Test',public:publicCorp,funds,revenue:1e9,expenses:1e9-profit,divisions:divs,totalShares:1.5e9,numShares:3e8,issuedShares:0,dividendRate:.25}),
        getDivision:d=>divs.includes(d)?{name:d,cities,researchPoints:200000,products:d==='Tobacco'?['p1','p2','p3']:[],lastCycleRevenue:9e8,awareness:1000,popularity:1000}:null,
        getWarehouse:(d,c)=>{const w=warehouse.get(key(d,c,''));if(!w)throw Error('missing warehouse');return {...w}},
        getOffice:()=>({size:120,numEmployees:120,employeeJobs:{Operations:30,Engineer:40,Management:15},employeeProductionByJob:{Business:1000},avgEnergy:96,maxEnergy:100,avgMorale:96,maxMorale:100}),
        getIndustryData:d=>({requiredMaterials:req[d],producedMaterials:d==='Agriculture'?['Plants','Food']:d==='Chemical'?['Chemicals']:[],realEstateFactor:.72,hardwareFactor:.2,robotFactor:.3,aiCoreFactor:.3,advertisingFactor:.04}),
        getMaterialData:m=>({size:sizes[m],baseMarkup:3}),getMaterial:(d,c,m)=>{let v=material(d,c,m);if(!v)throw Error('missing material');return structuredClone(v)},
        getProduct:(d,c,p)=>({name:p,developmentProgress:p==='p3'?50:100,rating:10000,effectiveRating:10000,actualSellAmount:100,productionAmount:100,productionCost:1e3,stored:0,size:.05}),
        hasUnlock:u=>scenario!=="no-market"||!["Market Research - Demand","Market Data - Competition"].includes(u),hasResearched:()=>true,getUpgradeLevel:u=>u==='ABC SalesBots'?salesLevel:100,getUpgradeLevelCost:u=>u==='ABC SalesBots'&&scenario!=='advert'?1e9:Infinity,getHireAdVertCount:()=>100,getHireAdVertCost:()=>scenario==='advert'?1e9:Infinity,hireAdVert:d=>{events.push(['advert',d]);funds-=1e9},
        levelUpgrade:u=>{events.push(['upgrade',u]);salesLevel++;funds-=1e9},
        exportMaterial:(d,c,t,tc,m,amount)=>{const v=material(d,c,m);if(v.exports.some(e=>e.division===t&&e.city===tc))throw Error('duplicate');v.exports.push({division:t,city:tc,amount});},
        cancelExportMaterial:(d,c,t,tc,m)=>{const v=material(d,c,m);v.exports=v.exports.filter(e=>e.division!==t||e.city!==tc)},
        sellMaterial:(...args)=>{events.push(['sellMaterial',...args]);const m=material(...args.slice(0,3));if(m){m.desiredSellAmount=args[3];m.desiredSellPrice=args[4]}},
        setProductMarketTA2:(...args)=>events.push(['ta2',...args]),sellProduct:(...args)=>events.push(['sellProduct',...args]),
        buyMaterial:(d,c,m,q)=>{orders.set(key(d,c,m),q);events.push(['buy',ticks,d,c,m,q])},
        buyTea:(...a)=>{events.push(['tea',...a]);return true},throwParty:(...a)=>{events.push(['party',...a]);return 1},
        nextUpdate:async()=>{
            fakeNow+=2500;if(++ticks>6)throw stop;
            const phase=['START','EXPORT','SALE'][(ticks-1)%3];if(phase!=='START')return phase;
            events.push(['start',ticks]);
            if(ticks===1)assert.ok([...orders.values()].every(v=>v===0),'inherited orders must stop before first cycle');
            for(const [k,q] of orders){
                const m=materials.get(k), qty=q*10; m.stored+=qty;funds-=qty*m.marketPrice;
                const [d,city,name]=k.split('|');warehouse.get(key(d,city,'')).sizeUsed+=qty*sizes[name];
            }
            return 'START';
        }
    };
    const api=new Proxy(corp,{get:(o,k)=>{
        if(['getInvestmentOffer','hasWarehouse'].includes(k))throw Error('unnecessary API '+k);
        return o[k]??(()=>undefined);
    }});
    const ns={corporation:api,pid:1,args:['--no-tail'],getHostname:()=>'home',getScriptName:()=>'corp/corp-autopilot.js',ps:()=>[],
        read:k=>files[k]??'',write:(k,v)=>files[k]=v,rm:k=>delete files[k],
        getResetInfo:()=>({currentNode:3}),getServerMoneyAvailable:()=>1e9,flags:()=>({'no-tail':true,'disable-material-pricing':scenario==='disable-pricing'}),atExit:()=>{},disableLog:()=>{},clearLog:()=>{},print:()=>{},ui:{openTail:()=>{}},
        sleep:async()=>{throw stop}};
    if(!publicCorp){await main(ns);assert.equal(events.length,0);Date.now=realNow;continue;}
    await assert.rejects(main(ns),e=>e===stop);Date.now=realNow;
    assert.ok(events.some(e=>e[0]==='sellProduct'),'continued sales even during loss');
    assert.ok(events.some(e=>e[0]==='sellMaterial'&&e[1]==='Chemical'&&typeof e[4]==='string'&&e[4].startsWith('MAX-')));
    assert.ok(JSON.parse(files['/Temp/corp-supply-chain.txt']).ready);
    assert.ok(JSON.parse(files['/Temp/corp-public-cycle.txt']).cycleCount>=1);
    const custom=events.some(e=>e[0]==='sellMaterial'&&typeof e[5]==='string'&&e[5].startsWith('MP+'));
    const quoteRows=JSON.parse(files['/Temp/corp-public-pricing.txt']).rows;
    if(['no-market','disable-pricing'].includes(scenario)){assert.equal(custom,false);assert.equal(quoteRows.length,0);}
    else{assert.ok(custom);assert.ok(quoteRows.length>0);}
    assert.ok([...orders.values()].every(v=>v===0),'failed update clears persistent rates');
    if(scenario==='advert'){
        assert.ok(events.some(e=>e[0]==='advert'&&e[1]==='Tobacco'));
    }else if(scenario==='positive'){
        assert.ok(events.some(e=>e[0]==='upgrade'&&e[1]==='ABC SalesBots'),'sold-out TA2 output still benefits price');
        assert.ok(events.filter(e=>e[0]==='buy'&&e[1]>0&&e[5]>0).length>0);
        assert.ok(events.some(e=>e[0]==='tea'));
    }else if(scenario==='temporary-loss'){
        assert.equal(events.filter(x=>x[0]==='buy'&&x[5]>0).length,0);
        assert.equal(events.filter(x=>x[0]==='upgrade').length,0);
    }
    console.log('Actual public entrypoint:',scenario,'passed.');
}
