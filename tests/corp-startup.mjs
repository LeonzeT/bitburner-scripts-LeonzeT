// node tests/corp-startup.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const url = s => 'data:text/javascript;base64,' + Buffer.from(s).toString('base64');
const read = path => readFileSync(new URL('..'+path,import.meta.url),'utf8');
async function script(path) {
    return (await import(url(read(path).replace(/(?<=from )(['"])(\/[^'"]+\.js)\1/g,(match,q,file) =>
        q+url(file==='/helpers.js' ? 'export const formatMoney=String' : read(file))+q)))).main;
}
const setup=await script('/corp/corp-setup.js'), round1=await script('/corp/corp-round1.js');
for (const mode of ['self','seed','declined','cash-drop','existing']) {
    let owned=mode==='existing', calls=[], invalid=[], materials=[], launched=false,routed=false;
    const node=mode==='seed'?3:2;
    const files={'/Temp/corp-funding.txt':JSON.stringify({node,launch:true,now:Date.now(),protectedCash:8e9})};
    const corporation=new Proxy({
        hasCorporation:()=>owned,
        createCorporation:(name,self)=>{ calls.push(self); return owned=mode!=='declined'; },
        getCorporation:()=>({name:'Test',funds:150e9,divisions:[]}),
        getInvestmentOffer:()=>({round:1,funds:0}),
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
        getScriptName:()=>'corp/corp-setup.js',getHostname:()=>'home',atExit:noop,disableLog:noop,clearLog:noop,sleep:noop,ps:()=>[],isRunning:()=>false,
        run:(p,t,...args)=>{assert.ok(p.endsWith('corp-round1.js'));routed=true;ns.args=args;return 1}};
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
        run:p=>{routed=p.endsWith('corp-round1.js');return 1},
        ui:{openTail:noop},getScriptName:()=>'corp/corp-setup.js',getHostname:()=>'home',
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
