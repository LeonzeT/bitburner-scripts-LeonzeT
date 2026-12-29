import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const m=await import(pathToFileURL(resolve('corp/liquidity.js')));
const epoch={currentNode:5,lastAugReset:100,lastNodeReset:50};
const base={version:1,mode:'self',owner:1,stockPid:2,node:5,aug:100,nodeReset:50,now:200,protectedCash:8e9,floor:158e9,needed:64,state:'active'};
const valid=(r,now=200,alive=()=>true)=>m.parseCashRequest(JSON.stringify({...base,...r}),epoch,now,alive);
assert.equal(valid({}).floor,158e9);
assert.equal(valid({state:'hold'}).state,'hold');
for(const [r,now,alive] of [[{node:3}],[{aug:99}],[{nodeReset:49}],[{mode:'auto'}],[{mode:'off'}],[{owner:0}],[{stockPid:0}],[{state:'other'}],[{floor:150e9}],[{protectedCash:1}],[{needed:0}],[{},15201],[{},199],[{},200,()=>false]])assert.equal(valid(r,now,alive),null);
assert.equal(m.parseCashRequest('bad',epoch,200,()=>true),null);
const positions=[{sym:'A',side:'Long',shares:1000,unit:1000},{sym:'B',side:'Short',shares:1000,unit:2000}];
const gain=(p,n)=>n*p.unit-100000;
assert.equal(m.chooseSale(positions,0,gain),null);
assert.equal(m.chooseSale(positions,3000000,gain),null);
assert.equal(m.chooseSale(positions,400000,gain).count,500);
assert.equal(m.chooseSale(positions,1100000,gain).count,1000);
assert.deepEqual(m.chooseSale([positions[1]],500001,gain).count,301);
const stale=m.liquidationCommand();new Function('ns','return '+stale);
for(const act of ['buyStock','buyShort'])new Function('ns','return '+m.guardedBuyCommand(act));
for(const act of ['purchaseWseAccount','purchaseTixApi','purchase4SMarketData','purchase4SMarketDataTixApi'])new Function('ns','return '+m.guardedAccessCommand(act));
const manifest=JSON.parse(readFileSync('manifest.json','utf8'));
for(const [path,hash] of Object.entries(manifest)){
 const content=readFileSync(path,'utf8').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 assert.equal(createHash('sha256').update(content).digest('hex'),hash,path)
}
console.log('CORP_LIQUIDITY_PURE_GATE '+JSON.stringify({manifestFiles:Object.keys(manifest).length,requestRejections:14,nativeCommandSyntax:true,partialShares:true}));
