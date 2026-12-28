/** Shared corporation supply policy. Rates are units per game-second; inventory is units.
 * Stage callbacks estimate startup demand/maturity; all route decisions and verification
 * are shared. Do not mix unknown market cycles with wall time, or count co-products twice.
 */
const n = v => Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0;
const clamp01 = v => Math.min(1, n(v));
export const batchInputDemand = (outputRates, coefficient) => Math.max(0, ...outputRates.map(n)) * n(coefficient);
export const productInputQualityTarget = rating => Math.sqrt(n(rating));
export const blendedQuality = (stock, quality, incoming, incomingQuality) => {
    const total = n(stock) + n(incoming);
    return total > 0 ? (n(stock)*n(quality) + n(incoming)*n(incomingQuality))/total : 1;
};
// Retain the established R2 inventory bound. At START the next production consumes
// stock before export. At later cycle phases this allows at most one extra cycle;
// repeated planning reduces the rate when inventory is already above its target.
export function boundExportRate(stored, consumption, targetStock, requestedRate, cycleSeconds=10) {
    return Math.max(0, Math.min(n(requestedRate), n(consumption)+(n(targetStock)-n(stored))/Math.max(1,n(cycleSeconds))));
}
export function planBufferedImport({stored, consumption, floor=0, seed=0, maturity=0, baseBufferCycles=2,
    matureBufferCycles=4, baseWarehousePct=.10, matureWarehousePct=.18, capacity, freeUnits=Infinity,
    cycle=10, refillCycles=4, headroom=1.1, pressureStock=Infinity}) {
    const observed=n(consumption), demand=Math.max(observed,n(floor));
    const lerp=(a,b)=>a+(b-a)*clamp01(maturity);
    const configured=Math.max(n(seed), demand*n(headroom)*cycle*lerp(baseBufferCycles,matureBufferCycles));
    const storageCap=n(capacity)*lerp(baseWarehousePct,matureWarehousePct);
    // Missing capacity is not unlimited storage. Preserve one-cycle demand first,
    // but do not use all spare warehouse space for optional input inventory.
    // Do not refill toward a target that conflicts with the warehouse-relief trigger.
    // Where possible, retain at least one complete next production batch.
    const pressureCap=pressureStock===Infinity?Infinity:Math.max(demand*cycle*1.05,n(pressureStock));
    const target=Math.min(configured,storageCap,pressureCap,n(stored)+n(freeUnits===Infinity?capacity:freeUnits)*.8+observed*cycle);
    const request=demand*n(headroom)+Math.max(0,target-n(stored))/Math.max(cycle*refillCycles,1);
    const rate=boundExportRate(stored,observed,target,request,cycle);
    return {rate,demand,core:Math.min(rate,demand),target,observed};
}
export function formatRate(value) {
    const rate=n(value), step=rate>=1000?25:rate>=250?5:rate>=50?1:rate>=10?.5:.1;
    const q=Math.floor((rate+1e-8)/step)*step;
    return q<=0?'0':q.toFixed(step>=1?0:1);
}
// Core consumption/seed first, optional buffer second. No recipient is starved
// merely because another has a larger buffer. High-value quality deficit can
// weight the *optional* buffer allocation, never the essential supply share.
export function allocateTransfers(budget, demands) {
    let left=n(budget);
    const result=demands.map(()=>0);
    for (const kind of ['core','buffer']) {
        let need=demands.map((d,i)=>kind==='core'?Math.min(n(d.rate),n(d.core)):Math.max(0,n(d.rate)-result[i]));
        if(kind==='buffer') need=need.map((v,i)=>v*Math.max(1,n(demands[i].qualityWeight)||1));
        const limits=demands.map((d,i)=>kind==='core'?Math.min(n(d.rate),n(d.core)):Math.max(0,n(d.rate)-result[i]));
        // Bounded weighted water-fill: redistribute if a route reaches its own cap.
        for(let pass=0;pass<demands.length && left>1e-8;pass++) {
            const total=need.reduce((a,b)=>a+b,0); if(total<=0) break;
            const spend=Math.min(left,limits.reduce((a,b)=>a+b,0)); let used=0;
            for(let i=0;i<need.length;i++) {const grant=Math.min(limits[i],spend*need[i]/total);result[i]+=grant;limits[i]-=grant;used+=grant; if(limits[i]<=1e-8)need[i]=0;}
            left-=used;if(used<=1e-8)break;
        }
    }
    return result;
}
// getWarehouse throws for a missing warehouse. Use a single already-required
// API for presence and data instead of paying a second Netscript RAM charge.
export function warehouseExists(c,div,city) {try{return !!c.getWarehouse(div,city)}catch{return false}}
// Duplicate exports throw in BB 3.0.2. Read before modifying and verify afterward;
// if a replacement fails, restore the previous route if possible rather than dropping it.
export function reconcileExport(c, source, city, target, targetCity, material, amount) {
    const find=()=>{
        const list=c.getMaterial(source,city,material).exports;
        if(!Array.isArray(list))throw Error('Export readback unavailable');
        return list.find(x=>x.division===target && x.city===targetCity);
    };
    let previous;
    try {
        if(!warehouseExists(c,source,city)||!warehouseExists(c,target,targetCity))return {ok:false,reason:'warehouse unavailable'};
        c.getMaterial(target,targetCity,material);
        previous=find();
        if(previous && String(previous.amount)===String(amount))return {ok:true,changed:false};
        if(previous)c.cancelExportMaterial(source,city,target,targetCity,material);
        c.exportMaterial(source,city,target,targetCity,material,String(amount));
        if(String(find()?.amount)!==String(amount))throw Error('Export readback differs');
        return {ok:true,changed:true};
    } catch(e) {
        let restored=false;
        if(previous)try {if(!find())c.exportMaterial(source,city,target,targetCity,material,String(previous.amount));restored=String(find()?.amount)===String(previous.amount);}catch{}
        return {ok:false,restored,reason:String(e?.message??e)};
    }
}
const routeSpecs = C => [
    {from:C.DIV_AGRI,to:C.DIV_CHEM,material:'Plants',seed:C.EXPORT_DYNAMIC_CHEM_PLANT_SEED,baseBufferCycles:C.EXPORT_DYNAMIC_CHEM_PLANT_BUFFER_CYCLES,matureBufferCycles:C.EXPORT_DYNAMIC_CHEM_PLANT_BUFFER_CYCLES_MATURE,baseWarehousePct:C.EXPORT_DYNAMIC_CHEM_PLANT_WAREHOUSE_PCT,matureWarehousePct:C.EXPORT_DYNAMIC_CHEM_PLANT_WAREHOUSE_PCT_MATURE},
    {from:C.DIV_AGRI,to:C.DIV_TOBACCO,material:'Plants',seed:C.ROUND2_TOB_PLANT_EXPORT_SEED,baseBufferCycles:C.EXPORT_DYNAMIC_TOB_PLANT_BUFFER_CYCLES,matureBufferCycles:C.EXPORT_DYNAMIC_TOB_PLANT_BUFFER_CYCLES_MATURE,baseWarehousePct:C.EXPORT_DYNAMIC_TOB_PLANT_WAREHOUSE_PCT,matureWarehousePct:C.EXPORT_DYNAMIC_TOB_PLANT_WAREHOUSE_PCT_MATURE},
    {from:C.DIV_CHEM,to:C.DIV_AGRI,material:'Chemicals',seed:C.EXPORT_DYNAMIC_AGRI_CHEM_SEED,baseBufferCycles:C.EXPORT_DYNAMIC_AGRI_CHEM_BUFFER_CYCLES,matureBufferCycles:C.EXPORT_DYNAMIC_AGRI_CHEM_BUFFER_CYCLES_MATURE,baseWarehousePct:C.EXPORT_DYNAMIC_AGRI_CHEM_WAREHOUSE_PCT,matureWarehousePct:C.EXPORT_DYNAMIC_AGRI_CHEM_WAREHOUSE_PCT_MATURE}
];
// Runtime adapters keep phase-specific bootstrapping (e.g. first Tobacco product)
// but share exact routing. Report actual observed imports separately from requested rates.
export function makeSupplyChain({c,C,log=()=>{},demandFloor,maturity=()=>1,finishedProducts,materialSize,publicStage=false}) {
    const failed=new Map();
    const specs=routeSpecs(C);
    const read=(fn,fallback=null)=>{try{return fn()}catch{return fallback;}};
    const sizeOf=m=>Math.max(1e-9,n(materialSize?materialSize(m):read(()=>c.getMaterialData(m).size,.05))||.05);
    return function configure() {
        if(!read(()=>c.hasUnlock(C.UNLOCKS.export),false))return {ready:false,rows:[],expected:0};
        const rows=[];let expected=0;
        const productCount=n(read(()=>finishedProducts(),0));
        for(const city of C.CITIES) {
            const plans=specs.map(spec=>{
                if(!read(()=>warehouseExists(c,spec.from,city)&&warehouseExists(c,spec.to,city),false))return null;
                expected++;
                const input=read(()=>c.getMaterial(spec.to,city,spec.material));
                const source=read(()=>c.getMaterial(spec.from,city,spec.material));
                const wh=read(()=>c.getWarehouse(spec.to,city));
                if(!input||!source||!wh)return {spec,city,unreadable:true};
                const obs=n(-Number(input.productionAmount??0));
                const size=sizeOf(spec.material);
                const floor=n(read(()=>demandFloor(spec.to,city),0));
                // Leave headroom for water, other required inputs and output. Use
                // the same trigger thresholds as relief, with a small hysteresis.
                const targetUsage=spec.to===C.DIV_CHEM?.75:spec.to===C.DIV_TOBACCO?.81:.78;
                const nonInputSpace=Math.max(0,n(wh.sizeUsed)-n(input.stored)*size);
                const pressureStock=Math.max(0,n(wh.size)*targetUsage-nonInputSpace)/size;
                const active=spec.to!==C.DIV_TOBACCO || productCount>0;
                let qualityTarget=0,qualityWeight=1,productMetrics=[];
                if(spec.to===C.DIV_TOBACCO&&active) {
                    const products=read(()=>c.getDivision(spec.to).products,[]);
                    for(const name of products) {const p=read(()=>c.getProduct(spec.to,city,name));if(p&&p.developmentProgress>=100){qualityTarget=Math.max(qualityTarget,productInputQualityTarget(p.rating));productMetrics.push({name,baseRating:p.rating,effectiveRating:p.effectiveRating,produced:p.productionAmount,sold:p.actualSellAmount,stock:p.stored,productionCost:p.productionCost,desiredSellPrice:p.desiredSellPrice});}}
                    if(qualityTarget>0&&n(source.quality)>n(input.quality))qualityWeight+=clamp01((qualityTarget-n(input.quality))/qualityTarget);
                }
                const plan=active?planBufferedImport({...spec,stored:input.stored,consumption:obs,floor,maturity:read(()=>maturity(spec.to,city),0),capacity:n(wh.size)/size,pressureStock,freeUnits:Math.max(0,n(wh.size)-n(wh.sizeUsed))/size,cycle:C.CYCLE_SECS,refillCycles:C.EXPORT_DYNAMIC_REFILL_CYCLES,headroom:C.EXPORT_DYNAMIC_HEADROOM_MULT}):{rate:0,core:0,target:0,observed:obs,demand:0};
                return {spec,city,input,source,wh,qualityTarget,qualityWeight,productMetrics,...plan};
            });
            const plantPlans=plans.slice(0,2).filter(p=>p&&!p.unreadable);
            if(plantPlans.length) {
                const mat=plantPlans[0].source;
                const budget=Math.max(n(mat.productionAmount)*.98,n(mat.stored)/Math.max(1,C.CYCLE_SECS));
                allocateTransfers(budget,plantPlans).forEach((x,i)=>plantPlans[i].rate=x);
            }
            // Chemical is also limited by available production/stock; avoid an
            // impossible request misleading the diagnostics about supply coverage.
            const chemical=plans[2];if(chemical&&!chemical.unreadable)chemical.rate=Math.min(chemical.rate,Math.max(n(chemical.source.productionAmount),n(chemical.source.stored)/Math.max(1,C.CYCLE_SECS)));
            for(const p of plans.filter(Boolean)) {
                const {spec}=p,key=`${spec.from}/${city} ${spec.material} -> ${spec.to}/${city}`;
                const result=p.unreadable?{ok:false,reason:'input/source/warehouse read failed'}:reconcileExport(c,spec.from,city,spec.to,city,spec.material,formatRate(p.rate));
                if(!result.ok) {if(failed.get(key)!==result.reason){log(`WARN: ${key}: ${result.reason}`);failed.set(key,result.reason);}}
                else failed.delete(key);
                rows.push({city,from:spec.from,to:spec.to,material:spec.material,ok:result.ok,changed:!!result.changed,requested:Number(formatRate(p.rate)),consumption:p.observed??null,demand:p.demand??null,targetStock:p.target??null,stock:p.input?.stored??null,imported:p.input?.importAmount??null,marketBuy:p.input?.buyAmount??null,inputQuality:p.input?.quality??null,sourceQuality:p.source?.quality??null,qualityTarget:p.qualityTarget||null,products:p.productMetrics??[],sourceProduction:p.source?.productionAmount??null,sourceStored:p.source?.stored??null,warehousePct:p.wh?n(p.wh.sizeUsed)/Math.max(1,n(p.wh.size)):null});
            }
            if(read(()=>c.hasUnlock(C.UNLOCKS.smartSupply),false))for(const [div,mats] of [[C.DIV_AGRI,['Chemicals','Water']],[C.DIV_CHEM,['Plants','Water']],[C.DIV_TOBACCO,['Plants']]])if(read(()=>warehouseExists(c,div,city),false))for(const material of mats)read(()=>c.setSmartSupplyOption(div,city,material,'leftovers'));
            // Keep the existing private Chemical protection and market-sell Agri
            // surplus *after* export in public. Do not reset unrelated sale orders.
            if(read(()=>warehouseExists(c,C.DIV_CHEM,city),false))read(()=>c.sellMaterial(C.DIV_CHEM,city,'Chemicals',0,'MP'));
            if(publicStage&&read(()=>warehouseExists(c,C.DIV_AGRI,city),false))read(()=>c.sellMaterial(C.DIV_AGRI,city,'Plants','MAX','MP'));
        }
        return {ready:expected===C.CITIES.length*specs.length && rows.every(r=>r.ok),expected,rows};
    };
}
