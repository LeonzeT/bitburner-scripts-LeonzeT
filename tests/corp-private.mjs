// node --experimental-default-type=module tests/corp-private.mjs
// Scenario analysis, not a save emulator. Stable source e3460572, BN2.
import assert from 'node:assert/strict';
import {profile,settlement,payout,privateLimit} from '../corp/economics.js';
import {COMMON} from '../corp/corp-constants.js';
import {optimalBoosts} from '../corp/corp-optimizer-shared.js';
const p=profile(2), B=1e9;
const mats=['Real Estate','Hardware','Robots','AI Cores'];
const factors=[[.72,.2,.3,.3],[.25,.2,.25,.2],[.15,.15,.2,.15]];
const sizes=[.005,.06,.5,.1], prices=[80000,8000,75000,15000];
// Fresh production, no old stock. Water and market inputs have quality 1.
// Supply fractions represent actual delivered share of each input.
function quality(coverage,cycles=10,agri=100,chem=64,rating=1e4) {
    let plants=1,chemicals=1;
    const mixed=q=>1+(q-1)*coverage;
    const output=(base,input)=>Math.max(1,Math.min(base,(1+mixed(input))/2*Math.sqrt(base)));
    for(let i=0;i<cycles;i++)
        [plants,chemicals]=[output(agri,chemicals),output(chem,plants)];
    const effective=Math.min(rating,mixed(plants)*Math.sqrt(rating));
    return {plants,chemicals,effective,saleFactor:(effective/Math.sqrt(rating))**.65};
}
for(const coverage of [0,.25,.5,1]) console.log('Quality',coverage,quality(coverage));
assert.equal(quality(0).effective,100);
assert.equal(quality(1).effective,1e4);

// Independent late-round snapshots after infrastructure spending. Model 6 cities
// per division. Existing inventory is a fraction of warehouse-optimal targets.
// R1 mirrors six 45% batches, later snapshots allow full top-ups. Test base
// market prices and +/-50%. Rates are assumptions for asset growth BEFORE boosts.
// Conversion limits how much more production becomes actual asset growth.
// R2 uses the actual six-city late-spike order from buildout-zero.
// All else is held fixed in each snapshot, not inferred from a live save.
const stages=[
    null,
    {size:840,stored:0,rate:300000,cash:.5,limit:50},
    {size:2200,stored:0,rate:6e6,cash:5,limit:25},
    {size:9000,stored:.55,rate:450e6,cash:10,limit:200},
    {size:24000,stored:.75,rate:3e9,cash:50,limit:200}
];
function sweep(r,conversion=.65,priceScale=1,coverage=.5) {
    const {size,stored,rate,cash,limit}=stages[r];
    const industries=factors.slice(0,r===1?1:3);
    const goals=industries.map((f,i)=>r===2 ? (i===0?COMMON.ROUND2_BN3_LATE_SPIKE_MATERIAL_TARGETS:{}) : optimalBoosts(size*(r===1?.78:.7),f,sizes,mats));
    const maxFill=r===1?.9*(1-.55**6):1;
    const total=goals.reduce((sum,g)=>sum+mats.reduce((a,m,i)=>a+(g[m]||0)*prices[i],0),0)*6*priceScale;
    function boost(i,x) {
        return mats.reduce((v,m,j)=>v*(1+.002*(goals[i][m]||0)*x)**(.73*factors[i][j]),1);
    }
    const weights=r===1?[1]:r===2?[.6,.2,.2]:[.1,.1,.8];
    // Demand assumption: only 20% of the potential quality sales uplift
    // converts, capped at 3x baseline for the tobacco contribution.
    const sales=Math.min(3,1+.2*(quality(coverage).saleFactor-1));
    const before=weights.reduce((a,w,i)=>a+w*(i===2?sales:1),0)*rate;
    const base=settlement(p,r,cash*B,[before],12*industries.length);
    const live=privateLimit(p,r,{round:r,funds:base.offer},limit*B)/B;
    const rows=[];
    for(const cap of [...new Set([0,limit,live,2*limit,4*limit,8*limit,16*limit])]) {
        const fill=Math.min(maxFill,stored+(cash+cap)*B/total);
        const funds=cash*B-(fill-stored)*total;
        const after=weights.reduce((a,w,i)=>a+w*(i===2?sales:1)*
            (1+conversion*(boost(i,fill)/boost(i,stored)-1)),0)*rate;
        const {offer,net,valuation}=settlement(p,r,funds,Array(10).fill(after),12*industries.length);
        assert.ok(funds>=-cap*B-1 && Number.isFinite(net));
        rows.push({cap,debt:Math.max(0,-funds/B),valuation:valuation/B,offer:offer/B,net:net/B});
    }
    rows.live=rows.find(x=>x.cap===live);
    return rows;
}
for(let r=1;r<=4;r++){
    const rows=sweep(r);
    console.log("live",rows.live);
    console.log("R"+r,"net B by coverage 0/25/50/100", [0,.25,.5,1].map(q=>Math.round(sweep(r,.65,1,q).live.net)));
    const best=xs=>xs.reduce((a,b)=>a.net>=b.net?a:b);
    console.log('R'+r,'no debt / original cap / best in sweep',rows[0],rows[1],best(rows));
    let wins=0, trials=0;
    for(const conversion of [0,.05,.25,.65,1]) for(const scale of [.5,1,1.5])
        for(const coverage of [0,.25,.5,1]){
            const xs=sweep(r,conversion,scale,coverage);
            if(best(xs).net>Math.max(xs[1].net,xs[0].net)+1)wins++;
            if(!conversion)assert.ok(best(xs).debt<1e-5);
            trials++;
        }
    console.log('Higher ceiling beat both original limit and zero',wins,'/',trials);
}

// Compare personal dividends from the R3 decision. Same 20% payout and
// accounting unlocks. R4 waits one hour. Duration of the profit advantage
// tests whether the R3 route catches up by reinvesting on its own.
const exponent=p.soft-.15;
const share=[1,.90,.55,.30,.10];
const personal=(r,profit)=>payout(profit,.2,share[r],exponent);
for(let r=1;r<=4;r++)console.log('R'+r,'share, dividend/s at 100B/s, profit hurdle',
    share[r],personal(r,100*B),share[r-1]/share[r]);
function compare(hours,uplift,leadHours,delay=1){
    const paid=Math.max(0,hours-delay),lead=Math.min(paid,leadHours);
    return (personal(4,100*B*uplift)*lead+personal(4,100*B)*(paid-lead))/(personal(3,100*B)*hours);
}
for (const h of [6,24,168,720]) {
    const hurdle=3*(h/(h-1))**(1/exponent);
    console.log('Hours, hurdle, 2x, 3x, 4x, 4x for 6h only',h,hurdle,...[2,3,4].map(u=>compare(h,u,Infinity)),compare(h,4,6));
    assert.ok(Math.abs(compare(h,hurdle,Infinity)-1)<1e-10);
    // For the live non-income policy at >55% margin, >$1T cash and no
    // issued shares, R3 pays 25%, R4 pays 20%. Same accounting unlocks.
    console.log('High-margin policy hurdle',h,hurdle*.25/.2);
}

assert.equal(privateLimit(p,2,{round:2,funds:250e9},25e9),0);
assert.equal(privateLimit(p,3,{round:4,funds:1e15},200e9),0);
assert.equal(privateLimit(p,4,{round:4,funds:1e15},200e9),400e9);
for(const rate of [42000,100000,200000,300000,500000]) {
    stages[1].rate=rate;
    console.log('R1 initial growth, modeled offer B',rate,sweep(1).live.offer);
}

// A mature R2 shell often has the classic targets already (about 90% of spike).
stages[2].stored=.9;
console.log('R2 near classic',sweep(2).live);
