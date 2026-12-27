import { optimalBoosts } from './corp-optimizer-shared.js';
const n = v => Number.isFinite(Number(v)) ? Math.max(0,Number(v)) : 0;

// One game-cycle purchase plan. Existing boost inventory is not liquidated.
// Protect non-boost inventory, one anticipated purchase/production cycle, and
// an extra warehouse margin. All facilities share one corporate cash budget.
export function planBoostRefills(facilities, budget, cycle = 10) {
    const rows = [];
    for (const f of facilities) {
        const mats = f.mats ?? [];
        const existing = mats.reduce((sum,m)=>sum+n(m.stored)*n(m.size),0);
        const nonBoost = Math.max(0,n(f.used)-existing);
        const reserve = Math.max(n(f.size)*.22,n(f.cycleSpace)*1.15);
        const allowed = Math.max(0,Math.min(n(f.size)*.70,n(f.size)-nonBoost-reserve));
        const room = Math.max(0,Math.min(allowed-existing,n(f.size)-n(f.used)-reserve));
        const valid = f.enabled && mats.length>0 && mats.every(m=>m.size>0 && m.factor>0 && m.price>0 && Number.isFinite(m.price));
        const target = valid ? optimalBoosts(allowed,mats.map(m=>m.factor),mats.map(m=>m.size),mats.map(m=>m.name)) : {};
        let wanted = mats.map(m => valid ? Math.max(0,n(target[m.name])-n(m.stored)) : 0);
        const volume = wanted.reduce((sum,qty,i)=>sum+qty*n(mats[i].size),0);
        const share = volume>0 ? Math.min(1,room/volume) : 0;
        wanted = wanted.map(q=>q*share);
        for(let i=0;i<mats.length;i++){
            const m=mats[i],qty=wanted[i];
            rows.push({div:f.div,city:f.city,material:m.name,qty,price:n(m.price),size:n(m.size)});
        }
    }
    const requested = rows.reduce((sum,r)=>sum+r.qty*r.price,0);
    const scale = requested>0 ? Math.min(1,n(budget)/requested) : 0;
    for(const r of rows){
        r.qty *= scale;
        r.rate = r.qty / Math.max(1,n(cycle));
    }
    return {rows,requested,spend:rows.reduce((sum,r)=>sum+r.qty*r.price,0)};
}

// TA2 clears quantity by pricing the premium inversely with sqrt(quantity).
// If the sale multiplier changes by m, the realized markup component (not
// the whole revenue) grows by sqrt(m). MP-priced goods get no such premium.
export function ta2SalesIncrement(revenue, baseValue, salesFactor) {
    const premium=Math.max(0,n(revenue)-n(baseValue));
    return premium*Math.max(0,Math.sqrt(n(salesFactor))-1);
}
export function eligibleDiscretionary(cost, gainPerSecond, spare, maxPayback=14400) {
    return n(cost)>0 && n(gainPerSecond)>0 && cost<=n(spare)*.02 && cost/gainPerSecond<=maxPayback;
}
// Keep a full cycle of expected export demand in the producer's warehouse.
// MAX is per-second stock *at SALE*, after exports have already occurred.
export function surplusAfterExport(reserveRate) {
    const keep = Math.ceil(n(reserveRate)*1.05*100)/100;
    return keep>0?`MAX-${keep}`:'MAX';
}

// Bitburner v3.0.2 Division.processSaleState + Material.getMarkupLimit.
// Only accept known sale expressions (the supply controller owns the amount).
// Use live post-EXPORT stock, not an earlier production estimate.
export function materialSaleQuote({stored,amount,quality,marketPrice,markup,demand,competition,
    businessProduction,awareness,popularity,advertisingFactor,salesBots,cycle=10}) {
    const m=/^MAX(?:-([0-9]+(?:\.[0-9]+)?))?$/.exec(String(amount));
    if(!m)return null;
    const values=[stored,quality,marketPrice,markup,demand,competition,businessProduction,awareness,popularity,advertisingFactor,salesBots,cycle];
    if(values.some(v=>!Number.isFinite(v)||v<0)||!(marketPrice>0&&markup>0&&cycle>0)||competition>100)return null;
    const qty=Math.max(0,stored/cycle-Number(m[1]??0));
    if(!(qty>0))return null;
    const b=1+businessProduction;
    const business=b**.26+b*.0001;
    const advert=((awareness+1)**advertisingFactor*(popularity+1)**advertisingFactor*
        (awareness===0?.01:Math.max(.01,(popularity+.001)/awareness)))**.85;
    const market=Math.max(.1,demand*(100-competition)/100);
    const potential=(quality+.001)*business*advert*market*(1+.01*salesBots);
    // If volume is constrained, don't increase the price during a stock-pressure
    // cycle. 10% markup safety margin raises capacity ~23% vs exact TA2.
    if(!(potential>=qty*1.05)||!Number.isFinite(potential))return null;
    const premium=.9*(quality/markup)*Math.sqrt(potential/qty);
    if(!(premium>0)||!Number.isFinite(premium))return null;
    const price=marketPrice+premium;
    return {amount:String(amount),qty,marketPrice,potential,premium,price,
        expectedRevenue:qty*price,baselineRevenue:qty*marketPrice};
}
