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
