import assert from 'node:assert/strict';
import {protectedInputBuffer} from '../corp/corp-warehouse-relief.js';
import {COMMON as C} from '../corp/corp-constants.js';
import {batchInputDemand,productInputQualityTarget,blendedQuality,planBufferedImport,allocateTransfers,formatRate,reconcileExport,makeSupplyChain} from '../corp/corp-supply-chain.js';
assert.equal(batchInputDemand([1568,1568],.2),313.6);
assert.equal(batchInputDemand([0,1568],.2),313.6);
assert.equal(productInputQualityTarget(10000),100);
assert.equal(protectedInputBuffer(1000,-300,10),3150);
assert.equal(protectedInputBuffer(2000,-100,10),2000);
assert.equal(blendedQuality(1000,200,1000,1),100.5);
let p=planBufferedImport({stored:20000,consumption:60,floor:60,capacity:60000,freeUnits:12000,maturity:1});
assert.equal(p.rate,0,'overfull recipient must stop refilling');
p=planBufferedImport({stored:0,consumption:0,floor:5,seed:400,capacity:60000,freeUnits:10000});assert.ok(p.rate>=5,'cold start demand floor must seed supply');
p=planBufferedImport({stored:0,consumption:0,floor:5,seed:400,capacity:60000,freeUnits:0});assert.equal(p.rate,0,'no free space means no startup refill');
p=planBufferedImport({stored:6000,consumption:300,floor:300,capacity:60800,freeUnits:10000,maturity:1,pressureStock:4000});assert.equal(p.target,4000);assert.equal(p.rate,100,'above safe target drain inventory naturally');
p=planBufferedImport({stored:1000,consumption:300,floor:300,capacity:60800,freeUnits:10000,maturity:1,pressureStock:100});assert.equal(p.target,3150,'protect at least one cycle of inputs when physically feasible');
assert.deepEqual(allocateTransfers(40,[{rate:100,core:20},{rate:200,core:20}]),[20,20]);
assert.deepEqual(allocateTransfers(20,[{rate:100,core:30},{rate:200,core:10,qualityWeight:2}]),[15,5]);
let a=allocateTransfers(60,[{rate:100,core:20,qualityWeight:1},{rate:100,core:20,qualityWeight:2}]);assert.ok(a[1]>a[0]);assert.ok(Math.abs(a[0]+a[1]-60)<1e-8);
for(let i=0;i<1000;i++){let b=i*.61,ds=[{rate:50+i*.7,core:i*.2},{rate:160-i*.15,core:40,qualityWeight:2}];let r=allocateTransfers(b,ds);assert.ok(r.every((v,j)=>v>=0&&v<=Math.max(0,ds[j].rate)+1e-8));assert.ok(r.reduce((a,b)=>a+b,0)<=b+1e-8);assert.ok(r.map(formatRate).map(Number).reduce((a,b)=>a+b,0)<=b+1e-8);}
// Fake native API keeps persistent exports, throws duplicate/missing warehouse,
// and copies readbacks (as actual game API does). Six cities, three route kinds.
const names=[C.DIV_AGRI,C.DIV_CHEM,C.DIV_TOBACCO],m=new Map(),w=new Map();let calls=0,fail=null;
for(const div of names)for(const city of C.CITIES){w.set(div+city,{size:4000,sizeUsed:2200});for(const material of ['Plants','Chemicals','Water'])m.set(div+city+material,{exports:[],stored:1000,productionAmount:div===C.DIV_AGRI&&material==='Plants'?500:div===C.DIV_CHEM&&material==='Chemicals'?100:material==='Water'?-100:-60,quality:div===C.DIV_AGRI?250:10,importAmount:40,buyAmount:20});}
const c={hasUnlock:()=>true,hasWarehouse:(d,ci)=>w.has(d+ci),getWarehouse:(d,ci)=>w.get(d+ci),getDivision:d=>({cities:C.CITIES,products:['p']}),getProduct:()=>({developmentProgress:100,rating:10000}),getMaterial:(d,ci,mat)=>structuredClone(m.get(d+ci+mat)),getMaterialData:()=>({size:.05}),exportMaterial:(s,sc,t,tc,mat,amount)=>{calls++;const target=m.get(s+sc+mat);if(target.exports.some(x=>x.division===t&&x.city===tc))throw Error('duplicate');if(fail===amount)throw Error('replacement rejected');target.exports.push({division:t,city:tc,amount});},cancelExportMaterial:(s,sc,t,tc,mat)=>{const v=m.get(s+sc+mat);v.exports=v.exports.filter(x=>x.division!==t||x.city!==tc);},sellMaterial:()=>{},setSmartSupplyOption:()=>{}};
const city=C.CITIES[0];assert.equal(reconcileExport(c,C.DIV_AGRI,city,C.DIV_TOBACCO,city,'Plants','55').ok,true);fail='77';assert.equal(reconcileExport(c,C.DIV_AGRI,city,C.DIV_TOBACCO,city,'Plants','77').restored,true);assert.equal(c.getMaterial(C.DIV_AGRI,city,'Plants').exports[0].amount,'55');fail=null;
const factory=()=>makeSupplyChain({c,C,demandFloor:()=>60,finishedProducts:()=>2,publicStage:true});let configure=factory();let x=configure();assert.equal(x.rows.length,18);assert.ok(x.ready);assert.equal(x.rows.filter(r=>r.to===C.DIV_TOBACCO).every(r=>r.qualityTarget===100),true);assert.equal(x.rows.filter(r=>r.to===C.DIV_TOBACCO).every(r=>r.imported===40&&r.marketBuy===20),true);assert.equal(x.rows.filter(r=>r.to===C.DIV_AGRI).every(r=>r.requested<=100),true);
let before=calls;assert.ok(factory()().ready);assert.equal(calls,before,'restart must preserve matching routes');
const removed=C.CITIES[1];w.delete(C.DIV_TOBACCO+removed);assert.equal(configure().ready,false);w.set(C.DIV_TOBACCO+removed,{size:4000,sizeUsed:2200});let source=m.get(C.DIV_AGRI+removed+'Plants');source.exports=source.exports.filter(x=>x.division!==C.DIV_TOBACCO);assert.ok(configure().ready,'late warehouse route repairs automatically');
// A full destination blocks buffer increases even if source stock is abundant.
w.set(C.DIV_TOBACCO+city,{size:4000,sizeUsed:4000});m.get(C.DIV_TOBACCO+city+'Plants').stored=20000;let full=configure().rows.find(r=>r.city===city&&r.to===C.DIV_TOBACCO);assert.equal(full.requested,0);
console.log('Supply chain: recipe, quality, stock, shortage, 1000 allocation cases, 18 routes, restart, failed update, late warehouse, overflow verified.');
