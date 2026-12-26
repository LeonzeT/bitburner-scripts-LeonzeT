// node --experimental-default-type=module tests/corp-sim.mjs
import assert from 'node:assert/strict';
import {profile, funding, debt, target, cycleValue, multiple, payout, buyback, accept} from '../corp/economics.js';

// Synthetic private lifecycle. Asset growth and operating cash rates are
// inputs, not a reconstruction of offices, market prices or research.
// Freeze cash during each 10-cycle offer window (profit reinvested).
export function simulate(node, adaptive, growth = 1, level = 1) {
    const p = profile(node,{},level);
    const plan = funding(p,{cash:180e9, protectedCash:20e9, income:50e6});
    const result = {node, policy:adaptive?'adaptive':'legacy manual', status:'skip',
        offers:[], debt:[], ownership:0, dividends:0, netCash:0};
    if (!p.value || adaptive && !plan.launch) return result;
    let funds = 0, owned = 1e9, total = node === 3 ? 1.5e9 : 1e9;
    const history = Array(10).fill(0);
    for (let r=1;r<=3;r++) {
        const rate = [0,5e6,45e6,500e6][r] * growth;
        const facilities = r*12;
        const cap = [0,50e9,25e9,200e9][r];
        const extra = rate * .2;
        const spend = adaptive ? debt(p,r,{revenue:rate*2,expenses:rate},cap,r===3?120:180) : cap;
        funds -= spend;
        result.debt.push(spend);
        const base = [0,435e9,5e12,Math.max(2e12, funds*2, rate*2*86400)][r];
        const goal = adaptive ? target(p,r,base,funds) : base;
        let offer = 0;
        for (let i=0;i<10;i++) {
            history.shift();
            history.push(cycleValue(p,funds,rate+extra*spend/cap,facilities));
            offer = history.reduce((a,b)=>a+b,0)/10*multiple[r];
        }
        result.offers.push(offer);
        if (offer < goal) { result.status='below R'+r; break; }
        funds += offer;
        owned -= [0,1e8,3.5e8,2.5e8][r];
        result.ownership = owned/total;
        result.netCash = funds;
        if (r===3) {
            result.status='IPO';
            result.dividends = payout(100e9,.2,result.ownership,p.soft-.15);
        }
    }
    return result;
}

const rows = [];
for(let node=1;node<=15;node++) {
    const old = simulate(node,false), now = simulate(node,true);
    rows.push({node,old:old.status,now:now.status, netBillions: +(now.netCash/1e9).toFixed(2),
        ownership: +now.ownership.toFixed(3), dividendsPerSec: Math.round(now.dividends)});
    for (const growth of [.3,1,3]) for (const level of [1,25,100]) {
        for (const adaptive of [false,true]) {
            const result = simulate(node,adaptive,growth,level);
            assert.ok(result.ownership >= 0 && result.ownership <= 1);
            assert.ok(result.offers.every(v=>Number.isFinite(v) && v>=0));
        }
    }
}
console.table(rows);
assert.equal(cycleValue(profile(1),0,5e6,12),1743500000000);
assert.equal(funding(profile(3),{cash:0,income:0}).seed,true);
assert.equal(funding(profile(8),{cash:1e15,mode:'self'}).launch,false);
assert.equal(funding(profile(1),{cash:150e9,protectedCash:100e9,income:1e9}).launch,false);
assert.equal(funding(profile(1),{cash:200e9,alternative:1e12}).launch,false);
assert.equal(funding(profile(1),{cash:200e9,ram:false}).launch,false);
assert.equal(debt(profile(1),3,{revenue:1e10,expenses:1e10},200e9,120),0);
assert.equal(buyback(110e9,109e9,2000,1e8,.5),0);
assert.equal(buyback(1e12,0,2000,1e8,.5),1e6);
let round = 1;
const api = {getInvestmentOffer:()=>({round,funds:100}),acceptInvestmentOffer:()=>false};
assert.equal(accept(api,1),false);
api.acceptInvestmentOffer=()=>true;
assert.equal(accept(api,1),false);
api.acceptInvestmentOffer=()=>{round++;return true};
assert.equal(accept(api,1,101),false);
assert.equal(accept(api,1),true);
assert.equal(accept(api,1),true);
assert.equal(round,2);

for (const growth of [.3,1,3]) {
    const outcomes = [false,true].map(adaptive => Array.from({length:15},(_,i) =>
        simulate(i+1,adaptive,growth)).filter(r=>r.status==='IPO').length);
    console.log('Growth',growth,'legacy / adaptive',...outcomes);
}
for (const node of [1,6,12]) {
    const r = simulate(node,true);
    console.log('BN',node,'debt (B)',r.debt.map(x=>x/1e9),'offers (B)',r.offers.map(x=>Math.round(x/1e9)));
}
assert.equal(funding(profile(1),{cash:200e9,blocked:true}).launch,false);
assert.equal(funding(profile(1),{cash:200e9,eligible:false}).launch,false);
assert.equal(funding(profile(1),{cash:200e9,mode:'off'}).launch,false);
assert.equal(funding(profile(12),{cash:200e9,mode:'self'}).launch,true);
assert.equal(target(profile(6),1,435e9,-5e9),105e9);
assert.equal(debt(profile(1),1,{revenue:5e6,expenses:0},50e9,180),900e6);
